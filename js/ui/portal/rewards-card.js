// Floating profile nudge — the ✕ now hides it COMPLETELY (no mini FAB left behind).
// It stays hidden until the student opens settings or a reward is actually earned.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { esc } from '../components/modal.js';
import { openPhotoManager } from '../components/people.js';
import * as ctl from '../../domain/admin-controls.js';
import { personImage } from '../../core/images.js';

const HIDE_KEY = 'eduflow_nudge_dismissed';
const readHidden = () => { try { return localStorage.getItem(HIDE_KEY) === '1'; } catch { return false; } };
const setHidden = v => { try { v ? localStorage.setItem(HIDE_KEY,'1') : localStorage.removeItem(HIDE_KEY); } catch {} };

const CSS = `
.rn{--line2:rgba(150,164,190,.16);--txt:#f0f3ff;--mute:#8b97ba;
 --iris2:#a78bfa;--amber:#f59e0b;--amber2:#fbbf24;--magenta:#ec4899;--jade2:#34d399;
 position:fixed;z-index:9200;inset-inline:14px;bottom:calc(14px + env(safe-area-inset-bottom,0px));
 margin-inline:auto;max-width:430px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.rn *{box-sizing:border-box}
@keyframes rnUp{from{opacity:0;transform:translateY(26px) scale(.96)}to{opacity:1;transform:none}}
@keyframes rnDown{to{opacity:0;transform:translateY(22px) scale(.94)}}
@keyframes rnCoin{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-5px) rotate(4deg)}}
@keyframes rnSweep{0%{transform:translateX(-130%)}100%{transform:translateX(230%)}}
.rn-box{position:relative;overflow:hidden;display:flex;align-items:center;gap:12px;padding:13px 14px;
 border-radius:18px;background:linear-gradient(148deg,rgba(20,26,72,.97),rgba(8,11,38,.95));
 border:1px solid rgba(251,191,36,.4);box-shadow:0 20px 50px rgba(2,4,18,.62),0 0 0 1px rgba(255,255,255,.05) inset;
 backdrop-filter:blur(18px);animation:rnUp .5s cubic-bezier(.2,.85,.3,1) both}
.rn-box.leaving{animation:rnDown .28s cubic-bezier(.4,0,1,1) forwards}
.rn-box::before{content:"";position:absolute;top:0;left:0;right:0;height:2px;background:linear-gradient(90deg,var(--amber),var(--magenta) 52%,var(--iris2));pointer-events:none}
.rn-box::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 34%,rgba(251,191,36,.14),transparent 66%);transform:translateX(-130%);animation:rnSweep 4.5s ease-in-out infinite;pointer-events:none}
.rn-coin{position:relative;z-index:1;width:44px;height:44px;border-radius:14px;display:grid;place-items:center;font-size:21px;flex:none;
 background:linear-gradient(142deg,var(--amber2),#d97706);box-shadow:0 8px 22px rgba(217,119,6,.45);animation:rnCoin 3.2s ease-in-out infinite}
.rn-tx{position:relative;z-index:1;flex:1;min-width:0}
.rn-tx b{display:block;font-size:13px;font-weight:900;line-height:1.35}
.rn-tx small{display:block;font-size:10.5px;color:var(--mute);margin-top:3px;line-height:1.55}
.rn-pts{position:relative;z-index:1;font-family:var(--font-en,'Poppins',monospace);font-size:14px;font-weight:800;
 padding:6px 11px;border-radius:11px;background:rgba(251,191,36,.16);border:1px solid rgba(251,191,36,.42);color:var(--amber2);direction:ltr;flex:none}
.rn-acts{position:relative;z-index:1;display:flex;gap:7px;flex:none}
.rn-go{padding:10px 15px;border-radius:12px;border:none;background:linear-gradient(135deg,var(--amber2),#d97706);color:#231402;
 font-family:inherit;font-size:11.5px;font-weight:900;cursor:pointer;transition:transform .18s,box-shadow .18s;box-shadow:0 7px 18px rgba(217,119,6,.4);white-space:nowrap}
.rn-go:hover{transform:translateY(-2px);box-shadow:0 12px 26px rgba(217,119,6,.55)}
.rn-x{width:32px;height:32px;border-radius:11px;border:1px solid var(--line2);background:rgba(4,6,26,.6);color:var(--mute);
 cursor:pointer;font-size:13px;flex:none;transition:.18s;line-height:1;display:grid;place-items:center}
.rn-x:hover{background:rgba(239,68,68,.2);border-color:rgba(248,113,113,.5);color:#fca5a5;transform:rotate(90deg)}
@media (max-width:520px){.rn{inset-inline:10px;max-width:none}.rn-box{padding:11px 12px;gap:10px;border-radius:16px}
 .rn-coin{width:38px;height:38px;font-size:18px}.rn-tx b{font-size:12px}.rn-tx small{font-size:9.5px}
 .rn-pts{font-size:12.5px;padding:5px 9px}.rn-go{padding:9px 12px;font-size:10.5px}.rn-x{width:29px;height:29px;font-size:12px}}
@media (max-width:380px){.rn-tx small{display:none}}
`;
function css(){ if(document.getElementById('rnCss')) return; const s=document.createElement('style'); s.id='rnCss'; s.textContent=CSS; document.head.appendChild(s); }
let live=null, dismissedThisSession=false;

