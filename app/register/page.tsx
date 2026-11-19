import {cookies} from 'next/headers';
import PublicPages from '../components/public-pages';
import {getChatGPTUser,chatGPTSignInPath} from '../chatgpt-auth';
import {isLocale} from '@/lib/i18n';
export const dynamic='force-dynamic';
export default async function Register(){const user=await getChatGPTUser();const locale=(await cookies()).get('jobelai_language')?.value;return <PublicPages mode="register" signedIn={!!user} signInUrl={chatGPTSignInPath('/?start_trial=1')} locale={isLocale(locale)?locale:'nb'} hasSavedLocale={isLocale(locale)}/>;}
