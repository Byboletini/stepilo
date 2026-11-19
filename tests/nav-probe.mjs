try {
 const base='https://pam-stilling-feed.nav.no';
 const r=await fetch(base+'/api/publicToken');
 const raw=await r.text();
 const token=raw.match(/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/)?.[0];
 if(!token)throw Error('Token format unknown');
 const response=await fetch(base+'/api/v1/feed',{headers:{Authorization:'Bearer '+token,'If-Modified-Since':new Date(Date.now()-14*86400000).toUTCString(),Accept:'application/json'}});
 const body=await response.json();
 console.log(JSON.stringify({status:response.status,keys:Object.keys(body),items:body.items?.length,next:body.next_url,first:body.items?.[0]},null,2));
 if(body.items?.[0]?.url){
  const url=new URL(body.items[0].url,base);
  if(url.origin!==base)throw Error('Unexpected NAV host');
  const detail=await fetch(url,{headers:{Authorization:'Bearer '+token}});
  const d=await detail.json();if(d.ad_content)d.json=typeof d.ad_content==='string'?JSON.parse(d.ad_content):d.ad_content;
  console.log(JSON.stringify({detailStatus:detail.status,keys:Object.keys(d),jsonType:typeof d.json,jsonKeys:d.json?Object.keys(d.json):undefined,status:d.status,example:{uuid:d.uuid,title:d.json?.title,descriptionLength:d.json?.description?.length,expires:d.json?.expires,applicationDue:d.json?.applicationDue,location:d.json?.workLocations?.map(l=>({city:l.city,municipal:l.municipal,county:l.county})),engagementtype:d.json?.engagementtype,extent:d.json?.extent}},null,2));
 }
}catch{console.log('NAV live probe did not complete; no credential details logged.');process.exitCode=1;}
