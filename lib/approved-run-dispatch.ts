import {applicationReadiness,applicationCountries,prefillApplicationAnswers} from './application-profile';
import {digest,applicationTarget,readApplicationForm,validateAnswers,type FormAnswers} from './recruitee';
import {prepareSubmission,submitApplication} from './submissions';
import {buildApplicationDocuments,getDocument,bucket} from './documents';
import {sameProfileFacts} from './approval';
import {deliveryHistory} from './delivery-history';
import {sponsorshipStatus} from './onboarding';
import {scoredJob} from './match-score';
import {geographyReason} from './geography';
import {portalRecipient,type PortalRecipient} from './portal-recipient';
import {database,HttpError} from './server';
import {profileSchema,type Profile,type Job,type Application,type SavedDocument} from './model';
import type {ApprovedRunItem} from './approved-run-model';
import {missingJobLanguages} from './language-skills';
import {sendApprovedSmartRecruiters} from './smartrecruiters-approved';
import {portalPrivacyNotice} from './portal-privacy';

export type FrozenItem=ApprovedRunItem&{
  snapshotHash:string;documentDigests:{id:string;sha256:string}[];
  letterText?:string;
  driver:'recruitee'|'smartrecruiters';packet?:{id:string;hash:string};recipient?:PortalRecipient;
};
const stable=(value:unknown):unknown=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,stable(v)])):value;
export const frozenHash=(value:unknown)=>digest(JSON.stringify(stable(value)));

export async function approvedItemFacts(ownerId:string,jobId:string){
  const db=database();const [p,j,a]=await Promise.all([
    db.prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>(),
    db.prepare('SELECT data FROM jobs WHERE owner_id=? AND id=?').bind(ownerId,jobId).first<{data:string}>(),
    db.prepare('SELECT data FROM applications WHERE owner_id=? AND job_id=?').bind(ownerId,jobId).first<{data:string}>(),
  ]);
  if(!p||!j||!a)throw new HttpError(400,'Lagre profilen og søknadsutkastet først.');
  return {profile:profileSchema.parse(JSON.parse(p.data)),job:JSON.parse(j.data) as Job,application:JSON.parse(a.data) as Application};
}

function checkFacts(profile:Profile,job:Job,application:Application){
  const missing=missingJobLanguages(profile,job.content);if(missing.length)throw new HttpError(422,'Hoppet over: krav om '+missing.join(', ')+', som ikke er oppgitt i profilen.');
  const readiness=applicationReadiness(profile,job);
  if(!readiness.ready)throw new HttpError(400,'Klargjør søknadsprofilen: '+readiness.missing.join(' · '));
  if(job.expires&&Date.parse(job.expires)<=Date.now())throw new HttpError(410,'Stillingen er utløpt.');
  if(!sameProfileFacts(profile,application.profile))throw new HttpError(409,'CV-profilen er endret. Lagre søknadsutkastet med den oppdaterte profilen først.');
  if(!application.letter.trim()||application.questions?.length)throw new HttpError(400,'Fullfør søknadsteksten og avklar spørsmålene først.');
  const scored=scoredJob(profile,job),score=scored.match?.score||0;
  if(!geographyReason(profile,job)||score<=20||score<profile.preferences.minMatchScore)throw new HttpError(422,'Stillingen må passe landvalgene og ha matchscore over den valgte grensen.');
  return score;
}

