export async function readApiJson<T>(response:Response,fallback:string):Promise<T>{
 const data=await response.json().catch(()=>null) as (T&{error?:string})|null;
 if(response.status===401)throw Error(data?.error||'Økten er utløpt. Logg inn på nytt.');
 if(!response.ok||data===null)throw Error(data?.error||fallback);
 return data;
}
