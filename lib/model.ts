import { z } from 'zod';
import {personName} from './person-name';
import {jobAreas} from './roles';
import countryCatalogue from './world-countries.json';
import {applicationProfileSchema} from './application-profile';
import {onboardingSchema} from './onboarding';
import {languageSkillsSchema} from './language-skills';
const str = (max=4000) => z.string().max(max);
export const entrySchema=z.object({id:str(100),title:str(200),organization:str(200),period:str(100),description:str(4000)});
export const profileSchema=z.object({
 applicationProfile:applicationProfileSchema.optional(),
 onboarding:onboardingSchema.optional(),
 cvLanguage:z.enum(['nb','en','de','fr','es','sq']).optional(),
 name:str(160).transform(personName),headline:str(200),email:z.union([z.string().email(),z.literal('')]),phone:str(80),location:str(160),summary:str(5000),
 skills:str(4000),languages:str(1000),languageSkills:languageSkillsSchema.optional(),experience:z.array(entrySchema).max(30),education:z.array(entrySchema).max(20),
 preferences:z.object({minMatchScore:z.number().int().min(0).max(100).default(60),searchIntervalDays:z.union([z.literal(1),z.literal(3),z.literal(7),z.literal(14),z.literal(30)]).default(1),uiLanguage:z.enum(['nb','en','de','fr','es','sq']).optional(),areas:z.array(z.string().refine(v=>jobAreas.includes(v as typeof jobAreas[number]))).max(jobAreas.length).default([]),roles:str(4000).default(''),locations:str(1000),workplace:z.enum(['Alle','På arbeidsplassen','Hybrid','Hjemmekontor']),employment:z.enum(['Alle','Heltid','Deltid']),notes:str(3000),monitoring:z.boolean().default(false),autoDraft:z.boolean().default(false),notifyMatches:z.boolean().default(true),geography:z.object({mode:z.enum(['any','areas','radius']).default('any'),country:str(120).default('Norge'),countries:z.array(z.string().refine(v=>v==='WORLD'||v==='EUROPE'||countryCatalogue.some(c=>c.code===v))).max(252).default([]),counties:z.array(str(100)).max(20).default([]),municipalities:z.array(str(100)).max(100).default([]),center:str(100).default(''),radiusKm:z.number().min(5).max(500).default(50)}).default({})}),
});
export type Profile=z.infer<typeof profileSchema>;
export type Entry=z.infer<typeof entrySchema>;
export const emptyProfile:Profile={name:'',headline:'',email:'',phone:'',location:'',summary:'',skills:'',languages:'',experience:[],education:[],preferences:{minMatchScore:60,searchIntervalDays:1,areas:[],roles:'',locations:'',workplace:'Alle',employment:'Alle',notes:'',monitoring:false,autoDraft:false,notifyMatches:true,geography:{mode:'any',country:'Norge',countries:[],counties:[],municipalities:[],center:'',radiusKm:50}}};
export const jobSchema=z.object({title:str(250).min(1),company:str(250).min(1),location:str(250),url:z.union([z.string().url().refine(v=>/^https?:\/\//i.test(v)),z.literal('')]),content:str(20000).min(30)});
export type Job=z.infer<typeof jobSchema>&{id:string;createdAt:string;source:'manual'|'nav'|'finn'|'linkedin'|'jobtech'|'arbeitnow'|'himalayas'|'jobicy'|'remotli'|'employer'|'jooble';importMethod?:'manual';workLocations?:{city?:string;municipality?:string;county?:string;country?:string;latitude?:number;longitude?:number}[];sourceId?:string;sourceCheckedAt?:string;expires?:string;reasons?:string[];match?:import('./match-score').MatchScore;remote?:boolean;eligibleCountries?:string[];timezoneRestrictions?:number[];sourceUrl?:string;applicationUrl?:string};
export const answerSchema=z.object({question:str(1000).min(1),answer:str(4000)});
export const applicationInput=z.object({jobId:str(250),language:z.enum(['nb','en','de','fr','es','sq']).optional(),letter:str(12000),cvSummary:str(5000),approve:z.boolean().optional(),answers:z.array(answerSchema).max(12).optional(),questions:z.array(z.string().max(800)).max(12).optional(),fit:z.array(z.object({requirement:z.string().max(500),evidence:z.string().max(1200)})).max(10).optional()});
export type Application={id:string;jobId:string;language?:import('./i18n').Locale;letter:string;cvSummary:string;tailoredLetterSource?:string;generated?:boolean;generatedLetter?:string;profile:Profile;status:'draft'|'approved';updatedAt:string;approvedAt:string|null;answers?:z.infer<typeof answerSchema>[];questions?:string[];fit?:{requirement:string;evidence:string}[];externalDelivery?:{reportedAt:string;evidence:string;receiptUrl?:string}};
export function completion(p:Profile){const checks=[p.name,p.email,p.headline,p.summary,p.experience.some(e=>e.title&&e.organization),p.education.some(e=>e.title&&e.organization),p.skills,p.preferences.roles||p.preferences.areas.length];return {done:checks.filter(Boolean).length,total:checks.length};}
export function profileText(p:Profile,summary=p.summary){return [p.name,p.headline,[p.email,p.phone,p.location].filter(Boolean).join(' · '),summary&&'PROFIL\n'+summary,p.experience.length&&'ARBEIDSERFARING\n'+p.experience.map(e=>`${e.title} | ${e.organization}\n${e.period}\n${e.description}`).join('\n\n'),p.education.length&&'UTDANNING\n'+p.education.map(e=>`${e.title} | ${e.organization}\n${e.period}\n${e.description}`).join('\n\n'),p.skills&&'KOMPETANSE\n'+p.skills,p.languages&&'SPRÅK\n'+p.languages].filter(Boolean).join('\n\n');}

export type SavedDocument={id:string;name:string;mime:string;size:number;kind:'cv'|'letter'|'attachment';createdAt:string;applicationId?:string};
export type JobNotification={id:string;jobId:string;title:string;body:string;summary?:string;matchScore?:number;applicationMessage?:string;applicationReason?:string;applicationUpdatedAt?:string;applicationStatus?:'needs_review'|'queued'|'ready'|'submitted'|'unknown';applicationSessionId?:string;applicationSessionExpiresAt?:string;createdAt:string;readAt:string|null};
export type SubmissionStatus='ready'|'sending'|'submitted'|'failed'|'unknown';
export type ApplicationSubmission={id:string;jobId:string;applicationId:string;status:SubmissionStatus;hash:string;provider:'recruitee';target:string;jobTitle:string;createdAt:string;updatedAt:string;documents:SavedDocument[];receipt?:{provider:string;reference:string;receivedAt:string};error?:string};

export type PortalSession={id:string;jobId:string;status:'active'|'closed'|'reported';target:string;documents:SavedDocument[];createdAt:string;expiresAt:string;reportedAt?:string;recruiteeOffice?:boolean;delivery?:{status:'sending'|'submitted'|'unknown';updatedAt:string;evidence?:string;};};
