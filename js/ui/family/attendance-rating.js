// «التزامي في الحضور» — commitment tiers, not counts. No monthly map, no percentages.
// Staff keep exact numbers in attendance-hub; students & parents see praise + a dispute path.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { openModal, modalNote, textField, textareaField, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { schedulesOf, fmt12, dayAr } from '../../domain/schedule.js';

export const TIERS = [
  { key:'elite', min:90, ar:'ملتزم جداً', icon:'🌟', hue:'#34d399', hue2:'#10b981',
    line:'مواظبتك ممتازة — كمّل على كده 👏', tip:'حضورك قدوة لزملائك.', praise:'أنت من أكثر الطلاب التزاماً في المجموعة.' },
  { key:'good',  min:75, ar:'ملتزم',      icon:'✅', hue:'#22d3ee', hue2:'#0891b2',
    line:'مواظبتك حلوة — فاضلك شوية وتوصل للقمة', tip:'حصة أو حصتين وتبقى ملتزم جداً.', praise:'التزامك واضح — شدة صغيرة وتوصل للأعلى.' },
  { key:'weak',  min:50, ar:'مقصر',       icon:'⚠️', hue:'#fbbf24', hue2:'#d97706',
    line:'مواظبتك محتاجة شدة شوية', tip:'حاول ما تفوّتش الحصة الجاية — هتفرق معاك.', praise:'عندك فرصة كبيرة تحسّن تقييمك بسرعة.' },
  { key:'bad',   min:0,  ar:'سئي',        icon:'🔴', hue:'#f87171', hue2:'#dc2626',
    line:'مواظبتك ضعيفة — لازم نلحقها', tip:'كلّم تيم الأستاذ، وهنساعدك تنتظم تاني.', praise:'مش متأخر — ابدأ من الحصة الجاية وهنساعدك.' }
];
export const NO_DATA = { key:'none', ar:'لسه مفيش تقييم', icon:'⚪', hue:'#8b97ba', hue2:'#606d92',
  line:'أول ما تحضر حصص هيظهر تقييمك', tip:'التقييم بيتحدّث بعد كل حصة معتمدة.', praise:'لسه بدري — أول حصة هتحدد البداية.' };
const tierOf = p => TIERS.find(t=>p>=t.min) || TIERS[TIERS.length-1];
const nextOf = p => [...TIERS].reverse().find(t=>t.min>p) || null;
const groupsOf = sid => repo.list('groups').filter(g=>(g.studentIds||[]).map(String).includes(String(sid)));

function rawStats(sid, groupId=null){
  const gs = groupsOf(sid);
  const target = groupId ? gs.filter(g=>g.id===groupId) : gs;
  const rows = [];
  for(const g of target){
    for(const a of repo.query('attendance', x=>x.groupId===g.id && x.status==='approved')){
      const rec = (a.records||[]).find(r=>String(r.studentId)===String(sid));
      if(!rec) continue;
      rows.push({ date:String(a.date||''), present:rec.status!=='absent', groupId:g.id, groupName:g.name });
    }
  }
  rows.sort((a,b)=>a.date.localeCompare(b.date));
  const present = rows.filter(r=>r.present).length;
  return { rows, present, total:rows.length, pct: rows.length?Math.round(present*100/rows.length):0 };
}
function trendOf(rows){
  if(rows.length<4) return { key:'flat', ar:'مستقر', icon:'➖' };
  const half = Math.max(2, Math.floor(rows.length/2));
  const p = a => a.length ? a.filter(r=>r.present).length/a.length : 0;
  const d = p(rows.slice(-half)) - p(rows.slice(0, rows.length-half));
  if(d>=0.15) return { key:'up', ar:'في تحسّن', icon:'📈' };
  if(d<=-0.15) return { key:'down', ar:'نازل شوية', icon:'📉' };
  return { key:'flat', ar:'مستقر', icon:'➖' };
}
export function ratingFor(sid, { groupId=null } = {}){
  const s = rawStats(sid, groupId);
  const tier = s.total ? tierOf(s.pct) : NO_DATA;
  const level = s.total ? TIERS.findIndex(t=>t.key===tier.key) : -1;
  const gs = groupsOf(sid);
  return { tier, next: s.total?nextOf(s.pct):TIERS[1], trend:trendOf(s.rows), hasData:s.total>0, level, steps:TIERS.length,
    photo: !!repo.get('users',sid)?.photoLocal || !!repo.get('users',sid)?.photoUrl,
    gaps: [], groups: gs.map(g=>{ const r=rawStats(sid,g.id); return { group:g, tier:r.total?tierOf(r.pct):NO_DATA, hasData:r.total>0 }; }) };
}
export function ratingBadgeHTML(sid, { groupId=null, size='md' } = {}){
  const t = ratingFor(sid,{groupId}).tier;
  const pad = size==='sm'?'3px 9px':'5px 12px', fs = size==='sm'?'9.5px':'11px';
  return `<span style="display:inline-flex;align-items:center;gap:5px;padding:${pad};border-radius:99px;font-size:${fs};font-weight:800;white-space:nowrap;background:${t.hue}22;color:${t.hue};border:1px solid ${t.hue}55">${t.icon} ${esc(t.ar)}</span>`;
}

