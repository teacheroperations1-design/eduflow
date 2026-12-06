// index.html boot — first-run setup / quick login / manual login / session panel.
// D-003: portal pages are HEAD-probed; missing portals keep the user on the session panel (no 404 between batches).
import { initCore, initDatabase } from '../core/init.js';
import { auth } from '../core/auth.js';
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { bootstrapAdmin } from '../core/seed.js';
import { toast } from '../ui/components/toast.js';
import { openModal, modalNote } from '../ui/components/modal.js';
import { ROLES, ROLE_LABELS } from '../core/roles.js';
import { pageUrl } from '../core/paths.js';
import { register, unregister } from '../core/scheduler.js';

const root = document.getElementById('loginRoot');
const probeCache = new Map();
const LINKS = [
  ['about.html', 'ℹ️ عن المنصة'],
  ['teachers.html', '🧑‍🏫 أساتذتنا'],
  ['register.html', '📝 طلب تسجيل'],
  ['checkin.html', '📸 تشيك-إن'],
  ['integrity.html', '🩺 فحص النزاهة']
];
const ROLE_ORDER = [ROLES.ADMIN, ROLES.ASSISTANT, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('');
const pad = n => String(n).padStart(2, '0');

main().catch(err => {
  console.error(err);
  root.innerHTML = `<div class="lg-card"><h2>⚠️ حصلت مشكلة في التحميل</h2><p class="lg-sub">${esc(err?.message || err)}</p><button class="btn btn-primary" onclick="location.reload()">🔄 إعادة المحاولة</button></div>`;
  window._pageReady = true;
});

async function main(){
  initCore();
  await initDatabase();
  startBrandClock();
  let t = 0;
  const rerender = () => { clearTimeout(t); t = setTimeout(() => render(), 200); };
  ['users:changed', 'user:created', 'seed:added', 'auth:logout'].forEach(ev => EventBus.subscribe(ev, rerender));
  await render();
  window._pageReady = true;
}

async function render(){
  unregister('lg-lock');
  const u = auth.getCurrentUser();
  if(u) return renderSession(u);
  const users = repo.list('users');
  if(!users.length) return renderSetup();
  return renderLogin(users);
}

/* ---------- first run ---------- */
function renderSetup(){
  root.innerHTML = `
  <div class="lg-card lg-anim" style="--d:.15s">
    <span class="lg-badge">🚀 أول تشغيل</span>
    <h2>يلا نفتح المنصة</h2>
    <p class="lg-sub">المنصة لسه فاضية — أنشئ <b>حساب المدير الحقيقي</b> بتاعك عشان تبدأ. مفيش أي حسابات تجريبية بتتعمل من غير موافقتك.</p>
    <div class="lg-field"><label>اسم المدير</label><input id="suName" class="input" placeholder="مثال: أ/ حباش"><span class="lg-err" id="eName"></span></div>
    <div class="lg-field"><label>رقم الموبايل</label><input id="suPhone" class="input num" inputmode="numeric" placeholder="01xxxxxxxxx"><span class="lg-err" id="ePhone"></span></div>
    <div class="lg-field"><label>الباسورد</label><input id="suPw" type="password" class="input" placeholder="6 أحرف على الأقل"><span class="lg-err" id="ePw"></span></div>
    <div class="lg-field"><label>تأكيد الباسورد</label><input id="suPw2" type="password" class="input"><span class="lg-err" id="ePw2"></span></div>
    <button class="btn btn-primary lg-submit" id="suGo">إنشاء حساب المدير ✨</button>
    <button class="lg-demo" id="suDemo">🧪 عايز تجرب الأول؟ فعّل حسابات تجريبية</button>
  </div>`;
  const $ = id => document.getElementById(id);
  const err = (id, msg) => { $(id).textContent = msg || ''; };
  $('suGo').onclick = async () => {
    err('eName'); err('ePhone'); err('ePw'); err('ePw2');
    const name = $('suName').value.trim(), phone = $('suPhone').value.trim();
    const pw = $('suPw').value, pw2 = $('suPw2').value;
    let bad = false;
    if(name.length < 2){ err('eName', 'اكتب الاسم كامل'); bad = true; }
    if(!/^01[0125][0-9]{8}$/.test(phone)){ err('ePhone', 'رقم مصري صحيح: 01xxxxxxxxx'); bad = true; }
    if(pw.length < 6){ err('ePw', '6 أحرف على الأقل'); bad = true; }
    if(pw !== pw2){ err('ePw2', 'مش متطابقين'); bad = true; }
    if(bad){ shake(); return; }
    try {
      const u = bootstrapAdmin(repo, { name, phone, password: pw });
      toast.success('اتعمل حساب المدير 🎉 كودك: ' + u.code);
      const logged = auth.quickLogin(u.id);
      await afterLogin(logged);
    } catch(e){ toast.error(e.message); shake(); }
  };
  $('suDemo').onclick = () => {
    openModal({
      title: '🧪 تفعيل الحسابات التجريبية',
      bodyHtml: modalNote('هيتعمل طقم تجريبي كامل: مدير + أسست + أستاذ + 4 طلاب + ولي أمر، مع سنتر ومجموعتين ودفعة.<br>كل الباسوردات: <b class="num">123456</b> — وتقدر تدخل فوراً من «الدخول السريع».<br>تقدر تمسح كل حاجة لاحقاً من إعدادات المنصة (منطقة الخطر).'),
      submitLabel: 'تفعيل 🚀',
      onSubmit: async (d, close) => {
        const meta = repo.get('meta', 'platform');
        repo.set('meta', 'platform', { ...meta, enableDemoAccounts: true });
        await window.EduFlow.seeder.seedIfNeeded();
        close(true);
        toast.success('الحسابات التجريبية جاهزة ⚡');
        render();
      }
    });
  };
}

/* ---------- login ---------- */
function renderLogin(users){
  const active = users.filter(u => u.active !== false);
  const meta = repo.get('meta', 'platform') || {};
  const groups = ROLE_ORDER.map(role => {
    const list = active.filter(u => u.role === role);
    if(!list.length) return '';
    const opts = list.map(u => `<option value="${esc(u.id)}">${esc(u.name)} · ${esc(u.code || u.phone || '')}</option>`).join('');
    return `<optgroup label="${ROLE_LABELS[role]}">${opts}</optgroup>`;
  }).join('');
  const chips = active.slice(0, 6).map(u => `
    <button class="lg-chip" data-quick="${esc(u.id)}">
      <span class="avatar" style="width:26px;height:26px;font-size:11px">${esc(initials(u.name))}</span>
      <span>${esc(u.name)}</span><em>${ROLE_LABELS[u.role] || u.role}</em>
    </button>`).join('');
  const locked = auth.lockRemaining() > 0;

  root.innerHTML = `
  <div class="lg-card lg-anim" style="--d:.15s" id="lgCard">
    <h2>أهلاً بعودتك 👋</h2>
    <p class="lg-sub">اختار حسابك وهتدخل فوراً، أو ادخل يدوي بالكود والباسورد.${meta.enableDemoAccounts ? ' <span class="chip warn">🧪 وضع التجريب مفعّل</span>' : ''}</p>
    ${locked ? `<div class="lg-lock">⏳ الدخول مقفول بسبب محاولات غلط — فاضل <b class="num" id="lgLock">--:--</b></div>` : ''}
    <div class="lg-field"><label>⚡ دخول سريع</label>
      <select id="lgQuick" class="input" ${locked ? 'disabled' : ''}><option value="">اختار حسابك وهتدخل فوراً…</option>${groups}</select>
    </div>
    ${chips ? `<div class="lg-chips">${chips}</div>` : ''}
    <div class="lg-divider"><span>أو ادخل يدوي</span></div>
    <form id="lgForm">
      <div class="lg-field"><label>الكود / الإيميل / الموبايل</label><input id="lgId" class="input" placeholder="EDU-0001 أو 01xxxxxxxxx" autocomplete="username"></div>
      <div class="lg-field"><label>الباسورد</label>
        <div class="lg-pw"><input id="lgPw" type="password" class="input" autocomplete="current-password"><button type="button" id="lgEye" class="lg-eye" aria-label="إظهار الباسورد">👁</button></div>
      </div>
      <button class="btn btn-primary lg-submit" id="lgGo" ${locked ? 'disabled' : ''}>دخول ←</button>
    </form>
    <div class="lg-links" id="lgLinks"></div>
  </div>`;

  const quick = async id => {
    if(!id) return;
    try {
      const u = auth.quickLogin(id);
      toast.success('أهلاً ' + u.name + ' 👋');
      await afterLogin(u);
    } catch(e){ toast.error(e.message); document.getElementById('lgQuick').value = ''; }
  };
  document.getElementById('lgQuick').onchange = e => quick(e.target.value);
  root.querySelectorAll('[data-quick]').forEach(b => b.onclick = () => quick(b.dataset.quick));
  document.getElementById('lgEye').onclick = () => {
    const p = document.getElementById('lgPw');
    p.type = p.type === 'password' ? 'text' : 'password';
  };
  document.getElementById('lgForm').onsubmit = async e => {
    e.preventDefault();
    const btn = document.getElementById('lgGo');
    btn.disabled = true; btn.textContent = 'لحظة…';
    try {
      const u = auth.login(document.getElementById('lgId').value, document.getElementById('lgPw').value);
      toast.success('أهلاً ' + u.name + ' 👋');
      await afterLogin(u);
    } catch(err){
      toast.error(err.message); shake();
      if(auth.lockRemaining() > 0) render();
      else { btn.disabled = false; btn.textContent = 'دخول ←'; }
    }
  };
  if(locked){
    const tick = () => {
      const r = auth.lockRemaining();
      if(r <= 0){ unregister('lg-lock'); render(); return; }
      const el = document.getElementById('lgLock');
      if(el) el.textContent = pad(Math.floor(r / 60000)) + ':' + pad(Math.floor(r / 1000) % 60);
    };
    tick();
    register('lg-lock', tick, 1000, { skipHidden: false });
  }
  renderLinks(document.getElementById('lgLinks'));
}

/* ---------- session panel (portal not delivered yet) ---------- */
function renderSession(u){
  const ym = new Date().getFullYear() + '-' + pad(new Date().getMonth() + 1);
  const students = repo.query('users', x => x.role === 'student' && x.active !== false).length;
  const groups = repo.list('groups').length;
  const collected = repo.list('payments').filter(p => String(p.date || '').startsWith(ym)).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  root.innerHTML = `
  <div class="lg-card lg-anim" style="--d:.1s">
    <div class="lg-sess-head">
      <span class="avatar" style="width:54px;height:54px;font-size:20px">${esc(initials(u.name))}</span>
      <div>
        <h2>أهلاً ${esc(u.name)} 👋</h2>
        <div class="lg-meta">
          <span class="chip">${ROLE_LABELS[u.role] || u.role}</span>
          ${u.code ? `<span class="chip num">${esc(u.code)}</span>` : ''}
          <span class="chip ok">● الجلسة شغالة</span>
        </div>
      </div>
    </div>
    <div class="lg-stats">
      <div class="lg-stat"><b class="num">${students}</b><span>طالب نشط</span></div>
      <div class="lg-stat"><b class="num">${groups}</b><span>مجموعة</span></div>
      <div class="lg-stat"><b class="num">${collected}</b><span>محصّل الشهر (ج)</span></div>
    </div>
    <div class="lg-actions">
      <button class="btn btn-primary" id="lgPortal">🚪 ادخل بوابة ${ROLE_LABELS[u.role] || ''}</button>
      <button class="btn btn-ghost" id="lgOut">تسجيل خروج</button>
    </div>
    <p class="lg-hint" id="lgHint">بنجهّز بوابتك…</p>
    <div class="lg-links" id="lgLinks2"></div>
  </div>`;
  document.getElementById('lgPortal').onclick = () => afterLogin(u);
  document.getElementById('lgOut').onclick = () => { auth.logout(); toast.info('اتقفلت الجلسة 👋'); render(); };
  pageExists(auth.routeFor(u.role)).then(ok => {
    const h = document.getElementById('lgHint');
    if(h) h.textContent = ok
      ? '✅ البوابة جاهزة — دوس على الزر وهتدخل.'
      : '🚧 البوابة بتتبنى دلوقتي ضمن الدفعات الجاية — هتشتغل تلقائي أول ما ملفاتها تنزل.';
  });
  renderLinks(document.getElementById('lgLinks2'));
}

/* ---------- shared helpers ---------- */
async function afterLogin(u){
  const url = auth.routeFor(u.role);
  if(await pageExists(url)) location.assign(url);
  else {
    toast.info('🚧 بوابة ' + (ROLE_LABELS[u.role] || u.role) + ' لسه بتتبنى — هتتفعّل في الدفعة الجاية');
    renderSession(u);
  }
}
async function pageExists(url){
  if(probeCache.has(url)) return probeCache.get(url);
  const ok = await fetch(url, { method: 'HEAD', cache: 'no-store' }).then(r => r.ok).catch(() => false);
  probeCache.set(url, ok);
  return ok;
}
function renderLinks(box){
  if(!box) return;
  box.innerHTML = LINKS.map(([f, label]) => `<a class="lg-link" href="${pageUrl(f)}" data-f="${f}">${label}</a>`).join('');
  box.querySelectorAll('a').forEach(async a => {
    if(!(await pageExists(a.getAttribute('href')))){
      a.classList.add('soon');
      a.insertAdjacentHTML('beforeend', ' <i>قريباً</i>');
      a.onclick = e => { e.preventDefault(); toast.info('الصفحة دي هتتفعّل في دفعة جاية 🚧'); };
    }
  });
}
function shake(){
  const c = root.querySelector('.lg-card');
  if(!c) return;
  c.classList.add('lg-shake');
  setTimeout(() => c.classList.remove('lg-shake'), 500);
}
function startBrandClock(){
  register('lg-next', () => {
    const el = document.getElementById('lgCountdown');
    if(!el) return;
    const now = new Date(), t = new Date(now);
    t.setHours(16, 0, 0, 0);
    if(t <= now) t.setDate(t.getDate() + 1);
    const s = Math.floor((t - now) / 1000);
    el.textContent = pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
  }, 1000);
}