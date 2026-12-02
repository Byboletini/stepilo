import { env } from 'cloudflare:workers';
import { database, HttpError } from './server';
const bytes=(value:string)=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const base64=(value:Uint8Array)=>btoa(String.fromCharCode(...value));
async function key(){if(!env.CREDENTIAL_ENCRYPTION_KEY)throw new HttpError(503,'Sikker nøkkellagring er ikke aktivert ennå.');return crypto.subtle.importKey('raw',bytes(env.CREDENTIAL_ENCRYPTION_KEY),{name:'AES-GCM'},false,['encrypt','decrypt']);}
export async function encryptCredential(ownerId:string,secret:string){const iv=crypto.getRandomValues(new Uint8Array(12));const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(ownerId)},await key(),new TextEncoder().encode(secret));return JSON.stringify({iv:base64(iv),ciphertext:base64(new Uint8Array(ciphertext))});}
export async function decryptCredential(ownerId:string,encrypted:string){const data=JSON.parse(encrypted);const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(data.iv),additionalData:new TextEncoder().encode(ownerId)},await key(),bytes(data.ciphertext));return new TextDecoder().decode(plain);}
export const sharedAiReady=()=>!!env.OPENAI_API_KEY;
export async function userApiKey(ownerId:string):Promise<string|null>{if(env.OPENAI_API_KEY)return env.OPENAI_API_KEY;const stored=await database().prepare('SELECT encrypted FROM credentials WHERE owner_id=?').bind(ownerId).first<{encrypted:string}>();if(stored){try{return await decryptCredential(ownerId,stored.encrypted);}catch{throw new HttpError(503,'AI-tilkoblingen må legges inn på nytt i innstillinger.');}}return null;}
export async function hasUserApiKey(ownerId:string){if(sharedAiReady())return true;const stored=await database().prepare('SELECT owner_id FROM credentials WHERE owner_id=?').bind(ownerId).first();return !!(stored&&env.CREDENTIAL_ENCRYPTION_KEY);}
