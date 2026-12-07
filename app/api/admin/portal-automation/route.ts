import {requireAdmin} from '@/lib/admin';
import {portalAutomation, portalAutomationWindow} from '@/lib/portal-automation';
import {failure, json} from '@/lib/server';

export async function GET(request: Request) {
  try {
    await requireAdmin();
    return json(await portalAutomation(portalAutomationWindow(new URL(request.url).searchParams.get('days'))));
  } catch (error) {
    return failure(error);
  }
}
