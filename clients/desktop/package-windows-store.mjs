import {Arch, build, Platform} from 'electron-builder';

const preview = process.argv.includes('--preview');
const identityName = preview ? 'Hirlo.Preflight' : process.env.HIRLO_WINDOWS_STORE_IDENTITY?.trim();
const publisher = preview ? 'CN=Hirlo AppX Preflight' : process.env.HIRLO_WINDOWS_STORE_PUBLISHER?.trim();

if (!identityName || !/^[A-Za-z0-9.-]{3,50}$/.test(identityName)) {
  throw new Error('Set HIRLO_WINDOWS_STORE_IDENTITY to the package identity from Microsoft Partner Center.');
}
if (!publisher || !/^CN=[^<>&"\u0000-\u001F]+$/.test(publisher)) {
  throw new Error('Set HIRLO_WINDOWS_STORE_PUBLISHER to the publisher from Microsoft Partner Center.');
}
if (process.platform !== 'win32') {
  throw new Error('Build the Windows Store package on a Windows machine.');
}

await build({
  targets: Platform.WINDOWS.createTarget(['appx'], Arch.x64),
  publish: 'never',
  config: {
    forceCodeSigning: false,
    win: {signExecutable: false},
    appx: {
      identityName,
      publisher,
      applicationId: 'Hirlo',
      publisherDisplayName: 'Miku AS',
      artifactName: preview ? 'Hirlo-Store-Preview.appx' : 'Hirlo-Store.appx',
      languages: ['en-US', 'nb-NO', 'de-DE', 'fr-FR', 'es-ES', 'sq-AL'],
    },
  },
});
