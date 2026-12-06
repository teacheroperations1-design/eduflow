// Unified login — ONE identity field + ONE secret; role detected automatically.
// All optional modules load defensively so a missing export can never blank the page.
import { repo } from '../core/repo.js';
import { auth } from '../core/auth.js';
import { initCore, initDatabase, applyBranding } from '../core/init.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const digits = s => String(s ?? '').replace(/\D/g, '');
const last10 = s => digits(s).slice(-10);
const norm = s => String(s ?? '').trim().toUpperCase().replace(/[\s\-_.]/g, '');
const ATT_KEY = 'eduflow_login_attempts';
const MAX_ATT = 6, LOCK_MS = 60000;
const ICON = new URL('../../icon.svg', import.meta.url).href;
const PAGE = n => new URL('../../pages/' + n, import.meta.url).href;
const ROOT_PAGE = n => new URL('../../' + n, import.meta.url).href;

const ROLE_META = {
  student:   { ar:'طالب',    icon:'🎓', hue:'#7c6df2', secret:'الباسورد',      hint:'الباسورد اللي أخدته من السنتر' },
  teacher:   { ar:'أستاذ',   icon:'🧑‍🏫', hue:'#22d3ee', secret:'الباسورد',      hint:'باسورد حساب الأستاذ' },
  assistant: { ar:'مساعد',   icon:'🧑‍💼', hue:'#10b981', secret:'الباسورد',      hint:'باسورد حساب المساعد' },
  admin:     { ar:'مدير',    icon:'🛡️', hue:'#f59e0b', secret:'الباسورد',      hint:'باسورد مدير المنصة' },
  parent:    { ar:'ولي أمر', icon:'👨‍👩‍👦', hue:'#ec4899', secret:'كود المتابعة', hint:'4 أرقام — بتلاقيها في ملف ابنك' }
};

let toast = { success:()=>{}, error:()=>{}, info:()=>{}, warning:()=>{} };
let confetti = () => {};
let personImage = null, initialAvatar = null;

const S = { busy:false, showSecret:false, users:[] };
const attempts = () => { try { return JSON.parse(localStorage.getItem(ATT_KEY) || '{"n":0,"at":0}'); } catch { return { n:0, at:0 }; } };
const bumpFail = () => { const a = attempts(); const n = (Date.now() - a.at < LOCK_MS ? a.n : 0) + 1; try { localStorage.setItem(ATT_KEY, JSON.stringify({ n, at:Date.now() })); } catch {} return n; };
const clearFail = () => { try { localStorage.removeItem(ATT_KEY); } catch {} };
const lockedFor = () => { const a = attempts(); if(a.n < MAX_ATT) return 0; const l = LOCK_MS - (Date.now() - a.at); return l > 0 ? Math.ceil(l / 1000) : 0; };
const avatarFallback = (name, size = 38) => {
  if(initialAvatar) return initialAvatar(name, size);
  const t = String(name || '?').trim().split(/\s+/).slice(0,2).map(w => w[0] || '').join('') || '?';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="#7c6df2"/><text x="32" y="41" font-family="Cairo,sans-serif" font-size="24" font-weight="800" fill="#fff" text-anchor="middle">${t.replace(/[<>&]/g,'')}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
};

window.__lgBooted = true;
window._pageReady = true;
main();