const CSS = `
.ar{--ink:#04051a;--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);--txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--dim:#606d92;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 display:flex;flex-direction:column;gap:15px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.ar *{box-sizing:border-box}
.ar ::-webkit-scrollbar{width:10px}
.ar ::-webkit-scrollbar-track{background:rgba(124,109,242,.08);border-radius:99px;margin:4px}
.ar ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
@keyframes arIn{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
@keyframes arBreath{0%,100%{transform:scale(1);opacity:.5}50%{transform:scale(1.06);opacity:.85}}
@keyframes arPop{0%{transform:scale(.82);opacity:0}62%{transform:scale(1.06)}100%{transform:scale(1);opacity:1}}
.ar-a{animation:arIn .48s cubic-bezier(.2,.85,.3,1) both}
.ar-hero{position:relative;overflow:hidden;border-radius:23px;padding:26px 22px;text-align:center;
 border:1px solid var(--th,rgba(146,152,255,.3));background:linear-gradient(158deg,var(--tb,rgba(124,109,242,.18)),rgba(8,11,38,.94) 64%);box-shadow:0 22px 58px rgba(2,4,18,.5)}
.ar-hero::before{content:"";position:absolute;inset:0;opacity:.12;pointer-events:none;background-image:radial-gradient(rgba(255,255,255,.6) 1px,transparent 1px);background-size:22px 22px}
.ar-hero::after{content:"";position:absolute;width:280px;height:280px;top:-150px;inset-inline-end:-80px;border-radius:50%;
 background:radial-gradient(circle,var(--th,rgba(124,109,242,.4)),transparent 68%);filter:blur(34px);opacity:.4;pointer-events:none;animation:arBreath 6s ease-in-out infinite}
.ar-ring{position:relative;width:154px;height:154px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;animation:arPop .6s cubic-bezier(.2,.85,.3,1) both}
.ar-ring::after{content:"";position:absolute;inset:15px;border-radius:50%;background:rgba(6,9,28,.95);box-shadow:0 0 0 1px rgba(255,255,255,.05) inset}
.ar-rc{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;gap:3px}
.ar-rc .ic{font-size:44px;line-height:1;filter:drop-shadow(0 4px 14px rgba(0,0,0,.5))}
.ar-rc b{font-size:17px;font-weight:900}
.ar-hero h2{position:relative;font-size:clamp(19px,3.4vw,25px);font-weight:900;margin:0 0 8px;line-height:1.3}
.ar-hero p{position:relative;font-size:13px;color:var(--txt2);margin:0 auto;max-width:44ch;line-height:1.9}
.ar-tags{position:relative;display:flex;gap:7px;justify-content:center;flex-wrap:wrap;margin-top:14px}
.ar-tag{display:inline-flex;align-items:center;gap:6px;font-size:10.5px;font-weight:800;padding:6px 13px;border-radius:99px;background:rgba(4,6,26,.55);border:1px solid var(--line2);color:var(--txt2);white-space:nowrap}
.ar-tag.up{background:rgba(52,211,153,.14);border-color:rgba(52,211,153,.4);color:var(--jade2)}
.ar-tag.down{background:rgba(248,113,113,.14);border-color:rgba(248,113,113,.4);color:var(--rose2)}
.ar-ladder{display:flex;gap:7px}
.ar-step{flex:1;display:flex;flex-direction:column;align-items:center;gap:7px;padding:12px 7px;border-radius:14px;background:rgba(4,6,26,.5);border:1px solid var(--line2);text-align:center;transition:.22s;min-width:0}
.ar-step:hover{transform:translateY(-3px)}
.ar-step.past{opacity:.55}
.ar-step.on{border-color:var(--sh);background:linear-gradient(155deg,var(--sb),rgba(4,6,26,.5));box-shadow:0 10px 26px rgba(2,4,18,.34)}
.ar-step .si{font-size:20px;line-height:1}
.ar-step b{font-size:10.5px;font-weight:800;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.ar-step.on b{color:var(--sh)}
.ar-step .bar{width:100%;height:4px;border-radius:99px;background:rgba(150,164,190,.18);overflow:hidden}
.ar-step .bar i{display:block;height:100%;width:0;border-radius:99px;background:var(--sh);transition:width .8s}
.ar-step.on .bar i,.ar-step.past .bar i{width:100%}
.ar-card{background:linear-gradient(152deg,rgba(14,19,50,.88),rgba(9,13,36,.74));border:1px solid var(--line);border-radius:18px;padding:17px;display:flex;flex-direction:column;gap:12px;position:relative;overflow:hidden}
.ar-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--ch,var(--iris)),var(--ch2,var(--iris2)))}
.ar-ch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.ar-ch b{flex:1;min-width:130px;font-size:15px;font-weight:900}
.ar-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr));gap:12px;align-items:start}
.ar-grow{display:flex;align-items:center;gap:11px;padding:12px 14px;border-radius:14px;background:rgba(4,6,26,.5);border:1px solid var(--line2);transition:.2s}
.ar-grow:hover{border-color:rgba(167,139,250,.4)}
.ar-grow .gi{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;font-size:18px;flex:none;background:rgba(124,109,242,.16)}
.ar-grow .gt{flex:1;min-width:0}
.ar-grow .gt b{display:block;font-size:12.5px;font-weight:800;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ar-grow .gt small{display:block;font-size:10px;color:var(--mute);margin-top:2px}
.ar-note{border-radius:13px;padding:12px 15px;font-size:12px;line-height:1.9;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.ar-note b{color:var(--iris2)}
.ar-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}.ar-note.jade b{color:var(--jade2)}
.ar-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}.ar-note.amber b{color:var(--amber2)}
.ar-acts{display:flex;gap:9px;flex-wrap:wrap}
.ar-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:140px;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:13px 18px;border-radius:13px;border:none;
 background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;text-decoration:none!important;transition:transform .2s,box-shadow .2s;box-shadow:0 9px 24px rgba(92,79,214,.34)}
.ar-btn .sh{position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.28),transparent 70%);transform:translateX(-130%);transition:transform .68s;pointer-events:none}
.ar-btn:hover .sh{transform:translateX(130%)}
.ar-btn:hover{transform:translateY(-3px);box-shadow:0 17px 38px rgba(92,79,214,.5)}
.ar-btn.gh{background:rgba(9,13,36,.72);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.ar-btn.gh:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.ar-empty{text-align:center;padding:30px;color:var(--mute);font-size:13px}
.ar-empty i{font-style:normal;font-size:36px;display:block;margin-bottom:9px}
@media (max-width:640px){.ar-hero{padding:20px 16px}.ar-ring{width:128px;height:128px}.ar-rc .ic{font-size:36px}.ar-rc b{font-size:15px}
 .ar-ladder{gap:5px}.ar-step{padding:10px 5px}.ar-step b{font-size:9px}.ar-step .si{font-size:17px}.ar-grid{grid-template-columns:1fr}.ar-btn{flex:1 1 100%}}
`;
function css(){ if(document.getElementById('arCss')) return; const s=document.createElement('style'); s.id='arCss'; s.textContent=CSS; document.head.appendChild(s); }

