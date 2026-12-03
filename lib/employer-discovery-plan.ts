import {searchRoles,roleQueries,roleSuggestions} from './roles';
import {selectedCountryCodes} from './europe';
import type {Profile} from './model';

export const employerSectors={banks:{label:'Banker',classes:['Q22687']},accounting:{label:'Regnskap og revisjon',classes:['Q2781630'],industries:['Q4116214']},insurance:{label:'Forsikring',classes:['Q2143354'],industries:['Q43183']},hospitals:{label:'Sykehus',classes:['Q16917']},clinics:{label:'Klinikker',classes:['Q1774898']},care:{label:'Omsorg og hjemmepleie',classes:['Q837142','Q1642542']},business:{label:'Bedrifter på tvers av bransjer',classes:['Q4830453']},organisations:{label:'Offentlige og andre organisasjoner',classes:['Q43229']}} as const;
export type EmployerSector=keyof typeof employerSectors;
export type EmployerDiscoveryPlan={countries:string[];sectors:EmployerSector[];roleCount:number};
export function employerDiscoveryPlan(p:Profile):EmployerDiscoveryPlan{
 const roles=searchRoles(p),queries=roles.flatMap(r=>roleQueries(r,'en')),areas=new Set(p.preferences.areas||[]);
 for(const row of roleSuggestions)if(queries.some(q=>[row[0],row[2],row[3]].some(v=>v.toLowerCase()===q.toLowerCase())))areas.add(row[1]);
 // \b is ASCII-only in JavaScript, so it never matches before Æ/Ø/Å or Ä/Ö/Ü.
 const word=(pattern:string)=>new RegExp('(?<![\\p{L}\\p{N}])('+pattern+')','iu');
 const financeTerm=word('financ|finans|account|controller|payroll|econom|auditor|økonom|ekonom|ökonom|regnskap|redovisning|buchhalt|revisor|lønn|treasury|bank');
 const insuranceTerm=word('insur|forsikr|försäkr|versicher|assuran|actuar|aktuar|skadebehandl|underwrit');
 const healthTerm=word('nurs|sykeple|sjuksk|pflege|doctor|lege|läkare|infirm|health|helse|physio|fysio|tann|dental|jordmor|barnmorska');
 const insurance=queries.some(q=>insuranceTerm.test(q));
 const finance=areas.has('økonomi')||insurance||queries.some(q=>financeTerm.test(q));
 const health=areas.has('helse')||queries.some(q=>healthTerm.test(q));
 // Industry is a priority, never a claim that other businesses lack finance/IT/HR jobs.
 const sectors:EmployerSector[]=[...(finance?['banks','accounting','insurance'] as const:[]),...(health?['hospitals','clinics','care'] as const:[]),'business',...(!health||finance?['organisations'] as const:[])];
 return {countries:selectedCountryCodes(p),sectors:[...new Set(sectors)],roleCount:roles.length};
}
