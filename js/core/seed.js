// SeedManager — ensurePlatform (meta + super_admin migration ONLY).
// Demo accounts only when meta.enableDemoAccounts === true (explicit user opt-in, D-002).
// bootstrapAdmin: real first-run admin creation (D-001) — core layer, not UI→repo.
import { EventBus } from './bus.js';
import { ROLES } from './roles.js';

const isoToday = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

const DEFAULT_META = {
  id: 'platform',
  name: 'EduFlow',
  company: 'Habbash Group',
  supportPhone: '01505497845',
  notesStoreUrl: '',
  generalWaLink: '',
  enableDemoAccounts: false,
  autoRules: {},
  pointsRules: { attendance: 5, eval: 5, interaction: 2, dailyLimit: 50 },
  storeConfig: {
    enabled: true,
    loot: {
      enabled: true, appearChance: 0.35, cost: 10, openFrom: 16, openTo: 22,
      prizes: [
        { kind: 'points', icon: '✨', label: '5 نقاط', points: 5, weight: 40 },
        { kind: 'points', icon: '🔥', label: '10 نقاط', points: 10, weight: 30 },
        { kind: 'points', icon: '💎', label: '20 نقطة', points: 20, weight: 15 },
        { kind: 'voucher', icon: '🎟️', label: 'خصم 10% على الشهرية', points: 0, weight: 10 },
        { kind: 'points', icon: '👑', label: '50 نقطة!', points: 50, weight: 5 }
      ]
    }
  },
  branding: {
    name: 'EduFlow', company: 'Habbash Group', supportPhone: '01505497845',
    logoUrl: '', primaryColor: '#6366f1', accentColor: '#a78bfa',
    font: 'Cairo', aboutText: '', facebook: ''
  },
  notifyPolicy: {}
};

export async function ensurePlatform(repo){
  const supers = repo.query('users', u => u.role === 'super_admin');
  for(const u of supers) repo.set('users', u.id, { ...u, role: ROLES.ADMIN });
  if(supers.length) EventBus.publish('users:changed', { migrated: supers.length });

  const meta = repo.get('meta', 'platform');
  if(!meta){
    repo.set('meta', 'platform', { ...DEFAULT_META });
  } else {
    const merged = {
      ...DEFAULT_META, ...meta,
      branding: { ...DEFAULT_META.branding, ...(meta.branding || {}) },
      storeConfig: { ...DEFAULT_META.storeConfig, ...(meta.storeConfig || {}) },
      pointsRules: { ...DEFAULT_META.pointsRules, ...(meta.pointsRules || {}) },
      notifyPolicy: { ...(meta.notifyPolicy || {}) }
    };
    if(JSON.stringify(merged) !== JSON.stringify(meta)) repo.set('meta', 'platform', merged);
  }
  return repo.get('meta', 'platform');
}

