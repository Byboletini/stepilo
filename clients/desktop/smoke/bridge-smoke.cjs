// Smoke test of the Hirlo page -> desktop bridge in the full app. https is served
// locally: a fake hirlo.work page asks the app to open a synthetic form.
const { app, BrowserWindow, session } = require('electron');
const fs = require('node:fs');
const packet = JSON.parse(fs.readFileSync(process.argv[process.argv.length - 1], 'utf8'));
const form = '<!doctype html><form method="post" action="/thanks"><label for="e">Email</label><input id="e" type="email"><label for="r">Resume</label><input id="r" type="file"><button>Send</button></form>';
const hirlo = `<!doctype html><body><iframe src="https://hirlo.work/frame"></iframe><script>
window.result = {top: typeof window.hirloDesktop};
window.hirloDesktop.openPortal(${JSON.stringify(packet)}).then(r => { window.result.portal = r; });
window.hirloDesktop.openPortal({...${JSON.stringify(packet)}, origin: 'https://evil.example', jobId: 'x'}).then(r => { window.result.bad = r; });
</script></body>`;
const frame = '<!doctype html><script>parent.postMessage({frame: typeof window.hirloDesktop}, "*")</script>';
const serve = request => {
  const url = new URL(request.url);
  if (url.hostname === 'hirlo.work') return new Response(url.pathname === '/frame' ? frame : hirlo, {headers: {'content-type': 'text/html'}});
  if (url.hostname === 'form.test') return new Response(url.pathname === '/thanks' ? '<h1>Thank you for your application</h1>' : form, {headers: {'content-type': 'text/html'}});
  return new Response('blocked', {status: 404});
};
// Interceptors are registered before main.cjs's own ready handler runs.
app.whenReady().then(() => {
  session.defaultSession.protocol.handle('https', serve);
  session.fromPartition('persist:hirlo-portals').protocol.handle('https', serve);
});
require('../main.cjs');
app.whenReady().then(async () => {
  await new Promise(r => setTimeout(r, 6000));
  const windows = BrowserWindow.getAllWindows();
  const main = windows.find(w => w.webContents.getURL().startsWith('https://hirlo.work'));
  const portal = windows.find(w => w.webContents.getURL().startsWith('https://form.test'));
  const frameBridge = await main.webContents.executeJavaScript('new Promise(r => { window.addEventListener("message", e => r(e.data.frame)); document.querySelector("iframe").src = "https://hirlo.work/frame?again"; })');
  await portal.webContents.executeJavaScript('document.querySelector("form").submit()');
  await new Promise(r => setTimeout(r, 4000));
  const result = await main.webContents.executeJavaScript('window.result');
  console.log('BRIDGE ' + JSON.stringify({...result, frameBridge, windows: windows.length}));
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
