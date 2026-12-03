import translations from './role-aliases.json';
import type {Profile} from './model';
export const roleSuggestions=[
 ['Økonomi','økonomi','Finance','Ekonomi'],['Finans','økonomi','Finance','Finans'],['Regnskap','økonomi','Accounting','Redovisning'],['Analyse','analyse','Analysis','Analys'],
 ['Økonomirådgiver','økonomi','Financial advisor','ekonom'],['Controller','økonomi','Financial controller','Business controller'],['Analytiker','analyse','Analyst','Analytiker'],['Regnskapsfører','økonomi','Accountant','Redovisningsekonom'],['Revisor','økonomi','Auditor','Revisor'],['Finansrådgiver','økonomi','Financial advisor','Finansiell rådgivare'],['Innkjøper','økonomi','Purchaser','Inköpare'],['Prosjektcontroller','økonomi','Project controller','Projektcontroller'],['Lønnsmedarbeider','økonomi','Payroll','Löneadministratör'],['Saksbehandler','administrasjon','Case officer','Handläggare'],['Rådgiver','administrasjon','Advisor','Rådgivare'],['Konsulent','administrasjon','Consultant','Konsult'],['Prosjektleder','ledelse','Project manager','Projektledare'],['Avdelingsleder','ledelse','Department manager','Avdelningschef'],['Teamleder','ledelse','Team leader','Teamledare'],['HR-rådgiver','HR','HR advisor','HR specialist'],['Rekrutterer','HR','Recruiter','Rekryterare'],['Administrasjonsmedarbeider','administrasjon','Administrator','Administratör'],['Kundeservicemedarbeider','service','Customer service','Kundtjänst'],['Selger','salg','Sales','Säljare'],['Key Account Manager','salg','Account manager','Account manager'],['Markedsfører','markedsføring','Marketing','Marknadsförare'],['Innholdsprodusent','markedsføring','Content creator','Innehållsproducent'],['Butikkmedarbeider','service','Retail assistant','Butiksmedarbetare'],['Butikksjef','ledelse','Store manager','Butikschef'],['Utvikler','IT','Developer','Utvecklare'],['Frontendutvikler','IT','Frontend developer','Frontendutvecklare'],['Backendutvikler','IT','Backend developer','Backendutvecklare'],['Fullstackutvikler','IT','Full stack developer','Fullstackutvecklare'],['Dataanalytiker','IT','Data analyst','Dataanalytiker'],['Data engineer','IT','Data engineer','Data engineer'],['Data scientist','IT','Data scientist','Data scientist'],['IT-konsulent','IT','IT consultant','IT konsult'],['IT-support','IT','IT support','IT support'],['UX-designer','design','UX designer','UX designer'],['Grafisk designer','design','Graphic designer','Grafisk designer'],['Produktleder','IT','Product manager','Produktchef'],['Ingeniør','teknikk','Engineer','Ingenjör'],['Prosjektingeniør','teknikk','Project engineer','Projektingenjör'],['Elektroingeniør','teknikk','Electrical engineer','Elkraftingenjör'],['Mekaniker','teknikk','Mechanic','Mekaniker'],['Elektriker','håndverk','Electrician','Elektriker'],['Rørlegger','håndverk','Plumber','Rörmokare'],['Tømrer','håndverk','Carpenter','Snickare'],['Byggeleder','bygg','Construction manager','Byggledare'],['Arkitekt','bygg','Architect','Arkitekt'],['Sykepleier','helse','Nurse','Sjuksköterska'],['Helsefagarbeider','helse','Healthcare assistant','Undersköterska'],['Lege','helse','Doctor','Läkare'],['Fysioterapeut','helse','Physiotherapist','Fysioterapeut'],['Psykolog','helse','Psychologist','Psykolog'],['Lærer','utdanning','Teacher','Lärare'],['Barnehagelærer','utdanning','Preschool teacher','Förskollärare'],['Barne- og ungdomsarbeider','utdanning','Childcare','Barnskötare'],['Forsker','forskning','Researcher','Forskare'],['Jurist','jus','Legal counsel','Jurist'],['Logistikkmedarbeider','logistikk','Logistics','Logistik'],['Lagerarbeider','logistikk','Warehouse','Lagerarbetare'],['Sjåfør','transport','Driver','Chaufför'],['Kokk','service','Chef','Kock'],['Servitør','service','Waiter','Servitör'],['Resepsjonist','service','Receptionist','Receptionist'],['Renholder','service','Cleaner','Lokalvårdare'],['Produksjonsmedarbeider','industri','Production worker','Produktionsmedarbetare'],['Sikkerhetsvakt','sikkerhet','Security guard','Väktare'],
 ["Bonde", "landbruk", "Farmer", "Lantbrukare"],
 ["Agronom", "landbruk", "Agronomist", "Agronom"],
 ["Gartner", "landbruk", "Gardener", "Trädgårdsmästare"],
 ["Skogsarbeider", "skogbruk", "Forestry worker", "Skogsarbetare"],
 ["Fisker", "fiske og havbruk", "Fisher", "Fiskare"],
 ["Havbruksarbeider", "fiske og havbruk", "Aquaculture technician", "Vattenbrukstekniker"],
 ["Matros", "sjøfart", "Deckhand", "Matros"],
 ["Styrmann", "sjøfart", "Deck officer", "Styrman"],
 ["Maskinist", "sjøfart", "Marine engineer", "Maskinist"],
 ["Pilot", "luftfart", "Pilot", "Pilot"],
 ["Flygeleder", "luftfart", "Air traffic controller", "Flygledare"],
 ["Lokfører", "transport", "Train driver", "Lokförare"],
 ["Bussjåfør", "transport", "Bus driver", "Bussförare"],
 ["Lastebilsjåfør", "transport", "Truck driver", "Lastbilschaufför"],
 ["Bud", "transport", "Courier", "Bud"],
 ["Byggdrifter", "eiendom", "Facilities technician", "Fastighetstekniker"],
 ["Vaktmester", "eiendom", "Caretaker", "Vaktmästare"],
 ["Eiendomsmegler", "eiendom", "Real estate agent", "Fastighetsmäklare"],
 ["Murer", "håndverk", "Bricklayer", "Murare"],
 ["Taktekker", "håndverk", "Roofer", "Takläggare"],
 ["Maler", "håndverk", "Painter", "Målare"],
 ["Flislegger", "håndverk", "Tiler", "Plattsättare"],
 ["Heismontør", "håndverk", "Elevator technician", "Hisstekniker"],
 ["Sveiser", "industri", "Welder", "Svetsare"],
 ["Industrimekaniker", "industri", "Industrial mechanic", "Industrimekaniker"],
 ["CNC-operatør", "industri", "CNC operator", "CNC operatör"],
 ["Prosessoperatør", "industri", "Process operator", "Processoperatör"],
 ["Maskinfører", "bygg", "Machine operator", "Maskinförare"],
 ["Automatiker", "teknikk", "Automation technician", "Automationstekniker"],
 ["Servicetekniker", "teknikk", "Service technician", "Servicetekniker"],
 ["Bilmekaniker", "bil og motor", "Automotive technician", "Bilmekaniker"],
 ["Dekkmontør", "bil og motor", "Tyre fitter", "Däckmontör"],
 ["Frisør", "personlig tjenesteyting", "Hairdresser", "Frisör"],
 ["Hudpleier", "personlig tjenesteyting", "Beauty therapist", "Hudterapeut"],
 ["Treningsinstruktør", "idrett", "Fitness instructor", "Träningsinstruktör"],
 ["Hotellmedarbeider", "hotell og reiseliv", "Hotel staff", "Hotellmedarbetare"],
 ["Reiselivsmedarbeider", "hotell og reiseliv", "Travel consultant", "Resekonsult"],
 ["Kantinemedarbeider", "mat og servering", "Catering assistant", "Köksbiträde"],
 ["Oppvaskmedarbeider", "mat og servering", "Kitchen porter", "Diskare"],
 ["Baker", "mat og servering", "Baker", "Bagare"],
 ["Slakter", "mat og servering", "Butcher", "Slaktare"],
 ["Tannlege", "helse", "Dentist", "Tandläkare"],
 ["Tannhelsesekretær", "helse", "Dental assistant", "Tandsköterska"],
 ["Farmasøyt", "helse", "Pharmacist", "Apotekare"],
 ["Radiograf", "helse", "Radiographer", "Röntgensjuksköterska"],
 ["Bioingeniør", "laboratorium", "Biomedical scientist", "Biomedicinsk analytiker"],
 ["Laborant", "laboratorium", "Laboratory technician", "Laboratorietekniker"],
 ["Ergoterapeut", "helse", "Occupational therapist", "Arbetsterapeut"],
 ["Vernepleier", "omsorg", "Social care worker", "Stödpedagog"],
 ["Sosionom", "sosialt arbeid", "Social worker", "Socionom"],
 ["Barnevernspedagog", "sosialt arbeid", "Child welfare officer", "Socialpedagog"],
 ["Veterinær", "dyr", "Veterinarian", "Veterinär"],
 ["Dyrepleier", "dyr", "Veterinary nurse", "Djursjukskötare"],
 ["Politi", "beredskap", "Police officer", "Polis"],
 ["Brannkonstabel", "beredskap", "Firefighter", "Brandman"],
 ["Fengselsbetjent", "beredskap", "Prison officer", "Kriminalvårdare"],
 ["Offiser", "forsvar", "Military officer", "Officer"],
 ["Soldat", "forsvar", "Soldier", "Soldat"],
 ["Advokat", "jus", "Lawyer", "Advokat"],
 ["Forsikringsrådgiver", "økonomi", "Insurance advisor", "Försäkringsrådgivare"],
 ["Bærekraftsrådgiver", "miljø", "Sustainability advisor", "Hållbarhetsrådgivare"],
 ["Miljøkonsulent", "miljø", "Environmental consultant", "Miljökonsult"],
 ["Renovatør", "miljø", "Waste collection worker", "Renhållningsarbetare"],
 ["Bibliotekar", "kultur", "Librarian", "Bibliotekarie"],
 ["Journalist", "media", "Journalist", "Journalist"],
 ["Fotograf", "media", "Photographer", "Fotograf"],
 ["Skuespiller", "kultur", "Actor", "Skådespelare"],
 ["Musiker", "kultur", "Musician", "Musiker"],
 ["Lydtekniker", "kultur", "Sound engineer", "Ljudtekniker"],
 ["Tolk", "språk", "Interpreter", "Tolk"],
 ["Oversetter", "språk", "Translator", "Översättare"],
 ["Prest", "livssyn", "Chaplain", "Präst"],
 ["Lærling", "opplæring", "Apprentice", "Lärling"],
 ["Sommerjobb", "opplæring", "Summer job", "Sommarjobb"]
] as const;
export function selectedRoles(value:string){return [...new Set(value.split(/[,;\n]/).map(v=>v.trim()).filter(Boolean))].slice(0,40);}
export const jobAreas=[...new Set(roleSuggestions.map(r=>r[1]))];
export function hasSearchPreferences(p:Profile){return !!p.preferences.roles.trim()||!!p.preferences.areas?.length;}
export function searchRoles(p:Profile){
 const explicit=selectedRoles(p.preferences.roles);
 const broad=roleSuggestions.filter(r=>p.preferences.areas?.includes(r[1])).map(r=>r[0]);
 return [...new Set([...explicit,...broad,...(!explicit.length&&!broad.length?[p.headline].filter(Boolean):[])])];
}
export function searchRoleQueries(p:Profile,language:'en'|'sv'|'nb'='nb'){return [...new Set(searchRoles(p).flatMap(role=>roleQueries(role,language)))];}
function buildRoleQueries(value:string,language:'en'|'sv'|'nb'='nb'){
 return [...new Set(selectedRoles(value).flatMap(role=>{
  const row=roleSuggestions.find(r=>[r[0],r[2],r[3],...(translations[r[0]]||[])].some(alias=>alias.toLocaleLowerCase()===role.toLocaleLowerCase()));
  const category=(row?.[0]||role).toLocaleLowerCase();
  const aliases=row?translations[row[0]]||[]:[];
  if(['økonom','ekonom','økonomi','finans'].includes(category)){
   if(language==='en')return ['Finance','Financial','Controller','Accountant','Accounting','Treasury','Payroll','Auditor','Economist','Buchhalter','Comptable','Controlling','Finansrådgiver','Regnskapsfører','Forsikringsrådgiver',role,...aliases];
   if(language==='sv')return ['Ekonom',role,'Controller','Redovisningsekonom','Finansiell rådgivare','Försäkringsrådgivare',...aliases];
   return [role,'Finansrådgiver','Regnskapsfører','Controller','Forsikringsrådgiver'];
  }
  if(language==='en'&&category==='sykepleier')return ['Nurse','Nursing','Pflegefachperson','Pflegefachfrau','Pflegefachmann','Infirmier','Infirmière',role,...aliases];
  return language==='nb'||!row?[role]:[row[language==='en'?2:3],role,row[0],row[2],row[3],...aliases];
 }))];
}

const queryCache=new Map<string,string[]>();
export function roleQueries(value:string,language:'en'|'sv'|'nb'='nb'){
 const key=language+':'+value;const cached=queryCache.get(key);if(cached)return cached.slice();
 const result=buildRoleQueries(value,language);if(queryCache.size>=256)queryCache.delete(queryCache.keys().next().value!);queryCache.set(key,result);return result.slice();
}
