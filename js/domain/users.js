// Users — smart duplicates, bulk roster, FIXED signup link, registration source, device binding,
// teacher photo/bio restricted to admin.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { rootPath } from '../core/paths.js';
import { requireCap } from './permissions.js';
import { studentsInScope, enrollStudent, groupsInScope } from './assignments.js';
import * as notify from './notify.js';

const digits = s => String(s ?? '').replace(/\D/g, '');
const last10 = s => digits(s).slice(-10);
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const validPhone = p => /^01[0125][0-9]{8}$/.test(String(p || '').trim());
const PREFIX = { admin: 'ADM', assistant: 'AST', teacher: 'TCH', student: 'EDU' };
const tokens = n => String(n || '').trim().split(/\s+/).filter(Boolean);
const DEVICE_KEY = 'eduflow_device';

function nextCode(role){ const pre = PREFIX[role] || 'USR'; let max = 0; for(const u of repo.list('users')){ const m = String(u.code || '').match(new RegExp('^' + pre + '-(\\d+)$', 'i')); if(m) max = Math.max(max, parseInt(m[1], 10)); } return pre + '-' + String(max + 1).padStart(4, '0'); }
function deriveParentName(studentName, supplied){ if(String(supplied || '').trim()) return String(supplied).trim(); const p = tokens(studentName); return p.length > 1 ? p.slice(1).join(' ') : ('ولي أمر ' + (p[0] || 'الطالب')); }
function findParentByPhone(phone){ const p = last10(phone); return p.length < 10 ? null : repo.list('users').find(u => u.role === 'parent' && last10(u.phone) === p) || null; }
function ensureParent(phone, name){ const f = findParentByPhone(phone); if(f) return f; const id = uid('u_par_'); const parent = { id, role: 'parent', name, code: '', phone: String(phone).trim(), email: '', password: digits(phone).slice(-6) || '123456', active: true, createdAt: Date.now(), streaks: { attendance: 0 } }; repo.set('users', id, parent); EventBus.publish('user:created', { user: parent }); return parent; }
const stageOf = g => String(g || '').includes('ابتدائي') ? 'ابتدائي' : String(g || '').includes('إعدادي') ? 'إعدادي' : 'ثانوي';

export function findDuplicateStudent({ name, phone, parentPhone }){
  const t = tokens(name); const students = repo.query('users', u => u.role === 'student');
  if(phone && validPhone(phone)){ const byPhone = students.find(u => last10(u.phone) === last10(phone)); if(byPhone) return { student: byPhone, level: 'phone', siblings: [] }; }
  if(t.length >= 2){
    let cand = students.filter(u => { const ut = tokens(u.name); return ut[0]?.toLowerCase() === t[0].toLowerCase() && ut[1]?.toLowerCase() === t[1].toLowerCase(); });
    if(cand.length && t[2]){ const g = cand.filter(u => tokens(u.name)[2]?.toLowerCase() === t[2].toLowerCase()); if(g.length) cand = g; }
    if(cand.length && parentPhone){ const p = cand.filter(u => last10(u.parentPhone) === last10(parentPhone)); if(p.length) cand = p; }
    if(cand.length === 1) return { student: cand[0], level: t[2] ? 'grandfather' : 'name', siblings: [] };
    if(cand.length > 1) return { student: cand[0], level: 'ambiguous', candidates: cand, siblings: [] };
  }
  if(parentPhone){ const sib = students.filter(u => last10(u.parentPhone) === last10(parentPhone)); if(sib.length) return { student: null, level: 'siblings', siblings: sib }; }
  return null;
}
export function findExistingByPhone(phone){ const p = last10(phone); return p.length < 10 ? null : repo.query('users', u => u.role === 'student' && last10(u.phone) === p)[0] || null; }

