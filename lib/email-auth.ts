import {env} from 'cloudflare:workers';
import {WorkOS,type User} from '@workos-inc/node/worker';
import {cookies} from 'next/headers';
import {getChatGPTUser} from '@/app/chatgpt-auth';
import {database,HttpError,sameOrigin} from './server';
import {encryptCredential,decryptCredential} from './credentials';
import type {StepiloUser} from './auth-user';
import {usesSitesIdentity} from './hosting';
import {deletionPath, deletionReceiptCookie, pendingDeletionKey, receiptPrefix, requestAccountDeletion, revokedPrefix} from './account-deletion-state';

const SESSION_AGE=30*86400, FLOW_AGE=30*60, RATE_WINDOW=10*60;
export class AuthFlowExpiredError extends HttpError{constructor(){super(400,'Innloggingsøkten har utløpt eller er ikke lenger gyldig. Start på nytt fra Hirlo.');}}
type Config={apiKey:string;clientId:string;issuer:string;password:string;origin:string;secure:boolean};
type Flow={verifier:string;returnTo:string;owner?:string;email?:string;deleteAccount?:{ownerId:string;providerUserId:string}};
type SessionRow={id:string;owner_id:string;provider_user_id:string;sealed:string;expires_at:number;refresh_lock:number};
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
export const authHash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');

