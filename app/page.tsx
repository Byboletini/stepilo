import {getStepiloUser} from '@/lib/auth-user';
import {isAdminUser} from '@/lib/admin';
import {billingEnabled} from '@/lib/billing';
import {applicationSendingEnabled} from '@/lib/application-agent';
import PublicPages from './components/public-pages';
import ClientApp from './client-app';
import {cookies} from 'next/headers';
import {isLocale} from '@/lib/i18n';
export const dynamic = 'force-dynamic';
export default async function Home({searchParams}:{searchParams?:Promise<{review?:string|string[]}>}) {
  const review=(await searchParams)?.review;
  const reviewJobId=typeof review==='string'&&review.length>0&&review.length<=200?review:undefined;
  const user = await getStepiloUser();
  const saved=(await cookies()).get('jobelai_language')?.value;
  if(!user)return <PublicPages sendingAvailable={applicationSendingEnabled()} paymentsEnabled={billingEnabled()} mode="landing" signedIn={false} signInUrl="/login" locale={isLocale(saved)?saved:'nb'} hasSavedLocale={isLocale(saved)}/>;
  return <ClientApp reviewJobId={reviewJobId} user={user ? { name:user.fullName || '', email:user.email } : null} admin={isAdminUser(user)} signInUrl="/login" locale={isLocale(saved)?saved:'nb'} hasSavedLocale={isLocale(saved)}/>;
}
