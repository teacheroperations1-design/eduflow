// Image engine — crop → compress → IndexedDB → Firestore. Fetches from cloud on demand
// so a photo uploaded by a student appears for admin/assistant without a refresh.
import { repo } from './repo.js';
import { EventBus } from './bus.js';

const DB_NAME = 'eduflow_images', STORE = 'imgs';
const BUS = 'eduflow_images_bus';
const mem = new Map(), miss = new Map(), urlCache = new Map(), probing = new Map();
let dbp = null, bc = null, guardOn = false, sweepTimer = 0, cloudAdapter = null, cloudTried = 0;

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
async function idbGet(k){ const d = await db(); if(!d) return null; return new Promise(r => { try { const t = d.transaction(STORE,'readonly').objectStore(STORE).get(k); t.onsuccess = () => r(t.result||null); t.onerror = () => r(null); } catch { r(null); } }); }
async function idbPut(rec){ const d = await db(); if(!d) return false; return new Promise(r => { try { const t = d.transaction(STORE,'readwrite').objectStore(STORE).put(rec); t.onsuccess = () => r(true); t.onerror = () => r(false); } catch { r(false); } }); }
async function idbDel(k){ const d = await db(); if(!d) return false; return new Promise(r => { try { const t = d.transaction(STORE,'readwrite').objectStore(STORE).delete(k); t.onsuccess = () => r(true); t.onerror = () => r(false); } catch { r(false); } }); }
async function idbKeys(){ const d = await db(); if(!d) return []; return new Promise(r => { try { const t = d.transaction(STORE,'readonly').objectStore(STORE).getAllKeys(); t.onsuccess = () => r(t.result||[]); t.onerror = () => r([]); } catch { r([]); } }); }
export const imgKey = (kind, id) => kind + '_' + String(id || '');

/* ── cloud adapter for on-demand image fetch ── */
async function getCloud(){
  if(cloudAdapter) return cloudAdapter;
  if(Date.now() - cloudTried < 20000) return null;
  cloudTried = Date.now();
  try {
    const m = await import('./cloud.js');
    cloudAdapter = await m.connect();
    return cloudAdapter;
  } catch { return null; }
}

/* ── compression ── */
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

