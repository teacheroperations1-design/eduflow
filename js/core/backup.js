// Backup — full JSON export/import with file preview and a mandatory safety snapshot before import.
import { repo } from './repo.js';
import { EventBus } from './bus.js';
import { auth } from './auth.js';
import { requireCap } from '../domain/permissions.js';
import { ensurePlatform } from './seed.js';

const SNAPSHOT_KEY = 'eduflow_backup_snapshot';
const VERSION = 1;

export function buildBackup(){
  return { app: 'EduFlow', version: VERSION, at: Date.now(), by: auth.getCurrentUser()?.id || null, data: repo.dump() };
}
export function backupName(prefix = 'eduflow-backup'){
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${prefix}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
}
export function downloadBackup(name){
  const blob = new Blob([JSON.stringify(buildBackup(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name || backupName(); a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  auth.auditLog('backup-export', 'platform', {});
  return true;
}
function countsOf(data){
  const cols = {};
  let total = 0;
  for(const c in (data || {})){
    const n = Object.keys(data[c] || {}).length;
    if(n){ cols[c] = n; total += n; }
  }
  return { cols, total };
}
export async function readBackupFile(file){
  const text = await file.text();
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error('الملف مش JSON صالح'); }
  if(!parsed || parsed.app !== 'EduFlow' || typeof parsed.data !== 'object')
    throw new Error('الملف ده مش نسخة احتياطية من EduFlow');
  return parsed;
}
export async function previewBackup(file){
  const parsed = await readBackupFile(file);
  const { cols, total } = countsOf(parsed.data);
  const current = countsOf(repo.dump());
  return {
    file: file.name, size: file.size, at: parsed.at || null, version: parsed.version || 0,
    cols, total, currentTotal: current.total,
    users: cols.users || 0, groups: cols.groups || 0, payments: cols.payments || 0,
    warnings: [
      ...(parsed.version > VERSION ? ['الملف من إصدار أحدث من المنصة'] : []),
      ...(!cols.users ? ['مفيش حسابات في الملف'] : [])
    ]
  };
}
export function lastSnapshot(){
  try { return JSON.parse(localStorage.getItem(SNAPSHOT_KEY) || 'null'); } catch { return null; }
}
function safetySnapshot(){
  const snap = buildBackup();
  try { localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snap)); return 'local'; }
  catch { downloadBackup(backupName('eduflow-safety')); return 'download'; }
}
export async function importBackup(file, { mode = 'merge' } = {}){
  const user = auth.getCurrentUser();
  requireCap(user, 'backupImport');
  const parsed = file instanceof File ? await readBackupFile(file) : file;
  if(!parsed || parsed.app !== 'EduFlow') throw new Error('ملف نسخة احتياطية غير صالح');
  const safety = safetySnapshot();
  const entries = [];
  for(const col in parsed.data) for(const id in parsed.data[col]){
    const doc = parsed.data[col][id];
    if(!doc) continue;
    if(col === 'users' && doc.role === 'super_admin') doc.role = 'admin';
    entries.push({ col, doc: { ...doc, id } });
  }
  if(mode === 'replace') await repo.clear();
  repo.bulkSet(entries);
  await ensurePlatform(repo);
  auth.auditLog('backup-import', 'platform', { mode, count: entries.length });
  ['users:changed', 'groups:changed', 'centers:changed', 'ledger:refresh', 'content:changed', 'seed:added'].forEach(ev => EventBus.publish(ev, { imported: entries.length }));
  return { imported: entries.length, mode, safety };
}
export async function restoreSnapshot(){
  const user = auth.getCurrentUser();
  requireCap(user, 'backupImport');
  const snap = lastSnapshot();
  if(!snap) throw new Error('مفيش نسخة أمان محفوظة');
  await repo.clear();
  const entries = [];
  for(const col in snap.data) for(const id in snap.data[col]) entries.push({ col, doc: { ...snap.data[col][id], id } });
  repo.bulkSet(entries);
  await ensurePlatform(repo);
  auth.auditLog('backup-restore', 'platform', { count: entries.length });
  ['users:changed', 'groups:changed', 'ledger:refresh', 'seed:added'].forEach(ev => EventBus.publish(ev, { restored: entries.length }));
  return { restored: entries.length };
}