const home = 'https://hirlo.work/';
const appOrigin = new URL(home).origin;
const authOrigin = 'https://clever-gold-16.authkit.app';

function httpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

function inApp(value) {
  const url = httpsUrl(value);
  return Boolean(url && (url.origin === appOrigin || url.origin === authOrigin ||
    (url.origin === 'https://api.workos.com' && url.pathname.startsWith('/user_management/'))));
}

module.exports = { home, httpsUrl, inApp };
