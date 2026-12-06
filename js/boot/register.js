// Public registration — group link prefill, already-registered detection, success screen.
import { initCore, initDatabase } from '../core/init.js';
import { repo } from '../core/repo.js';
import { EduFlowConfig } from '../core/config.js';
import { pageUrl, indexUrl } from '../core/paths.js';
import { toast } from '../ui/components/toast.js';
import { esc } from '../ui/components/modal.js';
import { createRegRequest } from '../domain/requests.js';
import { activeCenters } from '../domain/centers.js';

const STAGES = Object.keys(EduFlowConfig.educationLevels);
const gradesOf = s => EduFlowConfig.educationLevels[s]?.grades || [];
const root = () => document.getElementById('registerRoot');
main().catch(err => { root().innerHTML = `<div class="rg-card rg-done"><span class="big">⚠️</span><h1>مشكلة تحميل</h1><p class="rg-sub">${esc(err?.message || err)}</p><button class="btn btn-primary" onclick="location.reload()">🔄</button></div>`; window._pageReady = true; });
async function main(){ initCore(); await initDatabase(); const p = new URLSearchParams(location.search); const group = p.get('group') ? repo.get('groups', p.get('group')) : null; render(group, p.get('center') || group?.center || ''); window._pageReady = true; }
function render(group, centerParam){
  const centers = activeCenters(); const brand = window.EduFlow?.brand || { name: 'EduFlow', supportPhone: '01505497845' };
  const stage = group?.stage || 'ثانوي'; const grade = group?.grade || gradesOf(stage)[0];
  root().innerHTML = `<div class="rg-card" id="rgCard">
    ${group ? `<span class="rg-badge">🗂️ ${esc(group.name)}</span>` : '<span class="rg-badge">📝 طلب تسجيل</span>'}
    <h1>سجّل في ${esc(brand.name)} 🎓</h1><p class="rg-sub">املأ بياناتك وهيوصل طلبك للإدارة. لو متسجل قبل كده هنقولك فوراً.</p>
    ${group ? `<div class="rg-note">المجموعة: <b>${esc(group.name)}</b> · ${esc(group.center || '')} · ${esc(group.grade || '')} · <span class="num">${group.monthlyFee || 0}</span> ج</div>` : ''}
    <div class="rg-field"><label>الاسم ثلاثي *</label><input class="input" id="rgName"><span class="rg-err" id="eName"></span></div>
    <div class="rg-two"><div class="rg-field"><label>موبايلك *</label><input class="input num" id="rgPhone"><span class="rg-err" id="ePhone"></span></div><div class="rg-field"><label>موبايل ولي الأمر</label><input class="input num" id="rgParent"><span class="rg-err" id="eParent"></span></div></div>
    <div class="rg-field"><label>اسم ولي الأمر</label><input class="input" id="rgParentName"></div>
    <div class="rg-two"><div class="rg-field"><label>المرحلة *</label><select class="input" id="rgStage">${STAGES.map(s => `<option ${s === stage ? 'selected' : ''}>${s}</option>`).join('')}</select></div><div class="rg-field"><label>الصف *</label><select class="input" id="rgGrade">${gradesOf(stage).map(g => `<option ${g === grade ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div></div>
    <div class="rg-field"><label>السنتر</label><select class="input" id="rgCenter"><option value="">—</option>${centers.map(c => `<option ${c.name === centerParam ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
    <div class="rg-field"><label>ملاحظة</label><textarea class="input" id="rgNote" rows="2"></textarea></div>
    <button class="btn btn-primary rg-submit" id="rgGo">إرسال الطلب 📨</button>
    <div class="rg-alt">عندك حساب؟ <a href="${indexUrl()}">ادخل</a> · <a data-brand-wa href="https://wa.me/201505497845" target="_blank">💬 دعم</a></div></div>`;
  const $ = id => document.getElementById(id); const err = (id, m) => { $(id).textContent = m || ''; };
  $('rgStage').onchange = () => { $('rgGrade').innerHTML = gradesOf($('rgStage').value).map(g => `<option>${esc(g)}</option>`).join(''); };
  $('rgGo').onclick = () => {
    ['eName', 'ePhone', 'eParent'].forEach(i => err(i));
    const data = { name: $('rgName').value.trim(), phone: $('rgPhone').value.trim(), parentPhone: $('rgParent').value.trim(), parentName: $('rgParentName').value.trim(), grade: $('rgGrade').value, center: $('rgCenter').value, note: $('rgNote').value.trim(), groupId: group?.id || null };
    let bad = false;
    if(data.name.length < 3){ err('eName', 'اكتب اسمك ثلاثي'); bad = true; }
    if(!/^01[0125][0-9]{8}$/.test(data.phone)){ err('ePhone', 'رقم مصري صحيح'); bad = true; }
    if(data.parentPhone && !/^01[0125][0-9]{8}$/.test(data.parentPhone)){ err('eParent', 'رقم ولي الأمر مش صحيح'); bad = true; }
    if(bad){ shake(); return; }
    const btn = $('rgGo'); btn.disabled = true; btn.textContent = 'بيتبعت…';
    try { const res = createRegRequest(data); if(res.already) already(res.already, brand); else success(res.request, brand); }
    catch(e){ toast.error(e.message); shake(); btn.disabled = false; btn.textContent = 'إرسال الطلب 📨'; }
  };
}
function already(student, brand){
  root().innerHTML = `<div class="rg-card rg-done"><span class="big">✅</span><h1>أنت متسجل بالفعل!</h1><p class="rg-sub">لقينا حساب باسم <b>${esc(student.name)}</b> بكود <b class="num">${esc(student.code)}</b> على نفس الرقم.</p><div class="rg-steps"><div class="rg-step"><span>🚪</span><div>ادخل من صفحة الدخول بكودك أو بموبايلك.</div></div><div class="rg-step"><span>💬</span><div>لو الرقم مش بتاعك كلّم الدعم.</div></div></div><div class="pb-cta" style="justify-content:center"><a class="btn" href="${indexUrl()}">🚪 صفحة الدخول</a><a class="btn ghost" data-brand-wa href="https://wa.me/201505497845" target="_blank">💬 دعم</a></div></div>`;
}
function success(req, brand){
  const wa = '2' + String(brand.supportPhone || '01505497845').replace(/\D/g, '');
  root().innerHTML = `<div class="rg-card rg-done"><span class="big">🎉</span><h1>وصل طلبك يا ${esc(req.name.split(' ')[0])}!</h1><p class="rg-sub">الإدارة هتراجع وتتواصل على <b class="num">${esc(req.phone)}</b>.</p><div class="rg-code">رقم الطلب: ${esc(req.id)}</div><div class="rg-steps"><div class="rg-step"><span>1️⃣</span><div>الإدارة بتراجع دلوقتي.</div></div><div class="rg-step"><span>2️⃣</span><div>بعد القبول هيتعملك حساب وكود وكارنيه QR.</div></div><div class="rg-step"><span>3️⃣</span><div>هتدخل تلاقي مجموعاتك ونقاطك.</div></div></div><div class="pb-cta" style="justify-content:center"><a class="btn" href="${indexUrl()}">🚪 الدخول</a><a class="btn ghost" href="https://wa.me/${wa}?text=${encodeURIComponent('طلب تسجيل ' + req.id)}" target="_blank">💬 واتساب</a></div></div>`;
  toast.success('طلبك اتسجّل ✅');
}
function shake(){ const c = document.getElementById('rgCard'); c.classList.add('rg-shake'); setTimeout(() => c.classList.remove('rg-shake'), 500); }