/* ═════════ CROPPER — compact modal, circular guide, drag + zoom ═════════ */
const CROP_CSS = `
.crp{position:fixed;inset:0;z-index:10200;background:rgba(3,5,18,.9);backdrop-filter:blur(10px);
 display:grid;place-items:center;padding:16px;font-family:'Cairo',system-ui,sans-serif;animation:crpIn .25s}
@keyframes crpIn{from{opacity:0}to{opacity:1}}
@keyframes crpPop{0%{transform:scale(.9);opacity:0}62%{transform:scale(1.02)}100%{transform:scale(1);opacity:1}}
.crp-box{width:100%;max-width:340px;background:linear-gradient(158deg,rgba(16,22,65,.98),rgba(8,11,38,.96));
 border:1px solid rgba(146,152,255,.24);border-radius:22px;padding:18px;box-shadow:0 30px 80px rgba(2,4,18,.7);
 animation:crpPop .35s cubic-bezier(.2,.85,.3,1) both;color:#f0f3ff}
.crp-box *{box-sizing:border-box}
.crp-head{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.crp-head b{flex:1;font-size:15px;font-weight:900}
.crp-x{width:30px;height:30px;border-radius:9px;border:1px solid rgba(150,164,190,.2);background:rgba(150,164,190,.1);
 color:#c6cfe8;cursor:pointer;font-size:13px;transition:.16s;flex:none}
.crp-x:hover{background:rgba(239,68,68,.2);border-color:rgba(248,113,113,.45);color:#fca5a5;transform:rotate(90deg)}
.crp-stage{position:relative;width:100%;aspect-ratio:1;border-radius:18px;overflow:hidden;
 background:#05071a;border:1px solid rgba(146,152,255,.2);touch-action:none;cursor:grab}
.crp-stage:active{cursor:grabbing}
.crp-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.crp-mask{position:absolute;inset:0;pointer-events:none}
.crp-hint{position:absolute;bottom:8px;left:0;right:0;text-align:center;font-size:9.5px;font-weight:700;
 color:rgba(255,255,255,.75);pointer-events:none;text-shadow:0 1px 4px rgba(0,0,0,.8)}
.crp-zoom{display:flex;align-items:center;gap:10px;margin-top:13px}
.crp-zoom span{font-size:15px;flex:none;opacity:.7}
.crp-zoom input{flex:1;-webkit-appearance:none;appearance:none;height:5px;border-radius:99px;
 background:rgba(150,164,190,.2);outline:none;cursor:pointer}
.crp-zoom input::-webkit-slider-thumb{-webkit-appearance:none;width:19px;height:19px;border-radius:50%;
 background:linear-gradient(140deg,#a78bfa,#7c6df2);box-shadow:0 3px 10px rgba(92,79,214,.5);cursor:pointer;border:2px solid #fff}
.crp-zoom input::-moz-range-thumb{width:19px;height:19px;border-radius:50%;background:#7c6df2;border:2px solid #fff;cursor:pointer}
.crp-acts{display:flex;gap:8px;margin-top:14px}
.crp-btn{position:relative;overflow:hidden;flex:1;padding:12px;border-radius:12px;border:none;
 background:linear-gradient(135deg,#7c6df2,#5b4fd6);color:#fff;font-family:inherit;font-size:12.5px;font-weight:800;
 cursor:pointer;transition:transform .18s,box-shadow .18s;box-shadow:0 8px 22px rgba(92,79,214,.34)}
.crp-btn:hover{transform:translateY(-2px);box-shadow:0 14px 30px rgba(92,79,214,.48)}
.crp-btn:active{transform:translateY(0) scale(.98)}
.crp-btn.jade{background:linear-gradient(135deg,#34d399,#059669);box-shadow:0 8px 22px rgba(5,150,105,.34)}
.crp-btn.gh{background:rgba(5,7,26,.6);border:1px solid rgba(150,164,190,.2);color:#c6cfe8;box-shadow:none;flex:0 0 auto;min-width:88px}
.crp-btn.gh:hover{border-color:rgba(167,139,250,.5);color:#a78bfa}
.crp-meta{display:flex;justify-content:space-between;font-size:9.5px;color:#8b97ba;font-weight:700;margin-top:9px}
.crp-meta b{font-family:'Poppins',monospace;color:#a78bfa}
@media (max-width:400px){.crp-box{padding:15px;max-width:100%}.crp-btn.gh{min-width:74px}}
`;
function cropCss(){ if(document.getElementById('crpCss')) return; const s=document.createElement('style'); s.id='crpCss'; s.textContent=CROP_CSS; document.head.appendChild(s); }

