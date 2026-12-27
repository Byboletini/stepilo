'use client';
import {hasOutdatedLetterText} from '@/lib/tailored-letter';
import AuthenticationSettings from './components/authentication-settings';
import ApprovedRunsPanel from './components/approved-runs';
import HomeDashboard,{ApplicationProgressBar} from './components/home-dashboard';
import ProfileOverview from './components/profile-overview';
import {applicationProgress,applicationPhaseLabels,applicationPhaseTone,approvedStatesFromRuns,matchesApplicationFilter,type ApplicationFilter} from '@/lib/application-progress';
import type {ApprovedRun} from '@/lib/approved-run-model';
import ApplicationReport from './components/application-report';
import ApplicationHelpPopup from './components/application-help-popup';
import ApplicationContinuation from './components/application-continuation';
import {personNameInText} from '@/lib/person-name';
import {needsEmployerBrowser} from '@/lib/portal-challenge';
import {applicationCapability} from '@/lib/application-capability';
import {letterLanguageFor} from '@/lib/letter-language';
import {applicationReadiness} from '@/lib/application-profile';
import {supportedPortal} from '@/lib/portal-host';
import {applicationFollowUp} from '@/lib/application-follow-up';
import {recruiteeLocationRequired} from '@/lib/recruitee-location';
import {approvalHash,sameProfileFacts} from '@/lib/approval';
import type {ApprovedItemState} from '@/lib/approved-run-model';

import {useI18n,LanguageSelector} from '@/app/components/i18n';
import {cvLanguage,localizedProfileText} from '@/lib/profile-text';
import {isLocale,languageNames,locales,translate,type Locale} from '@/lib/i18n';
import {ApplicationReadiness} from './components/application-profile';
import OnboardingWizard,{type AgentState} from './components/onboarding';
import SetupHelp from './components/setup-help';
import {hasSearchPreferences,selectedRoles} from '@/lib/roles';
import {Pricing} from './components/pricing';
import type {BillingSummary} from '@/lib/plans';
import {InstallApp} from './components/app-install';
import {MatchDetails,MatchPreferences} from './components/match-score';
import {scoredJob,compareMatches} from '@/lib/match-score';
import {geographyReason,geographyLabel} from '@/lib/geography';
import React, {useEffect,useRef,useState,useMemo,useCallback} from 'react';
import {ArrowUpRight,ArrowRight,Check,ChevronRight,ChevronDown,Plus,X,House,UserRound,FileText,Compass,Send,Settings2,Sparkles,BriefcaseBusiness,MapPin,GraduationCap,Mail,Download,Save,Trash2,ShieldCheck,Clock,ExternalLink,CheckCircle2,LoaderCircle,PanelLeftClose,Menu,Search,Copy,LogOut,Info,Bell,FolderOpen,CreditCard} from 'lucide-react';
import {readApiJson} from '@/lib/client-response';
import PortalBrowser from './components/portal-browser';
import DesktopPortalButton from './components/desktop-portal';
import BrowserSettings from './components/browser-settings';
import AccountSettings from './components/account-settings';
import DocumentsVault from './components/documents-vault';
import NotificationCenter,{PushSettings} from './components/notification-center';
import ApplicationSubmit from './components/application-submit';
import AISettings from './components/ai-settings';
import WritingAssistant from './components/writing-assistant';
import RolePicker from './components/role-picker';
import CvStart from './components/cv-start';
import CvImport from './components/cv-import';
import AiCvBuilder from './components/ai-cv-builder';
import {cvHeadingKeys,cvPresentationDirection,type CvPresentation} from '@/lib/ai-cv-languages';
import GeographyPreferences from './components/geography-preferences';
import JobSourceControls from './components/job-source-controls';
import SemanticJobSearch from './components/semantic-job-search';
import {searchFeedback} from '@/lib/search-feedback';
import {sourceLabel,jobSource} from '@/lib/job-sources';
import {SearchControls,SearchPreferences,type SearchInfo} from './components/search-controls';
import {emptyProfile,profileText,type Profile,type Entry,type Job,type Application,type SavedDocument,type ApplicationSubmission,type JobNotification,type PortalSession} from '@/lib/model';

