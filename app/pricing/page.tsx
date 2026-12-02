import {getStepiloUser} from '@/lib/auth-user';
import {cookies} from 'next/headers';
import {billingEnabled} from '@/lib/billing';
import PublicPages from '../components/public-pages';
import {chatGPTSignInPath} from '../chatgpt-auth';
import {isLocale} from '@/lib/i18n';
export const dynamic='force-dynamic';
export default async function PricingPage(){const user=await getStepiloUser();const locale=(await cookies()).get('jobelai_language')?.value;return <PublicPages paymentsEnabled={billingEnabled()} mode="pricing" signedIn={!!user} signInUrl={chatGPTSignInPath('/pricing')} locale={isLocale(locale)?locale:'nb'} hasSavedLocale={isLocale(locale)}/>;}
