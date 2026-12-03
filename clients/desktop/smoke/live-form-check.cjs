// Read-only check of real, public application forms in the desktop app's
// browser engine. It loads each form, lists the fields Hirlo can see and whether
// a CAPTCHA is present. It never fills in, uploads or submits anything.
// Usage: electron smoke/live-form-check.cjs <targets.json>
const { app, BrowserWindow, session } = require('electron');
const fs = require('node:fs');
const targets = JSON.parse(fs.readFileSync(process.argv[process.argv.length - 1], 'utf8'));
const probe = `(() => {
  const all = [document, ...Array.from(document.querySelectorAll('*')).map(e => e.shadowRoot).filter(Boolean)];
  const q = s => all.flatMap(r => Array.from(r.querySelectorAll(s)));
  return {
    files: q('input[type=file]').length,
    captcha: !!q('iframe[src*="recaptcha"],iframe[src*="hcaptcha"],iframe[src*="challenges.cloudflare"],script[src*="recaptcha"],script[src*="hcaptcha"],script[src*="turnstile"],.g-recaptcha,.h-captcha,[data-sitekey]').length,
    blocked: /unusual activity|access denied|verify you are human/i.test(document.body ? document.body.innerText : '')
  };
})()`;
app.whenReady().then(async () => {
  const results = [];
  // One throwaway (non-persistent) session and hidden window for all forms.
  const ses = session.fromPartition('hirlo-check');
  ses.setPermissionRequestHandler((_c, _p, cb) => cb(false));
  ses.on('will-download', e => e.preventDefault());
  const win = new BrowserWindow({show: false, webPreferences: {session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false}});
  // Stay on the form: no submission or navigation away is ever performed.
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
  for (const target of targets) {
    const row = {system: target.system, board: target.board, url: target.url};
    try {
      await Promise.race([win.loadURL(target.url), new Promise((_, r) => setTimeout(() => r(new Error('timeout')), 25000))]);
      let state = {files: 0};
      for (let i = 0; i < 12 && !state.files; i++) {
        await new Promise(r => setTimeout(r, 1000));
        const frames = win.webContents.mainFrame.framesInSubtree;
        const states = await Promise.all(frames.map(f => f.executeJavaScript(probe).catch(() => null)));
        state = states.filter(Boolean).reduce((a, s) => ({files: a.files + s.files, captcha: a.captcha || s.captcha, blocked: a.blocked || s.blocked}), {files: 0, captcha: false, blocked: false});
      }
      Object.assign(row, state);
      const frames = win.webContents.mainFrame.framesInSubtree.filter(f => { try { return new URL(f.url).origin === target.origin; } catch { return false; } });
      const inspected = await Promise.all(frames.map(f => f.executeJavaScript(target.inspect).catch(e => ({error: String(e)}))));
      row.labels = inspected.flatMap(r => (r && r.labels) || []);
      row.inspectBlocked = inspected.map(r => r && r.blocked).filter(Boolean)[0] || null;
    } catch (error) { row.error = String(error.message || error); }
    results.push(row);
  }
  win.destroy();
  console.log('CHECK ' + JSON.stringify(results));
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
