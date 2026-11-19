import {redirect} from 'next/navigation';
import ClientApp from './client-app';
import {cookies} from 'next/headers';
import {isLocale} from '@/lib/i18n';
import { getChatGPTUser, chatGPTSignInPath } from './chatgpt-auth';
export const dynamic = 'force-dynamic';
export default async function Home() {
  const user = await getChatGPTUser();
  if(!user)redirect('/login');
  const saved=(await cookies()).get('jobelai_language')?.value;
  return <ClientApp user={user ? { name:user.fullName || '', email:user.email } : null} signInUrl={chatGPTSignInPath('/')} locale={isLocale(saved)?saved:'nb'} hasSavedLocale={isLocale(saved)}/>;
}
