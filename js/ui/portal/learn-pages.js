// Student learning pages — schedule · exams · teachers · posts.
// Exports EVERY name student-shell may import, so no section can fall back to "unavailable".
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { pageUrl } from '../../core/paths.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { avatarHTML, paintAvatars, openMessageChooser } from '../components/people.js';
import { groupsOfStudent } from '../../domain/assignments.js';
import * as examEngine from '../../domain/exam-engine.js';
import * as attendance from '../../domain/attendance.js';
import { schedulesOf, durationOf, fmt12, dayAr, toMin } from '../../domain/schedule.js';

const JS_DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const WEEK = ['Saturday','Sunday','Monday','Tuesday','Wednesday','Thursday','Friday'];
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
const fmt = n => Number(n || 0).toLocaleString('en-US');
const myGroups = sid => {
  try { const g = groupsOfStudent(sid); if(Array.isArray(g) && g.length) return g; } catch {}
  return repo.list('groups').filter(g => (g.studentIds || []).map(String).includes(String(sid)));
};
const safe = (fn, d) => { try { const v = fn(); return v === undefined || v === null ? d : v; } catch { return d; } };

const CSS = `
.lp{--ink:#05081c;--pane:#0d1531;--line:rgba(139,148,255,.17);--line2:rgba(148,163,184,.12);
 --txt:#eef2ff;--txt2:#c2cbe4;--mute:#8592b4;--iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;
 --jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;--sky:#3b82f6;
 display:flex;flex-direction:column;gap:15px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.lp *{box-sizing:border-box}
.lp ::-webkit-scrollbar{width:10px;height:10px}
.lp ::-webkit-scrollbar-track{background:rgba(124,109,242,.07);border-radius:99px;margin:3px}
.lp ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.lp ::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--iris2),var(--cyan));background-clip:padding-box}
@keyframes lpIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes lpLive{0%,100%{box-shadow:0 0 0 0 rgba(52,211,153,.5)}70%{box-shadow:0 0 0 11px rgba(52,211,153,0)}}
@keyframes lpSweep{0%{background-position:0 0}100%{background-position:30px 0}}
.lp-a{animation:lpIn .45s cubic-bezier(.2,.85,.3,1) both}
.lp-hero{position:relative;overflow:hidden;border-radius:21px;padding:22px;color:#fff;
 background:linear-gradient(135deg,#6d6df2 0%,#8b8bf5 48%,#a5a5ff 100%);box-shadow:0 20px 50px rgba(109,109,242,.32)}
.lp-hero::after{content:"";position:absolute;width:300px;height:300px;top:-170px;inset-inline-end:-80px;border-radius:50%;
 background:radial-gradient(circle,rgba(255,255,255,.32),transparent 66%);filter:blur(28px);pointer-events:none}
.lp-hero::before{content:"";position:absolute;inset:0;opacity:.14;pointer-events:none;
 background-image:radial-gradient(rgba(255,255,255,.6) 1px,transparent 1px);background-size:19px 19px}
.lp-hr{position:relative;display:flex;align-items:center;gap:18px;flex-wrap:wrap}
.lp-ht{flex:1;min-width:200px}
.lp-eye{font-size:11px;font-weight:800;letter-spacing:.5px;opacity:.9;text-transform:uppercase}
.lp-ht h2{font-size:clamp(20px,4vw,28px);font-weight:900;margin:5px 0 6px;line-height:1.25}
.lp-ht p{font-size:12.5px;opacity:.95;margin:0;line-height:1.8}
.lp-hs{display:flex;gap:9px;flex-wrap:wrap}
.lp-hst{background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.3);border-radius:14px;padding:12px 16px;text-align:center;min-width:88px;backdrop-filter:blur(6px)}
.lp-hst b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:24px;font-weight:800;line-height:1.1}
.lp-hst span{font-size:10px;font-weight:700;opacity:.92}
.lp-card{background:linear-gradient(150deg,rgba(13,21,49,.88),rgba(11,18,38,.72));border:1px solid var(--line);
 border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:13px;position:relative;overflow:hidden;backdrop-filter:blur(12px);transition:transform .2s,box-shadow .2s}
.lp-card:hover{transform:translateY(-3px);box-shadow:0 16px 38px rgba(3,7,24,.32)}
.lp-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--iris),var(--iris2))}
.lp-card.live{border-color:rgba(52,211,153,.45);background:linear-gradient(150deg,rgba(16,185,129,.1),rgba(11,18,38,.85))}
.lp-card.live::before{background:linear-gradient(180deg,var(--jade2),var(--jade))}
.lp-card.off{opacity:.68}
.lp-card.off::before{background:linear-gradient(180deg,#94a3b8,#64748b)}
.lp-card.amber::before{background:linear-gradient(180deg,var(--amber2),var(--amber))}
.lp-card.rose::before{background:linear-gradient(180deg,var(--rose2),var(--rose))}
.lp-ch{display:flex;align-items:flex-start;gap:10px;flex-wrap:wrap}
.lp-ch b{flex:1;min-width:130px;font-size:15px;font-weight:900;line-height:1.4}
.lp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:14px;align-items:start}
.lp-pill{font-size:9.5px;font-weight:800;padding:4px 11px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap;display:inline-block}
.lp-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.lp-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.lp-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.lp-pill.sky{background:rgba(59,130,246,.16);color:#60a5fa}
.lp-pill.mute{background:rgba(148,163,184,.14);color:var(--mute)}
.lp-pill.live{animation:lpLive 1.9s infinite}
.lp-sub{font-size:11px;color:var(--mute);line-height:1.75}
.lp-sub b{color:var(--iris2)}
.lp-line{display:flex;align-items:center;justify-content:space-between;gap:11px;padding:9px 0;border-bottom:1px dashed var(--line2);font-size:12px;flex-wrap:wrap}
.lp-line:last-child{border:none}
.lp-line span{color:var(--mute);font-weight:700}
.lp-line b{font-family:var(--font-en,'Poppins',monospace);font-weight:800}
.lp-note{border-radius:13px;padding:12px 15px;font-size:12px;line-height:1.9;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.lp-note b{color:var(--iris2)}
.lp-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}.lp-note.jade b{color:var(--jade2)}
.lp-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}.lp-note.amber b{color:var(--amber2)}
.lp-note.rose{background:rgba(239,68,68,.08);border-color:rgba(248,113,113,.3)}.lp-note.rose b{color:var(--rose2)}
.lp-bar{height:10px;border-radius:99px;background:rgba(148,163,184,.16);overflow:hidden}
.lp-bar i{display:block;height:100%;border-radius:99px;transition:width .8s cubic-bezier(.2,.85,.3,1)}
.lp-bar.jade i{background:linear-gradient(90deg,var(--jade2),var(--cyan))}
.lp-bar.iris i{background:linear-gradient(90deg,var(--iris),var(--iris2))}
.lp-bar.live i{background:repeating-linear-gradient(90deg,var(--jade2) 0 13px,rgba(52,211,153,.35) 13px 30px);background-size:30px 100%;animation:lpSweep .9s linear infinite}
.lp-acts{display:flex;gap:8px;flex-wrap:wrap}
.lp-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:120px;display:inline-flex;align-items:center;justify-content:center;gap:6px;
 padding:12px 17px;border-radius:12px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;
 font-family:inherit;font-size:12px;font-weight:800;cursor:pointer;text-decoration:none!important;
 transition:transform .18s cubic-bezier(.2,.85,.3,1),box-shadow .18s;box-shadow:0 6px 18px rgba(92,79,214,.3)}
.lp-btn::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 32%,rgba(255,255,255,.24),transparent 68%);transform:translateX(-130%);transition:transform .6s cubic-bezier(.2,.85,.3,1);pointer-events:none}
.lp-btn:hover::after{transform:translateX(130%)}
.lp-btn:hover{transform:translateY(-3px);box-shadow:0 13px 30px rgba(92,79,214,.44)}
.lp-btn:active{transform:translateY(0) scale(.98)}
.lp-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669);box-shadow:0 6px 18px rgba(5,150,105,.3)}
.lp-btn.amber{background:linear-gradient(135deg,var(--amber2),#d97706)}
.lp-btn.gh{background:rgba(11,18,38,.75);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.lp-btn.gh:hover{border-color:rgba(167,139,250,.55);color:var(--iris2);background:rgba(124,109,242,.1)}
.lp-btn.sm{padding:8px 13px;font-size:11px;min-width:0;flex:0 0 auto;border-radius:10px}
.lp-btn:disabled{opacity:.42;pointer-events:none;filter:grayscale(.5)}
/* week grid */
.lp-week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px}
.lp-day{background:rgba(5,8,26,.55);border:1px solid var(--line2);border-radius:14px;padding:11px 9px;min-height:112px;display:flex;flex-direction:column;gap:7px;transition:.18s}
.lp-day:hover{border-color:rgba(167,139,250,.4)}
.lp-day.today{border-color:rgba(124,109,242,.6);background:rgba(124,109,242,.09);box-shadow:0 0 0 3px rgba(124,109,242,.1)}
.lp-day .dh{font-size:10.5px;font-weight:800;color:var(--mute);text-align:center;padding-bottom:6px;border-bottom:1px dashed var(--line2)}
.lp-day.today .dh{color:var(--iris2)}
.lp-slot{background:rgba(124,109,242,.13);border:1px solid rgba(124,109,242,.3);border-radius:9px;padding:7px 8px;font-size:10px;line-height:1.5;cursor:pointer;transition:.16s}
.lp-slot:hover{background:rgba(124,109,242,.22);transform:translateY(-2px)}
.lp-slot b{display:block;font-size:10.5px;font-weight:800;margin-bottom:2px}
.lp-slot .tm{font-family:var(--font-en,'Poppins',monospace);color:var(--iris2);font-weight:800}
.lp-slot.live{background:rgba(16,185,129,.16);border-color:rgba(52,211,153,.45)}
.lp-slot.live .tm{color:var(--jade2)}
.lp-slot.off{background:rgba(148,163,184,.1);border-color:var(--line2);opacity:.6;text-decoration:line-through}
.lp-empty{text-align:center;padding:34px;color:var(--mute);font-size:13px}
.lp-empty i{font-style:normal;font-size:38px;display:block;margin-bottom:10px}
/* teachers */
.lp-t{display:flex;flex-direction:column;align-items:center;text-align:center;gap:11px}
.lp-t img,.lp-t .ph{width:86px;height:86px;border-radius:50%;object-fit:cover;border:3px solid rgba(124,109,242,.4);box-shadow:0 8px 24px rgba(3,7,24,.4)}
.lp-t .ph{display:grid;place-items:center;font-size:30px;font-weight:900;color:#fff;background:linear-gradient(135deg,var(--iris),var(--iris2))}
.lp-t b{font-size:15.5px;font-weight:900}
.lp-chips{display:flex;gap:5px;flex-wrap:wrap;justify-content:center}
/* posts */
.lp-post{padding:13px 0;border-bottom:1px dashed var(--line2)}
.lp-post:last-child{border:none;padding-bottom:0}
.lp-post p{font-size:12.5px;line-height:1.9;color:var(--txt2);margin:8px 0 0}
.lp-hw{background:rgba(245,158,11,.1);border:1px solid rgba(251,191,36,.3);color:var(--amber2);border-radius:11px;padding:9px 13px;font-size:11.5px;margin-top:9px;line-height:1.75}
.lp-imgs{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.lp-imgs img{width:88px;height:88px;object-fit:cover;border-radius:12px;border:1px solid var(--line);cursor:zoom-in;transition:transform .18s}
.lp-imgs img:hover{transform:scale(1.07)}
.lp-tabs{display:flex;gap:7px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}
.lp-tabs::-webkit-scrollbar{display:none}
.lp-tab{flex:none;padding:10px 17px;border-radius:99px;border:1px solid var(--line2);background:rgba(11,18,38,.7);color:var(--txt2);font-family:inherit;font-size:12px;font-weight:800;cursor:pointer;white-space:nowrap;transition:.16s}
.lp-tab:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.lp-tab.on{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;border-color:transparent}
.lp-tbl{border:1px solid var(--line);border-radius:14px;overflow:auto;max-height:420px;background:rgba(5,8,26,.5);scrollbar-width:thin;scrollbar-color:var(--iris) rgba(124,109,242,.08)}
.lp-tbl table{width:100%;border-collapse:collapse;font-size:12px}
.lp-tbl th{background:linear-gradient(180deg,rgba(124,109,242,.2),rgba(124,109,242,.08));padding:11px 10px;text-align:start;font-size:10px;font-weight:800;position:sticky;top:0;z-index:2;white-space:nowrap}
.lp-tbl td{padding:10px;border-top:1px solid var(--line2)}
@media (max-width:900px){.lp-week{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media (max-width:640px){.lp-hero{padding:17px}.lp-hs{width:100%}.lp-hst{flex:1;min-width:0;padding:10px 8px}.lp-hst b{font-size:20px}
 .lp-grid{grid-template-columns:1fr}.lp-week{grid-template-columns:repeat(2,minmax(0,1fr))}.lp-btn{flex:1 1 calc(50% - 4px);min-width:0}.lp-btn.sm{flex:0 0 auto}}
`;
function css(){ if(document.getElementById('lpCss')) return; const s=document.createElement('style'); s.id='lpCss'; s.textContent=CSS; document.head.appendChild(s); }
const state = { examTab:'available', postGroup:'' };
function sid(opts){ const u = opts.user || auth.getCurrentUser(); return opts.studentId || opts.sid || u?.id; }
function dayRoster(gs, date){
  const wd = JS_DAYS[new Date(date + 'T12:00:00').getDay()];
  const cs = repo.get('cancelledSessions','cs_'+date);
  const ov = repo.get('dayOverrides', date);
  const now = new Date(), nowMin = now.getHours()*60 + now.getMinutes();
  const isToday = date === iso(now);
  return gs.map(g => {
    const cancelled = (cs?.groups||[]).includes(g.id);
    const meta = (cs?.details||{})[g.id];
    const ex = (ov?.extra||[]).filter(e=>e.gid===g.id);
    const base = schedulesOf(g).find(s=>s.day===wd)?.time;
    const t = ex.length ? ex[ex.length-1].time : (ov?.times?.[g.id] || base);
    if(!t && !cancelled) return null;
    const start = toMin(t||'00:00'), end = start + durationOf(g);
    return { g, time:t, start, end, cancelled, postponed:cancelled && meta?.kind==='postponed', toDate:meta?.toDate,
      extra:ex.length>0, live:isToday && !cancelled && nowMin>=start && nowMin<=end,
      soon:isToday && !cancelled && nowMin<start, done:isToday && !cancelled && nowMin>end };
  }).filter(Boolean).sort((a,b)=>a.start-b.start);
}

