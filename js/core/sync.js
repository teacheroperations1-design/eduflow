// Sync — Firestore-friendly. Three savings baked in:
// 1) LOCAL_ONLY collections never leave the device (auditLog, dedup, read receipts, logs).
// 2) Coalescing: the same document written 10× in a burst syncs ONCE (last value wins).
// 3) Batched flush every few seconds instead of a write per keystroke.
// Net effect: fewer Firestore writes than before, never more.
import { repo } from './repo.js';
import { EventBus } from './bus.js';

const DB_NAME = 'eduflow_sync', STORE = 'outbox';
const STATE_KEY = 'eduflow_sync_state';
const CHANNEL = 'eduflow_sync_bus';
const FLUSH_MS = 4000;
const BATCH_MAX = 25;
const KEEP = 400;

/** Never synced — device-local by design. */
export const LOCAL_ONLY = new Set([
  'auditLog', 'notifyDedup', 'notifyReads', 'printLog', 'composerLog', 'followUps'
]);
export function isLocalOnly(col){ return LOCAL_ONLY.has(String(col || '')); }

let dbp = null, bc = null, timer = 0, flushing = false, remoteApplying = false;
let listeners = new Set();
const pending = new Map();   // key → op (coalesced)
let state = loadState();

function loadState(){
  try {
    const s = JSON.parse(localStorage.getItem(STATE_KEY) || '{}');
    const day = new Date().toISOString().slice(0, 10);
    if(s.day !== day) return { day, writesToday: 0, savedToday: 0, localOnly: 0, lastWrite: 0, lastSync: 0, peers: 0 };
    return { day, writesToday: 0, savedToday: 0, localOnly: 0, lastWrite: 0, lastSync: 0, peers: 0, ...s };
  } catch { return { day: new Date().toISOString().slice(0, 10), writesToday: 0, savedToday: 0, localOnly: 0, lastWrite: 0, lastSync: 0, peers: 0 }; }
}
function saveState(){ try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch {} }
function db(){
  if(dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if(!('indexedDB' in window)) return rej(new Error('no idb'));
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { const d = r.result; if(!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'opId' }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }).catch(() => null);
  return dbp;
}
async function put(op){ const d = await db(); if(!d) return; return new Promise(r => { try { const t = d.transaction(STORE,'readwrite').objectStore(STORE).put(op); t.onsuccess = () => r(); t.onerror = () => r(); } catch { r(); } }); }
async function del(id){ const d = await db(); if(!d) return; return new Promise(r => { try { const t = d.transaction(STORE,'readwrite').objectStore(STORE).delete(id); t.onsuccess = () => r(); t.onerror = () => r(); } catch { r(); } }); }
async function all(){ const d = await db(); if(!d) return []; return new Promise(r => { try { const t = d.transaction(STORE,'readonly').objectStore(STORE).getAll(); t.onsuccess = () => r(t.result || []); t.onerror = () => r([]); } catch { r([]); } }); }
const notify = () => listeners.forEach(f => { try { f(status()); } catch {} });

