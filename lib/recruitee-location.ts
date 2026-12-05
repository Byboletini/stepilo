import {applicationTarget} from './portal-target';

export const recruiteeLocationRequired='Dette skjemaet krever et eget stedsvalg som integrasjonen ennå ikke støtter.';
export const recruiteeLocationHandoff={
 title:'Arbeidssted må velges hos arbeidsgiveren',
 description:'Feltet for arbeidssted ligger i arbeidsgiverens skjema. Åpne skjemaet, velg hvilken by eller hvilket kontor du vil jobbe ved, og send søknaden der.',
 button:'Åpne søknadsskjema og velg arbeidssted',
};

export function recruiteeApplicationUrl(url:string){
 const target=applicationTarget(url);
 return target?`${target.origin}/o/${target.slug}/c/new`:undefined;
}
