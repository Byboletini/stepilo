import {env} from 'cloudflare:workers';

const desktopFiles = {
  mac: {file: 'Hirlo-mac.dmg', type: 'application/x-apple-diskimage'},
  windows: {file: 'Hirlo-Setup.exe', type: 'application/octet-stream'},
};

export type DesktopPlatform = keyof typeof desktopFiles;
export type AppReleaseLinks = Partial<Record<DesktopPlatform | 'iphone', string>>;

export function desktopRelease(platform: string) {
  if (platform !== 'mac' && platform !== 'windows') return null;
  const version = platform === 'mac' ? env.HIRLO_MAC_RELEASE : env.HIRLO_WINDOWS_RELEASE;
  if (!env.BUCKET || !version || !/^\d{1,4}(?:\.\d{1,4}){2}$/.test(version)) return null;
  const file = desktopFiles[platform];
  return {...file, key: 'releases/' + version + '/' + file.file, bucket: env.BUCKET};
}

export async function appReleaseLinks(): Promise<AppReleaseLinks> {
  const platforms = ['mac', 'windows'] as const;
  const availability = await Promise.all(platforms.map(async platform => {
    const release = desktopRelease(platform);
    return release?.bucket.head(release.key).catch(() => null);
  }));
  const links: AppReleaseLinks = {};
  platforms.forEach((platform, index) => {
    if (availability[index]?.size) links[platform] = '/download/' + platform;
  });
  const store = env.HIRLO_APP_STORE_URL;
  if (store && /^https:\/\/apps\.apple\.com\/(?:[a-z]{2}\/)?app\/(?:[a-z0-9-]+\/)?id\d+$/i.test(store)) links.iphone = store;
  return links;
}