function config():Config|null{
 if(env.WORKOS_AUTH_ENABLED!=='true'||!env.WORKOS_API_KEY||!env.WORKOS_CLIENT_ID||!env.WORKOS_ISSUER||!env.WORKOS_COOKIE_PASSWORD||env.WORKOS_COOKIE_PASSWORD.length<32||!env.CREDENTIAL_ENCRYPTION_KEY||!env.APP_URL)return null;
 try{const url=new URL(env.APP_URL),issuer=new URL(env.WORKOS_ISSUER);if(url.username||url.password||url.pathname!=='/'||url.search||url.hash)return null;
  if(url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname)))return null;
  // This integration uses WorkOS' default API domain; custom domains need their own reviewed configuration.
  if(issuer.protocol!=='https:'||issuer.hostname!=='api.workos.com'||issuer.username||issuer.password||issuer.search||issuer.hash)return null;
  return {apiKey:env.WORKOS_API_KEY,clientId:env.WORKOS_CLIENT_ID,issuer:env.WORKOS_ISSUER,password:env.WORKOS_COOKIE_PASSWORD,origin:url.origin,secure:url.protocol==='https:'};
 }catch{return null;}
}
export function emailAuthReady(){return !!config();}
function requireConfig(){const c=config();if(!c)throw new HttpError(503,'E-postinnlogging er ikke aktivert ennå. Prøv igjen senere.');return c;}
let cachedClient:{signature:string;value:WorkOS}|undefined;
function client(c:Config){const signature=[c.apiKey,c.clientId,c.issuer].join('\n');if(cachedClient?.signature!==signature)cachedClient={signature,value:new WorkOS(c.apiKey,{clientId:c.clientId,issuer:c.issuer,timeout:10000,maxRetries:0})};return cachedClient.value;}
function cookieName(c:Config,flow=false){return (c.secure?'__Host-':'')+'stepilo_'+(flow?'auth_flow':'session');}
function cookieHeader(c:Config,value:string,maxAge:number,flow=false){return `${cookieName(c,flow)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${c.secure?'; Secure':''}`;}
function requestCookie(request:Request,name:string){return request.headers.get('cookie')?.split(';').map(p=>p.trim()).find(p=>p.startsWith(name+'='))?.slice(name.length+1)||'';}
function response(location:string,status=303){return new Response(null,{status,headers:{Location:location,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});}
export function safeAuthReturn(value:string|null){if(!value||value.length>1000||!value.startsWith('/')||value.startsWith('//')||/[\\\r\n]/.test(value))return '/';try{const u=new URL(value,'https://stepilo.invalid');return u.origin==='https://stepilo.invalid'&&['/','/pricing','/admin'].includes(u.pathname)?u.pathname+u.search:'/';}catch{return '/';}}
function requestOrigin(request:Request,c:Config){if(new URL(request.url).origin!==c.origin)throw new HttpError(403,'Innloggingen må starte fra Hirlos egen adresse.');}
function verifiedUser(user:User){if(!user?.emailVerified||!/^user_[a-zA-Z0-9]+$/.test(user.id)||!user.email)throw new HttpError(401,'Bekreft e-postadressen før du fortsetter.');}
async function authenticate(sealed:string,c:Config){const api=client(c);const result=await api.userManagement.loadSealedSession({sessionData:sealed,cookiePassword:c.password}).authenticate();if(!result.authenticated)return null;
 verifiedUser(result.user);const claims=await api.userManagement.verifyAccessToken(result.accessToken);
 if(!claims||claims.client_id!==c.clientId||claims.sub!==result.user.id||claims.sid!==result.sessionId||result.impersonator)return null;
 return result;
}
async function startLimit(request:Request,c:Config){const now=Date.now(),window=Math.floor(now/(RATE_WINDOW*1000));const ip=request.headers.get('cf-connecting-ip')||'unidentified';
 for(const [scope,max] of [[await authHash(c.password+'\n'+ip),20],['global',300]] as const){const key=`auth-start:${window}:${scope}`;
  const row=await database().prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=json_set(sync_state.data,'$.count',CAST(json_extract(sync_state.data,'$.count') AS INTEGER)+1) WHERE CAST(json_extract(sync_state.data,'$.count') AS INTEGER)<? RETURNING id").bind(key,JSON.stringify({count:1}),max).first();if(!row)throw new HttpError(429,'For mange innloggingsforsøk. Vent litt før du prøver igjen.');
 }
 await database().prepare('DELETE FROM auth_flows WHERE expires_at<?').bind(now).run();
 await database().prepare('DELETE FROM auth_sessions WHERE expires_at<?').bind(now).run();
 await database().prepare("DELETE FROM sync_state WHERE id LIKE 'auth-start:%' AND CAST(substr(id,12,instr(substr(id,12),':')-1) AS INTEGER)<?").bind(window-2).run();
}

async function redirectToAuthKit(request: Request, c: Config, data: Omit<Flow,'verifier'>, loginHint?: string) {
 await startLimit(request,c);
 const url=new URL(request.url),state=random(),id=await authHash(state),pkce=await client(c).pkce.generate();
 const flow:Flow={...data,verifier:pkce.codeVerifier};
 await database().prepare('INSERT INTO auth_flows (id,encrypted,expires_at) VALUES (?,?,?)')
  .bind(id,await encryptCredential('stepilo:oauth:'+id,JSON.stringify(flow)),Date.now()+FLOW_AGE*1000).run();
 const target=client(c).userManagement.getAuthorizationUrl({
  provider:'authkit',clientId:c.clientId,redirectUri:c.origin+'/auth/callback',state,
  codeChallenge:pkce.codeChallenge,codeChallengeMethod:'S256',
  screenHint:!loginHint&&url.searchParams.get('intent')==='register'?'sign-up':'sign-in',
  ...(loginHint?{loginHint,prompt:'login',maxAge:0}:{}),
 });
 const result=response(target,302);
 result.headers.append('Set-Cookie',cookieHeader(c,state,FLOW_AGE,true));
 return result;
}

export async function beginEmailAuth(request:Request,link=false){
 const c=requireConfig();requestOrigin(request,c);const existing=await getChatGPTUser();
 if(link){
  sameOrigin(request);
  if(!existing)throw new HttpError(401,'Logg inn på den eksisterende kontoen før du kobler e-postinnlogging til den.');
  return redirectToAuthKit(request,c,{returnTo:'/',owner:existing.userId,email:existing.email.toLowerCase()},existing.email);
 }
 if(existing)return response(c.origin+'/');
 return redirectToAuthKit(request,c,{returnTo:safeAuthReturn(new URL(request.url).searchParams.get('returnTo'))});
}

export async function beginAccountDeletion(request: Request) {
 const c=requireConfig();requestOrigin(request,c);sameOrigin(request);
 if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded') ||
     Number(request.headers.get('content-length') || 0) > 256) throw new HttpError(400,'Ugyldig bekreftelse.');
 const form=await request.text();
 if(form.length>256||new URLSearchParams(form).get('confirm')!=='yes')throw new HttpError(400,'Bekreft sletting først.');
 const user=await emailAuthUser();
 if(!user)throw new HttpError(401,'Logg inn med e-post før du sletter kontoen.');
 const identity=await database().prepare('SELECT provider_user_id FROM auth_identities WHERE owner_id=?')
  .bind(user.userId).first<{provider_user_id:string}>();
 if(!identity)throw new HttpError(401,'Innloggingen kunne ikke bekreftes.');
 return redirectToAuthKit(request,c,{returnTo:deletionPath,deleteAccount:{ownerId:user.userId,providerUserId:identity.provider_user_id}},user.email);
}