export async function mountAttendanceView(el, opts = {}){
  css();
  const me = opts.user || auth.getCurrentUser();
  const sid = opts.studentId || opts.sid || (me?.role==='student'?me.id:null);
  if(!sid){ el.innerHTML='<div class="ar"><div class="ar-card ar-empty"><i>🔐</i>سجّل دخول الأول</div></div>'; return; }
  const student = repo.get('users',sid);
  if(!student){ el.innerHTML='<div class="ar"><div class="ar-card ar-empty"><i>🔎</i>الطالب مش موجود</div></div>'; return; }
  const isParent = me?.role==='parent';
  const R = ratingFor(sid);
  const t = R.tier;
  const first = String(student.name||'').trim().split(/\s+/)[0];
  const who = isParent ? 'ابنك '+first : 'التزامك';
  const arc = R.hasData ? Math.max(6, 100-R.level*25) : 0;
  const openDp = repo.query('disputes', d=>String(d.studentId)===String(sid)&&d.status==='pending');
  const lastRows = R.groups.map(x=>{
    const rows = repo.query('attendance', a=>a.groupId===x.group.id && a.status==='approved' && (a.records||[]).some(r=>String(r.studentId)===String(sid)))
      .sort((a,b)=>String(b.date).localeCompare(String(a.date)));
    const a = rows[0];
    return a ? { g:x.group, date:a.date, rec:(a.records||[]).find(r=>String(r.studentId)===String(sid)), tier:x.tier } : null;
  }).filter(Boolean);

  el.innerHTML = `<div class="ar">
    <section class="ar-hero ar-a" style="--th:${t.hue}66;--tb:${t.hue}22">
      <div class="ar-ring" style="background:conic-gradient(${t.hue} ${arc}%,rgba(150,164,190,.16) 0)">
        <div class="ar-rc"><span class="ic">${t.icon}</span><b style="color:${t.hue}">${esc(t.ar)}</b></div>
      </div>
      <h2>${R.hasData ? esc(who)+' '+esc(t.ar) : 'لسه مفيش تقييم'}</h2>
      <p>${esc(R.hasData ? t.praise : NO_DATA.line)}</p>
      <div class="ar-tags">
        ${R.hasData?`<span class="ar-tag ${R.trend.key}">${R.trend.icon} ${esc(R.trend.ar)}</span>`:''}
        <span class="ar-tag">🎓 ${esc(student.grade||'—')}</span>
        ${R.next&&R.hasData?`<span class="ar-tag">🎯 الهدف: ${esc(R.next.ar)}</span>`:''}
      </div>
    </section>

    <div class="ar-ladder">${TIERS.map((x,i)=>{
      const cls = !R.hasData?'':i===R.level?'on':i>R.level?'past':'';
      return `<div class="ar-step ${cls}" style="--sh:${x.hue};--sh2:${x.hue2};--sb:${x.hue}1f" title="${esc(x.tip)}">
        <span class="si">${x.icon}</span><b>${esc(x.ar)}</b><div class="bar"><i></i></div></div>`;
    }).join('')}</div>

    ${R.hasData&&R.next?`<div class="ar-note jade">🎯 <b>${esc(R.next.ar)}</b> ${esc(R.next.tip)}</div>`
      :R.hasData?`<div class="ar-note jade">🏆 <b>وصلت لأعلى تقييم</b> — حافظ عليه وبس.</div>`
      :`<div class="ar-note">⚪ ${esc(NO_DATA.tip)}</div>`}

    <div class="ar-card ar-a">
      <div class="ar-ch"><b>💡 إزاي التقييم بيتحسب؟</b></div>
      <div class="ar-note">التقييم بيعتمد على <b>نسبة مواظبتك</b> على الحصص المعتمدة من تيم الأستاذ — مش على عدد الحصص. كل ما تلتزم أكتر، التقييم يعلى. ومفيش أرقام معروضة عشان أي حصة ممكن تتعدّل بعد اعتراض.</div>
      <div class="ar-grid">
        ${TIERS.map(x=>`<div class="ar-grow"><div class="gi" style="background:${x.hue}22">${x.icon}</div>
          <div class="gt"><b style="color:${x.hue}">${esc(x.ar)}</b><small>${esc(x.tip)}</small></div></div>`).join('')}
      </div>
    </div>

    ${R.groups.length?`<div class="ar-card ar-a">
      <div class="ar-ch"><b>🗂️ التزامي في كل مجموعة</b><span class="ar-tag">${R.groups.length}</span></div>
      <div class="ar-grid">${R.groups.map(x=>`<div class="ar-grow">
        <div class="gi" style="background:${x.tier.hue}22">${x.tier.icon}</div>
        <div class="gt"><b>${esc(x.group.name)}</b><small>${esc(x.group.center||'—')} · ${schedulesOf(x.group).map(s=>dayAr(s.day)+' '+fmt12(s.time)).join(' · ')||'—'}</small></div>
        ${ratingBadgeHTML(sid,{groupId:x.group.id,size:'sm'})}</div>`).join('')}</div>
    </div>`:`<div class="ar-card ar-empty ar-a"><i>🗂️</i>لسه مش متسجّل في مجموعة</div>`}

    ${lastRows.length?`<div class="ar-card ar-a" style="--ch:#22d3ee;--ch2:#0891b2">
      <div class="ar-ch"><b>🕐 آخر حصة في كل مجموعة</b></div>
      ${lastRows.map(x=>`<div class="ar-grow">
        <div class="gi" style="background:${x.rec?.status==='absent'?'rgba(248,113,113,.18)':'rgba(52,211,153,.18)'}">${x.rec?.status==='absent'?'❌':'✅'}</div>
        <div class="gt"><b>${esc(x.g.name)}</b><small>${esc(x.date)}</small></div>
        ${!isParent&&x.rec?.status==='absent'?`<button class="ar-btn gh" style="flex:0 0 auto;min-width:0;padding:8px 12px;font-size:11px" data-obj="${esc(x.g.id)}" data-date="${esc(x.date)}">📸 حضرت</button>`:''}
      </div>`).join('')}
    </div>`:''}

    ${openDp.length?`<div class="ar-note amber">⏳ عندك <b>${openDp.length}</b> اعتراض مستني مراجعة تيم الأستاذ.</div>`:''}

    <div class="ar-card ar-a" style="--ch:#f59e0b;--ch2:#fbbf24">
      <div class="ar-ch"><b>⚖️ حاسس إن فيه غلط؟</b></div>
      <div class="ar-note amber">لو ${isParent?'ابنك':'إنت'} حضرت حصة ومتسجّلتش غاب — ابعت اعتراض وتيم الأستاذ هيراجعه. الاعتراض على <b>آخر حصة</b> في المجموعة.</div>
      <div class="ar-acts">
        ${isParent
          ? `<a class="ar-btn gh" href="${pageUrl('report.html')}?student=${encodeURIComponent(sid)}" target="_blank" rel="noopener"><span class="sh"></span>📄 تقرير مطبوع</a>`
          : `<button class="ar-btn" data-dispute><span class="sh"></span>⚖️ ابعت اعتراض</button>
             <a class="ar-btn gh" href="#myschedule"><span class="sh"></span>🗓️ جدولي</a>`}
      </div>
    </div>
  </div>`;

  const re = () => mountAttendanceView(el, opts);
  el.querySelectorAll('[data-obj]').forEach(b=>b.onclick=()=>disputeModal(sid,b.dataset.obj,b.dataset.date,re));
  el.querySelector('[data-dispute]')?.addEventListener('click',()=>{
    const gs = R.groups.map(x=>x.group);
    if(!gs.length){ toast.warning('لسه مش متسجّل في مجموعة'); return; }
    if(gs.length===1){
      const last = lastRows.find(x=>x.g.id===gs[0].id);
      if(!last){ toast.info('مفيش حصة معتمدة لسه'); return; }
      disputeModal(sid, gs[0].id, last.date, re); return;
    }
    openModal({ title:'⚖️ اختار المجموعة', submitLabel:'كمّل ←',
      bodyHtml: modalNote('الاعتراض على آخر حصة في المجموعة اللي تختارها.')+
        `<div class="efx-field"><label>المجموعة</label><select class="input" id="dpG">${gs.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}</select></div>`,
      onSubmit:(d,close,R2)=>{ const gid=R2.querySelector('#dpG').value; const last=lastRows.find(x=>x.g.id===gid);
        if(!last) throw new Error('مفيش حصة معتمدة في المجموعة دي');
        close(true); disputeModal(sid,gid,last.date,re); }});
  });
}
export const mountAttendanceRating = mountAttendanceView;
export const mountStudentAttendance = mountAttendanceView;
export const mountParentAttendance = mountAttendanceView;

