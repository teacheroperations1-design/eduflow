// Image engine — compress on device, cache in IndexedDB, sync ONCE on upload.
// Reads never hit the store again for an image already on this device, so a 1000-student
// platform doesn't re-download 25MB on every sync.
import { repo } from './repo.js';
import { EventBus } from './bus.js';

const DB_NAME = 'eduflow_images', STORE = 'imgs';
const SYNC_KEY = 'eduflow_img_synced';
const mem = new Map(), urlCache = new Map(), probing = new Map(), known = new Set();
let dbp = null;

function db(){
  if(dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if(!('indexedDB' in window)) return rej(new Error('no idb'));
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { const d = r.result; if(!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'key' }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }).catch(() => null);
  return dbp;
}
async function idbGet(k){ const d = await db(); if(!d) return null; return new Promise(r => { try { const t = d.transaction(STORE,'readonly').objectStore(STORE).get(k); t.onsuccess = () => r(t.result||null); t.onerror = () => r(null); } catch { r(null); } }); }
async function idbPut(rec){ const d = await db(); if(!d) return false; return new Promise(r => { try { const t = d.transaction(STORE,'readwrite').objectStore(STORE).put(rec); t.onsuccess = () => r(true); t.onerror = () => r(false); } catch { r(false); } }); }
async function idbDel(k){ const d = await db(); if(!d) return false; return new Promise(r => { try { const t = d.transaction(STORE,'readwrite').objectStore(STORE).delete(k); t.onsuccess = () => r(true); t.onerror = () => r(false); } catch { r(false); } }); }
async function idbKeys(){ const d = await db(); if(!d) return []; return new Promise(r => { try { const t = d.transaction(STORE,'readonly').objectStore(STORE).getAllKeys(); t.onsuccess = () => r(t.result||[]); t.onerror = () => r([]); } catch { r([]); } }); }
export const imgKey = (kind, id) => kind + '_' + String(id || '');

/** Keys already present locally — used to skip needless remote reads. */
async function loadKnown(){
  if(known.size) return known;
  (await idbKeys()).forEach(k => known.add(k));
  return known;
}
function syncedSet(){ try { return new Set(JSON.parse(localStorage.getItem(SYNC_KEY) || '[]')); } catch { return new Set(); } }
function markSynced(key){ try { const s = syncedSet(); s.add(key); localStorage.setItem(SYNC_KEY, JSON.stringify([...s].slice(-2000))); } catch {} }

