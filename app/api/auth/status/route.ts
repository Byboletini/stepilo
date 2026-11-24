import {emailAuthReady} from '@/lib/email-auth';
import {getStepiloUser} from '@/lib/auth-user';
import {owner,database,json,failure} from '@/lib/server';
export async function GET(){try{const id=await owner(),user=await getStepiloUser();const linked=!!await database().prepare('SELECT provider_user_id FROM auth_identities WHERE owner_id=?').bind(id).first();return json({ready:emailAuthReady(),provider:user!.provider,email:user!.email,linked});}catch(error){return failure(error);}}
