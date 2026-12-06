// Student settings — profile · security · notifications · appearance · devices · my data.
// Self-styled with an isolated `st-` namespace. Every save goes through repo + events.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { openModal, textField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import * as profile from '../../domain/profile.js';
import * as notify from '../../domain/notify.js';
import * as push from '../../core/push.js';
import { applyTheme, getTheme } from '../../core/theme.js';

const CSS = `
.st-wrap{display:flex;flex-direction:column;gap:14px;font-family:var(--font-ar,'Cairo',sans-serif)}
.st-tabs{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}
.st-tabs::-webkit-scrollbar{display:none}
.st-tab{flex:none;padding:9px 15px;border-radius:99px;border:1px solid var(--border,rgba(148,163,184,.2));background:var(--surface-solid,#0f172a);color:var(--text-2,#cbd5e1);font-family:inherit;font-size:12px;font-weight:800;cursor:pointer;transition:.16s;white-space:nowrap}
.st-tab.on{background:linear-gradient(135deg,#7b7bf3,#6d6df2);color:#fff;border-color:transparent}
.st-card{background:var(--surface,rgba(30,41,59,.55));border:1px solid var(--border,rgba(148,163,184,.18));border-radius:16px;padding:17px;backdrop-filter:blur(10px);display:flex;flex-direction:column;gap:12px}
.st-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.st-head b{flex:1;min-width:130px;font-size:15.5px;font-weight:900}
.st-pill{font-family:var(--font-en,'Poppins',monospace);font-size:11px;font-weight:800;padding:3px 11px;border-radius:99px;background:rgba(123,123,243,.16);color:#a5a5ff}
.st-pill.ok{background:rgba(34,197,94,.16);color:#22c55e}
.st-pill.warn{background:rgba(245,158,11,.16);color:#f59e0b}
.st-row{display:flex;align-items:center;gap:11px;padding:11px 13px;border:1px solid var(--border,rgba(148,163,184,.16));border-radius:12px;background:var(--surface-solid,#0f172a);flex-wrap:wrap}
.st-row .rl{flex:1;min-width:150px}
.st-row .rl b{display:block;font-size:13px;line-height:1.5}
.st-row .rl small{display:block;font-size:10.5px;color:var(--muted,#94a3b8);margin-top:2px;line-height:1.6}
.st-row .rv{font-family:var(--font-en,'Poppins',monospace);font-size:13px;font-weight:800;color:var(--text,#f1f5f9)}
.st-sw{position:relative;width:46px;height:26px;flex:none}
.st-sw input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer;z-index:2}
.st-sw i{position:absolute;inset:0;border-radius:99px;background:rgba(148,163,184,.3);transition:.2s}
.st-sw i::after{content:"";position:absolute;top:3px;inset-inline-start:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:.2s}
.st-sw input:checked + i{background:linear-gradient(135deg,#22c55e,#16a34a)}
.st-sw input:checked + i::after{inset-inline-start:23px}
.st-photo{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.st-photo img,.st-photo .ph{width:82px;height:82px;border-radius:50%;object-fit:cover;flex:none;border:3px solid rgba(123,123,243,.4);background:linear-gradient(135deg,#7b7bf3,#a5a5ff);display:grid;place-items:center;font-size:28px;font-weight:900;color:#fff}
.st-photo .pa{flex:1;min-width:170px;display:flex;gap:7px;flex-wrap:wrap}
.st-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:10px 16px;border-radius:11px;border:none;background:linear-gradient(135deg,#7b7bf3,#6d6df2);color:#fff;font-family:inherit;font-size:12px;font-weight:800;cursor:pointer;transition:.18s;text-decoration:none!important}
.st-btn:hover{transform:translateY(-2px);box-shadow:0 10px 24px rgba(123,123,243,.32)}
.st-btn.ghost{background:var(--surface-solid,#0f172a);border:1px solid var(--border,rgba(148,163,184,.24));color:var(--text-2,#cbd5e1)}
.st-btn.ghost:hover{border-color:#a5a5ff;color:#a5a5ff}
.st-btn.danger{background:linear-gradient(135deg,#ef4444,#dc2626)}
.st-btn.ok{background:linear-gradient(135deg,#22c55e,#16a34a)}
.st-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:11px}
.st-f{display:flex;flex-direction:column;gap:5px}
.st-f label{font-size:11.5px;font-weight:800;color:var(--text-2,#cbd5e1)}
.st-f input,.st-f select,.st-f textarea{padding:10px 13px;border-radius:11px;border:1px solid var(--border,rgba(148,163,184,.2));background:var(--input-bg,rgba(15,23,42,.6));color:var(--text,#f1f5f9);font-family:inherit;font-size:14px}
.st-f input:focus,.st-f select:focus,.st-f textarea:focus{outline:none;border-color:#7b7bf3;box-shadow:0 0 0 3px rgba(123,123,243,.16)}
.st-f small{font-size:10px;color:var(--muted,#94a3b8)}
.st-prog{height:10px;border-radius:99px;background:rgba(148,163,184,.18);overflow:hidden}
.st-prog i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#7b7bf3,#a5a5ff,#22d3ee);transition:width .7s}
.st-tips{display:flex;flex-direction:column;gap:6px}
.st-tip{display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--text-2,#cbd5e1);background:rgba(245,158,11,.08);border:1px solid rgba(245,158,11,.28);border-radius:9px;padding:7px 11px;line-height:1.6}
.st-pw{display:flex;gap:5px;margin-top:5px}
.st-pw i{flex:1;height:5px;border-radius:99px;background:rgba(148,163,184,.22)}
.st-pw i.on1{background:#ef4444}.st-pw i.on2{background:#f59e0b}.st-pw i.on3{background:#22c55e}
.st-dev{display:flex;align-items:center;gap:10px;padding:11px 13px;border:1px solid var(--border,rgba(148,163,184,.16));border-radius:12px;background:var(--surface-solid,#0f172a);flex-wrap:wrap}
.st-dev .di{font-size:20px;flex:none}
.st-dev .dn{flex:1;min-width:140px}
.st-dev b{display:block;font-size:12.5px}
.st-dev small{display:block;font-size:10px;color:var(--muted,#94a3b8);font-family:var(--font-en,'Poppins',monospace)}
.st-note{background:rgba(59,130,246,.09);border:1px solid rgba(59,130,246,.3);border-radius:11px;padding:10px 13px;font-size:11.5px;line-height:1.8;color:var(--text-2,#cbd5e1)}
.st-note.warn{background:rgba(245,158,11,.1);border-color:rgba(245,158,11,.35);color:#f59e0b;font-weight:700}
.st-acts{display:flex;gap:8px;flex-wrap:wrap}
.st-acts .st-btn{flex:1 1 auto;min-width:130px}
.st-themes{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.st-theme{border:2px solid var(--border,rgba(148,163,184,.2));border-radius:14px;padding:13px;cursor:pointer;text-align:center;transition:.18s;background:var(--surface-solid,#0f172a)}
.st-theme.on{border-color:#7b7bf3;box-shadow:0 0 20px rgba(123,123,243,.24)}
.st-theme .pv{height:52px;border-radius:9px;margin-bottom:8px;display:flex;overflow:hidden}
.st-theme .pv i{flex:1}
.st-theme b{font-size:12px}
@media (max-width:640px){.st-grid{grid-template-columns:1fr}.st-acts .st-btn{flex:1 1 calc(50% - 4px);min-width:0}}
`;
function ensureCss(){ if(document.getElementById('stCss')) return; const s = document.createElement('style'); s.id = 'stCss'; s.textContent = CSS; document.head.appendChild(s); }
const state = { tab: 'profile' };
const digits = s => String(s ?? '').replace(/\D/g, '');
const validPhone = p => /^01[0125][0-9]{8}$/.test(String(p || '').trim());
const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('');
const dt = t => t ? new Date(t).toLocaleString('ar-EG', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
function save(patch, msg){
  const u = auth.getCurrentUser();
  const cur = repo.get('users', u.id);
  repo.set('users', u.id, { ...cur, ...patch, updatedAt: Date.now() });
  EventBus.publish('users:changed', { id: u.id });
  if(msg) toast.success(msg);
}
function strength(pw){
  const s = String(pw || '');
  let n = 0;
  if(s.length >= 6) n++;
  if(s.length >= 10 && /[a-zA-Z]/.test(s) && /\d/.test(s)) n++;
  if(s.length >= 12 && /[^a-zA-Z0-9]/.test(s)) n++;
  return n;
}
export async function mountSettingsPage(el, opts = {}){
  ensureCss();
  const u = opts.user || auth.getCurrentUser();
  if(!u){ el.innerHTML = '<div class="st-wrap"><div class="st-card">سجّل دخول الأول</div></div>'; return; }
  const me = repo.get('users', u.id) || u;
  const comp = profile.completion(me);
  const ns = notify.getSettings(me.id);
  const theme = getTheme();
  const tabs = [['profile', '👤 البروفايل'], ['security', '🔐 الأمان'], ['notify', '🔔 الإشعارات'], ['look', '🎨 المظهر'], ['devices', '📱 أجهزتي'], ['data', '📦 بياناتي']];
  el.innerHTML = `<div class="st-wrap">
    <div class="st-tabs">${tabs.map(([k, l]) => `<button class="st-tab ${state.tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="stBody"></div>
  </div>`;
  const rerender = () => mountSettingsPage(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  const body = el.querySelector('#stBody');
  if(state.tab === 'profile') profileTab(body, me, comp, rerender);
  else if(state.tab === 'security') securityTab(body, me, rerender);
  else if(state.tab === 'notify') notifyTab(body, me, ns, rerender);
  else if(state.tab === 'look') lookTab(body, theme, rerender);
  else if(state.tab === 'devices') devicesTab(body, me, rerender);
  else dataTab(body, me, rerender);
}
function profileTab(body, me, comp, done){
  const tips = [];
  if(!me.phone) tips.push('ضيف موبايلك عشان نقدر نوصلك');
  if(!me.school) tips.push('اكتب اسم مدرستك');
  if(!me.address) tips.push('ضيف عنوانك — هيفيدك في توصيل الكتب');
  if(!me.photoUrl) tips.push('حط صورة شخصية');
  if(!me.parentPhone) tips.push('رقم ولي الأمر ناقص — كلّم تيم الأستاذ');
  body.innerHTML = `<div class="st-wrap">
    <div class="st-card">
      <div class="st-head"><b>👤 صورتي وبياناتي</b><span class="st-pill ${comp >= 100 ? 'ok' : 'warn'}">${comp}% مكتمل</span></div>
      <div class="st-prog"><i style="width:${comp}%"></i></div>
      <div class="st-photo">
        ${me.photoUrl ? `<img src="${esc(me.photoUrl)}" alt="صورتي" data-img-fb>
        ` : `<div class="ph">${esc(initials(me.name))}</div>`}
        <div class="pa">
          <input type="file" id="stPhotoFile" accept="image/*" hidden>
          <button class="st-btn" data-pick-photo>📷 ارفع صورة</button>
          <button class="st-btn ghost" data-url-photo>🔗 رابط صورة</button>
          ${me.photoUrl ? '<button class="st-btn ghost" data-rm-photo>🗑️ شيل</button>' : ''}
        </div>
      </div>
      ${tips.length ? `<div class="st-tips">${tips.map(t => `<div class="st-tip">💡 ${esc(t)}</div>`).join('')}</div>` : '<div class="st-note">🎉 بروفايلك كامل — خدت نقاط الاكتمال</div>'}
    </div>
    <div class="st-card">
      <div class="st-head"><b>✏️ بياناتي الأساسية</b></div>
      <div class="st-grid">
        <div class="st-f"><label>الاسم الكامل</label><input id="stName" value="${esc(me.name || '')}"><small>الاسم الثلاثي زي ما هو في السنتر</small></div>
        <div class="st-f"><label>موبايلي</label><input id="stPhone" class="num" value="${esc(me.phone || '')}" placeholder="01xxxxxxxxx"><small>مصري صحيح</small></div>
        <div class="st-f"><label>المدرسة</label><input id="stSchool" value="${esc(me.school || '')}"></div>
        <div class="st-f"><label>الإيميل</label><input id="stEmail" type="email" value="${esc(me.email || '')}" placeholder="اختياري"></div>
      </div>
      <div class="st-f"><label>العنوان</label><textarea id="stAddress" rows="2">${esc(me.address || '')}</textarea><small>هيفيدك في توصيل الكتب من كتابي</small></div>
      <div class="st-acts"><button class="st-btn ok" data-save-profile>💾 حفظ البيانات</button></div>
    </div>
    <div class="st-card">
      <div class="st-head"><b>🔒 بيانات مقفولة</b><span class="st-pill">تيم الأستاذ بس يعدّلها</span></div>
      <div class="st-row"><div class="rl"><b>كودي</b><small>اللي على الكارنيه والباركود</small></div><span class="rv">${esc(me.code || '—')}</span></div>
      <div class="st-row"><div class="rl"><b>الصف والمرحلة</b></div><span class="rv">${esc(me.grade || '—')}</span></div>
      <div class="st-row"><div class="rl"><b>ولي الأمر</b><small>${esc(me.parentName || '—')}</small></div><span class="rv">${esc(me.parentPhone || '—')}</span></div>
      ${me.legacyCode ? `<div class="st-row"><div class="rl"><b>كود قديم</b><small>الباركود المطبوع القديم</small></div><span class="rv">${esc(me.legacyCode)}</span></div>` : ''}
      <div class="st-note">لو أي بيان من دول غلط، بلّغ من كارت المجموعة → «غلطة؟ بلّغ».</div>
    </div>
  </div>`;
  const file = body.querySelector('#stPhotoFile');
  body.querySelector('[data-pick-photo]').onclick = () => file.click();
  file.onchange = () => {
    const f = file.files?.[0]; if(!f) return;
    if(f.size > 1200000){ toast.error('الصورة كبيرة — اختار أقل من 1 ميجا'); return; }
    const r = new FileReader();
    r.onload = () => { save({ photoUrl: String(r.result) }, 'اتحدّثت الصورة ✅'); confetti(50); done(); };
    r.readAsDataURL(f);
  };
  body.querySelector('[data-url-photo]').onclick = () => openModal({ title: '🔗 رابط صورة', bodyHtml: textField('الرابط', 'url', 'url', me.photoUrl || '', true), submitLabel: 'حفظ',
    onSubmit: (d, close, R) => { if(!validateRequired(R)) return; if(!/^https?:\/\//i.test(d.url)) throw new Error('الرابط لازم يبدأ بـ https://'); save({ photoUrl: d.url.trim() }, 'اتحدّثت ✅'); close(true); done(); } });
  body.querySelector('[data-rm-photo]')?.addEventListener('click', () => { save({ photoUrl: '' }, 'اتشالت الصورة'); done(); });
  body.querySelector('[data-save-profile]').onclick = () => {
    const name = body.querySelector('#stName').value.trim();
    const phone = body.querySelector('#stPhone').value.trim();
    if(name.split(/\s+/).filter(Boolean).length < 3){ toast.error('اكتب الاسم ثلاثي على الأقل'); return; }
    if(phone && !validPhone(phone)){ toast.error('موبايل مصري صحيح مطلوب'); return; }
    save({ name, phone, school: body.querySelector('#stSchool').value.trim(), email: body.querySelector('#stEmail').value.trim(), address: body.querySelector('#stAddress').value.trim() }, 'اتحفظت بياناتك ✅');
    confetti(60); done();
  };
}
function securityTab(body, me, done){
  const sess = (() => { try { return JSON.parse(localStorage.getItem('eduflow_session') || '{}'); } catch { return {}; } })();
  body.innerHTML = `<div class="st-wrap">
    <div class="st-card">
      <div class="st-head"><b>🔐 تغيير الباسورد</b></div>
      <div class="st-grid">
        <div class="st-f"><label>الباسورد الحالي</label><input id="stOld" type="password" autocomplete="current-password"></div>
        <div class="st-f"><label>الباسورد الجديد</label><input id="stNew" type="password" autocomplete="new-password"><div class="st-pw" id="stPwBar"><i></i><i></i><i></i></div><small id="stPwTxt">6 أحرف على الأقل</small></div>
        <div class="st-f"><label>تأكيد الجديد</label><input id="stNew2" type="password" autocomplete="new-password"></div>
      </div>
      <div class="st-acts"><button class="st-btn ok" data-save-pw>💾 غيّر الباسورد</button><button class="st-btn ghost" data-gen-pw>🎲 ولّد باسورد قوي</button></div>
      <div class="st-note">بعد التغيير هتفضل داخل على الجهاز ده، ولازم تستخدم الباسورد الجديد على أي جهاز تاني.</div>
    </div>
    <div class="st-card">
      <div class="st-head"><b>📋 الجلسة الحالية</b></div>
      <div class="st-row"><div class="rl"><b>بدأت</b></div><span class="rv">${dt(sess.at)}</span></div>
      <div class="st-row"><div class="rl"><b>الدور</b></div><span class="rv">${esc(me.role)}</span></div>
      <div class="st-row"><div class="rl"><b>آخر تحديث للحساب</b></div><span class="rv">${dt(me.updatedAt)}</span></div>
      <div class="st-acts"><button class="st-btn danger" data-logout-all>🚪 خروج من كل الأجهزة</button></div>
    </div>
  </div>`;
  const nw = body.querySelector('#stNew');
  nw.oninput = () => {
    const n = strength(nw.value);
    body.querySelectorAll('#stPwBar i').forEach((i, k) => { i.className = k < n ? 'on' + n : ''; });
    body.querySelector('#stPwTxt').textContent = ['', 'ضعيف — زوّد حروف وأرقام', 'متوسط — كويس', 'قوي 💪'][n] || '6 أحرف على الأقل';
  };
  body.querySelector('[data-gen-pw]').onclick = () => {
    const pw = 'Ef' + Math.random().toString(36).slice(2, 8) + '#' + Math.floor(10 + Math.random() * 89);
    nw.value = pw; body.querySelector('#stNew2').value = pw; nw.oninput();
    openModal({ title: '🎲 باسورد قوي', bodyHtml: modalNote('احفظه في مكان أمين — مش هنقدر نرجّعه لك.') + `<div class="st-row"><div class="rl"><b>الباسورد</b></div><span class="rv">${esc(pw)}</span></div>`, submitLabel: 'حفظته ✅', onSubmit: (d, close) => close(true) });
  };
  body.querySelector('[data-save-pw]').onclick = () => {
    const old = body.querySelector('#stOld').value, a = nw.value, b = body.querySelector('#stNew2').value;
    if(String(me.password || '') !== old){ toast.error('الباسورد الحالي غلط'); return; }
    if(a.length < 6){ toast.error('الجديد 6 أحرف على الأقل'); return; }
    if(a !== b){ toast.error('التأكيد مش مطابق'); return; }
    save({ password: a }, 'اتغيّر الباسورد ✅'); confetti(70); done();
  };
  body.querySelector('[data-logout-all]').onclick = () => openModal({ title: '🚪 خروج من كل الأجهزة', bodyHtml: modalNote('هنمسح ربط الجهاز ده وكل الجلسات المحلية. هتحتاج تسجّل دخول تاني.'), submitLabel: 'خروج',
    onSubmit: (d, close) => { try { localStorage.removeItem('eduflow_device'); localStorage.removeItem('eduflow_prev_session'); } catch {} close(true); auth.logout(); auth.goLogin(); } });
}
function notifyTab(body, me, ns, done){
  const types = ns.types || {};
  const rows = [['attendance', '📸 الحضور', 'تسجيل واعتماد الحضور'], ['payment', '💵 الدفعات', 'تسجيل دفعة والمطالبات'], ['exam', '📝 الدرجات', 'نتيجة امتحان أو تصحيح'], ['posts', '📋 السبورات', 'سبورة حصة جديدة'], ['points', '✨ النقاط', 'نقاط وجوايز'], ['schedule', '🗓️ المواعيد', 'تغيير أو إلغاء حصة']];
  body.innerHTML = `<div class="st-wrap">
    <div class="st-card">
      <div class="st-head"><b>🔔 الإشعارات</b></div>
      <div class="st-row"><div class="rl"><b>صوت الإشعار</b><small>نغمة قصيرة عند وصول إشعار</small></div><label class="st-sw"><input type="checkbox" data-ns="sound" ${ns.sound !== false ? 'checked' : ''}><i></i></label></div>
      <div class="st-row"><div class="rl"><b>إشعارات المتصفح</b><small>توصلك حتى لو التاب مقفول</small></div><label class="st-sw"><input type="checkbox" data-ns="push" ${ns.push ? 'checked' : ''}><i></i></label></div>
      <div class="st-acts"><button class="st-btn ghost" data-test-notif>🔔 جرّب إشعار</button><button class="st-btn ghost" data-ask-push>✅ اطلب إذن المتصفح</button></div>
    </div>
    <div class="st-card">
      <div class="st-head"><b>🎯 أنواع الإشعارات</b><span class="st-pill">اختار اللي يهمك</span></div>
      ${rows.map(([k, l, d]) => `<div class="st-row"><div class="rl"><b>${l}</b><small>${d}</small></div><label class="st-sw"><input type="checkbox" data-nt="${k}" ${types[k] !== false ? 'checked' : ''}><i></i></label></div>`).join('')}
    </div>
  </div>`;
  body.querySelectorAll('[data-ns]').forEach(i => i.onchange = () => {
    notify.saveSettings(me.id, { [i.dataset.ns]: i.checked });
    toast.success('اتحفظ ✅');
  });
  body.querySelectorAll('[data-nt]').forEach(i => i.onchange = () => {
    const cur = notify.getSettings(me.id).types || {};
    notify.saveSettings(me.id, { types: { ...cur, [i.dataset.nt]: i.checked } });
    toast.success('اتحفظ ✅');
  });
  body.querySelector('[data-test-notif]').onclick = () => { notify.push({ targetUserId: me.id, title: '🔔 تجربة إشعار', message: 'لو شفت ده يبقى الإشعارات شغالة تمام ✅', type: 'success', meta: { event: 'test', section: 'settings' } }); toast.info('اتبعت إشعار تجريبي'); };
  body.querySelector('[data-ask-push]').onclick = async () => {
    try { const r = await Notification.requestPermission(); toast[r === 'granted' ? 'success' : 'warning'](r === 'granted' ? 'الإذن اتقبل ✅' : 'الإذن اترفض — فعّله من إعدادات المتصفح'); }
    catch { toast.error('المتصفح مش بيدعم الإشعارات'); }
  };
}
function lookTab(body, theme, done){
  const ui = (() => { try { return localStorage.getItem('eduflow_ui_sound') !== '0'; } catch { return true; } })();
  const reduce = (() => { try { return localStorage.getItem('eduflow_reduce_motion') === '1'; } catch { return false; } })();
  body.innerHTML = `<div class="st-wrap">
    <div class="st-card">
      <div class="st-head"><b>🎨 الثيم</b></div>
      <div class="st-themes">
        <div class="st-theme ${theme === 'dark' ? 'on' : ''}" data-theme="dark"><div class="pv"><i style="background:#0a0e27"></i><i style="background:#1e293b"></i><i style="background:#7b7bf3"></i></div><b>🌙 ليلي</b></div>
        <div class="st-theme ${theme === 'light' ? 'on' : ''}" data-theme="light"><div class="pv"><i style="background:#f8fafc"></i><i style="background:#e2e8f0"></i><i style="background:#6d6df2"></i></div><b>☀️ نهاري</b></div>
      </div>
    </div>
    <div class="st-card">
      <div class="st-head"><b>⚙️ راحة العين والأذن</b></div>
      <div class="st-row"><div class="rl"><b>أصوات الواجهة</b><small>نقرات ومكافآت</small></div><label class="st-sw"><input type="checkbox" data-ui-sound ${ui ? 'checked' : ''}><i></i></label></div>
      <div class="st-row"><div class="rl"><b>تقليل الحركة</b><small>يوقف الأنيميشن والكونفيتي</small></div><label class="st-sw"><input type="checkbox" data-reduce ${reduce ? 'checked' : ''}><i></i></label></div>
      <div class="st-row"><div class="rl"><b>حجم الخط</b><small>يكبّر كل نصوص المنصة</small></div>
        <select class="st-f" id="stFont" style="padding:8px 12px;border-radius:10px;border:1px solid var(--border);background:var(--input-bg);color:var(--text);font-family:inherit">
          ${[['100', 'عادي'], ['110', 'أكبر شوية'], ['120', 'كبير']].map(([v, l]) => `<option value="${v}" ${(localStorage.getItem('eduflow_font') || '100') === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select></div>
    </div>
  </div>`;
  body.querySelectorAll('[data-theme]').forEach(b => b.onclick = () => { applyTheme(b.dataset.theme); toast.success('اتغيّر الثيم ✅'); done(); });
  body.querySelector('[data-ui-sound]').onchange = e => { try { localStorage.setItem('eduflow_ui_sound', e.target.checked ? '1' : '0'); } catch {} toast.success('اتحفظ'); };
  body.querySelector('[data-reduce]').onchange = e => {
    try { localStorage.setItem('eduflow_reduce_motion', e.target.checked ? '1' : '0'); } catch {}
    document.documentElement.classList.toggle('reduce-motion', e.target.checked);
    toast.success('اتحفظ');
  };
  body.querySelector('#stFont').onchange = e => {
    try { localStorage.setItem('eduflow_font', e.target.value); } catch {}
    document.documentElement.style.fontSize = e.target.value + '%';
    toast.success('اتغيّر حجم الخط');
  };
}
function devicesTab(body, me, done){
  const devs = Array.isArray(me.devices) ? me.devices : [];
  const mine = (() => { try { return JSON.parse(localStorage.getItem('eduflow_device') || 'null'); } catch { return null; } })();
  body.innerHTML = `<div class="st-wrap">
    <div class="st-card">
      <div class="st-head"><b>📱 الأجهزة المربوطة</b><span class="st-pill">${devs.length}</span></div>
      <div class="st-note">الجهاز المربوط بيفتحلك البوابة مباشرة من غير كتابة كود. لو الجهاز مش بتاعك، اشيله فوراً.</div>
      ${devs.length ? devs.slice().reverse().map(d => `<div class="st-dev"><span class="di">${/Mobile|Android|iPhone/i.test(d.ua || '') ? '📱' : '💻'}</span>
        <div class="dn"><b>${mine?.token === d.token ? 'الجهاز ده ✅' : 'جهاز تاني'}</b><small>${esc(String(d.ua || '').slice(0, 52))} · ${dt(d.at)}</small></div>
        <button class="st-btn ghost" data-rm-dev="${esc(d.token)}">🗑️ شيل</button></div>`).join('')
        : '<div class="st-note">مفيش أجهزة مربوطة — امسح الباركود من الجهاز ده عشان يتربط</div>'}
      ${devs.length ? '<div class="st-acts"><button class="st-btn danger" data-rm-all-dev>🗑️ شيل كل الأجهزة</button></div>' : ''}
    </div>
  </div>`;
  body.querySelectorAll('[data-rm-dev]').forEach(b => b.onclick = () => {
    const cur = repo.get('users', me.id);
    repo.set('users', me.id, { ...cur, devices: (cur.devices || []).filter(d => d.token !== b.dataset.rmDev) });
    if(mine?.token === b.dataset.rmDev){ try { localStorage.removeItem('eduflow_device'); } catch {} }
    EventBus.publish('users:changed', { id: me.id });
    toast.info('اتشال الجهاز'); done();
  });
  body.querySelector('[data-rm-all-dev]')?.addEventListener('click', () => openModal({ title: '🗑️ شيل كل الأجهزة', bodyHtml: modalNote('كل الأجهزة هتحتاج تكتب الكود تاني.'), submitLabel: 'شيل الكل',
    onSubmit: (d, close) => { const cur = repo.get('users', me.id); repo.set('users', me.id, { ...cur, devices: [] }); try { localStorage.removeItem('eduflow_device'); } catch {} EventBus.publish('users:changed', { id: me.id }); close(true); toast.info('اتشالوا الكل'); done(); } }));
}
function dataTab(body, me, done){
  const counts = {
    payments: repo.query('payments', p => p.studentId === me.id).length,
    attendance: repo.query('attendance', a => (a.records || []).some(r => r.studentId === me.id)).length,
    exams: repo.query('examAttempts', a => a.studentId === me.id).length,
    points: repo.query('manualPoints', p => p.studentId === me.id).length,
    disputes: repo.query('disputes', d => d.studentId === me.id).length
  };
  body.innerHTML = `<div class="st-wrap">
    <div class="st-card">
      <div class="st-head"><b>📦 بياناتي على المنصة</b></div>
      <div class="st-grid">
        ${[['💵 دفعات', counts.payments], ['📸 حصص مرصودة', counts.attendance], ['📝 امتحانات', counts.exams], ['✨ حركات نقاط', counts.points], ['⚖️ اعتراضات', counts.disputes]]
          .map(([l, n]) => `<div class="st-row"><div class="rl"><b>${l}</b></div><span class="rv">${n}</span></div>`).join('')}
      </div>
      <div class="st-acts"><button class="st-btn" data-export>⬇️ نزّل بياناتي (JSON)</button><button class="st-btn ghost" data-clear-cache>🧹 مسح الكاش المحلي</button></div>
      <div class="st-note">التنزيل بيجيب بياناتك إنت بس — مش بيانات أي طالب تاني. الكاش المحلي مش بيمسح أي بيانات من المنصة.</div>
    </div>
    <div class="st-card">
      <div class="st-head"><b>🛰️ منصات تانية</b></div>
      <div class="st-note">لو تيم الأستاذ فعّل الربط، هتلاقي كارت «منصاتك» في الداشبورد يفتحلك كتابي/حصتك بحسابك من غير تسجيل تاني.</div>
    </div>
  </div>`;
  body.querySelector('[data-export]').onclick = () => {
    const payload = {
      exportedAt: new Date().toISOString(), platform: 'EduFlow',
      profile: { name: me.name, code: me.code, grade: me.grade, stage: me.stage, phone: me.phone, school: me.school, address: me.address, parentName: me.parentName, parentPhone: me.parentPhone },
      groups: repo.query('groups', g => (g.studentIds || []).includes(me.id)).map(g => ({ name: g.name, center: g.center, grade: g.grade, monthlyFee: g.monthlyFee, schedules: g.schedules })),
      payments: repo.query('payments', p => p.studentId === me.id),
      examAttempts: repo.query('examAttempts', a => a.studentId === me.id),
      points: repo.query('manualPoints', p => p.studentId === me.id),
      disputes: repo.query('disputes', d => d.studentId === me.id)
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'eduflow-my-data-' + (me.code || me.id) + '.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500); toast.success('اتنزّلت بياناتك ⬇️');
  };
  body.querySelector('[data-clear-cache]').onclick = () => openModal({ title: '🧹 مسح الكاش', bodyHtml: modalNote('هنمسح بس: حالة الأقسام المشاهدة · الثيم المحفوظ · كاش الفحص. <b>بياناتك مش هتتلمس.</b>'), submitLabel: 'امسح',
    onSubmit: (d, close) => { try { ['eduflow_section_seen', 'eduflow_diagnose_cache'].forEach(k => localStorage.removeItem(k)); } catch {} close(true); toast.success('اتمسح الكاش 🧹'); done(); } });
}
export default mountSettingsPage;