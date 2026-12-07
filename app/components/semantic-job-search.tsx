'use client';

import {useState, type FormEvent} from 'react';
import {ExternalLink, Search} from 'lucide-react';
import {useI18n} from './i18n';
import {availableCountries, selectedCountryCodes} from '@/lib/europe';
import {roleSuggestions, selectedRoles} from '@/lib/roles';
import type {Profile} from '@/lib/model';
import type {SemanticJobResult} from '@/lib/semantic-job-results';

export default function SemanticJobSearch({profile}: {profile: Profile}) {
  const i18n = useI18n();
  const [role, setRole] = useState('');
  const [country, setCountry] = useState('');
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<SemanticJobResult | null>(null);
  const [error, setError] = useState(false);
  const savedRoles = selectedRoles(profile.preferences.roles).map(value => value.toLowerCase());
  const savedRole = roleSuggestions.findIndex(item => [item[0], item[2], item[3]].some(alias => savedRoles.includes(alias.toLowerCase())));
  const chosenRole = role || (savedRole >= 0 ? String(savedRole) : '');
  const chosenCountry = country || selectedCountryCodes(profile)[0] || 'NO';

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !chosenRole) return;
    setPending(true);
    setError(false);
    setResult(null);
    try {
      const query = new URLSearchParams({role: chosenRole, country: chosenCountry});
      const response = await fetch('/api/search/semantic?' + query.toString(), {method: 'POST'});
      if (!response.ok) throw new Error('Search failed');
      setResult(await response.json() as SemanticJobResult);
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return <section className="panel form-panel" aria-labelledby="similar-jobs-heading">
    <h2 id="similar-jobs-heading">{i18n.t('Finn lignende stillinger')}</h2>
    <p>{i18n.t('Søk etter roller med lignende arbeidsoppgaver i verdensutvalget, også når annonsene bruker andre titler eller språk.')}</p>
    <form onSubmit={search}>
      <div className="form-grid">
        <label className="field">
          <span>{i18n.t('Yrkestittel')}</span>
          <select value={chosenRole} required disabled={pending} onChange={event => {
            setRole(event.currentTarget.value);
            setResult(null);
            setError(false);
          }}>
            <option value="" disabled>{i18n.t('Velg yrkestittel')}</option>
            {roleSuggestions.map(([name], index) => <option key={name} value={index}>{i18n.t(name)}</option>)}
          </select>
        </label>
        <label className="field">
          <span>{i18n.t('Land')}</span>
          <select value={chosenCountry} disabled={pending} onChange={event => {
            setCountry(event.currentTarget.value);
            setResult(null);
            setError(false);
          }}>
            {availableCountries.map(item => <option key={item.code} value={item.code}>{i18n.country(item.code, item.name)}</option>)}
          </select>
        </label>
      </div>
      <button type="submit" className="button secondary" disabled={pending || !chosenRole}>
        <Search size={16}/>{i18n.t(pending ? 'Søker etter lignende stillinger …' : 'Søk etter lignende stillinger')}
      </button>
    </form>
    {pending && <p role="status">{i18n.t('Søker etter lignende stillinger …')}</p>}
    {error && <p role="alert">{i18n.t('Søket kunne ikke fullføres. Prøv igjen.')}</p>}
    {result && <div role="status">
      {result.mode === 'standard' && <p>{i18n.t('Viser treff fra vanlig tittelsøk.')}</p>}
      {result.jobs.length === 0
        ? <p>{i18n.t('Ingen relevante annonser i verdensutvalget for dette yrket og landet.')}</p>
        : <ul>{result.jobs.map(job => <li key={job.id}>
          <a href={'/api/world/catalog/open?' + new URLSearchParams({country: job.country, job: job.id}).toString()}
            target="_blank" rel="noopener noreferrer">{job.title} <ExternalLink size={14}/></a>
          <p className="small muted">{[job.company, job.city, i18n.country(job.country, job.country)].filter(Boolean).join(' · ')}</p>
        </li>)}</ul>}
    </div>}
  </section>;
}
