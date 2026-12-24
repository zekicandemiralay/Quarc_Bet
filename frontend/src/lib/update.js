// Update checks for the installed apps (the web page is always current). Releases are read from GitHub.
const REPO = 'zekicandemiralay/Quarc_Bet';

export function semverGt(a, b) {
  const pa = String(a || '0').split('.').map(Number);
  const pb = String(b || '0').split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  }
  return false;
}

export function platform() {
  if (window.Capacitor?.isNativePlatform?.()) return 'android';
  if (window.__TAURI__) return 'desktop';
  return 'web';
}

export async function currentVersion() {
  try {
    if (platform() === 'android') return (await window.Capacitor.Plugins.App.getInfo()).version;
    if (platform() === 'desktop') return await window.__TAURI__.app.getVersion();
  } catch {
    /* native API unavailable */
  }
  return null;
}

/** Null when this is the web page, or the app is already current. */
export async function checkForUpdate() {
  const current = await currentVersion();
  if (!current) return null;
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`);
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const release = await res.json();
  const latest = String(release.tag_name || '').replace(/^v/, '');
  if (!semverGt(latest, current)) return null;
  const suffix = platform() === 'android' ? '.apk' : 'x64-setup.exe';
  const url = release.assets?.find((a) => a.name.endsWith(suffix))?.browser_download_url || release.html_url;
  return { current, latest, url };
}

export function installUpdate(update) {
  if (platform() === 'android') window.Capacitor.Plugins.Updater?.downloadUpdate({ url: update.url, version: update.latest });
  else if (platform() === 'desktop') window.__TAURI__.shell?.open(update.url);
  else window.open(update.url, '_blank', 'noopener,noreferrer');
}
