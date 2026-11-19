export const planIds=['basic','plus','unlimited'] as const;
export type PlanId=typeof planIds[number];
export const plans={
 basic:{id:'basic',name:'Basis',cents:999,roles:3,countries:250,applications:10,description:'En god start på jobbsøkingen.'},
 plus:{id:'plus',name:'Pluss',cents:1999,roles:10,countries:250,applications:50,description:'For deg som søker bredere og mer aktivt.'},
 unlimited:{id:'unlimited',name:'Unlimited',cents:2499,roles:40,countries:250,applications:null,description:'Globalt søk. Ingen månedlig søknadskvote.'},
} satisfies Record<PlanId,{id:string;name:string;cents:number;roles:number;countries:number;applications:number|null;description:string}>;
export const trialDays=14;
export function isPlan(value:unknown):value is PlanId{return typeof value==='string'&&planIds.includes(value as PlanId);}
export type BillingSummary={plan:PlanId|null;status:'admin'|'pilot'|'trialing'|'active'|'past_due'|'expired'|'inactive';trialEndsAt:string|null;periodEnd:string|null;cancelAtPeriodEnd:boolean;used:number;limit:number|null;roles:number;countries:number;checkoutReady:boolean;canManage:boolean;enabled:boolean};
