import type {Job,Profile} from './model';
import {personName} from './person-name';
function canonical(value:unknown):unknown{if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>[key,canonical(item)]));return value;}
// This setting only controls the CV builder and its personal exports.
export function applicationFacts({cvLanguage,...profile}:Profile){return {...profile,name:personName(profile.name)};}
export function sameProfileFacts(a:Profile,b:Profile){return JSON.stringify(canonical(applicationFacts(a)))===JSON.stringify(canonical(applicationFacts(b)));}
export async function approvalHash(job:Job,profile:Profile){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(canonical([job.id,job.title,job.company,job.url,job.applicationUrl||null,job.content,applicationFacts(profile)])))))).map(v=>v.toString(16).padStart(2,'0')).join('');}
