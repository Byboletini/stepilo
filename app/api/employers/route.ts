import {z} from 'zod';
import {owner,sameOrigin,jsonBody,json,failure} from '@/lib/server';
import {employerProposals,proposeEmployer,removeEmployerProposal} from '@/lib/employer-proposals';
export async function GET(){try{return json({proposals:await employerProposals(await owner())});}catch(error){return failure(error);}}
export async function POST(request:Request){try{sameOrigin(request);const id=await owner();const input=z.object({url:z.string().trim().min(1).max(1000)}).parse(await jsonBody(request,2000));return json(await proposeEmployer(id,input.url));}catch(error){return failure(error);}}
export async function DELETE(request:Request){try{sameOrigin(request);const id=await owner();const input=z.object({id:z.string().regex(/^[a-f0-9]{64}$/)}).parse(await jsonBody(request,200));return json(await removeEmployerProposal(id,input.id));}catch(error){return failure(error);}}