type View='application-profile'|'home'|'profile'|'cv'|'jobs'|'applications'|'settings'|'documents'|'notifications'|'billing';
const nav=[
 {id:'home',label:'Oversikt',icon:House},
 {id:'jobs',label:'Stillinger',icon:Compass},
 {id:'applications',label:'Søknader',icon:Send},
 {id:'cv',label:'CV-bygger',icon:FileText},
] as const;
const titles:Record<View,string>={'application-profile':'Søknadsprofil',home:'Oversikt',profile:'Min profil',cv:'CV-bygger',jobs:'Stillinger',applications:'Søknader',settings:'Innstillinger',documents:'Dokumenter',notifications:'Varsler',billing:'Planer og priser'};
const blankJob={title:'',company:'',location:'',url:'',content:''};
function escapeHtml(s:string){return s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));}
function download(data:string,name:string,type='application/json'){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function documentHtml(p:Profile,summary=p.summary,locale:Locale='nb'){const t=(text:string)=>translate(locale,text);const section=(title:string,text:string)=>text?`<section><h2>${title}</h2><p>${escapeHtml(text).replace(/\n/g,'<br>')}</p></section>`:'';const entries=(list:Entry[])=>list.map(e=>`<section><h3>${escapeHtml(e.title)}</h3><div class="meta">${escapeHtml(e.organization)}${e.period?' · '+escapeHtml(e.period):''}</div><p>${escapeHtml(e.description).replace(/\n/g,'<br>')}</p></section>`).join('');return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><title>CV – ${escapeHtml(p.name)}</title><style>@page{size:A4;margin:19mm}body{font:11pt/1.55 Arial,sans-serif;color:#182b24;max-width:760px;margin:35px auto}h1{font-size:29pt;margin:0}h2{font-size:11pt;text-transform:uppercase;letter-spacing:1px;border-bottom:1px solid #dce1dd;padding-bottom:6px;margin-top:25px}h3{font-size:11pt;margin:12px 0 0}p{white-space:normal;margin:7px 0}.meta{color:#59655f}.headline{font-size:14pt}.contact{font-size:10pt}section{break-inside:avoid}@media print{body{margin:0}}</style></head><body><h1>${escapeHtml(p.name)}</h1><p class="headline">${escapeHtml(p.headline)}</p><p class="contact">${escapeHtml([p.email,p.phone,p.location].filter(Boolean).join(' · '))}</p>${section(t('Profil'),summary)}${p.experience.length?'<h2>'+escapeHtml(t('Arbeidserfaring'))+'</h2>'+entries(p.experience):''}${p.education.length?'<h2>'+escapeHtml(t('Utdanning'))+'</h2>'+entries(p.education):''}${section(t('Kompetanse'),p.skills)}${section(t('Språk'),p.languages)}</body></html>`;}
function Field({label,value,onChange,area=false,placeholder='',type='text',required=false,maxLength=4000}:{label:string;value:string;onChange:(s:string)=>void;area?:boolean;placeholder?:string;type?:string;required?:boolean;maxLength?:number}){ const i18n=useI18n(); return <label className="field"><span>{label}{required&&<span className="required"> *</span>}</span>{area?<textarea value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} maxLength={maxLength} rows={4}/>:<input type={type} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} maxLength={maxLength} required={required}/>}</label>;}
function Modal({title,children,onClose}:{title:string;children:React.ReactNode;onClose:()=>void}){ const i18n=useI18n(); const ref=useRef<HTMLDialogElement>(null);useEffect(()=>{ref.current?.showModal();},[]);return <dialog ref={ref} onCancel={onClose} onClick={e=>{if(e.target===e.currentTarget)onClose();}} className="modal"><div className="modal-head"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label={i18n.t("Lukk")}><X size={20}/></button></div>{children}</dialog>;}
function SettingsDisclosure({title,children}:{title:string;children:React.ReactNode}){
 const [opened,setOpened]=useState(false);
 return <details className="workspace-details" onToggle={event=>{if(event.currentTarget.open)setOpened(true);}}>
  <summary>{title}</summary>
  {opened&&<div className="workspace-settings-content">{children}</div>}
 </details>;
}
function CVPaper({profile:p,presentation}:{profile:Profile;presentation?:CvPresentation}){
 const i18n=useI18n(),locale=cvLanguage(p,i18n.locale);
 const t=(text:string)=>presentation?.headings[cvHeadingKeys[text as keyof typeof cvHeadingKeys]]||translate(locale,text);
 const contact=[p.email,p.phone,p.location].filter(Boolean).join(' · ');
 return <article className="cv-paper" lang={presentation?.tag||locale} dir={presentation?cvPresentationDirection(presentation):undefined} aria-label={i18n.t("Forhåndsvisning av CV")}>
  <div className="paper-accent"/><h2>{p.name||t("Ditt navn")}</h2>
  {p.headline&&<div className="paper-headline">{p.headline}</div>}
  {contact&&<div className="paper-contact">{contact}</div>}
  {p.summary&&<><h3>{t("Profil")}</h3><p>{p.summary}</p></>}
  {([['experience','Arbeidserfaring'],['education','Utdanning']] as const).map(([key,label])=>p[key].length>0&&<React.Fragment key={key}>
   <h3>{t(label)}</h3>{p[key].map(entry=><section key={entry.id}>
    {entry.title&&<h4>{entry.title}</h4>}
    <div className="paper-meta">{[entry.organization,entry.period].filter(Boolean).join(' · ')}</div>
    {entry.description&&<p>{entry.description}</p>}
   </section>)}
  </React.Fragment>)}
  {p.skills&&<><h3>{t("Kompetanse")}</h3><p>{p.skills}</p></>}
  {p.languages&&<><h3>{t("Språk")}</h3><p>{p.languages}</p></>}
 </article>;
}

export default function Workspace({user,admin=false,signInUrl,reviewJobId}:{user:{name:string;email:string}|null;admin?:boolean;signInUrl:string;reviewJobId?:string}){ const i18n=useI18n();
 const reviewOpened=useRef<string|null>(null);
 const [helpContinuation,setHelpContinuation]=useState<{job:Job;sessionId:string;message:string;uncertain?:boolean}|null>(null);
 const [approvedStatuses,setApprovedStatuses]=useState<Record<string,ApprovedItemState>>({});
 const [applicationQueueAvailable,setApplicationQueueAvailable]=useState<boolean|null>(null);
 const [applicationFilter,setApplicationFilter]=useState<ApplicationFilter>('all');
 const [requestedReview,setRequestedReview]=useState<{jobId:string;revision:string;attempt:number}|null>(null);
 const preparing=useRef(false);
 const openingJob=useRef(false);
 const [formCheck,setFormCheck]=useState<{jobId:string;count:number}|null>(null);
 const [applicationStatusReady,setApplicationStatusReady]=useState(false),[applicationStatusError,setApplicationStatusError]=useState(false);
 const receiveApprovedStatuses=useCallback((states:Record<string,ApprovedItemState>,available?:boolean)=>{if(available!==undefined)setApplicationQueueAvailable(available);setApprovedStatuses(states);setApplicationStatusReady(true);setApplicationStatusError(false);},[]);
 const failApprovedStatuses=useCallback(()=>{setApplicationStatusReady(false);setApplicationStatusError(true);},[]);
 const refreshApplicationStatus=useCallback(async(signal?:AbortSignal)=>{
  try{const response=await fetch('/api/approved-runs',{credentials:'same-origin',signal});if(!response.ok)throw Error();const value=await response.json() as {available:boolean;runs:ApprovedRun[]};if(!Array.isArray(value.runs))throw Error();if(signal?.aborted)return false;receiveApprovedStatuses(approvedStatesFromRuns(value.runs),value.available===true);return value.runs.some(run=>['queued','running'].includes(run.state));}catch{if(!signal?.aborted)failApprovedStatuses();return false;}
 },[receiveApprovedStatuses,failApprovedStatuses]);
 const [billing,setBilling]=useState<BillingSummary|null>(null);
 const [portalSessions,setPortalSessions]=useState<PortalSession[]>([]);const [browserConnected,setBrowserConnected]=useState(false);const [browserOperator,setBrowserOperator]=useState(false);
 const [documents,setDocuments]=useState<SavedDocument[]>([]);const [submissions,setSubmissions]=useState<ApplicationSubmission[]>([]);const [notifications,setNotifications]=useState<JobNotification[]>([]);const [pushReady,setPushReady]=useState(false);const [publicPushKey,setPublicPushKey]=useState<string|null>(null);
 const [language,setLanguage]=useState<Locale>('nb');const [profileWritingLanguage,setProfileWritingLanguage]=useState<Locale|null>(null);const [answers,setAnswers]=useState<{question:string;answer:string}[]>([]);const [sourceFilter,setSourceFilter]=useState('all');
 const [searchInfo,setSearchInfo]=useState<SearchInfo>({lastSearch:null,source:null});const [tone,setTone]=useState<'profesjonell'|'personlig'|'kort'>('profesjonell');const [fit,setFit]=useState<{requirement:string;evidence:string}[]>([]);const generationRef=useRef(0);
 const [agent,setAgent]=useState<AgentState|null>(null);const [setupStep,setSetupStep]=useState<number|undefined>();
 const [setupReturnView,setSetupReturnView]=useState<View|null>(null);
 const [view,setView]=useState<View>(reviewJobId?'applications':'home');const [profile,setProfile]=useState<Profile>(()=>({...emptyProfile,name:user?.name||'',email:user?.email||''}));
 const [jobCountryCounts,setJobCountryCounts]=useState<Record<string,number>>({});
 const workspaceLoaded=useRef(false);
 const [jobs,setJobs]=useState<Job[]>([]);const [applications,setApplications]=useState<Application[]>([]);const [aiReady,setAiReady]=useState(false);const [aiShared,setAiShared]=useState(false);const [aiCvPilot,setAiCvPilot]=useState(false);const [loading,setLoading]=useState(!!user);const [busy,setBusy]=useState('');const [dirty,setDirty]=useState(false);const [saved,setSaved]=useState(false);const [notice,setNotice]=useState<{text:string;error?:boolean}|null>(null);const [loadError,setLoadError]=useState('');
 const [menu,setMenu]=useState(false);const [cvTab,setCvTab]=useState('person');const [modal,setModal]=useState<null|'job'|'help'|'delete'|'ai'|'ai-connection'>(null);const [jobForm,setJobForm]=useState(blankJob);const [query,setQuery]=useState('');const [selected,setSelected]=useState<Job|null>(null);const [letter,setLetter]=useState('');const [cvSummary,setCvSummary]=useState('');const [notes,setNotes]=useState('');const [suggestion,setSuggestion]=useState<{summary?:string;skills?:string;questions:string[]}|null>(null);const [questions,setQuestions]=useState<string[]>([]);const [deleteText,setDeleteText]=useState('');
 useEffect(()=>{setProfile(p=>({...p,preferences:{...p.preferences,uiLanguage:i18n.locale}}));},[i18n.locale]);
 const documentLanguage=cvLanguage(profile,i18n.locale);
 const progress=useMemo(()=>applicationProgress(applications,submissions,portalSessions,approvedStatuses,notifications),[applications,submissions,portalSessions,approvedStatuses,notifications]);
 function followUpFor(job:Job,draft?:Application){
  const phase=progress.phases[job.id];
  if(!phase)return;
  const latest=submissions.find(s=>s.jobId===job.id);
  const latestNotice=notifications.find(n=>n.jobId===job.id&&(n.applicationStatus==='needs_review'||n.applicationStatus==='ready'));
  const reason=latestNotice?.applicationReason;
  return applicationFollowUp({job,profile,phase,message:reason?.includes(recruiteeLocationRequired)?reason:latest?.status==='failed'&&latest.error||latestNotice?.applicationMessage,
   failedSubmission:latest?.status==='failed',browserConnected,draftQuestions:draft?.questions});
 }
 function deliveryLabel(jobId:string,approved=false){const phase=progress.phases[jobId];if(!applicationStatusReady&&!['confirmed','reported','uncertain','processing'].includes(phase||''))return i18n.t(applicationStatusError?'Status må oppdateres':'Henter søknadsstatus …');return i18n.t(phase?applicationPhaseLabels[phase]:approved?'Godkjent – ikke sendt':'Utkast');}

 function notify(text:string,error=false){setNotice({text:i18n.t(text),error});}
 async function api<T=unknown>(path:string,method='GET',body?:unknown):Promise<T>{
  const workspace=path==='/api/workspace';
  const headers=new Headers({Accept:'application/json'});
  if(workspace)headers.set('X-Hirlo-Workspace','raw-jobs');
  if(body!==undefined)headers.set('Content-Type','application/json');
  const request=()=>fetch(path,{method,credentials:'same-origin',headers,body:body===undefined?undefined:JSON.stringify(body)});
  let response=await request();
  if(workspace&&method==='GET'&&[502,503,504].includes(response.status)){
   await response.body?.cancel();
   response=await request();
  }
  return readApiJson<T>(response,i18n.t(workspace?'Arbeidsområdet kunne ikke lastes akkurat nå. Prøv igjen.':'Noe gikk galt. Prøv igjen.'));
 }
 async function load(preserveProfile=false){if(!user)return;setLoading(true);setLoadError('');try{const data=await api<{agent:AgentState;profile:Profile;billing:BillingSummary;jobCountryCounts:Record<string,number>;jobs:Job[];applications:Application[];aiReady:boolean;aiShared?:boolean;aiCvPilot?:boolean;search:SearchInfo;documents:SavedDocument[];submissions:ApplicationSubmission[];notifications:JobNotification[];pushReady:boolean;publicPushKey:string|null;portalSessions:PortalSession[];browserConnected:boolean;browserOperator:boolean}>('/api/workspace');if(!preserveProfile)setProfile(data.profile.name||data.profile.email?data.profile:{...data.profile,name:user.name,email:user.email});if(isLocale(data.profile.preferences.uiLanguage))i18n.restoreLocale(data.profile.preferences.uiLanguage);setAgent(data.agent||null);setShowStart(!hasSearchPreferences(data.profile)&&!data.jobs.length);setJobs(data.jobs);setJobCountryCounts(data.jobCountryCounts||{});setApplications(data.applications);setBilling(data.billing);setAiReady(data.aiReady);setAiShared(data.aiShared===true);setAiCvPilot(data.aiCvPilot===true);setSearchInfo(data.search);setDocuments(data.documents||[]);setSubmissions(data.submissions||[]);setNotifications(data.notifications||[]);setPushReady(data.pushReady);setPublicPushKey(data.publicPushKey);setPortalSessions(data.portalSessions||[]);setBrowserConnected(data.browserConnected);setBrowserOperator(data.browserOperator);workspaceLoaded.current=true;}catch(e){setLoadError((e as Error).message);}finally{setLoading(false);}}
 useEffect(()=>{load();const linkedView=new URLSearchParams(window.location.search).get('view');if(!reviewJobId&&linkedView&&Object.hasOwn(titles,linkedView))setView(linkedView as View);},[]);
 useEffect(()=>{
  if(!user||reviewJobId||!['home','jobs','applications'].includes(view))return;const controller=new AbortController();let timer:ReturnType<typeof setInterval>|undefined;
  void refreshApplicationStatus(controller.signal).then(active=>{if(active&&!controller.signal.aborted)timer=setInterval(()=>{if(document.visibilityState==='visible')void refreshApplicationStatus(controller.signal).then(stillActive=>{if(!stillActive&&timer)clearInterval(timer);});},30000);});
  return()=>{controller.abort();if(timer)clearInterval(timer);};
 },[user?.email,view,refreshApplicationStatus]);
 useEffect(()=>{
  if(!user||view!=='home')return;
  const controller=new AbortController();
  async function refreshAgent(){
   if(document.visibilityState!=='visible')return;
   try{
    const response=await fetch('/api/agent',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
    if(!response.ok)return;
    const status=await response.json() as AgentState;
    if(!controller.signal.aborted)setAgent(status);
   }catch{}
  }
  void refreshAgent();
  const timer=setInterval(refreshAgent,60000);
  window.addEventListener('focus',refreshAgent);
  return()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',refreshAgent);};
 },[user?.email,view]);
 useEffect(()=>{
  if(!user||reviewJobId)return;
  const controller=new AbortController();let checking=false;
  async function refreshNotifications(){
   if(document.visibilityState!=='visible'||checking)return;checking=true;
   try{const response=await fetch('/api/notifications',{credentials:'same-origin',cache:'no-store',signal:controller.signal});if(!response.ok)return;const data=await response.json() as {notifications:JobNotification[]};if(!controller.signal.aborted&&Array.isArray(data.notifications))setNotifications(data.notifications);}catch{}finally{checking=false;}
  }
  const timer=setInterval(refreshNotifications,30000);
  window.addEventListener('focus',refreshNotifications);document.addEventListener('visibilitychange',refreshNotifications);
  return()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',refreshNotifications);document.removeEventListener('visibilitychange',refreshNotifications);};
 },[user?.email,reviewJobId]);
 useEffect(()=>{if(!notice)return;const id=setTimeout(()=>setNotice(null),5500);return()=>clearTimeout(id);},[notice]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 function openSetupStep(step:number){if(view!=='application-profile')setSetupReturnView(view);setSetupStep(step);setView('application-profile');setMenu(false);window.scrollTo({top:0,behavior:'instant'});}
 function openApplicationProfile(){if(reviewJobId){window.location.assign('/?view=application-profile');return;}setSetupStep(undefined);setSetupReturnView(view==='application-profile'?null:view);setView('application-profile');setMenu(false);window.scrollTo({top:0,behavior:'instant'});}
 function navigate(to:View){if(reviewJobId){window.location.assign('/?view='+to);return;}setSetupReturnView(null);generationRef.current++;setView(to);setSelected(null);origin.current=null;setMenu(false);window.scrollTo({top:0,behavior:'instant'});}
 function update(patch:Partial<Profile>){setProfile(p=>({...p,...patch}));setDirty(true);setSaved(false);}
 async function persistProfile(searching=false){if(!user)throw Error('Logg inn for å lagre profilen din.');if(loadError)throw Error('Last arbeidsområdet på nytt før du lagrer, så tidligere data ikke overskrives.');await api('/api/profile','PUT',{...profile,preferences:{...profile.preferences,uiLanguage:i18n.locale}});if(hasSearchPreferences(profile)&&!searching)setShowStart(false);setDirty(false);setSaved(true);}
 async function saveApplicationProfile(next:Profile){if(!user)throw Error('Logg inn for å lagre søknadsprofilen.');if(loadError)throw Error('Last arbeidsområdet på nytt før du lagrer.');await api('/api/profile','PUT',next);setProfile(next);if(hasSearchPreferences(next))setShowStart(false);setDirty(false);setSaved(true);if(next.applicationProfile?.reviewedAt&&setupReturnView){setView(setupReturnView);setSetupReturnView(null);}}
 async function saveWizardProfile(next:Profile){if(!user||loadError)throw Error('Logg inn og last arbeidsområdet før du lagrer.');await api('/api/profile','PUT',next);setProfile(next);if(hasSearchPreferences(next))setShowStart(false);setDirty(false);setSaved(true);setAgent(await api<AgentState>('/api/agent'));}
 async function completeWizardProfile(next:Profile,authorizeBrowser=false,authorizePortalAccounts=false){await saveWizardProfile(next);setAgent(await api<AgentState>('/api/agent','POST',{action:'activate',confirm:true,authorizeAutomatic:next.onboarding?.mode==='automatic',authorizeBrowser,authorizePortalAccounts}));setView(setupReturnView||'home');setSetupReturnView(null);notify('Profiloppsettet er lagret. Agenten er aktivert med valgene dine.');}
 async function pauseApplicationAgent(){try{await api('/api/agent','POST',{action:'pause'});setAgent(prev=>prev?{...prev,enabled:false}:null);notify('Søknadsagenten er pauset.');}catch(e){notify((e as Error).message,true);}}
 async function saveProfile(){setBusy('save');try{await persistProfile();notify('Profilen din er lagret.');}catch(e){notify((e as Error).message,true);}finally{setBusy('');}}
 function exportCV(word=false,p=profile,summary=p.summary){if(!p.name.trim()){notify('Legg inn navnet ditt før du eksporterer CV-en.',true);return;}const html=documentHtml(p,summary,cvLanguage(p,i18n.locale));if(word){download(html,`CV-${p.name.replace(/[^\p{L}\p{N}-]/gu,'-')}.doc`,'application/msword');return;}const win=window.open('','_blank');if(!win){notify('Tillat åpning av utskriftsvinduet for å lagre som PDF.',true);return;}win.opener=null;win.document.open();win.document.write(html);win.document.close();win.focus();setTimeout(()=>win.print(),350);}
 function editEntry(kind:'experience'|'education',id:string,patch:Partial<Entry>){update({[kind]:profile[kind].map(e=>e.id===id?{...e,...patch}:e)});}
 function addEntry(kind:'experience'|'education'){update({[kind]:[...profile[kind],{id:crypto.randomUUID(),title:'',organization:'',period:'',description:''}]});}
 async function addJob(event:React.FormEvent){event.preventDefault();setBusy('job');try{const {job,duplicate}=await api<{job:Job;duplicate?:boolean}>('/api/jobs','POST',jobForm);setJobs(j=>[job,...j.filter(existing=>existing.id!==job.id)]);setModal(null);setJobForm(blankJob);notify(duplicate?i18n.t("Denne stillingen er allerede lagret. Den eksisterende annonsen er beholdt."):i18n.t("Stillingen er lagt til."));}catch(e){notify((e as Error).message,true);}finally{setBusy('');}}
 async function openJob(job:Job,savedApplication=false,draftOverride?:Application,prepare=false){setRequestedReview(null);const opening=++generationRef.current;setFormCheck(null);if(!savedApplication&&(job.source==='nav'||job.source==='employer')){setBusy('verify');try{const verified=await api<{job:Job}>('/api/jobs/verify','POST',{id:job.id});if(prepare&&((verified.job.applicationUrl||verified.job.url)!==(job.applicationUrl||job.url)||verified.job.company!==job.company||verified.job.title!==job.title)){
   prepare=false;notify('Stillingen er oppdatert. Kontroller arbeidsgiver og stilling før du fortsetter.');
  }
  job=verified.job;setJobs(list=>list.map(j=>j.id===job.id?job:j));}catch(e){notify((e as Error).message,true);await load(true);return;}finally{setBusy('');}}if(opening!==generationRef.current)return;
 let draft=draftOverride||applications.find(a=>a.jobId===job.id);
 if(draft?.letter&&draft.status==='draft'&&!draft.generated&&hasOutdatedLetterText(draft.letter)){
  try{
   const {application}=await api<{application:Application|null}>('/api/applications','PATCH',{jobId:job.id});
   if(opening!==generationRef.current)return;
   if(application){
    draft=application;
    setApplications(prev=>[application,...prev.filter(a=>a.jobId!==job.id)]);
   }
  }catch(error){
   if(opening!==generationRef.current)return;
   notify((error as Error).message,true);
  }
 }
 origin.current=view==='jobs'||view==='home'?{view,y:window.scrollY}:null;setSelected(job);setLanguage(draft?.language||(draft?'nb':letterLanguageFor(profile,job)));setLetter(personNameInText(draft?.letter||'',draft?.profile.name||profile.name));setCvSummary(draft?.cvSummary||profile.summary);setQuestions(draft?.questions||[]);setFit(draft?.fit||[]);setAnswers(draft?.answers||[]);setView('applications');window.scrollTo({top:0,behavior:'instant'});
 if(prepare)await prepareApplication(job,draft,true);
 }
 async function ai(action:'profile'|'letter'){if(action==='letter'&&letter.trim()&&!window.confirm(i18n.t("Lage et nytt forslag som erstatter teksten i editoren? Lagre utkastet først hvis du vil beholde teksten.")))return;const generationId=++generationRef.current;setBusy('ai');try{const {result}=await api<{result:{summary?:string;skills?:string;letter?:string;cvSummary?:string;questions:string[];fit?:{requirement:string;evidence:string}[]}}>('/api/ai','POST',{action,profile,notes,job:selected||undefined,tone,language:action==='profile'?(profileWritingLanguage||documentLanguage):language});if(generationId!==generationRef.current)return;if(action==='profile'){setSuggestion(result);setModal('ai');}else{setLetter(result.letter||'');setCvSummary(result.cvSummary||'');setQuestions(result.questions);setFit(result.fit||[]);}notify('Forslaget er klart. Kontroller fakta før du bruker det.');}catch(e){notify((e as Error).message,true);}finally{setBusy('');}}
 async function saveApplication(){if(!selected)return;if(persistedSubmissionDraft){notify('Søknaden er allerede lagret.');return;}if(answers.some(a=>!a.question.trim()&&a.answer.trim())){notify('Skriv spørsmålet som hører til svaret før du lagrer.',true);return;}setBusy('application');try{await persistProfile();const {application}=await api<{application:Application}>('/api/applications','POST',{jobId:selected.id,language,letter,cvSummary,questions,fit,answers:answers.filter(a=>a.question.trim()||a.answer.trim())});setApplications(prev=>[application,...prev.filter(a=>a.id!==application.id)]);notify(i18n.t("Søknadsutkastet er lagret."));}catch(e){notify((e as Error).message,true);}finally{setBusy('');}}
 async function runSearch(){setBusy('search');try{await persistProfile(true);const result=await api<{search:SearchInfo['lastSearch']}>('/api/search/sync','POST',{});await load(true);const feedback=searchFeedback(result.search);notify(feedback.message,feedback.failed);}catch(e){notify((e as Error).message,true);await load(true);}finally{setBusy('');}}
 function mergeDocuments(docs:SavedDocument[]){setDocuments(prev=>[...docs,...prev.filter(d=>!docs.some(n=>n.id===d.id))]);}
 async function saveForSubmission(){if(persistedSubmissionDraft)return persistedSubmissionDraft;if(!selected)throw Error('Velg en stilling.');if(answers.some(a=>!a.question.trim()&&a.answer.trim()))throw Error('Fyll inn spørsmålet som hører til hvert svar.');await persistProfile();const {application}=await api<{application:Application}>('/api/applications','POST',{jobId:selected.id,language,letter,cvSummary,questions,fit,answers:answers.filter(a=>a.question.trim()||a.answer.trim())});setApplications(prev=>[application,...prev.filter(a=>a.id!==application.id)]);return application;}
 async function readNotifications(ids:string[]){try{await api('/api/notifications','PATCH',{ids});setNotifications(prev=>prev.map(n=>ids.includes(n.id)?{...n,readAt:new Date().toISOString()}:n));}catch(e){notify((e as Error).message,true);}}
 async function openNotification(jobId:string){let job=jobs.find(j=>j.id===jobId);if(!job){try{const data=await api<{jobs:Job[];jobCountryCounts:Record<string,number>;applications:Application[]}>('/api/workspace');setJobs(data.jobs);setJobCountryCounts(data.jobCountryCounts||{});setApplications(data.applications);job=data.jobs.find(j=>j.id===jobId);}catch(e){notify((e as Error).message,true);return;}}if(job)await openJob(job);else notify('Stillingen er ikke lenger aktiv. Se flere treff under Stillinger.',true);}
 function openApplicationReview(jobId:string){
  const url='/?'+new URLSearchParams({review:jobId}).toString();
  // Reserve the separate window directly from the click so popup blockers
  // can fall back to the same dedicated page.
  if(window.matchMedia?.('(max-width: 760px)').matches){window.location.assign(url);return;}
  const review=window.open('','_blank','popup,width=1060,height=880');
  if(review){
   review.opener=null;
   review.location.replace(url);
  }else window.location.assign(url);
 }
 async function openApplicationHelp(notice:JobNotification){openApplicationReview(notice.jobId);return true;}
 function showOfficeReceipt(job:Job,session:PortalSession,message?:string){
  setHelpContinuation({job,sessionId:session.id,message:message||i18n.t('Kontroller om arbeidsgiveren ber om en sikkerhetskontroll, og sjekk mottaket.'),uncertain:!!session.delivery});
 }
 const reviewJob=reviewJobId?jobs.find(job=>job.id===reviewJobId):undefined;
 const reviewNotice=reviewJobId?notifications.find(n=>n.jobId===reviewJobId&&['needs_review','ready','unknown'].includes(n.applicationStatus||'')):undefined;
 useEffect(()=>{
  if(!reviewJob||loading||loadError||reviewOpened.current===reviewJob.id)return;
  reviewOpened.current=reviewJob.id;
  void openJob(reviewJob,true);
  const phase=progress.phases[reviewJob.id];
  const office=portalSessions.find(session=>session.jobId===reviewJob.id&&session.recruiteeOffice&&
   (session.delivery?['sending','unknown'].includes(session.delivery.status):reviewNotice?.applicationSessionId===session.id)&&
   session.status==='active'&&Date.parse(session.expiresAt)>Date.now());
  if(office)showOfficeReceipt(reviewJob,office,reviewNotice?.applicationMessage);
  else if(!['confirmed','reported','queued','processing','uncertain'].includes(phase||'')&&reviewNotice?.applicationSessionId&&
   applicationCapability(reviewJob).mode!=='direct'&&Date.parse(reviewNotice.applicationSessionExpiresAt||'')>Date.now()&&!needsEmployerBrowser(reviewNotice.applicationMessage)){
   setHelpContinuation({job:reviewJob,sessionId:reviewNotice.applicationSessionId,message:reviewNotice.applicationReason||reviewNotice.applicationMessage||''});
  }
 },[reviewJob,reviewNotice,loading,loadError,progress.phases,portalSessions]);
 async function exportAll(){try{const response=await fetch('/api/employers',{credentials:'same-origin'});const data=await response.json() as {proposals?:unknown[]};if(!response.ok)throw new Error();download(JSON.stringify({profile,jobs,applications,documents,submissions,notifications,portalSessions,billing,agent,employerSources:data.proposals||[],exportedAt:new Date().toISOString()},null,2),'hirlo-mine-data.json');}catch{notify('Arbeidsgiverforslagene kunne ikke lastes.',true);}}
 async function deleteAll(){if(deleteText!=='SLETT')return;setBusy('delete');try{await api('/api/profile','DELETE');setProfile({...emptyProfile});setJobs([]);setJobCountryCounts({});setApplications([]);setDocuments([]);setSubmissions([]);setNotifications([]);setPortalSessions([]);setDirty(false);setModal(null);setDeleteText('');notify('Profil, stillinger og søknader er slettet.');}catch(e){notify((e as Error).message,true);}finally{setBusy('');}}
 // Keep the saved inventory for applications and export. Current search results
 // must pass today's geographic choices even when showing older saved matches.
 const currentGeographyJobs=useMemo(()=>jobs.filter(job=>!!geographyReason(profile,job)),[jobs,profile]);
 const rankedJobs=useMemo(()=>currentGeographyJobs.map(j=>scoredJob(profile,j)).sort(compareMatches),[currentGeographyJobs,profile]);
 const [onlyRecommended,setOnlyRecommended]=useState(false);
 const [showStart,setShowStart]=useState(false);
 const [newest,setNewest]=useState(false),[unstarted,setUnstarted]=useState(false),[limit,setLimit]=useState(20);
 const origin=useRef<{view:View;y:number}|null>(null);
 const started=(job:Job)=>!!progress.phases[job.id];
 const freshJobs=rankedJobs.filter(j=>!started(j));
 const ordered=newest?[...rankedJobs].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)):rankedJobs;
 useEffect(()=>setLimit(20),[query,sourceFilter,onlyRecommended,newest,unstarted]);
 function resetFilters(){setSourceFilter('all');setQuery('');setOnlyRecommended(false);setUnstarted(false);setNewest(false);}
 const filteredJobs=ordered.filter(j=>!unstarted||!started(j)).filter(j=>!onlyRecommended||j.match?.selected).filter(j=>(sourceFilter==='all'||j.source===sourceFilter)&&(j.title+' '+j.company+' '+j.location).toLocaleLowerCase('nb').includes(query.trim().toLocaleLowerCase('nb')));
 const BtnSpinner=({id}:{id:string})=>busy===id?<LoaderCircle size={17} className="spin"/>:null;
 function canPrepare(job:Job){
  return !['confirmed','reported','processing','queued','uncertain'].includes(progress.phases[job.id])&&
   (applicationCapability(job).mode==='direct'||browserConnected&&supportedPortal(job.applicationUrl||job.url)&&
    !notifications.some(n=>n.jobId===job.id&&n.applicationStatus==='needs_review'&&needsEmployerBrowser(n.applicationMessage)));
 }
 async function startFromList(job:Job){
  if(openingJob.current||preparing.current)return;
  openingJob.current=true;
  try{await openJob(job,false,undefined,true);}
  finally{openingJob.current=false;}
 }
 // Only the native button invokes this in the top-level web view. Links never initiate a fill.
 useEffect(()=>{
  if(!user||reviewJobId||loading||loadError||!applicationStatusReady)return;
  const host=window as Window & {hirloStartJob?:(id:string,title:string,company:string,target:string)=>boolean};
  host.hirloStartJob=(id,title,company,target)=>{
   const job=jobs.find(j=>j.id===id);
   if(!job||job.company!==company||job.title!==title||(job.applicationUrl||job.url)!==target||
      busy||openingJob.current||preparing.current||applications.some(a=>a.jobId===id)||progress.phases[id])return false;
   if(canPrepare(job))void startFromList(job);
   else void openJob(job);
   return true;
  };
  return ()=>{delete host.hirloStartJob;};
 });
 function prepareButton(job:Job,fromList=false){
  const direct=applicationCapability(job).mode==='direct';
  return <div className="hirlo-prepare">
   <button type="button" className="button primary" disabled={!!busy} onClick={()=>fromList?startFromList(job):prepareApplication(job,persistedSubmissionDraft)}>
    <BtnSpinner id="prepare-application"/><Send size={16}/>{i18n.t(busy==='prepare-application'?'Klargjør søknaden …':'Søk med Hirlo')}
   </button>
   <small>{direct?i18n.t('Hirlo klargjør søknaden. Du godkjenner før sending.'):i18n.t('Fyller inn CV, søknad og profilsvar hos {0}. Du godkjenner før sending.',new URL(job.applicationUrl||job.url).hostname)}</small>
  </div>;
 }
 async function prepareApplication(job:Job,saved?:Application,fromList=false){
  if(preparing.current||!canPrepare(job))return;
  const direct=applicationCapability(job).mode==='direct';
  if(!direct&&!applicationReadiness(profile,job).ready){openApplicationProfile();return;}
  const generation=generationRef.current;
  preparing.current=true;
  setBusy('prepare-application');setRequestedReview(null);
  try{
   let draft=saved;
   if(draft&&!sameProfileFacts(draft.profile,profile))draft=undefined;
   if(!draft?.letter.trim()){
    const source=fromList?saved:undefined;
    const text=fromList?source?.letter||'':letter;
    const enteredAnswers=fromList?source?.answers||[]:answers;
    if(enteredAnswers.some(a=>!a.question.trim()&&a.answer.trim()))throw Error('Skriv spørsmålet som hører til svaret før du lagrer.');
    if(!text.trim()&&(source?.letter||!fromList&&selectedDraft?.letter))throw Error('Skriv en søknadstekst eller lag et nytt forslag.');
    await persistProfile();
    if(generation!==generationRef.current)return;
    const locale=fromList?source?.language||letterLanguageFor(profile,job):language;
    if(!text.trim()&&!aiReady){
     draft=(await api<{application:Application}>('/api/applications','PATCH',{jobId:job.id,create:true})).application;
    }else{
     const fields=text.trim()?source||{letter:text,cvSummary,questions,fit}:
      (await api<{result:Pick<Application,'letter'|'cvSummary'|'questions'|'fit'>}>('/api/ai','POST',
       {action:'letter',profile,notes:fromList?'':notes,job,tone,language:locale})).result;
     if(generation!==generationRef.current)return;
     if(!fields.letter?.trim())throw Error('Søknadsteksten mangler. Lag et nytt forslag.');
     draft=(await api<{application:Application}>('/api/applications','POST',{
      jobId:job.id,language:locale,letter:fields.letter,cvSummary:fields.cvSummary||profile.summary,
      questions:fields.questions||[],fit:fields.fit||[],answers:enteredAnswers.filter(a=>a.question.trim())
     })).application;
    }
    const prepared=draft;setApplications(prev=>[prepared,...prev.filter(a=>a.jobId!==job.id)]);
   }
   if(generation!==generationRef.current)return;
   if(!draft.letter.trim()||draft.externalDelivery||!sameProfileFacts(draft.profile,{...profile,preferences:{...profile.preferences,uiLanguage:draft.profile.preferences.uiLanguage}}))
    throw Error('Kontroller søknaden og CV-profilen før du fortsetter.');
   if(draft.profile.preferences.uiLanguage!==profile.preferences.uiLanguage)setProfile(current=>({...current,preferences:{...current.preferences,uiLanguage:draft.profile.preferences.uiLanguage}}));
   setLetter(draft.letter);setCvSummary(draft.cvSummary||draft.profile.summary);setLanguage(draft.language||'nb');
   setQuestions(draft.questions||[]);setFit(draft.fit||[]);setAnswers(draft.answers||[]);
   setRequestedReview({jobId:job.id,revision:draft.updatedAt,attempt:Date.now()});
   window.scrollTo({top:0,behavior:'instant'});
  }catch(error){notify((error as Error).message,true);}
  finally{preparing.current=false;setBusy('');}
 }
 const jobCard=(job:Job)=><article className="job-card" key={job.id}><div className="company-mark">{job.company.slice(0,2).toUpperCase()}</div><div className="job-info"><span className="eyebrow">{job.company}</span><h3>{job.title}</h3><div className="job-meta"><MapPin size={13}/>{job.location||i18n.t("Sted ikke oppgitt")}<span>·</span>{i18n.t(sourceLabel(job.source))}{job.remote?i18n.t(' · Fjernarbeid'):''}{job.importMethod==='manual'?i18n.t(' · lagt til av deg'):''}</div>{job.sourceUrl&&['himalayas','arbeitnow','jobtech','remotli','employer'].includes(job.source)&&<a className="source-attribution" href={job.sourceUrl} target="_blank" rel="noopener noreferrer">{i18n.t("Kilde: ")}{i18n.t(sourceLabel(job.source))} ↗</a>}{!!job.timezoneRestrictions?.length&&<p className="small muted">{i18n.t("Arbeidsgivers tidssoner (UTC): ")}{job.timezoneRestrictions.map(n=>(n>=0?'+':'')+n).join(', ')}</p>}<MatchDetails job={job} profile={profile}/>{job.reasons&&<div className="match-reasons">{job.reasons.map(r=><span key={r}>{r}</span>)}</div>}</div><div className="job-apply-actions">{started(job)&&<span className="pill neutral">{deliveryLabel(job.id)}</span>}{canPrepare(job)&&prepareButton(job,true)}<button className="button secondary compact" onClick={()=>openJob(job,started(job))}>{i18n.t(started(job)?'Åpne søknad':'Se stilling')}<ArrowUpRight size={15}/></button></div></article>;
 const jobsById=useMemo(()=>new Map(jobs.map(job=>[job.id,job])),[jobs]);
 const visibleApplications=useMemo(()=>{
  if(view!=='applications'||selected)return [];
  const filtered=applications.filter(a=>matchesApplicationFilter(progress.phases[a.jobId]||'draft',applicationFilter));
  if(applicationFilter!=='all')return filtered;
  const needsFollowUp=(a:Application)=>matchesApplicationFilter(progress.phases[a.jobId]||'draft','follow-up');
  return filtered.sort((a,b)=>Number(needsFollowUp(b))-Number(needsFollowUp(a)));
 },[view,selected,applications,progress.phases,applicationFilter]);
 const selectedDraft=applications.find(a=>a.jobId===selected?.id);
 const selectedFollowUp=selected&&followUpFor(selected,selectedDraft);
 const persistedSubmissionDraft=selectedDraft&&selectedDraft.letter===letter&&
  (selectedDraft.cvSummary||selectedDraft.profile.summary)===cvSummary&&(selectedDraft.language||'nb')===language&&
  JSON.stringify(selectedDraft.answers||[])===JSON.stringify(answers.filter(answer=>answer.question.trim()||answer.answer.trim()))&&
  JSON.stringify(selectedDraft.fit||[])===JSON.stringify(fit)&&JSON.stringify(selectedDraft.questions||[])===JSON.stringify(questions)&&
  sameProfileFacts(selectedDraft.profile,profile)?selectedDraft:undefined;
 const draftReady=!!letter.trim()&&!answers.some(a=>!a.question.trim()&&a.answer.trim());
 const checkCount=selected&&formCheck?.jobId===selected.id?formCheck.count:(reviewJobId?1:0);
 const reviewReason=reviewJobId&&['attention','ready'].includes(progress.phases[reviewJobId])?reviewNotice?.applicationReason:undefined;
 function focusApplicationSection(id:string){
  const section=document.getElementById(id);
  if(section?.tagName==='DETAILS')(section as HTMLDetailsElement).open=true;
  section?.focus({preventScroll:true});
  section?.scrollIntoView?.({block:'start'});
 }
 async function retryApplication(job:Job){
  if(busy||followUpFor(job,selectedDraft)?.action!=='retry')return;
  if(!window.confirm(i18n.t('Hirlo forsøker nå å sende den lagrede søknaden og CV-en til {0}. Godkjenner du dette?',job.company)))return;
  setBusy('retry-application');
  try{
   const hash=await approvalHash(job,profile);
   const result=await api<{message?:string;submission?:{status:string;error?:string};portalSession?:{delivery?:{status:string}}}>('/api/applications/quick-apply','POST',{jobId:job.id,hash,confirm:true});
   const sent=result.submission?.status==='submitted'||result.portalSession?.delivery?.status==='submitted';
   notify(result.message||result.submission?.error||(sent?'Arbeidsgiveren har bekreftet mottak.':'Åpne søknaden for å se den oppdaterte statusen.'));
  }catch(e){notify((e as Error).message,true);}
  finally{await load(true);setBusy('');}
 }
 function openForm(job:Job,id:string){
  setFormCheck(previous=>({jobId:job.id,count:(previous?.count||0)+1}));
  focusApplicationSection(id);
 }
 const followUpPanel=selected&&selectedFollowUp&&(()=>{
  const {title,description,action,fields}=selectedFollowUp;
  const job=selected;
  const url=job.applicationUrl||job.url;
  return <section className="panel form-panel application-follow-up" aria-labelledby="application-follow-up-title">
   <h2 id="application-follow-up-title">{i18n.t(reviewJobId&&title==='Klar – trykk send'?'Klar til gjennomgang':title)}</h2>
   {action!=='location'&&!(action==='portal'&&/sikkerhetskontroll/i.test(title))&&reviewReason&&reviewReason!==description
    ?<p className="review-window-reason">{reviewReason.split('\n').map(line=>i18n.t(line)).join('\n')}</p>
    :<p>{i18n.t(description)}</p>}
   {!!fields?.length&&<ul>{fields.map((field,index)=><li key={index}>{i18n.t(field)}</li>)}</ul>}
   {['portal','employer'].includes(action)&&<DesktopPortalButton job={job} onRecorded={()=>void refreshApplicationStatus()}/>}
   <div className="button-row wrap">
    {action==='retry'&&<button className="button primary" disabled={!!busy} onClick={()=>retryApplication(job)}><BtnSpinner id="retry-application"/>{i18n.t('Godkjenn og prøv igjen')}</button>}
    {action==='portal'&&<button className="button primary" onClick={()=>openForm(job,'application-portal')}>{i18n.t(/sikkerhetskontroll/i.test(title)?'Åpne portalvinduet':'Sjekk skjemaet')}</button>}
    {action==='form'&&<button className="button primary" onClick={()=>openForm(job,'application-direct-form')}>{i18n.t('Sjekk skjemaet')}</button>}
    {action==='profile'&&<button className="button primary" onClick={openApplicationProfile}>{i18n.t('Oppdater søknadsprofilen')}</button>}
    {action==='draft'&&<button className="button primary" onClick={()=>focusApplicationSection('application-draft')}>{i18n.t('Gå til søknadsutkastet')}</button>}
    {action==='jobs'&&<button className="button primary" onClick={()=>navigate('jobs')}>{i18n.t('Se stillinger')}</button>}
    {action==='location'&&!reviewJobId&&<button className="button primary" onClick={()=>openApplicationReview(job.id)}>{i18n.t('Velg arbeidssted')}</button>}
    {['employer','receipt','retry','portal'].includes(action)&&/^https?:\/\//i.test(url)&&<a className="button secondary" href={url} target="_blank" rel="noopener noreferrer">{i18n.t(action==='receipt'?'Åpne arbeidsgiverens portal':'Åpne hos arbeidsgiveren')}<ExternalLink size={15}/></a>}
   </div>
  </section>;
 })();
 const blockedBrowser=selected&&notifications.some(n=>n.jobId===selected.id&&n.applicationStatus==='needs_review'&&needsEmployerBrowser(n.applicationMessage));
 const directMode=selected&&applicationCapability(selected).mode==='direct';
 const activeReview=requestedReview&&requestedReview.jobId===selected?.id&&
  (directMode||requestedReview.revision===persistedSubmissionDraft?.updatedAt)?requestedReview:null;
 const portalPanel=selected&&!blockedBrowser?<PortalBrowser key={selected.id+'-portal-'+(activeReview?.attempt||0)} job={selected} profile={profile} prepare={directMode?null:activeReview} revision={persistedSubmissionDraft?.updatedAt} checkRequest={formCheck?.jobId===selected.id?formCheck.count:0} savedDraft={!!selectedDraft} onSetup={openApplicationProfile} ready={browserConnected} sessions={portalSessions} onSave={async()=>{await saveForSubmission();}} onSession={session=>setPortalSessions(prev=>[session,...prev.filter(s=>s.id!==session.id)])} onDocuments={mergeDocuments}/>:null;
 const directPanel=selected?<ApplicationSubmit key={selected.id} job={selected} onPhoneChange={phone=>update({phone})} onPortalSession={(session,message)=>{setPortalSessions(existing=>[session,...existing.filter(item=>item.id!==session.id)]);if(session.recruiteeOffice&&session.status==='active'&&(session.delivery?['unknown','sending'].includes(session.delivery.status):!!message))showOfficeReceipt(selected,session,message);}} profile={profile} persistedDraft={persistedSubmissionDraft} checkRequest={activeReview?.attempt||checkCount} draftReady={reviewJobId||activeReview||directMode?draftReady:undefined} guided={!!activeReview} onSetup={openApplicationProfile} highlightMissing={!!reviewJobId} submissions={submissions} documents={documents} draftSignature={JSON.stringify({profile,letter,cvSummary,answers,language})} onSave={saveForSubmission} onChange={submission=>setSubmissions(prev=>[submission,...prev.filter(s=>s.id!==submission.id)])} onDocuments={mergeDocuments}/>:null;
 const writeLetterButton=<button className="button secondary compact" onClick={()=>ai('letter')} disabled={!aiReady||!!busy}><BtnSpinner id="ai"/><Sparkles size={16}/>{i18n.t("Lag AI-forslag")}</button>;
 const draftFields=selected&&<>
  {!aiReady&&<div className="inline-note"><Info size={16}/>{i18n.t("Koble til nøkkelen din i innstillinger for å aktivere generatoren.")}<button className="text-button" onClick={()=>navigate('settings')}>{i18n.t("Koble til →")}</button></div>}<label className="field tone-field"><span>{i18n.t("Skrivestil")}</span><select value={tone} onChange={e=>setTone(e.target.value as typeof tone)}><option value="profesjonell">{i18n.t("Profesjonell og konkret")}</option><option value="personlig">{i18n.t("Personlig og varm")}</option><option value="kort">{i18n.t("Kort og konsis")}</option></select></label><label className="field tone-field"><span>{i18n.t("Språk for søknaden")}</span><select value={language} onChange={e=>setLanguage(e.target.value as Locale)}><option value="nb">{i18n.t("Norsk bokmål")}</option><option value="en">{i18n.t("Engelsk")}</option><option value="de">{i18n.t("Tysk")}</option><option value="fr">{i18n.t("Fransk")}</option><option value="es">{i18n.t("Spansk")}</option><option value="sq">{i18n.t("Albansk")}</option></select></label><Field label={i18n.t("Søknadstekst")} value={letter} onChange={v=>{setLetter(v);}} area placeholder={i18n.t("Fortell hvorfor du søker, og hvordan erfaringen din passer til denne stillingen.")} maxLength={12000}/><WritingAssistant profile={profile} ready={aiReady} text={letter} job={selected} tasks={['improve','shorten','proofread','translate']} onApply={v=>{setLetter(v);}}/><Field label={i18n.t("CV-profil til denne stillingen")} value={cvSummary} onChange={v=>{setCvSummary(v);}} area maxLength={5000}/><WritingAssistant profile={profile} ready={aiReady} text={cvSummary} job={selected} tasks={['improve','shorten','translate']} onApply={v=>{setCvSummary(v.slice(0,5000));}}/><section className="application-answers"><div className="section-heading"><h3>{i18n.t("Arbeidsgiverens tilleggsspørsmål")}</h3><span className="small muted">{i18n.t("Valgfritt")}</span></div><p className="small muted">{i18n.t("Legg inn spørsmål fra søknadsskjemaet. Svarene lagres sammen med utkastet.")}</p>{answers.map((a,i)=><div className="answer-item" key={i}><div className="section-heading"><strong>{i18n.t("Spørsmål ")}{i+1}</strong><button type="button" className="icon-button" aria-label={i18n.t("Fjern spørsmål {0}",i+1)} onClick={()=>{setAnswers(prev=>prev.filter((_,n)=>n!==i));}}><Trash2 size={15}/></button></div><Field label={i18n.t("Arbeidsgiverens spørsmål")} value={a.question} maxLength={1000} onChange={question=>{setAnswers(prev=>prev.map((v,n)=>n===i?{...v,question}:v));}} area/><Field label={i18n.t("Ditt svar")} value={a.answer} maxLength={4000} onChange={answer=>{setAnswers(prev=>prev.map((v,n)=>n===i?{...v,answer}:v));}} area/><WritingAssistant profile={profile} ready={aiReady} text={a.answer} job={selected} question={a.question} tasks={['answer','improve','shorten','translate']} onApply={answer=>{setAnswers(prev=>prev.map((v,n)=>n===i?{...v,answer:answer.slice(0,4000)}:v));}} compact/></div>)}<button type="button" className="button secondary compact" disabled={answers.length>=12} onClick={()=>{setAnswers(prev=>[...prev,{question:'',answer:''}]);}}><Plus size={15}/>{i18n.t("Legg til spørsmål")}</button></section>{fit.length>0&&<div className="fit-evidence"><h3>{i18n.t("Slik er søknaden tilpasset")}</h3>{fit.map((f,i)=><div key={i}><strong>{f.requirement}</strong><p>{f.evidence}</p></div>)}</div>}{questions.length>0&&<div className="questions"><strong>{i18n.t('Forslag til gjennomgang')}</strong><ul>{questions.map((q,i)=><li key={i}>{q}</li>)}</ul></div>}
 </>;
 if(reviewJobId){
  const phase=progress.phases[reviewJobId];
  const direct=selected&&applicationCapability(selected).mode==='direct';
  const portalUrl=selected&&(selected.applicationUrl||selected.url);
  const action=selectedFollowUp?.action;
  const canUseHirlo=direct||!!(portalUrl&&browserConnected&&supportedPortal(portalUrl));
  const missingProfile=selected&&canUseHirlo&&(!action||['form','portal','draft','location'].includes(action))
   ?applicationReadiness(profile,selected).missing.filter(field=>!direct||field!=='Telefon'):[];
  const waiting=phase==='queued'||phase==='processing';
  const delivered=phase==='reported'||phase==='confirmed';
  const showSendFlow=!waiting&&!delivered&&phase!=='uncertain'&&!helpContinuation&&(!action||['form','portal','draft','profile','location'].includes(action));
  return <main className="app-shell application-review-window" aria-labelledby="review-window-title">
   <header className="review-window-header">
    <a className="button secondary compact" href="/?view=applications">{i18n.t('← Alle søknader')}</a>
   </header>
   <div className="review-window-content">
    <h1 id="review-window-title">{selected?.title||i18n.t('Gjennomgå søknaden')}</h1>
    {selected&&<p className="review-window-company">{selected.company}{selected.location&&' · '+selected.location}</p>}
    {loadError?<div role="alert" className="inline-note search-error">{loadError}<button className="button secondary" onClick={()=>void load()}>{i18n.t('Prøv igjen')}</button></div>
    :(loading||reviewJob)&&!selected?<p role="status">{i18n.t('Åpner søknaden …')}</p>
    :!selected?<p role="status">{i18n.t('Stillingen er ikke lenger aktiv. Se flere treff under Stillinger.')}</p>
    :<>
     {!(direct&&phase==='ready')&&<p role="status" className="pill neutral">{i18n.t(phase==='ready'?'Klar til gjennomgang':applicationPhaseLabels[phase||'draft'])}</p>}
     {!waiting&&!delivered&&!helpContinuation&&!(direct&&phase==='ready'&&action==='form')&&action!=='location'&&followUpPanel}
     {!waiting&&!delivered&&phase!=='uncertain'&&!helpContinuation&&<>
      {!!missingProfile.length&&<section className="panel form-panel">
       <h2>{i18n.t('Dette mangler i søknadsprofilen')}</h2>
       <ul>{missingProfile.map(field=><li key={field}>{i18n.t(field)}</li>)}</ul>
       <button className="button primary" onClick={openApplicationProfile}>{i18n.t('Oppdater søknadsprofilen')}</button>
      </section>}
      {showSendFlow&&!draftReady&&<p className="inline-note" role="status">{i18n.t(!letter.trim()?'Lag eller skriv søknadsteksten først.':'Skriv spørsmålet som hører til svaret før du lagrer.')}</p>}
     </>}
     {helpContinuation&&!delivered&&(!waiting&&phase!=='uncertain'||helpContinuation.uncertain)&&<ApplicationContinuation {...helpContinuation} profile={profile} inline onClose={()=>setHelpContinuation(null)} onRefresh={()=>load(true)} onReview={()=>{setHelpContinuation(null);setFormCheck({jobId:selected.id,count:1});}} onRestart={()=>setHelpContinuation(null)}/>}
     {showSendFlow&&(!direct||!draftReady)&&canPrepare(selected)&&!activeReview&&prepareButton(selected)}
     {activeReview&&showSendFlow&&<details className="panel form-panel review-window-draft" open>
      <summary>{i18n.t('Din søknad')}</summary><p className="ad-text">{letter}</p>
     </details>}
     {showSendFlow&&(direct?directPanel:draftReady?portalPanel:null)}
     <details id="application-draft" tabIndex={-1} className="panel form-panel review-window-draft" open={action==='draft'||!letter.trim()}>
      <summary>{i18n.t('Din søknad')}</summary>
      {!delivered&&!waiting&&phase!=='uncertain'&&!helpContinuation?<>
       {writeLetterButton}
       {draftFields}
       <button className="button secondary" onClick={()=>void saveApplication()} disabled={!!busy}><Save size={16}/>{i18n.t('Lagre utkast')}</button>
      </>:<p className="ad-text">{letter}</p>}
     </details>
     {!helpContinuation&&<details className="panel form-panel review-window-draft">
      <summary>{i18n.t('Stillingsannonsen')}</summary>
      <p className="ad-text">{selected.content}</p>
      {portalUrl&&/^https?:\/\//i.test(portalUrl)&&<a className="button secondary" href={portalUrl} target="_blank" rel="noopener noreferrer">{i18n.t('Åpne hos arbeidsgiveren')} <ExternalLink size={15}/></a>}
     </details>}
     {!waiting&&!helpContinuation&&phase!=='confirmed'&&phase!=='uncertain'&&<ApplicationReport key={selected.id+'-report'} job={selected} application={selectedDraft} onRecorded={application=>setApplications(prev=>[application,...prev.filter(a=>a.id!==application.id)])}/>}
     {!direct&&!delivered&&!waiting&&phase!=='uncertain'&&!helpContinuation&&draftReady&&directPanel}
    </>}
    {notice&&<p className={'inline-note '+(notice.error?'search-error':'')} role={notice.error?'alert':'status'}>{notice.text}</p>}
   </div>
  </main>;
 }
 return <div className="app-shell">
  {menu&&<button className="sidebar-scrim" aria-label={i18n.t("Lukk meny")} onClick={()=>setMenu(false)}/>}
  <aside className={'sidebar '+(menu?'open':'')}>
   <button className="brand" onClick={()=>navigate('home')} aria-label={i18n.t("Hirlo oversikt")}><img className="hirlo-brand-mark" src="/brand/hirlo-orbit-h.png" width="36" height="36" alt=""/><span>hirlo</span></button>
   <nav aria-label={i18n.t("Hovedmeny")}>{nav.map(({id,label,icon:Icon})=><button key={id} className={'nav-item '+(view===id?'active':'')} onClick={()=>{if(id==='applications')setApplicationFilter('all');navigate(id);}} aria-current={view===id?'page':undefined}><Icon size={19}/><span>{i18n.t(label)}</span></button>)}</nav>
   <div className="sidebar-bottom"><InstallApp variant="nav"/><button className={'nav-item '+(view==='settings'?'active':'')} onClick={()=>navigate('settings')} aria-current={view==='settings'?'page':undefined}><Settings2 size={18}/>{i18n.t("Innstillinger")}</button><div className="account"><div className="avatar">{(profile.name||user?.email||'J').slice(0,1).toUpperCase()}</div><div><strong>{profile.name||i18n.t("Ditt arbeidsområde")}</strong><span>{user?i18n.t("Privat konto"):i18n.t("Ikke innlogget")}</span></div>{user?<form action="/auth/logout" method="post" target="_top"><button type="submit" className="icon-button" aria-label={i18n.t("Logg ut")}><LogOut size={16}/></button></form>:<a href={signInUrl} target="_top" aria-label={i18n.t("Logg inn")}><ArrowUpRight size={17}/></a>}</div></div>
  </aside>
  <div className="main-shell"><header className="topbar">
   <div className="breadcrumb"><button className="icon-button mobile-menu" onClick={()=>setMenu(true)} aria-label={i18n.t("Åpne meny")}><Menu size={21}/></button><strong>{i18n.t(titles[view])}</strong></div>
   <div className="topbar-actions">
    <button className="icon-button notification-bell" aria-label={i18n.t("Åpne varsler")} onClick={()=>navigate('notifications')}><Bell size={19}/>{notifications.some(n=>!n.readAt)&&<span/>}</button>
    <button className="icon-button profile-shortcut" onClick={()=>navigate('profile')} aria-current={view==='profile'?'page':undefined}><UserRound size={18} aria-hidden="true"/>{i18n.t('Min profil')}</button>
   </div>
  </header>
   <nav className="quick-nav" aria-label={i18n.t('Arbeidsområde')}>{nav.slice(1).map(({id,label,icon:Icon})=><button key={id} aria-current={view===id?'page':undefined} onClick={()=>{if(id==='applications')setApplicationFilter('all');navigate(id);}}><Icon size={16}/>{i18n.t(id==='cv'?'CV':label)}</button>)}</nav>
   <main className="content">
    {!user&&<div className="notice-banner"><ShieldCheck size={18}/><span>{i18n.t("Logg inn for å lagre profilen og søknadene dine sikkert.")}</span><a href={signInUrl} target="_top">{i18n.t("Logg inn ")}<ArrowUpRight size={15}/></a></div>}
    {loading&&<div className="loading-line" role="status"><LoaderCircle size={15} className="spin"/> {i18n.t(" Henter arbeidsområdet ditt …")}</div>}
    {loadError&&<div className="notice-banner error"><Info size={18}/><span>{i18n.t(loadError)}</span><button onClick={()=>load(workspaceLoaded.current)}>{i18n.t("Prøv igjen")}</button></div>}
    {user&&!loading&&!loadError&&showStart&&(view==='home'||view==='jobs')&&<section className="panel form-panel first-search">
     <h1>{i18n.t('Hva vil du jobbe med?')}</h1>
     <fieldset disabled={!!busy}>
      <label className="field">{i18n.t('Yrkestittel')}<input value={profile.preferences.roles} maxLength={4000} placeholder={i18n.t('F.eks. controller')} onChange={e=>update({preferences:{...profile.preferences,roles:e.target.value}})}/></label>
      <details><summary><MapPin size={16}/> {i18n.t(geographyLabel(profile))} · {i18n.t('Endre')}</summary>
       <GeographyPreferences maxCountries={billing?.countries||250} profile={profile} onChange={preferences=>update({preferences})}/>
      </details>
      <button className="button primary" disabled={!selectedRoles(profile.preferences.roles).length} onClick={async()=>{resetFilters();navigate('jobs');await runSearch();}}><BtnSpinner id="search"/>{i18n.t('Lagre og finn stillinger')}</button>
     </fieldset>
     <button className="text-button" onClick={()=>navigate('cv')}>{i18n.t('Lag eller importer CV')}</button>
     <button className="text-button" onClick={openApplicationProfile}>{i18n.t('Søknadsprofil')}</button>
    </section>}
    {view==='home'&&applicationStatusReady&&progress.attention>0&&!showStart&&<button className="button secondary follow-link" onClick={()=>{setApplicationFilter('attention');navigate('applications');}}><Bell size={16}/>{i18n.t('Trenger oppfølging')} ({progress.attention})<ChevronRight size={16}/></button>}
    {view==='home'&&!showStart&&!loading&&jobs.length>0&&<section className="job-feed">
     <div className="section-heading"><h1>{i18n.t('Stillinger Hirlo har funnet')}</h1><button className="button secondary compact" onClick={()=>{resetFilters();navigate('jobs');}}>{i18n.t('Se alle')} ({rankedJobs.length})</button></div>
     {rankedJobs.length?<div className="job-list">{(freshJobs.length?freshJobs:rankedJobs).slice(0,3).map(jobCard)}</div>:<button className="button secondary" onClick={()=>navigate('jobs')}>{i18n.t('Søkeinnstillinger')}</button>}
    </section>}
    {view==='home'&&!showStart&&(!loadError||workspaceLoaded.current)&&<HomeDashboard profile={profile} agent={agent} search={searchInfo} progress={progress} loading={loading} statusReady={applicationStatusReady} statusError={applicationStatusError} onSetup={openApplicationProfile} onJobs={()=>navigate('jobs')} onApplications={filter=>{setApplicationFilter(filter);navigate('applications');}} onPause={()=>void pauseApplicationAgent()}/>}
    {view==='application-profile'&&<OnboardingWizard loginEmail={user?.email} portalAccountsAuthorized={agent?.portalAccountsAuthorized} browserAvailable={agent?.browserAvailable} browserAuthorized={agent?.browserAuthorized} scheduleAvailable={agent?.scheduleAvailable===true} automaticAvailable={agent?.sendingAvailable===true} profile={profile} jobs={jobs} aiReady={aiReady} signedIn={!!user} maxCountries={billing?.countries||250} maxRoles={billing?.roles||40} requestedStep={setupStep} onChange={next=>{setProfile(next);setDirty(true);setSaved(false);}} onSave={saveWizardProfile} onComplete={completeWizardProfile} onDocument={doc=>mergeDocuments([doc])} onNotice={notify}/>}
    {view==='profile'&&!loading&&(!loadError||workspaceLoaded.current)&&<ProfileOverview
     profile={profile} preview={<CVPaper profile={profile}/>} dirty={dirty}
     onEditCv={section=>{setCvTab(section);navigate('cv');}} onEditApplication={openApplicationProfile}
     onExportCv={()=>exportCV()}
     preferencesEditor={<div className="profile-overview-editor">
      <div className="form-grid">
       <RolePicker maxRoles={billing?.roles||40} value={profile.preferences.roles} areas={profile.preferences.areas}
        onAreasChange={areas=>update({preferences:{...profile.preferences,areas}})}
        onChange={roles=>update({preferences:{...profile.preferences,roles}})}/>
       <label className="field"><span>{i18n.t('Arbeidssted')}</span>
        <select value={profile.preferences.workplace} onChange={e=>update({preferences:{...profile.preferences,workplace:e.target.value as Profile['preferences']['workplace']}})}>
         {['Alle','På arbeidsplassen','Hybrid','Hjemmekontor'].map(value=><option key={value} value={value}>{i18n.t(value)}</option>)}
        </select>
       </label>
       <label className="field"><span>{i18n.t('Stillingsomfang')}</span>
        <select value={profile.preferences.employment} onChange={e=>update({preferences:{...profile.preferences,employment:e.target.value as Profile['preferences']['employment']}})}>
         {['Alle','Heltid','Deltid'].map(value=><option key={value} value={value}>{i18n.t(value)}</option>)}
        </select>
       </label>
       <div className="full"><Field label={i18n.t('Andre ønsker eller begrensninger')} value={profile.preferences.notes}
        onChange={notes=>update({preferences:{...profile.preferences,notes}})} area
        placeholder={i18n.t('Reisevei, lønnsønske, oppstart eller bransjer du vil unngå.')} maxLength={3000}/></div>
      </div>
      <GeographyPreferences maxCountries={billing?.countries||250} profile={profile} onChange={preferences=>update({preferences})}/>
      <MatchPreferences profile={profile} onChange={preferences=>update({preferences})}/>
      <SearchPreferences profile={profile} onChange={preferences=>update({preferences})}/>
      <button type="button" className="button primary" onClick={saveProfile} disabled={!!busy||!!loadError}>
       <BtnSpinner id="save"/>{busy!=='save'&&<Save size={16}/>} {i18n.t('Lagre profil')}
      </button>
     </div>}/>}
    {view==='cv'&&<>
     <div className="page-heading"><div><h1>{i18n.t("Min CV")}</h1><p>{i18n.t("Last opp CV-en du har, eller bygg en ny. Forhåndsvisningen følger deg.")}</p></div><div className="button-row"><button className="button secondary" onClick={()=>exportCV()}><Download size={16}/>{i18n.t("Lagre som PDF")}</button><button className="button primary" onClick={saveProfile} disabled={!!busy||loading||!!loadError}><BtnSpinner id="save"/>{busy!=='save'&&<Save size={16}/>}{i18n.t("Lagre")}</button></div></div>
     {user&&!loading&&!loadError&&<CvStart onSave={persistProfile} profile={profile} onChange={update} onDocument={doc=>mergeDocuments([doc])}/>}
     {aiCvPilot&&<AiCvBuilder profile={profile} available={aiShared} onDocument={doc=>mergeDocuments([doc])} renderPreview={(draft,presentation)=><CVPaper profile={draft} presentation={presentation}/>}/>}
     <details className="cv-option"><summary>{i18n.t('Har du allerede en CV?')}</summary><CvImport profile={profile} ready={aiReady} signedIn={!!user} onApply={update} onDocument={doc=>mergeDocuments([doc])} onNotice={notify}/></details><div className="cv-layout"><section className="panel cv-editor"><div className="editor-top"><strong>{i18n.t("Min hoved-CV")}</strong><span className={'save-state '+(dirty?'unsaved':'')}>{dirty?i18n.t("Ulagrede endringer"):saved?i18n.t("Lagret"):i18n.t("Klar til redigering")}</span></div><div className="editor-tabs" role="tablist" aria-label={i18n.t("CV-seksjoner")}>{[['person','Om deg'],['experience','Erfaring'],['education','Utdanning'],['skills','Kompetanse']].map(([id,label])=><button key={id} role="tab" id={'tab-'+id} aria-controls="cv-tab-panel" aria-selected={cvTab===id} className={cvTab===id?'active':''} onClick={()=>setCvTab(id)}>{i18n.t(label)}</button>)}</div><div className="editor-body" id="cv-tab-panel" role="tabpanel" aria-labelledby={'tab-'+cvTab}>
     {cvTab==='person'&&<><h2>{i18n.t("La oss begynne med deg.")}</h2><p className="muted form-intro">{i18n.t("Du bestemmer hva som skal være med.")}</p><div className="form-grid"><Field label={i18n.t("Fullt navn")} value={profile.name} onChange={name=>update({name})} placeholder={i18n.t("Navnet ditt")} maxLength={160}/><Field label={i18n.t("Yrke eller fagområde")} value={profile.headline} onChange={headline=>update({headline})} placeholder={i18n.t("F.eks. Økonomirådgiver")} maxLength={200}/><Field label={i18n.t("E-post")} type="email" value={profile.email} onChange={email=>update({email})} placeholder="deg@eksempel.no"/><Field label={i18n.t("Telefon")} type="tel" value={profile.phone} onChange={phone=>update({phone})} placeholder="+47" maxLength={80}/><div className="full"><Field label={i18n.t("Bosted")} value={profile.location} onChange={location=>update({location})} placeholder={i18n.t("By eller område")} maxLength={160}/></div><div className="full"><Field label={i18n.t("Kort om deg")} value={profile.summary} onChange={summary=>update({summary})} area placeholder={i18n.t("Hva har du erfaring med, og hva vil du bidra med?")} maxLength={5000}/></div></div><WritingAssistant profile={profile} ready={aiReady} defaultLanguage={documentLanguage} text={profile.headline} tasks={['headline','improve','translate']} onApply={headline=>update({headline:headline.slice(0,200)})}/><div className="ai-helper"><div className="section-heading"><span><Sparkles size={17}/>{i18n.t("Finn de rette ordene")}</span><span className="pill neutral">{aiReady?i18n.t("AI-skrivehjelp"):i18n.t("Ikke tilkoblet")}</span></div><Field label={i18n.t("Fortell med egne ord")} value={notes} onChange={setNotes} area placeholder={i18n.t("Skriv litt om arbeidet ditt, ansvaret du har hatt, og hva du er stolt av.")} maxLength={16000}/><label className="field tone-field"><span>{i18n.t("Språk for profiltekst")}</span><select value={profileWritingLanguage||documentLanguage} onChange={e=>setProfileWritingLanguage(e.target.value as Locale)}><option value="nb">{i18n.t("Norsk bokmål")}</option><option value="en">{i18n.t("Engelsk")}</option><option value="de">{i18n.t("Tysk")}</option><option value="fr">{i18n.t("Fransk")}</option><option value="es">{i18n.t("Spansk")}</option><option value="sq">{i18n.t("Albansk")}</option></select></label><button className="button secondary" onClick={()=>ai('profile')} disabled={!aiReady||!!busy}><BtnSpinner id="ai"/>{i18n.t("Lag forslag til profiltekst ")}<Sparkles size={15}/></button>{!aiReady&&<small>{i18n.t("Du kan fylle ut CV-en selv nå. AI-skrivehjelpen venter på tilkobling.")}</small>}</div><WritingAssistant profile={profile} ready={aiReady} defaultLanguage={documentLanguage} text={profile.summary} tasks={['improve','shorten','proofread','translate']} onApply={summary=>update({summary:summary.slice(0,5000)})}/></>}
     {(cvTab==='experience'||cvTab==='education')&&<><div className="section-heading"><div><h2>{cvTab==='experience'?i18n.t("Det du har gjort."):i18n.t("Det du har lært.")}</h2><p>{cvTab==='experience'?i18n.t("Legg til arbeidsforhold, verv og relevante prosjekter."):i18n.t("Legg til utdanning, kurs og sertifiseringer.")}</p></div></div>{profile[cvTab as 'experience'|'education'].map((e,i)=><div className="entry-editor" key={e.id}><div className="entry-heading"><strong>{cvTab==='experience'?i18n.t("Erfaring"):i18n.t("Utdanning")} {i+1}</strong><button className="icon-button" aria-label={i18n.t("Fjern ")+(e.title||i18n.t("oppføring"))} onClick={()=>update({[cvTab]:profile[cvTab as 'experience'|'education'].filter(x=>x.id!==e.id)})}><Trash2 size={16}/></button></div><Field label={cvTab==='experience'?i18n.t("Stilling eller rolle"):i18n.t("Grad eller kurs")} value={e.title} onChange={title=>editEntry(cvTab as 'experience'|'education',e.id,{title})} maxLength={200}/><div className="form-grid"><Field label={cvTab==='experience'?i18n.t("Arbeidsgiver"):i18n.t("Studiested eller utsteder")} value={e.organization} onChange={organization=>editEntry(cvTab as 'experience'|'education',e.id,{organization})} maxLength={200}/><Field label={i18n.t("Periode")} value={e.period} onChange={period=>editEntry(cvTab as 'experience'|'education',e.id,{period})} placeholder={i18n.t("F.eks. 2021 – d.d.")} maxLength={100}/></div><Field label={cvTab==='experience'?i18n.t("Oppgaver, ansvar og resultater"):i18n.t("Fagområde eller beskrivelse")} value={e.description} onChange={description=>editEntry(cvTab as 'experience'|'education',e.id,{description})} area/><WritingAssistant profile={profile} ready={aiReady} defaultLanguage={documentLanguage} text={e.description} entry={e} tasks={[cvTab==='experience'?'experience':'education','improve','shorten','proofread','translate']} onApply={description=>editEntry(cvTab as 'experience'|'education',e.id,{description:description.slice(0,4000)})} compact/></div>)}{!profile[cvTab as 'experience'|'education'].length&&<div className="empty-inline"><BriefcaseBusiness size={28}/><p>{cvTab==='experience'?i18n.t("Din erfaring fortjener en plass her."):i18n.t("Bygg videre på det du har lært.")}</p></div>}<button className="button secondary wide-button" onClick={()=>addEntry(cvTab as 'experience'|'education')}><Plus size={17}/>{i18n.t("Legg til ")}{cvTab==='experience'?'erfaring':'utdanning'}</button></>}
     {cvTab==='skills'&&<><h2>{i18n.t("Det du tar med deg.")}</h2><p className="muted form-intro">{i18n.t("Fagkunnskap, verktøy, språk og praktiske ferdigheter.")}</p><Field label={i18n.t("Kompetanse og ferdigheter")} value={profile.skills} onChange={skills=>update({skills})} area placeholder={i18n.t("F.eks. Excel, kundebehandling, prosjektledelse …")}/><WritingAssistant profile={profile} ready={aiReady} defaultLanguage={documentLanguage} text={profile.skills} tasks={['skills','improve','translate']} onApply={skills=>update({skills:skills.slice(0,4000)})}/><Field label={i18n.t("Språk og nivå")} value={profile.languages} onChange={languages=>update({languages})} area placeholder={i18n.t("F.eks. Norsk – flytende. Engelsk – godt arbeidsnivå.")} maxLength={1000}/><div className="inline-note"><ShieldCheck size={16}/>{i18n.t("Beskriv det du faktisk kan. Et godt grunnlag er bedre enn store ord.")}</div></>}
     </div><div className="editor-footer"><span><ShieldCheck size={14}/>{i18n.t("Bare du har tilgang")}</span><button className="text-button" onClick={saveProfile} disabled={!!busy||loading||!!loadError}>{i18n.t("Lagre endringer ")}<Check size={15}/></button></div></section><aside className="cv-preview"><div className="preview-label"><span><FileText size={14}/>{i18n.t("FORHÅNDSVISNING")}</span><span>{i18n.t("Hoved-CV")}</span></div><label className="field"><span>{i18n.t("CV-språk")}</span><select value={documentLanguage} onChange={e=>{if(isLocale(e.target.value))update({cvLanguage:e.target.value});}}>{locales.map(locale=><option key={locale} value={locale}>{languageNames[locale]}</option>)}</select><small>{i18n.t("Overskriftene i CV-en følger dette valget. Teksten du har skrevet beholdes.")}</small></label><CVPaper profile={profile}/><div className="preview-actions"><button className="text-button" onClick={()=>exportCV(true)}><Download size={14}/>Word (.doc)</button><button className="text-button" onClick={async()=>{try{await navigator.clipboard.writeText(localizedProfileText(profile,documentLanguage));notify('CV-teksten er kopiert.');}catch{notify('Kunne ikke kopiere. Bruk nedlasting i stedet.',true);}}}><Copy size={14}/>{i18n.t("Kopier tekst")}</button></div></aside></div>
     {!aiReady&&<details className="cv-option"><summary>{i18n.t("Se status for AI-skrivehjelp")}</summary><div className="inline-note"><Sparkles size={16}/><div><p>{i18n.t("AI-skrivehjelpen venter på en tilkobling med tilgjengelige kreditter.")}</p><button type="button" className="text-button" onClick={()=>setModal('ai-connection')}>{i18n.t("Se status for AI-skrivehjelp")}</button></div></div></details>}
    </>}
    {view==='jobs'&&busy==='search'&&<p role="status"><LoaderCircle className="spin" size={16}/> {i18n.t('Søker etter stillinger …')}</p>}
    {view==='jobs'&&!showStart&&<><div className="page-heading"><h1>{i18n.t("Stillinger Hirlo har funnet")}</h1><button className="button primary" onClick={()=>setModal('job')}><Plus size={17}/>{i18n.t("Legg til stilling")}</button></div><details className="job-search-settings" open={!currentGeographyJobs.length||new URLSearchParams(typeof window==='undefined'?'':window.location.search).has('settings')}><summary>{i18n.t('Søkeinnstillinger')}</summary><SearchControls profile={profile} search={searchInfo} busy={busy==='search'} signedIn={!!user} onSync={runSearch} onPreferences={()=>navigate('profile')}/>{user&&<SemanticJobSearch profile={profile}/>}<JobSourceControls onSynced={()=>load(true)} updatedAt={searchInfo.lastSearch?.lastRunAt} signedIn={!!user} signInUrl={signInUrl} profile={profile} jobs={jobs} countryCounts={jobCountryCounts} onAdd={()=>setModal('job')}/></details><div className="list-toolbar simple-search"><strong aria-live="polite">{i18n.t("Stillinger")} <span className="count-badge">{filteredJobs.length}</span></strong><label className="search-field"><Search size={17}/><input aria-label={i18n.t("Søk i lagrede stillinger")} placeholder={i18n.t("Søk i dine stillinger")} value={query} onChange={e=>setQuery(e.target.value)}/></label>
     <select aria-label={i18n.t('Sorter')} value={newest?'new':'match'} onChange={e=>setNewest(e.target.value==='new')}><option value="match">{i18n.t('Høyeste matchscore først')}</option><option value="new">{i18n.t('Nyeste først')}</option></select>
     <label className="source-filter"><span className="sr-only">{i18n.t("Filtrer stillingskilde")}</span><select aria-label={i18n.t("Filtrer stillingskilde")} value={sourceFilter} onChange={e=>setSourceFilter(e.target.value)}><option value="all">{i18n.t("Alle kilder")}</option><option value="nav">NAV</option><option value="jobtech">Platsbanken</option><option value="arbeitnow">Arbeitnow</option><option value="himalayas">Himalayas</option><option value="jobicy">Jobicy</option><option value="jooble">Jooble</option><option value="remotli">{i18n.t("Remotli · Sveits")}</option><option value="employer">{i18n.t("Arbeidsgivernes karrieresider")}</option><option value="finn">FINN</option><option value="linkedin">LinkedIn</option><option value="manual">{i18n.t("Egne annonser")}</option></select></label>
     <label className="check-field"><input type="checkbox" checked={onlyRecommended} onChange={e=>setOnlyRecommended(e.target.checked)}/>{i18n.t('Vis bare anbefalte stillinger')}</label>
     <label className="check-field"><input type="checkbox" checked={unstarted} onChange={e=>setUnstarted(e.target.checked)}/>{i18n.t('Ikke påbegynt')}</label>
     {(onlyRecommended||unstarted||query||sourceFilter!=='all')&&<button className="text-button" onClick={resetFilters}>{i18n.t('Nullstill filtre')}</button>}
    </div>{jobs.length>currentGeographyJobs.length&&<p className="small muted">{i18n.t("Tidligere treff utenfor landene og stedene du har valgt nå, er skjult. Søknader og utkast er beholdt.")}</p>}{filteredJobs.length?<div className="job-list">{filteredJobs.slice(0,limit).map(jobCard)}{filteredJobs.length>limit&&<button className="button secondary" onClick={()=>setLimit(n=>n+20)}>{i18n.t('Vis flere')} ({filteredJobs.length-limit})</button>}</div>:<section className="panel empty-state"><span className="empty-symbol"><Compass size={32}/></span><h2>{jobs.length?i18n.t("Ingen treff i dine stillinger"):i18n.t("Din neste mulighet begynner her.")}</h2><p>{currentGeographyJobs.length?i18n.t("Prøv et annet søkeord."):jobs.length?i18n.t("Ingen lagrede stillinger passer de valgte landene og stedene. Kjør et nytt søk eller endre jobbønskene."):i18n.t("Velg fagområder i profilen og kjør søket. Yrkestitler er valgfritt.")}</p><button className="button primary" onClick={()=>setModal('job')}><Plus size={16}/>{i18n.t("Legg til stilling")}</button></section>}</>}
    {view==='applications'&&!selected&&<>
     <div className="page-heading workspace-heading"><h1>{i18n.t('Søknader')}</h1></div>
     <ApplicationProgressBar progress={progress} selected={applicationFilter} onSelect={setApplicationFilter} statusReady={applicationStatusReady}/>
     {applicationStatusError&&<div className="inline-note search-error" role="alert">
      <span>{i18n.t('Søknadsstatus kunne ikke hentes fullstendig.')}</span>
      <button className="text-button" disabled={loading} onClick={()=>{void load(true);void refreshApplicationStatus();}}>{i18n.t('Oppdater status')}</button>
     </div>}
     <details className="workspace-details application-tools">
      <summary>{i18n.t('Kø og søknadsprofil')}</summary>
      <div className="application-tools-content">
       <div className="button-row wrap">
        {applicationStatusReady&&progress.queued>0&&<button className="button secondary compact" onClick={()=>setApplicationFilter('queued')}>{i18n.t('Vis søknader i kø')}</button>}
        <button className="text-button" disabled={loading} onClick={()=>{void load(true);void refreshApplicationStatus();}}>{i18n.t('Oppdater status')}</button>
       </div>
       <details className="application-setup-details"><summary>{i18n.t('Søknadsprofil og lagrede svar')}</summary><ApplicationReadiness profile={profile} onSetup={openApplicationProfile}/></details>
       {applicationQueueAvailable!==false&&<details className="application-queue-details"><summary>{i18n.t('Planlagte søknader')}</summary><ApprovedRunsPanel profile={profile} jobs={jobs} applications={applications} unavailableJobIds={[...applications.filter(a=>a.externalDelivery).map(a=>a.jobId),...submissions.filter(s=>['submitted','sending','unknown'].includes(s.status)).map(s=>s.jobId),...portalSessions.filter(s=>s.status==='reported'||!!s.delivery).map(s=>s.jobId)]} onOpen={job=>void openJob(job)} onDocuments={mergeDocuments} onStatus={receiveApprovedStatuses} onStatusError={failApprovedStatuses}/></details>}
      </div>
     </details>
     {applications.length?<div className="job-list application-list">
      {visibleApplications.map(a=>{
       const j=jobsById.get(a.jobId),phase=progress.phases[a.jobId]||'draft';
       const followUp=j&&followUpFor(j,a);
       const obstacle=followUp&&(followUp.fields?.[0]||(followUp.title!==applicationPhaseLabels[phase]?followUp.title:''));
       return <article className="job-card" key={a.id}>
        <div className="job-info">
         <h3>{j?.title||i18n.t('Søknadsutkast')}</h3>
         <p className="job-meta">{j?[j.company,j.location].filter(Boolean).join(' · '):i18n.t('Lagret søknad')}</p>
         <span className={'application-phase phase-'+applicationPhaseTone(phase)}>{deliveryLabel(a.jobId,a.status==='approved')}</span>
         {obstacle&&<p className="application-next-step">{i18n.t(obstacle)}</p>}
        </div>
        <button className="button secondary compact" disabled={!j} onClick={()=>openApplicationReview(a.jobId)}>{i18n.t('Åpne')}<ArrowUpRight size={16}/></button>
       </article>;
      })}
      {!visibleApplications.length&&<p className="panel application-filter-empty">{i18n.t('Ingen søknader i denne kategorien.')}</p>}
     </div>:!loading&&<section className="panel empty-state"><h2>{i18n.t('Din første søknad venter.')}</h2><button className="button primary" onClick={()=>navigate('jobs')}>{i18n.t('Se stillinger')}<ArrowRight size={16}/></button></section>}
    </>}
    {view==='applications'&&selected&&<><div className="page-heading"><div><button className="back-button" onClick={()=>{generationRef.current++;setSelected(null);setRequestedReview(null);const back=origin.current;origin.current=null;if(back){setView(back.view);requestAnimationFrame(()=>window.scrollTo({top:back.y,behavior:'instant'}));}}}>{i18n.t(origin.current?'← Stillinger':'← Alle søknader')}</button><h1>{selected.title}</h1><p>{selected.company}{selected.location&&' · '+selected.location}</p></div><span className="pill neutral">{deliveryLabel(selected.id,applications.some(a=>a.jobId===selected.id&&a.status==='approved'))}</span></div><div className="guided-application">
     {!activeReview&&(!canPrepare(selected)||selectedFollowUp?.action==='receipt')&&followUpPanel}
     {canPrepare(selected)&&!activeReview&&<section className="panel form-panel">{prepareButton(selected)}</section>}
     {busy==='prepare-application'&&<p role="status">{i18n.t('Hirlo klargjør søknaden og CV-en …')}</p>}
     {activeReview&&canPrepare(selected)&&<section className="panel form-panel guided-preview">
      <details><summary>{i18n.t('Din søknad')}</summary><p>{letter}</p></details>
      <details><summary>{i18n.t('CV-profil til denne stillingen')}</summary><p>{cvSummary}</p>
       <button className="text-button" onClick={()=>exportCV(false,profile,cvSummary||profile.summary)}>{i18n.t('CV som PDF')}</button>
      </details>
      {!!questions.length&&<details><summary>{i18n.t('Forslag til gjennomgang')} ({questions.length})</summary><ul>{questions.map((q,i)=><li key={i}>{q}</li>)}</ul></details>}
      <button className="text-button" onClick={()=>focusApplicationSection('application-draft')}>{i18n.t('Rediger søknaden')}</button>
     </section>}
     {activeReview&&directMode&&directPanel}
     {activeReview&&directMode&&canPrepare(selected)&&browserConnected&&portalPanel&&<details className="panel form-panel review-window-draft">
      <summary>{i18n.t('Bruk portalvinduet i stedet')}</summary>{portalPanel}
     </details>}
     {activeReview&&!directMode&&portalPanel}
     <details id="application-draft" tabIndex={-1} className="panel form-panel review-window-draft">
      <summary>{i18n.t('Rediger søknaden')}</summary>
      <fieldset disabled={!!busy} className="draft-edit-fields">{writeLetterButton}{draftFields}
       <button className="button secondary" onClick={()=>saveApplication()} disabled={!!busy}><Save size={16}/>{i18n.t("Lagre utkast")}</button>
      </fieldset>
     </details>
     <MatchDetails job={scoredJob(profile,selected)} profile={profile}/>
     <ApplicationReport key={selected.id+'-report'} job={selected} application={selectedDraft} onRecorded={application=>setApplications(prev=>[application,...prev.filter(a=>a.id!==application.id)])}/>
     {!selectedDraft?.externalDelivery&&!activeReview&&!canPrepare(selected)&&!['queued','processing','uncertain','reported','confirmed'].includes(progress.phases[selected.id])&&portalPanel}
     {directMode&&!activeReview&&['confirmed','uncertain'].includes(progress.phases[selected.id])&&directPanel}
     {!directMode&&directPanel}
     <details className="panel form-panel"><summary>{i18n.t("Stillingsannonsen")}</summary><p className="ad-text">{selected.content}</p>{selected.url&&<a className="button secondary" href={selected.url} target="_blank" rel="noopener noreferrer">{i18n.t("Åpne søknadsportal ")}<ExternalLink size={15}/></a>}</details><div className="button-row wrap"><button className="button secondary" onClick={()=>exportCV(false,profile,cvSummary||profile.summary)}><Download size={15}/>{i18n.t("CV som PDF")}</button><button className="button secondary" onClick={()=>download([letter,...answers.map(a=>a.question+'\n'+a.answer)].filter(Boolean).join('\n\n'),`Soknad-${selected.company.replace(/[^\p{L}\p{N}-]/gu,'-')}.txt`,'text/plain;charset=utf-8')} disabled={!letter}>{i18n.t("Last ned søknad")}</button></div></div></>}
    {view==='documents'&&<DocumentsVault documents={documents} signedIn={!!user} onUpload={doc=>{mergeDocuments([doc]);notify('Dokumentet er lagret.');}} onError={message=>notify(message,true)}/>}
    {view==='notifications'&&<NotificationCenter onSetup={openApplicationProfile} notifications={notifications} onOpen={openNotification} onReview={notice=>void openApplicationHelp(notice)} onRead={readNotifications} jobs={jobs} profile={profile} onRefresh={()=>load(true)} browserAvailable={browserConnected} signedIn={!!user} onNotice={notify}/>}
    {view==='billing'&&<Pricing signedIn={!!user}/>}
    {view==='settings'&&<>
     <div className="page-heading workspace-heading"><h1>{i18n.t('Innstillinger')}</h1></div>
     <nav className="workspace-shortcuts" aria-label={i18n.t('Profil og planer')}>
      <button className="workspace-shortcut" onClick={()=>navigate('profile')}><UserRound size={18}/>{i18n.t('Min profil')}<ChevronRight size={16}/></button>
      <button className="workspace-shortcut" onClick={openApplicationProfile}><ShieldCheck size={18}/>{i18n.t('Søknadsprofil')}<ChevronRight size={16}/></button>
      <button className="workspace-shortcut" onClick={()=>navigate('documents')}><FolderOpen size={18}/>{i18n.t('Dokumenter')}<ChevronRight size={16}/></button>
      <button className="workspace-shortcut" onClick={()=>navigate('billing')}><CreditCard size={18}/>{i18n.t('Planer og priser')}<ChevronRight size={16}/></button>
      {admin&&<a className="workspace-shortcut" href="/admin"><ShieldCheck size={18}/>Administrasjon<ChevronRight size={16}/></a>}
     </nav>
     <InstallApp variant="card"/>
     <SettingsDisclosure title={i18n.t('App og varsler')}>
      <section className="panel form-panel language-settings"><div className="section-heading"><h2>{i18n.t('Appspråk')}</h2><LanguageSelector signedIn={!!user} onChange={uiLanguage=>setProfile(p=>({...p,preferences:{...p.preferences,uiLanguage}}))}/></div></section>
      <PushSettings ready={pushReady} publicKey={publicPushKey} signedIn={!!user} onNotice={notify}/>
     </SettingsDisclosure>
     <SettingsDisclosure title={i18n.t('Konto og tilkoblinger')}>
      <AuthenticationSettings/>
      <AccountSettings email={profile.email} signedIn={!!user} onNotice={notify}/>
      <BrowserSettings ready={browserConnected} operator={browserOperator} onChange={setBrowserConnected} onNotice={notify}/>
      <AISettings shared={aiShared} ready={aiReady} signedIn={!!user} onChange={setAiReady} onNotice={notify}/>
     </SettingsDisclosure>
     <SettingsDisclosure title={i18n.t('Dine opplysninger')}>
      <section className="panel form-panel"><p className="muted">{i18n.t("Profilen og utkastene dine tilhører deg. Du kan laste ned en kopi eller slette arbeidsområdet.")}</p><div className="data-action"><div><strong>{i18n.t("Last ned alle opplysninger")}</strong><p>{i18n.t("Profil, stillinger og søknader som JSON.")}</p></div><button className="icon-button" aria-label={i18n.t("Last ned mine opplysninger")} onClick={exportAll}><Download size={20}/></button></div><div className="data-action"><div><strong>{i18n.t("Slett arbeidsområdet")}</strong><p>{i18n.t("Fjerner profil, stillinger og søknadsutkast.")}</p></div><button className="icon-button danger" aria-label={i18n.t("Slett mine opplysninger")} onClick={()=>setModal('delete')} disabled={!user}><Trash2 size={20}/></button></div><div className="privacy-box"><ShieldCheck size={20}/><div><strong>{i18n.t("Privat som utgangspunkt")}</strong><p>{i18n.t("CV-en publiseres ikke. Opplysninger sendes til AI-tjenesten når du ber om skrivehjelp.")}</p><p>{i18n.t("Autorisert kundestøtte kan åpne profilen din ved feilsøking. Tilgangen loggføres.")}</p></div></div><a className="text-button" href="/support">{i18n.t('Hjelp og støtte')}<ArrowUpRight size={15}/></a></section>
     </SettingsDisclosure>
    </>}
    <footer className="page-footer"><span>hirlo<span className="brand-dot">.</span></span><span>{i18n.t("Din erfaring. Nye muligheter.")}</span><button onClick={()=>setModal('help')}>{i18n.t("Om førsteversjonen ")}<ArrowUpRight size={13}/></button></footer>
   </main>
  </div>
  {notice&&<div className={'toast '+(notice.error?'toast-error':'')} role={notice.error?'alert':'status'}>{notice.error?<Info size={19}/>:<CheckCircle2 size={19}/>}<span>{i18n.t(notice.text)}</span><button className="icon-button" onClick={()=>setNotice(null)} aria-label={i18n.t("Lukk melding")}><X size={16}/></button></div>}
  {modal==='job'&&<Modal title={i18n.t("Legg til en mulighet")} onClose={()=>setModal(null)}><form onSubmit={addJob}><p className="muted modal-intro">{i18n.t("Lim inn lenken og annonseteksten fra FINN, LinkedIn eller en annen kilde. Kilden gjenkjennes fra lenken; vi henter ikke nettsiden automatisk.")}</p><div className="form-grid"><Field label={i18n.t("Stillingstittel")} value={jobForm.title} onChange={title=>setJobForm({...jobForm,title})} required maxLength={250}/><Field label={i18n.t("Arbeidsgiver")} value={jobForm.company} onChange={company=>setJobForm({...jobForm,company})} required maxLength={250}/><Field label={i18n.t("Sted")} value={jobForm.location} onChange={location=>setJobForm({...jobForm,location})} maxLength={250}/><Field label={i18n.t("Lenke til annonsen")} type="url" value={jobForm.url} onChange={url=>setJobForm({...jobForm,url})} placeholder="https://…"/></div><div className="source-import-label">{i18n.t("Kilde: ")}{i18n.t(sourceLabel(jobSource(jobForm.url)))} {i18n.t(" · manuell import")}</div><Field label={i18n.t("Annonsetekst (minst 30 tegn)")} value={jobForm.content} onChange={content=>setJobForm({...jobForm,content})} area maxLength={20000}/><div className="modal-actions"><button type="button" className="button secondary" onClick={()=>setModal(null)}>{i18n.t("Avbryt")}</button><button className="button primary" disabled={!!busy||jobForm.content.trim().length<30||!user}><BtnSpinner id="job"/>{i18n.t("Lagre stilling ")}<Plus size={16}/></button></div>{!user&&<p className="small muted">{i18n.t("Logg inn for å lagre stillinger.")}</p>}</form></Modal>}
  {modal==='help'&&<Modal title={i18n.t("Velkommen til Hirlo")} onClose={()=>setModal(null)}><p className="muted">{i18n.t("Dette er førsteversjonen av ditt personlige arbeidsområde for jobbsøking.")}</p><div className="help-items"><div><CheckCircle2/><span><strong>{i18n.t("Klar til bruk")}</strong>{i18n.t("Profil, jobbønsker, CV-redigering, PDF via utskrift, Word (.doc), manuelle stillinger og søknadsutkast.")}</span></div><div><Clock/><span><strong>{i18n.t("Avhenger av tilkobling")}</strong>{i18n.t("Koble til OpenAI i innstillinger for søknadsgeneratoren. NAV-søk kan kjøres nå; overvåking styres i profilen. Direkte innsending støtter utvalgte Recruitee-skjemaer. Portaler med egen innlogging trenger en separat tilkobling.")}</span></div><div><ShieldCheck/><span><strong>{i18n.t("Du bestemmer")}</strong>{i18n.t("Søknader sendes bare etter egen godkjenning i innsendingspanelet. Et lagret eller godkjent utkast er ikke en innsending.")}</span></div></div><button className="button primary" onClick={()=>{setModal(null);navigate('cv');}}>{i18n.t("Begynn med CV-en ")}<ArrowRight size={16}/></button></Modal>}
  {modal==='ai-connection'&&<Modal title={i18n.t("AI-skrivehjelp")} onClose={()=>setModal(null)}><AISettings embedded shared={aiShared} ready={aiReady} signedIn={!!user} onChange={ready=>{setAiReady(ready);if(ready)setModal(null);}} onNotice={notify}/></Modal>}
  {modal==='delete'&&<Modal title={i18n.t("Slette arbeidsområdet?")} onClose={()=>setModal(null)}><p className="muted">{i18n.t("Profilen, de lagrede stillingene og søknadsutkastene slettes. Dette kan ikke angres.")}</p><Field label={i18n.t("Skriv SLETT for å bekrefte")} value={deleteText} onChange={setDeleteText} maxLength={5}/><div className="modal-actions"><button className="button secondary" onClick={()=>setModal(null)}>{i18n.t("Avbryt")}</button><button className="button destructive" disabled={deleteText!=='SLETT'||!!busy} onClick={deleteAll}><BtnSpinner id="delete"/>{i18n.t("Slett mine opplysninger")}</button></div></Modal>}
  {modal==='ai'&&suggestion&&<Modal title={i18n.t("Et forslag, med dine ord i bunn")} onClose={()=>setModal(null)}><p className="muted">{i18n.t("Kontroller at teksten beskriver deg riktig før du bruker den.")}</p><h3>{i18n.t("Profiltekst")}</h3><p className="suggestion-text">{suggestion.summary}</p><h3>{i18n.t("Kompetanse")}</h3><p className="suggestion-text">{suggestion.skills}</p>{suggestion.questions.length>0&&<div className="questions"><strong>{i18n.t("Dette bør du avklare")}</strong><ul>{suggestion.questions.map((q,i)=><li key={i}>{q}</li>)}</ul></div>}<div className="modal-actions"><button className="button secondary" onClick={()=>setModal(null)}>{i18n.t("Avbryt")}</button><button className="button primary" onClick={()=>{update({summary:suggestion.summary||profile.summary,skills:suggestion.skills||profile.skills});setModal(null);notify('Forslaget er satt inn. Lagre når du er fornøyd.');}}>{i18n.t("Bruk forslaget ")}<Check size={16}/></button></div></Modal>}
 {user&&<ApplicationHelpPopup key={user.email} ownerKey={user.email} notifications={notifications} phases={progress.phases} onOpen={openApplicationHelp}/>}
 {helpContinuation&&<ApplicationContinuation {...helpContinuation} profile={profile} onClose={()=>setHelpContinuation(null)} onRefresh={()=>load(true)} onReview={()=>{const job=helpContinuation.job;setHelpContinuation(null);void openJob(job,true);}} onRestart={()=>{const job=helpContinuation.job;setHelpContinuation(null);void openJob(job,true);}}/>}
 <SetupHelp profile={profile} onStep={openSetupStep}/></div>;
}
