'use client';

import {useState} from 'react';
import type {HuggingFacePilot} from '@/lib/hugging-face';

export default function HuggingFacePilotPanel() {
  const [result, setResult] = useState<HuggingFacePilot | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function testModels() {
    setPending(true);
    setResult(null);
    setError('');
    try {
      const response = await fetch('/api/admin/hugging-face', {method: 'POST'});
      if (!response.ok) throw new Error('Testen kunne ikke kjøres.');
      setResult(await response.json() as HuggingFacePilot);
    } catch {
      setError('Testen kunne ikke kjøres.');
    } finally {
      setPending(false);
    }
  }

  return <section className="panel admin-section" aria-labelledby="hugging-face-heading">
    <div className="section-heading">
      <h2 id="hugging-face-heading">Hugging Face</h2>
      <button type="button" className="button secondary compact" disabled={pending} onClick={() => void testModels()}>
        {pending ? 'Tester modellene …' : 'Test modellene'}
      </button>
    </div>
    <p>Test flerspråklig jobbmatching med en fiktiv norsk søkeprofil og to fiktive engelske stillinger.</p>
    {error && <p role="alert" className="error-banner">{error}</p>}
    {result && <div role="status">
      {result.configured
        ? <ul>{[result.embeddings, result.ranking].map(check => <li key={check.model}>
          <strong>{check.model}</strong>{' · '}
          {check.status === 'passed' ? 'Bestått' :
            check.status === 'unexpected_result' ? 'Uventet svar fra modellen' :
            check.httpStatus ? `Hugging Face svarte med HTTP ${check.httpStatus}` :
            check.failure === 'timeout' ? 'Hugging Face svarte ikke innen 25 sekunder' :
            check.failure === 'invalid_json' ? 'Hugging Face returnerte ugyldig JSON' : 'Tilkoblingen feilet'}
        </li>)}</ul>
        : <p>Legg inn HF_TOKEN som en hemmelig miljøvariabel for å kjøre modelltesten.</p>}
    </div>}
  </section>;
}
