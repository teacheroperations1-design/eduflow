// System health — storage stats, rolling backups, and SELECTIVE purge by collection.
// auditLog stays device-local; it only reaches Firestore when explicitly pushed.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';

const BK_KEY = 'eduflow_auto_backups';
const BK_META = 'eduflow_backup_meta';
const MAX_BACKUPS = 3;
const DAY = 86400000;
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const adminOnly = () => { const u = auth.getCurrentUser(); if(u?.role !== 'admin') throw new Error('للأدمن بس 🚫'); return u; };

/* ---------------- storage ---------------- */
export function collectionStats(){
  const out = []; let total = 0, bytes = 0;
  const cols = new Set();
  try { Object.keys(repo.dump()).forEach(c => cols.add(c)); } catch {}
  for(const col of cols){
    let rows = [];
    try { rows = repo.list(col); } catch { continue; }
    let size = 0;
    for(const d of rows){ try { size += JSON.stringify(d).length; } catch {} }
    total += rows.length; bytes += size;
    out.push({ col, count: rows.length, bytes, kb: Math.round(size / 1024) });
  }
  return { rows: out.sort((a, b) => b.bytes - a.bytes), total, bytes, kb: Math.round(bytes / 1024), mb: +(bytes / 1048576).toFixed(2) };
}
export async function quota(){
  let usage = 0, q = 0;
  try { if(navigator.storage?.estimate){ const e = await navigator.storage.estimate(); usage = e.usage || 0; q = e.quota || 0; } } catch {}
  const stats = collectionStats();
  if(!usage) usage = stats.bytes;
  const pct = q ? Math.round(usage * 100 / q) : 0;
  return { usage, quota: q, pct, warn: pct >= 80, near: pct >= 60, mbUsage: +(usage / 1048576).toFixed(1), mbQuota: q ? +(q / 1048576).toFixed(0) : 0, mode: repo.mode, stats };
}

