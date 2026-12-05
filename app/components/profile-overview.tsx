'use client';
import {Tabs} from '@base-ui/react/tabs';
import {Download,FileText,UserRound} from 'lucide-react';
import {useState,type ReactNode} from 'react';
import {useI18n} from './i18n';
import {countryLabel,selectedCountryCodes,selectedCountryLabel} from '@/lib/europe';
import {geographyLabel} from '@/lib/geography';
import {selectedRoles} from '@/lib/roles';
import type {Entry,Profile} from '@/lib/model';

type ProfileRow=[label:string,value:string|undefined];
type CvSection='person'|'experience'|'education'|'skills';

function ProfileRows({rows}:{rows:ProfileRow[]}){
 const {t}=useI18n();
 const values=rows.filter(([,value])=>value?.trim());
 if(!values.length)return <p className="muted">{t('Ingen opplysninger ennå.')}</p>;
 return <dl className="profile-overview-facts">{values.map(([label,value])=><div key={label}>
  <dt>{t(label)}</dt><dd>{value}</dd>
 </div>)}</dl>;
}

function ProfileEntries({entries}:{entries:Entry[]}){
 const {t}=useI18n();
 const filled=entries.filter(entry=>[entry.title,entry.organization,entry.period,entry.description].some(value=>value.trim()));
 if(!filled.length)return <p className="muted">{t('Ingen opplysninger ennå.')}</p>;
 return <ul className="profile-overview-entries">{filled.map(entry=><li key={entry.id}>
  {(entry.title||entry.organization)&&<h3>{entry.title||entry.organization}</h3>}
  {(entry.title&&entry.organization||entry.period)&&<p className="muted">{[entry.title&&entry.organization,entry.period].filter(Boolean).join(' · ')}</p>}
  {entry.description&&<p>{entry.description}</p>}
 </li>)}</ul>;
}

function ProfileCard({title,children,onEdit}:{title:string;children:ReactNode;onEdit?:()=>void}){
 const {t}=useI18n();
 return <section className="panel form-panel profile-overview-card" aria-label={t(title)}>
  <div className="profile-overview-heading">
   <h2>{t(title)}</h2>
   {onEdit&&<button className="button secondary compact" type="button" onClick={onEdit} aria-label={t('Rediger {0}',t(title))}>{t('Rediger')}</button>}
  </div>
  {children}
 </section>;
}

function ApplicationAnswers({profile,onEdit}:{profile:Profile;onEdit:()=>void}){
 const {t,country,date}=useI18n();
 const answers=profile.applicationProfile;
 const choice=(value:string)=>t(value==='yes'?'Ja':value==='no'?'Nei':'Uavklart');
 const start=answers?.availability==='date'&&answers.startDate
  ? date(new Date(answers.startDate+'T00:00:00Z'),{dateStyle:'medium',timeZone:'UTC'})
  : answers?.availability==='notice'?answers.noticePeriod||t('Etter oppsigelsestiden')
  : answers?.availability==='immediate'?t('Med en gang')
  : answers?.availability==='discuss'?t('Avtales med arbeidsgiver'):undefined;
 return <ProfileCard title="Søknadsprofil" onEdit={onEdit}>
  <ProfileRows rows={[
   ['Bostedsland',answers?.residenceCountry?country(answers.residenceCountry,countryLabel(answers.residenceCountry)):undefined],
   ['Er du villig til å flytte?',answers?.relocation?answers.relocation==='discuss'?t('Avhenger av stillingen'):choice(answers.relocation):undefined],
   ['Når kan du begynne?',start],
   ['Lønnsforventning',answers?.salaryMode==='provide'?answers.salaryExpectation:answers?.salaryMode==='discuss'?t('Jeg vil diskutere lønn med arbeidsgiver'):undefined],
   ['Kan opplysningene brukes i senere rekrutteringer?',answers?.futureRecruitment?t(answers.futureRecruitment==='ask'?'Spør meg for hver arbeidsgiver':'Nei, bare til den aktuelle stillingen'):undefined],
   ['Når arbeidsgiver spør om kjønn',answers?.genderDisclosure?t(answers.genderDisclosure==='ask'?'La meg svare selv':'Velg «ønsker ikke å oppgi» når det finnes'):undefined],
  ]}/>
  {!!answers?.workRights.length&&<details className="workspace-details profile-overview-disclosure">
   <summary>{t('Se arbeidsrett per land')}</summary>
   <ul className="profile-overview-entries">{answers.workRights.map(right=><li key={right.country}>
    <h3>{country(right.country,countryLabel(right.country))}</h3>
    <ProfileRows rows={[
     ['Arbeidsrett',choice(right.authorized)],['Trenger sponsing',choice(right.sponsorship)],
    ]}/>
   </li>)}</ul>
  </details>}
 </ProfileCard>;
}

