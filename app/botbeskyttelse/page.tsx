import type {Metadata} from 'next';
import {cookies} from 'next/headers';
import {isLocale} from '@/lib/i18n';
import {getStepiloUser} from '@/lib/auth-user';
import PublicPages from '../components/public-pages';
import BotProtectionGuide from './guide';
import './guide.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Feltguide for botbeskyttelse — Hirlo',
  description: 'Slik kjenner du igjen verifisering på en jobbportal og fortsetter en søknad manuelt.',
  robots: {index: false, follow: false},
};

export default async function BotProtectionPage() {
  const [user, cookieStore] = await Promise.all([getStepiloUser(), cookies()]);
  const locale = cookieStore.get('jobelai_language')?.value;
  return <PublicPages mode="guide" signedIn={!!user} signInUrl="/login"
    locale={isLocale(locale) ? locale : 'nb'} hasSavedLocale={isLocale(locale)}>
    <BotProtectionGuide/>
  </PublicPages>;
}