/* ============ SCHEDULE ============ */
export async function mountMySchedule(el, opts = {}){
  css();
  const id = sid(opts);
  const me = repo.get('users', id) || auth.getCurrentUser();
  if(!me){ el.innerHTML='<div class="lp"><div class="lp-card lp-empty"><i>🔐</i>سجّل دخول الأول</div></div>'; return; }
  const gs = myGroups(id);
  const today = iso(new Date());
  const roster = dayRoster(gs, today);
  const live = roster.filter(r=>r.live);
  const weekly = gs.reduce((s,g)=>s+schedulesOf(g).length,0);
  const nextUp = (() => {
    for(let i=1;i<=7;i++){
      const d = new Date(); d.setDate(d.getDate()+i);
      const r = dayRoster(gs, iso(d));
      if(r.length) return { date:iso(d), items:r };
    }
    return null;
  })();

  el.innerHTML = `<div class="lp">
    <section class="lp-hero lp-a">
      <div class="lp-hr">
        <div class="lp-ht">
          <div class="lp-eye">🗓️ جدولي</div>
          <h2>${live.length ? 'عندك حصة شغالة دلوقتي 🟢' : 'جدول حصصك'}</h2>
          <p>${new Date().toLocaleDateString('ar-EG',{weekday:'long',day:'numeric',month:'long'})} · ${gs.length} مجموعة</p>
        </div>
        <div class="lp-hs">
          <div class="lp-hst"><b>${weekly}</b><span>حصة/أسبوع</span></div>
          <div class="lp-hst"><b>${roster.length}</b><span>النهاردة</span></div>
          <div class="lp-hst"><b>${live.length}</b><span>شغالة</span></div>
        </div>
      </div>
    </section>

    ${live.length?`<div class="lp-note jade lp-a">🟢 <b>${esc(live[0].g.name)}</b> شغالة دلوقتي — امسح كارنيهك عشان تسجّل حضورك وتاخد نقاطك.</div>`:''}

    <div class="lp-ch"><b style="font-size:16px">📅 حصص النهاردة</b><span class="lp-pill">${roster.length}</span></div>
    ${roster.length?`<div class="lp-grid">${roster.map((r,i)=>{
      const cls = r.postponed?'amber':r.cancelled?'off':r.live?'live':'';
      const badge = r.postponed?['amber','📅 اتأجلت']:r.cancelled?['mute','🚫 ملغية']:r.live?['jade live','🟢 الآن']:r.soon?['sky','⏳ جاية']:r.done?['mute','✔ انتهت']:['','—'];
      const prog = r.live ? Math.max(0,Math.min(100,Math.round((new Date().getHours()*60+new Date().getMinutes()-r.start)*100/(r.end-r.start)))) : 0;
      return `<article class="lp-card ${cls} lp-a" style="animation-delay:${i*60}ms">
        <div class="lp-ch"><b>${esc(r.g.name)}</b><span class="lp-pill ${badge[0]}">${badge[1]}</span>${r.extra?'<span class="lp-pill amber">إضافية</span>':''}</div>
        <div class="lp-sub">🏢 ${esc(r.g.center||'—')} · 🎓 ${esc(r.g.grade||'—')}${r.postponed&&r.toDate?' · اتأجلت لـ '+esc(r.toDate):''}</div>
        <div class="lp-line"><span>الميعاد</span><b>${r.time?fmt12(r.time):'—'} → ${fmt12(pad(Math.floor(r.end/60))+':'+pad(r.end%60))}</b></div>
        <div class="lp-line"><span>المدة</span><b>${durationOf(r.g)} دقيقة</b></div>
        ${r.live?`<div class="lp-bar live"><i style="width:${prog}%"></i></div><div class="lp-sub">خلص <b>${prog}%</b> من الحصة</div>`:''}
        <div class="lp-acts">
          ${r.live?`<a class="lp-btn jade" href="${pageUrl('student-qr.html')}?code=${encodeURIComponent(me.code||'')}">📸 سجّل حضوري</a>`:''}
          <button class="lp-btn gh sm" data-group="${esc(r.g.id)}">🗂️ تفاصيل</button>
        </div></article>`;
    }).join('')}</div>`:'<div class="lp-card lp-empty lp-a"><i>🌙</i>مفيش حصص النهاردة — استريح 😌</div>'}

    <div class="lp-ch" style="margin-top:6px"><b style="font-size:16px">🗓️ الأسبوع كامل</b></div>
    <div class="lp-card lp-a"><div class="lp-week">${WEEK.map(day=>{
      const isToday = day === JS_DAYS[new Date().getDay()];
      const slots = [];
      for(const g of gs){
        for(const s of schedulesOf(g)){
          if(s.day!==day) continue;
          const start = toMin(s.time), end = start + durationOf(g);
          const nowMin = new Date().getHours()*60+new Date().getMinutes();
          const isLive = isToday && nowMin>=start && nowMin<=end;
          slots.push({ g, s, isLive });
        }
      }
      slots.sort((a,b)=>toMin(a.s.time)-toMin(b.s.time));
      return `<div class="lp-day ${isToday?'today':''}"><div class="dh">${dayAr(day)}${isToday?' •':''}</div>
        ${slots.length?slots.map(x=>`<div class="lp-slot ${x.isLive?'live':''}" data-group="${esc(x.g.id)}"><b>${esc(x.g.name)}</b><span class="tm">${fmt12(x.s.time)}</span></div>`).join(''):'<div class="lp-sub" style="text-align:center;padding:8px 0">—</div>'}</div>`;
    }).join('')}</div>
    <div class="lp-note">دوس على أي حصة تشوف تفاصيل المجموعة. المربع الأخضر معناه الحصة شغالة دلوقتي.</div></div>

    ${nextUp?`<div class="lp-ch" style="margin-top:6px"><b style="font-size:16px">⏭️ أقرب يوم فيه حصص</b><span class="lp-pill sky">${new Date(nextUp.date+'T12:00:00').toLocaleDateString('ar-EG',{weekday:'long',day:'numeric',month:'short'})}</span></div>
      <div class="lp-card lp-a">${nextUp.items.map(r=>`<div class="lp-line"><span>${esc(r.g.name)}</span><b>${fmt12(r.time)}</b></div>`).join('')}</div>`:''}
  </div>`;
  el.querySelectorAll('[data-group]').forEach(b=>b.onclick=()=>groupModal(b.dataset.group, id));
}
export const mountSchedulePage = mountMySchedule;
export const mountStudentSchedule = mountMySchedule;