async function main(){
  try {
    initCore();
    await initDatabase();
    try { await applyBranding(); } catch {}
  } catch(e){ console.info('[login init]', e?.message); }
  // optional modules — never fatal
  try { const m = await import('../ui/components/toast.js'); if(m.toast) toast = m.toast; } catch {}
  try { const m = await import('../ui/components/confetti.js'); if(typeof m.confetti === 'function') confetti = m.confetti; } catch {}
  try { const m = await import('../core/images.js'); personImage = m.personImage; initialAvatar = m.initialAvatar; } catch {}
  try {
    const me = auth.getCurrentUser();
    if(me && me.active !== false){ location.replace(auth.routeFor(me.role)); return; }
  } catch {}
  try { S.users = repo.list('users'); } catch { S.users = []; }
  paint();
}
function identify(raw){
  const v = String(raw || '').trim();
  if(v.length < 3) return null;
  const k = norm(v), ph = last10(v), low = v.toLowerCase();
  const U = S.users;
  const byCode = U.find(u => norm(u.code) === k || norm(u.legacyCode) === k || norm(u.studentId) === k || (u.legacyCodes || []).some(c => norm(c) === k));
  if(byCode) return { user:byCode, via:'code', secret:byCode.role === 'parent' ? 'access' : 'password' };
  if(ph.length >= 10){
    const staff = U.find(u => ['admin','assistant','teacher'].includes(u.role) && last10(u.phone) === ph);
    if(staff) return { user:staff, via:'phone', secret:'password' };
    const par = U.find(u => u.role === 'parent' && last10(u.phone) === ph);
    if(par) return { user:par, via:'phone', secret:'access' };
    const kid = U.find(u => u.role === 'student' && last10(u.parentPhone) === ph);
    if(kid) return { user:null, kid, via:'parentPhone', secret:'access', canCreate:true };
    const own = U.find(u => u.role === 'student' && last10(u.phone) === ph);
    if(own) return { user:own, via:'phone', secret:'password' };
  }
  if(v.includes('@')){
    const byMail = U.find(u => String(u.email || '').toLowerCase() === low);
    if(byMail) return { user:byMail, via:'email', secret:byMail.role === 'parent' ? 'access' : 'password' };
  }
  return null;
}
function paint(){
  const brand = window.EduFlow?.brand || {};
  let mirror = {};
  try { mirror = JSON.parse(localStorage.getItem('eduflow_brand') || '{}'); } catch {}
  const name = brand.name || mirror.name || 'EduFlow';
  const company = brand.company || mirror.company || 'Habbash Group';
  const phone = brand.supportPhone || mirror.supportPhone || '01505497845';
  const logo = brand.logoUrl || ICON;
  const lock = lockedFor();
  let students = 0, groups = 0, teachers = 0, centers = 0;
  try {
    students = S.users.filter(u => u.role === 'student').length;
    teachers = S.users.filter(u => u.role === 'teacher').length;
    groups = repo.list('groups').length;
    centers = repo.list('centers').length;
  } catch {}
  const root = document.getElementById('loginRoot');
  if(!root) return;
  root.innerHTML = `<div class="lg">
    <button class="lg-theme" data-theme title="تبديل الثيم">${document.documentElement.dataset.theme === 'light' ? '🌙' : '☀️'}</button>
    <aside class="lg-show">
      <div class="lg-mesh"></div><div class="lg-orb o1"></div><div class="lg-orb o2"></div><div class="lg-orb o3"></div>
      <div class="lg-grid"></div><div class="lg-grain"></div>
      <div class="lg-showin">
        <div class="lg-brand">
          <img src="${esc(logo)}" alt="" data-brand-logo>
          <div class="bt"><b data-brand-name>${esc(name)}</b><small data-brand-company>${esc(company)}</small></div>
        </div>
        <div class="lg-pitch">
          <span class="lg-eyebrow"><span class="dot"></span> منصة السناتر الذكية</span>
          <h1>كل حاجة عن الطالب<br>في <em>مكان واحد</em></h1>
          <p>حضور بالباركود · تحصيل منظّم بمربعات الحصص · امتحانات أونلاين بتصحيح فوري · نقاط وجوايز · ومتابعة كاملة لولي الأمر من موبايله.</p>
        </div>
        <div class="lg-feats">
          <div class="lg-feat"><i>📸</i><div><b>حضور بالباركود</b><small>الطالب يمسح كارنيهه — حضور في ثانية</small></div></div>
          <div class="lg-feat"><i>💰</i><div><b>دفتر تحصيل</b><small>مربعات · مطالبات · تسوية شهرية</small></div></div>
          <div class="lg-feat"><i>📝</i><div><b>امتحانات</b><small>5 أنواع أسئلة · تصحيح تلقائي</small></div></div>
          <div class="lg-feat"><i>👨‍👩‍👦</i><div><b>ولي الأمر</b><small>يتابع حضور ودرجات ومدفوعات ابنه</small></div></div>
        </div>
        <div class="lg-stats">
          <div class="lg-stat"><b>${students}</b><span>طالب</span></div>
          <div class="lg-stat"><b>${groups}</b><span>مجموعة</span></div>
          <div class="lg-stat"><b>${teachers}</b><span>أستاذ</span></div>
          <div class="lg-stat"><b>${centers}</b><span>سنتر</span></div>
        </div>
        <div class="lg-showfoot">
          الدخول موحّد — اكتب كودك أو موبايلك والمنصة تعرف دورك تلقائياً.<br>
          الدعم <a href="https://wa.me/${String(phone).replace(/\D/g,'').replace(/^0/,'2')}" target="_blank" rel="noopener">${esc(phone)}</a>
          · <a href="${PAGE('about.html')}">من نحن</a>
        </div>
      </div>
    </aside>
    <main class="lg-form">
      <div class="lg-box">
        <div class="lg-mbrand">
          <img src="${esc(logo)}" alt="" data-brand-logo>
          <b data-brand-name>${esc(name)}</b>
        </div>
        <div class="lg-card" id="lgCard">
          <div class="lg-head"><h2>أهلاً بيك 👋</h2><p>اكتب كودك أو موبايلك — إحنا نعرف دورك</p></div>
          ${lock ? `<div class="lg-msg warn show">🔒 محاولات كتير غلط. استنى <b>${lock}</b> ثانية.</div>` : ''}
          <div class="lg-msg" id="lgMsg"></div>
          <form id="lgForm" autocomplete="on">
            <div class="lg-f">
              <label>🪪 الكود أو الموبايل أو الإيميل</label>
              <input id="lgId" name="identity" placeholder="EDU-8532 · 01xxxxxxxxx · name@mail.com" autocomplete="username" ${lock ? 'disabled' : ''} required>
              <div class="lg-hint">كود الطالب على الكارنيه · الموظف بكوده أو موبايله · ولي الأمر بموبايله المسجّل</div>
            </div>
            <div class="lg-detect" id="lgDetect">
              <div class="lg-dav" id="lgDav">🔍</div>
              <div class="lg-dtx"><b id="lgDname">في انتظار الكتابة…</b><small id="lgDsub">المنصة هتحدد دورك تلقائياً</small></div>
            </div>
            <div class="lg-f">
              <label id="lgSecretLabel">🔑 الباسورد</label>
              <div class="lg-inwrap">
                <input id="lgSecret" name="secret" type="${S.showSecret ? 'text' : 'password'}" placeholder="••••••" autocomplete="current-password" ${lock ? 'disabled' : ''} required>
                <button type="button" class="lg-eye" data-eye>${S.showSecret ? '🙈' : '👁️'}</button>
              </div>
              <div class="lg-hint" id="lgSecretHint">اكتب الكود الأول عشان نعرف نوع السر المطلوب</div>
            </div>
            <button class="lg-btn" type="submit" id="lgSubmit" ${S.busy || lock ? 'disabled' : ''}>
              ${S.busy ? '<span class="lg-spin"></span> بنتحقق…' : '🔑 دخول'}
            </button>
          </form>
          <div class="lg-alt">
            <a href="${ROOT_PAGE('student-qr.html')}">📸 امسح الكارنيه</a>
            <a href="${PAGE('register.html')}">📝 سجّل جديد</a>
          </div>
        </div>
        <div class="lg-foot">
          ناسي الباسورد؟ كلّم تيم الأستاذ يبعته لك.<br>
          <a href="${PAGE('about.html')}">من نحن</a> · <a href="${PAGE('teachers.html')}">الأساتذة</a> · <a href="${ROOT_PAGE('index.html')}">الرئيسية</a>
        </div>
      </div>
    </main>
  </div>`;
  bind();
}
function bind(){
  const q = s => document.querySelector(s);
  const idIn = q('#lgId'), secIn = q('#lgSecret');
  q('[data-theme]')?.addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('eduflow_theme', t); } catch {}
    const id = idIn?.value || '', sec = secIn?.value || '';
    paint();
    const a = q('#lgId'), b = q('#lgSecret');
    if(a) a.value = id; if(b) b.value = sec;
    detect(id);
  });
  q('[data-eye]')?.addEventListener('click', () => {
    S.showSecret = !S.showSecret;
    const id = idIn?.value || '', sec = secIn?.value || '';
    paint();
    const a = q('#lgId'), b = q('#lgSecret');
    if(a) a.value = id; if(b) b.value = sec;
    detect(id); b?.focus();
  });
  let dt = 0;
  idIn?.addEventListener('input', () => { clearTimeout(dt); dt = setTimeout(() => detect(idIn.value), 160); });
  idIn?.addEventListener('blur', () => detect(idIn.value));
  q('#lgForm')?.addEventListener('submit', onSubmit);
  setTimeout(() => idIn?.focus(), 140);
}
async function detect(raw){
  const box = document.getElementById('lgDetect');
  const av = document.getElementById('lgDav');
  const nm = document.getElementById('lgDname');
  const sb = document.getElementById('lgDsub');
  const lbl = document.getElementById('lgSecretLabel');
  const hint = document.getElementById('lgSecretHint');
  const btn = document.getElementById('lgSubmit');
  if(!box || !av || !nm || !sb) return;
  const v = String(raw || '').trim();
  const oldBadge = box.querySelector('.lg-role');
  if(v.length < 3){
    box.className = 'lg-detect';
    box.style.removeProperty('--dh'); box.style.removeProperty('--dbg');
    av.innerHTML = '🔍';
    nm.textContent = 'في انتظار الكتابة…';
    sb.textContent = 'المنصة هتحدد دورك تلقائياً';
    if(lbl) lbl.textContent = '🔑 الباسورد';
    if(hint) hint.textContent = 'اكتب الكود الأول عشان نعرف نوع السر المطلوب';
    btn?.classList.remove('ready');
    oldBadge?.remove();
    return;
  }
  const hit = identify(v);
  if(!hit){
    box.className = 'lg-detect miss';
    av.innerHTML = '❓';
    nm.textContent = 'مش لاقي الحساب';
    sb.textContent = 'راجع الكود أو الموبايل — أو سجّل جديد';
    if(lbl) lbl.textContent = '🔑 الباسورد';
    if(hint) hint.textContent = 'الحساب مش موجود بالبيانات دي';
    btn?.classList.remove('ready');
    oldBadge?.remove();
    return;
  }
  const u = hit.user;
  const role = u?.role || 'parent';
  const meta = ROLE_META[role] || ROLE_META.student;
  box.className = 'lg-detect hit';
  box.style.setProperty('--dh', meta.hue + '77');
  box.style.setProperty('--dbg', meta.hue + '1a');
  box.style.setProperty('--rbg', meta.hue + '2e');
  box.style.setProperty('--rc', meta.hue);
  box.style.setProperty('--rbd', meta.hue + '66');
  if(u){
    nm.textContent = u.name || '—';
    sb.textContent = [u.grade, u.code, u.subject].filter(Boolean).join(' · ')
      || (hit.via === 'phone' ? 'دخل بالموبايل' : hit.via === 'email' ? 'دخل بالإيميل' : 'دخل بالكود');
    av.innerHTML = meta.icon;
    if(personImage){
      try { const src = await personImage(u, { size:38 }); av.innerHTML = `<img src="${src}" alt="">`; } catch {}
    } else {
      av.innerHTML = `<img src="${avatarFallback(u.name)}" alt="">`;
    }
  } else {
    nm.textContent = 'ولي أمر ' + String(hit.kid?.name || '').split(' ')[0];
    sb.textContent = 'مربوط بـ' + (hit.kid?.name || '—') + ' · هيتعمل حساب تلقائياً';
    av.innerHTML = meta.icon;
  }
  oldBadge?.remove();
  const badge = document.createElement('span');
  badge.className = 'lg-role';
  badge.textContent = meta.icon + ' ' + meta.ar;
  box.appendChild(badge);
  if(lbl) lbl.textContent = (role === 'parent' ? '🔢 ' : '🔑 ') + meta.secret;
  if(hint) hint.textContent = meta.hint;
  const sec = document.getElementById('lgSecret');
  if(sec){ sec.placeholder = role === 'parent' ? '••••' : '••••••'; sec.maxLength = role === 'parent' ? 8 : 64; }
  btn?.classList.add('ready');
}
async function onSubmit(e){
  e.preventDefault();
  if(S.busy || lockedFor()) return;
  const id = document.getElementById('lgId')?.value.trim() || '';
  const secret = document.getElementById('lgSecret')?.value || '';
  if(!id || !secret){ show('اكتب البيانات كاملة', 'err'); return; }
  const hit = identify(id);
  if(!hit){ show('الحساب مش موجود — راجع الكود أو الموبايل', 'err'); shake(); return; }
  S.busy = true;
  const btn = document.getElementById('lgSubmit');
  if(btn){ btn.disabled = true; btn.innerHTML = '<span class="lg-spin"></span> بنتحقق…'; }
  await new Promise(r => setTimeout(r, 280));
  let user = hit.user;
  if(!user && hit.canCreate){
    const kid = hit.kid;
    if(String(kid.parentAccess || '') !== String(secret)){ fail('كود المتابعة غلط — خده من ملف ابنك أو من الإدارة'); return; }
    const nid = 'u_' + Date.now() + '_p' + Math.random().toString(36).slice(2, 5);
    user = { id:nid, role:'parent', name:kid.parentName || ('ولي أمر ' + String(kid.name || '').split(' ')[0]),
      phone:digits(id), parentAccess:String(secret), password:String(secret), active:true, createdAt:Date.now(), devices:[] };
    try { repo.set('users', nid, user); S.users = repo.list('users'); } catch {}
  } else {
    const expected = hit.secret === 'access' ? String(user.parentAccess || user.password || '') : String(user.password || '');
    if(!expected){ fail('الحساب مفيهوش سر مسجّل — كلّم الإدارة'); return; }
    if(expected !== String(secret)){ fail('السر غلط — راجعه وحاول تاني'); return; }
  }
  if(user.active === false){ fail('الحساب موقوف — كلّم الإدارة'); return; }
  clearFail();
  try { auth.login(user.id); } catch { try { auth.quickLogin(user.id); } catch {} }
  show('أهلاً ' + String(user.name || '').split(' ')[0] + ' ✅ بنفتح لوحتك…', 'ok');
  try { confetti(110); } catch {}
  if(btn) btn.innerHTML = '✅ اتفتح';
  let target = PAGE('login.html');
  try { target = auth.routeFor(user.role); } catch {}
  setTimeout(() => location.replace(target), 620);
}
function fail(msg){
  S.busy = false;
  const n = bumpFail();
  show(n >= MAX_ATT ? '🔒 محاولات كتير — استنى دقيقة' : msg, 'err');
  shake();
  const btn = document.getElementById('lgSubmit');
  if(btn){ btn.disabled = false; btn.innerHTML = '🔑 دخول'; }
  const sec = document.getElementById('lgSecret');
  if(sec){ sec.value = ''; sec.focus(); }
  if(lockedFor()) setTimeout(paint, 1000);
}
function show(text, kind){
  const m = document.getElementById('lgMsg');
  if(!m) return;
  m.className = 'lg-msg ' + kind + ' show';
  m.textContent = text;
}
function shake(){
  const c = document.getElementById('lgCard');
  c?.classList.add('shake');
  setTimeout(() => c?.classList.remove('shake'), 440);
}