/** Opens a compact crop modal. Resolves to a square dataUrl, or null if cancelled. */
export async function openCropper(file, { size = 320, quality = 0.86, title = 'قص الصورة' } = {}){
  cropCss();
  const bmp = await bitmap(file);
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'crp';
    wrap.innerHTML = `<div class="crp-box">
      <div class="crp-head"><b>✂️ ${title}</b><button class="crp-x" data-x>✕</button></div>
      <div class="crp-stage" data-stage>
        <canvas data-cv></canvas>
        <svg class="crp-mask" viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs><mask id="crpM"><rect width="100" height="100" fill="#fff"/><circle cx="50" cy="50" r="46" fill="#000"/></mask></defs>
          <rect width="100" height="100" fill="rgba(4,6,26,.62)" mask="url(#crpM)"/>
          <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(255,255,255,.9)" stroke-width=".7"/>
          <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(124,109,242,.9)" stroke-width=".35" stroke-dasharray="2 2"/>
        </svg>
        <div class="crp-hint">اسحب لتحريك الصورة · العجلة أو الشريط للتكبير</div>
      </div>
      <div class="crp-zoom"><span>🔍</span><input type="range" min="100" max="400" value="100" data-zoom><span>🔎</span></div>
      <div class="crp-meta"><span>المقاس النهائي <b>${size}×${size}</b></span><span data-kb>—</span></div>
      <div class="crp-acts"><button class="crp-btn gh" data-x>إلغاء</button><button class="crp-btn jade" data-ok>✅ استخدم الصورة</button></div>
    </div>`;
    document.body.appendChild(wrap);
    const stage = wrap.querySelector('[data-stage]');
    const cv = wrap.querySelector('[data-cv]');
    const ctx = cv.getContext('2d');
    const zoomEl = wrap.querySelector('[data-zoom]');
    const kbEl = wrap.querySelector('[data-kb]');
    let zoom = 1, ox = 0, oy = 0, base = 1, dragging = false, lx = 0, ly = 0, pinch = 0;

    const resize = () => {
      const r = stage.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      base = Math.max(r.width / bmp.width, r.height / bmp.height);
      draw();
    };
    const draw = () => {
      const r = stage.getBoundingClientRect();
      const s = base * zoom;
      const w = bmp.width * s, h = bmp.height * s;
      const maxX = Math.max(0, (w - r.width) / 2), maxY = Math.max(0, (h - r.height) / 2);
      ox = Math.max(-maxX, Math.min(maxX, ox));
      oy = Math.max(-maxY, Math.min(maxY, oy));
      ctx.clearRect(0, 0, r.width, r.height);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, (r.width - w) / 2 + ox, (r.height - h) / 2 + oy, w, h);
    };
    const out = () => {
      const r = stage.getBoundingClientRect();
      const s = base * zoom;
      const w = bmp.width * s, h = bmp.height * s;
      const dx = (r.width - w) / 2 + ox, dy = (r.height - h) / 2 + oy;
      // source rect that maps to the stage viewport
      const sx = (0 - dx) / s, sy = (0 - dy) / s, sw = r.width / s, sh = r.height / s;
      const c = document.createElement('canvas'); c.width = size; c.height = size;
      const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
      x.drawImage(bmp, sx, sy, sw, sh, 0, 0, size, size);
      let d = c.toDataURL('image/webp', quality);
      if(!/^data:image\/webp/.test(d)) d = c.toDataURL('image/jpeg', quality);
      return d;
    };
    const updateKb = () => { try { const d = out(); kbEl.textContent = Math.round((d.length - d.indexOf(',') - 1) * 0.75 / 1024) + ' KB'; } catch {} };
    const finish = val => { try { bmp.close?.(); } catch {} wrap.remove(); removeEventListener('resize', resize); resolve(val); };

    stage.addEventListener('pointerdown', e => { dragging = true; lx = e.clientX; ly = e.clientY; stage.setPointerCapture(e.pointerId); });
    stage.addEventListener('pointermove', e => { if(!dragging) return; ox += e.clientX - lx; oy += e.clientY - ly; lx = e.clientX; ly = e.clientY; draw(); });
    stage.addEventListener('pointerup', e => { dragging = false; try { stage.releasePointerCapture(e.pointerId); } catch {} updateKb(); });
    stage.addEventListener('pointercancel', () => { dragging = false; });
    stage.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.max(1, Math.min(4, zoom * (e.deltaY < 0 ? 1.08 : 0.926))); zoomEl.value = Math.round(zoom * 100); draw(); updateKb(); }, { passive:false });
    zoomEl.addEventListener('input', () => { zoom = Number(zoomEl.value) / 100; draw(); updateKb(); });
    // pinch
    stage.addEventListener('touchstart', e => { if(e.touches.length === 2){ pinch = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); } }, { passive:true });
    stage.addEventListener('touchmove', e => {
      if(e.touches.length !== 2 || !pinch) return;
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      zoom = Math.max(1, Math.min(4, zoom * (d / pinch))); pinch = d;
      zoomEl.value = Math.round(zoom * 100); draw();
    }, { passive:true });
    stage.addEventListener('touchend', () => { pinch = 0; updateKb(); });
    wrap.querySelectorAll('[data-x]').forEach(b => b.onclick = () => finish(null));
    wrap.querySelector('[data-ok]').onclick = () => { try { finish(out()); } catch { finish(null); } };
    wrap.onclick = e => { if(e.target === wrap) finish(null); };
    addEventListener('resize', resize);
    requestAnimationFrame(() => { resize(); updateKb(); });
  });
}

