// Leader panel — attendance, payment reports, board publishing with one-tap WhatsApp group send
// (message copied + group opened + images downloaded so he can attach them instantly).
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { esc } from '../components/modal.js';
import { leaderGroups, leaderAttendance, leaderReportPayment, listLeaderPayments, publishBoard, studentsForLeader } from '../../domain/leaders.js';
import { attendanceFor, today } from '../../domain/attendance.js';
import { driveDirect } from '../../core/init.js';
import * as wa from '../../domain/whatsapp.js';

const state = { gid: '', tab: 'attendance' };
const MAX_IMG = 4, MAX_BYTES = 700 * 1024;

export async function mountLeaderPanel(el, opts = {}){
  const user = auth.getCurrentUser();
  const groups = leaderGroups(user.id);
  if(!groups.length){ el.innerHTML = '<div class="card empty"><span class="ico">👑</span>مش ليدر في أي مجموعة دلوقتي.</div>'; return; }
  if(!state.gid || !groups.some(g => g.id === state.gid)) state.gid = groups[0].id;
  const g = repo.get('groups', state.gid);
  const myPosts = repo.query('classPosts', p => p.groupId === g.id && p.byLeader);
  const myReports = listLeaderPayments().filter(p => p.reportedBy === user.id);
  const tabs = [['attendance', '📸 رصد الحضور'], ['payment', '💵 بلاغ دفعة'], ['board', '📋 نشر سبورة']];
  el.innerHTML = `
    <div class="sd-leadbanner" style="cursor:default"><span>👑</span><span style="flex:1;text-align:start">لوحة الليدر<small>رصدك بيمر على الإدارة للاعتماد · نشر السبورة بيديك نقاط</small></span></div>
    <div class="kpi-grid" style="margin-bottom:14px">
      <div class="kpi"><span class="ico">🗂️</span><div class="v num">${groups.length}</div><div class="l">مجموعة</div></div>
      <div class="kpi"><span class="ico">📋</span><div class="v num">${myPosts.length}</div><div class="l">سبورة</div></div>
      <div class="kpi"><span class="ico">💵</span><div class="v num">${myReports.length}</div><div class="l">بلاغ</div></div>
      <div class="kpi"><span class="ico">✨</span><div class="v num">${myPosts.length * 5}</div><div class="l">نقاط السبورات</div></div>
    </div>
    <div class="card" style="margin-bottom:14px"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <select class="input" id="ldG" style="flex:1;min-width:180px">${groups.map(x => `<option value="${esc(x.id)}" ${x.id === g.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      <div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-t="${t}">${l}</button>`).join('')}</div></div></div>
    <div id="ldBody"></div>`;
  const rerender = () => mountLeaderPanel(el, opts);
  el.querySelector('#ldG').onchange = e => { state.gid = e.target.value; rerender(); };
  el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { state.tab = b.dataset.t; rerender(); });
  const body = el.querySelector('#ldBody');
  if(state.tab === 'attendance') renderAttendance(body, g, user, rerender);
  else if(state.tab === 'payment') renderPayment(body, g, user, myReports, rerender);
  else renderBoard(body, g, user, myPosts, rerender);
}
function renderAttendance(body, g, user, rerender){
  const students = studentsForLeader(user.id, g.id);
  const date = today(); const prev = attendanceFor(g.id, date);
  const map = Object.fromEntries((prev?.records || []).map(r => [r.studentId, r.status]));
  body.innerHTML = `<div class="card"><div class="card-title">📸 رصد حضور <span class="chip num">${date}</span>${prev ? `<span class="chip ${prev.status === 'approved' ? 'ok' : 'warn'}">${prev.status === 'approved' ? 'معتمد' : 'مستني'}</span>` : ''}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><button class="btn btn-ghost btn-sm" data-all="present">الكل حاضر</button><button class="btn btn-ghost btn-sm" data-all="absent">الكل غايب</button></div>
    ${students.map(s => `<div class="sd-attrow"><span class="avatar" style="width:30px;height:30px;font-size:12px">${esc((s.name || '?')[0])}</span><b>${esc(s.name)}</b>
      <select class="input" data-sid="${esc(s.id)}"><option value="present" ${map[s.id] !== 'absent' && map[s.id] !== 'late' ? 'selected' : ''}>✅ حاضر</option><option value="late" ${map[s.id] === 'late' ? 'selected' : ''}>⏰ متأخر</option><option value="absent" ${map[s.id] === 'absent' ? 'selected' : ''}>❌ غايب</option></select></div>`).join('')}
    <button class="btn btn-primary" data-send style="margin-top:12px">📨 إرسال للإدارة</button></div>`;
  body.querySelectorAll('[data-all]').forEach(b => b.onclick = () => body.querySelectorAll('[data-sid]').forEach(s => s.value = b.dataset.all));
  body.querySelector('[data-send]').onclick = () => {
    try { leaderAttendance({ groupId: g.id, date, records: [...body.querySelectorAll('[data-sid]')].map(s => ({ studentId: s.dataset.sid, status: s.value })), byStudentId: user.id }); toast.success('وصل رصدك ⏳'); rerender(); }
    catch(e){ toast.error(e.message); }
  };
}
function renderPayment(body, g, user, reports, rerender){
  const students = studentsForLeader(user.id, g.id);
  const S = { pending: ['warn', 'مستني'], approved: ['ok', 'اتسجّل'], rejected: ['bad', 'مرفوض'] };
  body.innerHTML = `<div class="sd-two"><div class="card"><div class="card-title">💵 بلّغ دفعة طالب</div>
      <div class="sd-field"><label>الطالب</label><select class="input" id="lpS">${students.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></div>
      <div class="sd-field"><label>المبلغ (ج)</label><input class="input num" id="lpA" type="number" value="${g.monthlyFee}"></div>
      <div class="sd-field"><label>ملاحظة</label><input class="input" id="lpN"></div>
      <button class="btn btn-primary" data-send-pay>📨 إرسال</button></div>
    <div class="card"><div class="card-title">📜 بلاغاتي</div>${reports.length ? reports.slice(0, 12).map(p => { const [c, l] = S[p.status] || ['info', p.status]; return `<div class="sd-line"><span>${esc(repo.get('users', p.studentId)?.name || '')}<div class="sd-muted num">${p.amount} ج</div></span><span class="chip ${c}">${l}</span></div>`; }).join('') : '<div class="sd-muted">مفيش</div>'}</div></div>`;
  body.querySelector('[data-send-pay]').onclick = () => {
    try { leaderReportPayment({ groupId: g.id, studentId: body.querySelector('#lpS').value, amount: Number(body.querySelector('#lpA').value), note: body.querySelector('#lpN').value, byStudentId: user.id }); toast.success('وصل بلاغك ✅'); rerender(); }
    catch(e){ toast.error(e.message); }
  };
}
function boardMessage(g, d, images){
  return `📋 سبورة ${g.name}\n📅 ${d.sessionDate || today()}\n\n${d.title}\n${d.summary ? '\n' + d.summary : ''}${d.homeworkText ? '\n\n📚 الواجب:\n' + d.homeworkText : ''}${images.length ? '\n\n🖼️ صور السبورة مرفقة 👇' : ''}`;
}
async function copyText(t){ try { await navigator.clipboard.writeText(t); return true; } catch { return false; } }
function downloadImages(images, base){
  images.forEach((src, i) => {
    const a = document.createElement('a');
    a.href = src; a.download = base + '-' + (i + 1) + (src.startsWith('data:') ? '.png' : '');
    if(!src.startsWith('data:')) a.target = '_blank';
    a.rel = 'noopener'; a.click();
  });
}
function renderBoard(body, g, user, posts, rerender){
  let images = [];
  const last = { title: '', summary: '', homeworkText: '', sessionDate: today() };
  body.innerHTML = `<div class="sd-two"><div class="card"><div class="card-title">📋 انشر سبورة <span class="chip ok">+5 نقاط</span></div>
      <div class="sd-field"><label>العنوان</label><input class="input" id="bpT" placeholder="حصة الأحد — المشتقات"></div>
      <div class="sd-field"><label>ملخص الحصة</label><textarea class="input" id="bpS" rows="3"></textarea></div>
      <div class="sd-field"><label>الواجب</label><textarea class="input" id="bpH" rows="2"></textarea></div>
      <div class="sd-field"><label>تاريخ الحصة</label><input class="input" id="bpD" type="date" value="${today()}"></div>
      <div class="sd-field"><label>صور السبورة (لحد ${MAX_IMG})</label><input type="file" class="input" id="bpF" accept="image/*" multiple capture="environment"><div class="sd-imgs" id="bpP" style="margin-top:8px"></div></div>
      <div class="lp-sendrow">
        <button class="btn btn-primary" data-publish>🚀 نشر للطلاب</button>
        <button class="btn btn-success" data-wa-send>💬 انشر + افتح جروب الواتساب</button>
      </div>
      <div class="sd-muted" style="margin-top:8px">زر الواتساب بينسخ الرسالة ويفتح جروب المجموعة، وبينزّل الصور على جهازك عشان ترفقها فوراً.</div>
      ${!g.whatsappLink ? '<div class="sd-hw" style="margin-top:8px">مفيش رابط جروب واتساب مسجّل للمجموعة — كلّم الإدارة تضيفه.</div>' : ''}</div>
    <div class="card"><div class="card-title">📜 سبوراتي (${posts.length})</div>
      ${posts.length ? posts.slice(0, 8).map(p => `<div class="sd-line"><span>${esc(p.title)}<div class="sd-muted num">${esc(p.date)}</div></span><span class="hub-row-actions">${(p.boardImages || []).length ? `<span class="chip num">${p.boardImages.length} 🖼️</span>` : ''}<button class="btn btn-ghost btn-sm" data-resend="${esc(p.id)}">💬 إعادة إرسال</button></span></div>`).join('') : '<div class="sd-muted">لسه منشرتش</div>'}</div></div>`;
  const paint = () => body.querySelector('#bpP').innerHTML = images.map((s, i) => `<span class="sd-thumb"><img src="${esc(driveDirect(s))}" alt=""><button type="button" data-rm="${i}">✕</button></span>`).join('');
  body.querySelector('#bpF').onchange = async e => {
    for(const f of [...e.target.files].slice(0, MAX_IMG - images.length)){
      if(f.size > MAX_BYTES){ toast.warning(f.name + ' أكبر من 700KB'); continue; }
      images.push(await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(f); }));
    }
    e.target.value = ''; paint();
  };
  body.querySelector('#bpP').onclick = e => { const b = e.target.closest('[data-rm]'); if(b){ images.splice(Number(b.dataset.rm), 1); paint(); } };
  const readForm = () => ({ title: body.querySelector('#bpT').value.trim(), summary: body.querySelector('#bpS').value.trim(), homeworkText: body.querySelector('#bpH').value.trim(), sessionDate: body.querySelector('#bpD').value });
  const sendWa = async (d, imgs) => {
    const msg = boardMessage(g, d, imgs);
    const copied = await copyText(msg);
    if(imgs.length) downloadImages(imgs, 'board-' + (d.sessionDate || today()));
    if(g.whatsappLink) window.open(g.whatsappLink, '_blank', 'noopener');
    else window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener');
    wa.logComposer({ to: g.whatsappLink || '', role: 'student', text: msg, channel: 'group', groupId: g.id });
    toast.success(copied ? 'الرسالة اتنسخت 📋 والصور اتنزّلت — الصقها في الجروب وابعت الصور' : 'افتح الجروب والصق الرسالة');
  };
  body.querySelector('[data-publish]').onclick = () => {
    const d = readForm();
    try { publishBoard({ groupId: g.id, ...d, boardImages: images, channel: 'portal', byStudentId: user.id }); toast.success('اتنشرت 📋 +5 نقاط ✨'); confetti(110); images = []; rerender(); }
    catch(e){ toast.error(e.message); }
  };
  body.querySelector('[data-wa-send]').onclick = async () => {
    const d = readForm();
    if(!d.title) return toast.warning('اكتب عنوان السبورة');
    const imgs = [...images];
    try { publishBoard({ groupId: g.id, ...d, boardImages: imgs, channel: 'portal', byStudentId: user.id }); confetti(90); }
    catch(e){ return toast.error(e.message); }
    await sendWa(d, imgs);
    images = []; rerender();
  };
  body.querySelectorAll('[data-resend]').forEach(b => b.onclick = async () => {
    const p = repo.get('classPosts', b.dataset.resend);
    await sendWa({ title: p.title, summary: p.summary, homeworkText: p.homeworkText, sessionDate: p.date }, p.boardImages || []);
  });
}