export function createUsersService(){
  return {
    listStudents(filter = {}){
      let list = studentsInScope(auth.getCurrentUser());
      const q = String(filter.q || '').toLowerCase().trim();
      if(q) list = list.filter(u => [u.name, u.code, u.phone, u.parentPhone, u.school].some(v => String(v || '').toLowerCase().includes(q)));
      if(filter.grade) list = list.filter(u => u.grade === filter.grade);
      if(filter.stage) list = list.filter(u => u.stage === filter.stage);
      if(filter.groupId) list = list.filter(u => (repo.get('groups', filter.groupId)?.studentIds || []).includes(u.id));
      if(filter.active !== undefined) list = list.filter(u => (u.active !== false) === !!filter.active);
      return list.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    },
    createStudent(data){
      const user = auth.getCurrentUser(); requireCap(user, 'studentCreate');
      const name = String(data.name || '').trim();
      if(name.length < 3) throw new Error('اكتب اسم الطالب ثلاثي على الأقل');
      if(data.phone && !validPhone(data.phone)) throw new Error('موبايل الطالب مش مصري صحيح');
      if(data.parentPhone && !validPhone(data.parentPhone)) throw new Error('موبايل ولي الأمر مش مصري صحيح');
      if(!String(data.grade || '').trim()) throw new Error('اختار الصف الدراسي');
      const dup = findDuplicateStudent({ name, phone: data.phone, parentPhone: data.parentPhone });
      if(dup && dup.student){ const e = new Error('الطالب متضاف قبل كده: ' + dup.student.name + ' (' + dup.student.code + ')'); e.existing = dup.student; e.level = dup.level; throw e; }
      const pName = deriveParentName(name, data.parentName);
      const parent = data.parentPhone ? ensureParent(data.parentPhone, pName) : null;
      const id = uid('u_stu_');
      const student = { id, role: 'student', name, code: nextCode('student'), phone: String(data.phone || '').trim(), email: '', password: String(data.password || digits(data.phone).slice(-6) || '123456'), active: true, parentId: parent?.id || null, parentPhone: String(data.parentPhone || '').trim(), parentName: pName, stage: stageOf(data.grade), grade: data.grade, school: String(data.school || '').trim(), address: String(data.address || '').trim(), source: data.source || 'manual', requestId: data.requestId || null, devices: [], ...(data.customFee !== undefined && data.customFee !== '' ? { customFee: Number(data.customFee) } : {}), streaks: { attendance: 0 }, createdAt: Date.now() };
      repo.set('users', id, student);
      const siblings = repo.query('users', u => u.role === 'student' && u.id !== id && data.parentPhone && last10(u.parentPhone) === last10(data.parentPhone));
      if(data.groupId) enrollStudent(id, data.groupId, { source: data.source || 'create' });
      auth.auditLog('student-create', id, { code: student.code, source: student.source });
      EventBus.publish('user:created', { user: student }); EventBus.publish('users:changed', { id });
      notify.push({ targetUserId: id, title: '🎉 أهلاً بيك في EduFlow', message: 'كودك: ' + student.code + ' — كمّل بروفايلك واكسب 10 نقاط ✨', type: 'success', meta: { event: 'welcome', section: 'home' } });
      return { student, siblings };
    },
    updateStudent(id, patch){
      const user = auth.getCurrentUser(); requireCap(user, 'studentUpdate');
      const prev = repo.get('users', id); if(!prev || prev.role !== 'student') throw new Error('الطالب مش موجود');
      if(patch.phone && !validPhone(patch.phone)) throw new Error('موبايل الطالب مش مصري صحيح');
      if(patch.parentPhone && !validPhone(patch.parentPhone)) throw new Error('موبايل ولي الأمر مش مصري صحيح');
      const next = { ...prev, ...patch, id, code: prev.code, role: 'student' };
      if(patch.parentPhone && patch.parentPhone !== prev.parentPhone){ const parent = ensureParent(patch.parentPhone, deriveParentName(next.name, patch.parentName || prev.parentName)); next.parentId = parent.id; next.parentName = parent.name; }
      if(patch.grade) next.stage = stageOf(patch.grade);
      const saved = repo.set('users', id, next);
      EventBus.publish('users:changed', { id }); return saved;
    },
    bulkCreateStudents(groupId, rows){
      requireCap(auth.getCurrentUser(), 'studentCreate');
      const created = [], duplicates = [], failed = [];
      for(const row of rows){
        try { const res = this.createStudent({ ...row, groupId, source: row.source || 'bulk' }); created.push(res.student); }
        catch(e){ if(e.existing) duplicates.push({ row, existing: e.existing }); else failed.push({ row, error: e.message }); }
      }
      EventBus.publish('users:changed', { bulk: created.length }); EventBus.publish('groups:changed', { groupId });
      return { created, duplicates, failed };
    }
  };
}
/** FIXED: no more /pages/pages/register.html */
export function signupLink(groupId){
  const g = repo.get('groups', groupId); if(!g) throw new Error('المجموعة مش موجودة');
  const u = new URL(rootPath() + 'pages/register.html', location.href);
  u.searchParams.set('group', groupId);
  return u.href;
}
/* ---- device binding (option ب) ---- */
export function readDeviceToken(){ try { return JSON.parse(localStorage.getItem(DEVICE_KEY) || 'null'); } catch { return null; } }
export function bindDevice(studentId){
  const s = repo.get('users', studentId); if(!s || s.role !== 'student') throw new Error('الطالب مش موجود');
  const token = 'dv_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  const devices = [...(s.devices || []), { token, at: Date.now(), ua: navigator.userAgent.slice(0, 80) }].slice(-5);
  repo.set('users', studentId, { ...s, devices });
  try { localStorage.setItem(DEVICE_KEY, JSON.stringify({ token, studentId, at: Date.now() })); } catch {}
  auth.auditLog('device-bind', studentId, {});
  return token;
}
export function resolveDevice(){
  const d = readDeviceToken(); if(!d?.token) return null;
  const s = repo.get('users', d.studentId);
  if(!s || s.active === false) return null;
  return (s.devices || []).some(x => x.token === d.token) ? s : null;
}
export function unbindDevice(){
  const d = readDeviceToken();
  if(d?.studentId){ const s = repo.get('users', d.studentId); if(s) repo.set('users', s.id, { ...s, devices: (s.devices || []).filter(x => x.token !== d.token) }); }
  try { localStorage.removeItem(DEVICE_KEY); } catch {}
  return true;
}

