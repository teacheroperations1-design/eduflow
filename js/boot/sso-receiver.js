// SSO receiver — /sso.html?h=<code>&next=<path>
// Consumes a one-time handoff, logs the matching student in, and redirects.
// This page is also the reference implementation the sibling platforms copy.
import { initCore, initDatabase, applyBranding } from '../core/init.js';
import { repo } from '../core/repo.js';
import { auth } from '../core/auth.js';
import { pageUrl, indexUrl } from '../core/paths.js';
import { consumeHandoff } from '../core/sso.js';
import { bindDevice } from '../domain/users.js';
import { esc } from '../ui/components/modal.js';
import { confetti } from '../ui/components/confetti.js';

const root = () => document.getElementById('ssoRoot');
const up = s => String(s ?? '').trim().toUpperCase().replace(/[\s\-_.]/g, '');
window._pageReady = true;

function card(ico, title, text, acts = '', tone = ''){
  root().innerHTML = `<div class="sr-card ${tone}"><span class="sr-ico">${ico}</span><h1>${esc(title)}</h1><p>${text}</p>${acts ? `<div class="sr-acts">${acts}</div>` : ''}</div>`;
}
function safeNext(raw){
  const v = String(raw || '').trim();
  if(!v) return pageUrl('student.html');
  if(/^https?:\/\//i.test(v)) return v;                 // allow cross-platform continue
  return pageUrl(String(v).replace(/^\/+/, '').replace(/^pages\//, ''));
}
main().catch(err => card('⚠️', 'مشكلة في التحميل', esc(err?.message || err), `<a class="sr-btn" href="${indexUrl()}">الرئيسية</a>`, 'bad'));

async function main(){
  initCore(); await initDatabase(); try { await applyBranding(); } catch {}
  const p = new URLSearchParams(location.search);
  const code = p.get('h');
  const next = safeNext(p.get('next'));
  if(!code){
    card('🛰️', 'صفحة الدخول الموحّد', 'الصفحة دي بتستقبل الطالب من منصة تانية (كتابي / حصتك) بحسابه وبياناته.<br>لازم تيجي من رابط فيه كود تسليم.', `<a class="sr-btn" href="${pageUrl('go.html')}">🎓 بوابة الطالب</a><a class="sr-btn ghost" href="${indexUrl()}">🔑 دخول عادي</a>`);
    return;
  }
  card('⏳', 'بنتحقق من الرابط…', 'ثانية واحدة.');
  let payload;
  try { payload = consumeHandoff(code); }
  catch(e){
    card('⛔', 'الرابط مش صالح', esc(e.message), `<a class="sr-btn" href="${pageUrl('go.html')}">🔄 اطلب رابط جديد</a><a class="sr-btn ghost" href="${indexUrl()}">🔑 دخول عادي</a>`, 'bad');
    return;
  }
  const local = repo.get('users', payload.uid)
    || repo.query('users', u => u.role === 'student' && (up(u.code) === up(payload.code) || up(u.legacyCode) === up(payload.code) || (payload.legacyCode && up(u.legacyCode) === up(payload.legacyCode))))[0]
    || repo.query('users', u => u.role === 'student' && payload.email && String(u.email || '').toLowerCase() === String(payload.email).toLowerCase())[0]
    || null;

  if(!local){
    const rows = [['الاسم', payload.name], ['الكود', payload.code], ['الصف', payload.grade], ['الموبايل', payload.phone], ['ولي الأمر', payload.parentPhone], ['السناتر', (payload.centers || []).join(' · ')], ['الأساتذة', (payload.teachers || []).join(' · ')]]
      .filter(([, v]) => v).map(([k, v]) => `<div class="sr-row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
    card('🔎', 'وصلت بياناتك بس مفيش حساب هنا',
      'المنصة التانية بعتت بياناتك، بس مش مسجّل في EduFlow لسه. كلّم الإدارة أو سجّل طلب.',
      `<div class="sr-data">${rows}</div><a class="sr-btn" href="${pageUrl('register.html')}">📝 سجّل طلب</a><a class="sr-btn ghost" href="${pageUrl('about.html')}">ℹ️ من نحن</a>`, 'warn');
    return;
  }
  try { auth.quickLogin(local.id); bindDevice(local.id); } catch {}
  confetti(120);
  card('✅', 'أهلاً ' + local.name.split(' ')[0] + '!', 'دخلت بحسابك من المنصة التانية — بنحوّلك دلوقتي…',
    `<a class="sr-btn" href="${next}">كمّل ←</a><a class="sr-btn ghost" href="${pageUrl('student.html')}">🎓 داشبوردي</a>`, 'ok');
  setTimeout(() => location.replace(next), 900);
}