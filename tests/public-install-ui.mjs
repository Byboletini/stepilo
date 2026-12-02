import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';

const dom=new JSDOM('<div id="root"></div>',{url:'https://hirlo.test/download'});
globalThis.window=dom.window;
globalThis.document=dom.window.document;
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
globalThis.HTMLElement=dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

const bundle=await build({
 stdin:{contents:"export {default as PublicPages} from './app/components/public-pages';export {translate} from './lib/i18n';export {createRoot} from 'react-dom/client';export {act,createElement} from 'react';",resolveDir:process.cwd(),loader:'tsx'},
 bundle:true,jsx:'automatic',format:'esm',platform:'node',write:false,logLevel:'silent'
});
const app=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const root=app.createRoot(document.getElementById('root'));
const render=(locale,releases,signedIn=false)=>app.act(async()=>root.render(app.createElement(app.PublicPages,{
 key:locale,mode:'download',signedIn,signInUrl:'/login',locale,hasSavedLocale:true,releases
})));
for(const locale of ['nb','en','de','fr','es','sq']){
 await render(locale,{});
 assert.equal(document.querySelector('h1').textContent,app.translate(locale,'Last ned Hirlo'));
 assert.equal(document.documentElement.lang,locale);
 assert.equal(document.querySelectorAll('.native-download-status').length,3);
 assert.equal(document.querySelectorAll('.native-download-options a').length,0);
 assert.equal(document.querySelector('.native-download-web').getAttribute('href'),'/login');
 assert.doesNotMatch(document.body.textContent,/Chrome|Safari|Install app|Microsoft Edge/);
}
const store='https://apps.apple.com/no/app/hirlo/id1234567890';
await render('en',{mac:'/download/mac',windows:'/download/windows',iphone:store},true);
const links=[...document.querySelectorAll('.native-download-options a')];
assert.deepEqual(links.map(link=>link.getAttribute('href')),['/download/mac','/download/windows',store]);
assert.deepEqual(links.map(link=>link.hasAttribute('download')),[true,true,false]);
assert.equal(document.querySelector('.native-download-web').getAttribute('href'),'/');
await app.act(async()=>root.unmount());
dom.window.close();
console.log('PASS: public native download status in six languages, real desktop downloads, App Store hand-off, and no browser installation instructions.');
process.exit(0);