export async function mountRewardsFloat(opts={}){
  css();
  const me = opts.user || auth.getCurrentUser();
  const sid = opts.studentId || opts.sid || me?.id;
  const u = repo.get('users', sid);
  if(!u || u.role!=='student'){ destroy(); return ()=>{}; }
  // hidden = fully gone, no floating element of any kind
  if(readHidden() || dismissedThisSession){ destroy(); return ()=>{}; }
  let S;
  try { S = await ctl.rewardStatus(sid); } catch { destroy(); return ()=>{}; }
  const pending = S.items.filter(i=>i.enabled && !i.done);
  if(!pending.length){ destroy(); setHidden(false); return ()=>{}; }
  const points = pending.reduce((s,i)=>s+i.points,0);
  const photo = pending.find(i=>i.key==='photoUpload');
  const profile = pending.find(i=>i.key==='profileComplete');
  const title = pending.length>1 ? 'كمّل بروفايلك واكسب نقاط' : photo ? 'ارفع صورتك واكسب نقاط' : 'بروفايلك ناقص شوية';
  const sub = pending.length>1 ? `الصورة + البيانات · ${S.gaps.length?'فاضل '+S.gaps.length+' حاجة':'البيانات كاملة'}`
    : photo ? 'صورة شخصية واحدة وبس' : `فاضل ${S.gaps.length} حاجة في بياناتك`;
  destroy();
  const host=document.createElement('div');
  host.className='rn';
  host.innerHTML=`<div class="rn-box" role="status">
    <div class="rn-coin">🎁</div>
    <div class="rn-tx"><b>${esc(title)}</b><small>${esc(sub)}</small></div>
    <span class="rn-pts">+${points}</span>
    <div class="rn-acts">
      <button class="rn-go" type="button" data-go>${photo&&!profile?'📷 ارفع':'كمّل'}</button>
      <button class="rn-x" type="button" data-hide title="إخفاء نهائياً" aria-label="إخفاء">✕</button>
    </div></div>`;
  document.body.appendChild(host);
  const box=host.querySelector('.rn-box');
  host.querySelector('[data-hide]').onclick = () => {
    dismissedThisSession = true;
    setHidden(true);
    box.classList.add('leaving');
    setTimeout(()=>{ host.remove(); if(live===host) live=null; }, 280);
  };
  host.querySelector('[data-go]').onclick = () => {
    if(photo&&!profile){ openPhotoManager(u,{ rewardKey:'photoUpload', onDone:async()=>{ await ctl.checkStudentRewards(sid); mountRewardsFloat(opts); } }); return; }
    if(location.hash!=='#settings') location.hash='#settings';
    dismissedThisSession=true; setHidden(true);
    box.classList.add('leaving'); setTimeout(()=>{ host.remove(); if(live===host) live=null; },280);
  };
  live=host;
  return destroy;
}
function destroy(){ if(live){ live.remove(); live=null; } }
export function hideRewardsFloat(){ dismissedThisSession=true; setHidden(true); destroy(); }
/** Bring it back (called when the student opens settings). */
export function showRewardsFloat(){ dismissedThisSession=false; setHidden(false); }

