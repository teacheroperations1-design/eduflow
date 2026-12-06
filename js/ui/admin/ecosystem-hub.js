// Ecosystem desk — configure sibling platforms, test a real handoff, watch the handoff log,
// and copy the receiver snippet for the other platforms' chats.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML } from '../components/people.js';
import { studentsInScope } from '../../domain/assignments.js';
import * as sso from '../../core/sso.js';
import { countAll, reveal, bag } from '../components/motion.js';

const CSS = `
.ec-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:14px}
.ec-card{display:flex;flex-direction:column;gap:10px}
.ec-card.ready{border-color:rgba(34,197,94,.45)}
.ec-card.off{opacity:.8}
.ec-url{font-family:var(--font-en);font-size:11px;color:var(--accent);word-break:break-all;background:var(--surface-solid);border:1px dashed var(--border);border-radius:8px;padding:7px 10px}
.ec-log{display:flex;flex-direction:column;gap:6px;max-height:340px;overflow-y:auto}
.ec-row{display:flex;align-items:center;gap:9px;padding:9px 11px;border:1px solid var(--border);border-radius:9px;background:var(--surface-solid);font-size:11.5px;flex-wrap:wrap}
.ec-row.used{opacity:.6}
.ec-row.dead{border-color:rgba(239,68,68,.35)}
.ec-row .n{flex:1;min-width:120px}
.ec-row b{font-size:12px;display:block}
.ec-snippet{width:100%;min-height:230px;font-family:var(--font-en);font-size:11px;line-height:1.65;direction:ltr;text-align:left;background:var(--surface-solid);border:1px solid var(--border);border-radius:var(--radius-sm);padding:11px;color:var(--text-2);resize:vertical}
.ec-steps{margin:0;padding-inline-start:20px;display:flex;flex-direction:column;gap:7px;font-size:12.5px;line-height:1.8;color:var(--text-2)}
.ec-steps code{background:rgba(99,102,241,.14);padding:1px 6px;border-radius:5px;font-family:var(--font-en);font-size:11px}
`;
function ensureCss(){ if(document.getElementById('ecCss')) return; const s = document.createElement('style'); s.id = 'ecCss'; s.textContent = CSS; document.head.appendChild(s); }
const state = { tab: 'platforms' };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const dt = t => new Date(t || 0).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
let fx = bag();

