import {z} from 'zod';
import type {SavedDocument} from './model';
import type {PortalPrivacyNotice} from './portal-privacy';

export const approvedRunInput=z.object({
  jobs:z.array(z.object({jobId:z.string().min(1).max(250),fields:z.record(z.union([z.string().max(4000),z.boolean(),z.array(z.string().max(4000)).max(40)])).default({}),acknowledgeUnknownSponsorship:z.boolean().default(false)})).min(1).max(3),
  runAt:z.string().datetime(),
}).superRefine((value,ctx)=>{if(new Set(value.jobs.map(j=>j.jobId)).size!==value.jobs.length)ctx.addIssue({code:'custom',path:['jobs'],message:'Velg hver stilling bare én gang.'});});

export type ApprovedRunState='preview'|'queued'|'running'|'completed'|'cancelled'|'expired';
export type ApprovedItemState='queued'|'processing'|'submitted'|'blocked'|'unknown'|'skipped';
export type ApprovedRunItem={
  jobId:string;title:string;company:string;location:string;target:string;matchScore:number;
  state:ApprovedItemState;documents:SavedDocument[];message?:string;attemptedAt?:string;
  receipt?:{provider:string;reference?:string;evidence?:string;receivedAt:string};
  answers?:{label:string;value:string}[];
  privacyNotice?:PortalPrivacyNotice;
};
export type ApprovedRun={
  id:string;state:ApprovedRunState;hash:string;runAt:string;expiresAt:string;createdAt:string;updatedAt:string;
  approvedAt?:string;items:ApprovedRunItem[];
};
