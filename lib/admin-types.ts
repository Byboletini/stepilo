import type {Profile} from './model';

export type MemberSummary={ownerId:string;name:string;contactEmail:string;updatedAt:string|null;hasProfile:boolean;emailLinked:boolean;jobs:number;applications:number;submitted:number};
export type MemberPage={members:MemberSummary[];page:number;hasMore:boolean;total:number};
export type SupportView={member:MemberSummary;profile:Profile|null;profileIssue:boolean;documents:number;portalAccounts:number;aiConnected:boolean;billing:{plan:string|null;status:string}|null;applications:{id:string;title:string;company:string;status:string;updatedAt:string}[];auditId:string;openedAt:string};
export type SupportAudit={id:string;actorEmail:string;targetOwnerId:string;reason:string;createdAt:string};