export async function deleteEmailIdentity(providerUserId: string) {
 if(!/^user_[a-zA-Z0-9]+$/.test(providerUserId))throw new Error('Invalid WorkOS identity');
 try {
  await client(requireConfig()).userManagement.deleteUser(providerUserId);
 } catch(error) {
  if((error as {status?:number})?.status!==404)throw error;
 }
}

async function confirmAccountDeletion(
 request: Request, c: Config, account: NonNullable<Flow['deleteAccount']>, user: User,
) {
 const denied=()=>response(deletionPath+'?failed=1');
 if(account.providerUserId!==user.id)return denied();
 const raw=requestCookie(request,cookieName(c));
 if(!/^[a-f0-9]{64}$/.test(raw))return denied();
 const current=await readSession(await authHash(raw));
 if(!current||current.expires_at<=Date.now()||current.owner_id!==account.ownerId||current.provider_user_id!==user.id)return denied();
 const proof=random(),receiptKey=receiptPrefix+await authHash(proof),revokedKey=revokedPrefix+await authHash(user.id);
 if(!await requestAccountDeletion(account.ownerId,user.id,receiptKey,revokedKey))return denied();
 const out=response(deletionPath);
 out.headers.append('Set-Cookie',cookieHeader(c,'',0));
 out.headers.append('Set-Cookie',cookieHeader(c,'',0,true));
 out.headers.append('Set-Cookie',`${deletionReceiptCookie(c.secure)}=${proof}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${c.secure?'; Secure':''}`);
 return out;
}

