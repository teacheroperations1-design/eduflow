// Image engine — compress on device, cache in IndexedDB, sync through the `images` collection.
// Images appear the instant they are saved and the instant a remote sync lands — no refresh.
import { repo } from './repo.js';
import { EventBus } from './bus.js';

const DB_NAME = 'eduflow_images', STORE = 'imgs';
const BUS = 'eduflow_images_bus';
const mem = new Map();          // key → dataUrl (real images only)
const miss = new Map();         // key → { tries, at } (backoff for not-found)
const urlCache = new Map();     // external url → resolved url | null
const probing = new Map();      // external url → Promise
let dbp = null, bc = null, guardOn = false, retryTimer = 0, sweepTimer = 0;

/* ───────────────────────── IndexedDB ───────────────────────── */
function db(){
  if(dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if(!('indexedDB' in window)) return rej(new Error('no idb'));
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { const d = r.result; if(!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath:'key' }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }).catch(() => null);
  return dbp;
}
async function idbGet(k){
  const d = await db(); if(!d) return null;
  return new Promise(r => { try { const t = d.transaction(STORE,'readonly').objectStore(STORE).get(k); t.onsuccess = () => r(t.result||null); t.onerror = () => r(null); } catch { r(null); } });
}
async function idbPut(rec){
  const d = await db(); if(!d) return false;
  return new Promise(r => { try { const t = d.transaction(STORE,'readwrite').objectStore(STORE).put(rec); t.onsuccess = () => r(true); t.onerror = () => r(false); } catch { r(false); } });
}
async function idbDel(k){
  const d = await db(); if(!d) return false;
  return new Promise(r => { try { const t = d.transaction(STORE,'readwrite').objectStore(STORE).delete(k); t.onsuccess = () => r(true); t.onerror = () => r(false); } catch { r(false); } });
}
async function idbKeys(){
  const d = await db(); if(!d) return [];
  return new Promise(r => { try { const t = d.transaction(STORE,'readonly').objectStore(STORE).getAllKeys(); t.onsuccess = () => r(t.result||[]); t.onerror = () => r([]); } catch { r([]); } });
}
export const imgKey = (kind, id) => kind + '_' + String(id || '');

/* ───────────────────────── compression ───────────────────────── */
export async function compressImage(file, { max = 320, quality = 0.82 } = {}){
  if(!file || !/^image\//.test(file.type || '')) throw new Error('اختار ملف صورة');
  if(file.size > 12 * 1024 * 1024) throw new Error('الصورة أكبر من 12 ميجا');
  const bmp = await bitmap(file);
  const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * sc)), h = Math.max(1, Math.round(bmp.height * sc));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.drawImage(bmp, 0, 0, w, h);
  if(bmp.close) bmp.close();
  let dataUrl = c.toDataURL('image/webp', quality);
  if(!/^data:image\/webp/.test(dataUrl)) dataUrl = c.toDataURL('image/jpeg', quality);
  return { dataUrl, w, h, bytes: Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75) };
}
async function bitmap(file){
  if('createImageBitmap' in window){ try { return await createImageBitmap(file); } catch {} }
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file); const i = new Image();
    i.onload = () => { URL.revokeObjectURL(u); res(i); };
    i.onerror = () => { URL.revokeObjectURL(u); rej(new Error('الصورة مش مقروءة')); };
    i.src = u;
  });
}

