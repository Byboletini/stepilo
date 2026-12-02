// Operator diagnostics must never include profile IDs, role queries or raw errors.
export type SourceIssue={source:string;reason:'rate_limit'|'timeout'|'http'|'format'|'unavailable';httpStatus?:number;checkedAt:string};
export function sourceIssues(sources:unknown):SourceIssue[]{
 if(!Array.isArray(sources))return [];
 const issues=new Map<string,SourceIssue>();
 for(const source of sources){
  if(!source||source.status!=='error'||!['nav','jobtech','arbeitnow','remotli','himalayas','jobicy','employer','jooble','discovery'].includes(source.id))continue;
  const message=typeof source.error==='string'?source.error:'';
  const http=message.match(/HTTP\s+(\d{3})/i),httpStatus=http?Number(http[1]):undefined;
  const reason:SourceIssue['reason']=/forespørselsgrense|forespørselspause|rate.limit|429/i.test(message)?'rate_limit':/i tide|timeout/i.test(message)?'timeout':httpStatus?'http':/format|tom side|stor.*side|stor.*liste/i.test(message)?'format':'unavailable';
  const checkedAt=typeof source.checkedAt==='string'&&Number.isFinite(Date.parse(source.checkedAt))?new Date(source.checkedAt).toISOString():'';
  const issue={source:source.id,reason,...(httpStatus?{httpStatus}:{}),checkedAt};
  const key=JSON.stringify([issue.source,issue.reason,issue.httpStatus]);
  if(!issues.has(key)||issues.get(key)!.checkedAt<checkedAt)issues.set(key,issue);
 }
 return [...issues.values()];
}
