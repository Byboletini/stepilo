import {parseFragment} from 'parse5';
import {readLimited} from './career-fetch';
import {recruiteeApplicantFields,type RecruiteeOfficeForm} from './recruitee-location';

type Node={tagName?:string;value?:string;attrs?:{name:string;value:string}[];childNodes?:Node[]};
const attrs=(node:Node)=>Object.fromEntries((node.attrs||[]).map(({name,value})=>[name,value]));
const text=(node:Node):string=>node.value??(node.childNodes||[]).map(text).join('');
const labelText=(node:Node)=>text(node).replace(/\s+/g,' ').trim();

export function parseRecruiteeOfficeForm(html:string,url:string):RecruiteeOfficeForm|undefined{
 // Careers pages include the full site catalogue. Parse only the public application form.
 const match=/<form\b[^>]*\bid="offer-application-form"[^>]*>/i.exec(html);
 if(!match)return;
 const end=html.indexOf('</form>',match.index);
 if(end<0||end-match.index>100_000)return;
 const fragment=parseFragment(html.slice(match.index,end+7)) as unknown as Node;
 const pending=[fragment],nodes:Node[]=[];
 while(pending.length&&nodes.length<2500){
  const node=pending.pop()!;nodes.push(node);pending.push(...(node.childNodes||[]).slice().reverse());
 }
 if(pending.length)return;
 const controls=nodes.filter(node=>['input','textarea','select'].includes(node.tagName||'')).map(attrs);
 const type=controls.find(field=>field.name==='candidate.locations.type'&&field.type==='hidden')?.value;
 if(type!=='multiple_choice'&&type!=='single_choice')return;
 const multiple=type==='multiple_choice';
 const offices=controls.filter(field=>field.name==='candidate.locations.value'&&field.type===(multiple?'checkbox':'radio'));
 if(!offices.length||offices.length>50||new Set(offices.map(field=>field.value)).size!==offices.length)return;
 const labels=new Map(nodes.filter(node=>node.tagName==='label').map(node=>[attrs(node).for,labelText(node)]));
 const options=offices.map(field=>({value:field.value,label:labels.get(field.id)||''}));
 if(options.some(option=>!/^\d{1,12}$/.test(option.value)||!option.label||option.label.length>400))return;
 const heading=nodes.filter(node=>node.tagName==='legend').at(-1);
 const label=heading?labelText(heading).replace(/\s*\*$/,''):'';
 const unsupportedFields=[...new Set(controls.filter(field=>'required' in field&&field.type!=='hidden'&&!('disabled' in field)&&!recruiteeApplicantFields.includes(field.name))
  .map(field=>(labels.get(field.id)||field['aria-label']||field.name||'Obligatorisk felt').slice(0,180)))];
 return {url,multiple,options,label:label.slice(0,250),...(unsupportedFields.length?{unsupportedFields}: {})};
}

export async function readRecruiteeOfficeForm(url:string){
 try{
  const response=await fetch(url,{headers:{Accept:'text/html'},redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(response.ok&&/text\/html/i.test(response.headers.get('content-type')||''))return parseRecruiteeOfficeForm(await readLimited(response,2_000_000),url);
 }catch{/* A missing or unsupported form keeps the existing review block. */}
}