/* ---------------- purge catalogue ---------------- */
export const PURGE_GROUPS = [
  { id: 'dedup', label: '🔁 منع تكرار الإشعارات', cols: ['notifyDedup'], risk: 'low', local: true, desc: 'مفاتيح بتمنع إرسال نفس الإشعار مرتين — بتكبر بسرعة ومحدش محتاج القديم' },
  { id: 'reads', label: '👁️ إيصالات القراءة', cols: ['notifyReads'], risk: 'low', local: true, desc: 'مين قرأ أنهي إشعار — القديمة مالهاش قيمة' },
  { id: 'audit', label: '🧾 سجل التدقيق', cols: ['auditLog'], risk: 'medium', local: true, desc: 'كل عملية حصلت في المنصة — محلي على الجهاز' },
  { id: 'notif', label: '🔔 الإشعارات المقروءة', cols: ['notifications'], risk: 'low', local: false, desc: 'اللي اتقرت أو اتعملها «تم» بس', onlyRead: true },
  { id: 'logs', label: '📋 سجلات الطباعة والواتساب', cols: ['printLog', 'composerLog'], risk: 'low', local: true, desc: 'سجل مين طبع كارنيه ومين بعت رسالة' },
  { id: 'push', label: '📡 اشتراكات الإشعارات', cols: ['pushSubs'], risk: 'medium', local: false, desc: 'أجهزة مشتركة في إشعارات المتصفح' },
  { id: 'sso', label: '🛰️ تسليمات الدخول الموحّد', cols: ['ssoHandoffs'], risk: 'low', local: false, desc: 'روابط منتهية أو مستخدمة', onlyExpired: true },
  { id: 'followups', label: '📝 متابعات مقفولة', cols: ['followUps'], risk: 'low', local: true, desc: 'المتابعات اللي اتعملها «تم»', onlyDone: true },
  { id: 'schedule', label: '🗓️ استثناءات الجدول القديمة', cols: ['dayOverrides', 'cancelledSessions'], risk: 'high', local: false, desc: 'تأجيلات وإلغاءات أيام عدّت' },
  { id: 'checkins', label: '📸 تشيك-إن قديم', cols: ['checkIns'], risk: 'high', local: false, desc: 'الحضور الذاتي — الحضور المعتمد يفضل في attendance' },
  { id: 'ledgerlog', label: '📒 سجل حركات الدفتر', cols: ['ledgerLog'], risk: 'high', local: false, desc: 'سجل الحركات — الدفعات نفسها مش بتتلمس' }
];
const stampOf = d => Number(d?.at || d?.updatedAt || d?.createdAt || 0) || (d?.date ? new Date(d.date + 'T12:00:00').getTime() : 0);
export function purgePreview(days = 30){
  const cut = Date.now() - days * DAY;
  const now = Date.now();
  return PURGE_GROUPS.map(g => {
    let count = 0, bytes = 0;
    for(const col of g.cols){
      let rows = [];
      try { rows = repo.list(col); } catch { continue; }
      for(const d of rows){
        if(g.onlyRead && !(d.read || d.doneAt)) continue;
        if(g.onlyExpired && !(d.used || now > (d.exp || 0))) continue;
        if(g.onlyDone && d.status !== 'done') continue;
        const t = stampOf(d);
        if(t && t >= cut) continue;
        count++;
        try { bytes += JSON.stringify(d).length; } catch {}
      }
    }
    return { ...g, count, kb: Math.round(bytes / 1024) };
  });
}
/** Selective purge. Never touches money or academic records. */
export function purgeSelected(ids, { days = 30, confirm } = {}){
  adminOnly();
  if(String(confirm || '').trim() !== 'امسح') throw new Error('اكتب «امسح» للتأكيد');
  if(!ids?.length) throw new Error('اختار حاجة واحدة على الأقل');
  const cut = Date.now() - days * DAY;
  const now = Date.now();
  const plan = purgePreview(days).filter(g => ids.includes(g.id));
  let removed = 0, bytes = 0;
  const detail = [];
  for(const g of plan){
    let n = 0;
    for(const col of g.cols){
      let rows = [];
      try { rows = repo.list(col); } catch { continue; }
      for(const d of rows){
        if(g.onlyRead && !(d.read || d.doneAt)) continue;
        if(g.onlyExpired && !(d.used || now > (d.exp || 0))) continue;
        if(g.onlyDone && d.status !== 'done') continue;
        const t = stampOf(d);
        if(t && t >= cut) continue;
        try { bytes += JSON.stringify(d).length; } catch {}
        repo.remove(col, d.id); n++; removed++;
      }
    }
    detail.push({ id: g.id, label: g.label, n });
  }
  try { makeBackup('before-purge'); } catch {}
  try { auth.auditLog('purge-selected', 'platform', { ids, days, removed }); } catch {}
  for(const ev of ['notify:changed', 'settings:changed', 'ledger:refresh']) EventBus.publish(ev, { purged: removed });
  return { removed, kb: Math.round(bytes / 1024), detail };
}
/** Legacy one-shot purge kept for older callers. */
export function purgeStale({ dedupDays = 30, auditDays = 180, notifyDays = 60 } = {}){
  adminOnly();
  const cut = d => Date.now() - d * DAY;
  let dedup = 0, audit = 0, notif = 0;
  for(const d of repo.list('notifyDedup')) if((d.at || 0) < cut(dedupDays)){ repo.remove('notifyDedup', d.id); dedup++; }
  for(const d of repo.list('auditLog')) if((d.at || 0) < cut(auditDays)){ repo.remove('auditLog', d.id); audit++; }
  for(const d of repo.list('notifications')) if((d.at || 0) < cut(notifyDays) && (d.read || d.doneAt)){ repo.remove('notifications', d.id); notif++; }
  EventBus.publish('notify:changed', { purged: true });
  return { dedup, audit, notif, total: dedup + audit + notif };
}