function disputeModal(sid, gid, date, done){
  const g = repo.get('groups', gid);
  const team = (()=>{ const t=repo.get('users',g?.teacherId); return t?.name?'تيم '+t.name:'تيم الأستاذ'; })();
  openModal({ title:'⚖️ اعتراض — '+(g?.name||''), wide:true, submitLabel:'📨 ابعت الاعتراض',
    bodyHtml: modalNote(`يوم <b class="num">${esc(date)}</b> في <b>${esc(g?.name||'')}</b> — <b>${esc(team)}</b> هيراجع ويعدّل لو فيه غلط.`)+
      textField('إثبات / ملاحظة (كنت فين، مين شافك)','reason','text','',true)+
      textField('وقت وصولك التقريبي','time','time',''),
    onSubmit:(d,close,R)=>{
      if(!validateRequired(R)) return;
      const id='dp_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
      const s=repo.get('users',sid);
      repo.set('disputes',id,{ id, studentId:sid, studentName:s?.name||'', groupId:gid, groupName:g?.name||'',
        type:'attendance', typeLabel:'📸 حضور', date, reason:d.reason+(d.time?' — وصلت حوالي '+d.time:''),
        status:'pending', by:auth.getCurrentUser()?.id||sid, byStudent:true, reply:'', at:Date.now() });
      const staff=new Set();
      if(g?.teacherId) staff.add(g.teacherId);
      repo.query('users',u=>u.role==='assistant'&&u.active!==false&&u.teacherId===g?.teacherId).forEach(u=>staff.add(u.id));
      for(const t of staff){
        const nid='nt_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
        repo.set('notifications',nid,{ id:nid, targetUserId:t, title:'📸 اعتراض حضور جديد',
          message:(s?.name||'')+' — '+(g?.name||'')+' · '+String(d.reason).slice(0,90), type:'warning', priority:'high',
          meta:{event:'dispute:new',refId:id,groupId:gid,section:'objections'}, read:false, reads:{}, at:Date.now() });
        EventBus.publish('notify:new',repo.get('notifications',nid));
      }
      EventBus.publish('disputes:changed',{id});
      close(true); confetti(70); toast.success('وصل اعتراضك ✅'); done?.();
    }});
}
export default mountAttendanceView;