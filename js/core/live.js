// Live bridge — cross-tab + cloud change detection. Captures raw accessors so it can
// never re-enter another wrapper, and never triggers a render storm.
import { EventBus } from './bus.js';

const BUS = 'eduflow_live_bus';
const POLL_MS = 25000;
const WATCH = {
  groups:['groups:changed','assignment:changed'],
  users:['users:changed'],
  enrollments:['assignment:changed','groups:changed'],
  exams:['content:changed'],
  examAttempts:['grades:approved'],
  notifications:['notify:changed'],
  attendance:['attendance:pending','attendance:checkin'],
  checkIns:['attendance:checkin'],
  payments:['payment:recorded','ledger:refresh'],
  cycles:['cycle:changed','ledger:refresh'],
  disputes:['disputes:changed'],
  classPosts:['content:changed'],
  manualPoints:['points:added'],
  storeOrders:['store:changed'],
  meta:['settings:changed'],
  images:['images:changed'],
  centers:['centers:changed'],
  dayOverrides:['schedule:changed'],
  cancelledSessions:['schedule:changed']
};
const peer = Math.random().toString(36).slice(2, 9);
let bc = null, installed = false, pollTimer = 0, raw = null, stamps = {};
let lastLocal = 0, firing = false;
const listeners = new Set();

const sigOf = rows => {
  let max = 0;
  for(const d of rows){
    const t = Number(d?.updatedAt || d?.at || d?.releasedAt || d?.gradedAt || 0);
    if(t > max) max = t;
  }
  return rows.length + ':' + max;
};
function fire(col, extra = {}){
  if(firing) return;
  firing = true;
  try {
    for(const ev of (WATCH[col] || [])){ try { EventBus.publish(ev, { live:true, col, ...extra }); } catch {} }
    listeners.forEach(f => { try { f({ col, ...extra }); } catch {} });
  } finally { setTimeout(() => { firing = false; }, 60); }
}
function broadcast(col, id, kind){
  const msg = { peer, col, id, kind, at: Date.now() };
  try { bc?.postMessage(msg); } catch {}
  try { localStorage.setItem('eduflow_live_ping', JSON.stringify(msg)); } catch {}
}
export function initLive(repo){
  if(installed || !repo) return;
  installed = true;
  raw = { get: repo.get.bind(repo), list: repo.list.bind(repo), set: repo.set.bind(repo), remove: repo.remove.bind(repo) };

  repo.set = function(col, id, doc){
    const out = raw.set(col, id, doc);
    if(WATCH[col]){ lastLocal = Date.now(); broadcast(col, id, 'set'); }
    return out;
  };
  repo.remove = function(col, id){
    const out = raw.remove(col, id);
    if(WATCH[col]){ lastLocal = Date.now(); broadcast(col, id, 'del'); }
    return out;
  };
  const receive = msg => {
    if(!msg || msg.peer === peer || !WATCH[msg.col]) return;
    setTimeout(() => { reseed(msg.col); fire(msg.col, { peer:true, id:msg.id }); }, 140);
  };
  try { bc = new BroadcastChannel(BUS); bc.onmessage = e => receive(e.data); } catch {}
  addEventListener('storage', e => {
    if(e.key === 'eduflow_live_ping' && e.newValue){ try { receive(JSON.parse(e.newValue)); } catch {} }
  });
  for(const col of Object.keys(WATCH)) reseed(col);
  clearInterval(pollTimer);
  pollTimer = setInterval(() => { if(!document.hidden) poll(); }, POLL_MS);
  document.addEventListener('visibilitychange', () => { if(!document.hidden) setTimeout(() => poll(), 400); });
  addEventListener('online', () => poll());
}
function reseed(col){ try { stamps[col] = sigOf(raw.list(col)); } catch { stamps[col] = ''; } }
export function poll(force = false){
  if(!raw) return [];
  if(!force && Date.now() - lastLocal < 1500) return [];
  const changed = [];
  for(const col of Object.keys(WATCH)){
    let rows = [];
    try { rows = raw.list(col); } catch { continue; }
    const sig = sigOf(rows);
    if(stamps[col] !== sig){ stamps[col] = sig; changed.push(col); }
  }
  for(const col of changed) fire(col, { polled:true });
  return changed;
}
export function refreshAll(){
  if(!raw) return;
  for(const col of Object.keys(WATCH)) reseed(col);
  const seen = new Set();
  for(const col of Object.keys(WATCH)) for(const ev of WATCH[col]) if(!seen.has(ev)){ seen.add(ev); try { EventBus.publish(ev, { live:true, forced:true }); } catch {} }
}
export function onLive(fn){ listeners.add(fn); return () => listeners.delete(fn); }
export default initLive;