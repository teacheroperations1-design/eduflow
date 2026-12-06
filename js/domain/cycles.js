// Cycles — squares engine. stampDate/unstampDate guarantee a dated square in the RIGHT cycle.
// Every legacy export/signature is preserved so ledger-page, squares-strip, ledger-modals,
// attendance-hub, ops and money keep working unchanged.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import { assertGroupScope } from './assignments.js';
import { durationOf, toMin } from './schedule.js';
import { timeFor, isCancelled } from './schedule-overrides.js';
import * as notify from './notify.js';

const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseDay = s => { const t = String(s || '').trim(); if(!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null; const d = new Date(t + 'T00:00:00'); return isNaN(d) ? null : d; };
export function isoToday(){ return iso(new Date()); }
export function cycKey(n){ return 'cycle-' + pad(Math.max(1, Number(n) || 1)); }
export function keyNum(k){ return Math.max(1, parseInt(String(k || '').replace('cycle-', ''), 10) || 1); }
export function nowNum(){ return Date.now(); }
export const SQUARE_STATES = { normal: { label: 'اتأخذت' }, madeup: { label: 'تعويضية' }, cancelled: { label: 'اتلغت' }, postponed: { label: 'اتأجلت' }, emergency: { label: 'طوارئ' }, manual: { label: 'يدوي' } };
const HELD = t => t !== 'cancelled' && t !== 'postponed';
const JS_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const plannedFallback = (g, date) => {
  const ov = repo.get('dayOverrides', date);
  const ex = (ov?.extra || []).filter(e => e.gid === g.id);
  if(ex.length) return ex[ex.length - 1].time;
  if(ov?.times?.[g.id]) return ov.times[g.id];
  const raw = Array.isArray(g?.schedules) ? g.schedules.filter(s => s && s.day && s.time) : [];
  const slots = raw.length ? raw : (g?.day && g?.time ? [{ day: g.day, time: g.time }] : []);
  const wd = JS_DAYS[new Date(date + 'T00:00:00').getDay()];
  return slots.find(s => s.day === wd)?.time || null;
};

export function getMeta(){ let m = repo.get('cycles', 'meta'); if(!m) m = repo.set('cycles', 'meta', { id: 'meta', countingActive: true, countingSince: isoToday() }); return m; }
export function setMeta(patch){
  requireCap(auth.getCurrentUser(), 'ledgerCounting');
  const next = { ...getMeta(), ...patch, id: 'meta' };
  if(next.countingSince && !parseDay(next.countingSince)) throw new Error('تاريخ بداية العدّ مش صحيح');
  repo.set('cycles', 'meta', next);
  logAct('counting-meta', { text: 'تحديث إعدادات العدّ', details: patch });
  EventBus.publish('cycle:changed', { meta: true }); EventBus.publish('ledger:refresh', {});
  return next;
}
export function getGroup(gid){ return repo.get('groups', gid); }
export function setGroupFrozen(gid, frozen, reason = ''){
  const user = auth.getCurrentUser(); requireCap(user, 'groupFreeze'); assertGroupScope(user, gid);
  const g = repo.get('groups', gid); if(!g) throw new Error('المجموعة مش موجودة');
  repo.set('groups', gid, { ...g, frozen: !!frozen, freezeReason: reason || g.freezeReason || '', updatedAt: Date.now() });
  logAct('group-frozen', { groupId: gid, text: (frozen ? 'تجميد' : 'فك تجميد') + ' عدّ المجموعة' });
  EventBus.publish('groups:changed', { groupId: gid }); EventBus.publish('cycle:changed', { groupId: gid });
  return repo.get('groups', gid);
}
const baseRequired = g => Number(g?.sessionsPerMonth) || (durationOf(g) === 120 ? 4 : 8);
const docOf = gid => { const f = repo.get('cycles', gid); return f ? { ...f, months: { ...(f.months || {}) } } : { id: gid, months: {} }; };
const monthOf = (doc, g, k) => doc.months?.[k] || { required: baseRequired(g), events: [] };
const heldOf = m => (m.events || []).filter(e => HELD(e.t)).length;
function openFromDoc(g, doc){ let n = 1, guard = 0; while(doc.months?.[cycKey(n)] && heldOf(monthOf(doc, g, cycKey(n))) >= (Number(monthOf(doc, g, cycKey(n)).required) || baseRequired(g)) && guard < 240){ n++; guard++; } return { n, key: cycKey(n) }; }
export function openRangeOf(g){ return g ? openFromDoc(g, docOf(g.id)) : { n: 1, key: cycKey(1) }; }
export function minOpenCycle(groups = repo.list('groups')){ return groups.length ? Math.min(...groups.map(g => openRangeOf(g).n)) : 1; }
export function groupSessions(gid, k){
  const g = repo.get('groups', gid); const doc = docOf(gid); const key = cycKey(keyNum(k));
  const month = monthOf(doc, g, key);
  const required = Number(month.required) || baseRequired(g);
  const events = [...(month.events || [])].sort((a, b) => String(a.d || '').localeCompare(String(b.d || '')));
  const done = heldOf({ events }); const open = openFromDoc(g, doc);
  return { required, done, remaining: Math.max(0, required - done), complete: done >= required, isPast: keyNum(key) < open.n, warnAt: Number(month.warnAt ?? g?.warnAt) || 4, expected: Number(month.expected ?? g?.expectedStudents) || 0, events, month: { ...month, required, events } };
}
export function squaresView(gid, k){
  const g = repo.get('groups', gid); const sess = groupSessions(gid, k);
  const total = Math.max(sess.required, sess.events.length);
  const used = new Set(sess.events.map(e => e.d).filter(Boolean));
  const upcoming = [];
  if(g){ const d = new Date(); for(let i = 0; i < 140 && upcoming.length < total; i++){ const dd = new Date(d); dd.setDate(d.getDate() + i); const ds = iso(dd); if(used.has(ds) || isCancelled(ds, gid)) continue; if(timeFor(g, ds)) upcoming.push(ds); } }
  const cells = []; let ui = 0;
  for(let i = 0; i < total; i++){
    const e = sess.events[i];
    if(!e){ cells.push({ i, date: upcoming[ui++] || '', state: 'empty', upcoming: true }); continue; }
    cells.push({ i, date: e.d || '', state: e.t || 'normal', reason: e.reason || '', note: e.note || '', extra: i >= sess.required, upcoming: false });
  }
  return { ...sess, cells, total };
}
export function setCycleSettings(gid, k, { warnAt } = {}){
  const user = auth.getCurrentUser(); requireCap(user, 'ledgerSquare'); assertGroupScope(user, gid);
  const g = repo.get('groups', gid); const doc = docOf(gid); const key = cycKey(keyNum(k));
  const m = { ...monthOf(doc, g, key), events: [...(monthOf(doc, g, key).events || [])] };
  if(warnAt !== undefined) m.warnAt = Math.max(0, Number(warnAt) || 0);
  doc.months[key] = m; repo.set('cycles', gid, doc);
  logAct('cycle-settings', { groupId: gid, text: 'إعدادات الدورة ' + key });
  EventBus.publish('cycle:changed', { groupId: gid, key }); EventBus.publish('ledger:refresh', { groupId: gid });
  return m;
}
export function sessionEnded(g, date){
  const today = isoToday();
  if(date < today) return true;
  if(date > today) return false;
  const t = plannedFallback(g, date); if(!t) return false;
  const now = new Date();
  return (now.getHours() * 60 + now.getMinutes()) > toMin(t) + durationOf(g);
}
function scheduledDates(g, from, to){
  const s = parseDay(from), e = parseDay(to); if(!g || !s || !e || s > e) return [];
  const out = []; let guard = 0;
  for(let d = new Date(s); d <= e && guard < 400; d.setDate(d.getDate() + 1), guard++){
    const date = iso(d);
    if(timeFor(g, date) && sessionEnded(g, date)) out.push({ date });
  }
  return out;
}
const hasEvent = (doc, date) => Object.values(doc.months || {}).some(m => (m.events || []).some(e => e.d === date));
export function normalizeCycles(g){
  if(!g || g.frozen) return docOf(g?.id);
  const doc = docOf(g.id); const meta = getMeta(); let changed = false;
  const open = openFromDoc(g, doc);
  if(!doc.months[open.key]){ doc.months[open.key] = { required: baseRequired(g), events: [] }; changed = true; }
  if(meta.countingActive && parseDay(meta.countingSince)){
    for(const { date } of scheduledDates(g, meta.countingSince, isoToday())){
      if(hasEvent(doc, date)) continue;
      const key = openFromDoc(g, doc).key;
      const m = doc.months[key] || (doc.months[key] = { required: baseRequired(g), events: [] });
      m.events = [...(m.events || []), { d: date, t: 'normal' }];
      changed = true;
    }
  }
  if(changed){ repo.set('cycles', g.id, doc); EventBus.publish('cycle:changed', { groupId: g.id, auto: true }); EventBus.publish('ledger:refresh', { groupId: g.id }); }
  return doc;
}
export function pendingSessionDates(g){
  const grp = typeof g === 'string' ? repo.get('groups', g) : g; if(!grp) return [];
  const doc = normalizeCycles(grp); const today = isoToday();
  const att = new Set(repo.query('attendance', a => a.groupId === grp.id && a.status === 'approved').map(a => a.date));
  const out = [];
  for(const k in (doc.months || {})) for(const e of (doc.months[k].events || [])){
    if(!e.d || e.d > today) continue;
    if(!HELD(e.t)) continue;
    if(att.has(e.d)) continue;
    if(!sessionEnded(grp, e.d)) continue;
    out.push({ date: e.d, key: k });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
function mutate(gid, k, fn, action, text){
  const user = auth.getCurrentUser(); requireCap(user, 'ledgerSquare'); assertGroupScope(user, gid);
  const g = repo.get('groups', gid); if(!g) throw new Error('المجموعة مش موجودة');
  const doc = docOf(gid); const key = cycKey(keyNum(k));
  const m = { ...monthOf(doc, g, key), events: [...(monthOf(doc, g, key).events || [])] };
  fn(m, doc, g); doc.months[key] = m; repo.set('cycles', gid, doc);
  logAct(action, { groupId: gid, text });
  EventBus.publish('cycle:changed', { groupId: gid, key }); EventBus.publish('ledger:refresh', { groupId: gid });
  return doc;
}
/* ---------- the guarantee ---------- */
export function cycleForDate(gid, date){
  const g = repo.get('groups', gid); const doc = docOf(gid);
  for(const k of Object.keys(doc.months || {})) if((doc.months[k].events || []).some(e => e.d === date)) return k;
  return openFromDoc(g, doc).key;
}
export function stampDate(gid, date, state = 'cancelled', reason = '', note = ''){
  if(!parseDay(date)) throw new Error('التاريخ مش صحيح');
  if(!SQUARE_STATES[state]) throw new Error('حالة مش صحيحة');
  const g = repo.get('groups', gid); if(!g) throw new Error('المجموعة مش موجودة');
  const user = auth.getCurrentUser(); requireCap(user, 'ledgerSquare'); assertGroupScope(user, gid);
  const doc = docOf(gid); const base = baseRequired(g);
  let fromKey = null, idx = -1;
  for(const k of Object.keys(doc.months || {})){
    const i = (doc.months[k].events || []).findIndex(e => e.d === date);
    if(i >= 0){ fromKey = k; idx = i; break; }
  }
  const targetKey = fromKey || openFromDoc(g, doc).key;
  let movedFrom = null, prev = null;
  if(fromKey && fromKey !== targetKey){
    const fm = { ...monthOf(doc, g, fromKey), events: [...(doc.months[fromKey].events || [])] };
    prev = fm.events[idx]; fm.events.splice(idx, 1);
    if(prev?.t === 'cancelled') fm.required = Math.max(base, (Number(fm.required) || base) - 1);
    doc.months[fromKey] = fm; movedFrom = fromKey;
  }
  const tm = { ...monthOf(doc, g, targetKey), events: [...(doc.months[targetKey].events || [])] };
  const ei = tm.events.findIndex(e => e.d === date);
  const was = ei >= 0 ? tm.events[ei].t : (prev?.t || null);
  const entry = { d: date, t: state, ...(reason ? { reason } : {}), ...(note ? { note } : {}) };
  if(ei >= 0) tm.events[ei] = entry; else tm.events.push(entry);
  if(was !== 'cancelled' && state === 'cancelled') tm.required = (Number(tm.required) || base) + 1;
  if(was === 'cancelled' && state !== 'cancelled') tm.required = Math.max(base, (Number(tm.required) || base) - 1);
  doc.months[targetKey] = tm;
  repo.set('cycles', gid, doc);
  logAct('square-stamp', { groupId: gid, text: SQUARE_STATES[state].label + ' — ' + date + (movedFrom ? ' (اتنقل من ' + movedFrom + ')' : '') });
  EventBus.publish('cycle:changed', { groupId: gid, key: targetKey, date });
  EventBus.publish('ledger:refresh', { groupId: gid, date });
  return { key: targetKey, movedFrom, state, date, required: tm.required };
}
export function unstampDate(gid, date){
  const g = repo.get('groups', gid); if(!g) return false;
  const user = auth.getCurrentUser(); requireCap(user, 'ledgerSquare'); assertGroupScope(user, gid);
  const doc = docOf(gid); const base = baseRequired(g);
  for(const k of Object.keys(doc.months || {})){
    const m = { ...monthOf(doc, g, k), events: [...(doc.months[k].events || [])] };
    const i = m.events.findIndex(e => e.d === date);
    if(i < 0) continue;
    const was = m.events[i].t;
    m.events.splice(i, 1);
    if(was === 'cancelled') m.required = Math.max(base, (Number(m.required) || base) - 1);
    doc.months[k] = m; repo.set('cycles', gid, doc);
    logAct('square-unstamp', { groupId: gid, text: 'شيل مربع ' + date });
    EventBus.publish('cycle:changed', { groupId: gid, key: k, date });
    EventBus.publish('ledger:refresh', { groupId: gid, date });
    return true;
  }
  return false;
}
export function markSessionByDate(gid, date, state, reason = '', note = ''){ return stampDate(gid, date, state, reason, note); }
export function addDatedSquare(gid, k, date, t = 'manual', reason = '', note = ''){
  if(!parseDay(date)) throw new Error('التاريخ مش صحيح');
  return mutate(gid, k, m => { if(m.events.some(e => e.d === date)) throw new Error('في مربع بنفس التاريخ'); m.events.push({ d: date, t, ...(reason ? { reason } : {}), ...(note ? { note } : {}) }); }, 'square-add', 'إضافة مربع ' + date);
}
export function addUndatedSquare(gid, k){ return mutate(gid, k, m => m.events.push({ d: '', t: 'manual' }), 'square-undated', 'إضافة مربع بدون تاريخ'); }
export function cancelSquare(gid, k, date, reason = '', note = ''){
  const r = stampDate(gid, date, 'cancelled', reason, note);
  const g = repo.get('groups', gid);
  if(g && date >= isoToday() && (g.studentIds || []).length) notify.pushToUsers(g.studentIds, { title: '🚫 حصة اتلغت', message: 'حصة ' + g.name + ' يوم ' + date + ' اتلغت' + (reason ? ' — ' + reason : ''), type: 'warning', priority: 'high', meta: { event: 'schedule:changed', refId: gid, section: 'home' } });
  return r;
}
export function uncancelSquare(gid, k, date){ return unstampDate(gid, date); }
export function setSquareState(gid, k, index, { state = 'normal', date = null, reason = '', note = '' } = {}){
  if(!SQUARE_STATES[state]) throw new Error('حالة مش صحيحة');
  const g = repo.get('groups', gid); const doc = docOf(gid);
  const m = doc.months?.[cycKey(keyNum(k))]; const e = m?.events?.[index];
  if(!e) throw new Error('المربع مش موجود');
  const target = date !== null ? (date || e.d) : e.d;
  if(target) return stampDate(gid, target, state, reason, note);
  return mutate(gid, k, mm => {
    const was = mm.events[index].t;
    mm.events[index] = { ...mm.events[index], t: state, ...(reason ? { reason } : {}), ...(note ? { note } : {}) };
    const base = baseRequired(g);
    if(was !== 'cancelled' && state === 'cancelled') mm.required = (Number(mm.required) || base) + 1;
    if(was === 'cancelled' && state !== 'cancelled') mm.required = Math.max(base, (Number(mm.required) || base) - 1);
  }, 'square-state', 'تعديل مربع #' + (index + 1));
}
export function removeDatedSquare(gid, k, date){ return unstampDate(gid, date); }
export function removeSquareAt(gid, k, index){
  return mutate(gid, k, (m, d, g) => { const e = m.events[index]; if(e && e.t === 'cancelled') m.required = Math.max(baseRequired(g), (Number(m.required) || 1) - 1); m.events.splice(index, 1); }, 'square-remove', 'حذف مربع #' + (index + 1));
}
export function carryDec(gid, fromKey){
  const user = auth.getCurrentUser(); requireCap(user, 'ledgerCarry'); assertGroupScope(user, gid);
  const g = repo.get('groups', gid); const doc = docOf(gid); let moved = 0;
  const keys = fromKey ? [cycKey(keyNum(fromKey))] : Object.keys(doc.months || {}).sort();
  for(const k of keys){ const m = doc.months?.[k]; if(!m) continue;
    const req = Number(m.required) || baseRequired(g); const held = (m.events || []).filter(e => HELD(e.t));
    if(held.length <= req) continue;
    const extraDates = new Set(held.slice(req).map(e => e.d));
    const extra = (m.events || []).filter(e => extraDates.has(e.d) && HELD(e.t));
    m.events = (m.events || []).filter(e => !extra.includes(e));
    const nk = cycKey(keyNum(k) + 1); const nm = doc.months[nk] || (doc.months[nk] = { required: baseRequired(g), events: [] });
    nm.events = [...(nm.events || []), ...extra]; moved += extra.length; }
  if(moved){ repo.set('cycles', gid, doc); logAct('carry', { groupId: gid, text: 'ترحيل ' + moved + ' مربع' }); EventBus.publish('cycle:changed', { groupId: gid, carry: moved }); EventBus.publish('ledger:refresh', { groupId: gid }); }
  return moved;
}
export function approveSessionNoAtt(gid, date){
  const user = auth.getCurrentUser(); requireCap(user, 'attendanceApproveNoAtt'); assertGroupScope(user, gid);
  const g = repo.get('groups', gid); if(!g) throw new Error('المجموعة مش موجودة'); if(!parseDay(date)) throw new Error('التاريخ مش صحيح');
  const id = 'att_' + gid + '_' + date;
  repo.set('attendance', id, { id, groupId: gid, groupName: g.name, date, records: [], status: 'approved', source: 'noatt', noAtt: true, approvedBy: user.id, updatedAt: Date.now() });
  stampDate(gid, date, 'normal');
  logAct('session-noatt', { groupId: gid, text: 'اعتماد حصة ' + date + ' بدون رصد' });
  return repo.get('attendance', id);
}
export function logAct(action, details = {}){
  const user = auth.getCurrentUser(); const gid = details.groupId || null; const g = gid ? repo.get('groups', gid) : null;
  const id = 'll_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  repo.set('ledgerLog', id, { id, action, text: details.text || action, amount: Number(details.amount) || 0, groupId: gid, groupName: g?.name || details.groupName || '', by: user?.id || null, byName: user?.name || 'النظام', at: Date.now() });
  return id;
}