export class SeedManager {
  constructor(repo){ this.repo = repo; }
  async seedIfNeeded(){
    const meta = await ensurePlatform(this.repo);
    if(meta.enableDemoAccounts === true && this.repo.list('users').length === 0){
      this._seedDemo();
      EventBus.publish('users:changed', { demo: true });
      EventBus.publish('seed:added', { demo: true });
    }
    return meta;
  }
  _seedDemo(){
    const r = this.repo, now = Date.now(), today = isoToday();
    const base = { active: true, password: '123456', createdAt: now, streaks: { attendance: 0 } };
    const put = (col, doc) => r.set(col, doc.id, doc);

    put('users', { ...base, id: 'u_adm_1', role: 'admin', name: 'مدير المنصة', code: 'ADM-0001', phone: '01505497845', email: 'admin@eduflow.app' });
    put('users', { ...base, id: 'u_tch_1', role: 'teacher', name: 'أ/ محمد حسن', code: 'TCH-0001', phone: '01011112222', email: 'mohamed@eduflow.app', subject: 'الرياضيات', stage: 'ثانوي' });
    put('users', { ...base, id: 'u_ast_1', role: 'assistant', name: 'سارة إبراهيم', code: 'AST-0001', phone: '01033334444', email: '', teacherId: 'u_tch_1' });
    put('users', { ...base, id: 'u_par_1', role: 'parent', name: 'محمود عبدالله', code: '', phone: '01055556666', email: '' });

    const stu = (id, n, code, phone, grade, extra = {}) =>
      put('users', { ...base, id, role: 'student', name: n, code, phone, email: '', stage: 'ثانوي', grade, school: 'مدرسة المنصورة الثانوية', address: 'المنصورة — حي الجامعة', ...extra });
    stu('u_stu_1', 'أحمد محمود', 'EDU-0001', '01111111111', 'الصف الأول الثانوي', { parentId: 'u_par_1', parentPhone: '01055556666', parentName: 'محمود عبدالله', streaks: { attendance: 3 } });
    stu('u_stu_2', 'منى محمود', 'EDU-0002', '01122223333', 'الصف الأول الثانوي', { parentId: 'u_par_1', parentPhone: '01055556666', parentName: 'محمود عبدالله' });
    stu('u_stu_3', 'يوسف عادل', 'EDU-0003', '01144445555', 'الصف الأول الثانوي', { parentPhone: '01077778888', parentName: 'عادل إبراهيم' });
    stu('u_stu_4', 'سلمى خالد', 'EDU-0004', '01166667777', 'الصف الثالث الثانوي', { parentPhone: '01099990000', parentName: 'خالد سمير' });

    put('centers', { id: 'c_demo_1', name: 'سنتر النور', manager: 'أ/ سامي', phone: '01098765432', address: 'شارع الجمهورية — المنصورة', capacity: 120, shareDefault: 60, shareByStage: { 'ثانوي': 70, 'إعدادي': 60, 'ابتدائي': 50 }, notes: '', whatsappLink: '', active: true, createdAt: now });

    const g = (id, name, grade, fee, duration, spm, schedules, studentIds, leaderId) =>
      put('groups', { id, name, teacherId: 'u_tch_1', center: 'سنتر النور', centerShare: 70, stage: 'ثانوي', grade, monthlyFee: fee, duration, sessionsPerMonth: spm, expectedStudents: 20, capacity: 20, warnAt: 4, whatsappLink: '', schedules, day: schedules[0].day, time: schedules[0].time, studentIds, leaderId: leaderId || null, frozen: false, createdAt: now, updatedAt: now });
    g('g_demo_1', 'رياضة — أولى ثانوي (سبت/ثلاثاء)', 'الصف الأول الثانوي', 200, 60, 8,
      [{ day: 'Saturday', time: '16:00' }, { day: 'Tuesday', time: '16:00' }],
      ['u_stu_1', 'u_stu_2', 'u_stu_3'], 'u_stu_1');
    g('g_demo_2', 'رياضة — تالتة ثانوي (خميس)', 'الصف الثالث الثانوي', 250, 120, 4,
      [{ day: 'Thursday', time: '18:00' }], ['u_stu_4']);

    for(const gid of ['g_demo_1', 'g_demo_2']){
      const grp = r.get('groups', gid);
      for(const sid of grp.studentIds)
        put('enrollments', { id: 'en_' + sid + '_' + gid, studentId: sid, groupId: gid, teacherId: 'u_tch_1', status: 'active', enrolledAt: now, source: 'seed' });
      put('cycles', { id: gid, months: {} });
    }
    put('cycles', { id: 'meta', countingActive: true, countingSince: today });
    put('payments', { id: 'pay_demo_1', studentId: 'u_stu_1', groupId: 'g_demo_1', cycle: 'cycle-01', amount: 200, date: today, note: 'دفعة تجريبية', by: 'u_ast_1', byName: 'سارة إبراهيم', at: now });
    put('notifications', { id: 'nt_demo_1', targetRole: 'student', title: 'أهلاً بيك في EduFlow 🎉', message: 'لوحتك جاهزة — اتفرج على مجموعاتك ونقاطك.', type: 'info', priority: 'normal', meta: { event: 'welcome', section: 'home' }, read: false, at: now });
  }
}

export function bootstrapAdmin(repo, { name, phone, password }){
  const n = String(name || '').trim();
  if(n.length < 2) throw new Error('اكتب اسم المدير كامل ✍️');
  if(!/^01[0125][0-9]{8}$/.test(String(phone || '').trim())) throw new Error('رقم موبايل مصري صحيح مطلوب (01xxxxxxxxx) 📱');
  if(String(password || '').length < 6) throw new Error('الباسورد 6 أحرف على الأقل 🔒');
  if(repo.list('users').length > 0) throw new Error('في حسابات موجودة بالفعل — استخدم الدخول');
  const id = 'u_adm_' + Date.now().toString(36);
  const u = {
    id, role: ROLES.ADMIN, name: n, code: 'ADM-0001',
    phone: String(phone).trim(), email: '', password: String(password),
    active: true, stage: '', grade: '', school: '', address: '',
    streaks: { attendance: 0 }, createdAt: Date.now()
  };
  repo.set('users', id, u);
  const aid = 'al_' + Date.now().toString(36);
  repo.set('auditLog', aid, { id: aid, action: 'bootstrap-admin', target: id, details: { code: u.code }, by: id, at: Date.now() });
  EventBus.publish('user:created', { user: u });
  EventBus.publish('users:changed', {});
  return u;
}