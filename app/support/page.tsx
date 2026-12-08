import type {Metadata} from 'next';
import {cookies} from 'next/headers';
import {getStepiloUser} from '@/lib/auth-user';
import {billingEnabled} from '@/lib/billing';
import {isLocale, translate} from '@/lib/i18n';
import PublicPages from '../components/public-pages';
import AppSupport from './support';

export async function generateMetadata(): Promise<Metadata> {
  const selected = (await cookies()).get('jobelai_language')?.value;
  const locale = isLocale(selected) ? selected : 'nb';
  return {title: translate(locale, 'Hjelp med Hirlo')};
}

export default async function SupportPage() {
  const [user, cookieStore] = await Promise.all([getStepiloUser(), cookies()]);
  const selected = cookieStore.get('jobelai_language')?.value;
  const locale = isLocale(selected) ? selected : 'nb';
  return <PublicPages mode="support" signedIn={!!user} signInUrl="/login"
    locale={locale} hasSavedLocale={isLocale(selected)} paymentsEnabled={billingEnabled()}>
    <AppSupport/>
  </PublicPages>;
}