export async function finishEmailAuth(request:Request){const c=requireConfig();requestOrigin(request,c);const url=new URL(request.url),state=url.searchParams.get('state')||'',browserState=requestCookie(request,cookieName(c,true));
 if(!/^[a-f0-9]{64}$/.test(state))throw new HttpError(400,'Innloggingen kunne ikke bekreftes. Start på nytt fra Hirlo.');
 if(state!==browserState)throw new AuthFlowExpiredError();
 const id=await authHash(state),stored=await database().prepare('DELETE FROM auth_flows WHERE id=? RETURNING encrypted,expires_at').bind(id).first<{encrypted:string;expires_at:number}>();
 if(!stored||stored.expires_at<Date.now())throw new AuthFlowExpiredError();
 const flow=JSON.parse(await decryptCredential('stepilo:oauth:'+id,stored.encrypted)) as Flow,code=url.searchParams.get('code');
 if(url.searchParams.has('error')||!code||code.length>4096){if(flow.deleteAccount)return response(deletionPath+'?failed=1');throw new HttpError(400,'Innloggingen ble avbrutt. Du kan prøve igjen.');}
 const api=client(c),result=await api.userManagement.authenticateWithCode({clientId:c.clientId,code,codeVerifier:flow.verifier,session:{sealSession:true,cookiePassword:c.password}});
 if(!result.sealedSession)throw new HttpError(502,'Innloggingstjenesten kunne ikke opprette en sikker økt.');
 const checked=await authenticate(result.sealedSession,c);if(!checked)throw new HttpError(401,'Innloggingen kunne ikke bekreftes.');
 const user=checked.user,db=database();
 if(flow.deleteAccount)return confirmAccountDeletion(request,c,flow.deleteAccount,user);
 const revokedKey=revokedPrefix+await authHash(user.id);
 let identity=await db.prepare('SELECT owner_id FROM auth_identities WHERE provider_user_id=?').bind(user.id).first<{owner_id:string}>();
 if(flow.owner){const existing=await getChatGPTUser();if(!existing||existing.userId!==flow.owner||existing.email.toLowerCase()!==flow.email||user.email.toLowerCase()!==flow.email)throw new HttpError(403,'Koble kontoen med den samme bekreftede e-postadressen som du bruker på den eksisterende kontoen.');
  if(identity&&identity.owner_id!==flow.owner)throw new HttpError(409,'E-postkontoen har allerede et annet arbeidsområde. Opplysningene dine er beholdt; kontoene er ikke slått sammen.');
 }
 const ownerId=identity?.owner_id||flow.owner||'workos:'+user.id;
 const missingDeletion = 'NOT EXISTS (SELECT 1 FROM sync_state WHERE id IN (?,?))';
 const keys=[pendingDeletionKey(ownerId),revokedKey];
 await db.prepare(`INSERT OR IGNORE INTO auth_identities (provider_user_id,owner_id,created_at)
  SELECT ?,?,? WHERE ${missingDeletion}`).bind(user.id,ownerId,new Date().toISOString(),...keys).run();
 identity=await db.prepare('SELECT owner_id FROM auth_identities WHERE provider_user_id=?').bind(user.id).first<{owner_id:string}>();
 if(identity?.owner_id!==ownerId)throw new HttpError(409,'Denne kontokoblingen finnes allerede. Ingen data er flyttet.');
 if (env.HIRLO_COMPLIMENTARY_EMAIL && checked.user.email.trim().toLowerCase() === env.HIRLO_COMPLIMENTARY_EMAIL.trim().toLowerCase()) {
  await db.prepare("INSERT OR IGNORE INTO sync_state (id,data) VALUES (?, 'true')")
    .bind('billing:complimentary:' + ownerId).run();
 }
 const token=random(),sessionId=await authHash(token);
 const created=await db.prepare(`INSERT INTO auth_sessions (id,owner_id,provider_user_id,sealed,expires_at,refresh_lock)
  SELECT ?,?,?,?,?,0 WHERE ${missingDeletion}`).bind(sessionId,ownerId,user.id,result.sealedSession,Date.now()+SESSION_AGE*1000,...keys).run();
 if(!created.meta.changes)throw new HttpError(403,'Kontoen er under sletting.');
 const previous=requestCookie(request,cookieName(c));if(/^[a-f0-9]{64}$/.test(previous))await db.prepare('DELETE FROM auth_sessions WHERE id=?').bind(await authHash(previous)).run();
 const out=response(c.origin+flow.returnTo);out.headers.append('Set-Cookie',cookieHeader(c,token,SESSION_AGE));out.headers.append('Set-Cookie',cookieHeader(c,'',0,true));return out;
}

async function readSession(id:string){
 return database().prepare('SELECT * FROM auth_sessions WHERE id=?').bind(id).first<SessionRow>();
}

async function checkSession(sealed:string,c:Config){
 try{return await authenticate(sealed,c);}
 catch{throw new HttpError(503,'Innloggingstjenesten svarer ikke akkurat nå. Prøv igjen om litt.');}
}

async function waitForSessionRefresh(row:SessionRow,c:Config){
 // The winning request rotates the provider token. Other requests can use
 // the persisted result without sending the old refresh token again.
 for(const delay of [40,80,160,320,640]){
  await new Promise(resolve=>setTimeout(resolve,delay));
  const current=await readSession(row.id);
  if(!current||current.expires_at<=Date.now())return null;
  if(current.sealed!==row.sealed)return checkSession(current.sealed,c);
  if(current.refresh_lock<=Date.now())break;
 }
 throw new HttpError(503,'Innloggingen oppdateres. Prøv igjen om litt.');
}

