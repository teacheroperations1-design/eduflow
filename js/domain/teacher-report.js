// Teacher reports — monitoring view for admin/assistant (read-only aggregation).
import { repo } from '../core/repo.js';
import { auth } from '../core/auth.js';
import { getAssignment } from './assignments.js';
import * as money from './money.js';
import * as cycles from './cycles.js';
import * as attendance from './attendance.js';

export function teacherReport(teacherId, ym = money.nowYM()){
  const teacher = repo.get('users', teacherId);
  if(!teacher || teacher.role !== 'teacher') throw new Error('الأستاذ مش موجود');
  const groups = repo.query('groups', g => g.teacherId === teacherId);
  const rows = money.perGroup(groups, ym);
  const sum = k => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const ids = new Set();
  for(const g of groups) for(const s of (g.studentIds || [])) ids.add(s);
  let present = 0, total = 0, sessions = 0;
  for(const g of groups){
    const st = attendance.groupMonthStats(g.id, ym);
    present += st.present + st.late;
    total += st.present + st.late + st.absent;
    sessions += st.sessions;
  }
  const gids = new Set(groups.map(g => g.id));
  const examsTaken = repo.list('examAttempts').filter(a => gids.has(a.groupId) && String(new Date(a.at).toISOString().slice(0, 7)) === ym).length;
  const posts = repo.list('classPosts').filter(p => gids.has(p.groupId) && String(p.date || '').startsWith(ym)).length;
  const settle = groups.reduce((s, g) => s + cycles.pendingSessionDates(g).length, 0);
  return {
    teacher, groups: groups.length, students: ids.size,
    collected: sum('collected'), expected: sum('expected'), arrears: sum('arrears'),
    share: sum('share'), net: sum('net'),
    attendancePct: total ? Math.round(present * 100 / total) : 0,
    sessions, examsTaken, posts, settle,
    perGroup: rows
  };
}

export function allTeachersReport(ym = money.nowYM()){
  return repo.query('users', u => u.role === 'teacher' && u.active !== false)
    .map(t => teacherReport(t.id, ym))
    .sort((a, b) => b.net - a.net);
}

export function reportFor(user = auth.getCurrentUser(), ym){
  if(!user) return [];
  if(user.role === 'admin') return allTeachersReport(ym);
  if(user.role === 'teacher') return [teacherReport(user.id, ym)];
  if(user.role === 'assistant'){
    const t = getAssignment(user.id);
    return t ? [teacherReport(t, ym)] : [];
  }
  return [];
}