/* ── save / read / remove ── */
export async function saveImage(kind, id, file, opts = {}){
  const { dataUrl, w, h, bytes } = await compressImage(file, opts);
  if(bytes > 900000) throw new Error('الصورة كبيرة بعد الضغط');
  return commit(kind, id, dataUrl, { w, h, bytes });
}
export async function putDataUrl(kind, id, dataUrl){
  return commit(kind, id, dataUrl, { bytes: Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75) });
}
async function commit(kind, id, dataUrl, extra = {}){
  const key = imgKey(kind, id);
  const rec = { id:key, key, kind, refId:String(id||''), dataUrl, ...extra, at:Date.now() };
  mem.set(key, dataUrl); miss.delete(key);
  await idbPut(rec);
  // 1) local store (sync picks it up)  2) direct cloud write for instant cross-device visibility
  try { repo.set('images', key, rec); } catch {}
  getCloud().then(a => { try { a?.set?.('images', key, rec); } catch {} }).catch(()=>{});
  applyToDom(kind, id, dataUrl);
  broadcast({ key, kind, id, at:Date.now() });
  EventBus.publish('images:changed', { key, kind, id });
  return { key, dataUrl, w:extra.w, h:extra.h, bytes:extra.bytes, stored:true };
}
export async function loadImage(kind, id){
  const key = imgKey(kind, id);
  if(mem.has(key)) return mem.get(key);
  const local = await idbGet(key);
  if(local?.dataUrl){ mem.set(key, local.dataUrl); miss.delete(key); return local.dataUrl; }
  const m = miss.get(key);
  if(m && Date.now() - m.at < 2500) return null;
  const doc = repo.get('images', key);
  if(doc?.dataUrl){ mem.set(key, doc.dataUrl); miss.delete(key); idbPut(doc).catch(()=>{}); return doc.dataUrl; }
  // ask the cloud directly — this is what makes a student's photo show up for staff
  try {
    const a = await getCloud();
    const remote = a?.get ? await a.get('images', key) : null;
    if(remote?.dataUrl){
      mem.set(key, remote.dataUrl); miss.delete(key);
      idbPut(remote).catch(()=>{});
      try { repo.set('images', key, remote); } catch {}
      return remote.dataUrl;
    }
  } catch {}
  miss.set(key, { at:Date.now() });
  return null;
}
export async function removeImage(kind, id){
  const key = imgKey(kind, id);
  mem.delete(key); miss.delete(key);
  await idbDel(key);
  try { repo.remove('images', key); } catch {}
  getCloud().then(a => { try { a?.remove?.('images', key); } catch {} }).catch(()=>{});
  applyToDom(kind, id, null);
  broadcast({ key, kind, id, removed:true, at:Date.now() });
  EventBus.publish('images:changed', { key, kind, id, removed:true });
  return true;
}
export async function imageStats(){
  const keys = await idbKeys();
  let bytes = 0;
  for(const k of keys){ const r = await idbGet(k); bytes += r?.bytes || Math.round((r?.dataUrl?.length||0)*0.75); }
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

/* ── external links ── */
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

/* ── fallback avatar ── */
const HUES = ['#7c6df2','#22d3ee','#10b981','#f59e0b','#ec4899','#a78bfa','#f97316','#34d399'];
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

/* ── DOM ── */
const SEL = '[data-person-img],[data-img-kind][data-img-id],[data-brand-logo]';
const isFallback = src => !src || /^data:image\/svg\+xml/.test(src);
function cssEsc(s){ const v = String(s ?? ''); return window.CSS?.escape ? CSS.escape(v) : v.replace(/["\\]/g,'\\$&'); }
export function applyToDom(kind, id, dataUrl){
  const nodes = document.querySelectorAll(`[data-person-img="${cssEsc(id)}"],[data-img-kind="${cssEsc(kind)}"][data-img-id="${cssEsc(id)}"]`);
  nodes.forEach(n => {
    if(dataUrl){ n.src = dataUrl; n.dataset.imgDone = '1'; n.removeAttribute('data-img-pending'); n.removeAttribute('data-img-fixed'); }
    else { n.src = initialAvatar(n.dataset.imgName || n.alt || '', 64); n.removeAttribute('data-img-done'); n.dataset.imgPending = '1'; }
  });
  if(kind === 'logo'){
    document.querySelectorAll('[data-brand-logo]').forEach(n => {
      if(dataUrl){ n.src = dataUrl; n.dataset.imgDone = '1'; }
      else { n.removeAttribute('data-img-done'); n.dataset.imgPending = '1'; }
    });
  }
  return nodes.length;
}
export async function paintImages(root = document){
  const scope = root.querySelectorAll ? root : document;
  const people = [...scope.querySelectorAll('[data-person-img]')];
  const ids = [...new Set(people.map(n => n.dataset.personImg).filter(Boolean))];
  await Promise.all(ids.map(async id => {
    const u = repo.get('users', id);
    const kind = u?.role === 'teacher' ? 'teacher' : u?.role === 'student' ? 'student' : 'staff';
    let src = await loadImage(kind, id);
    if(!src && u?.photoUrl) src = await resolveExternal(u.photoUrl);
    scope.querySelectorAll(`[data-person-img="${cssEsc(id)}"]`).forEach(n => {
      if(src){ n.src = src; n.dataset.imgDone = '1'; n.removeAttribute('data-img-pending'); n.removeAttribute('data-img-fixed'); }
      else { if(isFallback(n.getAttribute('src'))) n.src = initialAvatar(n.dataset.imgName || u?.name || id, 64); n.dataset.imgPending = '1'; n.removeAttribute('data-img-done'); }
    });
  }));
  const kinds = [...scope.querySelectorAll('[data-img-kind][data-img-id]')].filter(n => n.dataset.imgDone !== '1');
  await Promise.all(kinds.map(async n => {
    let src = await loadImage(n.dataset.imgKind, n.dataset.imgId);
    if(!src && n.dataset.imgUrl) src = await resolveExternal(n.dataset.imgUrl);
    if(src){ n.src = src; n.dataset.imgDone = '1'; n.removeAttribute('data-img-pending'); }
    else { if(isFallback(n.getAttribute('src'))) n.src = initialAvatar(n.dataset.imgName || n.dataset.imgId, 64); n.dataset.imgPending = '1'; }
  }));
  const logos = [...scope.querySelectorAll('[data-brand-logo]')];
  if(logos.length){
    let src = await loadImage('logo','platform');
    if(!src){ const raw = logos[0].dataset.logoUrl || readBrandLogo(); if(raw) src = await resolveExternal(raw); }
    logos.forEach(n => {
      if(src){ if(n.getAttribute('src') !== src) n.src = src; n.dataset.imgDone = '1'; n.removeAttribute('data-img-pending'); }
      else n.dataset.imgPending = '1';
    });
  }
}
function readBrandLogo(){ try { const b = JSON.parse(localStorage.getItem('eduflow_brand')||'{}'); return b.logoUrl || b.logo || ''; } catch { return ''; } }
export function invalidateDom(root = document){
  (root.querySelectorAll ? root : document).querySelectorAll(SEL).forEach(n => { n.removeAttribute('data-img-done'); n.dataset.imgPending = '1'; });
}
let paintTimer = 0;
function schedule(ms = 70){ clearTimeout(paintTimer); paintTimer = setTimeout(() => { paintImages(document).catch(()=>{}); }, ms); }
function startSweep(){
  clearInterval(sweepTimer);
  let round = 0;
  sweepTimer = setInterval(() => {
    const pending = document.querySelectorAll('[data-img-pending]');
    if(!pending.length || round++ > 40){ clearInterval(sweepTimer); sweepTimer = 0; return; }
    miss.clear(); cloudAdapter = null; cloudTried = 0;
    schedule(0);
  }, 3000);
}
function broadcast(msg){ try { bc?.postMessage(msg); } catch {} }

export function initImageGuard(){
  if(guardOn) return;
  guardOn = true;
  document.addEventListener('error', e => {
    const t = e.target;
    if(!t || t.tagName !== 'IMG' || t.dataset.imgFixed === '1') return;
    t.dataset.imgFixed = '1';
    t.src = initialAvatar(t.dataset.imgName || t.alt || '?', 64);
    t.dataset.imgPending = '1'; t.removeAttribute('data-img-done');
    schedule(500);
  }, true);
  document.addEventListener('load', e => {
    const t = e.target;
    if(t && t.tagName === 'IMG' && !isFallback(t.getAttribute('src'))) t.removeAttribute('data-img-fixed');
  }, true);
  try {
    new MutationObserver(ms => {
      for(const m of ms) for(const n of m.addedNodes){
        if(n.nodeType !== 1) continue;
        if(n.matches?.(SEL) || n.querySelector?.(SEL)){ schedule(); return; }
      }
    }).observe(document.body, { childList:true, subtree:true });
  } catch {}
  EventBus.subscribe('images:changed', p => {
    if(p?.kind && p?.id) applyToDom(p.kind, p.id, p.removed ? null : mem.get(imgKey(p.kind, p.id)) || null);
    invalidateDom(); miss.clear(); schedule(0); startSweep();
  });
  EventBus.subscribe('users:changed', () => schedule(60));
  EventBus.subscribe('sync:remote', () => { miss.clear(); cloudAdapter = null; cloudTried = 0; urlCache.clear(); invalidateDom(); schedule(0); startSweep(); });
  EventBus.subscribe('settings:changed', () => { mem.delete(imgKey('logo','platform')); invalidateDom(); schedule(0); });
  document.addEventListener('ef:section-change', () => { schedule(40); startSweep(); });
  document.addEventListener('visibilitychange', () => { if(!document.hidden){ miss.clear(); cloudAdapter = null; cloudTried = 0; schedule(0); startSweep(); } });
  addEventListener('online', () => { miss.clear(); cloudAdapter = null; cloudTried = 0; invalidateDom(); schedule(0); startSweep(); });
  try {
    bc = new BroadcastChannel(BUS);
    bc.onmessage = e => {
      const d = e.data || {};
      if(d.key){ mem.delete(d.key); miss.delete(d.key); }
      cloudAdapter = null; cloudTried = 0;
      invalidateDom(); schedule(0); startSweep();
    };
  } catch {}
  addEventListener('storage', e => {
    if(e.key === 'eduflow_brand' || e.key === 'eduflow_logo_ok'){
      mem.delete(imgKey('logo','platform')); urlCache.clear();
      document.querySelectorAll('[data-brand-logo]').forEach(n => { n.removeAttribute('data-img-done'); n.dataset.imgPending = '1'; });
      schedule(0);
    }
  });
  schedule(0);
  [150, 500, 1200, 2500, 5000].forEach(t => setTimeout(() => { miss.clear(); schedule(0); }, t));
  startSweep();
}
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