/* ---------------- backups ---------------- */
export function backupMeta(){ try { return JSON.parse(localStorage.getItem(BK_META) || '{}'); } catch { return {}; } }
function setMeta(p){ try { localStorage.setItem(BK_META, JSON.stringify({ ...backupMeta(), ...p })); } catch {} }
export function listBackups(){
  try {
    const arr = JSON.parse(localStorage.getItem(BK_KEY) || '[]');
    return Array.isArray(arr) ? arr.map(b => ({ id: b.id, at: b.at, reason: b.reason, docs: b.docs, kb: b.kb })) : [];
  } catch { return []; }
}
export function makeBackup(reason = 'auto'){
  let dump;
  try { dump = repo.dump(); } catch(e){ throw new Error('فشل قراءة البيانات: ' + e.message); }
  const json = JSON.stringify(dump);
  const docs = Object.values(dump).reduce((s, m) => s + Object.keys(m || {}).length, 0);
  const entry = { id: uid('bk_'), at: Date.now(), reason, docs, kb: Math.round(json.length / 1024), json };
  let arr = [];
  try { arr = JSON.parse(localStorage.getItem(BK_KEY) || '[]'); } catch {}
  arr = [entry, ...(Array.isArray(arr) ? arr : [])].slice(0, MAX_BACKUPS);
  try { localStorage.setItem(BK_KEY, JSON.stringify(arr)); setMeta({ lastAutoBackup: entry.at, lastDocs: docs }); }
  catch {
    try { localStorage.setItem(BK_KEY, JSON.stringify([entry])); setMeta({ lastAutoBackup: entry.at, lastDocs: docs }); }
    catch { throw new Error('مساحة التخزين مش كافية — نزّل النسخة كملف'); }
  }
  try { auth.auditLog('backup', 'platform', { reason, docs }); } catch {}
  return { id: entry.id, at: entry.at, reason, docs, kb: entry.kb };
}
export function getBackup(id){ try { return (JSON.parse(localStorage.getItem(BK_KEY) || '[]') || []).find(b => b.id === id) || null; } catch { return null; } }
export function downloadBackup(id){
  const b = id ? getBackup(id) : null;
  const json = b?.json || JSON.stringify(repo.dump());
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'eduflow-backup-' + new Date(b?.at || Date.now()).toISOString().slice(0, 10) + '.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}
export function deleteBackup(id){
  adminOnly();
  try {
    const arr = (JSON.parse(localStorage.getItem(BK_KEY) || '[]') || []).filter(b => b.id !== id);
    localStorage.setItem(BK_KEY, JSON.stringify(arr));
    return arr.length;
  } catch { return 0; }
}
export function restoreBackup(id, { mode = 'replace' } = {}){
  adminOnly();
  const b = getBackup(id);
  if(!b?.json) throw new Error('النسخة مش موجودة');
  let data;
  try { data = JSON.parse(b.json); } catch { throw new Error('النسخة تالفة'); }
  try { localStorage.setItem('eduflow_backup_snapshot', JSON.stringify({ at: Date.now(), reason: 'before-restore', dump: repo.dump() })); } catch {}
  if(mode === 'replace') repo.clear();
  let n = 0;
  for(const col of Object.keys(data)) for(const id2 of Object.keys(data[col] || {})){ repo.set(col, id2, data[col][id2]); n++; }
  try { auth.auditLog('restore', 'platform', { backup: id, written: n }); } catch {}
  for(const ev of ['users:changed','groups:changed','centers:changed','assignment:changed','cycle:changed','ledger:refresh','notify:changed','seed:added']) EventBus.publish(ev, { restored: n });
  return n;
}
export function maybeAutoBackup(){
  const m = backupMeta();
  if(m.lastAutoBackup && Date.now() - m.lastAutoBackup < DAY) return null;
  try { return makeBackup('auto-daily'); } catch { return null; }
}
export function hoursSinceBackup(){
  const m = backupMeta();
  return m.lastAutoBackup ? Math.floor((Date.now() - m.lastAutoBackup) / 3600000) : null;
}

/* ---------------- audit: local by default, pushed on demand ---------------- */
export function auditRows({ days = 7, q = '', kind = '', who = '' } = {}){
  const cut = Date.now() - days * DAY;
  const KIND = {
    money: ['payment','payment-edit','payment-remove','payment-unreg','settlement','settlement-pre','settlement-debt-pay','expense','legacy-add','legacy-remove'],
    danger: ['group-delete','user-delete','account-delete','student-delete','wipe','restore','purge-selected','fresh-start','settlement-reopen'],
    warn: ['default-shares','adapter-change','geo-config','center-geo','rewards-update','freeze-on','freeze-off','freeze-release']
  };
  const kindOf = a => KIND.danger.includes(a) ? 'danger' : KIND.money.includes(a) ? 'money' : KIND.warn.includes(a) ? 'warn' : '';
  const rows = repo.list('auditLog').filter(a => (a.at || 0) >= cut).sort((a, b) => (b.at || 0) - (a.at || 0));
  let out = rows;
  if(kind) out = out.filter(r => kindOf(r.action) === kind);
  if(who) out = out.filter(r => r.by === who);
  if(q){ const k = q.toLowerCase(); out = out.filter(r => [r.action, r.target, JSON.stringify(r.details || {})].some(v => String(v || '').toLowerCase().includes(k))); }
  return { rows: out.slice(0, 500), total: rows.length, kindOf };
}
/** Push the local audit trail to Firestore ONCE, on explicit request. */
export async function pushAuditNow({ days = 30 } = {}){
  adminOnly();
  const cut = Date.now() - days * DAY;
  const rows = repo.list('auditLog').filter(a => (a.at || 0) >= cut);
  const adapter = repo.adapter;
  if(!adapter || typeof adapter.set !== 'function') throw new Error('مفيش اتصال بسيرفر — الوضع محلي');
  let ok = 0, bad = 0;
  for(const r of rows){
    try { await adapter.set('auditLog', r.id, r); ok++; } catch { bad++; }
  }
  try { auth.auditLog('audit-push', 'platform', { ok, bad, days }); } catch {}
  return { ok, bad, total: rows.length };
}
export function auditSize(){
  const rows = repo.list('auditLog');
  let bytes = 0;
  for(const r of rows){ try { bytes += JSON.stringify(r).length; } catch {} }
  return { count: rows.length, kb: Math.round(bytes / 1024) };
}