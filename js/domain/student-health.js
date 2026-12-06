// Student health — operational blockers + DUPLICATE warnings (same code, same name+parent,
// same student phone, or same full name with a different parent).
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { enrollStudent } from './assignments.js';

const up = s => String(s ?? '').trim().toUpperCase().replace(/[\s\-_.]/g, '');
const digits = s => String(s ?? '').replace(/\D/g, '');
const last10 = s => digits(s).slice(-10);
const validPhone = p => /^01[0125][0-9]{8}$/.test(String(p || '').trim());
const nameKey = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
export const LEVELS = { critical: { ar: 'حرج', icon: '⛔' }, important: { ar: 'مهم', icon: '⚠️' } };

function nextStudentCode(){
  let max = 0;
  for(const u of repo.list('users')){ const m = String(u.code || '').match(/^EDU-(\d+)$/i); if(m) max = Math.max(max, parseInt(m[1], 10)); }
  return 'EDU-' + String(max + 1).padStart(4, '0');
}
export const groupsOfStudent = sid => repo.query('groups', g => (g.studentIds || []).includes(sid));

/** Build every duplicate index once, then reuse for all students. */
export function buildCodeMap(students){
  const m = new Map();
  for(const s of students){ const k = up(s.code); if(!k) continue; if(!m.has(k)) m.set(k, []); m.get(k).push(s); }
  return m;
}
export function buildDupIndex(students){
  const byCode = buildCodeMap(students);
  const byNameParent = new Map(), byPhone = new Map(), byName = new Map();
  const push = (map, key, s) => { if(!key) return; if(!map.has(key)) map.set(key, []); map.get(key).push(s); };
  for(const s of students){
    const nk = nameKey(s.name);
    push(byName, nk, s);
    push(byNameParent, nk + '|' + last10(s.parentPhone), s);
    const ph = last10(s.phone);
    if(ph.length >= 10) push(byPhone, ph, s);
  }
  return { byCode, byNameParent, byPhone, byName };
}
export function issuesOf(s, ctx = {}){
  if(!s || s.role !== 'student') return [];
  const out = [];
  const add = (key, level, label, why, action) => out.push({ key, level, label, why, action });
  const idx = ctx.dupIndex || null;
  const code = String(s.code || '').trim();

  if(!code) add('noCode', 'critical', 'مفيش كود', 'مش هيقدر يدخل ولا يمسح باركود.', { kind: 'fix', fix: 'genCode', label: '🔧 ولّد كود' });
  else {
    const same = idx ? (idx.byCode.get(up(code)) || []) : (ctx.codeMap?.get(up(code)) || []);
    const others = same.filter(x => x.id !== s.id);
    if(others.length) add('dupCode', 'critical', 'كود مكرر', 'نفس الكود مع: ' + others.map(o => o.name).join(' · ') + ' — الباركود هيفتح حساب غلط.', { kind: 'fix', fix: 'newCode', label: '🔧 كود جديد فريد' });
  }
  if(idx){
    const nk = nameKey(s.name);
    const sameNP = (idx.byNameParent.get(nk + '|' + last10(s.parentPhone)) || []).filter(x => x.id !== s.id);
    if(sameNP.length) add('dupStudent', 'critical', 'طالب مكرر', 'نفس الاسم ونفس رقم ولي الأمر مع: ' + sameNP.map(o => o.name + ' (' + (o.code || 'بدون كود') + ')').join(' · ') + ' — غالباً اتسجّل مرتين.', { kind: 'merge', label: '🔀 دمج/حذف' });
    const ph = last10(s.phone);
    if(ph.length >= 10){
      const sameP = (idx.byPhone.get(ph) || []).filter(x => x.id !== s.id);
      if(sameP.length) add('dupPhone', 'important', 'موبايل طالب مكرر', 'نفس رقم الطالب مع: ' + sameP.map(o => o.name).join(' · '), { kind: 'field', field: 'phone', type: 'tel', label: '✏️ صحّح' });
    }
    const sameN = (idx.byName.get(nk) || []).filter(x => x.id !== s.id);
    if(sameN.length && !sameNP.length) add('sameName', 'important', 'اسم مطابق لطالب تاني', 'نفس الاسم بالكامل مع: ' + sameN.map(o => o.name + ' (' + (o.code || '') + ')').join(' · ') + ' — ممكن يكون أخ أو تكرار. راجع رقم ولي الأمر.', { kind: 'review', label: '👀 راجع' });
  }
  if(!groupsOfStudent(s.id).length) add('noGroup', 'critical', 'مش في أي مجموعة', 'مش هيقدر يحضر ولا يتحسب له تحصيل.', { kind: 'enroll', label: '🗂️ ضمّه لمجموعة' });
  if(!String(s.grade || '').trim()) add('noGrade', 'critical', 'مفيش صف', 'الفلترة والتقارير مش هيشتغلوا صح.', { kind: 'field', field: 'grade', type: 'grade', label: '🎓 حدّد الصف' });
  if(!String(s.password || '').trim()) add('noPassword', 'critical', 'مفيش باسورد', 'مش هيقدر يدخل من جهاز تاني.', { kind: 'fix', fix: 'genPassword', label: '🔑 ولّد باسورد' });
  const ph = String(s.phone || '').trim();
  if(ph && !validPhone(ph)) add('badPhone', 'important', 'موبايل الطالب غلط', 'الرقم «' + ph + '» مش مصري صحيح.', { kind: 'field', field: 'phone', type: 'tel', label: '✏️ صحّح' });
  const pp = String(s.parentPhone || '').trim();
  if(pp && !validPhone(pp)) add('badParentPhone', 'important', 'موبايل ولي الأمر غلط', 'الرقم «' + pp + '» مش مصري صحيح.', { kind: 'field', field: 'parentPhone', type: 'tel', label: '✏️ صحّح' });
  return out;
}
export const worstLevel = issues => issues.some(i => i.level === 'critical') ? 'critical' : issues.length ? 'important' : null;
export function audit(students){
  const dupIndex = buildDupIndex(students);
  const rows = []; const byKey = new Map();
  for(const s of students){
    const issues = issuesOf(s, { dupIndex });
    if(!issues.length) continue;
    rows.push({ student: s, issues, level: worstLevel(issues) });
    for(const i of issues){ if(!byKey.has(i.key)) byKey.set(i.key, { ...i, students: [] }); byKey.get(i.key).students.push(s); }
  }
  const order = { critical: 0, important: 1 };
  rows.sort((a, b) => order[a.level] - order[b.level] || b.issues.length - a.issues.length);
  return {
    rows,
    groups: [...byKey.values()].sort((a, b) => order[a.level] - order[b.level] || b.students.length - a.students.length),
    counts: {
      students: students.length, affected: rows.length,
      critical: rows.filter(r => r.level === 'critical').length,
      important: rows.filter(r => r.level === 'important').length,
      clean: students.length - rows.length,
      duplicates: (byKey.get('dupStudent')?.students.length || 0) + (byKey.get('dupCode')?.students.length || 0)
    }
  };
}
export function applyFix(sid, key, value){
  const user = auth.getCurrentUser();
  if(!user || !['admin', 'assistant', 'teacher'].includes(user.role)) throw new Error('مش مسموح 🚫');
  const s = repo.get('users', sid);
  if(!s || s.role !== 'student') throw new Error('الطالب مش موجود');
  const patch = {}; let msg = 'اتصلّح ✅';
  if(key === 'genCode' || key === 'newCode'){
    const old = s.code;
    patch.code = nextStudentCode();
    if(old){ patch.legacyCode = s.legacyCode || old; patch.legacyCodes = [...new Set([...(s.legacyCodes || []), old])]; }
    msg = 'الكود بقى ' + patch.code + (old ? ' (القديم اتحفظ فالباركود يفضل شغال)' : '');
  } else if(key === 'genPassword'){
    const d = digits(s.phone || s.parentPhone);
    patch.password = d.slice(-6) || String(Math.floor(1000 + Math.random() * 9000));
    msg = 'الباسورد بقى ' + patch.password;
  } else if(key === 'enroll'){
    if(!value) throw new Error('اختار مجموعة');
    enrollStudent(sid, value, { source: 'health-fix' });
    msg = 'اتضمّ للمجموعة ✅';
  } else {
    const v = String(value ?? '').trim();
    if(!v) throw new Error('اكتب القيمة');
    if(['phone', 'parentPhone'].includes(key) && !validPhone(v)) throw new Error('رقم مصري صحيح مطلوب');
    patch[key] = v;
    if(key === 'grade') patch.stage = v.includes('ابتدائي') ? 'ابتدائي' : v.includes('إعدادي') ? 'إعدادي' : 'ثانوي';
  }
  if(Object.keys(patch).length) repo.set('users', sid, { ...s, ...patch, updatedAt: Date.now() });
  try { auth.auditLog('student-health-fix', sid, { key }); } catch {}
  EventBus.publish('users:changed', { id: sid, fixed: key });
  return msg;
}
export function bulkFix(key, students){
  let n = 0;
  for(const s of students){ try { if(key === 'noCode') applyFix(s.id, 'genCode'); else if(key === 'dupCode') applyFix(s.id, 'newCode'); else if(key === 'noPassword') applyFix(s.id, 'genPassword'); n++; } catch {} }
  return n;
}
export const BULKABLE = { noCode: 'ولّد كود لكل واحد', dupCode: 'كود جديد فريد لكل واحد', noPassword: 'ولّد باسورد لكل واحد' };
/** Merge a duplicate into a keeper: moves enrollments/payments/points, then removes the dup. */
export function mergeDuplicate(keepId, dupId){
  const user = auth.getCurrentUser();
  if(!user || !['admin', 'assistant'].includes(user.role)) throw new Error('الدمج للأدمن/الأسست 🚫');
  if(keepId === dupId) throw new Error('اختار طالبين مختلفين');
  const keep = repo.get('users', keepId), dup = repo.get('users', dupId);
  if(!keep || !dup) throw new Error('طالب مش موجود');
  let moved = 0;
  for(const g of repo.query('groups', g => (g.studentIds || []).includes(dupId))){
    const ids = [...new Set([...(g.studentIds || []), keepId])].filter(x => x !== dupId);
    repo.set('groups', g.id, { ...g, studentIds: ids, leaderId: g.leaderId === dupId ? keepId : g.leaderId, updatedAt: Date.now() });
    repo.remove('enrollments', 'en_' + dupId + '_' + g.id);
    repo.set('enrollments', 'en_' + keepId + '_' + g.id, { id: 'en_' + keepId + '_' + g.id, studentId: keepId, groupId: g.id, teacherId: g.teacherId, status: 'active', enrolledAt: Date.now(), source: 'merge' });
    moved++;
  }
  for(const col of ['payments', 'legacyDue', 'manualPoints', 'checkIns', 'examAttempts', 'challengeAttempts', 'storeOrders', 'disputes', 'barcodeRequests', 'leaderPayments']){
    for(const d of repo.query(col, x => x.studentId === dupId)){ repo.set(col, d.id, { ...d, studentId: keepId, mergedFrom: dupId }); moved++; }
  }
  const merged = { ...keep, legacyCodes: [...new Set([...(keep.legacyCodes || []), dup.code, dup.legacyCode].filter(Boolean))], mergedFrom: [...(keep.mergedFrom || []), dupId] };
  repo.set('users', keepId, merged);
  repo.remove('users', dupId);
  try { auth.auditLog('student-merge', keepId, { dupId, moved }); } catch {}
  for(const ev of ['users:changed', 'groups:changed', 'assignment:changed', 'ledger:refresh', 'points:added']) EventBus.publish(ev, { merged: dupId });
  return { moved, keep: merged };
}
export function groupGaps(g){
  const gaps = [];
  if(!g.teacherId) gaps.push('مفيش أستاذ');
  if(!(Array.isArray(g.schedules) ? g.schedules.filter(s => s && s.day && s.time).length : (g.day && g.time))) gaps.push('مفيش مواعيد');
  if(!(Number(g.monthlyFee) > 0)) gaps.push('مفيش شهرية');
  if(!(Number(g.expectedStudents) > 0)) gaps.push('مفيش عدد متوقع');
  if(!(Number(g.centerShare) > 0)) gaps.push('حق السنتر = 0');
  if(!(g.studentIds || []).length) gaps.push('مفيش طلاب');
  return gaps;
}