export function listAccounts({ role, q, active } = {}){
  const user = auth.getCurrentUser(); let list = repo.list('users');
  if(user?.role === 'teacher') list = list.filter(u => u.id === user.id || u.role === 'student');
  if(role) list = list.filter(u => u.role === role);
  if(active !== undefined && active !== '') list = list.filter(u => (u.active !== false) === (active === true || active === '1'));
  const k = String(q || '').toLowerCase().trim();
  if(k) list = list.filter(u => [u.name, u.code, u.phone, u.email, u.subject].some(v => String(v || '').toLowerCase().includes(k)));
  const order = { admin: 0, assistant: 1, teacher: 2, student: 3, parent: 4 };
  return list.sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9) || a.name.localeCompare(b.name, 'ar'));
}
export function createStaff(data){
  const user = auth.getCurrentUser(); requireCap(user, 'employeeCreate');
  const role = ['admin', 'assistant', 'teacher'].includes(data.role) ? data.role : null;
  if(!role) throw new Error('اختار دور صحيح');
  const name = String(data.name || '').trim();
  if(name.length < 3) throw new Error('اكتب الاسم كامل');
  if(!validPhone(data.phone)) throw new Error('موبايل مصري صحيح مطلوب');
  if(String(data.password || '').length < 6) throw new Error('الباسورد 6 أحرف على الأقل');
  if(repo.list('users').some(u => last10(u.phone) === last10(data.phone) && u.role !== 'parent')) throw new Error('الرقم مستخدم في حساب تاني 🚫');
  if(role === 'assistant' && !data.teacherId) throw new Error('اختار الأستاذ');
  const id = uid('u_' + role.slice(0, 3) + '_');
  const doc = { id, role, name, code: nextCode(role), phone: String(data.phone).trim(), email: String(data.email || '').trim(), password: String(data.password), active: true, ...(role === 'assistant' ? { teacherId: data.teacherId } : {}), ...(role === 'teacher' ? { subject: String(data.subject || '').trim(), stage: String(data.stage || '').trim(), photoUrl: String(data.photoUrl || '').trim(), bio: String(data.bio || '').trim() } : {}), streaks: { attendance: 0 }, createdAt: Date.now() };
  repo.set('users', id, doc);
  EventBus.publish('user:created', { user: doc }); EventBus.publish('users:changed', { id });
  return doc;
}
export function updateAccount(id, patch){
  const user = auth.getCurrentUser(); requireCap(user, 'employeeUpdate');
  const prev = repo.get('users', id); if(!prev) throw new Error('الحساب مش موجود');
  if((patch.photoUrl !== undefined || patch.bio !== undefined) && user?.role !== 'admin') throw new Error('صورة الأستاذ ونبذته بيظبطهم الأدمن بس 🚫');
  if(patch.phone && !validPhone(patch.phone)) throw new Error('موبايل مصري صحيح');
  if(prev.role === 'admin' && patch.active === false && activeAdmins() <= 1) throw new Error('مينفعش توقف آخر أدمن 🚫');
  const next = { ...prev, ...patch, id, role: prev.role === 'super_admin' ? 'admin' : prev.role, code: prev.code };
  const saved = repo.set('users', id, next);
  EventBus.publish('users:changed', { id }); return saved;
}
const activeAdmins = () => repo.query('users', u => u.role === 'admin' && u.active !== false).length;
export function removeAccount(id){
  const user = auth.getCurrentUser(); requireCap(user, 'employeeDelete');
  const u = repo.get('users', id); if(!u) throw new Error('الحساب مش موجود');
  if(user?.id === id) throw new Error('مينفعش تمسح حسابك 🚫');
  if(u.role === 'admin' && activeAdmins() <= 1) throw new Error('مينفعش تمسح آخر أدمن 🚫');
  if(u.role === 'teacher' && repo.query('groups', g => g.teacherId === id).length) throw new Error('الأستاذ عليه مجموعات 🚫');
  if(u.role === 'student'){
    if(repo.query('payments', p => p.studentId === id).length) throw new Error('الطالب عليه دفعات — أوقفه بدل المسح 🚫');
    for(const g of repo.query('groups', g => (g.studentIds || []).includes(id))){ repo.set('groups', g.id, { ...g, studentIds: g.studentIds.filter(x => x !== id), leaderId: g.leaderId === id ? null : g.leaderId, updatedAt: Date.now() }); repo.remove('enrollments', 'en_' + id + '_' + g.id); }
  }
  if(u.role === 'parent') repo.query('users', x => x.parentId === id).forEach(k => repo.set('users', k.id, { ...k, parentId: null }));
  repo.remove('users', id); repo.remove('notifySettings', id);
  EventBus.publish('user:deleted', { id }); EventBus.publish('users:changed', { id, removed: true }); EventBus.publish('groups:changed', {});
  return true;
}
export function setActive(id, active){ return updateAccount(id, { active: !!active }); }
export function resetPassword(id, next){ requireCap(auth.getCurrentUser(), 'employeeUpdate'); if(String(next || '').length < 6) throw new Error('الباسورد 6 أحرف على الأقل'); const u = repo.get('users', id); if(!u) throw new Error('الحساب مش موجود'); repo.set('users', id, { ...u, password: String(next) }); EventBus.publish('users:changed', { id }); return true; }