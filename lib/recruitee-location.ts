import {applicationTarget} from './portal-target';

export const recruiteeLocationRequired='Dette skjemaet krever et eget stedsvalg som integrasjonen ennå ikke støtter.';

export function recruiteeApplicationUrl(url:string){
 const target=applicationTarget(url);
 return target?`${target.origin}/o/${target.slug}/c/new`:undefined;
}
