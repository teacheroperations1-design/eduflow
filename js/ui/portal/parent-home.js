// Parent home — NO monthly attendance map, no session squares. Praise tier per child + money + posts.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { esc } from '../components/modal.js';
import { childrenOf } from '../../domain/assignments.js';
import * as payments from '../../domain/payments.js';
import * as cycles from '../../domain/cycles.js';
import * as points from '../../domain/points.js';
import { schedulesOf, fmt12, dayAr } from '../../domain/schedule.js';
import { ratingFor, ratingBadgeHTML } from '../family/attendance-rating.js';
import { personImage, initialAvatar } from '../../core/images.js';

const st = { child:'' };
const fmt = n => Number(n||0).toLocaleString('en-US');
const num = (v,d=0) => Number.isFinite(Number(v)) ? Number(v) : d;
const first = s => String(s?.name||'ابنك').trim().split(/\s+/)[0];
const teamOf = g => { const t = repo.get('users', g?.teacherId); return t?.name ? 'تيم '+t.name : 'تيم الأستاذ'; };
const groupsOf = sid => repo.list('groups').filter(g => (g.studentIds||[]).map(String).includes(String(sid)));

const CSS = `
.ph{--ink:#04051a;--pane:#0e1332;--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);
 --txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--dim:#606d92;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--magenta:#ec4899;
 --jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 display:flex;flex-direction:column;gap:15px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.ph *{box-sizing:border-box}
.ph ::-webkit-scrollbar{width:10px;height:10px}
.ph ::-webkit-scrollbar-track{background:rgba(124,109,242,.08);border-radius:99px;margin:4px}
.ph ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.ph ::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--cyan),var(--iris2));background-clip:padding-box}
@keyframes phIn{from{opacity:0;transform:translateY(15px)}to{opacity:1;transform:none}}
@keyframes phBreath{0%,100%{opacity:.4;transform:scale(1)}50%{opacity:.8;transform:scale(1.07)}}
.ph-a{animation:phIn .46s cubic-bezier(.2,.85,.3,1) both}
.ph-hero{position:relative;overflow:hidden;border-radius:22px;padding:22px;color:#fff;
 background:linear-gradient(135deg,#6d6df2 0%,#8b8bf5 48%,#a5a5ff 100%);box-shadow:0 20px 50px rgba(109,109,242,.32)}
.ph-hero::before{content:"";position:absolute;inset:0;opacity:.13;pointer-events:none;background-image:radial-gradient(rgba(255,255,255,.6) 1px,transparent 1px);background-size:20px 20px}
.ph-hero::after{content:"";position:absolute;width:300px;height:300px;top:-170px;inset-inline-end:-90px;border-radius:50%;
 background:radial-gradient(circle,rgba(255,255,255,.32),transparent 66%);filter:blur(28px);pointer-events:none;animation:phBreath 7s ease-in-out infinite}
.ph-hr{position:relative;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.ph-av{width:66px;height:66px;border-radius:50%;object-fit:cover;flex:none;border:3px solid rgba(255,255,255,.4);background:rgba(255,255,255,.2)}
.ph-hm{flex:1;min-width:190px}
.ph-eye{font-size:11px;font-weight:800;letter-spacing:.5px;opacity:.9;text-transform:uppercase}
.ph-hm h2{font-size:clamp(20px,4vw,27px);font-weight:900;margin:5px 0 6px;line-height:1.25}
.ph-hsub{font-size:12.5px;opacity:.95;display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.ph-hsub b{font-family:var(--font-en,'Poppins',monospace);background:rgba(255,255,255,.22);padding:2px 10px;border-radius:99px}
.ph-sel{padding:10px 13px;border-radius:11px;border:1px solid rgba(255,255,255,.36);background:rgba(255,255,255,.2);color:#fff;font-family:inherit;font-size:13px;font-weight:800;max-width:200px}
.ph-sel option{color:#111}
.ph-card{background:linear-gradient(152deg,rgba(14,19,50,.88),rgba(9,13,36,.74));border:1px solid var(--line);
 border-radius:18px;padding:17px;display:flex;flex-direction:column;gap:12px;position:relative;overflow:hidden}
.ph-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--ch,var(--iris)),var(--ch2,var(--iris2)))}
.ph-ch{display:flex;align-items:flex-start;gap:10px;flex-wrap:wrap}
.ph-ch b{flex:1;min-width:130px;font-size:15px;font-weight:900;line-height:1.4}
.ph-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:13px;align-items:start}
.ph-tier{display:flex;align-items:center;gap:14px;padding:15px;border-radius:16px;
 background:linear-gradient(148deg,var(--tb,rgba(124,109,242,.16)),rgba(4,6,26,.55));border:1px solid var(--th,rgba(146,152,255,.3))}
.ph-tico{width:54px;height:54px;border-radius:16px;display:grid;place-items:center;font-size:26px;flex:none;background:rgba(4,6,26,.5);border:1px solid var(--th,rgba(146,152,255,.3))}
.ph-ttx{flex:1;min-width:0}
.ph-ttx b{display:block;font-size:16px;font-weight:900;line-height:1.3}
.ph-ttx small{display:block;font-size:11px;color:var(--txt2);margin-top:4px;line-height:1.65}
.ph-ladder{display:flex;gap:5px}
.ph-ls{flex:1;height:6px;border-radius:99px;background:rgba(150,164,190,.18);overflow:hidden}
.ph-ls i{display:block;height:100%;width:0;border-radius:99px;transition:width .8s cubic-bezier(.2,.85,.3,1)}
.ph-ls.on i,.ph-ls.past i{width:100%}
.ph-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px dashed var(--line2);font-size:12px;flex-wrap:wrap}
.ph-line:last-child{border:none}
.ph-line span{color:var(--mute);font-weight:700}
.ph-line b{font-family:var(--font-en,'Poppins',monospace);font-weight:800}
.ph-line b.ar{font-family:inherit}
.ph-line b.due{color:var(--rose2)}.ph-line b.clr{color:var(--jade2)}
.ph-sub{font-size:10.5px;color:var(--mute);line-height:1.7}
.ph-sub b{color:var(--iris2)}
.ph-pill{font-size:9.5px;font-weight:800;padding:4px 10px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap}
.ph-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.ph-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.ph-money{display:flex;align-items:baseline;justify-content:space-between;gap:11px;flex-wrap:wrap;background:rgba(4,6,26,.5);border:1px solid var(--line2);border-radius:13px;padding:13px 15px}
.ph-money .l{font-size:11.5px;color:var(--mute);font-weight:700;line-height:1.6}
.ph-money .v{font-family:var(--font-en,'Poppins',monospace);font-size:22px;font-weight:800}
.ph-note{border-radius:12px;padding:11px 14px;font-size:11.5px;line-height:1.85;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.ph-note b{color:var(--iris2)}
.ph-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}
.ph-note.amber b{color:var(--amber2)}
.ph-acts{display:flex;gap:8px;flex-wrap:wrap}
.ph-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:140px;display:inline-flex;align-items:center;justify-content:center;gap:6px;
 padding:12px 17px;border-radius:12px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;
 font-family:inherit;font-size:12px;font-weight:800;cursor:pointer;text-decoration:none!important;
 transition:transform .2s cubic-bezier(.2,.85,.3,1),box-shadow .2s;box-shadow:0 8px 22px rgba(92,79,214,.32)}
.ph-btn .sh{position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.26),transparent 70%);transform:translateX(-130%);transition:transform .65s;pointer-events:none}
.ph-btn:hover .sh{transform:translateX(130%)}
.ph-btn:hover{transform:translateY(-3px);box-shadow:0 16px 34px rgba(92,79,214,.48)}
.ph-btn.gh{background:rgba(9,13,36,.72);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.ph-btn.gh:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.ph-empty{text-align:center;padding:30px;color:var(--mute);font-size:13px}
.ph-empty i{font-style:normal;font-size:36px;display:block;margin-bottom:9px}
@media (max-width:640px){.ph-hero{padding:17px}.ph-av{width:54px;height:54px}.ph-grid{grid-template-columns:1fr}.ph-sel{max-width:100%;flex:1}
 .ph-btn{flex:1 1 100%}.ph-tico{width:46px;height:46px;font-size:22px}.ph-ttx b{font-size:14px}}
`;
function css(){ if(document.getElementById('phCss')) return; const s=document.createElement('style'); s.id='phCss'; s.textContent=CSS; document.head.appendChild(s); }

