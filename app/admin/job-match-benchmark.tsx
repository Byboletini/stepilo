'use client';

import {useState, type FormEvent} from 'react';
import type {BenchmarkProfileId, JobMatchBenchmark} from '@/lib/job-match-benchmark';

function JobResults({jobs, semantic = false}: {jobs: JobMatchBenchmark['baseline']; semantic?: boolean}) {
  if (!jobs.length) return <p>Ingen annonser nådde dagens matchgrense.</p>;
  return <ol>
    {jobs.map(job => <li key={job.id} className="admin-entry">
      <a href={job.url} target="_blank" rel="noreferrer">{job.title}</a>
      <p>{job.company} · {job.location}</p>
      {semantic
        ? <p>{job.selected ? `Også treff i dagens søk (${job.score}/100)` : 'Nytt forslag til gjennomgang'}</p>
        : <p>Matchscore {job.score}/100</p>}
    </li>)}
  </ol>;
}

function ComparisonResults({data}: {data: JobMatchBenchmark}) {
  const number = new Intl.NumberFormat('nb-NO');
  return <div role="status">
    <p><strong>{data.profile}</strong> · {data.countries.join(', ')}</p>
    <p>{data.query}</p>
    <p>{data.checked} offentlige annonser vurdert. Dagens matching ga {data.baselineTotal} treff.</p>
    {data.status === 'no_jobs' && <p>Verdensutvalget har ingen nylig kontrollerte annonser i disse landene.</p>}
    {data.status === 'missing_token' && <p>Hugging Face mangler tilgangstoken. Dagens treff vises nedenfor.</p>}
    {data.status === 'fallback' && <p>
      Modelltesten feilet i {data.usage.embeddings.status === 'passed' ? 'Qwen3' : 'BGE-M3'}.
      Dagens treff vises nedenfor.
    </p>}
    {data.status === 'compared'
      ? <div className="admin-two-columns">
        <div><h3>Dagens treff</h3><JobResults jobs={data.baseline}/></div>
        <div>
          <h3>Hugging Face-forslag</h3>
          <p>{data.newInTopFive} {data.newInTopFive === 1 ? 'nytt forslag' : 'nye forslag'} blant de øverste {data.semantic.length}. BGE-M3 valgte ut {data.shortlisted} annonser som Qwen3 sorterte.</p>
          <JobResults jobs={data.semantic} semantic/>
        </div>
      </div>
      : data.checked > 0 && <JobResults jobs={data.baseline}/>}
    {'usage' in data && <p className="small muted">
      {data.usage.calls} modellkall · {number.format(data.usage.inputCharacters)} tegn sendt · {number.format(data.usage.durationMs / 1000)} sekunder.
      {' '}Se belastningen i <a href="https://huggingface.co/settings/billing" target="_blank" rel="noreferrer">Hugging Face Billing</a>.
    </p>}
  </div>;
}

export default function JobMatchBenchmarkPanel() {
  const [profile, setProfile] = useState<BenchmarkProfileId>('finance');
  const [result, setResult] = useState<JobMatchBenchmark | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setResult(null);
    setError('');
    try {
      const response = await fetch(`/api/admin/hugging-face/benchmark?profile=${profile}`, {method: 'POST'});
      if (!response.ok) throw new Error('Kunne ikke sammenligne jobbtreff.');
      setResult(await response.json() as JobMatchBenchmark);
    } catch {
      setError('Kunne ikke sammenligne jobbtreff.');
    } finally {
      setPending(false);
    }
  }

  return <section className="panel admin-section" aria-labelledby="job-match-benchmark-heading">
    <h2 id="job-match-benchmark-heading">Sammenlign jobbmatching</h2>
    <p>Bruk en fiktiv profil mot offentlige annonser i Hirlos verdensutvalg. Hver test bruker opptil to modellkall.</p>
    <form className="admin-search" onSubmit={compare}>
      <label className="field">
        <span>Fiktiv testprofil</span>
        <select value={profile} disabled={pending} onChange={event => {
          setProfile(event.currentTarget.value === 'retail' ? 'retail' : 'finance');
          setResult(null);
          setError('');
        }}>
          <option value="finance">Finans og analyse</option>
          <option value="retail">Butikkledelse</option>
        </select>
      </label>
      <button className="button primary" type="submit" disabled={pending}>
        {pending ? 'Sammenligner …' : 'Sammenlign treff'}
      </button>
    </form>
    {error && <p role="alert" className="error-banner">{error}</p>}
    {result && <ComparisonResults data={result}/>}
  </section>;
}