export async function compressImage(file, { max = 320, quality = 0.82 } = {}){
  if(!file || !/^image\//.test(file.type || '')) throw new Error('اختار ملف صورة');
  if(file.size > 12 * 1024 * 1024) throw new Error('الصورة أكبر من 12 ميجا');
  const bmp = await bitmap(file);
  const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * sc)), h = Math.max(1, Math.round(bmp.height * sc));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, w, h);
  if(bmp.close) bmp.close();
  let dataUrl = c.toDataURL('image/webp', quality);
  if(!/^data:image\/webp/.test(dataUrl)) dataUrl = c.toDataURL('image/jpeg', quality);
  return { dataUrl, w, h, bytes: Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75) };
}
async function bitmap(file){
  if('createImageBitmap' in window){ try { return await createImageBitmap(file); } catch {} }
  return new Promise((res, rej) => { const u = URL.createObjectURL(file); const i = new Image(); i.onload = () => { URL.revokeObjectURL(u); res(i); }; i.onerror = () => { URL.revokeObjectURL(u); rej(new Error('الصورة مش مقروءة')); }; i.src = u; });
}
/** Upload: compress → IDB → repo (one sync). */
export async function saveImage(kind, id, file, opts = {}){
  const { dataUrl, w, h, bytes } = await compressImage(file, opts);
  if(bytes > 900000) throw new Error('الصورة كبيرة بعد الضغط');
  const key = imgKey(kind, id);
  const rec = { id: key, key, kind, refId: String(id||''), dataUrl, w, h, bytes, at: Date.now() };
  mem.set(key, dataUrl); known.add(key);
  await idbPut(rec);
  try { repo.set('images', key, rec); markSynced(key); } catch {}
  EventBus.publish('images:changed', { key, kind, id });
  return { key, dataUrl, w, h, bytes, stored: true };
}
export async function putDataUrl(kind, id, dataUrl){
  const key = imgKey(kind, id);
  const rec = { id: key, key, kind, refId: String(id||''), dataUrl, bytes: Math.round(dataUrl.length*0.75), at: Date.now() };
  mem.set(key, dataUrl); known.add(key);
  await idbPut(rec);
  try { repo.set('images', key, rec); markSynced(key); } catch {}
  EventBus.publish('images:changed', { key, kind, id });
  return rec;
}
/** Read: memory → IDB → remote ONLY if this device has never had it. */
export async function loadImage(kind, id){
  const key = imgKey(kind, id);
  if(mem.has(key)) return mem.get(key);
  const local = await idbGet(key);
  if(local?.dataUrl){ mem.set(key, local.dataUrl); known.add(key); return local.dataUrl; }
  await loadKnown();
  if(syncedSet().has(key)) return null;      // we uploaded it here once; it's gone → don't re-fetch
  const r = repo.get('images', key);
  if(r?.dataUrl){ mem.set(key, r.dataUrl); known.add(key); idbPut(r).catch(()=>{}); markSynced(key); return r.dataUrl; }
  return null;
}
export async function removeImage(kind, id){
  const key = imgKey(kind, id);
  mem.delete(key); known.delete(key);
  await idbDel(key);
  try { repo.remove('images', key); } catch {}
  EventBus.publish('images:changed', { key, removed: true });
  return true;
}
export async function imageStats(){
  const keys = await idbKeys();
  let bytes = 0;
  for(const k of keys){ const r = await idbGet(k); bytes += r?.bytes || 0; }
  const remote = repo.list('images').length;
  return { count: keys.length, bytes, mb: +(bytes/1048576).toFixed(2), remote, localOnly: keys.length };
}
export async function clearImages(kind = null){
  const keys = await idbKeys();
  let n = 0;
  for(const k of keys){
    if(kind && !String(k).startsWith(kind + '_')) continue;
    mem.delete(k); known.delete(k); await idbDel(k);
    try { repo.remove('images', k); } catch {}
    n++;
  }
  EventBus.publish('images:changed', { cleared: kind||'all' });
  return n;
}
export function externalCandidates(url){
  const s = String(url||'').trim();
  if(!s) return [];
  if(/^(data:|blob:)/i.test(s)) return [s];
  const out = [];
  const m = s.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})/) || s.match(/(?:drive|docs)\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]{10,})/);
  if(m){
    out.push('https://lh3.googleusercontent.com/d/'+m[1]+'=w512');
    out.push('https://drive.google.com/thumbnail?id='+m[1]+'&sz=w512');
    out.push('https://drive.google.com/uc?export=view&id='+m[1]);
  } else {
    const d = s.match(/dropbox\.com\/s\/([a-zA-Z0-9]+)\//);
    if(d) out.push('https://dl.dropboxusercontent.com/s/'+d[1]+'?raw=1');
    let u = s;
    if(/github\.com\/.+\/blob\//i.test(u)) u = u.replace('github.com','raw.githubusercontent.com').replace('/blob/','/');
    if(/^\/\//.test(u)) u = 'https:'+u;
    out.push(u);
  }
  return [...new Set(out)];
}
function tryLoad(url, timeout = 7000){
  return new Promise(res => {
    const i = new Image(); let done = false;
    const fin = ok => { if(done) return; done = true; res(ok && i.naturalWidth > 1 ? url : null); };
    i.onload = () => fin(true); i.onerror = () => fin(false);
    i.referrerPolicy = 'no-referrer'; i.src = url;
    setTimeout(() => fin(false), timeout);
  });
}
export async function resolveExternal(url){
  const raw = String(url||'').trim();
  if(!raw) return null;
  if(/^(data:|blob:)/i.test(raw)) return raw;
  if(urlCache.has(raw)) return urlCache.get(raw);
  if(probing.has(raw)) return probing.get(raw);
  const job = (async () => { for(const c of externalCandidates(raw)){ const ok = await tryLoad(c); if(ok){ urlCache.set(raw, ok); return ok; } } urlCache.set(raw, null); return null; })();
  probing.set(raw, job);
  const out = await job; probing.delete(raw);
  return out;
}
const HUES = ['#7b7bf3','#22c55e','#f59e0b','#3b82f6','#ec4899','#22d3ee','#a78bfa','#f97316'];
export function initialsOf(n){ return String(n||'?').trim().split(/\s+/).slice(0,2).map(w=>w[0]||'').join('') || '?'; }
export function initialAvatar(name, size = 64){
  const t = initialsOf(name);
  let h = 0; for(const c of String(name||'')) h = (h*31 + c.charCodeAt(0)) >>> 0;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${HUES[h%HUES.length]}"/><stop offset="1" stop-color="${HUES[(h>>3)%HUES.length]}"/></linearGradient></defs><rect width="64" height="64" rx="32" fill="url(#g)"/><text x="32" y="41" font-family="Cairo,Tahoma,sans-serif" font-size="24" font-weight="800" fill="#fff" text-anchor="middle">${t.replace(/[<>&]/g,'')}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
export async function personImage(u, { size = 64 } = {}){
  if(!u) return initialAvatar('?', size);
  const kind = u.role === 'teacher' ? 'teacher' : u.role === 'student' ? 'student' : 'staff';
  const l = await loadImage(kind, u.id);
  if(l) return l;
  const raw = String(u.photoUrl||'').trim();
  if(raw){ const ok = await resolveExternal(raw); if(ok) return ok; }
  return initialAvatar(u.name, size);
}
export async function paintImages(root = document){
  const pn = [...root.querySelectorAll('[data-person-img]')].filter(i => !i.dataset.imgDone);
  const ids = [...new Set(pn.map(i => i.dataset.personImg).filter(Boolean))];
  await Promise.all(ids.map(async id => {
    const u = repo.get('users', id);
    const src = u ? await personImage(u) : initialAvatar(id, 64);
    root.querySelectorAll('[data-person-img="'+CSS.escape(String(id))+'"]').forEach(i => { i.src = src; i.dataset.imgDone = '1'; });
  }));
  const kn = [...root.querySelectorAll('[data-img-kind][data-img-id]')].filter(i => !i.dataset.imgDone);
  await Promise.all(kn.map(async i => {
    let src = await loadImage(i.dataset.imgKind, i.dataset.imgId);
    if(!src && i.dataset.imgUrl) src = await resolveExternal(i.dataset.imgUrl);
    if(!src) src = initialAvatar(i.dataset.imgName || i.dataset.imgId, 64);
    i.src = src; i.dataset.imgDone = '1';
  }));
  const logos = [...root.querySelectorAll('[data-brand-logo]')];
  if(logos.length){
    let src = await loadImage('logo','platform');
    if(!src && logos[0].dataset.logoUrl) src = await resolveExternal(logos[0].dataset.logoUrl);
    if(src) logos.forEach(i => { if(i.getAttribute('src') !== src) i.setAttribute('src', src); });
  }
}
let hyd = 0;
function schedule(){ clearTimeout(hyd); hyd = setTimeout(() => { paintImages(document).catch(()=>{}); }, 90); }
export function initImageGuard(){
  if(document.body.dataset.efImgGuard) return;
  document.body.dataset.efImgGuard = '1';
  loadKnown();
  document.addEventListener('error', e => {
    const t = e.target;
    if(!t || t.tagName !== 'IMG' || t.dataset.imgFixed) return;
    t.dataset.imgFixed = '1';
    t.src = initialAvatar(t.dataset.imgName || t.alt || '?', 64);
  }, true);
  try {
    new MutationObserver(ms => {
      for(const m of ms) for(const n of m.addedNodes){
        if(n.nodeType !== 1) continue;
        if(n.matches?.('[data-person-img],[data-brand-logo],[data-img-kind]') || n.querySelector?.('[data-person-img],[data-brand-logo],[data-img-kind]')){ schedule(); return; }
      }
    }).observe(document.body, { childList: true, subtree: true });
  } catch {}
  EventBus.subscribe('images:changed', () => { document.querySelectorAll('[data-img-done]').forEach(n => delete n.dataset.imgDone); schedule(); });
  EventBus.subscribe('users:changed', schedule);
  // remote sync: only clear url cache, never re-fetch images we already hold
  EventBus.subscribe('sync:remote', () => { urlCache.clear(); schedule(); });
  document.addEventListener('ef:section-change', schedule);
  schedule(); setTimeout(schedule, 700);
}
export async function cacheLogoFromUrl(url){
  const ok = await resolveExternal(url);
  if(!ok) throw new Error('الرابط مش بيرجّع صورة — تأكد إنه عام');
  if(/^data:/.test(ok)){ await putDataUrl('logo','platform', ok); return ok; }
  const r = await fetch(ok, { mode:'cors', referrerPolicy:'no-referrer' }).catch(() => null);
  if(!r?.ok) throw new Error('ارفع الصورة من الجهاز بدل الرابط');
  const b = await r.blob();
  const s = await saveImage('logo','platform', new File([b],'logo',{type:b.type||'image/png'}), { max:256, quality:0.9 });
  return s.dataUrl;
}