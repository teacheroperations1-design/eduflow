// AuthManager — normalization, brute-force lock, quickLogin, contextual routing, audit, View-As hand-off.
// No super_admin: auto-migrated to admin in login / quickLogin / getCurrentUser.
import { repo } from './repo.js';
import { EventBus } from './bus.js';
import { ROLES } from './roles.js';
import { rootPath } from './paths.js';

const SESSION_KEY = 'eduflow_session';
const ATTEMPTS_KEY = 'eduflow_login_attempts';
const PREV_KEY = 'eduflow_prev_session';
const MAX_ATTEMPTS = 5, LOCK_MS = 5 * 60 * 1000;

const normKey = s => String(s ?? '').toLowerCase().replace(/[\s\-.]/g, '');
const digits = s => String(s ?? '').replace(/\D/g, '');
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

class AuthManager {
  _session(){ try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; } }
  _attempts(){ try { return JSON.parse(localStorage.getItem(ATTEMPTS_KEY) || '{"n":0,"lockUntil":0}'); } catch { return { n: 0, lockUntil: 0 }; } }
  _saveAttempts(a){ localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(a)); }
  lockRemaining(){ return Math.max(0, (this._attempts().lockUntil || 0) - Date.now()); }

  _fail(msg){
    const a = this._attempts();
    a.n = (a.n || 0) + 1;
    if(a.n >= MAX_ATTEMPTS){
      a.n = 0; a.lockUntil = Date.now() + LOCK_MS;
      this._saveAttempts(a);
      throw new Error('محاولات كتير غلط ⛔ الدخول مقفول 5 دقايق');
    }
    this._saveAttempts(a);
    throw new Error(msg || ('بيانات الدخول غير صحيحة — فاضل ' + (MAX_ATTEMPTS - a.n) + ' محاولات'));
  }
  _find(id){
    const k = normKey(id), p = digits(id);
    return repo.list('users').find(u => {
      if(k && normKey(u.code) === k) return true;
      if(k && normKey(u.email) === k) return true;
      if(p.length >= 10){
        const up = digits(u.phone);
        if(up.length >= 10 && up.slice(-10) === p.slice(-10)) return true;
      }
      return false;
    }) || null;
  }
  _migrate(u){ return u.role === 'super_admin' ? repo.set('users', u.id, { ...u, role: ROLES.ADMIN }) : u; }
  _start(u){
    u = this._migrate(u);
    localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: u.id, role: u.role, name: u.name, at: Date.now() }));
    localStorage.removeItem(ATTEMPTS_KEY);
    EventBus.publish('auth:login', { userId: u.id, role: u.role });
    return u;
  }

  login(id, pw){
    if(this.lockRemaining() > 0)
      throw new Error('الدخول مقفول مؤقتاً ⏳ فاضل ' + Math.ceil(this.lockRemaining() / 60000) + ' دقيقة');
    const u = this._find(id);
    if(!u) this._fail();
    if(u.active === false) this._fail('الحساب ده موقوف ⛔ كلّم الإدارة');
    if(String(u.password || '') !== String(pw || '')) this._fail();
    const user = this._start(u);
    this.auditLog('login', user.id, { role: user.role });
    return user;
  }
  quickLogin(userId){
    let u = repo.get('users', userId);
    if(!u) throw new Error('الحساب مش موجود');
    if(u.active === false) throw new Error('الحساب ده موقوف ⛔');
    u = this._start(u);
    this.auditLog('quick-login', u.id, { role: u.role });
    return u;
  }
  getCurrentUser(){
    const s = this._session();
    if(!s) return null;
    let u = repo.get('users', s.userId);
    if(!u){ this.clearSession(); return null; }
    if(u.role === 'super_admin'){
      u = this._migrate(u);
      s.role = u.role;
      localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    }
    if(u.active === false){ this.clearSession(); return null; }
    return u;
  }
  isAuthed(){ return !!this.getCurrentUser(); }
  logout(){
    const s = this._session();
    if(s) this.auditLog('logout', s.userId, {});
    this.clearSession();
    EventBus.publish('auth:logout', {});
  }
  clearSession(){ localStorage.removeItem(SESSION_KEY); }
  requireRole(roles = []){
    const u = this.getCurrentUser();
    if(!u){ this.goLogin(); return null; }
    if(roles.length && !roles.includes(u.role)){ location.replace(this.routeFor(u.role)); return null; }
    return u;
  }
  routeFor(role){
    const map = { admin: 'admin.html', assistant: 'assistant.html', teacher: 'teacher.html', student: 'student.html', parent: 'parent.html' };
    const file = map[role] || 'student.html';
    return location.pathname.includes('/pages/') ? file : 'pages/' + file;
  }
  goLogin(){ location.href = rootPath() + 'index.html'; }

  /* ---- View As (admin impersonation with safe return) ---- */
  viewAsOrigin(){ try { return JSON.parse(localStorage.getItem(PREV_KEY) || 'null'); } catch { return null; } }
  isViewing(){ return !!this.viewAsOrigin(); }
  viewAs(userId){
    const me = this.getCurrentUser();
    if(!me || me.role !== 'admin') throw new Error('الـ View As للأدمن بس 🚫');
    const target = repo.get('users', userId);
    if(!target) throw new Error('الحساب مش موجود');
    if(target.id === me.id) throw new Error('أنت داخل بالحساب ده بالفعل');
    localStorage.setItem(PREV_KEY, JSON.stringify({ ...this._session(), savedAt: Date.now() }));
    const u = this.quickLogin(userId);
    this.auditLog('view-as', userId, { by: me.id });
    return u;
  }
  returnFromViewAs(){
    const prev = this.viewAsOrigin();
    if(!prev) throw new Error('مفيش جلسة أصلية محفوظة');
    localStorage.removeItem(PREV_KEY);
    localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: prev.userId, role: prev.role, name: prev.name, at: Date.now() }));
    EventBus.publish('auth:login', { userId: prev.userId, role: prev.role, returned: true });
    this.auditLog('view-as-return', prev.userId, {});
    return this.getCurrentUser();
  }
  endViewAs(){ localStorage.removeItem(PREV_KEY); }

  auditLog(action, target, details = {}){
    const s = this._session();
    const id = uid('al_');
    repo.set('auditLog', id, { id, action, target, details, by: s?.userId || null, at: Date.now() });
  }
  auditRecent(n = 50){ return repo.list('auditLog').sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, n); }
}

export const auth = new AuthManager();
export { AuthManager };
export const login = (id, pw) => auth.login(id, pw);
export const quickLogin = id => auth.quickLogin(id);
export const getCurrentUser = () => auth.getCurrentUser();
export const isAuthed = () => auth.isAuthed();
export const logout = () => auth.logout();
export const requireRole = roles => auth.requireRole(roles);
export const routeFor = role => auth.routeFor(role);
export const goLogin = () => auth.goLogin();
export const clearSession = () => auth.clearSession();
export const auditLog = (a, t, d) => auth.auditLog(a, t, d);
export const auditRecent = n => auth.auditRecent(n);
export const viewAs = id => auth.viewAs(id);
export const isViewing = () => auth.isViewing();
export const returnFromViewAs = () => auth.returnFromViewAs();