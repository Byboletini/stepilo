import {plainText} from './job-match';import type {Job} from './model';
export function jobSummary(job:Job){const text=plainText(job.content||'').replace(/\s+/g,' ').trim();const excerpt=text.slice(0,280);return excerpt+(text.length>280?' …':'');}
