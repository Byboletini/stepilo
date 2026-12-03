import {env} from 'cloudflare:workers';
import {withApplicationAllowance} from './billing';
import {approvalHash,sameProfileFacts} from './approval';
import {sharedAiReady} from './credentials';
import {ensureTemplateDraft,isOutdatedTemplate,isTemplateLetter,replaceDraft,templateApplication} from './application-draft';
import {AgentLetterBudgetExceeded,writeUnattendedLetter} from './generator';
import {letterLanguageFor} from './letter-language';
import {sendingProfile} from './onboarding';
import {database} from './server';
import type {Application,Job,Profile} from './model';

// Tailored letters for the application agent. Hirlo pays with its own OPENAI_API_KEY,
// so the feature needs an explicit switch and has per-candidate and global daily caps.
export const agentLettersEnabled=()=>env.AGENT_AI_LETTERS_ENABLED==='true'&&sharedAiReady();
const limit=(value:string|undefined,fallback:number)=>{const n=Number(value);return Number.isInteger(n)&&n>=0?n:fallback;};

async function takeBudget(ownerId:string){
 const day=new Date().toISOString().slice(0,10),db=database();
 const take=(id:string,max:number)=>db.prepare('INSERT INTO ai_usage (id,count) VALUES (?,1) ON CONFLICT(id) DO UPDATE SET count=count+1 WHERE count<? RETURNING count').bind(id,max).first();
 const own=limit(env.AGENT_AI_LETTER_DAILY_LIMIT,40),all=limit(env.AGENT_AI_LETTER_GLOBAL_DAILY_LIMIT,3000);
 if(!own||!all)return false;
 return !!await take(`agent-letter:${ownerId}:${day}`,own)&&!!await take(`agent-letter:all:${day}`,all);
}

const norm=(value:string)=>value.toLowerCase().normalize('NFKC');
const digits=(value:string)=>value.replace(/\D/g,'');
// Qualifications a letter may only name when the candidate's own profile names them.
const credentials=/\b(master\w*|bachelor\w*|ph\.?d|doktorgrad\w*|sertifi\w*|certifi\w*|zertifi\w*|autoris\w*|lisens\w*|licen[cs]\w*|førerkort\w*|körkort\w*|führerschein|driver'?s licen\w*|arbeidstillatelse|work permit|arbeitserlaubnis|arbetstillstånd|security clearance|sikkerhetsklarering\w*|approbation|aprobación|habilitation)\b/giu;

// Returns why a written letter must not be sent unattended, or null when it may.
export function letterProblem(letter:string,profile:Profile,job:Job){
 const p=sendingProfile(profile);
 const source=norm(JSON.stringify({...p,preferences:undefined,onboarding:undefined,applicationProfile:undefined}));
 const advert=norm([job.title,job.company,job.location,job.content,job.url,job.applicationUrl||''].join('\n'));
 const text=norm(letter),words=text.match(/\p{L}+/gu)||[];
 if(words.length<60||words.length>450)return 'length';
 if(/\[[^\]\n]{1,40}\]|\{\{|\bx{2,}\b|<[a-z][^>]*>|lorem ipsum/i.test(letter))return 'placeholder';
 if(p.name.trim()&&!text.includes(norm(p.name.trim())))return 'signature';
 const employer=norm(job.company).replace(/[,.]?\s+(as|asa|ab|aps|a\/s|oy|oyj|gmbh|ag|se|sa|sas|ltd|limited|inc|llc|bv|nv|plc|sarl)\.?$/i,'').trim();
 if(employer&&!text.includes(employer))return 'employer';
 for(const email of text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g)||[])if(email!==norm(p.email))return 'email';
 for(const url of text.match(/https?:\/\/[^\s)]+|www\.[^\s)]+/g)||[])if(!source.includes(url.replace(/[.,]$/,''))&&!advert.includes(url.replace(/[.,]$/,'')))return 'link';
 const known=digits(source)+' '+digits(advert);
 for(const phone of letter.match(/\+?\d[\d ()-]{6,}\d/g)||[])if(!known.includes(digits(phone)))return 'phone';
 const numbers=new Set([...(source.match(/\d+(?:[.,]\d+)?/g)||[]),...(advert.match(/\d+(?:[.,]\d+)?/g)||[])]);
 for(const number of letter.match(/\d+(?:[.,]\d+)?/g)||[])if(!numbers.has(number))return 'number';
 for(const term of text.match(credentials)||[]){const stem=term.slice(0,Math.min(term.length,6));if(!source.includes(stem))return 'qualification';}
 return null;
}

type Draft={application:Application;created:boolean};
const fallback=(ownerId:string,profile:Profile,job:Job,refresh:boolean)=>ensureTemplateDraft(ownerId,profile,job,refresh);

// A letter that failed for this exact job and profile is not paid for again until one of them changes.
const triedKey=(ownerId:string,job:Job)=>'agent-letter:tried:'+ownerId+':'+job.id;
async function triedBefore(ownerId:string,job:Job,hash:string){
 const row=await database().prepare('SELECT data FROM sync_state WHERE id=?').bind(triedKey(ownerId,job)).first<{data:string}>();
 return !!row&&row.data===JSON.stringify(hash);
}
const markTried=(ownerId:string,job:Job,hash:string)=>database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(triedKey(ownerId,job),JSON.stringify(hash)).run();

