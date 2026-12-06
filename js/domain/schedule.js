// Schedule — single source of day/time helpers for the whole platform.
// Exports: DAYS · dayAr · todayEn · toMin · hm · fmt12 · durationOf · schedulesOf ·
//          groupColor · applySwap · slotLabel · weekDates
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';

export const DAYS = [
  { en: 'Saturday', ar: 'السبت' },
  { en: 'Sunday', ar: 'الأحد' },
  { en: 'Monday', ar: 'الاثنين' },
  { en: 'Tuesday', ar: 'الثلاثاء' },
  { en: 'Wednesday', ar: 'الأربعاء' },
  { en: 'Thursday', ar: 'الخميس' },
  { en: 'Friday', ar: 'الجمعة' }
];
const JS_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const AR = Object.fromEntries(DAYS.map(d => [d.en, d.ar]));
const HUES = ['#6366f1', '#22d3ee', '#f472b6', '#22c55e', '#f59e0b', '#a78bfa', '#3b82f6', '#f97316', '#14b8a6', '#e879f9'];
const pad = n => String(n).padStart(2, '0');

export function dayAr(en){ return AR[en] || String(en || ''); }
export function todayEn(){ return JS_DAYS[new Date().getDay()]; }
export function toMin(hhmm){
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if(!m) return 0;
  return Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2]));
}
export function hm(min){
  const v = Math.max(0, Math.min(24 * 60 - 1, Math.round(Number(min) || 0)));
  return pad(Math.floor(v / 60)) + ':' + pad(v % 60);
}
export function fmt12(hhmm){
  const t = toMin(hhmm);
  const h24 = Math.floor(t / 60), m = t % 60;
  const suffix = h24 < 12 ? 'ص' : 'م';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return h12 + ':' + pad(m) + ' ' + suffix;
}
export function durationOf(g){ return Number(g?.duration) === 120 ? 120 : 60; }
export function schedulesOf(g){
  if(!g) return [];
  const raw = Array.isArray(g.schedules) ? g.schedules.filter(s => s && s.day && s.time) : [];
  if(raw.length) return raw.map(s => ({ day: s.day, time: s.time }));
  if(g.day && g.time) return [{ day: g.day, time: g.time }];
  return [];
}
export function slotLabel(s){ return dayAr(s?.day) + ' · ' + fmt12(s?.time); }
export function groupColor(gid){
  const s = String(gid || '');
  let h = 0;
  for(let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return HUES[h % HUES.length];
}
export function weekDates(offset = 0){
  const now = new Date();
  now.setDate(now.getDate() + offset * 7);
  const out = [];
  for(let i = 0; i < 7; i++){
    const d = new Date(now);
    d.setDate(d.getDate() - ((d.getDay() + 1) % 7) + i);
    out.push({ day: DAYS[i].en, ar: DAYS[i].ar, date: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) });
  }
  return out;
}
/** Swap two slots between (or inside) groups. Writes directly to repo to avoid a groups↔schedule cycle. */
export function applySwap(gidA, siA, gidB, siB){
  const user = auth.getCurrentUser();
  if(!user) throw new Error('لازم تسجّل دخول الأول');
  const A = repo.get('groups', gidA);
  const B = repo.get('groups', gidB);
  if(!A || !B) throw new Error('المجموعة مش موجودة');
  const sa = schedulesOf(A), sb = schedulesOf(B);
  const a = sa[Number(siA)], b = sb[Number(siB)];
  if(!a || !b) throw new Error('الموعد مش موجود');
  if(user.role === 'assistant'){
    const tid = repo.get('users', user.id)?.teacherId;
    if(A.teacherId !== tid || B.teacherId !== tid) throw new Error('المجموعات برّه نطاق أستاذك 🚫');
  } else if(user.role === 'teacher'){
    if(A.teacherId !== user.id || B.teacherId !== user.id) throw new Error('المجموعات مش بتاعتك 🚫');
  }
  const nextA = sa.map((s, i) => i === Number(siA) ? { day: b.day, time: b.time } : s);
  const nextB = (gidA === gidB ? nextA : sb).map((s, i) => i === Number(siB) ? { day: a.day, time: a.time } : s);
  const same = gidA === gidB;
  const finalA = same ? nextA.map((s, i) => i === Number(siB) ? { day: a.day, time: a.time } : s) : nextA;
  const dup = arr => arr.length === 2 && arr[0].day === arr[1].day && arr[0].time === arr[1].time;
  if(dup(finalA) || (!same && dup(nextB))) throw new Error('التبديل هيخلي الموعدين متطابقين — اختار موعد مختلف');
  const now = Date.now();
  repo.set('groups', gidA, { ...A, schedules: finalA, day: finalA[0].day, time: finalA[0].time, updatedAt: now });
  if(!same) repo.set('groups', gidB, { ...B, schedules: nextB, day: nextB[0].day, time: nextB[0].time, updatedAt: now });
  const id = 'sc_' + now.toString(36) + Math.random().toString(36).slice(2, 6);
  repo.set('scheduleChangeLog', id, {
    id, a: { gid: gidA, si: Number(siA), from: a, to: b }, b: { gid: gidB, si: Number(siB), from: b, to: a },
    by: user.id, byName: user.name, at: now
  });
  try { auth.auditLog('schedule-swap', gidA, { with: gidB }); } catch {}
  EventBus.publish('schedule:changed', { swap: [gidA, gidB] });
  EventBus.publish('groups:changed', { groupId: gidA });
  return { a: repo.get('groups', gidA), b: repo.get('groups', gidB) };
}