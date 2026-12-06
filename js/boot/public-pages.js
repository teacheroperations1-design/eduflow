// Public pages: about + teachers. Assets come from core/assets.
import { initCore, initDatabase, applyBranding } from '../core/init.js';
import { repo } from '../core/repo.js';
import { pageUrl, indexUrl } from '../core/paths.js';
import { logoUrl } from '../core/assets.js';
import { esc } from '../ui/components/modal.js';

const root = () => document.getElementById('pbRoot');
const isTeachers = /teachers\.html$/i.test(location.pathname);
const wa = phone => 'https://wa.me/' + String(phone || '').replace(/\D/g, '').replace(/^0/, '2');
window._pageReady = true;

main().catch(e => {
  root().innerHTML = `<div class="pb-card"><h1>⚠️ مشكلة</h1><p>${esc(e?.message || e)}</p><a class="pb-btn" href="${indexUrl()}">الرئيسية</a></div>`;
});
async function main(){
  initCore(); await initDatabase(); try { await applyBranding(); } catch {}
  const brand = window.EduFlow?.brand || {};
  const teachers = repo.query('users', u => u.role === 'teacher' && u.active !== false);
  const centers = repo.list('centers').filter(c => c.active !== false);
  const groups = repo.list('groups');
  const students = repo.query('users', u => u.role === 'student' && u.active !== false);

  if(isTeachers){
    root().innerHTML = `
      <section class="pb-hero"><h1>🧑‍🏫 أساتذتنا</h1><p>${esc(brand.name || 'EduFlow')} — نخبة الأساتذة في كل المراحل</p></section>
      <div class="pb-grid">${teachers.length ? teachers.map(t => {
        const gs = groups.filter(g => g.teacherId === t.id);
        const grades = [...new Set(gs.map(g => g.grade).filter(Boolean))];
        const cs = [...new Set(gs.map(g => g.center).filter(Boolean))];
        return `<article class="pb-card pb-t">
          ${t.photoUrl ? `<img class="pb-photo" src="${esc(t.photoUrl)}" alt="${esc(t.name)}">` : `<div class="pb-photo pb-ph">${esc(String(t.name || '?')[0])}</div>`}
          <b>${esc(t.name)}</b>
          ${t.subject ? `<span class="pb-chip">${esc(t.subject)}</span>` : ''}
          ${t.bio ? `<p>${esc(t.bio)}</p>` : ''}
          <div class="pb-meta">${gs.length} مجموعة · ${cs.length} سنتر</div>
          ${grades.length ? `<div class="pb-chips">${grades.slice(0, 6).map(x => `<span class="pb-chip">${esc(x)}</span>`).join('')}</div>` : ''}
          ${cs.length ? `<div class="pb-meta">🏢 ${cs.map(esc).join(' · ')}</div>` : ''}
          <a class="pb-btn" href="${pageUrl('register.html')}">📝 سجّل معاه</a>
        </article>`;
      }).join('') : '<div class="pb-card pb-empty">لسه مفيش أساتذة منشورين</div>'}</div>
      <div class="pb-acts">
        <a class="pb-btn ghost" href="${pageUrl('about.html')}">ℹ️ من نحن</a>
        <a class="pb-btn ghost" href="${indexUrl()}">🔑 دخول</a>
      </div>`;
    return;
  }
  root().innerHTML = `
    <section class="pb-hero">
      <img class="pb-logo" src="${esc(logoUrl(brand))}" alt="" data-brand-logo>
      <h1>${esc(brand.name || 'EduFlow')}</h1>
      <p>${esc(brand.company || 'Habbash Group')} — منصة متابعة الطالب في السنتر: حضور بالباركود · تحصيل · امتحانات · نقاط · متابعة ولي الأمر.</p>
    </section>
    <div class="pb-stats">
      <div><b class="num">${students.length}</b><span>طالب</span></div>
      <div><b class="num">${teachers.length}</b><span>أستاذ</span></div>
      <div><b class="num">${groups.length}</b><span>مجموعة</span></div>
      <div><b class="num">${centers.length}</b><span>سنتر</span></div>
    </div>
    <div class="pb-grid">
      ${[['📸','حضور بالباركود','الطالب يمسح كارنيهه وقت الحصة ويتسجّل حاضر في ثانية'],
         ['💰','تحصيل منظّم','دفتر تحصيل بمربعات الحصص ومطالبات في ميعادها وتسوية شهرية مع السنتر'],
         ['📝','امتحانات أونلاين','5 أنواع أسئلة · مؤقت · تصحيح تلقائي · مراجعة محلولة'],
         ['✨','نقاط وجوايز','كل حضور ونجاح بيديك نقاط تبدّلها من المتجر'],
         ['👨‍👩‍👦','متابعة ولي الأمر','لوحة كاملة لحضور ودرجات ومدفوعات ابنه'],
         ['📋','سبورة الحصة','ملخص الحصة والواجب وصور السبورة على داشبورد الطالب']]
        .map(([i, t, d]) => `<article class="pb-card"><span class="pb-ico">${i}</span><b>${t}</b><p>${d}</p></article>`).join('')}
    </div>
    ${centers.length ? `<div class="pb-sec">🏢 سناترنا</div><div class="pb-grid">${centers.map(c => `<article class="pb-card">
      <b>${esc(c.name)}</b>${c.address ? `<p>${esc(c.address)}</p>` : ''}
      ${c.manager ? `<div class="pb-meta">المسؤول: ${esc(c.manager)}</div>` : ''}
      ${c.phone ? `<a class="pb-btn ghost" href="${wa(c.phone)}" target="_blank" rel="noopener">💬 واتساب</a>` : ''}
    </article>`).join('')}</div>` : ''}
    <div class="pb-acts">
      <a class="pb-btn" href="${pageUrl('register.html')}">📝 سجّل طلب</a>
      <a class="pb-btn ghost" href="${pageUrl('teachers.html')}">🧑‍🏫 الأساتذة</a>
      <a class="pb-btn ghost" href="${indexUrl()}">🔑 دخول</a>
      <a class="pb-btn ghost" href="${wa(brand.supportPhone || '01505497845')}" target="_blank" rel="noopener">💬 الدعم</a>
    </div>`;
}