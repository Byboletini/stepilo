import {z} from 'zod';
import {customCvLanguagePattern,isEuropeanCvLanguage,type CvLanguageRequest} from './ai-cv-languages';
import {entrySchema,profileSchema} from './model';

export const cvLanguageSchema=z.union([
 z.custom<Extract<CvLanguageRequest,string>>(value=>typeof value==='string'&&isEuropeanCvLanguage(value)),
 z.object({name:z.string().trim().regex(customCvLanguagePattern)}).strict(),
]);
const heading=z.string().trim().min(1).max(100);
const cvHeadingsSchema=z.object({profile:heading,experience:heading,education:heading,skills:heading,languages:heading}).strict();
export const cvPresentationSchema=z.object({
 tag:z.string().max(35).regex(/^[a-z]{2,8}(?:-[a-z0-9]{2,8})*$/i).refine(value=>{try{new Intl.Locale(value);return true;}catch{return false;}}),
 headings:cvHeadingsSchema,
}).strict();
export const cvProfileSchema=profileSchema.pick({
 name:true,headline:true,email:true,phone:true,location:true,summary:true,
 experience:true,education:true,skills:true,languages:true,
});
export type CvProfile=z.infer<typeof cvProfileSchema>;

const revisedEntry=entrySchema.pick({title:true,description:true}).extend({ref:z.string().max(16)});
export const cvTextSchema=cvProfileSchema.pick({headline:true,summary:true,skills:true,languages:true}).extend({
 experience:z.array(revisedEntry).max(30),education:z.array(revisedEntry).max(20),
 presentation:cvPresentationSchema.extend({tag:z.string().max(35)}),
}).strict();

export function cvEntriesForAi(entries:CvProfile['experience'],section:'experience'|'education'){
 return entries.map(({title,description},i)=>({ref:section+'-'+(i+1),title,description}));
}

export function applyCvEntryRevisions(entries:CvProfile['experience'],section:'experience'|'education',revisions:z.infer<typeof revisedEntry>[]){
 const byRef=new Map<string,z.infer<typeof revisedEntry>|undefined>();
 for(const revision of revisions)byRef.set(revision.ref,byRef.has(revision.ref)?undefined:revision);
 let preserved=0,rewritten=0;
 const result=cvEntriesForAi(entries,section).map(({ref},i)=>{
  const original=entries[i];
  const proposal=byRef.get(ref);
  const title=proposal?.title.trim();
  const description=proposal?.description.trim();
  if((!title&&original.title.trim())||(!description&&original.description.trim()))preserved++;
  if(title||description)rewritten++;
  return {...original,title:title||original.title,description:description||original.description};
 });
 return {result,preserved,rewritten};
}

export function hasCvFacts(profile:CvProfile){
 return !!(profile.summary.trim()||profile.skills.trim()||[...profile.experience,...profile.education].some(entry=>entry.title.trim()||entry.description.trim()));
}
