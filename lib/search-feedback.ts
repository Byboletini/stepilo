type Result={matched:number;partial?:boolean;upToDate?:boolean;error?:string;warning?:string;sources?:{status:'ok'|'error'}[]}|null|undefined;
export function searchFeedback(result:Result){
 if(!result)return {message:'Søket ga ingen status. Tidligere treff er beholdt.',failed:true};
 if(result.error)return {message:result.error,failed:true};
 if(result.warning||result.sources?.some(s=>s.status==='error'))return {message:`Søket er delvis fullført. ${result.matched} relevante stillinger ble oppdatert. Se kildestatus for kildene som ikke svarte.`,failed:true};
 if(result.partial||result.upToDate===false)return {message:`${result.matched} relevante stillinger ble oppdatert. Søket er ikke ferdig; flere kilder eller sider gjenstår.`,failed:false};
 return {message:`Søket er ferdig. ${result.matched} relevante stillinger ble oppdatert.`,failed:false};
}
