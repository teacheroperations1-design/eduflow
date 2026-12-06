// Points — manualPoints is the canonical ledger. Every grant writes there with a ref (dedupe)
// and respects dailyLimit. Platform settings caps (admin can arbitrate motivation; assistant always can).
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import { studentsOfGroup } from './assignments.js';
import * as notify from './notify.js';

const DEFAULT_RULES = { attendance: 5, eval: 5, interaction: 2, dailyLimit: 50 };
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const dayOf = t => {
  const d = new Date(t || Date.now());
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

export function getRules(){
  const meta = repo.get('meta', 'platform') || {};
  return { ...DEFAULT_RULES, ...(meta.pointsRules || {}) };
}
export function saveRules(patch){
  const user = auth.getCurrentUser();
  requireCap(user, 'platformPointsSettings');
  const meta = repo.get('meta', 'platform') || { id: 'platform' };
  const next = { ...getRules(), ...patch };
  for(const k of ['attendance', 'eval', 'interaction', 'dailyLimit']) next[k] = Math.max(0, Number(next[k]) || 0);
  repo.set('meta', 'platform', { ...meta, pointsRules: next });
  auth.auditLog('points-rules', 'platform', next);
  EventBus.publish('points:added', { rules: true });
  return next;
}

export function pointsBalance(sid){
  const ledger = repo.query('manualPoints', p => p.studentId === sid).reduce((s, p) => s + (Number(p.points) || 0), 0);
  const spent = repo.query('storeOrders', o => o.studentId === sid && ['approved', 'delivered'].includes(o.status))
    .reduce((s, o) => s + (Number(o.points) || 0), 0);
  return Math.max(0, Math.round(ledger - spent));
}
function earnedToday(sid){
  const today = dayOf();
  return repo.query('manualPoints', p => p.studentId === sid && (Number(p.points) || 0) > 0 && dayOf(p.at) === today)
    .reduce((s, p) => s + Number(p.points), 0);
}

export function addManualPoints(sid, pts, reason, by, teacherId = null, ref = null){
  const user = auth.getCurrentUser();
  requireCap(user, 'pointsGrant');
  const student = repo.get('users', sid);
  if(!student) throw new Error('الطالب مش موجود');
  const amount = Number(pts) || 0;
  if(!amount) return { granted: 0, skipped: true, reason: 'zero' };
  if(ref && repo.query('manualPoints', p => p.ref === ref && p.studentId === sid).length)
    return { granted: 0, skipped: true, reason: 'duplicate' };
  let grant = amount;
  if(amount > 0){
    const limit = getRules().dailyLimit;
    if(limit > 0){
      const room = Math.max(0, limit - earnedToday(sid));
      if(room <= 0) return { granted: 0, skipped: true, reason: 'daily-limit' };
      grant = Math.min(amount, room);
    }
  }
  const id = uid('mp_');
  const doc = {
    id, studentId: sid, points: grant, reason: reason || '', by: by || user?.id || null,
    teacherId: teacherId || null, ref: ref || null, at: Date.now()
  };
  repo.set('manualPoints', id, doc);
  auth.auditLog('points', sid, { points: grant, reason, ref });
  EventBus.publish('points:added', doc);
  if(grant > 0){
    notify.push({
      targetUserId: sid, title: '✨ +' + grant + ' نقطة',
      message: reason || 'نقاط جديدة اتضافت لرصيدك',
      type: 'points', meta: { event: 'points:added', refId: id, section: 'points' }
    });
  }
  return { granted: grant, skipped: grant !== amount, reason: grant !== amount ? 'daily-limit-partial' : undefined };
}

export function leaderboard(gids = []){
  const ids = new Set();
  for(const gid of (gids || [])) for(const s of studentsOfGroup(gid)) ids.add(s.id);
  const rows = [...ids].map(id => {
    const student = repo.get('users', id);
    if(!student) return null;
    const ledger = repo.query('manualPoints', p => p.studentId === id);
    const points = ledger.filter(p => p.points > 0).reduce((s, p) => s + Number(p.points), 0);
    return { student, points, balance: pointsBalance(id), streak: Number(student.streaks?.attendance) || 0 };
  }).filter(Boolean);
  return rows.sort((a, b) => b.points - a.points || b.balance - a.balance || a.student.name.localeCompare(b.student.name, 'ar'));
}

/* ---- loot box ---- */
const DEFAULT_LOOT = {
  enabled: true, appearChance: 0.35, cost: 10, openFrom: 16, openTo: 22,
  prizes: [
    { kind: 'points', icon: '✨', label: '5 نقاط', points: 5, weight: 40 },
    { kind: 'points', icon: '🔥', label: '10 نقاط', points: 10, weight: 30 },
    { kind: 'points', icon: '💎', label: '20 نقطة', points: 20, weight: 15 },
    { kind: 'voucher', icon: '🎟️', label: 'خصم 10% على الشهرية', points: 0, weight: 10 },
    { kind: 'points', icon: '👑', label: '50 نقطة!', points: 50, weight: 5 }
  ]
};
export function getLootConfig(){
  const meta = repo.get('meta', 'platform') || {};
  const l = meta.storeConfig?.loot || {};
  return { ...DEFAULT_LOOT, ...l, prizes: (l.prizes?.length ? l.prizes : DEFAULT_LOOT.prizes) };
}
export function saveLootConfig(patch){
  const user = auth.getCurrentUser();
  requireCap(user, 'platformLootSettings');
  const meta = repo.get('meta', 'platform') || { id: 'platform' };
  const next = { ...getLootConfig(), ...patch };
  next.appearChance = Math.min(1, Math.max(0, Number(next.appearChance) || 0));
  next.cost = Math.max(0, Number(next.cost) || 0);
  next.openFrom = Math.min(23, Math.max(0, Number(next.openFrom) || 0));
  next.openTo = Math.min(24, Math.max(1, Number(next.openTo) || 24));
  next.prizes = (next.prizes || []).map(p => ({
    kind: p.kind === 'voucher' ? 'voucher' : 'points',
    icon: p.icon || '🎁', label: p.label || 'جايزة',
    points: Math.max(0, Number(p.points) || 0), weight: Math.max(0, Number(p.weight) || 0)
  }));
  const storeConfig = { ...(meta.storeConfig || {}), loot: next };
  repo.set('meta', 'platform', { ...meta, storeConfig });
  auth.auditLog('loot-config', 'platform', { chance: next.appearChance, cost: next.cost, prizes: next.prizes.length });
  EventBus.publish('store:changed', { loot: true });
  return next;
}
function pickWeighted(prizes){
  const total = prizes.reduce((s, p) => s + (Number(p.weight) || 0), 0);
  if(total <= 0) return prizes[0];
  let r = Math.random() * total;
  for(const p of prizes){ r -= (Number(p.weight) || 0); if(r <= 0) return p; }
  return prizes[prizes.length - 1];
}
export function openLoot(sid){
  const cfg = getLootConfig();
  if(!cfg.enabled) throw new Error('صندوق الحظ مقفول دلوقتي 🎁');
  const h = new Date().getHours();
  if(h < cfg.openFrom || h >= cfg.openTo)
    throw new Error('صندوق الحظ بيفتح من ' + cfg.openFrom + ':00 لـ ' + cfg.openTo + ':00 ⏰');
  const today = dayOf();
  if(repo.query('lootHistory', l => l.studentId === sid && dayOf(l.at) === today).length)
    throw new Error('فتحت صندوق النهاردة بالفعل — بكرة تاني 🎲');
  const bal = pointsBalance(sid);
  if(bal < cfg.cost) throw new Error('محتاج ' + cfg.cost + ' نقطة عشان تفتح الصندوق (رصيدك ' + bal + ')');
  const prize = pickWeighted(cfg.prizes);
  const id = uid('lh_');
  const voucher = prize.kind === 'voucher' ? ('EF-' + Math.random().toString(36).slice(2, 6).toUpperCase()) : null;
  const history = { id, studentId: sid, prize: prize.label, kind: prize.kind, points: Number(prize.points) || 0, voucher, at: Date.now() };
  repo.set('lootHistory', id, history);
  repo.set('manualPoints', 'mp_' + id + '_c', { id: 'mp_' + id + '_c', studentId: sid, points: -cfg.cost, reason: 'فتح صندوق الحظ', by: sid, ref: 'loot-cost:' + id, at: Date.now() });
  if(prize.kind === 'points' && prize.points > 0)
    repo.set('manualPoints', 'mp_' + id + '_p', { id: 'mp_' + id + '_p', studentId: sid, points: Number(prize.points), reason: 'جايزة صندوق الحظ: ' + prize.label, by: sid, ref: 'loot:' + id, at: Date.now() });
  EventBus.publish('points:added', { studentId: sid, loot: id });
  notify.push({ targetUserId: sid, title: prize.icon + ' فتحت الصندوق!', message: 'كسبت: ' + prize.label + (voucher ? ' — كود: ' + voucher : ''), type: 'points', meta: { event: 'points:added', refId: id, section: 'points' } });
  return { prize, history, balance: pointsBalance(sid) };
}