async function documentDigests(ownerId:string,documents:SavedDocument[]){
  return Promise.all(documents.map(async document=>{const stored=await getDocument(ownerId,document.id),object=await bucket().get(stored.key);if(!object)throw new HttpError(404,'Et dokument i søknadspakken mangler.');const bytes=await object.arrayBuffer();return {id:document.id,sha256:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')};}));
}

export async function prepareApprovedItem(ownerId:string,input:{jobId:string;fields:FormAnswers;acknowledgeUnknownSponsorship:boolean}):Promise<FrozenItem>{
  const {profile,job,application}=await approvedItemFacts(ownerId,input.jobId);const matchScore=checkFacts(profile,job,application);
  if(await deliveryHistory(ownerId,job.id))throw new HttpError(409,'Stillingen har allerede en innsending eller et uavklart resultat.');
  const countries=applicationCountries(job);if(countries.length!==1)throw new HttpError(422,'Arbeidslandet må være entydig før bakgrunnsinnsending.');const country=countries[0];
  const right=profile.applicationProfile?.workRights.find(r=>r.country===country);
  const sponsorship=sponsorshipStatus(job);
  if((right?.authorized==='no'||right?.sponsorship==='yes')&&sponsorship==='unavailable')throw new HttpError(422,'Arbeidsgiveren tilbyr ikke nødvendig sponsing.');
  if((right?.authorized==='no'||right?.sponsorship==='yes')&&sponsorship==='unknown'&&!input.acknowledgeUnknownSponsorship)throw new HttpError(422,'Sponsing er ikke oppgitt. Bekreft særskilt om denne konkrete søknaden skal sendes for å avklare det.');
  if((right?.authorized==='no'||right?.sponsorship==='yes')&&sponsorship==='unknown'&&!/(require|need).{0,35}sponsor|trenger.{0,30}spons/i.test(application.letter))throw new HttpError(422,'Brevet må opplyse tydelig at du trenger sponsing før en slik søknad kan legges i kø.');
  let documents:SavedDocument[],packet:FrozenItem['packet'],recipient:PortalRecipient|undefined,driver:FrozenItem['driver'],answers:FrozenItem['answers'],letterText:string|undefined,privacyNotice:FrozenItem['privacyNotice'];
  const target=job.applicationUrl||job.url;
  if(applicationTarget(target)){
    driver='recruitee';const form=await readApplicationForm(job);const norm=(value:string)=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
    if(norm(form.title)!==norm(job.title)||norm(form.company)!==norm(job.company))throw new HttpError(409,'Stillingen eller mottakeren er endret hos arbeidsgiveren.');
    const known=prefillApplicationAnswers(profile,job,form.questions);
    if(Object.entries(known).some(([id,value])=>typeof value==='boolean'&&input.fields[id]!==undefined&&input.fields[id]!==value))throw new HttpError(400,'Et svar motsier den bekreftede søknadsprofilen. Oppdater profilen først.');
    const fields={...known,...input.fields};
    answers=form.questions.filter(q=>fields[q.id]!==undefined).map(q=>({label:q.label,value:String(fields[q.id])}));
    validateAnswers(form,profile,fields);const prepared=await prepareSubmission(ownerId,job.id,fields);
    if(prepared.status!=='ready')throw new HttpError(409,'Søknaden er allerede sendt eller venter på avklaring.');
    documents=prepared.documents;packet={id:prepared.id,hash:prepared.hash};
  }else{
    if(Object.keys(input.fields).length)throw new HttpError(422,'Portalsvar må kontrolleres i det konkrete skjemaet.');
    recipient=await portalRecipient(job);
    if(!recipient)throw new HttpError(422,'Bakgrunnskøen støtter ikke denne portaladressen.');
    privacyNotice=await portalPrivacyNotice(recipient);
    // The real hiring-message control rejects semicolons. Freeze the same
    // punctuation-normalized text in both the reviewed PDF and sent message.
    letterText=application.letter.replace(/;/g,'.');
    driver='smartrecruiters';documents=await buildApplicationDocuments(ownerId,{...application,letter:letterText},job);
  }
  return {jobId:job.id,title:job.title,company:job.company,location:job.location,target,matchScore,state:'queued',documents,answers,privacyNotice,driver,packet,recipient,letterText,documentDigests:await documentDigests(ownerId,documents),snapshotHash:await frozenHash({profile,job,application})};
}

export async function verifyApprovedItem(ownerId:string,item:FrozenItem){
  if(item.driver==='smartrecruiters'&&typeof item.letterText!=='string')throw new HttpError(409,'Forhåndsvis søknadspakken på nytt, slik at brevet følger portalens tekstformat.');
  const facts=await approvedItemFacts(ownerId,item.jobId);checkFacts(facts.profile,facts.job,facts.application);
  if(await frozenHash(facts)!==item.snapshotHash)throw new HttpError(409,'Stillingen, profilen eller søknaden er endret. Kontroller en ny pakke før sending.');
  if(await frozenHash(await documentDigests(ownerId,item.documents))!==await frozenHash(item.documentDigests))throw new HttpError(409,'Dokumentene er endret etter gjennomgangen.');
  return facts;
}

export async function dispatchApprovedItem(ownerId:string,item:FrozenItem,authorize:()=>Promise<void>,beforeDispatch:()=>Promise<void>){
  const facts=await verifyApprovedItem(ownerId,item);await authorize();
  if(item.driver==='recruitee'){
    if(!item.packet)throw new HttpError(409,'Den godkjente søknadspakken mangler.');
    const sent=await submitApplication(ownerId,item.packet.id,item.packet.hash,async()=>{await authorize();await beforeDispatch();});
    return {state:sent.status==='submitted'?'submitted' as const:sent.status==='unknown'||sent.status==='sending'?'unknown' as const:'blocked' as const,receipt:sent.receipt,message:sent.error};
  }
  return sendApprovedSmartRecruiters(ownerId,facts.job,{...facts.application,letter:item.letterText!},item.documents,item.recipient!,authorize,beforeDispatch,item.privacyNotice);
}
