// Barcode access — code is identity, 2 devices max, view mode per device, welcome once,
// failed-scan rate limit, and a full cascade wipe when a student is deleted.
import { repo } from '../core/repo.js';
import { auth } from '../core/auth.js';
import { EventBus } from '../core/bus.js';

const DEV_KEY='eduflow_device_id', VIEW_KEY='eduflow_view_mode', ALERT_KEY='eduflow_alert_seen', FAIL_KEY='eduflow_scan_fails';
export const MAX_DEVICES=2, MAX_FAILS=10, FAIL_WINDOW=3600000;

export function deviceId(){
  try{ let d=localStorage.getItem(DEV_KEY);
    if(!d){ d='dv_'+Date.now().toString(36)+Math.random().toString(36).slice(2,9); localStorage.setItem(DEV_KEY,d); }
    return d; }catch{ return 'dv_volatile'; }
}
export function deviceLabel(){
  const ua=navigator.userAgent||'';
  const os=/Android/i.test(ua)?'أندرويد':/iPhone|iPad|iPod/i.test(ua)?'آيفون':/Windows/i.test(ua)?'ويندوز':/Mac/i.test(ua)?'ماك':'جهاز';
  const br=/Edg\//i.test(ua)?'Edge':/Chrome\//i.test(ua)?'Chrome':/Firefox\//i.test(ua)?'Firefox':/Safari\//i.test(ua)?'Safari':'متصفح';
  return os+' · '+br;
}
export const devicesOf=id=>{ const u=repo.get('users',id); return Array.isArray(u?.devices)?u.devices:[]; };
export function registerDevice(userId){
  const u=repo.get('users',userId);
  if(!u) return { ok:false, reason:'no-user', devices:[] };
  const id=deviceId(), list=Array.isArray(u.devices)?[...u.devices]:[];
  const found=list.find(d=>d.id===id);
  if(found){ found.lastSeen=Date.now(); repo.set('users',userId,{ ...u, devices:list, updatedAt:Date.now() }); return { ok:true, known:true, devices:list }; }
  if(list.length>=MAX_DEVICES) return { ok:false, reason:'device-limit', devices:list };
  list.push({ id, label:deviceLabel(), at:Date.now(), lastSeen:Date.now() });
  repo.set('users',userId,{ ...u, devices:list, updatedAt:Date.now() });
  const nid='nt_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
  repo.set('notifications',nid,{ id:nid, targetUserId:userId, title:'📱 جهاز جديد دخل حسابك',
    message:`${deviceLabel()} — لو مش إنت كلّم الإدارة فوراً.`, type:'warning', priority:'high',
    meta:{event:'device:new',section:'settings'}, read:false, reads:{}, at:Date.now() });
  EventBus.publish('notify:new',repo.get('notifications',nid));
  EventBus.publish('users:changed',{id:userId});
  return { ok:true, known:false, devices:list };
}
export function forgetDevice(userId,devId){
  const u=repo.get('users',userId); if(!u) return false;
  repo.set('users',userId,{ ...u, devices:(u.devices||[]).filter(d=>d.id!==devId), updatedAt:Date.now() });
  EventBus.publish('users:changed',{id:userId}); return true;
}
/* ── failed-scan rate limit: 10 per hour per device ── */
function fails(){ try{ const v=JSON.parse(localStorage.getItem(FAIL_KEY)||'[]'); return Array.isArray(v)?v.filter(t=>Date.now()-t<FAIL_WINDOW):[]; }catch{ return []; } }
function saveFails(a){ try{ localStorage.setItem(FAIL_KEY,JSON.stringify(a)); }catch{} }
export function scanBlocked(){ const a=fails(); return a.length>=MAX_FAILS ? Math.ceil((FAIL_WINDOW-(Date.now()-a[0]))/60000) : 0; }
export function recordFail(){ const a=fails(); a.push(Date.now()); saveFails(a); return MAX_FAILS-a.length; }
export function clearFails(){ saveFails([]); }
/* ── view mode ── */
export function viewMode(){ try{ return localStorage.getItem(VIEW_KEY)||''; }catch{ return ''; } }
export function setViewMode(m){ try{ localStorage.setItem(VIEW_KEY,m); }catch{} EventBus.publish('view:changed',{mode:m}); return m; }
export function clearViewMode(){ try{ localStorage.removeItem(VIEW_KEY); }catch{} }
/* ── welcome ── */
export const needsWelcome=u=>!!u&&!u.welcomedAt;
export function markWelcomed(userId){
  const u=repo.get('users',userId); if(!u) return false;
  repo.set('users',userId,{ ...u, welcomedAt:Date.now(), updatedAt:Date.now() });
  EventBus.publish('users:changed',{id:userId}); return true;
}
export function defaultPasswordOf(u){
  const d=String(u?.phone||u?.parentPhone||'').replace(/\D/g,'');
  return d.slice(-6)||String(u?.code||'').replace(/\W/g,'').slice(-6)||'123456';
}
/* ── alerts throttle ── */
const seenMap=()=>{ try{ return JSON.parse(localStorage.getItem(ALERT_KEY)||'{}'); }catch{ return {}; } };
const saveSeen=m=>{ try{ localStorage.setItem(ALERT_KEY,JSON.stringify(m)); }catch{} };
export function alertDue(id){ const m=seenMap(),t=Number(m[id]||0); return !t||Date.now()-t>86400000; }
export function markAlertSeen(id){ const m=seenMap(); m[id]=Date.now(); saveSeen(m); }
export function priorityAlerts(userId,{parent=false}={}){
  const u=repo.get('users',userId); if(!u) return [];
  const rank={exam:0,payment:1,danger:2,warning:3,info:4,success:5};
  return repo.query('notifications',n=>n.targetUserId===userId&&n.fullscreen&&!n.read)
    .filter(n=>alertDue(n.id))
    .sort((a,b)=>(rank[a.alertKind||a.type]??6)-(rank[b.alertKind||b.type]??6)||Number(b.at||0)-Number(a.at||0))
    .map(n=>({ ...n, viewTitle:parent?parentTitle(n):n.title, viewMessage:parent?parentBody(n,u):n.message }));
}
function parentTitle(n){ const k=n.alertKind||n.type;
  return k==='exam'?'📝 ابنك عليه امتحان':k==='payment'?'💰 مطالبة دفع على ابنك':k==='danger'?'⛔ تنبيه مهم عن ابنك':'🔔 تنبيه عن ابنك'; }
