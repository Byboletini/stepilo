import {getStepiloUser} from '@/lib/auth-user';
import {isAdminUser} from '@/lib/admin';
import {redirect,notFound} from 'next/navigation';
import AdminDashboard from './support-dashboard';
import './admin.css';
export const dynamic='force-dynamic';
export const metadata={robots:{index:false,follow:false}};
export default async function AdminPage(){const user=await getStepiloUser();if(!user)redirect('/login?returnTo=%2Fadmin');if(!isAdminUser(user))notFound();return <AdminDashboard email={user.email}/>;}
