import {z} from 'zod';
import {locales} from './i18n';
import {entrySchema,profileSchema} from './model';

export const cvLanguageSchema=z.enum(locales);
export const cvProfileSchema=profileSchema.pick({
 name:true,headline:true,email:true,phone:true,location:true,summary:true,
 experience:true,education:true,skills:true,languages:true,
});
export type CvProfile=z.infer<typeof cvProfileSchema>;

const revisedEntry=entrySchema.pick({title:true,description:true});
export const cvTextSchema=cvProfileSchema.pick({headline:true,summary:true,skills:true,languages:true}).extend({
 experience:z.array(revisedEntry).max(30),education:z.array(revisedEntry).max(20),
}).strict();

export function hasCvFacts(profile:CvProfile){
 return !!(profile.summary.trim()||profile.skills.trim()||[...profile.experience,...profile.education].some(entry=>entry.title.trim()||entry.description.trim()));
}
