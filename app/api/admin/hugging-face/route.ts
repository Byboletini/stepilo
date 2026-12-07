import {env} from 'cloudflare:workers';
import {requireAdmin} from '@/lib/admin';
import {runHuggingFacePilot} from '@/lib/hugging-face';
import {failure, json, sameOrigin} from '@/lib/server';

export async function POST(request: Request) {
  try {
    await requireAdmin();
    sameOrigin(request);
    return json(await runHuggingFacePilot(env.HF_TOKEN));
  } catch (error) {
    return failure(error);
  }
}
