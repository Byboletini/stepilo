// Normalization is pure, but Unicode normalization of a full advert for every
// keyword made large inventories exceed the Worker's CPU budget. Cache only
// bounded in-memory strings; nothing is persisted or sent to another service.
export function memoizedNormalizer(normalize:(text:string)=>string){
 const cache=new Map<string,string>();let characters=0;const limit=1000000;
 return (text:string)=>{
  const previous=cache.get(text);if(previous!==undefined)return previous;
  const value=normalize(text),size=text.length+value.length;
  if(size<=limit){while(cache.size>=256||characters+size>limit){const key=cache.keys().next().value;if(key===undefined)break;characters-=key.length+cache.get(key)!.length;cache.delete(key);}cache.set(text,value);characters+=size;}
  return value;
 };
}
