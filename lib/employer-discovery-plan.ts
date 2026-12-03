import {searchRoles,roleQueries,roleSuggestions} from './roles';
import {selectedCountryCodes} from './europe';
import type {Profile} from './model';

export const employerSectors={banks:{label:'Banker',classes:['Q22687']},accounting:{label:'Regnskap og revisjon',classes:['Q2781630'],industries:['Q4116214']},insurance:{label:'Forsikring',classes:['Q2143354'],industries:['Q43183']},hospitals:{label:'Sykehus',classes:['Q16917']},clinics:{label:'Klinikker',classes:['Q1774898']},care:{label:'Omsorg og hjemmepleie',classes:['Q837142','Q1642542']},business:{label:'Bedrifter på tvers av bransjer',classes:['Q4830453']},organisations:{label:'Offentlige og andre organisasjoner',classes:['Q43229']}} as const;
export type EmployerSector=keyof typeof employerSectors;
export type EmployerDiscoveryPlan={countries:string[];sectors:EmployerSector[];roleCount:number};
export function employerDiscoveryPlan(p:Profile):EmployerDiscoveryPlan{
 const roles=searchRoles(p),queries=roles.flatMap(r=>roleQueries(r,'en')),areas=new Set(p.preferences.areas||[]);
 for(const row of roleSuggestions)if(queries.some(q=>[row[0],row[2],row[3]].some(v=>v.toLowerCase()===q.toLowerCase())))areas.add(row[1]);
 const finance=areas.has('økonomi')||queries.some(q=>/(?:^|[^\p{L}\p{N}])(financ|finans|account|controller|payroll|econom|auditor|økonom|ekonom|regnskap|redovisning|buchhalt|insur|forsikr|försäkr)/iu.test(q));
 const health=areas.has('helse')||queries.some(q=>/(?:^|[^\p{L}\p{N}])(nurs|sykeple|sjuksk|pflege|doctor|lege|infirm|health|physio|tann|dental)/iu.test(q));
 // Industry is a priority, never a claim that other businesses lack finance/IT/HR jobs.
 const sectors:EmployerSector[]=[...(finance?['banks','accounting','insurance'] as const:[]),...(health?['hospitals','clinics','care'] as const:[]),'business',...(!health||finance?['organisations'] as const:[])];
 return {countries:selectedCountryCodes(p),sectors:[...new Set(sectors)],roleCount:roles.length};
}
