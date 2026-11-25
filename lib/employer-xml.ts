import {SaxesParser} from 'saxes';
import type {EmployerBoard} from './employer-sources';

const LIMIT=8_000_000;
export async function publicFeedText(response:Response){
 const reader=response.body?.getReader();if(!reader)throw new Error('Missing feed body');
 const decoder=new TextDecoder('utf-8',{fatal:true});let text='',size=0;
 try{while(true){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>LIMIT)throw new Error('Feed too large');text+=decoder.decode(next.value,{stream:true});}return text+decoder.decode();}
 catch(error){await reader.cancel().catch(()=>{});throw error;}
}
type Node={name:string;uri:string;text:string;children:Node[]};
const LOCATION_NS='https://teamtailor.com/locations';
const children=(n:Node,name:string)=>n.children.filter(c=>c.name===name&&(!c.uri||c.uri===LOCATION_NS));
const child=(n:Node,name:string)=>children(n,name)[0];
const value=(n:Node,name:string)=>child(n,name)?.text.trim()||'';
const text=(n:Node|undefined):string=>n?n.text+n.children.map(text).join(' '):'';
const openApplication=(title:string)=>/\b(open|unsolicited|spontaneous) applications?\b|\binitiativbewerbung\b|^interested to boost\??$/i.test(title);
export function parseEmployerXml(board:EmployerBoard,xml:string):Record<string,unknown>[] {
 if(xml.length>LIMIT)throw new Error('Feed too large');
 const parser=new SaxesParser({xmlns:true});let root:Node|undefined;const stack:Node[]=[];let count=0;
 parser.on('doctype',()=>{throw new Error('DTD is not supported');});
 parser.on('error',error=>{throw error;});
 parser.on('opentag',tag=>{if(++count>200_000||stack.length>=32)throw new Error('Feed structure too large');const node:Node={name:tag.local,uri:tag.uri,text:'',children:[]};if(stack.length)stack.at(-1)!.children.push(node);else root=node;stack.push(node);});
 const append=(s:string)=>{if(stack.length)stack.at(-1)!.text+=s;};parser.on('text',append);parser.on('cdata',append);parser.on('closetag',()=>{stack.pop();});parser.write(xml).close();
 if(!root||root.uri)throw new Error('Unknown feed root');
 let records:Node[];
 if(board.provider==='personio'&&root.name==='workzag-jobs')records=children(root,'position');
 else if(board.provider==='recruitee'&&root.name==='offers')records=children(root,'offer');
 else if(board.provider==='teamtailor'&&root.name==='rss'&&children(root,'channel').length===1)records=children(child(root,'channel')!,'item');
 else throw new Error('Unknown feed schema');
 if(records.length>20_000)throw new Error('Too many jobs');
 return records.map(n=>{
  if(board.provider==='personio'){
   const id=value(n,'id'),title=value(n,'name');if(!/^\d+$/.test(id)||!title)throw new Error('Unknown position identity');
   const offices=[value(n,'office'),...children(child(n,'additionalOffices')||n,'office').map(text)].filter(Boolean);
   const description=children(child(n,'jobDescriptions')||n,'jobDescription').map(d=>value(d,'name')+'\n'+text(child(d,'value'))).join('\n\n');
   return {id,title,description,offices,created_at:value(n,'createdAt'),employment_type:value(n,'schedule'),openApplication:openApplication(title)};
  }
  if(board.provider==='teamtailor'){
   const id=value(n,'guid')||value(n,'link'),title=value(n,'title');if(!id||id.length>1000||!title||!value(n,'link'))throw new Error('Unknown RSS identity');
   const locations=children(child(n,'locations')||n,'location').map(l=>({country:value(l,'country'),city:value(l,'city')||value(l,'name')}));
   return {id,title,url:value(n,'link'),description:text(child(n,'description')),locations,remote:value(n,'remoteStatus')==='fully',created_at:value(n,'pubDate'),openApplication:openApplication(title)};
  }
  const id=value(n,'id'),title=value(n,'title');if(!/^\d+$/.test(id)||!title||!value(n,'careers_url'))throw new Error('Unknown offer identity');
  const locations=children(child(n,'locations')||n,'location').map(l=>({country:value(l,'country_code')||value(l,'country'),city:value(l,'city')}));
  return {id,title,description:value(n,'description')+'\n\n'+value(n,'requirements'),country:value(n,'country_code')||value(n,'country'),city:value(n,'city'),locations,careers_url:value(n,'careers_url'),published_at:value(n,'published_at'),close_at:value(n,'close_at'),remote:value(n,'remote')==='true',employment_type:value(n,'employment_type_code'),openApplication:openApplication(title)};
 });
}
