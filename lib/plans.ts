export const planIds=['basic','plus'] as const;
export type PlanId=typeof planIds[number];
export const plans={
 basic:{id:'basic',name:'Basis',cents:1499,roles:3,countries:250,applications:10,description:'En god start på jobbsøkingen.'},
 plus:{id:'plus',name:'Pro',cents:2499,roles:10,countries:250,applications:50,description:'For deg som søker bredere og mer aktivt.'},
} satisfies Record<PlanId,{id:string;name:string;cents:number;roles:number;countries:number;applications:number;description:string}>;
export const trialDays=14;
export const billingIntervals=['month','year'] as const;
export type BillingInterval=typeof billingIntervals[number];
export const annualDiscountPercent=40;
export function planPriceCents(plan:PlanId,interval:BillingInterval='month'){return interval==='year'?Math.round(plans[plan].cents*12*60/100):plans[plan].cents;}
export function monthlyUsagePeriod(start:string,now=Date.now()){
 const anchor=new Date(start);if(!Number.isFinite(anchor.getTime())||anchor.getTime()>now)return start;
 const at=(months:number)=>{const target=new Date(Date.UTC(anchor.getUTCFullYear(),anchor.getUTCMonth()+months,1,anchor.getUTCHours(),anchor.getUTCMinutes(),anchor.getUTCSeconds(),anchor.getUTCMilliseconds()));const last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();target.setUTCDate(Math.min(anchor.getUTCDate(),last));return target;};
 const current=new Date(now);let months=(current.getUTCFullYear()-anchor.getUTCFullYear())*12+current.getUTCMonth()-anchor.getUTCMonth();if(at(months).getTime()>now)months--;return at(Math.max(0,months)).toISOString();
}
export function isPlan(value:unknown):value is PlanId{return typeof value==='string'&&planIds.includes(value as PlanId);}
export type BillingSummary={plan:PlanId|null;status:'admin'|'pilot'|'trialing'|'active'|'past_due'|'expired'|'inactive';trialEndsAt:string|null;periodEnd:string|null;cancelAtPeriodEnd:boolean;used:number;pending?:number;limit:number|null;roles:number;countries:number;checkoutReady:boolean;annualCheckoutReady?:boolean;billingInterval?:BillingInterval;canManage:boolean;enabled:boolean};
