'use client';

import {useEffect, useState} from 'react';
import type {PortalAutomationReport} from '@/lib/portal-automation';
import {portalReasonLabels} from '@/lib/portal-outcomes';

const number = new Intl.NumberFormat('nb-NO');

export default function PortalAutomation() {
  const [days, setDays] = useState('30');
  const [report, setReport] = useState<PortalAutomationReport>();
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setReport(undefined);
    setError(false);
    async function load() {
      try {
        const response = await fetch('/api/admin/portal-automation?days=' + days, {signal: controller.signal});
        if (!response.ok) throw new Error('Failed to load report');
        const next = await response.json() as PortalAutomationReport;
        if (!controller.signal.aborted) setReport(next);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [days]);

  return <section className="panel admin-directory" aria-labelledby="portal-report-heading">
    <div className="section-heading"><div>
      <h1 id="portal-report-heading">Søknader per portal</h1>
      <p>Se hvilke portaler som har bekreftet mottak, og hvilke saker som trenger en gjennomgang.</p>
    </div>
      <label className="field"><span>Periode</span><select value={days} onChange={event => setDays(event.currentTarget.value)}>
        <option value="7">Siste 7 dager</option><option value="30">Siste 30 dager</option><option value="90">Siste 90 dager</option>
      </select></label>
    </div>
    {error && <p role="alert" className="error-banner">Kunne ikke hente oversikten.</p>}
    {!report && !error && <p role="status">Henter søknadsoversikten …</p>}
    {report && <>
      <div className="admin-metrics">
        {([['Registrerte saker', report.totals.total], ['Innsendingsforsøk', report.totals.attempted],
          ['Bekreftet mottatt', report.totals.submitted], ['Trenger gjennomgang', report.totals.needsUser]] as const)
          .map(([label, value]) => <div key={label}><strong>{number.format(value)}</strong><span>{label}</span></div>)}
      </div>
      <p className="small muted">{report.runs} kjøringer med registrerte saker. En sak kan være et utkast, stå i kø eller ha blitt stoppet før innsending.</p>
      {report.truncated && <p>Viser de 5 000 nyeste sakene i perioden.</p>}
      {!report.portals.length ? <p className="admin-empty">Ingen registrerte saker i perioden.</p> : <div className="admin-table-scroll">
        <table className="admin-table">
          <caption className="sr-only">Status og vanlige stoppårsaker per portal</caption>
          <thead><tr>{['Portal', 'Saker', 'Mottatt', 'Gjennomgang', 'Uavklart', 'Utkast', 'I kø', 'Hoppet over', 'Annet', 'Vanlige årsaker'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{report.portals.map(portal => <tr key={portal.portal}>
            <th scope="row">{portal.portal}</th><td>{portal.total}</td><td>{portal.submitted}</td>
            <td>{portal.needsUser}</td><td>{portal.unknown}</td><td>{portal.draft}</td><td>{portal.pending}</td>
            <td>{portal.skipped}</td><td>{portal.other}</td>
            <td>{portal.reasons.length ? portal.reasons.map(reason => `${portalReasonLabels[reason.code]} (${reason.count})`).join(', ') : '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </>}
  </section>;
}
