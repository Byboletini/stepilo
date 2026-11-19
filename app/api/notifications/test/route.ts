import {owner,json,sameOrigin,failure} from '@/lib/server';import {notifyPush} from '@/lib/notifications';
export async function POST(request:Request){try{sameOrigin(request);return json(await notifyPush(await owner(),1));}catch(e){return failure(e);}}
