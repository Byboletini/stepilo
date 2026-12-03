// Local smoke test of the desktop portal window in real Electron. A synthetic
// form is served on https://form.test inside the portal session; no employer is
// contacted. Usage: electron smoke/portal-smoke.cjs <packet.json>
const { app, BrowserWindow, session } = require('electron');
const fs = require('node:fs');
const { openPortal, PARTITION } = require('../portal.cjs');

const form = `<!doctype html><html><body><h1>Controller</h1><p>Example Company</p>
<form method="post" action="/thanks" enctype="multipart/form-data">
<label for="first_name">First Name</label><input id="first_name" name="first_name">
<label for="last_name">Last Name</label><input id="last_name" name="last_name">
<label for="email">Email</label><input id="email" type="email" name="email">
<label for="phone">Phone</label><input id="phone" type="tel" name="phone">
<label for="resume">Resume/CV</label><input id="resume" type="file" name="resume">
<label for="cover">Cover Letter</label><textarea id="cover" name="cover"></textarea>
<label>I agree<input id="consent" type="checkbox" required></label>
<button type="submit">Submit Application</button></form></body></html>`;
const thanks = '<!doctype html><html><body><h1>Thank you for applying!</h1><p>Your application has been received.</p></body></html>';

app.whenReady().then(async () => {
  const packet = JSON.parse(fs.readFileSync(process.argv[process.argv.length - 1], 'utf8'));
  let posted = null;
  session.fromPartition(PARTITION).protocol.handle('https', async request => {
    const url = new URL(request.url);
    if (url.hostname !== 'form.test') return new Response('blocked in smoke test', {status: 404});
    if (url.pathname === '/thanks' && request.method === 'POST') {
      const body = Buffer.from(await request.arrayBuffer()).toString('latin1');
      posted = {bytes: body.length, cv: /filename="([^"]+)"/.exec(body)?.[1] || null, letter: body.includes('Synthetic cover letter')};
      return new Response(thanks, {headers: {'content-type': 'text/html'}});
    }
    return new Response(form, {headers: {'content-type': 'text/html'}});
  });
  const result = openPortal(packet);
  await new Promise(r => setTimeout(r, 5000));
  const portal = BrowserWindow.getAllWindows()[0];
  const state = await portal.webContents.executeJavaScript(`({first:document.querySelector('#first_name').value,last:document.querySelector('#last_name').value,email:document.querySelector('#email').value,phone:document.querySelector('#phone').value,letter:document.querySelector('#cover').value.slice(0,40),cv:document.querySelector('#resume').files[0]?.name||null,consent:document.querySelector('#consent').checked,title:document.title})`);
  const title = portal.getTitle();
  // The candidate's own steps: tick consent and press send.
  await portal.webContents.executeJavaScript(`document.querySelector('#consent').checked=true;document.querySelector('form').requestSubmit();`);
  const outcome = await Promise.race([result, new Promise(r => setTimeout(() => r({outcome: 'timeout'}), 15000))]);
  console.log('SMOKE ' + JSON.stringify({state, windowTitle: title, posted, outcome}));
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
