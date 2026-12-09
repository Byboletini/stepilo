import {beginAccountDeletion} from '@/lib/email-auth';
import {deletionPath} from '@/lib/account-deletion-state';

export async function POST(request: Request) {
  try {
    return await beginAccountDeletion(request);
  } catch {
    return new Response(null, {status:303, headers:{Location:deletionPath + '?failed=1', 'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer'}});
  }
}
