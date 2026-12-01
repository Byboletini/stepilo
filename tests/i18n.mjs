import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const localeCodes=['nb','en','de','fr','es','sq'];
const primary=JSON.parse(readFileSync('lib/i18n/keys.json','utf8'));
const supplement=JSON.parse(readFileSync('lib/i18n/supplement.json','utf8'));
const messages={};let reference;
const placeholders=text=>[...text.matchAll(/\{\d+\}/g)].map(m=>m[0]).sort();
for(const locale of localeCodes.slice(1)){
 const catalogue=JSON.parse(readFileSync(`lib/i18n/${locale}.json`,'utf8'));messages[locale]={...catalogue,...supplement[locale]};
 const keys=Object.keys(catalogue).sort();if(reference)assert.deepEqual(keys,reference);else reference=keys;
 for(const key of primary)assert.ok(catalogue[key]?.trim(),`${locale}: missing ${key}`);
 for(const [key,value]of Object.entries(messages[locale])){assert.ok(value.trim());assert.deepEqual(placeholders(key),placeholders(value),`${locale}: ${key}`);}
}
const dom=new JSDOM('<html><head><link rel="manifest" href="/api/manifest?lang=nb"></head><body><div id="root"></div></body></html>',{url:'https://app.test'});
globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.location=dom.window.location;
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});globalThis.HTMLElement=dom.window.HTMLElement;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
window.scrollTo=()=>{};window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
const requests=[];globalThis.fetch=async(url,options)=>{requests.push([url,options]);return Response.json({ready:false,operator:false,preferences:{enabled:false,email:''},accounts:[],notifications:[]});};
const built=await build({stdin:{contents:`export {I18nProvider} from './app/components/i18n';export {AppInstallProvider} from './app/components/app-install';export {default as Workspace} from './app/workspace';export {availableCountries} from './lib/europe';export {translate,outputLanguage} from './lib/i18n';export {createRoot} from 'react-dom/client';export {act,createElement} from 'react';`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,jsx:'automatic',format:'esm',platform:'node',write:false,logLevel:'silent'});
const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const root=app.createRoot(document.getElementById('root'));
const render=(initialLocale='nb',saved=true)=>app.createElement(app.I18nProvider,{initialLocale,hasSavedLocale:saved},app.createElement(app.AppInstallProvider,null,app.createElement(app.Workspace,{user:null,signInUrl:'/signin'})));
await app.act(async()=>root.render(render()));
await app.act(async()=>document.querySelectorAll('nav button')[1].click());
const areaInputs=[...document.querySelectorAll('.job-area-options input')];assert.ok(areaInputs.length>20);
const areaInput=name=>areaInputs.find(input=>input.closest('label').textContent.trim()===name);
await app.act(async()=>{areaInput('økonomi').click();areaInput('IT').click();});
assert.equal(document.querySelectorAll('.job-area-options input:checked').length,2,'multiple areas are independently selectable');
assert.equal(document.querySelector('.role-search input').value,'','choosing fields never forces or silently saves job titles');
await app.act(async()=>document.querySelector('.country-picker .check-field input').click());
await app.act(async()=>document.querySelectorAll('nav button')[3].click());
assert.equal(document.querySelectorAll('.country-coverage-visible tbody tr').length,app.availableCountries.length,'all countries are visibly listed even without saved matches');
assert.equal(document.querySelectorAll('.country-coverage-visible tbody tr[data-selected="true"]').length,app.availableCountries.length);
assert.ok(!document.querySelector('.country-coverage-visible').textContent.includes('Kosovo'),'countries without observed adverts are not offered');assert.match(document.querySelector('.country-coverage-visible').textContent,/USA/);
await app.act(async()=>document.querySelectorAll('nav button')[1].click());
assert.equal(document.querySelectorAll('.job-area-options input:checked').length,2,'navigation preserves area choices');
assert.equal(document.querySelector('.brand').textContent,'hirlo');assert.ok(!/Jobelai|GetHired/i.test(document.body.textContent));
function selector(){return document.querySelector('.topbar .language-selector select');}
assert.deepEqual([...selector().options].map(o=>o.value),localeCodes);
async function language(code){await app.act(async()=>{selector().value=code;selector().dispatchEvent(new window.Event('change',{bubbles:true}));});assert.equal(document.documentElement.lang,code);assert.equal(window.localStorage.getItem('jobelai-language'),code);assert.match(document.cookie,new RegExp('jobelai_language='+code));assert.equal(document.querySelector('link[rel="manifest"]').getAttribute('href'),'/api/manifest?lang='+code);}
for(const code of localeCodes){await language(code);assert.equal(document.querySelector('nav button').textContent,code==='nb'?'Oversikt':messages[code]['Oversikt']);}
await language('de');await app.act(async()=>document.querySelectorAll('nav button')[1].click());
const scoreRange=document.querySelector('.match-preferences input[type="range"]');assert.ok(scoreRange);assert.equal(scoreRange.value,'60');assert.match(document.querySelector('.match-preferences').textContent,/Minimaler Match-Score/);
await app.act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(scoreRange,'77');scoreRange.dispatchEvent(new window.Event('input',{bubbles:true}));scoreRange.dispatchEvent(new window.Event('change',{bubbles:true}));});assert.equal(scoreRange.value,'77');
const preferences=[...document.querySelectorAll('select')].find(s=>s.querySelector('option[value="Hjemmekontor"]'));
assert.ok(preferences,'stored preference options retain original machine values');
await app.act(async()=>{preferences.value='Hjemmekontor';preferences.dispatchEvent(new window.Event('change',{bubbles:true}));});
await language('fr');assert.equal(preferences.value,'Hjemmekontor');assert.equal(preferences.selectedOptions[0].textContent,messages.fr.Hjemmekontor);
assert.equal(scoreRange.value,'77','language change preserves the selected matching threshold');assert.match(document.querySelector('.match-preferences').textContent,/Score minimum/);
assert.equal(document.querySelectorAll('.country-options input').length,app.availableCountries.length);assert.match(document.querySelector('.country-options').textContent,/Suisse/);
const chosenBefore=[...document.querySelectorAll('.country-options input')].map(input=>input.checked);
await language('sq');assert.deepEqual([...document.querySelectorAll('.country-options input')].map(input=>input.checked),chosenBefore,'language never changes saved country choices');
await app.act(async()=>document.querySelectorAll('nav button')[2].click());
const input=document.querySelector('input[placeholder="'+messages.sq['Navnet ditt']+'"]');assert.ok(input);
await app.act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,'Original user text – Shqip');input.dispatchEvent(new window.Event('input',{bubbles:true}));});
await language('en');assert.equal(input.value,'Original user text – Shqip','switching language preserves unsaved user input');
const outputSelect=[...document.querySelectorAll('select')].find(select=>select.closest('.tone-field'));assert.ok(outputSelect);assert.deepEqual([...outputSelect.options].map(o=>o.value),localeCodes);
await app.act(async()=>{outputSelect.value='fr';outputSelect.dispatchEvent(new window.Event('change',{bubbles:true}));});await language('de');assert.equal(outputSelect.value,'fr','interface language is independent from application writing language');
assert.equal(app.translate('en','Slik fungerer Stepilo'),app.translate('en','Slik fungerer Hirlo'),'saved system messages use the current brand');
assert.equal(app.translate('nb','STEPILO, DER DU ER'),'HIRLO, DER DU ER','legacy uppercase system messages use Hirlo');
assert.equal(app.translate('en','Hei, {0}. Klar for neste steg?','<Test>'),messages.en['Hei, {0}. Klar for neste steg?'].replace('{0}','<Test>'));
assert.ok(!app.translate('de','Søket er ferdig. 7 relevante stillinger ble oppdatert.').includes('Søket'));
assert.equal(app.translate('en','Kilden er utilgjengelig akkurat nå (HTTP 503). Tidligere treff er beholdt.'),messages.en['Kilden er utilgjengelig akkurat nå (HTTP {0}). Tidligere treff er beholdt.'].replace('{0}','503'));
assert.equal(requests.filter(([url])=>String(url).includes('/api/settings/language')).length,0,'signed-out locale selection makes no account writes');
await app.act(async()=>root.unmount());
const restored=app.createRoot(document.getElementById('root'));await app.act(async()=>restored.render(render('nb',false)));assert.equal(selector().value,'de','saved choice restores on next visit');await app.act(async()=>restored.unmount());dom.window.close();
console.log('PASS: complete six-language catalogues, placeholders, navigation, document metadata, persistent choice, all 50 countries, stable filter values and unsaved user content, separate writing language.');
process.exit(0);