export async function mountEcosystemHub(el, opts = {}){
  ensureCss(); fx.dispose(); fx = bag();
  const st = sso.status();
  const cfg = sso.eco();
  const tabs = [['platforms', '🔗 المنصات'], ['test', '🧪 تجربة'], ['log', '🧾 سجل التسليم'], ['snippet', '📋 كود الاستقبال']];
  el.innerHTML = `
    <div class="pg-head"><div><h2>🛰️ المنظومة والدخول الموحّد</h2><p class="pg-sub">الطالب يفتح كتابي/حصتك بحسابه وبياناته جاهزة — بدون سيرفر ولا خطة مدفوعة</p></div>
      <div class="hub-row-actions"><button class="btn btn-ghost btn-sm" data-purge>🧹 تنظيف المنتهي</button></div></div>
    <div class="kpi-grid">
      <div class="kpi ${st.enabled ? 'is-ok' : 'is-warn'}" data-reveal><span class="ico">${st.enabled ? '✅' : '⏸️'}</span><div class="v">${st.enabled ? 'مفعّل' : 'مقفول'}</div><div class="l">الربط</div></div>
      <div class="kpi" data-reveal><span class="ico">🔗</span><div class="v num">${st.platforms.filter(p => p.ready).length}/${st.platforms.length}</div><div class="l">منصة جاهزة</div></div>
      <div class="kpi" data-reveal><span class="ico">⏱️</span><div class="v num">${st.ttlSec}</div><div class="l">ثانية صلاحية الرابط</div></div>
      <div class="kpi" data-reveal><span class="ico">🎫</span><div class="v num" data-count="${st.pending}">0</div><div class="l">تسليم ساري</div></div>
    </div>
    <div class="bd-bar"><div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}</button>`).join('')}</div></div>
    <div id="ecBody"></div>`;
  const rerender = () => mountEcosystemHub(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  el.querySelector('[data-purge]').onclick = () => { const n = sso.purgeHandoffs(); toast.info('اتمسح ' + n + ' تسليم منتهي'); rerender(); };
  const body = el.querySelector('#ecBody');
  if(state.tab === 'platforms') renderPlatforms(body, cfg, st, rerender);
  else if(state.tab === 'test') renderTest(body, st, rerender);
  else if(state.tab === 'log') renderLog(body, rerender);
  else renderSnippet(body);
  fx.add(countAll(body)); fx.add(reveal(body));
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}
function renderPlatforms(body, cfg, st, rerender){
  body.innerHTML = `
    <div class="card" data-reveal>
      <div class="card-title">⚙️ الإعداد العام</div>
      <div class="efx-field efx-check"><label for="ecOn">تشغيل الدخول الموحّد</label><input id="ecOn" type="checkbox" ${cfg.enabled ? 'checked' : ''}></div>
      <div class="efx-field"><label>صلاحية رابط التسليم (ثانية)</label><input class="input num" id="ecTtl" type="number" min="30" max="600" value="${cfg.ttlSec}"></div>
      <div class="hub-row-actions"><button class="btn btn-primary btn-sm" id="ecSave">💾 حفظ</button></div>
      <div class="hub-muted" style="margin-top:9px">الرابط بيشتغل <b>مرة واحدة</b> وبينتهي لوحده. البيانات المرسلة: الاسم · الكود · الموبايل · الصف · السناتر · الأساتذة · المجموعات. <b>مفيش باسورد بيتبعت.</b></div>
    </div>
    <div class="ec-grid" style="margin-top:14px">
      ${st.platforms.map(p => `<div class="card ec-card ${p.ready ? 'ready' : 'off'}" data-reveal>
        <div class="hub-ghead"><b>${p.key === 'ketabi' ? '📚' : '🎓'} ${esc(p.name)}</b><span class="chip ${p.ready ? 'ok' : 'warn'}">${p.ready ? 'جاهزة' : 'مش متظبطة'}</span></div>
        <div class="efx-field"><label>رابط المنصة</label><input class="input" id="ecUrl_${p.key}" value="${esc(p.url)}" placeholder="https://books.example.com"></div>
        <div class="efx-field"><label>مسار صفحة الاستقبال</label><input class="input" id="ecPath_${p.key}" value="${esc(p.path || 'sso')}" placeholder="sso"></div>
        <div class="efx-field efx-check"><label for="ecEn_${p.key}">مفعّلة</label><input id="ecEn_${p.key}" type="checkbox" ${p.enabled ? 'checked' : ''}></div>
        ${p.url ? `<div class="ec-url">${esc(p.url)}/${esc(p.path || 'sso')}?h=…</div>` : ''}
        <div class="hub-row-actions"><button class="btn btn-primary btn-sm" data-save-p="${p.key}">💾 حفظ</button>${p.url ? `<a class="btn btn-ghost btn-sm" href="${esc(p.url)}" target="_blank" rel="noopener">افتح ↗</a>` : ''}</div>
      </div>`).join('')}
    </div>
    <div class="card" style="margin-top:14px" data-reveal>
      <div class="card-title">📝 خطوات التفعيل</div>
      <ol class="ec-steps">
        <li>حط رابط كل منصة وفعّلها، وفعّل المفتاح العام فوق.</li>
        <li>انسخ <b>كود الاستقبال</b> من التبويب الأخير وابعته لشات المنصة التانية.</li>
        <li>المنصة التانية تعمل صفحة <code>/sso</code> وتلصق الكود + <code>firebaseConfig</code> بتاع EduFlow.</li>
        <li>في Firebase بتاع EduFlow: اسمح بالقراءة والكتابة على <code>ssoHandoffs</code> بس (الكود عشوائي وبينتهي).</li>
        <li>جرّب من تبويب «🧪 تجربة» على طالب حقيقي.</li>
      </ol>
    </div>`;
  body.querySelector('#ecSave').onclick = () => {
    sso.saveEco({ enabled: body.querySelector('#ecOn').checked, ttlSec: Number(body.querySelector('#ecTtl').value) });
    toast.success('اتحفظ ✅'); rerender();
  };
  body.querySelectorAll('[data-save-p]').forEach(b => b.onclick = () => {
    const k = b.dataset.saveP;
    try {
      sso.saveEco({ platforms: { [k]: { url: body.querySelector('#ecUrl_' + k).value.trim(), path: body.querySelector('#ecPath_' + k).value.trim() || 'sso', enabled: body.querySelector('#ecEn_' + k).checked } } });
      toast.success('اتحفظت المنصة ✅'); rerender();
    } catch(e){ toast.error(e.message); }
  });
}
function renderTest(body, st, rerender){
  const students = studentsInScope(auth.getCurrentUser());
  body.innerHTML = `
    <div class="card" data-reveal>
      <div class="card-title">🧪 جرّب تسليم حقيقي</div>
      ${st.enabled ? '' : '<div class="hub-settle" style="margin-bottom:10px">⚠️ الربط مقفول — فعّله من تبويب المنصات</div>'}
      <div class="rg-two">
        <div class="efx-field"><label>الطالب</label><select class="input" id="ecStu">${students.slice(0, 400).map(s => `<option value="${esc(s.id)}">${esc(s.name)} · ${esc(s.code || '')}</option>`).join('')}</select></div>
        <div class="efx-field"><label>المنصة</label><select class="input" id="ecTarget">${st.platforms.map(p => `<option value="${p.key}" ${p.ready ? '' : 'disabled'}>${esc(p.name)}${p.ready ? '' : ' (مش جاهزة)'}</option>`).join('')}</select></div>
      </div>
      <div class="hub-row-actions"><button class="btn btn-primary" id="ecOpen">🚀 افتح المنصة بحسابه</button><button class="btn btn-ghost" id="ecLink">🔗 ولّد رابط بس</button></div>
      <div id="ecOut" style="margin-top:12px"></div>
    </div>`;
  const gen = open => {
    const s = repo.get('users', body.querySelector('#ecStu').value);
    const target = body.querySelector('#ecTarget').value;
    try {
      const h = open ? sso.openHandoff(s, target) : sso.makeHandoff(s, target);
      confetti(60);
      body.querySelector('#ecOut').innerHTML = `<div class="ec-url">${esc(h.url)}</div>
        <div class="hub-row-actions" style="margin-top:8px"><button class="btn btn-ghost btn-sm" id="ecCopy">📋 نسخ الرابط</button><span class="chip warn">ينتهي ${dt(h.exp)}</span></div>`;
      body.querySelector('#ecCopy').onclick = async () => { try { await navigator.clipboard.writeText(h.url); toast.success('اتنسخ 📋'); } catch {} };
      toast.success('اتولّد تسليم لـ ' + h.name + ' ✅');
    } catch(e){ toast.error(e.message); }
  };
  body.querySelector('#ecOpen').onclick = () => gen(true);
  body.querySelector('#ecLink').onclick = () => gen(false);
}
function renderLog(body, rerender){
  const rows = sso.listHandoffs(60);
  body.innerHTML = rows.length ? `<div class="card" data-reveal><div class="card-title">🧾 آخر التسليمات <span class="chip num">${rows.length}</span></div>
    <div class="ec-log">${rows.map(h => `<div class="ec-row ${h.used ? 'used' : ''} ${h.expired && !h.used ? 'dead' : ''}">
      ${h.student ? avatarHTML(h.student, { size: 30 }) : '<span>👤</span>'}
      <div class="n"><b>${esc(h.student?.name || h.uid)}</b><div class="hub-muted">${esc(h.target)} · <span class="num">${esc(h.code || '')}</span></div></div>
      <span class="chip ${h.used ? 'ok' : h.expired ? 'bad' : 'warn'}">${h.used ? 'اتستخدم ✅' : h.expired ? 'انتهى ⛔' : 'ساري ⏳'}</span>
      <span class="hub-muted num">${dt(h.at)}</span></div>`).join('')}</div></div>`
    : '<div class="card empty">مفيش تسليمات لسه</div>';
}
function renderSnippet(body){
  body.innerHTML = `<div class="card" data-reveal>
    <div class="card-title">📋 كود الاستقبال — ابعته لشات المنصة التانية</div>
    <div class="hub-muted" style="margin-bottom:9px">الكود ده بيتحط في صفحة <code>/sso</code> في كتابي أو حصتك. بيقرا التسليم مرة واحدة من Firestore بتاع EduFlow ويديك بيانات الطالب جاهزة تعمل بيها حساب.</div>
    <textarea class="ec-snippet" id="ecSnip" readonly>${esc(sso.RECEIVER_SNIPPET)}</textarea>
    <div class="hub-row-actions" style="margin-top:10px"><button class="btn btn-primary" id="ecCopySnip">📋 نسخ الكود</button><button class="btn btn-ghost" id="ecDlSnip">⬇️ تنزيل</button></div>
    <div class="hub-sub">🔐 قواعد Firebase المطلوبة على ssoHandoffs</div>
    <textarea class="ec-snippet" style="min-height:120px" readonly>match /ssoHandoffs/{code} {
  allow read: if true;                 // الكود عشوائي 48 حرف
  allow create: if request.auth != null;
  allow update: if request.resource.data.used == true
                && resource.data.used == false;
  allow delete: if request.auth != null;
}</textarea>
  </div>`;
  body.querySelector('#ecCopySnip').onclick = async () => { try { await navigator.clipboard.writeText(sso.RECEIVER_SNIPPET); toast.success('اتنسخ الكود 📋'); } catch { toast.error('النسخ مش متاح'); } };
  body.querySelector('#ecDlSnip').onclick = () => {
    const url = URL.createObjectURL(new Blob([sso.RECEIVER_SNIPPET], { type: 'text/javascript' }));
    const a = document.createElement('a'); a.href = url; a.download = 'eduflow-sso-receiver.js'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1200); toast.success('اتنزّل ⬇️');
  };
}