/* ───────────────────────── save / read / remove ───────────────────────── */
export async function saveImage(kind, id, file, opts = {}){
  const { dataUrl, w, h, bytes } = await compressImage(file, opts);
  if(bytes > 900000) throw new Error('الصورة كبيرة بعد الضغط — جرّب صورة أصغر');
  return commit(kind, id, dataUrl, { w, h, bytes });
}
export async function putDataUrl(kind, id, dataUrl){
  return commit(kind, id, dataUrl, { bytes: Math.round(dataUrl.length * 0.75) });
}
async function commit(kind, id, dataUrl, extra = {}){
  const key = imgKey(kind, id);
  const rec = { id:key, key, kind, refId:String(id||''), dataUrl, ...extra, at:Date.now() };
  mem.set(key, dataUrl);
  miss.delete(key);
  await idbPut(rec);
  try { repo.set('images', key, rec); } catch(e){ console.info('[images] repo write deferred', e?.message); }
  applyToDom(kind, id, dataUrl);          // ← instant, no refresh
  broadcast({ key, kind, id, at:Date.now() });
  EventBus.publish('images:changed', { key, kind, id });
  return { key, dataUrl, w:extra.w, h:extra.h, bytes:extra.bytes, stored:true };
}
/** Read: memory → IndexedDB → repo → live adapter. Never permanently blocked. */
export async function loadImage(kind, id){
  const key = imgKey(kind, id);
  if(mem.has(key)) return mem.get(key);
  const local = await idbGet(key);
  if(local?.dataUrl){ mem.set(key, local.dataUrl); miss.delete(key); return local.dataUrl; }
  const m = miss.get(key);
  if(m && m.tries >= 3 && Date.now() - m.at < 4000) return null;   // short backoff only
  const doc = repo.get('images', key);
  if(doc?.dataUrl){
    mem.set(key, doc.dataUrl); miss.delete(key);
    idbPut(doc).catch(()=>{});
    return doc.dataUrl;
  }
  // not in the local mirror yet — ask the active adapter directly (Firestore/REST)
  try {
    const a = repo.adapter;
    if(a && typeof a.get === 'function'){
      const remote = await a.get('images', key);
      if(remote?.dataUrl){
        mem.set(key, remote.dataUrl); miss.delete(key);
        idbPut(remote).catch(()=>{});
        try { repo.set('images', key, remote); } catch {}
        return remote.dataUrl;
      }
    }
  } catch {}
  miss.set(key, { tries:(m?.tries || 0) + 1, at:Date.now() });
  return null;
}
export async function removeImage(kind, id){
  const key = imgKey(kind, id);
  mem.delete(key); miss.delete(key);
  await idbDel(key);
  try { repo.remove('images', key); } catch {}
  applyToDom(kind, id, null);
  broadcast({ key, kind, id, removed:true, at:Date.now() });
  EventBus.publish('images:changed', { key, kind, id, removed:true });
  return true;
}
export async function imageStats(){
  const keys = await idbKeys();
  let bytes = 0;
  for(const k of keys){ const r = await idbGet(k); bytes += r?.bytes || Math.round((r?.dataUrl?.length || 0) * 0.75); }
  let remote = 0;
  try { remote = repo.list('images').length; } catch {}
  return { count:keys.length, bytes, mb:+(bytes/1048576).toFixed(2), remote, localOnly:keys.length };
}
export async function clearImages(kind = null){
  const keys = await idbKeys();
  let n = 0;
  for(const k of keys){
    if(kind && !String(k).startsWith(kind + '_')) continue;
    mem.delete(k); miss.delete(k); await idbDel(k);
    try { repo.remove('images', k); } catch {}
    n++;
  }
  invalidateDom();
  EventBus.publish('images:changed', { cleared:kind||'all' });
  return n;
}

/* ───────────────────────── external links ───────────────────────── */
export function externalCandidates(url){
  const s = String(url||'').trim();
  if(!s) return [];
  if(/^(data:|blob:)/i.test(s)) return [s];
  const out = [];
  const m = s.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})/)
         || s.match(/(?:drive|docs)\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]{10,})/);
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
  const job = (async () => {
    for(const c of externalCandidates(raw)){ const ok = await tryLoad(c); if(ok){ urlCache.set(raw, ok); return ok; } }
    urlCache.set(raw, null); return null;
  })();
  probing.set(raw, job);
  const out = await job; probing.delete(raw);
  return out;
}

