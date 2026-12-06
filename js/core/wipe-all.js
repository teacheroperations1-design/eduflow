// Danger zone — typed confirmation («مسح») + automatic safety snapshot, then re-seed platform meta.
import { repo } from './repo.js';
import { EventBus } from './bus.js';
import { auth } from './auth.js';
import { requireCap } from '../domain/permissions.js';
import { ensurePlatform } from './seed.js';
import { buildBackup, backupName, downloadBackup } from './backup.js';

const CONFIRM_WORD = 'مسح';
const SNAPSHOT_KEY = 'eduflow_backup_snapshot';

export function wipePreview(){
  const data = repo.dump();
  const cols = {};
  let total = 0;
  for(const c in data){
    const n = Object.keys(data[c] || {}).length;
    if(n){ cols[c] = n; total += n; }
  }
  return { cols, total, users: cols.users || 0, students: repo.query('users', u => u.role === 'student').length, payments: cols.payments || 0 };
}
export async function wipeAll({ confirmText, keepBackup = true } = {}){
  const user = auth.getCurrentUser();
  requireCap(user, 'platformWipe');
  if(String(confirmText || '').trim() !== CONFIRM_WORD)
    throw new Error('لازم تكتب كلمة «' + CONFIRM_WORD + '» بالظبط للتأكيد');
  const before = wipePreview();
  if(keepBackup){
    try { localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(buildBackup())); }
    catch { downloadBackup(backupName('eduflow-before-wipe')); }
  }
  await repo.clear();
  await ensurePlatform(repo);
  auth.auditLog('platform-wipe', 'platform', { removed: before.total });
  ['users:changed', 'groups:changed', 'centers:changed', 'ledger:refresh', 'content:changed', 'notify:changed'].forEach(ev => EventBus.publish(ev, { wiped: true }));
  auth.endViewAs();
  auth.clearSession();
  return { removed: before.total, cols: before.cols };
}