export async function mountParentHome(el, opts = {}){
  css();
  const user = opts.user || auth.getCurrentUser();
  let kids = opts.kids || window.__efParentKids || (user?.role === 'parent' ? childrenOf(user) : []);
  if(!kids.length && user?.role === 'student') kids = [user];
  if(!kids.length){
    el.innerHTML = '<div class="ph"><div class="ph-card ph-empty"><i>👨‍👩‍👦</i>مفيش أبناء مربوطين برقمك — كلّم تيم الأستاذ يربط رقمك في ملف الطالب.</div></div>';
    return;
  }
  if(!st.child || !kids.some(k => k.id === st.child)) st.child = kids[0].id;
  const kid = repo.get('users', st.child) || kids[0];
  const N = first(kid);
  const gs = groupsOf(st.child);
  const R = ratingFor(st.child);
  const t = R.tier;
  const per = gs.map(g => {
    const key = cycles.openRangeOf(g).key;
    const rows = payments.dueMonths(st.child, g);
    const cur = rows.find(r => r.month === key) || { fee: payments.effFee(kid,g), paid:0, rem: payments.effFee(kid,g) };
    const arr = rows.filter(r => r.month !== key).reduce((s,r) => s + num(r.rem), 0);
    const gr = R.groups.find(x => x.group.id === g.id);
    return { g, cur, arr, tier: gr?.tier || t };
  });
  const tRem = per.reduce((s,x) => s + num(x.cur.rem), 0);
  const tArr = per.reduce((s,x) => s + x.arr, 0);
  const tPaid = per.reduce((s,x) => s + num(x.cur.paid), 0);
  const at = repo.query('examAttempts', a => a.studentId === st.child && a.status === 'released' && a.refType !== 'practice');
  const avg = at.length ? Math.round(at.reduce((s,a) => s + num(a.pct), 0) / at.length) : 0;
  const pendingManual = repo.query('examAttempts', a => a.studentId === st.child && a.refType !== 'practice' && num(a.manualCount) > num(a.manualGraded)).length;
  const posts = repo.query('classPosts', p => gs.some(g => g.id === p.groupId)).sort((a,b) => num(b.at) - num(a.at)).slice(0,4);
  const avatar = await personImage(kid, { size:66 }).catch(() => initialAvatar(kid.name, 66));

  el.innerHTML = `<div class="ph">
    <section class="ph-hero ph-a">
      <div class="ph-hr">
        <img class="ph-av" src="${avatar}" alt="">
        <div class="ph-hm">
          <div class="ph-eye">👨‍👩‍👦 متابعة ولي الأمر</div>
          <h2>متابعة ابنك ${esc(N)}</h2>
          <div class="ph-hsub"><span>${esc(kid.grade||'—')}</span><b>${esc(kid.code||'—')}</b></div>
        </div>
        ${kids.length > 1 ? `<select class="ph-sel" data-kid>${kids.map(k => `<option value="${esc(k.id)}" ${k.id === st.child ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select>` : ''}
      </div>
    </section>

    <div class="ph-card ph-a" style="--ch:${t.hue};--ch2:${t.hue2}">
      <div class="ph-ch"><b>📸 مواظبة ابنك ${esc(N)}</b>${R.hasData ? `<span class="ph-pill">${R.trend.icon} ${esc(R.trend.ar)}</span>` : ''}</div>
      <div class="ph-tier" style="--th:${t.hue}66;--tb:${t.hue}1f">
        <div class="ph-tico">${t.icon}</div>
        <div class="ph-ttx"><b style="color:${t.hue}">${esc(t.ar)}</b><small>${esc(R.hasData ? t.line : 'أول ما يحضر حصص هيظهر تقييمه')}</small></div>
      </div>
      <div class="ph-ladder">${[...Array(4)].map((_,i) => {
        const idx = 3 - i;
        const cls = !R.hasData ? '' : idx === R.level ? 'on' : idx > R.level ? 'past' : '';
        const hue = ['#f87171','#fbbf24','#22d3ee','#34d399'][idx];
        return `<div class="ph-ls ${cls}"><i style="background:${hue}"></i></div>`;
      }).join('')}</div>
      <div class="ph-note">التقييم بيتحدّث بعد كل حصة معتمدة. لو ${esc(N)} حضر حصة ومتسجّلتش، يقدر يبعت اعتراض من حسابه وتيم الأستاذ هيراجعه.</div>
      ${R.hasData && R.next ? `<div class="ph-note amber">🎯 الهدف الجاي: <b>${esc(R.next.ar)}</b> — ${esc(R.next.tip)}</div>` : ''}
      <div class="ph-acts"><button class="ph-btn gh" data-go="attendance"><span class="sh"></span>📸 تفاصيل المواظبة</button></div>
    </div>

    <div class="ph-grid">
      <div class="ph-card ph-a"><div class="ph-ch"><b>📊 ملخص ${esc(N)}</b></div>
        <div class="ph-line"><span>المواظبة</span>${ratingBadgeHTML(st.child,{size:'sm'})}</div>
        <div class="ph-line"><span>متوسط الدرجات</span><b>${avg}%</b></div>
        <div class="ph-line"><span>النقاط</span><b>${fmt(points.pointsBalance(st.child))}</b></div>
        <div class="ph-line"><span>مجموعات</span><b>${gs.length}</b></div>
        <div class="ph-line"><span>امتحانات مقيمة</span><b>${at.length}</b></div>
        <div class="ph-line"><span>المتبقي</span><b class="${tRem+tArr?'due':'clr'}">${fmt(tRem+tArr)} ج</b></div>
        ${pendingManual?`<div class="ph-note amber">🖊️ <b>${pendingManual}</b> امتحان فيه إجابة لسه قيد التصحيح.</div>`:''}
        <div class="ph-acts"><button class="ph-btn gh" data-go="grades"><span class="sh"></span>📊 الدرجات</button></div></div>
      <div class="ph-card ph-a" style="--ch:#10b981;--ch2:#34d399"><div class="ph-ch"><b>💰 مدفوعات ${esc(N)}</b></div>
        <div class="ph-line"><span>مسدد الدورة</span><b class="clr">${fmt(tPaid)} ج</b></div>
        <div class="ph-line"><span>متبقي الدورة</span><b class="${tRem?'due':'clr'}">${fmt(tRem)} ج</b></div>
        <div class="ph-line"><span>متأخرات سابقة</span><b class="${tArr?'due':'clr'}">${fmt(tArr)} ج</b></div>
        <div class="ph-money"><span class="l">${tRem+tArr ? 'المتبقي على '+esc(N) : 'الحالة'}</span><span class="v" style="color:${tRem+tArr?'#fbbf24':'#34d399'}">${tRem+tArr ? fmt(tRem+tArr)+' ج' : 'خالص ✅'}</span></div>
        <div class="ph-note">الدفع مع تيم الأستاذ أو السنتر.</div>
        <div class="ph-acts"><button class="ph-btn gh" data-go="payments"><span class="sh"></span>💰 التفاصيل</button></div></div>
    </div>

    <div class="ph-ch" style="margin-top:2px"><b style="font-size:16px">🗂️ مجموعات ${esc(N)}</b><span class="ph-pill">${per.length}</span></div>
    ${per.length ? `<div class="ph-grid">${per.map((x,i) => {
      const total = num(x.cur.rem) + x.arr;
      const slots = schedulesOf(x.g).map(s => dayAr(s.day)+' '+fmt12(s.time)).join(' · ');
      return `<article class="ph-card ph-a" style="--ch:${x.tier.hue};--ch2:${x.tier.hue2};animation-delay:${i*55}ms">
        <div class="ph-ch"><b>${esc(x.g.name)}</b>${ratingBadgeHTML(st.child,{groupId:x.g.id,size:'sm'})}</div>
        <div class="ph-sub">🧑‍🏫 <b>${esc(teamOf(x.g))}</b>${x.g.center ? ' · 🏢 '+esc(x.g.center) : ''}</div>
        <div class="ph-line"><span>المواعيد</span><b class="ar" style="font-size:11px">${esc(slots||'—')}</b></div>
        <div class="ph-money"><span class="l">${total ? 'المتبقي' : 'الحالة'}${x.arr ? '<br>منه '+fmt(x.arr)+' متأخرات' : ''}</span><span class="v" style="color:${total?'#fbbf24':'#34d399'}">${total ? fmt(total)+' ج' : 'خالص ✅'}</span></div>
      </article>`;
    }).join('')}</div>` : `<div class="ph-card ph-empty ph-a"><i>🗂️</i>ابنك ${esc(N)} مش متسجّل في مجموعات</div>`}

    <div class="ph-card ph-a"><div class="ph-ch"><b>📋 سبورات ${esc(N)}</b><span class="ph-pill">${posts.length}</span></div>
      ${posts.length ? posts.map(p => `<div class="ph-line"><span style="flex:1;min-width:110px"><b class="ar" style="color:var(--txt);font-size:12.5px">${esc(p.title||'سبورة')}</b><div class="ph-sub">${esc(p.groupName||repo.get('groups',p.groupId)?.name||'')}</div></span><span class="ph-pill">${esc(p.date||'')}</span></div>`).join('') : '<div class="ph-empty">مفيش سبورات لسه</div>'}
      <div class="ph-acts"><button class="ph-btn gh" data-go="posts"><span class="sh"></span>📋 كل السبورات</button></div></div>

    <div class="ph-acts">
      <a class="ph-btn" href="${pageUrl('report.html')}?student=${encodeURIComponent(st.child)}" target="_blank" rel="noopener"><span class="sh"></span>📄 تقرير ${esc(N)} المطبوع</a>
      <button class="ph-btn gh" data-go="attendance"><span class="sh"></span>📸 المواظبة</button>
    </div>
  </div>`;
  const re = () => mountParentHome(el, opts);
  el.querySelector('[data-kid]')?.addEventListener('change', e => { st.child = e.target.value; re(); });
  el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { location.hash = '#' + b.dataset.go; });
}
export default mountParentHome;