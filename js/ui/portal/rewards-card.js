// Student rewards card — shows the two profile bonuses, what's missing, and one-tap actions.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { openPhotoManager } from '../components/people.js';
import * as ctl from '../../domain/admin-controls.js';
import { personImage, initialAvatar } from '../../core/images.js';

const CSS = `
.rw{--ink:#05061a;--pane:#0e1332;--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);
 --txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--dim:#606d92;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--magenta:#ec4899;
 --jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 position:relative;overflow:hidden;border-radius:22px;padding:22px;
 background:linear-gradient(152deg,rgba(16,22,65,.94),rgba(8,11,38,.9));
 border:1px solid var(--line);box-shadow:0 22px 58px rgba(2,4,18,.5);
 font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.rw *{box-sizing:border-box}
.rw::before{content:"";position:absolute;top:0;left:0;right:0;height:3px;
 background:linear-gradient(90deg,var(--amber),var(--magenta) 46%,var(--iris2));pointer-events:none}
.rw::after{content:"";position:absolute;width:230px;height:230px;top:-130px;inset-inline-end:-70px;border-radius:50%;
 background:radial-gradient(circle,rgba(251,191,36,.3),transparent 68%);filter:blur(30px);pointer-events:none}
@keyframes rwIn{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
@keyframes rwShine{0%{background-position:-180% 0}100%{background-position:180% 0}}
@keyframes rwPop{0%{transform:scale(.8);opacity:0}62%{transform:scale(1.06)}100%{transform:scale(1);opacity:1}}
@keyframes rwBounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
.rw-head{position:relative;z-index:1;display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:16px}
.rw-coin{width:52px;height:52px;border-radius:17px;display:grid;place-items:center;font-size:25px;flex:none;
 background:linear-gradient(142deg,var(--amber2),#d97706);box-shadow:0 10px 26px rgba(217,119,6,.42);
 animation:rwBounce 3.4s ease-in-out infinite}
.rw-ht{flex:1;min-width:160px}
.rw-ht b{display:block;font-size:17px;font-weight:900;letter-spacing:-.2px;line-height:1.3}
.rw-ht small{display:block;font-size:11.5px;color:var(--mute);margin-top:3px;line-height:1.6}
.rw-total{font-family:var(--font-en,'Poppins',monospace);font-size:15px;font-weight:800;padding:8px 15px;border-radius:99px;
 background:rgba(251,191,36,.16);border:1px solid rgba(251,191,36,.42);color:var(--amber2);white-space:nowrap;flex:none}
.rw-prog{position:relative;z-index:1;margin-bottom:16px}
.rw-plbl{display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:800;color:var(--txt2);margin-bottom:7px}
.rw-plbl b{font-family:var(--font-en,'Poppins',monospace);color:var(--iris2)}
.rw-bar{height:11px;border-radius:99px;background:rgba(150,164,190,.16);overflow:hidden;position:relative}
.rw-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--iris),var(--iris2) 52%,var(--cyan));
 transition:width .9s cubic-bezier(.2,.85,.3,1);position:relative}
.rw-bar i::after{content:"";position:absolute;inset:0;
 background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.45),transparent 70%);
 background-size:180% 100%;animation:rwShine 2.4s linear infinite}
.rw-items{position:relative;z-index:1;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,232px),1fr));gap:12px}
.rw-item{position:relative;overflow:hidden;display:flex;flex-direction:column;gap:11px;padding:16px;border-radius:17px;
 background:rgba(5,7,26,.6);border:1px solid var(--line2);transition:transform .24s,border-color .24s,background .24s}
.rw-item:hover{transform:translateY(-4px);border-color:rgba(167,139,250,.45);background:rgba(124,109,242,.08)}
.rw-item.done{border-color:rgba(52,211,153,.45);background:linear-gradient(150deg,rgba(16,185,129,.12),rgba(5,7,26,.6))}
.rw-item.ready{border-color:rgba(251,191,36,.5);background:linear-gradient(150deg,rgba(245,158,11,.12),rgba(5,7,26,.6))}
.rw-item.off{opacity:.5}
.rw-itop{display:flex;align-items:flex-start;gap:11px}
.rw-iico{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;font-size:20px;flex:none;
 background:rgba(124,109,242,.18);border:1px solid var(--line2);overflow:hidden}
.rw-iico img{width:100%;height:100%;object-fit:cover;border-radius:13px}
.rw-item.done .rw-iico{background:linear-gradient(140deg,var(--jade2),var(--jade));border-color:transparent}
.rw-item.ready .rw-iico{background:linear-gradient(140deg,var(--amber2),var(--amber));border-color:transparent}
.rw-itx{flex:1;min-width:0}
.rw-itx b{display:block;font-size:13.5px;font-weight:800;line-height:1.4}
.rw-itx small{display:block;font-size:10.5px;color:var(--mute);margin-top:3px;line-height:1.6}
.rw-pts{font-family:var(--font-en,'Poppins',monospace);font-size:17px;font-weight:800;flex:none;
 padding:5px 11px;border-radius:11px;background:rgba(251,191,36,.16);color:var(--amber2);border:1px solid rgba(251,191,36,.34)}
.rw-item.done .rw-pts{background:rgba(52,211,153,.18);color:var(--jade2);border-color:rgba(52,211,153,.4)}
.rw-state{display:flex;align-items:center;gap:7px;font-size:11px;font-weight:800;padding:7px 11px;border-radius:10px;
 background:rgba(150,164,190,.1);color:var(--mute)}
.rw-state.done{background:rgba(52,211,153,.14);color:var(--jade2)}
.rw-state.ready{background:rgba(251,191,36,.14);color:var(--amber2)}
.rw-btn{position:relative;overflow:hidden;width:100%;padding:12px;border-radius:12px;border:none;
 background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:12.5px;font-weight:800;
 cursor:pointer;transition:transform .2s cubic-bezier(.2,.85,.3,1),box-shadow .2s;box-shadow:0 8px 22px rgba(92,79,214,.34);
 display:flex;align-items:center;justify-content:center;gap:7px}
.rw-btn .sh{position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.28),transparent 70%);
 transform:translateX(-130%);transition:transform .65s cubic-bezier(.2,.85,.3,1);pointer-events:none}
.rw-btn:hover .sh{transform:translateX(130%)}
.rw-btn:hover{transform:translateY(-3px);box-shadow:0 15px 34px rgba(92,79,214,.5)}
.rw-btn:active{transform:translateY(0) scale(.98)}
.rw-btn.amber{background:linear-gradient(135deg,var(--amber2),#d97706);box-shadow:0 8px 22px rgba(217,119,6,.36)}
.rw-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669);box-shadow:0 8px 22px rgba(5,150,105,.36)}
.rw-btn.gh{background:rgba(5,7,26,.6);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.rw-btn.gh:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.rw-btn:disabled{opacity:.45;pointer-events:none;filter:grayscale(.4)}
.rw-gaps{position:relative;z-index:1;margin-top:15px;padding:13px 15px;border-radius:14px;
 background:rgba(245,158,11,.09);border:1px solid rgba(251,191,36,.3)}
.rw-gaps b{display:block;font-size:12px;font-weight:800;color:var(--amber2);margin-bottom:8px}
.rw-chips{display:flex;gap:6px;flex-wrap:wrap}
.rw-chip{font-size:10px;font-weight:800;padding:5px 11px;border-radius:99px;
 background:rgba(251,191,36,.14);color:var(--amber2);border:1px solid rgba(251,191,36,.3)}
.rw-done{position:relative;z-index:1;margin-top:15px;padding:14px 16px;border-radius:14px;text-align:center;
 background:linear-gradient(140deg,rgba(16,185,129,.16),rgba(34,211,238,.07));border:1px solid rgba(52,211,153,.4);
 animation:rwPop .5s cubic-bezier(.2,.85,.3,1) both}
.rw-done b{display:block;font-size:14px;font-weight:900;color:var(--jade2);margin-bottom:4px}
.rw-done small{display:block;font-size:11.5px;color:var(--txt2);line-height:1.7}
@media (max-width:560px){
 .rw{padding:18px;border-radius:19px}
 .rw-items{grid-template-columns:1fr}
 .rw-coin{width:46px;height:46px;font-size:22px}
 .rw-ht b{font-size:15.5px}
}
`;
function css(){ if(document.getElementById('rwCss')) return; const s=document.createElement('style'); s.id='rwCss'; s.textContent=CSS; document.head.appendChild(s); }

