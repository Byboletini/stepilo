const { BrowserWindow, session } = require('electron');
const { allowedNavigation, receiptEvidence } = require('./portal-rules.cjs');

const PARTITION = 'persist:hirlo-portals';
const open = new Map();
let configured = false;

// Employer forms run in their own persistent session: portal sign-ins survive
// between applications, and nothing is shared with the Hirlo window.
function portalSession() {
  const portal = session.fromPartition(PARTITION);
  if (!configured) {
    configured = true;
    portal.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    portal.setPermissionCheckHandler(() => false);
    portal.on('will-download', event => event.preventDefault());
  }
  return portal;
}

// Opens the employer's form, fills it, and resolves when a confirmation page is
// seen ('submitted') or the window is closed ('closed'). It never presses send.
function openPortal(packet) {
  const existing = open.get(packet.jobId);
  if (existing && !existing.window.isDestroyed()) {
    existing.window.focus();
    return existing.result;
  }
  const window = new BrowserWindow({
    width: 1100,
    height: 860,
    minWidth: 360,
    minHeight: 480,
    title: `Hirlo · ${packet.title} – ${packet.company}`,
    backgroundColor: '#ffffff',
    webPreferences: {
      session: portalSession(),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: false
    }
  });
  const contents = window.webContents;
  const filled = new Set();
  let didFill = false;
  let settled = false;
  let timer;
  let resolveResult;
  const result = new Promise(resolve => { resolveResult = resolve; });
  const finish = value => {
    if (settled) return;
    settled = true;
    clearInterval(timer);
    resolveResult(value);
  };

  contents.on('will-navigate', (event, url) => { if (!allowedNavigation(url)) event.preventDefault(); });
  contents.on('will-redirect', (event, url) => { if (!allowedNavigation(url)) event.preventDefault(); });
  contents.setWindowOpenHandler(({url}) => {
    if (allowedNavigation(url)) void contents.loadURL(url).catch(() => {});
    return {action: 'deny'};
  });
  // The title stays a plain instruction instead of the page's own title.
  window.on('page-title-updated', event => event.preventDefault());

  const frames = () => {
    try { return contents.mainFrame.framesInSubtree.filter(frame => !frame.detached); } catch { return []; }
  };
  // Fill each frame of the employer's form origin once per loaded address.
  const fill = async () => {
    for (const frame of frames()) {
      let origin;
      try { origin = new URL(frame.url).origin; } catch { continue; }
      const key = frame.processId + ':' + frame.routingId + ':' + frame.url;
      if (origin !== packet.origin || filled.has(key)) continue;
      filled.add(key);
      try {
        const outcome = await frame.executeJavaScript(packet.script, true);
        if (outcome && (outcome.filled || outcome.files)) didFill = true;
        else if (outcome && !outcome.blocked) filled.delete(key);
      } catch { filled.delete(key); }
    }
  };
  // A receipt counts only after Hirlo filled the form and the upload form is gone,
  // so a "thank you" sentence on the job ad itself is never taken as delivery.
  const receiptProbe = '({text: document.body ? document.body.innerText.slice(0, 30000) : "", form: !!document.querySelector(\'input[type=file]\')})';
  const lookForReceipt = async () => {
    if (!didFill) return;
    const pages = [];
    for (const frame of frames()) {
      try { pages.push({frame, page: await frame.executeJavaScript(receiptProbe, true)}); } catch {}
    }
    if (pages.some(({page}) => page && page.form)) return;
    for (const {frame, page} of pages) {
      const evidence = receiptEvidence(page && page.text);
      if (evidence) return finish({outcome: 'submitted', evidence, url: frame.url});
    }
  };
  contents.on('did-frame-finish-load', () => { void fill(); });
  contents.on('did-finish-load', () => { void fill(); });
  // Single-page forms render fields late; retry filling and watch for a receipt.
  timer = setInterval(() => { void fill(); void lookForReceipt(); }, 2000);
  window.on('closed', () => { open.delete(packet.jobId); finish({outcome: 'closed'}); });
  open.set(packet.jobId, {window, result});
  void contents.loadURL(packet.url).catch(() => {});
  window.focus();
  return result;
}

module.exports = { openPortal, PARTITION };