function groupModal(gid, id){
  const g = repo.get('groups', gid);
  if(!g){ toast.error('المجموعة مش موجودة'); return; }
  const t = repo.get('users', g.teacherId);
  const att = safe(()=>attendance.studentAllStats(id), {pct:0});
  openModal({ title:'🗂️ '+g.name, wide:true, submitLabel:false,
    bodyHtml:`<div class="lp">
      <div class="lp-card"><div class="lp-ch"><b>${esc(g.name)}</b><span class="lp-pill">${esc(g.grade||'—')}</span></div>
        <div class="lp-line"><span>الأستاذ</span><b style="font-family:inherit">${esc(t?.name||'—')}</b></div>
        <div class="lp-line"><span>السنتر</span><b style="font-family:inherit">${esc(g.center||'—')}</b></div>
        <div class="lp-line"><span>المواعيد</span><b style="font-family:inherit;font-size:11px">${schedulesOf(g).map(s=>dayAr(s.day)+' '+fmt12(s.time)).join(' · ')||'—'}</b></div>
        <div class="lp-line"><span>مدة الحصة</span><b>${durationOf(g)} د</b></div>
        <div class="lp-line"><span>حصص الشهر</span><b>${num(g.sessionsPerMonth,8)}</b></div>
        <div class="lp-line"><span>حضوري الكلي</span><b style="color:${num(att.pct)>=80?'#34d399':'#fbbf24'}">${num(att.pct)}%</b></div>
        ${g.whatsappLink?`<div class="lp-acts"><a class="lp-btn jade" href="${esc(g.whatsappLink)}" target="_blank" rel="noopener">💬 جروب المجموعة</a></div>`:''}
      </div></div>` });
}

