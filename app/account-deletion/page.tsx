import {cookies} from 'next/headers';
import {env} from 'cloudflare:workers';
import {accountDeletionStatus, deletionReceiptCookie} from '@/lib/account-deletion-state';
import {authHash} from '@/lib/email-auth';
import {isLocale, translate} from '@/lib/i18n';

export const dynamic = 'force-dynamic';
export const metadata = {robots:{index:false,follow:false}, title:'Hirlo'};

export default async function DeletionReceipt({searchParams}:{searchParams:Promise<{failed?:string}>}) {
  const [jar, query] = await Promise.all([cookies(), searchParams]);
  const locale = jar.get('jobelai_language')?.value;
  const t = (text: string) => translate(isLocale(locale) ? locale : 'nb', text);
  const secure = env.APP_URL?.startsWith('https://') === true;
  const proof = jar.get(deletionReceiptCookie(secure))?.value;
  const status = proof && /^[a-f0-9]{64}$/.test(proof) ? await accountDeletionStatus(await authHash(proof)) : null;
  return <main className="public-page">
    <section className="panel form-panel" style={{maxWidth:600,margin:'64px auto'}}>
      <h1>{t(status === 'complete' ? 'Hirlo-kontoen din er slettet' : status === 'pending' ? 'Sletting av Hirlo-kontoen er startet' : 'Sletting av Hirlo-konto')}</h1>
      {status === 'pending' && <>
        <p>{t('Hirlo behandler slettingen i bakgrunnen. Det tar vanligvis under en time. Du kan komme tilbake til denne siden i samme nettleser for å se status.')}</p>
        <a className="button secondary" href="/account-deletion">{t('Oppdater status')}</a>
      </>}
      {!status && <p>{t(query.failed ? 'Slettingen kunne ikke bekreftes. Åpne innstillingene og prøv igjen.' : 'Du finner valget for å slette kontoen under Konto og tilkoblinger i Hirlo.')}</p>}
      {status !== 'pending' && <a className="button secondary" href={status === 'complete' ? '/' : '/?view=settings'}>{t('Tilbake til Hirlo')}</a>}
    </section>
  </main>;
}
