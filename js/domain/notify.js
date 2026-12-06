// Notifications — targeted notifications are DELETED from storage once read (Firestore load relief).
// A tiny read-receipt is kept so the seen-report still works. Role broadcasts stay until cleared.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { rootPath } from '../core/paths.js';
import * as policy from './notify-policy.js';

export const TYPES = { info: { icon: 'ℹ️' }, success: { icon: '✅' }, warning: { icon: '⚠️' }, danger: { icon: '⛔' }, payment: { icon: '💰' }, attendance: { icon: '📸' }, points: { icon: '✨' }, exam: { icon: '📝' }, store: { icon: '🎁' } };
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const roleOfTarget = n => n.targetRole || (n.targetUserId ? repo.get('users', n.targetUserId)?.role : null);
export function forUser(n, user){ if(!user) return false; if(n.targetUserId) return n.targetUserId === user.id; if(n.targetRole) return n.targetRole === user.role; return true; }
export function isRead(n, uid){ if(n.reads && n.reads[uid]) return true; if(n.targetUserId === uid) return !!n.read; return false; }

export function push(data){
  const role = roleOfTarget(data); const event = data?.meta?.event || '';
  if(event && role && !policy.allowed(event, role)) return null;
  const id = data.id || uid('nt_');
  const doc = { id, targetUserId: data.targetUserId || null, targetRole: data.targetRole || null, title: data.title || 'إشعار', message: data.message || '', type: data.type || 'info', priority: data.priority || 'normal', meta: { event, refId: data?.meta?.refId || null, section: data?.meta?.section || '', url: data?.meta?.url || '', groupId: data?.meta?.groupId || null }, read: false, reads: {}, snoozedUntil: null, at: Date.now() };
  repo.set('notifications', id, doc); EventBus.publish('notify:new', doc); return doc;
}
export function pushToUsers(userIds, data){ const out = []; for(const u of userIds){ const d = push({ ...data, targetUserId: u, targetRole: null }); if(d) out.push(d); } return out; }
export function pushOnce(key, data){ if(!key) return push(data); if(repo.get('notifyDedup', key)) return null; repo.set('notifyDedup', key, { id: key, at: Date.now() }); return push(data); }
export function pushOncePerUser(key, uid2, data){ return pushOnce(key + ':' + uid2, { ...data, targetUserId: uid2 }); }
export function listFor(user, { includeSnoozed = false } = {}){ const now = Date.now(); return repo.list('notifications').filter(n => forUser(n, user) && (includeSnoozed || !n.snoozedUntil || n.snoozedUntil <= now)).sort((a, b) => (b.at || 0) - (a.at || 0)); }
export function unreadCount(user){ return listFor(user).filter(n => !isRead(n, user.id)).length; }
function own(id, user){ const n = repo.get('notifications', id); if(!n) throw new Error('الإشعار مش موجود'); if(user && !forUser(n, user) && !['admin', 'assistant'].includes(user.role)) throw new Error('الإشعار ده مش ليك 🚫'); return n; }
function receipt(n, uid2){
  const id = 'nr_' + n.id + '_' + uid2;
  if(repo.get('notifyReads', id)) return;
  repo.set('notifyReads', id, { id, notifId: n.id, userId: uid2, title: n.title, event: n.meta?.event || '', groupId: n.meta?.groupId || null, section: n.meta?.section || '', at: Date.now() });
}
function dropIfTargeted(n){
  // targeted notification: remove the heavy doc right after it is read
  if(n.targetUserId){ repo.remove('notifications', n.id); return true; }
  return false;
}
export function markRead(id, userId){
  const uid2 = userId || auth.getCurrentUser()?.id;
  const n = own(id, auth.getCurrentUser());
  receipt(n, uid2);
  if(dropIfTargeted(n)){ EventBus.publish('notify:changed', { id, removed: true }); return null; }
  const reads = { ...(n.reads || {}), [uid2]: Date.now() };
  const saved = repo.set('notifications', id, { ...n, reads, read: n.targetUserId === uid2 ? true : n.read });
  EventBus.publish('notify:changed', { id }); return saved;
}
export function markAllRead(user = auth.getCurrentUser()){
  const list = listFor(user, { includeSnoozed: true }).filter(n => !isRead(n, user.id));
  let n = 0;
  for(const item of list){ try { markRead(item.id, user.id); n++; } catch {} }
  return n;
}
export function clearAll(user = auth.getCurrentUser()){ const list = listFor(user, { includeSnoozed: true }); list.forEach(n => repo.remove('notifications', n.id)); EventBus.publish('notify:changed', { cleared: true }); return list.length; }
export function removeOne(id){ own(id, auth.getCurrentUser()); repo.remove('notifications', id); EventBus.publish('notify:changed', { id, removed: true }); return true; }
export function snooze(id, mins = 60){ const n = own(id, auth.getCurrentUser()); const s = repo.set('notifications', id, { ...n, snoozedUntil: Date.now() + Math.max(1, mins) * 60000 }); EventBus.publish('notify:changed', { id, snoozed: true }); return s; }
export function done(id){
  const user = auth.getCurrentUser();
  const n = own(id, user);
  receipt(n, user.id);
  if(dropIfTargeted(n)){ EventBus.publish('notify:changed', { id, removed: true, done: true }); return null; }
  const s = repo.set('notifications', id, { ...n, read: true, reads: { ...(n.reads || {}), [user.id]: Date.now() }, snoozedUntil: null, doneAt: Date.now() });
  EventBus.publish('notify:changed', { id, done: true }); return s;
}
export function getSettings(uid2){ const id = uid2 || auth.getCurrentUser()?.id; if(!id) return { id: null, push: true, sound: true, types: {} }; let s = repo.get('notifySettings', id); if(!s) s = repo.set('notifySettings', id, { id, push: true, sound: true, types: {} }); return s; }
export function saveSettings(uid2, patch){ const id = uid2 || auth.getCurrentUser()?.id; if(!id) throw new Error('لازم تسجّل دخول'); const s = repo.set('notifySettings', id, { ...getSettings(id), ...patch, id }); EventBus.publish('notify:changed', { settings: id }); return s; }
const SECTION_URL = { ledger: 'pages/assistant.html#ledger', attendance: 'pages/assistant.html#attendance', students: 'pages/assistant.html#students', requests: 'pages/assistant.html#requests', store: 'pages/student.html#store', points: 'pages/student.html#home', grades: 'pages/student.html#grades', exams: 'pages/student.html#exams', posts: 'pages/student.html#posts', home: 'index.html' };
export function linkFor(n){ const url = n?.meta?.url; if(url) return /^https?:/i.test(url) ? url : rootPath() + String(url).replace(/^\.?\//, ''); const sec = n?.meta?.section; const role = auth.getCurrentUser()?.role; if(role === 'student' && sec && SECTION_URL[sec]) return rootPath() + 'pages/student.html#' + sec; if(sec && SECTION_URL[sec]) return rootPath() + SECTION_URL[sec]; return rootPath() + 'index.html'; }
export function waText(n){ return [n?.title || '', n?.message || '', linkFor(n)].filter(Boolean).join('\n'); }
export function seenReport({ event = 'payment:reminder', groupId = null } = {}){
  const live = repo.list('notifications').filter(n => n.meta?.event === event && (!groupId || n.meta?.groupId === groupId));
  const receipts = repo.list('notifyReads').filter(r => r.event === event && (!groupId || r.groupId === groupId));
  const byNotif = new Map();
  for(const n of live){
    let recipients = [];
    if(n.targetUserId){ const u = repo.get('users', n.targetUserId); if(u) recipients = [u]; }
    else if(n.targetRole){ recipients = repo.query('users', u => u.role === n.targetRole && u.active !== false); }
    byNotif.set(n.id, { notif: n, rows: recipients.map(u => ({ user: u, seen: !!n.reads?.[u.id], at: n.reads?.[u.id] || null })) });
  }
  for(const r of receipts){
    if(byNotif.has(r.notifId)) { const e = byNotif.get(r.notifId); const row = e.rows.find(x => x.user.id === r.userId); if(row){ row.seen = true; row.at = r.at; } else { const u = repo.get('users', r.userId); if(u) e.rows.push({ user: u, seen: true, at: r.at }); } continue; }
    const u = repo.get('users', r.userId);
    byNotif.set(r.notifId, { notif: { id: r.notifId, title: r.title, at: r.at, meta: { event: r.event, groupId: r.groupId } }, rows: u ? [{ user: u, seen: true, at: r.at }] : [] });
  }
  return [...byNotif.values()].map(e => ({ ...e, seen: e.rows.filter(r => r.seen).length, total: e.rows.length })).sort((a, b) => (b.notif.at || 0) - (a.notif.at || 0));
}