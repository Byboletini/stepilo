export const searchIntervals=[{days:1,label:'Daglig'},{days:3,label:'Hver tredje dag'},{days:7,label:'Ukentlig'},{days:14,label:'Annenhver uke'},{days:30,label:'Hver 30. dag'}] as const;
export type SearchIntervalDays=typeof searchIntervals[number]['days'];
export function searchInterval(value:unknown):SearchIntervalDays{return searchIntervals.some(item=>item.days===value)?value as SearchIntervalDays:1;}
export function nextSearchTime(interval:unknown,lastRunAt?:string|null,lastAttemptAt?:string|null,now=Date.now()):string|null {
 const times=[lastRunAt,lastAttemptAt].map(value=>value?Date.parse(value):NaN).filter(value=>Number.isFinite(value)&&value<=now+300000);
 if(!times.length)return null;
 return new Date(Math.max(...times)+searchInterval(interval)*86400000).toISOString();
}
export function searchIsDue(interval:unknown,lastRunAt?:string|null,lastAttemptAt?:string|null,now=Date.now()):boolean {const next=nextSearchTime(interval,lastRunAt,lastAttemptAt,now);return !next||Date.parse(next)<=now;}
