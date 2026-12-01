import {getStepiloUser} from '@/lib/auth-user';
import {cookies} from 'next/headers';
import PublicPages from '../components/public-pages';
import {isLocale} from '@/lib/i18n';
export const dynamic='force-dynamic';
export default async function Download(){
 const user=await getStepiloUser(),locale=(await cookies()).get('jobelai_language')?.value;
 return <PublicPages mode="download" signedIn={!!user} signInUrl="/login" locale={isLocale(locale)?locale:'nb'} hasSavedLocale={isLocale(locale)}/>;
}