export function isOnline(){ return navigator.onLine !== false; }
export function status(){
  const remote = repo.mode !== 'ls' && repo.mode !== 'local';
  return {
    online: isOnline(), remote, mode: repo.mode,
    pending: pending.size, flushing,
    writesToday: state.writesToday, savedToday: state.savedToday, localOnly: state.localOnly,
    lastWrite: state.lastWrite, lastSync: state.lastSync
  };
}
export function onChange(fn){ listeners.add(fn); return () => listeners.delete(fn); }
export async function listOutbox(limit = 60){
  const rows = [...pending.values()];
  const stored = await all();
  const merged = [...rows, ...stored.filter(s => !pending.has(s.col + '::' + s.id))];
  return merged.sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, limit);
}
export async function counts(){
  const rows = await listOutbox(1000);
  const by = {};
  rows.forEach(r => { by[r.col] = (by[r.col] || 0) + 1; });
  return { total: rows.length, by, localOnly: state.localOnly, saved: state.savedToday, writes: state.writesToday };
}
function label(col, id){
  if(col === 'users') return repo.get('users', id)?.name || id;
  if(col === 'groups') return repo.get('groups', id)?.name || id;
  return id;
}
function classify(){
  if(!isOnline()) return 'pending';
  return (repo.mode !== 'ls' && repo.mode !== 'local') ? 'synced' : 'local';
}
/** Queue a write — coalesced by document key. Local-only collections are counted, never queued. */
function queue(col, id, kind){
  const key = col + '::' + id;
  state.lastWrite = Date.now();
  if(isLocalOnly(col)){
    state.localOnly++;
    state.savedToday++;
    saveState(); notify();
    return;
  }
  const existed = pending.has(key);
  if(existed) state.savedToday++;         // a Firestore write we avoided
  else state.writesToday++;
  const op = {
    opId: key, col, id, kind,
    at: Date.now(), state: classify(),
    tries: 0, label: label(col, id),
    coalesced: existed ? 1 : 0
  };
  pending.set(key, op);
  put(op);
  saveState(); notify();
  broadcast({ col, id, kind });
  schedule();
}
function schedule(){
  clearTimeout(timer);
  timer = setTimeout(() => { flush().catch(() => {}); }, FLUSH_MS);
}
function broadcast(msg){
  if(remoteApplying) return;
  try { bc?.postMessage({ ...msg, from: peerId }); } catch {}
}
const peerId = Math.random().toString(36).slice(2, 9);
/** Push the coalesced batch. One pass, capped, then re-schedule if more remain. */
export async function flush({ force = false } = {}){
  if(flushing || !pending.size) return { ok: 0, bad: 0 };
  if(!isOnline() && !force){ notify(); return { ok: 0, bad: 0 }; }
  if(repo.mode === 'ls' || repo.mode === 'local'){
    // local adapter: nothing to push, just mark resolved
    for(const op of pending.values()){ op.state = 'local'; await put(op); }
    const n = pending.size;
    pending.clear();
    state.lastSync = Date.now(); saveState(); notify();
    trim();
    return { ok: n, bad: 0, local: true };
  }
  flushing = true; notify();
  const batch = [...pending.values()].slice(0, BATCH_MAX);
  let ok = 0, bad = 0;
  for(const op of batch){
    try {
      const adapter = repo.adapter;
      if(op.kind === 'del'){
        if(typeof adapter?.remove === 'function') await adapter.remove(op.col, op.id);
      } else {
        const doc = repo.get(op.col, op.id);
        if(doc && typeof adapter?.set === 'function') await adapter.set(op.col, op.id, doc);
      }
      pending.delete(op.opId);
      await del(op.opId);
      ok++;
    } catch(e){
      op.tries = (op.tries || 0) + 1;
      op.state = op.tries > 4 ? 'error' : 'pending';
      op.error = String(e?.message || e).slice(0, 120);
      await put(op);
      bad++;
    }
  }
  state.lastSync = Date.now();
  flushing = false; saveState(); notify();
  if(pending.size) schedule();
  trim();
  return { ok, bad };
}
async function trim(){
  const rows = await all();
  if(rows.length <= KEEP) return;
  const sorted = rows.sort((a, b) => (a.at || 0) - (b.at || 0));
  for(const r of sorted.slice(0, rows.length - KEEP)) await del(r.opId);
}
export async function retryAll(){
  const rows = await all();
  for(const r of rows){ if(r.state === 'error'){ r.state = 'pending'; r.tries = 0; pending.set(r.opId, r); } }
  notify();
  return flush({ force: true });
}
export async function clearResolved(){
  const rows = await all();
  let n = 0;
  for(const r of rows){ if(r.state === 'local' || r.state === 'synced'){ await del(r.opId); n++; } }
  notify();
  return n;
}
export async function exportOutbox(){
  const rows = await listOutbox(2000);
  const json = JSON.stringify({ at: Date.now(), state, rows }, null, 2);
  const u = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = u; a.download = 'eduflow-outbox.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1200);
  return rows.length;
}
/** Install wrappers once. */
export async function initSync(){
  if(repo.__syncWrapped) return status();
  repo.__syncWrapped = true;
  await db();
  const origSet = repo.set.bind(repo);
  const origRemove = repo.remove.bind(repo);
  const origBulk = typeof repo.bulkSet === 'function' ? repo.bulkSet.bind(repo) : null;
  repo.set = function(col, id, doc){
    const out = origSet(col, id, doc);
    try { if(!remoteApplying) queue(col, id, 'set'); } catch {}
    return out;
  };
  repo.remove = function(col, id){
    const out = origRemove(col, id);
    try { if(!remoteApplying) queue(col, id, 'del'); } catch {}
    return out;
  };
  if(origBulk){
    repo.bulkSet = function(col, docs){
      const out = origBulk(col, docs);
      try { if(!remoteApplying) Object.keys(docs || {}).forEach(id => queue(col, id, 'set')); } catch {}
      return out;
    };
  }
  try {
    bc = new BroadcastChannel(CHANNEL);
    bc.onmessage = e => {
      if(!e.data || e.data.from === peerId) return;
      state.peers = (state.peers || 0) + 1; saveState();
      remoteApplying = true;
      setTimeout(() => { remoteApplying = false; }, 400);
      EventBus.publish('sync:remote', e.data);
    };
  } catch {}
  addEventListener('online', () => { notify(); flush().catch(() => {}); });
  addEventListener('offline', notify);
  document.addEventListener('visibilitychange', () => { if(!document.hidden) flush().catch(() => {}); });
  setInterval(() => { if(pending.size && isOnline()) flush().catch(() => {}); }, 45000);
  // restore unfinished ops from a previous session
  const stored = await all();
  for(const r of stored){ if(r.state !== 'local' && r.state !== 'synced') pending.set(r.opId, r); }
  notify();
  if(pending.size) schedule();
  return status();
}
export function localOnlyList(){ return [...LOCAL_ONLY]; }
export function savings(){
  const total = state.writesToday + state.savedToday + state.localOnly;
  return {
    wouldWrite: total,
    actualWrites: state.writesToday,
    saved: state.savedToday + state.localOnly,
    pct: total ? Math.round((state.savedToday + state.localOnly) * 100 / total) : 0,
    localOnly: state.localOnly, coalesced: state.savedToday
  };
}