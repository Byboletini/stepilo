type PortalMode='guest'|'assisted';
type PortalEntry={
 name:string;
 market:string;
 hosts:readonly string[];
 mode:PortalMode;
 path?:RegExp;
};
const portals:readonly PortalEntry[]=[
 {name:'Recruitee',market:'Internasjonalt',hosts:['recruitee.com'],mode:'guest'},
 {name:'Teamtailor',market:'Internasjonalt',hosts:['teamtailor.com'],mode:'guest'},
 {name:'Greenhouse',market:'Internasjonalt',hosts:['greenhouse.io'],mode:'guest'},
 {name:'Lever',market:'Internasjonalt',hosts:['lever.co','jobs.eu.lever.co'],mode:'guest'},
 {name:'Ashby',market:'Internasjonalt',hosts:['ashbyhq.com'],mode:'guest'},
 {name:'Workable',market:'Internasjonalt',hosts:['workable.com'],mode:'guest'},
 {name:'SmartRecruiters',market:'Internasjonalt',hosts:['smartrecruiters.com'],mode:'guest'},
 {name:'Personio',market:'Europa',hosts:['*.jobs.personio.de','*.jobs.personio.com'],path:/^\/job\/\d+(?:\/|$)/i,mode:'guest'},
 {name:'Breezy HR',market:'Internasjonalt',hosts:['*.breezy.hr'],path:/^\/p\/[\w-]+(?:\/|$)/i,mode:'guest'},
 {name:'JazzHR',market:'Nord-Amerika / internasjonalt',hosts:['*.applytojob.com'],path:/^\/apply\/(?!jobs(?:\/|$))[\w-]+(?:\/|$)/i,mode:'guest'},
 {name:'BambooHR',market:'Nord-Amerika / internasjonalt',hosts:['*.bamboohr.com'],path:/^\/careers\/\d+(?:\/|$)/i,mode:'guest'},
 {name:'Pinpoint',market:'Storbritannia / internasjonalt',hosts:['*.pinpointhq.com'],path:/^\/(?:postings|jobs)\/[\w-]+(?:\/|$)/i,mode:'guest'},
 {name:'Jobvite',market:'Nord-Amerika / internasjonalt',hosts:['=jobs.jobvite.com'],path:/^\/[\w-]+\/job\/[\w-]+(?:\/|$)/i,mode:'guest'},
 {name:'Manatal',market:'Asia / internasjonalt',hosts:['careers-page.com'],path:/^\/(?:[\w-]+\/)?jobs?\/[\w-]+(?:\/|$)/i,mode:'guest'},
 {name:'Emply',market:'Norden / internasjonalt',hosts:['*.career.emply.com'],path:/^\/(?:[a-z]{2}\/)?apply\/[\w-]+\/[\w-]+(?:\/|$)/i,mode:'guest'},
 {name:'Homerun',market:'Europa',hosts:['*.homerun.co'],path:/^\/[\w-]+\/apply(?:\/|$)/i,mode:'guest'},
 {name:'Webcruiter',market:'Norden',hosts:['webcruiter.com','webcruiter.no'],mode:'guest'},
 {name:'Jobbnorge',market:'Norge',hosts:['jobbnorge.no'],mode:'guest'},
 {name:'ReachMee',market:'Norden',hosts:['reachmee.com'],mode:'guest'},
 {name:'EasyCruit',market:'Norden / Europa',hosts:['easycruit.com'],mode:'guest'},
 {name:'Workday',market:'Internasjonalt',hosts:['myworkdayjobs.com'],mode:'guest'},
 {name:'Workday (rekrutteringsside)',market:'Internasjonalt',hosts:['=wd1.myworkdaysite.com','=wd3.myworkdaysite.com','=wd5.myworkdaysite.com','=wd12.myworkdaysite.com'],path:/^\/recruiting\//i,mode:'assisted'},
 {name:'Oracle Recruiting Cloud',market:'Internasjonalt',hosts:['oraclecloud.com'],path:/^\/hcmUI\/CandidateExperience\//i,mode:'assisted'},
 {name:'Oracle Taleo',market:'Internasjonalt',hosts:['taleo.net'],path:/^\/careersection\//i,mode:'assisted'},
 {name:'iCIMS',market:'Internasjonalt',hosts:['icims.com'],path:/^\/(?:careers-home\/)?jobs(?:\/|$)/i,mode:'assisted'},
 {name:'SAP SuccessFactors',market:'Internasjonalt',hosts:['successfactors.com','successfactors.eu'],path:/^\/career(?:\/|$)/i,mode:'assisted'},
 {name:'Dayforce',market:'Internasjonalt',hosts:['=jobs.dayforcehcm.com'],path:/\/jobs\/\d+(?:\/|$)/i,mode:'assisted'},
 {name:'UKG Pro Recruiting',market:'Nord-Amerika / internasjonalt',hosts:['=recruiting.ultipro.com'],path:/\/JobBoard\/[\w-]+\/OpportunityDetail(?:\/|$)/i,mode:'assisted'},
 {name:'PageUp',market:'Australia / Asia / internasjonalt',hosts:['pageuppeople.com'],path:/\/job\/\d+|^\/apply\//i,mode:'assisted'},
 {name:'JOIN',market:'Europa',hosts:['=join.com','=www.join.com'],path:/^\/(?:[a-z]{2}\/)?companies\/[\w-]+\/\d+/i,mode:'assisted'},
 {name:'Welcome to the Jungle',market:'Europa',hosts:['=welcometothejungle.com','=www.welcometothejungle.com'],path:/^\/(?:[a-z]{2}\/)?companies\/[\w-]+\/jobs\/[\w-]+/i,mode:'assisted'},
 {name:'ApplyToEducation',market:'Canada',hosts:['=network.applytoeducation.com'],path:/^\/Applicant\/JobDescription\.aspx$/i,mode:'assisted'},
 {name:'Harri',market:'Storbritannia / Nord-Amerika',hosts:['=harri.com'],path:/\/job\//i,mode:'assisted'},
 {name:'Gupy',market:'Brasil',hosts:['*.gupy.io'],path:/^\/job\/\d+(?:\/|$)/i,mode:'assisted'},
 {name:'Pandapé',market:'Latin-Amerika',hosts:['*.pandape.computrabajo.com'],path:/^\/Detail\/[\w-]+/i,mode:'assisted'},
 {name:'HERP Careers',market:'Japan',hosts:['=herp.careers'],path:/^\/v1\/[\w-]+\/[\w-]+(?:\/|$)/i,mode:'assisted'},
 {name:'HRMOS',market:'Japan',hosts:['=hrmos.co'],path:/^\/pages\/[\w-]+\/jobs\/[\w-]+/i,mode:'assisted'},
 {name:'eRecruiter',market:'Polen',hosts:['=system.erecruiter.pl'],path:/^\/FormTemplates\/RecruitmentForm\.aspx$/i,mode:'assisted'},
 {name:'Cornerstone / SilkRoad',market:'Nord-Amerika / internasjonalt',hosts:['=jobs.silkroad.com'],path:/^\/[\w-]+\/[^/]+\/jobs\/\d+/i,mode:'assisted'},
 {name:'Simplify.hr',market:'Sør-Afrika',hosts:['*.simplify.hr'],path:/^\/Vacancy\/(?:Apply|Detail)\//i,mode:'assisted'},
 {name:'Talentera',market:'Midtøsten',hosts:['*.talentera.com'],path:/^\/(?:[a-z]{2}\/)?(?:jobs|job)\/[\w-]+/i,mode:'assisted'},
 {name:'Moka',market:'Kina',hosts:['=app.mokahr.com'],path:/^\/(?:social-recruitment|apply)\/[\w-]+\/\d+(?:\/|$)/i,mode:'assisted'},
];

export const portalCatalog=portals.map(({name,market,mode})=>({name,market,mode}));

function matchesHost(hostname:string,pattern:string){
 if(pattern.startsWith('='))return hostname===pattern.slice(1);
 if(pattern.startsWith('*.')){
  const suffix=pattern.slice(1);
  return hostname.endsWith(suffix)&&/^[a-z0-9-]+$/.test(hostname.slice(0,-suffix.length));
 }
 return hostname===pattern||hostname.endsWith('.'+pattern);
}

function parsedPortal(value:string){
 try{
  const url=new URL(value);
  if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
  const entry=portals.find(p=>p.hosts.some(host=>matchesHost(url.hostname,host))&&(!p.path||p.path.test(url.pathname)));
  return entry?{url,entry}:null;
 }catch{return null;}
}

export const portalUrl=(value:string)=>parsedPortal(value)?.url??null;
export const supportedPortal=(value:string)=>!!parsedPortal(value);
export const supportsGuestPortal=(value:string)=>parsedPortal(value)?.entry.mode==='guest';
export const portalInfo=(value:string)=>parsedPortal(value)?.entry;
export function applicationPortalLabel(value:string){
 const portal=portalInfo(value);
 if(portal)return portal.name;
 try{const url=new URL(value);return url.protocol==='https:'||url.protocol==='http:'?url.hostname:'';}catch{return '';}
}
