// Image hosting — Cloudinary unsigned upload when configured (zero Firestore reads for bytes),
// Firestore keeps only the URL. Falls back to a compressed dataUrl when not configured.
import { repo } from './repo.js';
import { EventBus } from './bus.js';
import * as budget from './budget.js';
import { CLOUDINARY } from './firebase-config.js';

const CFG_KEY = 'eduflow_cloudinary';
export function config(){
  try {
    const saved = JSON.parse(localStorage.getItem(CFG_KEY) || 'null');
    if(saved?.cloudName && saved?.uploadPreset) return saved;
  } catch {}
  return (CLOUDINARY?.cloudName && CLOUDINARY?.uploadPreset) ? CLOUDINARY : null;
}
export function saveConfig(c){
  try { localStorage.setItem(CFG_KEY, JSON.stringify(c || {})); } catch {}
  EventBus.publish('media:config', config());
  return config();
}
export const isReady = () => !!config();
/** Unsigned upload — no API secret in the browser. */
export async function upload(file, { folder = 'eduflow', publicId = null, onProgress } = {}){
  const c = config();
  if(!c) throw new Error('Cloudinary مش مضبوط');
  if(!/^image\//.test(file.type || '')) throw new Error('اختار صورة');
  const fd = new FormData();
  fd.append('file', file);
  fd.append('upload_preset', c.uploadPreset);
  fd.append('folder', folder);
  if(publicId) fd.append('public_id', publicId);
  const url = `https://api.cloudinary.com/v1_1/${c.cloudName}/image/upload`;
  const res = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.upload.onprogress = e => { if(e.lengthComputable) onProgress?.(Math.round(e.loaded * 100 / e.total)); };
    xhr.onload = () => {
      try {
        const j = JSON.parse(xhr.responseText);
        if(xhr.status >= 200 && xhr.status < 300 && j.secure_url) resolve(j);
        else reject(new Error(j?.error?.message || 'فشل الرفع (' + xhr.status + ')'));
      } catch { reject(new Error('رد غير مفهوم من Cloudinary')); }
    };
    xhr.onerror = () => reject(new Error('الشبكة قطعت الرفع'));
    xhr.send(fd);
  });
  return { url: res.secure_url, publicId: res.public_id, bytes: res.bytes, w: res.width, h: res.height, provider: 'cloudinary' };
}
/** Tiny delivery URL — face-aware square crop, auto format/quality. */
export function thumb(url, size = 128){
  if(!url || !/res\.cloudinary\.com/.test(url)) return url;
  return url.replace('/upload/', `/upload/c_fill,g_face,w_${size},h_${size},f_auto,q_auto/`);
}
export async function destroy(publicId){
  // unsigned delete is not allowed by Cloudinary — we just drop the reference locally.
  return { skipped: true, publicId };
}
/**
 * Store the reference. With Cloudinary this is a ~200-byte doc.
 * Without it, the caller passes a compressed dataUrl (still small).
 */
export function saveRef(kind, refId, { url = '', dataUrl = '', publicId = '', bytes = 0, w = 0, h = 0 }){
  const key = kind + '_' + String(refId || '');
  const doc = { id: key, key, kind, refId: String(refId || ''), url, publicId,
    provider: url ? 'cloudinary' : 'inline', bytes, w, h, at: Date.now() };
  if(dataUrl) doc.dataUrl = dataUrl;
  try { repo.set('images', key, doc); } catch {}
  EventBus.publish('images:changed', { key, kind, id: refId });
  return doc;
}
export function readRef(kind, refId){
  try { return repo.get('images', kind + '_' + String(refId || '')); } catch { return null; }
}
export function dropRef(kind, refId){
  const key = kind + '_' + String(refId || '');
  try { repo.remove('images', key); } catch {}
  EventBus.publish('images:changed', { key, kind, id: refId, removed: true });
  return true;
}
export function setupHelp(){
  return [
    ['1', 'افتح cloudinary.com وسجّل مجاناً'],
    ['2', 'Settings → Upload → Upload presets → Add upload preset'],
    ['3', 'Signing Mode: Unsigned · Folder: eduflow · Allowed formats: jpg,png,webp'],
    ['4', 'انسخ اسم الـpreset + الـCloud name من Dashboard'],
    ['5', 'الصقهم في إعدادات المنصة → الوسائط']
  ];
}
export default { config, saveConfig, isReady, upload, thumb, saveRef, readRef, dropRef, setupHelp };