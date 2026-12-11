import {applePurchaseInput, applePurchaseOptions, syncApplePurchase} from '@/lib/apple-billing';
import {failure, json, jsonBody, owner, sameOrigin} from '@/lib/server';

export async function GET() {
 try { return json(await applePurchaseOptions(await owner())); }
 catch (error) { return failure(error); }
}

export async function POST(request:Request) {
 try {
  sameOrigin(request);
  const ownerId = await owner();
  const {originalTransactionId} = applePurchaseInput.parse(await jsonBody(request,1000));
  return json(await syncApplePurchase(ownerId,originalTransactionId));
 } catch (error) { return failure(error); }
}
