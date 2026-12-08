import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';

const dom = new JSDOM('<html><head><meta name="description"></head><body><div id="root"></div></body></html>', {url:'https://app.test/about'});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(globalThis, 'navigator', {value:dom.window.navigator, configurable:true});
const requests = [];
globalThis.fetch = async (url, options = {}) => {
 requests.push([url,options]);
 return Response.json({billing:{plan:null,status:'inactive',used:0,limit:10,checkoutReady:false,annualCheckoutReady:false,enabled:false}});
};

const built = await build({
 stdin:{
  contents:"export {default as PublicPages} from './app/components/public-pages';export {createRoot} from 'react-dom/client';export {act,createElement} from 'react';export {translate} from './lib/i18n';",
  resolveDir:process.cwd(),
  loader:'tsx',
 },
 bundle:true,
 platform:'node',
 format:'esm',
 jsx:'automatic',
 write:false,
 logLevel:'silent',
});
const app = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
const root = app.createRoot(document.getElementById('root'));
const render = (locale='nb', paymentsEnabled=true, mode='landing') => app.act(async () => {
 root.render(app.createElement(app.PublicPages, {
  key:mode + '-' + locale + '-' + paymentsEnabled,
  mode,
  signedIn:false,
  signInUrl:'/login',
  locale,
  hasSavedLocale:true,
  paymentsEnabled,
 }));
});

await render();
assert.equal(document.querySelector('.orbit-hero h1').textContent, 'Hele jobbsøkingen på ett sted.');
assert.match(document.querySelector('.orbit-lead').textContent, /stillingsannonser, CV-er og søknader/);
assert.match(document.querySelector('.orbit-pilot').textContent, /ett klikk på støttede skjemaer/);
assert.equal(document.querySelectorAll('.landing-steps article').length, 3);
assert.match(document.querySelector('.landing-steps').textContent, /AI-CV med språkvalg og PDF er i pilot/);
assert.doesNotMatch(document.querySelector('main').textContent, /søker daglig|sender automatisk/);
assert.equal(document.querySelectorAll('.landing-faq details').length, 6);
assert.match(document.querySelector('.landing-faq details p').textContent, /fullføre en sikkerhetskontroll først/);
assert.equal(document.querySelector('.orbit-hero a.button.primary').getAttribute('href'), '/register');

const prices = () => document.querySelector('.pricing-grid').textContent;
assert.match(prices(), /14,99 \$/);
assert.match(prices(), /24,99 \$/);
assert.equal(document.querySelectorAll('.price-card').length, 2);
const year = document.querySelector('.billing-interval button:last-child');
await app.act(async () => year.click());
assert.equal(year.getAttribute('aria-pressed'), 'true');
assert.match(prices(), /107,93 \$/);
assert.match(prices(), /179,93 \$/);
assert.match(prices(), /8,99 \$/);
assert.match(prices(), /14,99 \$/);
assert.match(prices(), /10 bekreftet sendte søknader per måned/);
assert.match(prices(), /50 bekreftet sendte søknader per måned/);
assert.match(document.querySelector('.pricing-fine-print').textContent, /ubrukte plasser overføres ikke/);
assert.equal(document.querySelectorAll('p p').length, 0, 'annual explanation has valid paragraph structure');

await render('nb', false);
assert.match(document.querySelector('#priser').textContent, /Gratis tilgang/);
assert.equal(document.querySelectorAll('.price-card').length, 0);
assert.equal(document.querySelectorAll('.landing-faq details').length, 4);
for (const mode of ['login','register']) {
 await render('nb', false, mode);
 assert.equal(document.querySelector('.auth-story h1').textContent, 'Hele jobbsøkingen på ett sted.');
 assert.match(document.querySelector('.auth-story').textContent, /Skriv søknadsbrev med AI/);
 assert.doesNotMatch(document.querySelector('.auth-story').textContent, /automatisk/);
}

for (const [locale,heading] of [
 ['en','How Hirlo works'], ['de','So funktioniert Hirlo'], ['fr','Comment fonctionne Hirlo'],
 ['es','Cómo funciona Hirlo'], ['sq','Si funksionon Hirlo'],
]) {
 await render(locale);
 assert.equal(document.querySelector('a[href="#slik-fungerer-det"]').textContent, heading);
 assert.equal(document.documentElement.lang, locale);
 for (const key of [
  'Hele jobbsøkingen på ett sted.',
  'Se over søknaden og send med ett klikk på støttede skjemaer.',
  'Kan jeg sende med ett klikk?',
  'Hirlo – Hele jobbsøkingen på ett sted',
  'Samle stillinger, CV-er og søknader. Skriv søknadsbrev med AI og send med ett klikk på støttede skjemaer.',
 ]) {
  assert.notEqual(app.translate(locale,key), key, locale + ' lacks a translation for ' + key);
 }
 assert.equal(document.querySelector('.landing-faq summary').textContent, app.translate(locale,'Kan jeg sende med ett klikk?'));
 assert.equal(document.title, app.translate(locale,'Hirlo – Hele jobbsøkingen på ett sted'));
 assert.equal(document.querySelector('meta[name="description"]').content,
  app.translate(locale,'Samle stillinger, CV-er og søknader. Skriv søknadsbrev med AI og send med ett klikk på støttede skjemaer.'));
}

assert.equal(requests.length, 0, 'public pages do not call billing, AI or submission APIs');
await app.act(async () => root.unmount());
dom.window.close();
console.log('PASS: job-search workspace, qualified submission, AI CV pilot, six locales, free access and paid pricing.');
process.exit(0);
