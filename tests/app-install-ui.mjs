import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';

const dom=new JSDOM('<div id="root"></div>',{url:'https://hirlo.test'});
globalThis.window=dom.window;
globalThis.document=dom.window.document;
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
Object.defineProperty(window,'isSecureContext',{value:true});
globalThis.HTMLElement=dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
let registrations=0,permissions=0;
Object.defineProperty(navigator,'serviceWorker',{value:{async register(url){assert.equal(url,'/sw.js');registrations++;}}});
window.Notification={requestPermission(){permissions++;}};

const built=await build({
 stdin:{contents:"export {AppInstallProvider,InstallApp} from './app/components/app-install';export {createRoot} from 'react-dom/client';export {act,createElement} from 'react';",resolveDir:process.cwd(),loader:'tsx'},
 bundle:true,jsx:'automatic',format:'esm',platform:'node',write:false
});
const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const root=app.createRoot(document.getElementById('root'));
await app.act(async()=>root.render(app.createElement(app.AppInstallProvider,null,
 app.createElement(app.InstallApp,{variant:'nav'}),app.createElement(app.InstallApp,{variant:'card'}))));
const links=[...document.querySelectorAll('a[href="/download"]')];
assert.equal(links.length,2);
assert.ok(links.every(link=>link.textContent==='Last ned Hirlo'));
assert.equal(registrations,1);
assert.equal(permissions,0);
assert.equal(document.querySelector('dialog'),null);
await app.act(async()=>root.unmount());
dom.window.close();
console.log('PASS: installation links navigate straight to downloads, while browser notifications retain service-worker support.');
process.exit(0);
