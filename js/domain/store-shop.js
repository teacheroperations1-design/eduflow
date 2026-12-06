// Points store — availablePoints = balance − pending orders. Deduction happens on approval.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import * as points from './points.js';
import * as notify from './notify.js';

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function getStoreConfig(){
  const meta = repo.get('meta', 'platform') || {};
  return { enabled: true, ...(meta.storeConfig || {}) };
}
export function setStoreConfig(patch){
  const user = auth.getCurrentUser();
  requireCap(user, 'storeConfig');
  const meta = repo.get('meta', 'platform') || { id: 'platform' };
  const next = { ...getStoreConfig(), ...patch };
  repo.set('meta', 'platform', { ...meta, storeConfig: next });
  auth.auditLog('store-config', 'platform', patch);
  EventBus.publish('store:changed', { config: true });
  return next;
}

export function listItems(activeOnly = true){
  return repo.list('storeCatalog')
    .filter(i => !activeOnly || i.active !== false)
    .sort((a, b) => (a.pointsCost || 0) - (b.pointsCost || 0));
}
export function saveItem(item){
  const user = auth.getCurrentUser();
  requireCap(user, 'storeItemSave');
  const title = String(item.title || '').trim();
  if(!title) throw new Error('اكتب اسم الهدية');
  const cost = Number(item.pointsCost);
  if(!(cost > 0)) throw new Error('اكتب تكلفة نقاط موجبة');
  const id = item.id || uid('si_');
  const prev = repo.get('storeCatalog', id);
  const doc = {
    ...prev, ...item, id, title,
    icon: item.icon || '🎁', desc: item.desc || '',
    pointsCost: cost, teacherId: item.teacherId || null,
    kind: 'gift', active: item.active ?? prev?.active ?? true
  };
  repo.set('storeCatalog', id, doc);
  EventBus.publish('store:changed', { id });
  return doc;
}
export function removeItem(id){
  const user = auth.getCurrentUser();
  requireCap(user, 'storeItemRemove');
  const pending = repo.query('storeOrders', o => o.itemId === id && o.status === 'pending');
  if(pending.length) throw new Error('في ' + pending.length + ' طلب مستني على الهدية دي — احسمهم الأول 🚫');
  repo.remove('storeCatalog', id);
  EventBus.publish('store:changed', { id, removed: true });
  return true;
}

export function availablePoints(sid){
  const pending = repo.query('storeOrders', o => o.studentId === sid && o.status === 'pending')
    .reduce((s, o) => s + (Number(o.points) || 0), 0);
  return Math.max(0, points.pointsBalance(sid) - pending);
}

export function createOrder(sid, itemId){
  const cfg = getStoreConfig();
  if(cfg.enabled === false) throw new Error('المتجر مقفول دلوقتي 🎁');
  const item = repo.get('storeCatalog', itemId);
  if(!item || item.active === false) throw new Error('الهدية دي مش متاحة');
  const cost = Number(item.pointsCost) || 0;
  if(availablePoints(sid) < cost) throw new Error('رصيدك المتاح مش كافي — محتاج ' + cost + ' نقطة');
  const id = uid('so_');
  const doc = { id, studentId: sid, itemId, title: item.title, points: cost, status: 'pending', at: Date.now() };
  repo.set('storeOrders', id, doc);
  EventBus.publish('store:changed', { order: id });
  notify.push({
    targetRole: 'assistant', title: '🎁 طلب استبدال جديد',
    message: (repo.get('users', sid)?.name || 'طالب') + ' عايز «' + item.title + '» بـ ' + cost + ' نقطة',
    type: 'store', meta: { event: 'store:order', refId: id, section: 'store', url: 'pages/assistant.html#store' }
  });
  return doc;
}

export function listOrders(sid){
  return repo.list('storeOrders')
    .filter(o => !sid || o.studentId === sid)
    .sort((a, b) => (b.at || 0) - (a.at || 0));
}

export function setOrderStatus(id, status){
  const user = auth.getCurrentUser();
  requireCap(user, 'storeOrderResolve');
  const o = repo.get('storeOrders', id);
  if(!o) throw new Error('الطلب مش موجود');
  const allowed = { pending: ['approved', 'rejected'], approved: ['delivered'], delivered: [], rejected: [] };
  if(!(allowed[o.status] || []).includes(status)) throw new Error('مش ينفع تنقل الطلب من ' + o.status + ' لـ ' + status);
  const saved = repo.set('storeOrders', id, { ...o, status, resolvedBy: user.id, resolvedAt: Date.now() });
  auth.auditLog('store-order', id, { status });
  EventBus.publish('store:changed', { order: id, status });
  const msg = { approved: 'اتقبل طلبك 🎉 استلم من الإدارة', delivered: 'اتسلّمت الهدية ✅ مبروك!', rejected: 'طلبك اترفض — النقاط رجعت لرصيدك' }[status];
  notify.push({ targetUserId: o.studentId, title: '🎁 ' + o.title, message: msg, type: status === 'rejected' ? 'warning' : 'success', meta: { event: 'store:resolved', refId: id, section: 'store' } });
  return saved;
}