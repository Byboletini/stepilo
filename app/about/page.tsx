import {getStepiloUser} from '@/lib/auth-user';
import {cookies} from 'next/headers';
import {applicationSendingEnabled} from '@/lib/application-agent';
import PublicPages from '../components/public-pages';
import {isLocale} from '@/lib/i18n';
export const dynamic='force-dynamic';
export default async function About(){const user=await getStepiloUser(),locale=(await cookies()).get('jobelai_language')?.value;return <PublicPages sendingAvailable={applicationSendingEnabled()} mode="landing" signedIn={!!user} signInUrl="/login" locale={isLocale(locale)?locale:'nb'} hasSavedLocale={isLocale(locale)}/>;}
