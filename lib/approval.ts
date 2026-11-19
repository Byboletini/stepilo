import type {Job,Profile} from './model';
export async function approvalHash(job:Job,profile:Profile){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([job.id,job.title,job.company,job.url,job.applicationUrl||null,job.content,profile]))))).map(v=>v.toString(16).padStart(2,'0')).join('');}
