import {z} from 'zod';
import {owner,sameOrigin,jsonBody,json,failure} from '@/lib/server';
import {accountSettings,saveAccountPreferences,portalPreferenceSchema,savePortalAccount,portalAccountSchema,removePortalAccount} from '@/lib/portal-accounts';
export async function GET(){try{return json(await accountSettings(await owner()));}catch(e){return failure(e);}}
export async function PUT(request:Request){try{sameOrigin(request);return json(await saveAccountPreferences(await owner(),portalPreferenceSchema.parse(await jsonBody(request))));}catch(e){return failure(e);}}
export async function POST(request:Request){try{sameOrigin(request);return json(await savePortalAccount(await owner(),portalAccountSchema.parse(await jsonBody(request))));}catch(e){return failure(e);}}
export async function DELETE(request:Request){try{sameOrigin(request);const id=await owner();const value=z.object({id:z.string().uuid()}).parse(await jsonBody(request));return json(await removePortalAccount(id,value.id));}catch(e){return failure(e);}}
