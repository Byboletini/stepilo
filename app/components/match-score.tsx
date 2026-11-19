'use client';
import type {Job, Profile} from '@/lib/model';
import {scoreJob} from '@/lib/match-score';
import {useI18n} from './i18n';

const labels={role:'Ønsket rolle',skills:'Kompetanse',experience:'Arbeidserfaring',education:'Utdanning',languages:'Språk',preferences:'Jobbønsker'};
export function MatchDetails({job,profile}:{job:Job;profile:Profile}){
 const i18n=useI18n();const match=job.match||scoreJob(profile,job);
 return <details className="match-score-details"><summary><span className={'match-score-badge '+(match.selected?'recommended':'')}>{match.score}/100</span> {i18n.t('Matchscore')} · {i18n.t(match.selected?'Anbefalt':'Under valgt grense eller utenfor filtre')}</summary><div className="match-score-body"><p>{i18n.t('Foreløpig vurdering av tekstlig samsvar med CV og jobbønsker. Ikke sannsynlighet for intervju eller ansettelse.')}</p><p>{i18n.t('Datagrunnlag')}: {i18n.t(match.confidence==='high'?'Godt':match.confidence==='medium'?'Middels':'Begrenset')}{!match.eligible?' · '+i18n.t('Oppfyller ikke de lagrede søkefiltrene.'):''}</p><ul>{match.parts.map(part=><li key={part.key}><strong>{i18n.t(labels[part.key])}</strong> <span>{part.unknown?i18n.t('Uavklart'):part.points+'/'+part.max}</span>{part.evidence.length>0&&<small>{i18n.t('Samsvar')}: {part.evidence.join(', ')}</small>}{part.missing.length>0&&<small>{i18n.t('Ikke dokumentert i profilen')}: {part.missing.join(', ')}</small>}</li>)}</ul><p>{i18n.t('Poengene vektes over vurderbare områder. Manglende opplysninger begrenser scoren. Språknivå, autorisasjon, arbeidstillatelse og fritekstønsker må kontrolleres før innsending.')}</p></div></details>;
}
export function MatchPreferences({profile,onChange}:{profile:Profile;onChange:(p:Profile['preferences'])=>void}){
 const i18n=useI18n();const value=profile.preferences.minMatchScore??60;
 return <div className="match-preferences"><label className="field"><span>{i18n.t('Minste matchscore for nye anbefalinger')}: <strong>{value}/100</strong></span><input type="range" min="0" max="100" step="1" value={value} onChange={event=>onChange({...profile.preferences,minMatchScore:Number(event.target.value)})}/></label><p className="small muted">{i18n.t('Standard er 60. Nye automatiske treff, varsler og utkast må nå grensen og passe søkefiltrene. Lagre profilen for å bruke valget. Tidligere treff beholdes.')}</p></div>;
}
