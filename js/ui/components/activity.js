// Section activity — in-page "changed" badges that persist after opening a section.
// Migrates the OLD storage shape ({section: timestamp}) to the new one ({section:{last,prev,read}})
// so an existing install never throws.
import { repo } from '../../core/repo.js';

const KEY = 'eduflow_section_seen';
const stamp = d => Number(d?.updatedAt || d?.at || d?.closedAt || d?.resolvedAt || d?.sentAt || 0) || (d?.date ? new Date(d.date + 'T12:00:00').getTime() : 0);
const now = () => Date.now();
let cache = null;

function normalize(raw){
  const out = {};
  if(!raw || typeof raw !== 'object') return out;
  for(const k of Object.keys(raw)){
    const v = raw[k];
    if(typeof v === 'number' && Number.isFinite(v)) out[k] = { last: v, prev: v, read: [] };
    else if(v && typeof v === 'object'){
      const last = Number(v.last) || now();
      const prev = Number(v.prev ?? v.last) || last;
      out[k] = { last, prev, read: Array.isArray(v.read) ? v.read.map(String) : [] };
    }
  }
  return out;
}
function map(){
  if(cache) return cache;
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { raw = {}; }
  cache = normalize(raw);
  // persist the migrated shape once so the old numeric entries are gone for good
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch {}
  return cache;
}
function save(){ try { localStorage.setItem(KEY, JSON.stringify(cache || {})); } catch {} }
function entry(id){
  const m = map();
  if(!m[id] || typeof m[id] !== 'object') m[id] = { last: now(), prev: now(), read: [] };
  if(!Number.isFinite(m[id].last)) m[id].last = now();
  if(!Number.isFinite(m[id].prev)) m[id].prev = m[id].last;
  if(!Array.isArray(m[id].read)) m[id].read = [];
  return m[id];
}
/** Once per real visit: shift last→prev so in-page badges survive re-renders. */
export function enterSection(id){
  const m = map();
  const e = entry(id);
  m[id] = { prev: e.last || now(), last: now(), read: [] };
  save();
  return m[id];
}
export const markSeen = enterSection;
export function changedSince(id){ return entry(id).prev || 0; }
export function seenAt(id){ return entry(id).last; }
export function isRead(id, itemId){ return entry(id).read.includes(String(itemId)); }
export function readItem(id, itemId){
  const e = entry(id);
  const k = String(itemId);
  if(!e.read.includes(k)){ e.read.push(k); save(); }
}
export function isChanged(id, doc){
  if(!doc) return false;
  const docId = doc.id || doc.gid;
  if(docId && isRead(id, docId)) return false;
  return stamp(doc) > changedSince(id);
}
export function badge(id, doc, label = 'جديد'){
  return isChanged(id, doc) ? `<span class="ac-new" title="اتغيّر من آخر زيارة">${label}</span>` : '';
}
export function resetSeen(){ cache = null; try { localStorage.removeItem(KEY); } catch {} }
export function newCount(id, cols = [], { scope = null } = {}){
  if(!cols.length) return 0;
  const since = changedSince(id);
  let n = 0;
  for(const col of cols){
    let rows = [];
    try { rows = repo.list(col); } catch { continue; }
    for(const d of rows){
      if(scope && !scope(d, col)) continue;
      if(stamp(d) > since) n++;
    }
  }
  return n;
}
export function paintBadge(el, n){
  if(!el) return;
  if(n > 0){ el.textContent = n > 99 ? '99+' : String(n); el.style.display = ''; el.classList.add('is-new'); }
  else { el.textContent = ''; el.style.display = 'none'; el.classList.remove('is-new'); }
}
export function ensureCss(){
  if(document.getElementById('acCss')) return;
  const s = document.createElement('style'); s.id = 'acCss';
  s.textContent = `
.ac-new{display:inline-flex;align-items:center;gap:3px;margin-inline-start:6px;padding:1px 8px;border-radius:99px;background:rgba(239,68,68,.16);border:1px solid rgba(239,68,68,.5);color:#f87171;font-size:9.5px;font-weight:800;vertical-align:middle;animation:acPop .3s both;white-space:nowrap}
.ac-new::before{content:"";width:5px;height:5px;border-radius:50%;background:#ef4444;box-shadow:0 0 6px #ef4444;flex:none}
@keyframes acPop{from{opacity:0;transform:scale(.8)}to{opacity:1;transform:none}}
tr.ac-row>td{background:rgba(239,68,68,.05)}
.card.ac-card,.card.ac-changed{border-color:rgba(239,68,68,.4)}
.as-dot.is-new,.ad-dot.is-new{animation:acPulse 1.8s infinite}
@keyframes acPulse{50%{box-shadow:0 0 0 5px rgba(239,68,68,.18)}}
@media (max-width:640px){.ac-new{font-size:9px;padding:1px 6px;margin-inline-start:4px}}`;
  document.head.appendChild(s);
}