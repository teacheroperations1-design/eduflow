// Permissions — admin is administrative + settings only.
// Freeze enforcement lives here: every operational write goes through requireCap,
// so a frozen group is a ghost across attendance, payments, cycles, points, exams.
import { auth } from '../core/auth.js';
import { ghostBlock } from './admin-controls.js';

export const ADMIN_CAPS = new Set([
  'platformSettings','branding','adapterChange','notifyPolicy','autoRules','financeCalendarSettings',
  'centerSave','centerRemove','centerGeo','saveCenter','removeCenter',
  'employeeCreate','employeeUpdate','employeeDelete','accountReset','passwordReset','photoManage',
  'backup','restore','import','wipe','purge','auditView','rewardsManage','freezeManage',
  'customNotify','waQueueSend'
]);
export const OPS_CAPS = new Set([
  'attendanceBuild','attendanceApprove','attendanceReject','attendanceManual','attendanceApproveNoAtt',
  'paymentRecord','paymentEdit','paymentRemove','ledgerRetro','ledgerSquare','ledgerCarry','ledgerCounting',
  'settlementManage','expenseManage','expectedSet',
  'groupSave','groupRemove','groupFreeze','enrollStudent','unenrollStudent','studentTransfer',
  'studentCreate','studentUpdate','studentDelete',
  'pointsGrant','pointsRules','storeManage','storeFulfil','lootConfig',
  'gradeRecord','examManage','contentManage','challengeManage',
  'disputeResolve','requestResolve','leaderResolve','barcodeResolve',
  'opsFollowUp','leaderAssign','recomputeCenterFees'
]);
export const isAdmin = user => (user || auth.getCurrentUser())?.role === 'admin';
export function adminReadOnly(user){ return isAdmin(user); }
export function can(user, cap){
  const u = user || auth.getCurrentUser();
  if(!u) return false;
  if(u.role === 'admin') return ADMIN_CAPS.has(cap);
  if(u.role === 'assistant' || u.role === 'teacher') return true;
  return false;
}
export function requireCap(user, cap){
  const u = user || auth.getCurrentUser();
  if(!u) throw new Error('لازم تسجّل دخول الأول');
  if(u.role === 'admin'){
    if(ADMIN_CAPS.has(cap)) return true;
    throw new Error('🛡️ الأدمن للاطلاع والإعدادات بس — العملية دي من شغل الأسست/الأستاذ.');
  }
  if(u.role === 'assistant' || u.role === 'teacher') return true;
  throw new Error('مش مسموح لك بالعملية دي 🚫');
}
/** Call from any operational write that knows its group. Throws when the group is frozen. */
export function assertNotFrozen(groupId, what = 'العملية دي'){
  if(groupId && ghostBlock(groupId)){
    const g = auth.getCurrentUser();
    throw new Error('🧊 المجموعة متجمّدة — ' + what + ' واقفة تماماً لحد فك التجميد.');
  }
  return true;
}
export function capsFor(user){
  const u = user || auth.getCurrentUser();
  if(!u) return [];
  return u.role === 'admin' ? [...ADMIN_CAPS] : [...ADMIN_CAPS, ...OPS_CAPS];
}
export function assertOperational(user, what = 'العملية دي'){
  const u = user || auth.getCurrentUser();
  if(u?.role === 'admin') throw new Error('🛡️ الأدمن للاطلاع بس — ' + what + ' من شغل الأسست/الأستاذ.');
  return true;
}