function parentBody(n,u){ const f=String(u?.name||'ابنك').trim().split(/\s+/)[0];
  return String(n.message||'').replace(/^إنت/,'ابنك '+f).replace(/^عندك/,'عند '+f).replace(/^عليك/,'على '+f); }
/* ── identity ── */
export function findByCode(code){
  const k=String(code||'').trim().toUpperCase().replace(/[\s\-_.]/g,'');
  if(!k) return null;
  return repo.query('users',u=>u.role==='student'&&(
    String(u.code||'').toUpperCase().replace(/[\s\-_.]/g,'')===k||
    String(u.legacyCode||'').toUpperCase().replace(/[\s\-_.]/g,'')===k||
    (u.legacyCodes||[]).some(c=>String(c).toUpperCase().replace(/[\s\-_.]/g,'')===k)))[0]||null;
}
export function loginAs(id){ try{ auth.quickLogin(id); return true; }catch{} try{ auth.login(id); return true; }catch{} return false; }
export async function verifySwitch(targetId,password){
  try{ const s=await import('../core/secrets.js'); return await s.verifyLogin(targetId,password,'password'); }
  catch{ const u=repo.get('users',targetId); const p=String(u?.password||''); return p?{ok:p===String(password)}:{ok:false,reason:'no-secret'}; }
}
/* ── CASCADE: deleting a student wipes the barcode and everything tied to them ── */
export async function purgeStudent(sid,{ backup=true }={}){
  const me=auth.getCurrentUser();
  if(!['admin','assistant'].includes(me?.role)) throw new Error('الحذف للأدمن أو الأسست بس');
  const s=repo.get('users',sid);
  if(!s) throw new Error('الطالب مش موجود');
  if(backup){ try{ const m=await import('./system-health.js'); m.makeBackup('purge-'+sid); }catch{} }
  const report={ groups:0, enrollments:0, checkIns:0, disputes:0, notifications:0, points:0, orders:0, attempts:0, images:0, leader:0 };
  // groups + leader flags
  for(const g of repo.list('groups')){
    const ids=(g.studentIds||[]).map(String);
    if(!ids.includes(String(sid))&&!String(g.leaderId||'').includes(String(sid))) continue;
    const patch={ ...g, studentIds:ids.filter(x=>x!==String(sid)), updatedAt:Date.now() };
    if(String(patch.leaderId||'')===String(sid)){ patch.leaderId=null; report.leader++; }
    if(Array.isArray(patch.leaders)) patch.leaders=patch.leaders.filter(x=>String(x)!==String(sid));
    repo.set('groups',g.id,patch); report.groups++;
  }
  const byStudent=(col)=>repo.query(col,d=>String(d.studentId)===String(sid));
  for(const d of byStudent('enrollments')){ repo.remove('enrollments',d.id); report.enrollments++; }
  for(const d of byStudent('checkIns')){ repo.remove('checkIns',d.id); report.checkIns++; }
  for(const d of byStudent('disputes')){ repo.remove('disputes',d.id); report.disputes++; }
  for(const d of repo.query('notifications',n=>String(n.targetUserId)===String(sid))){ repo.remove('notifications',d.id); report.notifications++; }
  for(const d of byStudent('manualPoints')){ repo.remove('manualPoints',d.id); report.points++; }
  for(const d of byStudent('storeOrders')){ repo.remove('storeOrders',d.id); report.orders++; }
  for(const d of byStudent('examAttempts')){ repo.remove('examAttempts',d.id); report.attempts++; }
  // attendance records: strip the student from every session, keep the session
  for(const a of repo.list('attendance')){
    const recs=(a.records||[]).filter(r=>String(r.studentId)!==String(sid));
    if(recs.length!==(a.records||[]).length) repo.set('attendance',a.id,{ ...a, records:recs, updatedAt:Date.now() });
  }
  // payments stay in the ledger for accounting, but detach the identity
  for(const p of byStudent('payments')) repo.set('payments',p.id,{ ...p, studentName:p.studentName||s.name, deletedStudent:true });
  // images (profile + answer sheets)
  try{
    const im=await import('../core/images.js');
    await im.removeImage('student',sid); report.images++;
    for(const at of byStudent('examAttempts')){
      const pa=await import('../ui/exam/photo-answer.js');
      for(const q of (at.perQuestion||[])) if(q.hasPhoto) await pa.clearAnswerPhotos(at.id,q.qid);
    }
  }catch{}
  repo.remove('users',sid);
  try{ auth.auditLog('student-purge',sid,{ name:s.name, code:s.code, ...report }); }catch{}
  for(const ev of ['users:changed','groups:changed','assignment:changed','attendance:pending','points:added','store:changed','grades:approved','images:changed','notify:changed'])
    EventBus.publish(ev,{ purged:sid });
  return { name:s.name, code:s.code, ...report };
}
export default { deviceId, registerDevice, viewMode, setViewMode, needsWelcome, markWelcomed, priorityAlerts, purgeStudent };