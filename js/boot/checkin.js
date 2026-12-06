// Door / card scan entry.
// • Logged-in staff → their dashboard with ?scan=CODE (opens student panel there).
// • Logged-in student/parent → student dashboard (+ self check-in when a window is open).
// • No session → device token → instant student dashboard.
// • New device → "عرّف نفسك" (code once) → bind device → dashboard.
// • Unknown code → About page.
import { initCore, initDatabase } from '../core/init.js';
import { repo } from '../core/repo.js';
import { auth } from '../core/auth.js';
import { pageUrl, indexUrl } from '../core/paths.js';
import { resolveDoorCode, markCheckIn, sessionWindow, today, doorOpen } from '../domain/attendance.js';
import { groupsOfStudent, childrenOf } from '../domain/assignments.js';
import { resolveDevice, bindDevice } from '../domain/users.js';
import { confetti } from '../ui/components/confetti.js';
import { toast } from '../ui/components/toast.js';
import { esc } from '../ui/components/modal.js';

const root = () => document.getElementById('checkinRoot');
const STAFF = ['admin', 'assistant', 'teacher'];
main().catch(err => { root().innerHTML = card('⚠️', 'مشكلة في التحميل', esc(err?.message || err), `<a class="btn btn-primary" href="${indexUrl()}">الرئيسية</a>`); window._pageReady = true; });

function card(emoji, title, sub, actions = ''){
  return `<div class="ck-card ck-err"><span class="ck-emoji">${emoji}</span><h2>${title}</h2><p>${sub}</p><div class="pb-cta" style="justify-content:center">${actions}</div></div>`;
}
async function main(){
  initCore(); await initDatabase();
  const params = new URLSearchParams(location.search);
  const code = (params.get('code') || params.get('room') || '').trim();
  const me = auth.getCurrentUser();

  if(me && STAFF.includes(me.role)){
    const dest = pageUrl(auth.routeFor(me.role).replace(/^pages\//, '')) + (code ? '?scan=' + encodeURIComponent(code) : '');
    root().innerHTML = card('🛡️', 'أهلاً ' + esc(me.name), 'بنفتحلوحتك… لو الكود بتاع طالب هيتفتح ملفه فوراً.', `<a class="btn btn-primary" href="${dest}">افتح اللوحة ←</a>`);
    setTimeout(() => location.replace(dest), 700); window._pageReady = true; return;
  }
  if(me && (me.role === 'student' || me.role === 'parent')){
    const sid = me.role === 'student' ? me.id : (childrenOf(me)[0]?.id || null);
    if(sid) await selfCheck(sid);
    goStudent(sid); window._pageReady = true; return;
  }
  const dev = resolveDevice();
  if(dev){ await selfCheck(dev.id); goStudent(dev.id); window._pageReady = true; return; }

  if(code){
    const s = resolveDoorCode(code);
    if(s){ bindDevice(s.id); auth.quickLogin(s.id); await selfCheck(s.id); goStudent(s.id); window._pageReady = true; return; }
    root().innerHTML = card('🤔', 'الكود مش مسجّل على المنصة', 'لو لسه مش طالب عندنا، اتعرّف علينا وسجّل طلب — الإدارة هتاعتمدك وتديك كارنيه.', `<a class="btn btn-primary" href="${pageUrl('about.html')}">ℹ️ من نحن</a><a class="btn btn-ghost" href="${pageUrl('register.html')}">📝 سجّل</a>`);
    setTimeout(() => location.replace(pageUrl('about.html')), 3000); window._pageReady = true; return;
  }
  identifyScreen();
  window._pageReady = true;
}
function identifyScreen(){
  root().innerHTML = `<div class="ck-card">
    <span class="ck-emoji">🚪</span><h2>عرّف نفسك مرة واحدة</h2>
    <p class="ck-meta">اكتب كود الطالب اللي على الكارنيه (مثال <b class="num">EDU-0001</b>). هنربط الجهاز ده بحسابك، وبعدها أي مسح للباركود هيفتح داشبوردك على طول من غير تسجيل دخول.</p>
    <div class="ck-manual"><input class="input num" id="ckCode" placeholder="EDU-0001" autocomplete="off"><button class="btn btn-primary" id="ckGo">تحقق ←</button></div>
    <div class="ck-err-mini" id="ckErr"></div>
    <div class="pb-cta" style="justify-content:center;margin-top:14px"><a class="btn btn-ghost" href="${pageUrl('about.html')}">ℹ️ من نحن</a><a class="btn btn-ghost" href="${indexUrl()}">🔑 تسجيل دخول عادي</a></div></div>`;
  const go = async () => {
    const v = document.getElementById('ckCode').value.trim();
    const err = document.getElementById('ckErr'); err.textContent = '';
    if(!v){ err.textContent = 'اكتب الكود'; return; }
    const s = resolveDoorCode(v);
    if(!s){ err.textContent = 'الكود مش مسجّل عندنا — ه نحوّلك لصفحة «من نحن».'; setTimeout(() => location.replace(pageUrl('about.html')), 1600); return; }
    bindDevice(s.id); auth.quickLogin(s.id);
    await selfCheck(s.id);
    goStudent(s.id);
  };
  document.getElementById('ckGo').onclick = go;
  document.getElementById('ckCode').onkeydown = e => { if(e.key === 'Enter') go(); };
  setTimeout(() => document.getElementById('ckCode')?.focus(), 100);
}
async function selfCheck(sid){
  const d = today();
  const open = groupsOfStudent(sid).map(g => ({ g, w: sessionWindow(g.id, d) })).filter(x => x.w && doorOpen(x.g.id, d));
  if(!open.length){ toast.info('معليكش مجموعات شغالة دلوقتي — الحضور بيفتح قبل الحصة بـ15 دقيقة وبيقفل بعدها بـ15 دقيقة.'); return; }
  try { markCheckIn({ studentId: sid, groupId: open[0].g.id, date: d, method: 'qr' }); confetti(140); toast.success('اتسجّلت حاضر في ' + open[0].g.name + ' ✅'); }
  catch(e){ toast.warning(e.message); }
}
function goStudent(sid){
  const url = pageUrl('student.html') + (sid ? '?child=' + encodeURIComponent(sid) : '');
  root().innerHTML = card('✅', 'تمام!', 'بنفتح داشبورد الطالب…', `<a class="btn btn-primary" href="${url}">🎓 ادخل الداشبورد</a><a class="btn btn-ghost" href="${pageUrl('parent.html')}${sid ? '?child=' + encodeURIComponent(sid) : ''}">👨‍👩‍👦 لوحة ولي الأمر</a>`);
  setTimeout(() => location.replace(url), 1200);
}