/* ───────────────────────── fallback avatar ───────────────────────── */
const HUES = ['#7c6df2','#22d3ee','#10b981','#f59e0b','#ec4899','#a78bfa','#f97316','#34d399'];
export function initialsOf(n){ return String(n||'?').trim().split(/\s+/).slice(0,2).map(w=>w[0]||'').join('') || '?'; }
export function initialAvatar(name, size = 64){
  const t = initialsOf(name);
  let h = 0; for(const c of String(name||'')) h = (h*31 + c.charCodeAt(0)) >>> 0;
  const c1 = HUES[h % HUES.length], c2 = HUES[(h>>3) % HUES.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="64" height="64" rx="32" fill="url(#g)"/><text x="32" y="41" font-family="Cairo,Tahoma,sans-serif" font-size="24" font-weight="800" fill="#fff" text-anchor="middle">${t.replace(/[<>&]/g,'')}</text></svg>`;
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

/* ───────────────────────── DOM painting ───────────────────────── */
const SEL = '[data-person-img],[data-img-kind][data-img-id],[data-brand-logo]';
const isFallback = src => !src || /^data:image\/svg\+xml/.test(src);

/** Push a freshly saved image into every matching node right now. */
export function applyToDom(kind, id, dataUrl){
  const key = imgKey(kind, id);
  const nodes = document.querySelectorAll(`[data-person-img="${cssEsc(id)}"],[data-img-kind="${cssEsc(kind)}"][data-img-id="${cssEsc(id)}"]`);
  nodes.forEach(n => {
    if(dataUrl){ n.src = dataUrl; n.dataset.imgDone = '1'; n.removeAttribute('data-img-pending'); }
    else {
      const nm = n.dataset.imgName || n.alt || '';
      n.src = initialAvatar(nm, 64);
      n.removeAttribute('data-img-done'); n.dataset.imgPending = '1';
    }
  });
  if(kind === 'logo'){
    document.querySelectorAll('[data-brand-logo]').forEach(n => {
      if(dataUrl){ n.src = dataUrl; n.dataset.imgDone = '1'; }
      else { n.removeAttribute('data-img-done'); n.dataset.imgPending = '1'; }
    });
  }
  return nodes.length;
}
function cssEsc(s){
  const v = String(s ?? '');
  if(window.CSS?.escape) return CSS.escape(v);
  return v.replace(/["\\]/g, '\\$&');
}
/** Paint everything in a root. Fallbacks stay marked pending so they get retried. */
export async function paintImages(root = document){
  const scope = root.querySelectorAll ? root : document;
  const people = [...scope.querySelectorAll('[data-person-img]')];
  const kinds  = [...scope.querySelectorAll('[data-img-kind][data-img-id]')];
  const logos  = [...scope.querySelectorAll('[data-brand-logo]')];

  const ids = [...new Set(people.map(n => n.dataset.personImg).filter(Boolean))];
  await Promise.all(ids.map(async id => {
    const u = repo.get('users', id);
    const kind = u?.role === 'teacher' ? 'teacher' : u?.role === 'student' ? 'student' : 'staff';
    let src = await loadImage(kind, id);
    if(!src && u?.photoUrl) src = await resolveExternal(u.photoUrl);
    const nodes = scope.querySelectorAll(`[data-person-img="${cssEsc(id)}"]`);
    nodes.forEach(n => {
      if(src){ n.src = src; n.dataset.imgDone = '1'; n.removeAttribute('data-img-pending'); }
      else {
        if(isFallback(n.getAttribute('src'))) n.src = initialAvatar(n.dataset.imgName || u?.name || id, 64);
        n.dataset.imgPending = '1'; n.removeAttribute('data-img-done');
      }
    });
  }));

  await Promise.all(kinds.map(async n => {
    if(n.dataset.imgDone === '1') return;
    let src = await loadImage(n.dataset.imgKind, n.dataset.imgId);
    if(!src && n.dataset.imgUrl) src = await resolveExternal(n.dataset.imgUrl);
    if(src){ n.src = src; n.dataset.imgDone = '1'; n.removeAttribute('data-img-pending'); }
    else {
      if(isFallback(n.getAttribute('src'))) n.src = initialAvatar(n.dataset.imgName || n.dataset.imgId, 64);
      n.dataset.imgPending = '1';
    }
  }));

  if(logos.length){
    let src = await loadImage('logo','platform');
    if(!src){
      const raw = logos[0].dataset.logoUrl || readBrandLogo();
      if(raw) src = await resolveExternal(raw);
    }
    logos.forEach(n => {
      if(src){ if(n.getAttribute('src') !== src) n.src = src; n.dataset.imgDone = '1'; n.removeAttribute('data-img-pending'); }
      else n.dataset.imgPending = '1';
    });
  }
}
function readBrandLogo(){
  try { const b = JSON.parse(localStorage.getItem('eduflow_brand')||'{}'); return b.logoUrl || b.logo || ''; } catch { return ''; }
}
/** Clear all done-flags so the next paint re-resolves everything. */
export function invalidateDom(root = document){
  (root.querySelectorAll ? root : document).querySelectorAll(SEL).forEach(n => {
    n.removeAttribute('data-img-done');
    n.dataset.imgPending = '1';
  });
}
let paintTimer = 0;
function schedule(ms = 70){
  clearTimeout(paintTimer);
  paintTimer = setTimeout(() => { paintImages(document).catch(()=>{}); }, ms);
}
/** Retry only the nodes still showing a fallback, with a gentle backoff. */
function startSweep(){
  clearInterval(sweepTimer);
  let round = 0;
  sweepTimer = setInterval(() => {
    const pending = document.querySelectorAll('[data-img-pending]');
    if(!pending.length || round++ > 14){ clearInterval(sweepTimer); sweepTimer = 0; return; }
    miss.clear();                 // allow a fresh remote attempt
    schedule(0);
  }, 3500);
}
function broadcast(msg){ try { bc?.postMessage(msg); } catch {} }

/* ───────────────────────── guard + reactivity ───────────────────────── */
export function initImageGuard(){
  if(guardOn) return;
  guardOn = true;

  // broken <img> → initials, and mark for retry
  document.addEventListener('error', e => {
    const t = e.target;
    if(!t || t.tagName !== 'IMG') return;
    if(t.dataset.imgFixed === '1') return;
    t.dataset.imgFixed = '1';
    t.src = initialAvatar(t.dataset.imgName || t.alt || '?', 64);
    t.dataset.imgPending = '1';
    t.removeAttribute('data-img-done');
    schedule(400);
  }, true);

  // clear the error flag once a real image lands
  document.addEventListener('load', e => {
    const t = e.target;
    if(t && t.tagName === 'IMG' && !isFallback(t.getAttribute('src'))) t.removeAttribute('data-img-fixed');
  }, true);

  // new nodes anywhere → paint
  try {
    new MutationObserver(muts => {
      for(const m of muts){
        for(const n of m.addedNodes){
          if(n.nodeType !== 1) continue;
          if(n.matches?.(SEL) || n.querySelector?.(SEL)){ schedule(); return; }
        }
      }
    }).observe(document.body, { childList:true, subtree:true });
  } catch {}

  // same-tab events
  EventBus.subscribe('images:changed', p => {
    if(p?.kind && p?.id) applyToDom(p.kind, p.id, p.removed ? null : mem.get(imgKey(p.kind, p.id)) || null);
    invalidateDom(); miss.clear(); schedule(0); startSweep();
  });
  EventBus.subscribe('users:changed', () => { schedule(60); });
  EventBus.subscribe('sync:remote', () => { mem.clear(); miss.clear(); urlCache.clear(); invalidateDom(); schedule(0); startSweep(); });
  EventBus.subscribe('settings:changed', () => { mem.delete(imgKey('logo','platform')); invalidateDom(); schedule(0); });
  document.addEventListener('ef:section-change', () => { schedule(40); startSweep(); });
  document.addEventListener('visibilitychange', () => { if(!document.hidden){ miss.clear(); schedule(0); startSweep(); } });
  addEventListener('online', () => { miss.clear(); invalidateDom(); schedule(0); startSweep(); });

  // cross-tab: another tab uploaded an image
  try {
    bc = new BroadcastChannel(BUS);
    bc.onmessage = e => {
      const d = e.data || {};
      if(d.key){ mem.delete(d.key); miss.delete(d.key); }
      if(d.kind && d.id) applyToDom(d.kind, d.id, d.removed ? null : null);
      invalidateDom(); schedule(0); startSweep();
    };
  } catch {}
  // brand mirror written by another page
  addEventListener('storage', e => {
    if(e.key === 'eduflow_brand' || e.key === 'eduflow_logo_ok'){
      mem.delete(imgKey('logo','platform')); urlCache.clear();
      document.querySelectorAll('[data-brand-logo]').forEach(n => { n.removeAttribute('data-img-done'); n.dataset.imgPending = '1'; });
      schedule(0);
    }
  });

  // first paint + settle passes (fonts, repo hydration, late modules)
  schedule(0);
  [120, 400, 900, 1800, 3200].forEach(t => setTimeout(() => { miss.clear(); schedule(0); }, t));
  startSweep();
}

/* ───────────────────────── logo helper ───────────────────────── */
export async function cacheLogoFromUrl(url){
  const ok = await resolveExternal(url);
  if(!ok) throw new Error('الرابط مش بيرجّع صورة — تأكد إنه عام');
  if(/^data:/.test(ok)){ await putDataUrl('logo','platform', ok); return ok; }
  const r = await fetch(ok, { mode:'cors', referrerPolicy:'no-referrer' }).catch(() => null);
  if(!r?.ok) throw new Error('ارفع الصورة من الجهاز بدل الرابط');
  const b = await r.blob();
  const s = await saveImage('logo','platform', new File([b],'logo',{ type:b.type||'image/png' }), { max:256, quality:0.9 });
  return s.dataUrl;
}