export async function mountRewardsCard(el, opts={}){
  css();
  const me=opts.user||auth.getCurrentUser(), sid=opts.studentId||opts.sid||me?.id;
  const u=repo.get('users',sid);
  if(!u||u.role!=='student'){ el.innerHTML=''; return; }
  let S; try{ S=await ctl.rewardStatus(sid); }catch{ el.innerHTML=''; return; }
  const active=S.items.filter(i=>i.enabled);
  if(!active.length){ el.innerHTML=''; return; }
  const pending=active.filter(i=>!i.done), points=pending.reduce((s,i)=>s+i.points,0);
  const photoSrc=S.photo?await personImage(u,{size:32}).catch(()=>null):null;
  el.innerHTML=`<div style="display:flex;flex-direction:column;gap:10px;font-family:var(--font-ar,'Cairo',sans-serif)">
    <div style="display:flex;align-items:center;gap:11px;padding:13px 15px;border-radius:16px;background:linear-gradient(148deg,rgba(20,26,72,.9),rgba(8,11,38,.86));border:1px solid rgba(251,191,36,.34);cursor:pointer" data-open>
      <span style="width:38px;height:38px;border-radius:12px;display:grid;place-items:center;font-size:18px;background:linear-gradient(142deg,#fbbf24,#d97706);flex:none">🎁</span>
      <span style="flex:1;min-width:0"><b style="display:block;font-size:13px;font-weight:900;color:#f0f3ff">${pending.length?'مكافآت مستنية':'كل المكافآت اتجمعت 🏆'}</b>
        <small style="display:block;font-size:10.5px;color:#8b97ba;margin-top:2px">${S.pct}% من البروفايل مكتمل</small></span>
      ${points?`<span style="font-family:'Poppins',monospace;font-size:13px;font-weight:800;padding:5px 10px;border-radius:10px;background:rgba(251,191,36,.16);color:#fbbf24;direction:ltr;flex:none">+${points}</span>`:''}
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:9px">${active.map(i=>`
      <div style="display:flex;align-items:center;gap:8px;padding:11px;border-radius:13px;background:rgba(4,6,26,.5);border:1px solid ${i.done?'rgba(52,211,153,.4)':'rgba(150,164,190,.16)'}">
        <span style="width:30px;height:30px;border-radius:9px;display:grid;place-items:center;font-size:14px;flex:none;overflow:hidden;background:${i.done?'linear-gradient(140deg,#34d399,#10b981)':'rgba(124,109,242,.18)'}">${i.key==='photoUpload'&&photoSrc?`<img src="${photoSrc}" style="width:100%;height:100%;object-fit:cover;border-radius:9px" alt="">`:i.done?'✓':i.icon}</span>
        <b style="flex:1;min-width:0;font-size:11px;font-weight:800;color:#f0f3ff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(i.label)}</b>
        <span style="font-family:'Poppins',monospace;font-size:11px;font-weight:800;color:${i.done?'#34d399':'#fbbf24'};direction:ltr;flex:none">${i.done?'✓':'+'+i.points}</span>
      </div>`).join('')}</div></div>`;
  el.querySelector('[data-open]')?.addEventListener('click',()=>{ location.hash='#settings'; });
}
export function watchRewardsCard(el, opts={}){
  const re=()=>{ mountRewardsCard(el,opts); mountRewardsFloat(opts); };
  const offs=[EventBus.subscribe('reward:granted',re),EventBus.subscribe('points:added',re),
    EventBus.subscribe('users:changed',re),EventBus.subscribe('images:changed',re)];
  return ()=>offs.forEach(f=>{ try{ f(); }catch{} });
}
export function watchRewardsFloat(opts={}){
  let t=0;
  const re=()=>{ clearTimeout(t); t=setTimeout(()=>mountRewardsFloat(opts),300); };
  const offs=[EventBus.subscribe('reward:granted',re),EventBus.subscribe('points:added',re),
    EventBus.subscribe('users:changed',re),EventBus.subscribe('images:changed',re),EventBus.subscribe('sync:remote',re)];
  // opening settings brings the nudge back so the student can act on it
  const onHash=()=>{ if(location.hash==='#settings'){ showRewardsFloat(); re(); } };
  addEventListener('hashchange',onHash);
  re();
  return ()=>{ clearTimeout(t); offs.forEach(f=>{ try{ f(); }catch{} }); removeEventListener('hashchange',onHash); destroy(); };
}
export default mountRewardsFloat;