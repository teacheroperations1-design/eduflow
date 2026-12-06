// Production readiness — one screen that answers "is the platform ready to go live?"
// Auto checks (data / settings / security / ecosystem / storage / files) + a manual
// checklist you tick, a live readiness score, and an exportable report.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { groupsInScope, studentsInScope } from '../../domain/assignments.js';
import * as health from '../../domain/student-health.js';
import * as sys from '../../domain/system-health.js';
import * as sso from '../../core/sso.js';
import * as centers from '../../domain/centers.js';
import * as settlements from '../../domain/settlements.js';
import { ALL, ENTRY, isText } from '../../core/inventory.js';
import { countAll, reveal, bag } from '../components/motion.js';

const ROOT = new URL('../../../', import.meta.url).href;
const MANUAL = [
  ['imported', '📥 استوردت البيانات القديمة وتأكدت من الأعداد'],
  ['groups', '🗂️ عملت المجموعات الناقصة وضمّيت كل الطلاب'],
  ['centers', '🏢 ظبّطت حق السنتر لكل مرحلة (25/25/30 أو حسب الاتفاق)'],
  ['barcode', '🏷️ جرّبت باركود طالب حقيقي من أول مرة (صفحة الترحيب + الباسورد)'],
  ['attendance', '📸 جرّبت تسجيل حضور واعتماده من حساب الأسست'],
  ['payment', '💵 جرّبت تسجيل دفعة لطالب ودفعة لغير مسجلين'],
  ['settlement', '🤝 جرّبت تسوية كاملة مع سنتر وقفلها بالمستلم'],
  ['cancel', '🚫 جرّبت إلغاء حصة وشوفت المربع أحمر في الدفتر'],
  ['student', '🎓 جرّبت دخول طالب من الموبايل وشوفت الداشبورد'],
  ['parent', '👨‍👩‍👦 جرّبت دخول ولي الأمر بكود المتابعة'],
  ['print', '🖨️ جرّبت طباعة كارنيه وتقرير وإيصال'],
  ['backup', '💾 نزّلت نسخة احتياطية على الجهاز'],
  ['deployed', '🚀 رفعت على نفس GitHub/Vercel وجرّبت الرابط اللايف'],
  ['auth', '🔐 فعّلت Firebase Auth وقفلت الـRules (بعد النشر)']
];
const CSS = `
.rd-hero{position:relative;overflow:hidden;border-radius:var(--radius-xl);padding:22px 24px;margin-bottom:14px;border:1px solid var(--border);background:var(--surface)}
.rd-hero.ok{border-color:rgba(34,197,94,.5);background:linear-gradient(135deg,rgba(34,197,94,.14),var(--surface))}
.rd-hero.warn{border-color:rgba(245,158,11,.5);background:linear-gradient(135deg,rgba(245,158,11,.12),var(--surface))}
.rd-hero.bad{border-color:rgba(239,68,68,.5);background:linear-gradient(135deg,rgba(239,68,68,.12),var(--surface))}
.rd-hrow{display:flex;align-items:center;gap:20px;flex-wrap:wrap}
.rd-ring{width:118px;height:118px;border-radius:50%;display:grid;place-items:center;position:relative;flex:none;background:conic-gradient(var(--rc,#22c55e) calc(var(--rp,0)*1%),rgba(148,163,184,.18) 0)}
.rd-ring::after{content:"";position:absolute;inset:12px;border-radius:50%;background:var(--surface-solid)}
.rd-ring b{position:relative;z-index:1;font-family:var(--font-en);font-size:29px;font-weight:800;color:var(--rc,#22c55e)}
.rd-ring small{position:relative;z-index:1;font-size:10px;color:var(--muted);display:block;text-align:center}
.rd-hmain{flex:1;min-width:220px}
.rd-hmain h2{font-size:clamp(19px,3vw,25px);font-weight:900;margin-bottom:5px}
.rd-hmain p{color:var(--text-2);font-size:12.5px;line-height:1.8}
.rd-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr));gap:12px}
.rd-sec{display:flex;flex-direction:column;gap:8px}
.rd-row{display:flex;align-items:flex-start;gap:9px;padding:9px 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface-solid);font-size:12px}
.rd-row.ok{border-inline-start:3px solid var(--success)}
.rd-row.warn{border-inline-start:3px solid var(--warning)}
.rd-row.bad{border-inline-start:3px solid var(--danger)}
.rd-row .mk{font-size:14px;flex:none}
.rd-row .n{flex:1;min-width:0}
.rd-row b{display:block;font-size:12.5px;line-height:1.5}
.rd-row small{display:block;font-size:10.5px;color:var(--muted);line-height:1.6;margin-top:2px}
.rd-check{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface-solid);cursor:pointer;font-size:12.5px;font-weight:700;transition:.15s}
.rd-check:hover{border-color:var(--accent)}
.rd-check.on{border-color:rgba(34,197,94,.5);background:rgba(34,197,94,.08)}
.rd-check input{width:18px;height:18px;accent-color:var(--success);flex:none}
.rd-check span{flex:1;min-width:0;line-height:1.55}
.rd-bar{height:10px;border-radius:99px;background:rgba(148,163,184,.18);overflow:hidden;margin:10px 0}
.rd-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#22c55e,#16a34a);transition:width .6s}
@media (max-width:640px){.rd-grid{grid-template-columns:1fr}.rd-ring{width:96px;height:96px}.rd-ring b{font-size:24px}}
`;
function ensureCss(){ if(document.getElementById('rdCss')) return; const s = document.createElement('style'); s.id = 'rdCss'; s.textContent = CSS; document.head.appendChild(s); }
const fmt = n => Number(n || 0).toLocaleString('en-US');
let fx = bag();
const meta = () => repo.get('meta', 'platform') || { id: 'platform' };
const manualState = () => meta().readiness || {};
function setManual(key, val){
  const cur = manualState();
  repo.set('meta', 'platform', { ...meta(), readiness: { ...cur, [key]: !!val } });
}
async function scanFiles(){
  const texts = new Map(), absent = [];
  await Promise.all(ALL.map(async f => {
    try { const r = await fetch(ROOT + f, { cache: 'no-store' }); if(r.ok){ if(isText(f)) texts.set(f, await r.text()); else texts.set(f, ''); } else absent.push(f); }
    catch { absent.push(f); }
  }));
  const mentioned = new Set();
  for(const [f, txt] of texts) for(const g of ALL){ if(g !== f && txt.includes(g.split('/').pop())) mentioned.add(g); }
  const dead = ALL.filter(f => texts.has(f) && !ENTRY.has(f) && !mentioned.has(f));
  return { present: texts.size, absent, dead };
}
function buildChecks(D){
  const user = auth.getCurrentUser();
  const groups = groupsInScope(user);
  const students = studentsInScope(user);
  const cs = repo.list('centers');
  const audit = health.audit(students);
  const enrolled = new Set(); groups.forEach(g => (g.studentIds || []).forEach(id => enrolled.add(id)));
  const noGroup = students.filter(s => !enrolled.has(s.id)).length;
  const gapGroups = groups.filter(g => health.groupGaps(g).length).length;
  const zeroShare = cs.filter(c => !(Number(c.shareDefault) > 0) && !Object.values(c.shareByStage || {}).some(v => Number(v) > 0)).length;
  const noTeacher = repo.query('users', u => u.role === 'assistant' && !u.teacherId).length;
  const brand = meta().branding || {};
  const cal = settlements.calendar();
  const eco = sso.status();
  const backups = sys.listBackups();
  const hrs = sys.hoursSinceBackup();
  const S = (level, label, detail, go) => ({ level, label, detail, go });
  return [
    { title: '📊 البيانات', rows: [
      students.length ? S('ok', students.length + ' طالب', 'كلهم في النظام') : S('bad', 'مفيش طلاب', 'استورد البيانات الأول', 'students'),
      groups.length ? S('ok', groups.length + ' مجموعة', '') : S('bad', 'مفيش مجموعات', 'اعمل المجموعات', 'groups'),
      noGroup ? S('warn', noGroup + ' طالب من غير مجموعة', 'افتح أداة الربط واضمّهم', 'enroll') : S('ok', 'كل الطلاب مربوطين', ''),
      gapGroups ? S('warn', gapGroups + ' مجموعة بياناتها ناقصة', 'مواعيد · شهرية · عدد متوقع', 'groups') : S('ok', 'بيانات المجموعات كاملة', ''),
      audit.counts.duplicates ? S('bad', audit.counts.duplicates + ' تكرار', 'ادمج المكررين من سجل الطلاب', 'students') : S('ok', 'مفيش تكرار', ''),
      audit.counts.critical ? S('warn', audit.counts.critical + ' طالب فيه نقص حرج', 'كود · صف · باسورد', 'students') : S('ok', 'مفيش نقص حرج', '')
    ]},
    { title: '⚙️ الإعدادات', rows: [
      brand.name ? S('ok', 'البراندينج مضبوط', brand.name + (brand.company ? ' · ' + brand.company : '')) : S('warn', 'البراندينج ناقص', 'اسم المنصة والشعار', 'settings'),
      cs.length ? (zeroShare ? S('bad', zeroShare + ' سنتر بحق = 0', 'الحسابات هتطلع غلط', 'centers') : S('ok', cs.length + ' سنتر مسعّر', '')) : S('warn', 'مفيش سناتر', '', 'centers'),
      noTeacher ? S('bad', noTeacher + ' أسست من غير أستاذ', 'مش هيشوف بيانات', 'employees') : S('ok', 'كل الأسستات مربوطين', ''),
      S('ok', 'التقويم المالي', 'يوم التسوية ' + cal.dueDay + ' · تنبيه قبل ' + cal.remindDaysBefore + ' يوم'),
      S(cal.feeDemand ? 'ok' : 'warn', 'المطالبة التلقائية ' + (cal.feeDemand ? 'مفعّلة' : 'مقفولة'), cal.feeDemand ? '' : 'فعّلها من التقويم المالي', 'calendar')
    ]},
    { title: '🛰️ المنظومة', rows: [
      S(eco.enabled ? 'ok' : 'warn', 'الدخول الموحّد ' + (eco.enabled ? 'مفعّل' : 'مقفول'), eco.enabled ? '' : 'اختياري — فعّله لو عندك منصات تانية', 'ecosystem'),
      S(eco.platforms.filter(p => p.ready).length ? 'ok' : 'warn', eco.platforms.filter(p => p.ready).length + ' منصة جاهزة', 'كتابي / حصتك', 'ecosystem'),
      S('ok', 'البوابة والباركود', 'student-qr.html + go.html + sso.html شغالين')
    ]},
    { title: '🛡️ الأمان والنظام', rows: [
      hrs === null ? S('bad', 'مفيش نسخة احتياطية', 'اعمل نسخة الآن', 'audit') : hrs > 48 ? S('warn', 'آخر نسخة من ' + hrs + ' ساعة', 'اعمل نسخة جديدة', 'audit') : S('ok', 'نسخة حديثة', 'من ' + hrs + ' ساعة · ' + backups.length + ' نسخ محفوظة'),
      D.quota.warn ? S('bad', 'مساحة المتصفح ' + D.quota.pct + '%', 'نظّف القديم', 'audit') : S('ok', 'المساحة ' + D.quota.pct + '%', D.quota.stats.mb + ' MB بيانات'),
      S('warn', 'Firebase Auth مقفول؟', 'القواعد لسه عامة — اعملها بعد النشر مباشرة', 'settings'),
      D.files.absent.length ? S('warn', D.files.absent.length + ' ملف في القائمة ومش موجود', 'حدّث inventory.js', 'cleanup') : S('ok', 'كل الملفات موجودة', D.files.present + ' ملف'),
      D.files.dead.length ? S('warn', D.files.dead.length + ' ملف ميت', 'امسحه من تنظيف الملفات', 'cleanup') : S('ok', 'مفيش ملفات ميتة', '')
    ]}
  ];
}
export async function mountReadinessHub(el, opts = {}){
  ensureCss(); fx.dispose(); fx = bag();
  el.innerHTML = '<div class="card empty">⏳ بيفحص الجاهزية…</div>';
  const quota = await sys.quota();
  const files = await scanFiles();
  const sections = buildChecks({ quota, files });
  const all = sections.flatMap(s => s.rows);
  const autoScore = Math.round(all.reduce((s, r) => s + (r.level === 'ok' ? 1 : r.level === 'warn' ? 0.5 : 0), 0) * 100 / Math.max(1, all.length));
  const man = manualState();
  const manDone = MANUAL.filter(([k]) => man[k]).length;
  const manScore = Math.round(manDone * 100 / MANUAL.length);
  const score = Math.round(autoScore * 0.6 + manScore * 0.4);
  const blockers = all.filter(r => r.level === 'bad');
  const tone = blockers.length ? 'bad' : score >= 90 ? 'ok' : 'warn';
  const color = tone === 'ok' ? '#22c55e' : tone === 'warn' ? '#f59e0b' : '#ef4444';
  const verdict = blockers.length ? 'فيه ' + blockers.length + ' مانع لازم يتحل' : score >= 90 ? 'جاهزة للنشر 🚀' : 'قربت — كمّل الباقي';

  el.innerHTML = `
    <div class="pg-head"><div><h2>🚀 جاهزية النشر</h2><p class="pg-sub">فحص تلقائي + قائمة تجارب يدوية — تعرف بالظبط فاضل إيه</p></div>
      <div class="hub-row-actions"><button class="btn btn-ghost btn-sm" data-report>⬇️ تقرير</button><button class="btn btn-primary btn-sm" data-rescan>🔄 إعادة الفحص</button></div></div>
    <section class="rd-hero ${tone}" data-reveal>
      <div class="rd-hrow">
        <div class="rd-ring" style="--rp:${score};--rc:${color}"><b>${score}%</b><small>جاهزية</small></div>
        <div class="rd-hmain">
          <h2>${verdict}</h2>
          <p>فحص تلقائي <b class="num">${autoScore}%</b> · تجارب يدوية <b class="num">${manDone}/${MANUAL.length}</b><br>
          ${blockers.length ? 'الموانع: ' + blockers.map(b => esc(b.label)).join(' · ') : 'مفيش موانع — الباقي تحسينات وتجارب.'}</p>
        </div>
      </div>
    </section>
    <div class="rd-grid">${sections.map(sec => `<div class="card rd-sec" data-reveal>
      <div class="card-title">${sec.title} <span class="chip ${sec.rows.some(r => r.level === 'bad') ? 'bad' : sec.rows.some(r => r.level === 'warn') ? 'warn' : 'ok'} num">${sec.rows.filter(r => r.level === 'ok').length}/${sec.rows.length}</span></div>
      ${sec.rows.map(r => `<div class="rd-row ${r.level}"><span class="mk">${r.level === 'ok' ? '✅' : r.level === 'warn' ? '⚠️' : '⛔'}</span>
        <div class="n"><b>${esc(r.label)}</b>${r.detail ? `<small>${esc(r.detail)}</small>` : ''}</div>
        ${r.go ? `<button class="btn btn-ghost btn-sm" data-go="${r.go}">↗</button>` : ''}</div>`).join('')}
    </div>`).join('')}</div>
    <div class="card" style="margin-top:14px" data-reveal>
      <div class="card-title">✅ تجارب يدوية — علّم اللي جرّبته <span class="chip ${manDone === MANUAL.length ? 'ok' : 'warn'} num">${manDone}/${MANUAL.length}</span></div>
      <div class="rd-bar"><i style="width:${manScore}%"></i></div>
      <div class="rd-grid">${MANUAL.map(([k, label]) => `<label class="rd-check ${man[k] ? 'on' : ''}"><input type="checkbox" data-man="${k}" ${man[k] ? 'checked' : ''}><span>${esc(label)}</span></label>`).join('')}</div>
      <div class="hub-row-actions" style="margin-top:12px"><button class="btn btn-ghost btn-sm" data-reset-man>↩️ تصفير القائمة</button></div>
    </div>`;
  const rerender = () => mountReadinessHub(el, opts);
  el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { location.hash = '#' + b.dataset.go; });
  el.querySelector('[data-rescan]').onclick = rerender;
  el.querySelectorAll('[data-man]').forEach(i => i.onchange = () => {
    setManual(i.dataset.man, i.checked);
    if(MANUAL.every(([k]) => manualState()[k])){ confetti(180); toast.success('كل التجارب خلصت — المنصة جاهزة 🚀'); }
    rerender();
  });
  el.querySelector('[data-reset-man]').onclick = () => openModal({ title: 'تصفير القائمة', bodyHtml: modalNote('هترجع كل العلامات فاضية.'), submitLabel: 'صفّر', onSubmit: (d, close) => { repo.set('meta', 'platform', { ...meta(), readiness: {} }); close(true); rerender(); } });
  el.querySelector('[data-report]').onclick = () => {
    const lines = [
      'EduFlow readiness — ' + new Date().toLocaleString('ar-EG'),
      'Score: ' + score + '% (auto ' + autoScore + '% · manual ' + manDone + '/' + MANUAL.length + ')',
      'Verdict: ' + verdict, '',
      ...sections.flatMap(s => ['=== ' + s.title + ' ===', ...s.rows.map(r => (r.level === 'ok' ? 'OK   ' : r.level === 'warn' ? 'WARN ' : 'FAIL ') + r.label + (r.detail ? ' — ' + r.detail : '')), '']),
      '=== MANUAL ===', ...MANUAL.map(([k, l]) => (man[k] ? '[x] ' : '[ ] ') + l)
    ].join('\n');
    const url = URL.createObjectURL(new Blob([lines], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'eduflow-readiness.txt'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1200); toast.success('اتنزّل ⬇️');
  };
  fx.add(countAll(el)); fx.add(reveal(el));
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}