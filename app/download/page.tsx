import {getStepiloUser} from '@/lib/auth-user';
import {cookies} from 'next/headers';
import PublicPages from '../components/public-pages';
import {isLocale} from '@/lib/i18n';
import {appReleaseLinks} from '@/lib/app-releases';
export const dynamic='force-dynamic';
export default async function Download(){
 const [user,releases,cookieStore]=await Promise.all([getStepiloUser(),appReleaseLinks(),cookies()]);
 const locale=cookieStore.get('jobelai_language')?.value;
 return <PublicPages mode="download" releases={releases} signedIn={!!user} signInUrl="/login" locale={isLocale(locale)?locale:'nb'} hasSavedLocale={isLocale(locale)}/>;
}