async function refreshSession(row:SessionRow,c:Config){
 const db=database(),now=Date.now(),lease=now+30000;
 const lock=await db.prepare('UPDATE auth_sessions SET refresh_lock=? WHERE id=? AND sealed=? AND expires_at>? AND refresh_lock<? RETURNING id').bind(lease,row.id,row.sealed,now,now).first();
 if(!lock)return waitForSessionRefresh(row,c);
 try{
  const refreshed=await client(c).userManagement.loadSealedSession({sessionData:row.sealed,cookiePassword:c.password}).refresh();
  if(!refreshed.authenticated){
   if(refreshed.retryable)throw new HttpError(503,'Innloggingstjenesten svarer ikke akkurat nå. Økten er beholdt.');
   await db.prepare('DELETE FROM auth_sessions WHERE id=? AND refresh_lock=?').bind(row.id,lease).run();
   return null;
  }
  if(!refreshed.sealedSession)return null;
  const checked=await authenticate(refreshed.sealedSession,c);
  if(!checked||checked.user.id!==row.provider_user_id){
   await db.prepare('DELETE FROM auth_sessions WHERE id=? AND refresh_lock=?').bind(row.id,lease).run();
   return null;
  }
  const updated=await db.prepare('UPDATE auth_sessions SET sealed=?,refresh_lock=0 WHERE id=? AND refresh_lock=? AND expires_at>?').bind(refreshed.sealedSession,row.id,lease,Date.now()).run();
  return updated.meta?.changes?checked:null;
 }catch(error){
  if(error instanceof HttpError)throw error;
  throw new HttpError(503,'Innloggingen kunne ikke oppdateres akkurat nå. Prøv igjen om litt.');
 }finally{
  await db.prepare('UPDATE auth_sessions SET refresh_lock=0 WHERE id=? AND refresh_lock=?').bind(row.id,lease).run();
 }
}

export async function emailAuthUser():Promise<StepiloUser|null>{
 const c=config();
 if(!c)return null;
 const token=(await cookies()).get(cookieName(c))?.value;
 if(!token||!/^[a-f0-9]{64}$/.test(token))return null;
 const row=await readSession(await authHash(token));
 if(!row||row.expires_at<=Date.now())return null;
 const checked=await checkSession(row.sealed,c)||await refreshSession(row,c);
 if(!checked||checked.user.id!==row.provider_user_id)return null;
 const identity=await database().prepare(`SELECT owner_id FROM auth_identities WHERE provider_user_id=?
  AND NOT EXISTS (SELECT 1 FROM sync_state WHERE id=?)`).bind(checked.user.id,pendingDeletionKey(row.owner_id)).first<{owner_id:string}>();
 if(identity?.owner_id!==row.owner_id)return null;
 const user=checked.user,name=user.name||[user.firstName,user.lastName].filter(Boolean).join(' ');
 return {userId:row.owner_id,email:user.email,fullName:name||null,displayName:name||user.email,provider:'workos'};
}

async function endLocalSession(request:Request,c:Config){const token=requestCookie(request,cookieName(c));if(!/^[a-f0-9]{64}$/.test(token))return null;return database().prepare('DELETE FROM auth_sessions WHERE id=? RETURNING sealed').bind(await authHash(token)).first<{sealed:string}>();}
export async function logoutEmailAuth(request:Request,chatgpt=false){sameOrigin(request);const c=config();let target=usesSitesIdentity?'/signout-with-chatgpt?return_to='+encodeURIComponent('/login'):'/login';
 if(c){requestOrigin(request,c);const row=await endLocalSession(request,c);if(row&&!chatgpt)try{target=await client(c).userManagement.loadSealedSession({sessionData:row.sealed,cookiePassword:c.password}).getLogoutUrl({returnTo:c.origin+'/auth/signed-out'});}catch{/* Local revocation has already succeeded. */}}
 if(chatgpt)target='/signin-with-chatgpt?return_to='+encodeURIComponent(safeAuthReturn(new URL(request.url).searchParams.get('returnTo')));
 const out=response(target);for(const name of ['__Host-stepilo_session','stepilo_session','__Host-stepilo_auth_flow','stepilo_auth_flow'])out.headers.append('Set-Cookie',`${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${name.startsWith('__Host-')?'; Secure':''}`);return out;
}