export async function mountRewardsCard(el, opts = {}){
  css();
  const me = opts.user || auth.getCurrentUser();
  const sid = opts.studentId || opts.sid || me?.id;
  const u = repo.get('users', sid);
  if(!u || u.role !== 'student'){ el.innerHTML = ''; return; }
  const S = await ctl.rewardStatus(sid);
  const active = S.items.filter(i => i.enabled);
  if(!active.length){ el.innerHTML = ''; return; }
  const available = active.filter(i => !i.done).reduce((s,i) => s + i.points, 0);
  const earned = active.filter(i => i.done).reduce((s,i) => s + i.points, 0);
  const allDone = active.every(i => i.done);
  const photoSrc = S.photo ? await personImage(u, { size:42 }) : null;

  el.innerHTML = `<div class="rw">
    <div class="rw-head">
      <div class="rw-coin">🎁</div>
      <div class="rw-ht">
        <b>${allDone ? 'كل مكافآت البروفايل اتجمعت 🏆' : 'كمّل بروفايلك واكسب نقاط'}</b>
        <small>${allDone ? 'شغلك تمام — كمّل حضور وتحديات عشان تزوّد رصيدك' : 'مكافأتين مستنيينك — كل واحدة ' + (active[0]?.points || 10) + ' نقطة'}</small>
      </div>
      <span class="rw-total">${available ? '+' + available + ' مستنية' : '✅ +' + earned + ' مجموع'}</span>
    </div>

    <div class="rw-prog">
      <div class="rw-plbl"><span>اكتمال البروفايل</span><b>${S.pct}%</b></div>
      <div class="rw-bar"><i style="width:${S.pct}%"></i></div>
    </div>

    <div class="rw-items">${active.map(i => {
      const cls = i.done ? 'done' : i.ready ? 'ready' : '';
      const stateCls = i.done ? 'done' : i.ready ? 'ready' : '';
      const stateTx = i.done ? '✅ أخدتها' : i.ready ? '⚡ جاهزة — اضغط لتحصيلها' : '⏳ لسه';
      const ico = i.key === 'photoUpload'
        ? (photoSrc ? `<img src="${photoSrc}" alt="">` : '📷')
        : (i.done ? '✓' : '🎯');
      return `<div class="rw-item ${cls}">
        <div class="rw-itop">
          <div class="rw-iico">${ico}</div>
          <div class="rw-itx"><b>${i.label}</b><small>${i.hint}</small></div>
          <span class="rw-pts">+${i.points}</span>
        </div>
        <div class="rw-state ${stateCls}">${stateTx}</div>
        ${i.done ? '' : i.key === 'photoUpload'
          ? `<button class="rw-btn amber" data-photo><span class="sh"></span>📷 ارفع صورتك</button>`
          : `<button class="rw-btn ${i.ready ? 'jade' : 'gh'}" data-profile><span class="sh"></span>${i.ready ? '🎁 حصّل النقاط' : '✏️ كمّل بياناتك'}</button>`}
      </div>`;
    }).join('')}</div>

    ${S.gaps.length ? `<div class="rw-gaps">
      <b>📝 فاضل عليك ${S.gaps.length} حاجة للبروفايل الكامل</b>
      <div class="rw-chips">${S.gaps.map(g => `<span class="rw-chip">${g}</span>`).join('')}</div>
    </div>` : ''}

    ${allDone ? `<div class="rw-done"><b>🏆 البروفايل كامل والصورة مرفوعة</b><small>أخدتمكافأة البروفايل والصورة. النقاط بتوصلك من الحضور والامتحانات والتحديات كمان.</small></div>` : ''}
  </div>`;

  const re = () => mountRewardsCard(el, opts);
  el.querySelector('[data-photo]')?.addEventListener('click', () => {
    openPhotoManager(u, { rewardKey: 'photoUpload', onDone: async () => {
      await ctl.checkStudentRewards(sid);
      re();
    }});
  });
  el.querySelector('[data-profile]')?.addEventListener('click', async () => {
    if(S.gaps.length === 0){
      const r = await ctl.checkStudentRewards(sid);
      if(r.granted.length){ confetti(130); toast.success('🎁 +' + r.granted.reduce((s,g)=>s+g.points,0) + ' نقطة!'); }
      else toast.info('المكافأة دي اتاخدت قبل كده');
      re();
      return;
    }
    location.hash = '#settings';
  });
}
/** Re-render on any reward/points/profile change so the card is never stale. */
export function watchRewardsCard(el, opts = {}){
  const re = () => mountRewardsCard(el, opts);
  const offs = [
    EventBus.subscribe('reward:granted', re),
    EventBus.subscribe('points:added', re),
    EventBus.subscribe('users:changed', re),
    EventBus.subscribe('images:changed', re)
  ];
  return () => offs.forEach(f => { try { f(); } catch {} });
}
export default mountRewardsCard;