/* ============ EXAMS ============ */
export async function mountExamsPage(el, opts = {}){
  css();
  const id = sid(opts);
  const me = repo.get('users', id) || auth.getCurrentUser();
  if(!me){ el.innerHTML='<div class="lp"><div class="lp-card lp-empty"><i>🔐</i>سجّل دخول الأول</div></div>'; return; }
  const gs = myGroups(id);
  const gids = new Set(gs.map(g=>g.id));
  const listed = safe(()=>examEngine.listForStudent(id), []);
  const attempts = repo.query('examAttempts', a=>a.studentId===id && a.refType!=='practice');
  const released = attempts.filter(a=>a.status==='released');
  const avg = released.length ? Math.round(released.reduce((s,a)=>s+num(a.pct),0)/released.length) : 0;
  const best = released.length ? Math.max(...released.map(a=>num(a.pct))) : 0;
  // fallback: build list from published exams in my groups when the engine returns nothing
  const rows = listed.length ? listed : repo.query('exams', e=>gids.has(e.groupId) && e.published).map(e=>({
    exam:e, canStart:true, attempt:attempts.find(a=>a.refId===e.id) || null, reason:''
  }));
  const available = rows.filter(r=>r.canStart && !r.attempt);
  const done = rows.filter(r=>r.attempt);
  const tabs = [['available','📝 متاح ليك',available.length],['done','✅ اللي عملته',done.length],['results','📊 النتايج',released.length]];

  el.innerHTML = `<div class="lp">
    <section class="lp-hero lp-a">
      <div class="lp-hr">
        <div class="lp-ht"><div class="lp-eye">📝 امتحاناتي</div>
          <h2>${available.length ? 'عندك '+available.length+' امتحان مستنيك' : 'كل امتحاناتك تحت'}</h2>
          <p>حل · شوف نتيجتك · راجع الحلول</p></div>
        <div class="lp-hs">
          <div class="lp-hst"><b>${available.length}</b><span>متاح</span></div>
          <div class="lp-hst"><b>${avg}%</b><span>المتوسط</span></div>
          <div class="lp-hst"><b>${best}%</b><span>أعلى</span></div>
        </div>
      </div>
    </section>
    <div class="lp-tabs">${tabs.map(([k,l,n])=>`<button class="lp-tab ${state.examTab===k?'on':''}" data-et="${k}">${l}${n?' ('+n+')':''}</button>`).join('')}</div>
    <div id="lpExamBody"></div>
  </div>`;
  const body = el.querySelector('#lpExamBody');
  const re = () => mountExamsPage(el, opts);
  el.querySelectorAll('[data-et]').forEach(b=>b.onclick=()=>{ state.examTab=b.dataset.et; re(); });

  if(state.examTab==='available'){
    body.innerHTML = available.length ? `<div class="lp-grid">${available.map((r,i)=>{
      const e = r.exam;
      const kind = e.kind==='practice'?['sky','🎮 تدريب']:e.kind==='offline'?['amber','📄 ورقي']:['jade','🖥️ أونلاين'];
      return `<article class="lp-card lp-a" style="animation-delay:${i*60}ms">
        <div class="lp-ch"><b>${esc(e.title)}</b><span class="lp-pill ${kind[0]}">${kind[1]}</span></div>
        <div class="lp-sub">🗂️ ${esc(repo.get('groups',e.groupId)?.name||'—')}</div>
        <div class="lp-line"><span>الأسئلة</span><b>${(e.questions||[]).length}</b></div>
        <div class="lp-line"><span>المدة</span><b>${num(e.timing?.totalMin, num(e.duration,30))} د</b></div>
        <div class="lp-line"><span>الدرجة</span><b>${num(e.points, (e.questions||[]).length)}</b></div>
        ${e.kind==='practice'?'<div class="lp-note">تدريب حر — بدون نقاط أو ترتيب. جرّب براحتك.</div>':'<div class="lp-note amber">⚠️ 3 مخالفات = تسليم تلقائي. متخرجش من الصفحة.</div>'}
        <div class="lp-acts"><a class="lp-btn jade" href="${pageUrl('exam-taker.html')}?exam=${encodeURIComponent(e.id)}">▶️ ابدأ دلوقتي</a></div>
      </article>`;
    }).join('')}</div>` : '<div class="lp-card lp-empty lp-a"><i>🎉</i>مفيش امتحانات متاحة دلوقتي — كل اللي عليك خلصته</div>';
  } else if(state.examTab==='done'){
    body.innerHTML = done.length ? `<div class="lp-grid">${done.map((r,i)=>{
      const a = r.attempt, e = r.exam;
      const rel = a.status==='released';
      return `<article class="lp-card ${rel?(num(a.pct)>=50?'':'rose'):'amber'} lp-a" style="animation-delay:${i*60}ms">
        <div class="lp-ch"><b>${esc(e.title)}</b><span class="lp-pill ${rel?(num(a.pct)>=50?'jade':'rose'):'amber'}">${rel?num(a.pct)+'%':'⏳ مستني التصحيح'}</span></div>
        <div class="lp-sub">🗂️ ${esc(repo.get('groups',e.groupId)?.name||'—')} · ${new Date(a.at).toLocaleDateString('ar-EG')}</div>
        ${rel?`<div class="lp-line"><span>درجتك</span><b>${a.score} / ${a.max}</b></div>
          <div class="lp-bar ${num(a.pct)>=50?'jade':'iris'}"><i style="width:${num(a.pct)}%"></i></div>`
          :'<div class="lp-note amber">الأستاذ لسه بيصحّح. النتيجة هتوصلك بإشعار.</div>'}
        ${a.violations?`<div class="lp-note rose">⚠️ ${a.violations} مخالفة اتسجّلت</div>`:''}
        <div class="lp-acts">${rel?`<a class="lp-btn gh" href="${pageUrl('exam-taker.html')}?review=${encodeURIComponent(a.id)}">🔍 راجع الحلول</a>`:''}</div>
      </article>`;
    }).join('')}</div>` : '<div class="lp-card lp-empty lp-a"><i>📝</i>لسه ما عملتش امتحان</div>';
  } else {
    body.innerHTML = released.length ? `<div class="lp-card lp-a"><div class="lp-tbl"><table>
      <thead><tr><th>الامتحان</th><th>المجموعة</th><th>الدرجة</th><th>النسبة</th><th>الحالة</th><th>التاريخ</th><th></th></tr></thead>
      <tbody>${released.sort((a,b)=>(b.at||0)-(a.at||0)).map(a=>`<tr>
        <td><b>${esc(a.examTitle)}</b></td><td>${esc(repo.get('groups',a.groupId)?.name||'—')}</td>
        <td style="font-family:var(--font-en)">${a.score}/${a.max}</td>
        <td style="font-family:var(--font-en);color:${num(a.pct)>=50?'#34d399':'#f87171'}">${num(a.pct)}%</td>
        <td><span class="lp-pill ${num(a.pct)>=50?'jade':'rose'}">${num(a.pct)>=50?'ناجح':'راسب'}</span></td>
        <td style="font-family:var(--font-en)">${new Date(a.at).toLocaleDateString('ar-EG')}</td>
        <td><a class="lp-btn gh sm" href="${pageUrl('exam-taker.html')}?review=${encodeURIComponent(a.id)}">🔍</a></td></tr>`).join('')}</tbody></table></div></div>`
      : '<div class="lp-card lp-empty lp-a"><i>📊</i>مفيش نتايج لسه</div>';
  }
}
export const mountStudentExams = mountExamsPage;

