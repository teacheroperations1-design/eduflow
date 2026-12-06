// Overrides + cancellations + one-off sessions. cancelSessions awaits the ledger square write,
// and works whether the caller awaits it or not (write happens synchronously via cycles import).
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { schedulesOf } from './schedule.js';
import * as notify from './notify.js';

const JS_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
export const todayISO = () => iso(new Date());
export function weekdayOf(date){ return validDate(date) ? JS_DAYS[new Date(date + 'T00:00:00').getDay()] : JS_DAYS[new Date().getDay()]; }
const ovDoc = date => repo.get('dayOverrides', date);
export function listCancelled(date){ return repo.get('cancelledSessions', 'cs_' + date) || null; }
export function cancelledIds(date){ return listCancelled(date)?.groups || []; }
export function isCancelled(date, gid){ return cancelledIds(date).includes(gid); }
export function listExtra(date){ return (ovDoc(date)?.extra) || []; }
export function extraFor(date, gid){ return listExtra(date).filter(e => e.gid === gid); }
export function isExtra(date, gid){ return extraFor(date, gid).length > 0; }
export function plannedTime(g, date){
  if(!g || !validDate(date)) return null;
  const ex = extraFor(date, g.id);
  if(ex.length) return ex[ex.length - 1].time;
  const ov = ovDoc(date);
  if(ov?.times?.[g.id]) return ov.times[g.id];
  return schedulesOf(g).find(s => s.day === weekdayOf(date))?.time || null;
}
export function timeFor(g, date){
  if(!g || !validDate(date)) return null;
  if(isCancelled(date, g.id)) return null;
  return plannedTime(g, date);
}
export function dayStatus(date, gid){
  const cs = listCancelled(date);
  const meta = (cs?.details || {})[gid];
  if(isCancelled(date, gid)){
    if(meta?.kind === 'postponed') return { status: 'postponed', reason: meta.reason || cs?.reason || '', toDate: meta.toDate || null, toTime: meta.toTime || null };
    return { status: 'cancelled', reason: meta?.reason || cs?.reason || '', toDate: null, toTime: null };
  }
  const ex = extraFor(date, gid);
  if(ex.length) return { status: 'extra', reason: ex[ex.length - 1].reason || '', kind: ex[ex.length - 1].kind };
  return { status: 'normal', reason: '' };
}
export function dayRoster(groups, date){
  return (groups || []).map(g => {
    const t = plannedTime(g, date);
    if(!t) return null;
    return { group: g, date, time: t, ...dayStatus(date, g.id) };
  }).filter(Boolean).sort((a, b) => String(a.time).localeCompare(String(b.time)));
}
function saveOv(date, patch){
  const prev = ovDoc(date) || { id: date, date, times: {}, extra: [], swaps: [] };
  const next = { ...prev, ...patch, id: date, date };
  repo.set('dayOverrides', date, next);
  return next;
}
export function setTime(date, gid, time){
  if(!validDate(date)) throw new Error('التاريخ مش صحيح');
  if(!/^\d{2}:\d{2}$/.test(String(time || ''))) throw new Error('الوقت مش صحيح');
  const prev = ovDoc(date) || { id: date, date, times: {}, extra: [] };
  saveOv(date, { times: { ...prev.times, [gid]: time } });
  EventBus.publish('schedule:changed', { date });
  auth.auditLog('schedule-override', gid, { date, time });
  const g = repo.get('groups', gid);
  if(g && date >= todayISO()) notify.pushToUsers(g.studentIds || [], { title: '🗓️ موعد الحصة اتعدّل', message: 'حصة ' + g.name + ' يوم ' + date + ' بقت الساعة ' + time, type: 'warning', priority: 'high', meta: { event: 'schedule:changed', refId: gid, section: 'home' } });
  return true;
}
export function addExtraSession(date, gid, time, reason = '', kind = 'emergency'){
  if(!validDate(date)) throw new Error('التاريخ مش صحيح');
  if(!/^\d{2}:\d{2}$/.test(String(time || ''))) throw new Error('الوقت مش صحيح');
  const g = repo.get('groups', gid); if(!g) throw new Error('المجموعة مش موجودة');
  const prev = ovDoc(date) || { id: date, date, times: {}, extra: [] };
  const extra = [...(prev.extra || []).filter(e => !(e.gid === gid && e.time === time)), { gid, time, reason, kind, by: auth.getCurrentUser()?.id || null, at: Date.now() }];
  saveOv(date, { extra });
  auth.auditLog('extra-session', gid, { date, time, kind });
  EventBus.publish('schedule:changed', { date });
  return true;
}
export function removeExtraSession(date, gid, time){
  const prev = ovDoc(date); if(!prev) return null;
  saveOv(date, { extra: (prev.extra || []).filter(e => !(e.gid === gid && e.time === time)) });
  EventBus.publish('schedule:changed', { date });
  return true;
}
export function swap(date, a, b){
  const gidA = typeof a === 'string' ? a : a?.gid;
  const gidB = typeof b === 'string' ? b : b?.gid;
  const ga = repo.get('groups', gidA), gb = repo.get('groups', gidB);
  if(!ga || !gb) throw new Error('مجموعة مش موجودة');
  const ta = timeFor(ga, date), tb = timeFor(gb, date);
  const prev = ovDoc(date) || { id: date, date, times: {}, extra: [], swaps: [] };
  const times = { ...prev.times };
  if(tb) times[gidA] = tb; else delete times[gidA];
  if(ta) times[gidB] = ta; else delete times[gidB];
  saveOv(date, { times, swaps: [...(prev.swaps || []), { a: gidA, b: gidB, ta, tb, at: Date.now() }] });
  auth.auditLog('schedule-day-swap', gidA, { date, with: gidB });
  EventBus.publish('schedule:changed', { date });
  return { ta, tb };
}
/** Lazily-resolved cycles module (cached after first load). */
let cyclesMod = null;
async function cycles(){ if(!cyclesMod) cyclesMod = await import('./cycles.js'); return cyclesMod; }
export async function cancelSessions(date, gids = [], reason = '', details = {}){
  if(!validDate(date)) throw new Error('التاريخ مش صحيح');
  const ids = [...new Set(gids)].filter(Boolean);
  if(!ids.length) throw new Error('اختار مجموعة واحدة على الأقل');
  const prev = listCancelled(date) || { id: 'cs_' + date, date, groups: [], reason: '', details: {}, at: Date.now() };
  const added = ids.filter(id => !(prev.groups || []).includes(id));
  const nextDetails = { ...(prev.details || {}) };
  for(const id of ids) nextDetails[id] = { reason, ...(details[id] || {}) };
  const next = { ...prev, groups: [...new Set([...(prev.groups || []), ...ids])], reason: reason || prev.reason, details: nextDetails, by: auth.getCurrentUser()?.id || null, at: Date.now() };
  repo.set('cancelledSessions', next.id, next);
  const stamped = [];
  try {
    const c = await cycles();
    for(const gid of ids){
      const d = nextDetails[gid] || {};
      const state = d.kind === 'postponed' ? 'postponed' : 'cancelled';
      const note = d.toDate ? d.toDate + (d.toTime ? ' ' + d.toTime : '') : '';
      try { stamped.push({ gid, ...c.stampDate(gid, date, state, reason, note) }); }
      catch(e){ console.error('[square]', gid, e); }
    }
  } catch(e){ console.error('[cycles-load]', e); }
  auth.auditLog('sessions-cancel', date, { groups: ids.length, reason, stamped: stamped.length });
  EventBus.publish('schedule:changed', { date, cancelled: ids });
  EventBus.publish('cycle:changed', { date, cancelled: ids });
  EventBus.publish('ledger:refresh', { date });
  if(date >= todayISO()) for(const gid of added){
    const g = repo.get('groups', gid); if(!g) continue;
    const d = nextDetails[gid] || {};
    const msg = d.kind === 'postponed'
      ? 'حصة ' + g.name + ' يوم ' + date + ' اتأجلت لـ ' + (d.toDate || '') + ' ' + (d.toTime || '')
      : 'حصة ' + g.name + ' يوم ' + date + ' اتلغت' + (reason ? ' — ' + reason : '');
    notify.pushToUsers(g.studentIds || [], { title: d.kind === 'postponed' ? '📅 الحصة اتأجلت' : '🚫 حصة اتلغت', message: msg, type: 'warning', priority: 'high', meta: { event: 'schedule:changed', refId: gid, section: 'home' } });
  }
  return { ...next, stamped };
}
export async function uncancelSessions(date, gids = []){
  const prev = listCancelled(date);
  if(!prev) return null;
  const rm = new Set(gids);
  const left = (prev.groups || []).filter(id => !rm.has(id));
  const details = { ...(prev.details || {}) };
  let c = null; try { c = await cycles(); } catch {}
  for(const id of gids){ delete details[id]; try { c?.unstampDate(id, date); } catch(e){ console.error('[unsquare]', id, e); } }
  if(left.length) repo.set('cancelledSessions', prev.id, { ...prev, groups: left, details });
  else repo.remove('cancelledSessions', prev.id);
  auth.auditLog('sessions-uncancel', date, { groups: gids.length });
  EventBus.publish('schedule:changed', { date, uncancelled: gids });
  EventBus.publish('cycle:changed', { date });
  EventBus.publish('ledger:refresh', { date });
  return left;
}
export async function clear(date){
  const cs = listCancelled(date);
  let c = null; try { c = await cycles(); } catch {}
  for(const gid of (cs?.groups || [])) { try { c?.unstampDate(gid, date); } catch {} }
  repo.remove('dayOverrides', date);
  repo.remove('cancelledSessions', 'cs_' + date);
  auth.auditLog('schedule-day-clear', date, {});
  EventBus.publish('schedule:changed', { date, cleared: true });
  EventBus.publish('cycle:changed', { date });
  return true;
}
export function plannedInMonth(g, ym){
  if(!g || !/^\d{4}-\d{2}$/.test(String(ym || ''))) return 0;
  const [y, m] = String(ym).split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const slots = schedulesOf(g);
  let count = 0;
  for(let d = 1; d <= days; d++){
    const date = ym + '-' + pad(d);
    if(isCancelled(date, g.id)) continue;
    count += slots.filter(s => s.day === JS_DAYS[new Date(y, m - 1, d).getDay()]).length;
    count += extraFor(date, g.id).length;
  }
  return count;
}
export function heldCount(g, ym){
  if(!g) return 0;
  const doc = repo.get('cycles', g.id);
  let n = 0;
  for(const k in (doc?.months || {})) for(const e of (doc.months[k].events || [])) if(e.d && String(e.d).startsWith(String(ym)) && e.t !== 'cancelled' && e.t !== 'postponed') n++;
  return n;
}