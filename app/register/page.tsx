import {emailAuthReady} from '@/lib/email-auth';
import {getStepiloUser} from '@/lib/auth-user';
import {cookies} from 'next/headers';
import {billingEnabled} from '@/lib/billing';
import PublicPages from '../components/public-pages';
import {chatGPTSignInPath} from '../chatgpt-auth';
import {isLocale} from '@/lib/i18n';
export const dynamic='force-dynamic';
export default async function Register(){const user=await getStepiloUser();const locale=(await cookies()).get('jobelai_language')?.value;return <PublicPages paymentsEnabled={billingEnabled()} mode="register" emailReady={emailAuthReady()} signedIn={!!user} signInUrl={chatGPTSignInPath('/?start_trial=1')} locale={isLocale(locale)?locale:'nb'} hasSavedLocale={isLocale(locale)}/>;}