/* ============ TEACHERS ============ */
export async function mountTeachersPage(el, opts = {}){
  css();
  const id = sid(opts);
  const me = repo.get('users', id) || auth.getCurrentUser();
  if(!me){ el.innerHTML='<div class="lp"><div class="lp-card lp-empty"><i>🔐</i>سجّل دخول الأول</div></div>'; return; }
  const gs = myGroups(id);
  const tids = [...new Set(gs.map(g=>g.teacherId).filter(Boolean))];
  const teachers = tids.map(t=>repo.get('users',t)).filter(Boolean);

  el.innerHTML = `<div class="lp">
    <section class="lp-hero lp-a">
      <div class="lp-hr">
        <div class="lp-ht"><div class="lp-eye">🧑‍🏫 أساتذتي</div>
          <h2>${teachers.length ? teachers.length+' أستاذ بيتابعوك' : 'أساتذتك'}</h2>
          <p>بيانات التواصل والمواعيد ومجموعاتك مع كل أستاذ</p></div>
        <div class="lp-hs">
          <div class="lp-hst"><b>${teachers.length}</b><span>أستاذ</span></div>
          <div class="lp-hst"><b>${gs.length}</b><span>مجموعة</span></div>
        </div>
      </div>
    </section>
    ${teachers.length?`<div class="lp-grid">${teachers.map((t,i)=>{
      const mine = gs.filter(g=>g.teacherId===t.id);
      const centers = [...new Set(mine.map(g=>g.center).filter(Boolean))];
      const slots = mine.flatMap(g=>schedulesOf(g).map(s=>dayAr(s.day)+' '+fmt12(s.time)));
      return `<article class="lp-card lp-a" style="animation-delay:${i*70}ms">
        <div class="lp-t">
          ${avatarHTML(t,{size:86})}
          <b>${esc(t.name)}</b>
          ${t.subject?`<span class="lp-pill">${esc(t.subject)}</span>`:''}
          ${t.bio?`<div class="lp-sub" style="text-align:center">${esc(t.bio)}</div>`:''}
        </div>
        <div class="lp-line"><span>مجموعاتك معاه</span><b>${mine.length}</b></div>
        ${centers.length?`<div class="lp-line"><span>السناتر</span><b style="font-family:inherit;font-size:11px">${centers.map(esc).join(' · ')}</b></div>`:''}
        ${slots.length?`<div class="lp-chips">${slots.slice(0,6).map(s=>`<span class="lp-pill sky">${esc(s)}</span>`).join('')}</div>`:''}
        <div class="lp-chips">${mine.map(g=>`<span class="lp-pill">${esc(g.name)}</span>`).join('')}</div>
        <div class="lp-acts">
          <button class="lp-btn gh sm" data-msg="${esc(t.id)}">💬 رسالة</button>
          ${t.phone?`<a class="lp-btn jade sm" href="https://wa.me/${String(t.phone).replace(/\D/g,'').replace(/^0/,'2')}" target="_blank" rel="noopener">📱 واتساب</a>`:''}
          <button class="lp-btn gh sm" data-tgroups="${esc(t.id)}">🗂️ المجموعات</button>
        </div></article>`;
    }).join('')}</div>`:'<div class="lp-card lp-empty lp-a"><i>🧑‍🏫</i>لسه مش متسجّل في مجموعة — ابعت كودك للإدارة</div>'}
  </div>`;
  paintAvatars(el, teachers).catch(()=>{});
  el.querySelectorAll('[data-msg]').forEach(b=>b.onclick=()=>{
    const t = repo.get('users', b.dataset.msg);
    const g = gs.find(x=>x.teacherId===t.id);
    try { openMessageChooser(me, { groupId:g?.id||null, title:'رسالة لـ'+t.name }); }
    catch { toast.info('كلّم '+t.name+' على رقم السنتر'); }
  });
  el.querySelectorAll('[data-tgroups]').forEach(b=>b.onclick=()=>{
    const t = repo.get('users', b.dataset.tgroups);
    const mine = gs.filter(g=>g.teacherId===t.id);
    openModal({ title:'🗂️ مجموعاتك مع '+t.name, wide:true, submitLabel:false,
      bodyHtml:`<div class="lp">${mine.map(g=>`<div class="lp-card">
        <div class="lp-ch"><b>${esc(g.name)}</b><span class="lp-pill">${esc(g.grade||'—')}</span></div>
        <div class="lp-line"><span>السنتر</span><b style="font-family:inherit">${esc(g.center||'—')}</b></div>
        <div class="lp-line"><span>المواعيد</span><b style="font-family:inherit;font-size:11px">${schedulesOf(g).map(s=>dayAr(s.day)+' '+fmt12(s.time)).join(' · ')||'—'}</b></div>
        <div class="lp-line"><span>الشهرية</span><b>${fmt(num(me.customFee)||num(g.monthlyFee))} ج</b></div>
      </div>`).join('')}</div>` });
  });
}
export const mountStudentTeachers = mountTeachersPage;

