import type {Job} from './model';
import {norm,plainText} from './job-match';
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'?v as Record<string,unknown>:{};
const text=(v:unknown,max=250)=>typeof v==='string'?v.slice(0,max):'';
// The board includes international remote roles. A Swiss employer headquarters
// alone does not establish that a vacancy can be worked from Switzerland.
const swissPlace=/\b(switzerland|schweiz|suisse|svizzera|zurich|zuerich|geneva|geneve|genf|lausanne|basel|bern|berne|zug|winterthur|luzern|lucerne|lugano|st gallen|neuchatel|fribourg|freiburg|sion|biel|bienne|schaffhausen|baden|aarau|rapperswil|chur|olten|solothurn|thun|uster|dietikon|duebendorf|dubendorf|wallisellen|opfikon|kloten|horgen|baar|carouge|nyon|vevey|montreux|yverdon)\b/;
export function remotliJob(row:Record<string,unknown>):Job|null{
 const raw=object(row.jobs);const id=String(raw.id??'');const slug=text(raw.slug,250);
 if(!/^\d+$/.test(id)||!slug||!/^[a-z0-9-]+$/.test(slug)||raw.status!=='active')return null;
 const places=[text(raw.location),...(Array.isArray(raw.allLocations)?raw.allLocations.filter((v):v is string=>typeof v==='string'):[])];
 const swiss=places.filter(p=>!(/\b(germany|deutschland|france|frankreich|italy|italien|austria|osterreich|united states|united kingdom|netherlands|poland|spain|portugal)\b/.test(norm(p)))&&(swissPlace.test(norm(p))||/(?:^|[,;\s])CH(?:$|[,;\s])/.test(p)));
 if(!swiss.length)return null;
 const published=typeof raw.publishedAt==='string'?Date.parse(raw.publishedAt):NaN;
 if(!Number.isFinite(published)||published>Date.now()+86400000||published<Date.now()-365*86400000)return null;
 const expires=typeof raw.expiresAt==='string'?Date.parse(raw.expiresAt):NaN;
 if(Number.isFinite(expires)&&expires<Date.now())return null;
 const title=text(raw.title),company=text(raw.company);if(!title||!company)return null;
 const policy=text(raw.remotePolicy,60); // Keep listing policy; company policy is not a vacancy's promise.
 const fullyRemote=policy==='fully_remote';
 const mode=fullyRemote?'Arbeidssted: Fjernarbeid / fully remote':policy==='hybrid'||policy==='hybrid_workation'?'Arbeidssted: Hybrid':policy==='remote_friendly'?'Arbeidssted: Mulighet for hjemmekontor / remote friendly':'';
 const employment=raw.type==='full-time'?'Heltid / full-time':raw.type==='part-time'?'Deltid / part-time':text(raw.type,60);
 const description=plainText(text(raw.description,22000));if(description.length<30)return null;
 // Only matching individual listings are retained; never mirror the inventory.
 // Remotli requires its own listing URL and visible attribution.
 const url='https://remotli.ch/jobs/'+slug;let applicationUrl:string|undefined;try{const target=new URL(String(raw.applyUrl));if(target.protocol==='https:'&&!target.username&&!target.password&&!target.port)applicationUrl=target.href;}catch{}
 return {id:'remotli:'+id,sourceId:'remotli:'+id,source:'remotli',title,company,location:[...new Set(swiss)].join(', ').slice(0,250),url,sourceUrl:url,applicationUrl,content:[description,employment,mode,'Kilde: Remotli. Kontroller språk, arbeidssted og frist i originalannonsen.'].filter(Boolean).join('\n\n').slice(0,20000),createdAt:new Date(published).toISOString(),expires:Number.isFinite(expires)?new Date(expires).toISOString():new Date(published+365*86400000).toISOString(),remote:fullyRemote,workLocations:swiss.map(city=>({country:'CH',city}))};
}