export default function ProfileOverview({profile,preview,preferencesEditor,onEditCv,onEditApplication,onExportCv,dirty}:{
 profile:Profile;preview:ReactNode;preferencesEditor:ReactNode;onEditCv:(section:CvSection)=>void;
 onEditApplication:()=>void;onExportCv:()=>void;dirty:boolean;
}){
 const {t,countries}=useI18n();
 const [editingPreferences,setEditingPreferences]=useState(false);
 const p=profile.preferences;
 const selected=selectedCountryLabel(profile);
 const workCountries=selected==='Hele verden'||selected==='Hele Europa'?t(selected):countries(selectedCountryCodes(profile));
 return <>
  <div className="page-heading workspace-heading"><h1>{t('Min profil')}</h1>{dirty&&<span className="pill neutral">{t('Ulagrede endringer')}</span>}</div>
  <Tabs.Root defaultValue="profile" className="profile-overview">
   <Tabs.List className="profile-overview-tabs" aria-label={t('Min profil')}>
    <Tabs.Tab value="profile"><UserRound size={17} aria-hidden="true"/>{t('Profil')}</Tabs.Tab>
    <Tabs.Tab value="cv"><FileText size={17} aria-hidden="true"/>CV</Tabs.Tab>
   </Tabs.List>
   <Tabs.Panel value="profile" keepMounted className="profile-overview-panel">
    <div className="profile-overview-grid">
     <ProfileCard title="Om deg" onEdit={()=>onEditCv('person')}>
      <ProfileRows rows={[
       ['Navn',profile.name],['Yrkesoverskrift',profile.headline],['Profiltekst',profile.summary],
       ['E-post',profile.email],['Telefon',profile.phone],['Bosted',profile.location],
      ]}/>
     </ProfileCard>
     <ProfileCard title="Jobbønsker">
      <ProfileRows rows={[
       ['Ønsket rolle',selectedRoles(p.roles).join(', ')],['Fagområder',p.areas.map(area=>t(area)).join(', ')],
       ['Valgte land',workCountries],['Arbeidssted',t(p.workplace)],['Stillingsomfang',t(p.employment)],
       ['Område',p.geography.mode==='any'?p.locations:geographyLabel(profile)],['Andre ønsker eller begrensninger',p.notes],
      ]}/>
      <details className="workspace-details profile-overview-disclosure" onToggle={event=>setEditingPreferences(event.currentTarget.open)}>
       <summary>{t('Rediger jobbønsker')}</summary>
       {editingPreferences&&preferencesEditor}
      </details>
     </ProfileCard>
     <ProfileCard title="Arbeidserfaring" onEdit={()=>onEditCv('experience')}><ProfileEntries entries={profile.experience}/></ProfileCard>
     <ProfileCard title="Utdanning" onEdit={()=>onEditCv('education')}><ProfileEntries entries={profile.education}/></ProfileCard>
     <ProfileCard title="Kompetanse og ferdigheter" onEdit={()=>onEditCv('skills')}><ProfileRows rows={[
      ['Kompetanse',profile.skills],['Språk',profile.languages],
     ]}/></ProfileCard>
     <ApplicationAnswers profile={profile} onEdit={onEditApplication}/>
    </div>
   </Tabs.Panel>
   <Tabs.Panel value="cv" className="profile-overview-panel profile-overview-preview">
    <div className="profile-overview-heading">
     <h2>{t('Hoved-CV')}</h2>
     <div className="button-row wrap">
      <button type="button" className="button secondary" onClick={()=>onEditCv('person')}>{t('Se og rediger CV')}</button>
      <button type="button" className="button primary" onClick={onExportCv} disabled={!profile.name.trim()}><Download size={16} aria-hidden="true"/>{t('Lagre som PDF')}</button>
     </div>
    </div>
    {preview}
   </Tabs.Panel>
  </Tabs.Root>
 </>;
}