/* ============ POSTS ============ */
export async function mountPostsPage(el, opts = {}){
  css();
  const id = sid(opts);
  const gs = myGroups(id);
  const gids = new Set(gs.map(g=>g.id));
  let posts = repo.query('classPosts', p=>gids.has(p.groupId)).sort((a,b)=>(b.at||0)-(a.at||0));
  if(state.postGroup) posts = posts.filter(p=>p.groupId===state.postGroup);
  el.innerHTML = `<div class="lp">
    <section class="lp-hero lp-a"><div class="lp-hr">
      <div class="lp-ht"><div class="lp-eye">📋 سبورات الحصص</div><h2>ملخص كل حصة والواجب</h2><p>راجع قبل ما تنام عشان ما يفوتكش حاجة</p></div>
      <div class="lp-hs"><div class="lp-hst"><b>${posts.length}</b><span>سبورة</span></div></div>
    </div></section>
    ${gs.length>1?`<div class="lp-tabs"><button class="lp-tab ${!state.postGroup?'on':''}" data-pg="">كل المجموعات</button>
      ${gs.map(g=>`<button class="lp-tab ${state.postGroup===g.id?'on':''}" data-pg="${esc(g.id)}">${esc(g.name)}</button>`).join('')}</div>`:''}
    ${posts.length?`<div class="lp-card lp-a">${posts.map(p=>`<div class="lp-post">
      <div class="lp-ch"><b>${esc(p.title||'سبورة الحصة')}</b><span class="lp-pill">${esc(p.date||'')}</span></div>
      <div class="lp-sub">🗂️ ${esc(p.groupName||repo.get('groups',p.groupId)?.name||'')}</div>
      ${p.summary?`<p>${esc(p.summary)}</p>`:''}
      ${p.homeworkText?`<div class="lp-hw">📝 الواجب: ${esc(p.homeworkText)}</div>`:''}
      ${(p.boardImages||[]).length?`<div class="lp-imgs">${p.boardImages.map(s=>`<img src="${esc(s)}" alt="سبورة" loading="lazy" data-zoom="${esc(s)}">`).join('')}</div>`:''}
    </div>`).join('')}</div>`:'<div class="lp-card lp-empty lp-a"><i>📋</i>مفيش سبورات لسه</div>'}
  </div>`;
  el.querySelectorAll('[data-pg]').forEach(b=>b.onclick=()=>{ state.postGroup=b.dataset.pg; mountPostsPage(el,opts); });
  el.querySelectorAll('[data-zoom]').forEach(im=>im.onclick=()=>openModal({ title:'📋 السبورة', wide:true, submitLabel:false, bodyHtml:`<img src="${esc(im.dataset.zoom)}" style="width:100%;border-radius:14px" alt="">` }));
}
export const mountStudentPosts = mountPostsPage;
export default { mountMySchedule, mountSchedulePage, mountExamsPage, mountStudentExams, mountTeachersPage, mountStudentTeachers, mountPostsPage };