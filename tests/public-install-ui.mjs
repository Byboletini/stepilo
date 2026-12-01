import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';

const dom=new JSDOM('<html><head><link rel="manifest" href="/api/manifest"></head><body><div id="root"></div></body></html>',{url:'https://stepilo.test/download'});
globalThis.window=dom.window;globalThis.document=dom.window.document;
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
globalThis.HTMLElement=dom.window.HTMLElement;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(window,'matchMedia',{value:()=>({matches:false,addEventListener(){},removeEventListener(){}})});
Object.defineProperty(window,'isSecureContext',{value:true});
let permissions=0,outbound=0,prompts=0;
Object.defineProperty(navigator,'serviceWorker',{value:{async register(){return {};}}});
window.Notification={requestPermission(){permissions++;}};
globalThis.fetch=async()=>{outbound++;throw Error('No external request belongs in an installation guide');};
dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
const bundle=await build({stdin:{contents:"export {default as PublicPages} from './app/components/public-pages';export {translate} from './lib/i18n';export {createRoot} from 'react-dom/client';export {act,createElement} from 'react';",resolveDir:process.cwd(),loader:'tsx'},bundle:true,jsx:'automatic',format:'esm',platform:'node',write:false,logLevel:'silent'});
const app=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const root=app.createRoot(document.getElementById('root'));
const render=locale=>app.act(async()=>root.render(app.createElement(app.PublicPages,{key:locale,mode:'download',signedIn:false,signInUrl:'/login',locale,hasSavedLocale:true})));
await render('en');
assert.equal(document.querySelector('h1').textContent,'Your job search. One tap away.');
assert.ok(document.querySelector('header a[href="/download"]'));
assert.equal(document.querySelector('.download-actions a').getAttribute('href'),'#install-guide');
assert.ok(!document.body.textContent.includes('Email sign-in is not enabled'),'installation must be available before login');
const choose=async label=>{const button=[...document.querySelectorAll('.install-devices button')].find(b=>b.textContent.trim()===label);assert.ok(button);await app.act(async()=>button.click());assert.equal(button.getAttribute('aria-pressed'),'true');};
await choose('iPhone / iPad');assert.match(document.querySelector('.install-steps').textContent,/Safari/);assert.match(document.querySelector('.install-steps').textContent,/Home Screen/);
await choose('Android');assert.match(document.querySelector('.install-steps').textContent,/Chrome/);
await choose('Mac');assert.match(document.querySelector('.install-steps').textContent,/Dock/);
await choose('PC');assert.match(document.querySelector('.install-steps').textContent,/Microsoft Edge/);

const event=new window.Event('beforeinstallprompt',{cancelable:true});
event.prompt=async()=>{prompts++;};event.userChoice=Promise.resolve({outcome:'dismissed'});
await app.act(async()=>window.dispatchEvent(event));assert.equal(prompts,0);
await app.act(async()=>document.querySelector('.download-actions button').click());
assert.equal(prompts,1);assert.match(document.querySelector('[role="status"]').textContent,/later/);
assert.ok(!document.querySelector('.download-installed'),'dismissing installation must never claim an installed app');
await app.act(async()=>window.dispatchEvent(new window.Event('appinstalled')));
assert.ok(document.querySelector('.download-installed'),'only observed installation changes the status');
assert.equal(document.querySelector('.download-actions a').getAttribute('href'),'/login');

for(const locale of ['nb','en','de','fr','es','sq']){
 await render(locale);
 assert.equal(document.querySelector('h1').textContent,app.translate(locale,'Jobbsøkingen din. Ett trykk unna.'));
 assert.equal(document.documentElement.lang,locale);
 assert.equal(document.querySelector('.download-product-image').getAttribute('src'),locale==='nb'?'/images/hirlo-workspace-preview.webp':`/images/hirlo-workspace-preview-${locale}.webp`);
 assert.equal(document.querySelector('header a[href="/download"]').textContent,app.translate(locale,'Installer app'));
 for(const text of ['Vis installasjonstrinnene','Velg enhet. Følg trinnene.','Menynavn kan variere med nettleseren. Du kan bli bedt om å logge inn igjen i appen. Bruk den samme Hirlo-kontoen.']){
  assert.ok(document.body.textContent.includes(app.translate(locale,text)));
  if(locale!=='nb')assert.notEqual(app.translate(locale,text),text);
 }
}
assert.equal(permissions,0,'installing does not request notification permission');
assert.equal(outbound,0,'no employer, private profile or AI calls');
await app.act(async()=>root.unmount());dom.window.close();
console.log('PASS: public installation before sign-in, all four device guides, six languages and matching previews, click-only install prompt, truthful dismissed/installed states, and no outbound or permission actions.');
process.exit(0);
