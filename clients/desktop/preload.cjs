const { contextBridge, ipcRenderer } = require('electron');

// Exposed only to Hirlo's own pages. The page asks the app to open an employer
// form; the answer says whether a confirmation page was seen or the window closed.
if (location.origin === 'https://hirlo.work') {
  contextBridge.exposeInMainWorld('hirloDesktop', {
    version: 1,
    openPortal: packet => ipcRenderer.invoke('hirlo:portal-open', packet)
  });
}