async function write(ownerId:string,profile:Profile,job:Job){
 const hash=await approvalHash(job,profile);
 if(await triedBefore(ownerId,job,hash))return null;
 if(!await takeBudget(ownerId)){console.warn('agent_letter_budget',JSON.stringify({job:job.id}));return null;}
 const language=letterLanguageFor(profile,job);
 try{
  const result=await writeUnattendedLetter(ownerId,sendingProfile(profile),job,language);
  const letter=result.letter.trim(),problem=letterProblem(letter,profile,job);
  if(problem){console.warn('agent_letter_rejected',JSON.stringify({job:job.id,problem}));await markTried(ownerId,job,hash);return null;}
  // The CV summary stays the candidate's own words; only the letter is written for the job.
  return {letter,cvSummary:templateApplication(profile,job).cvSummary,questions:result.questions,fit:result.fit,language,generated:true,generatedLetter:letter} satisfies Partial<Application>;
 }catch(error){
  if(error instanceof AgentLetterBudgetExceeded){
   console.warn('agent_letter_budget',JSON.stringify({job:job.id,reason:'daily_spend'}));
   return null;
  }
  const status=(error as {status?:number}).status;
  console.warn('agent_letter_failed',JSON.stringify({job:job.id,status}));
  // Temporary provider trouble (rate limit, timeout, outage) may be retried later.
  if(status&&![429,500,502,503,504].includes(status))await markTried(ownerId,job,hash);
  return null;
 }
}

// A draft may be rewritten only while it is still Hirlo's own unedited text.
function rewritable(application:Application,job:Job){
 if(application.status!=='draft'||application.approvedAt||application.externalDelivery||application.answers!==undefined)return false;
 if(application.generated&&application.generatedLetter===application.letter)return true;
 return !application.questions?.length&&!application.fit?.length&&
  (!!application.tailoredLetterSource||isTemplateLetter(application,job)||isOutdatedTemplate(application,job));
}

export async function ensureAgentDraft(ownerId:string,profile:Profile,job:Job,refresh:boolean):Promise<Draft>{
 if(!agentLettersEnabled())return fallback(ownerId,profile,job,refresh);
 const db=database();
 const read=()=>db.prepare('SELECT data FROM applications WHERE owner_id=? AND job_id=?').bind(ownerId,job.id).first<{data:string}>();
 const existing=await read();
 if(existing){
  const application=JSON.parse(existing.data) as Application;
  if(!refresh||!rewritable(application,job))return fallback(ownerId,profile,job,refresh);
  // A tailored letter for the same profile facts is kept, including its open questions.
  if(application.generated&&sameProfileFacts(application.profile,profile))return {application,created:false};
  const written=await write(ownerId,profile,job);
  if(!written)return fallback(ownerId,profile,job,refresh);
  const updated=await replaceDraft(ownerId,job,existing,application,{...written,profile,tailoredLetterSource:undefined});
  return updated?{application:updated,created:false}:fallback(ownerId,profile,job,refresh);
 }
 const written=await write(ownerId,profile,job);
 if(!written)return fallback(ownerId,profile,job,refresh);
 const now=new Date().toISOString(),application:Application={
  ...written,id:ownerId+':'+job.id,jobId:job.id,profile,status:'draft',approvedAt:null,updatedAt:now
 };
 const result=await withApplicationAllowance(ownerId,job.id,()=>db.prepare(
  'INSERT OR IGNORE INTO applications (id,owner_id,job_id,data,updated_at) VALUES (?,?,?,?,?)'
 ).bind(application.id,ownerId,job.id,JSON.stringify(application),now).run());
 if(result.meta?.changes)return {application,created:true};
 return fallback(ownerId,profile,job,refresh);
}

// Drafts that still hold the old template (raw skills field, imported union sections)
// are Hirlo's own text. Replace them with the current template; nothing is sent here.
export async function refreshLegacyDrafts(ownerId:string,profile:Profile,limit=20){
 const rows=await database().prepare(`
  SELECT a.data AS application,j.data AS job FROM applications a JOIN jobs j ON j.id=a.job_id AND j.owner_id=a.owner_id
  WHERE a.owner_id=? AND json_extract(a.data,'$.status')='draft' AND json_extract(a.data,'$.generated') IS NULL
  ORDER BY a.updated_at DESC LIMIT 200
 `).bind(ownerId).all<{application:string;job:string}>();
 let refreshed=0;
 for(const row of rows.results){
  if(refreshed>=limit)break;
  const application=JSON.parse(row.application) as Application,job=JSON.parse(row.job) as Job;
  if(!isOutdatedTemplate(application,job))continue;
  try{
   const draft=await ensureTemplateDraft(ownerId,profile,job,true);
   if(!isOutdatedTemplate(draft.application,job))refreshed++;
  }catch{}
 }
 return refreshed;
}
