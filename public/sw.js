let appLanguage='nb';
const notificationCopy={nb:'Du har nye oppdateringer.',en:'You have new updates.',de:'Du hast neue Updates.',fr:'Vous avez de nouvelles mises à jour.',es:'Tienes nuevas novedades.',sq:'Ke përditësime të reja.'};
self.addEventListener('message',event=>{if(event.data?.type==='JOBELAI_LOCALE'&&Object.hasOwn(notificationCopy,event.data.locale))appLanguage=event.data.locale;});
self.addEventListener('push',event=>{let data={};try{data=event.data?.json()||{};}catch{}const language=Object.hasOwn(notificationCopy,data.lang)?data.lang:appLanguage;event.waitUntil(self.registration.showNotification(data.title||'Stepilo',{lang:language,body:data.body||notificationCopy[language],icon:'/icons/app-192.png',badge:'/favicon.svg',tag:data.tag||'gethired',data:{url:typeof data.url==='string'&&data.url.startsWith('/?view=notifications')?data.url:'/?view=notifications'}}));});
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil((async()=>{const target=event.notification.data?.url||'/?view=notifications';const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const tab of tabs){if(new URL(tab.url).origin===self.location.origin){await tab.focus();await tab.navigate(target);return;}}return self.clients.openWindow(target);})());});
// No page, profile or API response is cached by this worker.

// No offline copy of CVs, sessions, application forms or API responses is stored.
self.addEventListener('install',event=>{event.waitUntil(self.skipWaiting());});
self.addEventListener('activate',event=>{event.waitUntil(self.clients.claim());});
const offlineCopy={
 nb:['Du er frakoblet.','Koble til internett for å hente profilen, se stillinger og fortsette søknadene dine.','CV og søknader lagres ikke i en frakoblet kopi på denne enheten.','Prøv igjen'],
 en:['You are offline.','Connect to the internet to load your profile, see jobs and continue your applications.','CVs and applications are not stored as an offline copy on this device.','Try again'],
 de:['Du bist offline.','Verbinde dich mit dem Internet, um dein Profil zu laden, Stellen zu sehen und deine Bewerbungen fortzusetzen.','Lebensläufe und Bewerbungen werden auf diesem Gerät nicht als Offlinekopie gespeichert.','Erneut versuchen'],
 fr:['Vous êtes hors ligne.','Connectez-vous à Internet pour charger votre profil, consulter les offres et poursuivre vos candidatures.','Les CV et candidatures ne sont pas conservés hors ligne sur cet appareil.','Réessayer'],
 es:['No tienes conexión.','Conéctate a Internet para cargar tu perfil, ver ofertas y continuar tus candidaturas.','Los CV y las candidaturas no se guardan como copia sin conexión en este dispositivo.','Reintentar'],
 sq:['Je jashtë linje.','Lidhu me internetin për të hapur profilin, parë vendet e punës dhe vazhduar aplikimet.','CV-të dhe aplikimet nuk ruhen si kopje jashtë linje në këtë pajisje.','Provo përsëri']
};
self.addEventListener('fetch',event=>{
 if(event.request.mode!=='navigate')return;
 event.respondWith(fetch(event.request).catch(()=>new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Stepilo</title><style>body{margin:0;padding:32px;background:#f7f8f5;color:#1f302b;font:16px/1.7 system-ui}main{max-width:440px;margin:15vh auto}h1{font-size:30px;line-height:1.2}a{display:inline-block;background:#224a3a;color:white;padding:12px 22px;border-radius:8px;text-decoration:none}</style><main><p>STEPILO</p><h1>You are offline.</h1><p id="message">Connect to the internet to continue.</p><p id="privacy">CVs and applications are not stored offline.</p><a href="/">Try again</a></main><script>const copy=${JSON.stringify(offlineCopy)};let language='en';try{language=localStorage.getItem('jobelai-language')||navigator.language.split('-')[0];}catch{}if(language==='no'||language==='nn')language='nb';const text=copy[language]||copy.en;document.documentElement.lang=copy[language]?language:'en';document.querySelector('h1').textContent=text[0];document.querySelector('#message').textContent=text[1];document.querySelector('#privacy').textContent=text[2];document.querySelector('a').textContent=text[3];<\/script></html>`,{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
});
