import Link from 'next/link';
import {getStepiloUser} from '@/lib/auth-user';
import {isAdminUser} from '@/lib/admin';
import {notFound, redirect} from 'next/navigation';
import PortalAutomation from './portal-automation';
import '../admin.css';

export const dynamic = 'force-dynamic';
export const metadata = {title: 'Søknader per portal — Hirlo', robots: {index: false, follow: false}};

export default async function AdminPortalPage() {
  const user = await getStepiloUser();
  if (!user) redirect('/login?returnTo=%2Fadmin');
  if (!isAdminUser(user)) notFound();
  return <div className="admin-shell"><main className="admin-main">
    <Link className="back-button" href="/admin">Til administrasjonen</Link>
    <PortalAutomation/>
  </main></div>;
}
