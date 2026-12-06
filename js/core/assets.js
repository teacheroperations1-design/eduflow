// Single source of truth for static asset URLs. Resolved from this module's own location,
// so every caller gets a correct absolute URL regardless of which folder it lives in.
export const ROOT = new URL('../../', import.meta.url).href;
export const ICON = ROOT + 'icon.svg';
export const MANIFEST = ROOT + 'manifest.webmanifest';
export const SW = ROOT + 'sw.js';

export function assetUrl(path){
  const s = String(path || '').replace(/^(\.?\/|\.\.\/)+/, '');
  return ROOT + s;
}
/** Absolute URL if the brand supplies a usable image, otherwise the bundled icon. */
export function logoUrl(brand){
  const raw = String(brand?.logoUrl || brand?.logo || '').trim();
  return /^(https?:|data:|blob:)/i.test(raw) ? raw : ICON;
}
/** Google Drive / Dropbox share links are pages, not images — convert to a loadable source. */
export function directImage(url){
  const s = String(url || '').trim();
  if(!s) return '';
  if(/^(data:|blob:)/i.test(s)) return s;
  const drive = s.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})/)
    || s.match(/(?:drive|docs)\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]{10,})/);
  if(drive) return 'https://lh3.googleusercontent.com/d/' + drive[1] + '=w512';
  const drop = s.match(/dropbox\.com\/s\/([a-zA-Z0-9]+)\//);
  if(drop) return 'https://dl.dropboxusercontent.com/s/' + drop[1] + '?raw=1';
  if(/github\.com\/.+\/blob\//i.test(s)) return s.replace('github.com', 'raw.githubusercontent.com').replace('/blob/', '/');
  if(/^\/\//.test(s)) return 'https:' + s;
  if(/^https?:/i.test(s)) return s;
  return assetUrl(s);
}