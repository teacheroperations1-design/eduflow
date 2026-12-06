// Web Push via sw.js — VAPID optional from meta.platform.pushVapidKey.
// Without a VAPID key: local-notification mode (test/display still work via showNotification).
// display() only fires when document.hidden. Subscriptions saved in pushSubs.
import { repo } from './repo.js';
import { EventBus } from './bus.js';
import { rootPath, assetUrl } from './paths.js';

let _sub = null, _local = false, _msgBound = false;

async function getReg(){
  if(!('serviceWorker' in navigator)) return null;
  try {
    let r = await navigator.serviceWorker.getRegistration();
    if(!r) r = await navigator.serviceWorker.register(rootPath() + 'sw.js');
    return r;
  } catch { return null; }
}
function settingsFor(user){
  let s = repo.get('notifySettings', user.id);
  if(!s) s = repo.set('notifySettings', user.id, { id: user.id, push: true, sound: true, types: {} });
  return s;
}
function urlBase64ToUint8Array(base64){
  const padding = '='.repeat((4 - base64.length % 4) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}

export async function init(user){
  if(!user) return status();
  settingsFor(user);
  if(!_msgBound && 'serviceWorker' in navigator){
    _msgBound = true;
    navigator.serviceWorker.addEventListener('message', e => {
      const d = e.data || {};
      if(d.type === 'EF_NOTIFY_SNOOZE' && d.id){
        const n = repo.get('notifications', d.id);
        if(n){
          repo.set('notifications', n.id, { ...n, snoozedUntil: Date.now() + (d.mins || 60) * 60000 });
          EventBus.publish('notify:changed', { id: n.id, snoozed: true });
        }
      }
    });
  }
  const reg = await getReg();
  if(reg && 'PushManager' in window){
    try {
      _sub = await reg.pushManager.getSubscription();
      const saved = repo.get('pushSubs', user.id);
      _local = !!(saved && saved.local);
    } catch { _sub = null; }
  }
  return status();
}

export async function enable(user){
  if(!('Notification' in window) || !('serviceWorker' in navigator))
    throw new Error('المتصفح ده مش بيدعم الإشعارات 😕');
  const perm = await Notification.requestPermission();
  if(perm !== 'granted') throw new Error('لازم تسمح بالإشعارات من المتصفح الأول 🔔');
  const reg = await getReg();
  if(!reg) throw new Error('الـ Service Worker مش شغال — حدّث الصفحة وجرب تاني');
  settingsFor(user);
  const meta = repo.get('meta', 'platform') || {};
  const vapid = meta.pushVapidKey || meta.vapidPublicKey || '';
  if(vapid && 'PushManager' in window){
    try {
      _sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapid) });
      _local = false;
      repo.set('pushSubs', user.id, { id: user.id, userId: user.id, sub: _sub.toJSON(), local: false, at: Date.now() });
    } catch(e){
      console.warn('[push] subscribe failed → local mode', e);
      _local = true;
      repo.set('pushSubs', user.id, { id: user.id, userId: user.id, sub: null, local: true, at: Date.now() });
    }
  } else {
    _local = true; // no VAPID configured → local notifications only
    repo.set('pushSubs', user.id, { id: user.id, userId: user.id, sub: null, local: true, at: Date.now() });
  }
  repo.set('notifySettings', user.id, { ...settingsFor(user), push: true });
  return status();
}

export async function test(user){
  if(!('Notification' in window) || Notification.permission !== 'granted')
    throw new Error('فعّل إذن الإشعارات الأول 🔔');
  const reg = await getReg();
  if(!reg) throw new Error('الـ Service Worker مش شغال');
  const icon = new URL(assetUrl('icon.svg'), location.href).href;
  await reg.showNotification('EduFlow 🔔', {
    body: 'دي إشعار تجريبي — كل حاجة شغالة ✅',
    dir: 'rtl', lang: 'ar', icon, badge: icon,
    tag: 'ef-test', renotify: true,
    data: { url: 'index.html', id: null },
    actions: [{ action: 'open', title: 'افتح' }]
  });
  return true;
}

export async function display(n, settings){
  if(!document.hidden) return false;
  if(!('Notification' in window) || Notification.permission !== 'granted') return false;
  if(settings && settings.push === false) return false;
  const reg = await getReg();
  if(!reg) return false;
  const url = n?.meta?.url || n?.url || 'index.html';
  const icon = new URL(assetUrl('icon.svg'), location.href).href;
  try {
    await reg.showNotification(n?.title || 'EduFlow', {
      body: n?.message || n?.body || '',
      dir: 'rtl', lang: 'ar', icon, badge: icon,
      tag: n?.id || ('ef-' + Date.now()), renotify: true,
      data: { url, id: n?.id || null },
      actions: [{ action: 'open', title: 'افتح' }, { action: 'later', title: 'لاحقاً' }]
    });
    return true;
  } catch { return false; }
}

export function status(){
  return {
    supported: 'serviceWorker' in navigator && 'Notification' in window,
    pushSupported: 'PushManager' in window,
    permission: 'Notification' in window ? Notification.permission : 'unsupported',
    subscribed: !!_sub,
    local: _local
  };
}

export async function disable(user){
  try { if(_sub) await _sub.unsubscribe(); } catch {}
  _sub = null; _local = false;
  repo.remove('pushSubs', user.id);
  repo.set('notifySettings', user.id, { ...settingsFor(user), push: false });
  return status();
}