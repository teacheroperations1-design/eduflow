// Priority alerts — full-screen for students, NORMAL toast for parents (no takeover).
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { toast } from '../components/toast.js';
import { priorityAlerts, markAlertSeen, viewMode } from '../../domain/scan-access.js';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KIND={ exam:{icon:'📝',label:'امتحان',hue:'#22d3ee',hue2:'#0891b2'},
  payment:{icon:'💰',label:'مطالبة دفع',hue:'#fbbf24',hue2:'#d97706'},
  danger:{icon:'⛔',label:'عاجل',hue:'#f87171',hue2:'#dc2626'},
  warning:{icon:'⚠️',label:'تنبيه',hue:'#f59e0b',hue2:'#b45309'},
  success:{icon:'🎉',label:'خبر حلو',hue:'#34d399',hue2:'#059669'},
  info:{icon:'📣',label:'إعلان',hue:'#a78bfa',hue2:'#7c6df2'} };
const kindOf=n=>KIND[n.alertKind||n.type]||KIND.info;
const CSS=`
.pa{position:fixed;inset:0;z-index:10800;background:rgba(3,5,18,.92);backdrop-filter:blur(14px);display:flex;align-items:flex-start;justify-content:center;padding:20px 16px;overflow-y:auto;font-family:'Cairo',system-ui,sans-serif;color:#f0f3ff;animation:paIn .3s}
@keyframes paIn{from{opacity:0}to{opacity:1}}
@keyframes paUp{from{opacity:0;transform:translateY(26px) scale(.97)}to{opacity:1;transform:none}}
@keyframes paOut{to{opacity:0;transform:translateY(18px) scale(.96)}}
@keyframes paPulse{0%,100%{box-shadow:0 0 0 0 rgba(251,191,36,.45)}70%{box-shadow:0 0 0 16px rgba(251,191,36,0)}}
.pa::-webkit-scrollbar{width:11px}
.pa::-webkit-scrollbar-track{background:rgba(124,109,242,.1);border-radius:99px;margin:6px}
.pa::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#7c6df2,#a78bfa);border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.pa-box{width:100%;max-width:560px;margin:auto;display:flex;flex-direction:column;gap:14px;animation:paUp .45s cubic-bezier(.2,.85,.3,1) both}
.pa-box.leaving{animation:paOut .26s forwards}
.pa-head{text-align:center;padding:6px 0 2px}
.pa-head .ic{width:64px;height:64px;border-radius:20px;margin:0 auto 12px;display:grid;place-items:center;font-size:30px;background:linear-gradient(142deg,#fbbf24,#d97706);box-shadow:0 12px 32px rgba(217,119,6,.45);animation:paPulse 2.4s infinite}
.pa-head h2{font-size:21px;font-weight:900;margin:0 0 6px}
.pa-head p{font-size:12.5px;color:#c6cfe8;margin:0;line-height:1.8}
.pa-item{position:relative;overflow:hidden;border-radius:19px;padding:18px;border:1px solid var(--ah,rgba(146,152,255,.35));background:linear-gradient(152deg,var(--ab,rgba(124,109,242,.16)),rgba(8,11,38,.95) 66%);box-shadow:0 16px 44px rgba(2,4,18,.5)}
.pa-item::before{content:"";position:absolute;top:0;left:0;right:0;height:3px;background:linear-gradient(90deg,var(--ah2,#a78bfa),var(--ah3,#7c6df2))}
.pa-ih{display:flex;align-items:flex-start;gap:12px;margin-bottom:11px}
.pa-ii{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;font-size:21px;flex:none;background:linear-gradient(142deg,var(--ah2,#a78bfa),var(--ah3,#7c6df2))}
.pa-it{flex:1;min-width:0}
.pa-it b{display:block;font-size:15px;font-weight:900;line-height:1.4}
.pa-it small{display:block;font-size:10px;color:#8b97ba;margin-top:3px;font-weight:700}
.pa-kind{font-size:9px;font-weight:800;padding:4px 10px;border-radius:99px;background:var(--ab,rgba(124,109,242,.2));color:var(--ah2,#a78bfa);border:1px solid var(--ah,rgba(146,152,255,.4));white-space:nowrap;flex:none}
.pa-body{font-size:13px;line-height:1.9;color:#c6cfe8;margin:0 0 13px}
.pa-meta{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:13px}
.pa-tag{font-size:9.5px;font-weight:800;padding:4px 10px;border-radius:99px;background:rgba(150,164,190,.13);color:#c6cfe8;border:1px solid rgba(150,164,190,.16)}
.pa-acts{display:flex;gap:9px;flex-wrap:wrap}
.pa-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:130px;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:13px 18px;border-radius:13px;border:none;background:linear-gradient(135deg,var(--ah2,#a78bfa),var(--ah3,#7c6df2));color:#fff;font-family:inherit;font-size:13px;font-weight:900;cursor:pointer;text-decoration:none!important;transition:transform .2s,box-shadow .2s;box-shadow:0 9px 24px rgba(2,4,18,.4)}
.pa-btn .sh{position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.3),transparent 70%);transform:translateX(-130%);transition:transform .65s;pointer-events:none}
.pa-btn:hover .sh{transform:translateX(130%)}
.pa-btn:hover{transform:translateY(-3px)}
.pa-btn.gh{background:rgba(4,6,26,.65);border:1px solid rgba(150,164,190,.2);color:#c6cfe8;box-shadow:none;flex:0 0 auto;min-width:104px}
.pa-foot{display:flex;gap:9px;flex-wrap:wrap;padding-top:4px}
.pa-foot .pa-btn{background:rgba(9,13,36,.75);border:1px solid rgba(150,164,190,.2);color:#c6cfe8;box-shadow:none}
.pa-foot .pa-btn.main{background:linear-gradient(135deg,#7c6df2,#5b4fd6);color:#fff;border-color:transparent}
.pa-count{text-align:center;font-size:11px;color:#8b97ba;font-weight:700}
@media (max-width:520px){.pa{padding:14px 12px}.pa-item{padding:15px}.pa-btn{flex:1 1 100%}.pa-btn.gh{flex:1 1 calc(50% - 5px);min-width:0}}
`;
function css(){ if(document.getElementById('paCss')) return; const s=document.createElement('style'); s.id='paCss'; s.textContent=CSS; document.head.appendChild(s); }
let live=null;
export function mountPriorityAlerts(opts={}){
  css();
  const me=opts.user||auth.getCurrentUser();
  if(!me) return ()=>{};
  const parent=opts.parent ?? (viewMode()==='parent' || me.role==='parent');
  const list=priorityAlerts(me.id,{parent});
  if(!list.length){ close(); return ()=>{}; }
  // ── parents get plain toasts, never a takeover ──
  if(parent){
    for(const n of list.slice(0,4)){
      const k=kindOf(n);
      toast.info(`${k.icon} ${n.viewTitle||n.title} — ${String(n.viewMessage||n.message||'').slice(0,90)}`);
      markAlertSeen(n.id);
    }
    return ()=>{};
  }
  close();
  const wrap=document.createElement('div'); wrap.className='pa';
  const paint=()=>{
    const cur=priorityAlerts(me.id,{parent:false});
    if(!cur.length){ close(); return; }
    wrap.innerHTML=`<div class="pa-box">
      <div class="pa-head"><div class="ic">🔔</div><h2>عندك ${cur.length} تنبيه مهم</h2><p>حاجات محتاجة منك إجراء — مرتبة بالأهمية.</p></div>
      ${cur.map(n=>{ const k=kindOf(n),m=n.meta||{},examId=m.examId||m.refId;
        const isExam=(n.alertKind||n.type)==='exam'&&examId&&repo.get('exams',examId);
        return `<article class="pa-item" style="--ah:${k.hue}66;--ab:${k.hue}1f;--ah2:${k.hue};--ah3:${k.hue2}">
          <div class="pa-ih"><div class="pa-ii">${k.icon}</div><div class="pa-it"><b>${esc(n.title)}</b>
            <small>${new Date(n.at||Date.now()).toLocaleString('ar-EG',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</small></div>
            <span class="pa-kind">${k.label}</span></div>
          <p class="pa-body">${esc(n.message||'')}</p>
          ${m.examTitle||m.amount?`<div class="pa-meta">${m.examTitle?`<span class="pa-tag">📝 ${esc(m.examTitle)}</span>`:''}${m.amount?`<span class="pa-tag">💰 ${esc(m.amount)} ج</span>`:''}</div>`:''}
          <div class="pa-acts">
            ${isExam?`<a class="pa-btn" href="${pageUrl('exam-taker.html')}?exam=${encodeURIComponent(examId)}" data-act="${esc(n.id)}"><span class="sh"></span>🚀 امتحن الآن</a>`
              :m.section?`<button class="pa-btn" data-open="${esc(n.id)}" data-sec="${esc(m.section)}"><span class="sh"></span>افتح التفاصيل</button>`:''}
            <button class="pa-btn gh" data-done="${esc(n.id)}">✓ تم</button>
            <button class="pa-btn gh" data-later="${esc(n.id)}">⏰ لاحقاً</button></div></article>`;}).join('')}
      <div class="pa-count">${cur.length} تنبيه · هيظهر تاني بعد 24 ساعة لو ما اتعاملتش</div>
      <div class="pa-foot"><button class="pa-btn main" data-all-later><span class="sh"></span>⏰ أجّل الكل 24 ساعة</button>
        <button class="pa-btn" data-close>✕ إغلاق</button></div></div>`;
    const seenAll=()=>{ priorityAlerts(me.id,{parent:false}).forEach(n=>markAlertSeen(n.id)); close(); };
    wrap.querySelectorAll('[data-later]').forEach(b=>b.onclick=()=>{ markAlertSeen(b.dataset.later); paint(); });
    wrap.querySelectorAll('[data-done]').forEach(b=>b.onclick=()=>{
      const n=repo.get('notifications',b.dataset.done);
      if(n) repo.set('notifications',n.id,{ ...n, read:true, doneAt:Date.now() });
      markAlertSeen(b.dataset.done); EventBus.publish('notify:changed',{}); paint(); });
    wrap.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{
      const n=repo.get('notifications',b.dataset.open);
      if(n) repo.set('notifications',n.id,{ ...n, read:true });
      markAlertSeen(b.dataset.open); EventBus.publish('notify:changed',{}); close(); location.hash='#'+b.dataset.sec; });
    wrap.querySelectorAll('[data-act]').forEach(a=>a.addEventListener('click',()=>{
      const n=repo.get('notifications',a.dataset.act);
      if(n) repo.set('notifications',n.id,{ ...n, read:true });
      markAlertSeen(a.dataset.act); EventBus.publish('notify:changed',{}); }));
    wrap.querySelector('[data-all-later]').onclick=seenAll;
    wrap.querySelector('[data-close]').onclick=seenAll;
  };
  paint();
  wrap.onclick=e=>{ if(e.target===wrap){ priorityAlerts(me.id,{parent:false}).forEach(n=>markAlertSeen(n.id)); close(); } };
  document.body.appendChild(wrap); live=wrap;
  return close;
}
function close(){ if(live){ const b=live.querySelector('.pa-box'); if(b) b.classList.add('leaving'); const el=live; live=null; setTimeout(()=>el.remove(),260); } }
export function watchPriorityAlerts(opts={}){
  let t=0;
  const fire=()=>{ clearTimeout(t); t=setTimeout(()=>{ if(!document.querySelector('.efx-backdrop')) mountPriorityAlerts(opts); },700); };
  const offs=[EventBus.subscribe('notify:new',fire),EventBus.subscribe('notify:changed',fire),EventBus.subscribe('view:changed',fire)];
  fire();
  return ()=>{ clearTimeout(t); offs.forEach(f=>{try{f();}catch{}}); close(); };
}
export default mountPriorityAlerts;