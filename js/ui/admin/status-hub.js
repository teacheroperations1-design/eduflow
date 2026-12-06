// Platform status — Firebase connection health + whole-site condition in one screen.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { openModal, modalNote, textField, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { FIREBASE_CONFIG, PROJECT_LABEL, CONSOLE_URL, RULES_URL, ALL_COLLECTIONS } from '../../core/firebase-config.js';
import * as sys from '../../domain/system-health.js';
import { imageStats } from '../../core/images.js';
import { countAll, reveal, bag } from '../components/motion.js';

const ADAPTER_KEY='eduflow_adapter', CFG_KEY='eduflow_adapter_cfg';
const LOCAL=new Set(['local','ls','idb','indexeddb','memory','']);
const mode=()=>{ try{ return String(repo.mode||'idb').toLowerCase(); }catch{ return 'idb'; } };
const kind=()=>{ const k=String(localStorage.getItem(ADAPTER_KEY)||'').toLowerCase(); return k&&!LOCAL.has(k)?k:(LOCAL.has(mode())?'local':mode()); };
const remote=()=>!LOCAL.has(kind());
const cfg=()=>{ try{ return JSON.parse(localStorage.getItem(CFG_KEY)||'{}'); }catch{ return {}; } };

const CSS=`
.hs{--ink:#04071a;--pane:#0c1430;--line:rgba(139,148,255,.17);--line2:rgba(148,163,184,.12);
 --txt:#eef2ff;--txt2:#c2cbe4;--mute:#8592b4;--iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;
 --jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;--sky:#3b82f6;
 display:flex;flex-direction:column;gap:16px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.hs *{box-sizing:border-box}
.hs ::-webkit-scrollbar{width:10px;height:10px}
.hs ::-webkit-scrollbar-track{background:rgba(124,109,242,.07);border-radius:99px;margin:3px}
.hs ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.hs ::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--iris2),var(--cyan));background-clip:padding-box}
@keyframes hsIn{from{opacity:0;transform:translateY(15px)}to{opacity:1;transform:none}}
@keyframes hsBeat{0%,100%{box-shadow:0 0 0 0 rgba(52,211,153,.5)}70%{box-shadow:0 0 0 16px rgba(52,211,153,0)}}
@keyframes hsSpin{to{transform:rotate(360deg)}}
@keyframes hsFlow{0%{background-position:0 0}100%{background-position:30px 0}}
.hs-a{animation:hsIn .48s cubic-bezier(.2,.85,.3,1) both}
.hs-hero{position:relative;overflow:hidden;border-radius:23px;padding:25px;border:1px solid transparent;box-shadow:0 24px 62px rgba(3,7,24,.55)}
.hs-hero.live{background:linear-gradient(140deg,rgba(16,185,129,.24),rgba(9,14,34,.93) 62%);border-color:rgba(52,211,153,.45)}
.hs-hero.local{background:linear-gradient(140deg,rgba(148,163,184,.18),rgba(9,14,34,.93) 62%);border-color:rgba(148,163,184,.32)}
.hs-hero.down{background:linear-gradient(140deg,rgba(239,68,68,.22),rgba(9,14,34,.93) 62%);border-color:rgba(248,113,113,.45)}
.hs-hero::before{content:"";position:absolute;inset:0;opacity:.13;pointer-events:none;background-image:radial-gradient(rgba(255,255,255,.55) 1px,transparent 1px);background-size:21px 21px}
.hs-hr{position:relative;display:flex;align-items:center;gap:21px;flex-wrap:wrap}
.hs-orb{width:92px;height:92px;border-radius:28px;display:grid;place-items:center;font-size:40px;flex:none;border:2px solid rgba(255,255,255,.25);box-shadow:0 12px 34px rgba(3,7,24,.45)}
.hs-hero.live .hs-orb{background:linear-gradient(145deg,var(--jade2),var(--jade));animation:hsBeat 2.5s infinite}
.hs-hero.local .hs-orb{background:linear-gradient(145deg,#94a3b8,#475569)}
.hs-hero.down .hs-orb{background:linear-gradient(145deg,var(--rose2),#b91c1c)}
.hs-ht{flex:1;min-width:220px}
.hs-eye{font-size:11px;font-weight:800;letter-spacing:.6px;opacity:.85;text-transform:uppercase}
.hs-ht h2{font-size:clamp(20px,3.5vw,29px);font-weight:900;margin:5px 0 7px;line-height:1.25}
.hs-ht p{font-size:12.5px;line-height:1.9;color:var(--txt2);margin:0}
.hs-hs{display:flex;gap:9px;flex-wrap:wrap}
.hs-hst{background:rgba(4,7,26,.55);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:12px 16px;text-align:center;min-width:94px}
.hs-hst b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:23px;font-weight:800;line-height:1.1}
.hs-hero.live .hs-hst b{color:var(--jade2)}
.hs-hero.local .hs-hst b{color:#cbd5e1}
.hs-hero.down .hs-hst b{color:var(--rose2)}
.hs-hst span{font-size:10px;color:var(--mute);font-weight:700}
/* flow */
.hs-flow{display:flex;align-items:flex-start;overflow-x:auto;padding:18px 2px 6px;scrollbar-width:none}
.hs-flow::-webkit-scrollbar{display:none}
.hs-node{flex:none;display:flex;flex-direction:column;align-items:center;gap:7px;min-width:100px;text-align:center}
.hs-node .bx{width:66px;height:66px;border-radius:19px;display:grid;place-items:center;font-size:28px;background:rgba(9,14,34,.85);border:2px solid var(--line);transition:.25s}
.hs-node.on .bx{border-color:rgba(52,211,153,.6);box-shadow:0 0 0 4px rgba(16,185,129,.12)}
.hs-node.off .bx{opacity:.32;filter:grayscale(.85);border-style:dashed}
.hs-node b{font-size:11px;font-weight:800}
.hs-node small{font-size:9.5px;color:var(--mute)}
.hs-wire{flex:1;min-width:56px;height:5px;border-radius:99px;position:relative;margin:31px 5px 0}
.hs-wire.on{background:repeating-linear-gradient(90deg,var(--jade2) 0 12px,rgba(52,211,153,.22) 12px 30px);background-size:30px 100%;animation:hsFlow .85s linear infinite}
.hs-wire.off{background:repeating-linear-gradient(90deg,rgba(148,163,184,.26) 0 6px,transparent 6px 14px)}
.hs-wire .tg{position:absolute;top:-24px;left:50%;transform:translateX(-50%);white-space:nowrap;font-size:9px;font-weight:800;padding:3px 9px;border-radius:99px}
.hs-wire.on .tg{background:rgba(16,185,129,.2);color:var(--jade2);border:1px solid rgba(52,211,153,.4)}
.hs-wire.off .tg{background:rgba(148,163,184,.14);color:var(--mute);border:1px solid var(--line2)}
/* cards */
.hs-card{background:linear-gradient(150deg,rgba(12,20,48,.9),rgba(9,14,34,.75));border:1px solid var(--line);border-radius:19px;padding:19px;
 display:flex;flex-direction:column;gap:14px;position:relative;overflow:hidden;backdrop-filter:blur(12px)}
.hs-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--iris),var(--iris2))}
.hs-card.jade::before{background:linear-gradient(180deg,var(--jade2),var(--jade))}
.hs-card.amber::before{background:linear-gradient(180deg,var(--amber2),var(--amber))}
.hs-card.rose{border-color:rgba(248,113,113,.35);background:linear-gradient(150deg,rgba(239,68,68,.08),rgba(9,14,34,.86))}
.hs-card.rose::before{background:linear-gradient(180deg,var(--rose2),var(--rose))}
.hs-card.sky::before{background:linear-gradient(180deg,#60a5fa,var(--sky))}
.hs-ch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.hs-ch b{flex:1;min-width:145px;font-size:15.5px;font-weight:900}
.hs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:14px;align-items:start}
.hs-pill{font-size:9.5px;font-weight:800;padding:4px 11px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap}
.hs-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.hs-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.hs-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.hs-pill.mute{background:rgba(148,163,184,.14);color:var(--mute)}
.hs-note{border-radius:13px;padding:12px 15px;font-size:12px;line-height:1.9;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.hs-note b{color:var(--iris2)}
.hs-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}.hs-note.jade b{color:var(--jade2)}
.hs-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}.hs-note.amber b{color:var(--amber2)}
.hs-note.rose{background:rgba(239,68,68,.08);border-color:rgba(248,113,113,.3)}.hs-note.rose b{color:var(--rose2)}
.hs-note code{font-family:var(--font-en,'Poppins',monospace);font-size:10.5px;background:rgba(148,163,184,.14);padding:2px 7px;border-radius:6px;color:var(--cyan)}
.hs-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:10px}
.hs-k{background:rgba(4,7,26,.62);border:1px solid var(--line2);border-radius:15px;padding:15px 11px;text-align:center;transition:transform .2s}
.hs-k:hover{transform:translateY(-3px)}
.hs-k i{font-style:normal;font-size:20px;display:block}
.hs-k b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:25px;font-weight:800;color:var(--iris2);margin-top:5px;line-height:1.1}
.hs-k.jade b{color:var(--jade2)}.hs-k.amber b{color:var(--amber2)}.hs-k.rose b{color:var(--rose2)}
.hs-k span{display:block;font-size:10px;color:var(--mute);font-weight:700;margin-top:4px;line-height:1.4}
.hs-line{display:flex;align-items:center;justify-content:space-between;gap:11px;padding:10px 0;border-bottom:1px dashed var(--line2);font-size:12px;flex-wrap:wrap}
.hs-line:last-child{border:none}
.hs-line span{color:var(--mute);font-weight:700}
.hs-line b{font-family:var(--font-en,'Poppins',monospace);font-weight:800;word-break:break-all}
.hs-line b.ar{font-family:inherit}
.hs-acts{display:flex;gap:9px;flex-wrap:wrap}
.hs-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:150px;display:inline-flex;align-items:center;justify-content:center;gap:7px;
 padding:13px 19px;border-radius:13px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:12.5px;font-weight:800;
 cursor:pointer;text-decoration:none!important;transition:transform .18s cubic-bezier(.2,.85,.3,1),box-shadow .18s;box-shadow:0 7px 20px rgba(92,79,214,.3)}
.hs-btn::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 32%,rgba(255,255,255,.24),transparent 68%);transform:translateX(-130%);transition:transform .6s cubic-bezier(.2,.85,.3,1);pointer-events:none}
.hs-btn:hover::after{transform:translateX(130%)}
.hs-btn:hover{transform:translateY(-3px);box-shadow:0 14px 32px rgba(92,79,214,.45)}
.hs-btn:active{transform:translateY(0) scale(.98)}
.hs-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669);box-shadow:0 7px 20px rgba(5,150,105,.32)}
.hs-btn.amber{background:linear-gradient(135deg,var(--amber2),#d97706)}
.hs-btn.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c)}
.hs-btn.gh{background:rgba(9,14,34,.78);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.hs-btn.gh:hover{border-color:rgba(167,139,250,.55);color:var(--iris2);background:rgba(124,109,242,.1)}
.hs-btn.sm{padding:9px 14px;font-size:11.5px;min-width:0;flex:0 0 auto;border-radius:11px}
.hs-btn:disabled{opacity:.42;pointer-events:none;filter:grayscale(.5)}
.hs-chk{display:flex;align-items:flex-start;gap:12px;padding:13px;border:1px solid var(--line2);border-radius:13px;background:rgba(4,7,26,.5);transition:.18s}
.hs-chk.ok{border-color:rgba(52,211,153,.35);background:rgba(16,185,129,.06)}
.hs-chk.warn{border-color:rgba(251,191,36,.35);background:rgba(245,158,11,.06)}
.hs-chk.bad{border-color:rgba(248,113,113,.35);background:rgba(239,68,68,.06)}
.hs-chk .mk{font-size:18px;flex:none;line-height:1.3}
.hs-chk .tx{flex:1;min-width:0}
.hs-chk b{display:block;font-size:12.5px;font-weight:800;margin-bottom:3px}
.hs-chk small{display:block;font-size:11px;color:var(--mute);line-height:1.8}
.hs-bar{height:12px;border-radius:99px;background:rgba(148,163,184,.16);overflow:hidden}
.hs-bar i{display:block;height:100%;border-radius:99px;transition:width .8s}
.hs-bar.jade i{background:linear-gradient(90deg,var(--jade2),var(--cyan))}
.hs-bar.amber i{background:linear-gradient(90deg,var(--amber2),var(--rose2))}
.hs-cols{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,180px),1fr));gap:8px}
.hs-col{display:flex;align-items:center;gap:8px;padding:9px 11px;border:1px solid var(--line2);border-radius:10px;background:rgba(4,7,26,.5);font-size:11px;transition:.15s}
.hs-col:hover{border-color:rgba(167,139,250,.4)}
.hs-col .n{flex:1;min-width:0;font-family:var(--font-en,'Poppins',monospace);font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hs-col .c{font-family:var(--font-en,'Poppins',monospace);font-weight:800;color:var(--iris2)}
.hs-spin{display:inline-block;width:15px;height:15px;border:2px solid rgba(255,255,255,.3);border-top-color:#fff;border-radius:50%;animation:hsSpin .7s linear infinite}
.hs-empty{text-align:center;padding:30px;color:var(--mute);font-size:13px}
@media (max-width:640px){.hs-grid{grid-template-columns:1fr}.hs-kpis{grid-template-columns:repeat(2,1fr)}.hs-hero{padding:18px}
 .hs-orb{width:66px;height:66px;font-size:29px;border-radius:20px}.hs-hs{width:100%}.hs-hst{flex:1;min-width:0;padding:10px 8px}
 .hs-btn{flex:1 1 100%}.hs-btn.sm{flex:0 0 auto}.hs-node{min-width:80px}.hs-node .bx{width:54px;height:54px;font-size:23px}}
`;
function css(){ if(document.getElementById('hsCss')) return; const s=document.createElement('style'); s.id='hsCss'; s.textContent=CSS; document.head.appendChild(s); }
const S={ ping:null, serverCounts:null, busy:false, prog:0, rules:'unknown', tab:'conn' };
const fmt=n=>Number(n||0).toLocaleString('en-US');
let fx=bag();
const adapter=async()=>{ const m=await import('../../adapters/firebase-adapter.js'); return await (m.createAdapter||m.default)(cfg().projectId?cfg():FIREBASE_CONFIG); };

export async function mountStatusHub(el, opts={}){
  css(); fx.dispose(); fx=bag();
  const tabs=[['conn','🔌 الاتصال'],['site','📊 حالة الموقع'],['data','🗄️ البيانات'],['health','🩺 الفحص']];
  el.innerHTML=`<div class="hs">
    <div class="pg-head"><div><h2>📡 حالة المنصة</h2><p class="pg-sub">الاتصال بـFirebase والحالة العامة للموقع في شاشة واحدة</p></div></div>
    <div class="hs-acts" style="gap:7px">${tabs.map(([k,l])=>`<button class="hs-btn ${S.tab===k?'':'gh'} sm" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="hsBody"></div></div>`;
  const re=()=>mountStatusHub(el,opts);
  el.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{ S.tab=b.dataset.tab; re(); });
  const body=el.querySelector('#hsBody');
  if(S.tab==='conn') connTab(body,re);
  else if(S.tab==='site') siteTab(body,re);
  else if(S.tab==='data') await dataTab(body,re);
  else healthTab(body,re);
  fx.add(countAll(body)); fx.add(reveal(body));
  document.addEventListener('ef:section-change',()=>fx.dispose(),{once:true});
}
function connTab(body,re){
  const isRemote=remote(), live=!!S.ping?.ok, down=S.ping&&!S.ping.ok;
  const tone=live?'live':down?'down':'local';
  const stats=sys.collectionStats();
  body.innerHTML=`<div class="hs">
    <div class="hs-hero ${tone} hs-a">
      <div class="hs-hr">
        <div class="hs-orb">${live?'☁️':down?'⛔':'💾'}</div>
        <div class="hs-ht">
          <div class="hs-eye">${live?'متصل ويعمل':down?'فشل الاتصال':isRemote?'مُعدّ للاتصال':'وضع محلي'}</div>
          <h2>${live?'المنصة متصلة بـFirebase':down?'مش قادر يوصل للسيرفر':isRemote?'الإعدادات محفوظة — اختبر الاتصال':'المنصة على الجهاز ده بس'}</h2>
          <p>${live?'البيانات بتتزامن. الطلاب يمسحوا الباركود من موبايلاتهم وولي الأمر يتابع من جهازه.'
            :down?esc(S.ping.error||'خطأ غير معروف')
            :isRemote?'اضغط «اختبر الاتصال» عشان تتأكد إن السيرفر شغال.'
            :'مفيش اتصال بالنت للبيانات. لو طالب فتح من موبايله هيلقى المنصة فاضية.'}</p>
        </div>
        <div class="hs-hs">
          <div class="hs-hst"><b>${fmt(stats.total)}</b><span>مستند محلي</span></div>
          <div class="hs-hst"><b>${stats.mb}</b><span>MB</span></div>
          <div class="hs-hst"><b>${live?S.ping.ms+'ms':'—'}</b><span>الاستجابة</span></div>
        </div>
      </div>
    </div>

    <div class="hs-card ${live?'jade':'amber'} hs-a">
      <div class="hs-ch"><b>🔄 رحلة البيانات</b></div>
      <div class="hs-flow">
        <div class="hs-node on"><div class="bx">💻</div><b>جهازك</b><small>${esc(mode())}</small></div>
        <div class="hs-wire ${live?'on':'off'}"><span class="tg">${live?'بيرفع ✓':'مقطوع ✕'}</span></div>
        <div class="hs-node ${live?'on':'off'}"><div class="bx">☁️</div><b>Firestore</b><small>${esc(PROJECT_LABEL)}</small></div>
        <div class="hs-wire ${live?'on':'off'}"><span class="tg">${live?'بينزل ✓':'مقطوع ✕'}</span></div>
        <div class="hs-node ${live?'on':'off'}"><div class="bx">📱</div><b>موبايل الطالب</b><small>${live?'يشوف数据ه':'مش هيشوف'}</small></div>
      </div>
      <div class="hs-acts">
        <button class="hs-btn jade" data-test ${S.busy?'disabled':''}>${S.busy?'<span class="hs-spin"></span> بيختبر…':'🧪 اختبر الاتصال'}</button>
        <button class="hs-btn" data-pin>📌 ثبّت Firebase</button>
        ${isRemote?'<button class="hs-btn amber" data-unpin>💾 رجّع محلي</button>':''}
        <a class="hs-btn gh" href="${CONSOLE_URL}" target="_blank" rel="noopener">🔗 Console</a>
      </div>
    </div>

    <div class="hs-card sky hs-a">
      <div class="hs-ch"><b>🔍 تفاصيل الاتصال</b></div>
      <div class="hs-line"><span>projectId</span><b>${esc(cfg().projectId||FIREBASE_CONFIG.projectId)}</b></div>
      <div class="hs-line"><span>المنطقة</span><b>europe-west1</b></div>
      <div class="hs-line"><span>repo.mode</span><b>${esc(mode())}</b></div>
      <div class="hs-line"><span>المفتاح المحفوظ</span><b>${esc(localStorage.getItem(ADAPTER_KEY)||'(فاضي)')}</b></div>
      <div class="hs-line"><span>الوضع الفعلي</span><span class="hs-pill ${isRemote?'jade':'mute'}">${isRemote?'متزامن':'محلي'}</span></div>
      <div class="hs-line"><span>حالة النت</span><span class="hs-pill ${navigator.onLine?'jade':'rose'}">${navigator.onLine?'متصل':'أوفلاين'}</span></div>
      <div class="hs-note"><b>مهم:</b> الرفع على Vercel مالوش علاقة بالوضع. المفتاح <code>eduflow_adapter</code> في المتصفح هو اللي يحدد. لو <code>idb</code> أو <code>local</code> فالمنصة محلية حتى لو الملفات منشورة.</div>
    </div>

    <div class="hs-card ${S.rules==='safe'?'jade':S.rules==='open'?'rose':'amber'} hs-a">
      <div class="hs-ch"><b>🔒 القواعد</b><span class="hs-pill ${S.rules==='safe'?'jade':S.rules==='open'?'rose':'amber'}">${S.rules==='safe'?'مقفولة ✅':S.rules==='open'?'مفتوحة ⚠️':'مش مفحوصة'}</span></div>
      <div class="hs-note ${S.rules==='safe'?'jade':S.rules==='open'?'rose':'amber'}">${S.rules==='safe'?'القراءة بدون تسجيل دخول اترفضت — بياناتك محمية.'
        :S.rules==='open'?'قدرت أقرا حسابات بدون دخول. للتجربة تمام — قبل النشر لازم تتقفل.'
        :'اضغط فحص عشان تعرف القواعد مفتوحة ولا مقفولة.'}</div>
      <div class="hs-acts"><button class="hs-btn gh" data-probe ${S.busy?'disabled':''}>🔍 افحص القواعد</button>
        <a class="hs-btn gh" href="${RULES_URL}" target="_blank" rel="noopener">🔗 صفحة القواعد</a></div>
    </div>
  </div>`;
  body.querySelector('[data-test]').onclick=async()=>{
    S.busy=true; re();
    try{ const a=await adapter(); S.ping=await a.ping(); toast.success('الاتصال شغال ✅ '+S.ping.ms+'ms'); }
    catch(e){ S.ping={ok:false,error:e.message}; toast.error(e.message); }
    S.busy=false; re();
  };
  body.querySelector('[data-probe]').onclick=async()=>{
    S.busy=true; re();
    try{ const a=await adapter(); const rows=await a.list('users'); S.rules=rows.length?'open':'safe'; }
    catch(e){ S.rules=/permission|insufficient|missing/i.test(e.message||'')?'safe':'unknown'; }
    S.busy=false; re();
  };
  body.querySelector('[data-pin]').onclick=()=>ask('📌 تثبيت Firebase','المنصة هتقرا وتكتب على السيرفر. بياناتك المحلية مش بتروح.','ثبّت',()=>{
    try{ localStorage.setItem(ADAPTER_KEY,'firebase'); localStorage.setItem(CFG_KEY,JSON.stringify({kind:'firebase',...FIREBASE_CONFIG})); }catch{}
    toast.success('اتثبّت — بيعيد التحميل…'); setTimeout(()=>location.reload(),800);
  });
  body.querySelector('[data-unpin]')?.addEventListener('click',()=>ask('💾 الرجوع محلي','الرفع بيقف والبيانات المحلية تفضل زي ما هي.','محلي',()=>{
    try{ localStorage.setItem(ADAPTER_KEY,'local'); localStorage.setItem(CFG_KEY,'{}'); }catch{}
    toast.success('اتحوّل محلي'); setTimeout(()=>location.reload(),800);
  }));
}
function siteTab(body,re){
  const users=repo.list('users');
  const students=users.filter(u=>u.role==='student');
  const groups=repo.list('groups');
  const centers=repo.list('centers');
  const teachers=users.filter(u=>u.role==='teacher');
  const assistants=users.filter(u=>u.role==='assistant');
  const enrolled=new Set(); groups.forEach(g=>(g.studentIds||[]).forEach(id=>enrolled.add(String(id))));
  const noGroup=students.filter(s=>!enrolled.has(String(s.id))).length;
  const emptyGroups=groups.filter(g=>!(g.studentIds||[]).length).length;
  const noTeacher=assistants.filter(a=>!a.teacherId).length;
  const noCode=students.filter(s=>!s.code).length;
  const noPw=users.filter(u=>!u.password).length;
  const noShare=centers.filter(c=>!(Number(c.shareDefault)>0)&&!Object.values(c.shareByStage||{}).some(v=>Number(v)>0)).length;
  const dangling=groups.reduce((n,g)=>n+(g.studentIds||[]).filter(id=>!repo.get('users',id)).length,0);
  const legacy=students.filter(s=>s.legacyCode).length;
  const issues=[
    {n:noGroup,label:'طالب من غير مجموعة',fix:'directory',tone:'warn'},
    {n:emptyGroups,label:'مجموعة فاضية',fix:'groups',tone:'warn'},
    {n:noTeacher,label:'أسست بدون أستاذ',fix:'accounts',tone:'bad'},
    {n:noCode,label:'طالب بدون كود',fix:'students',tone:'bad'},
    {n:noShare,label:'سنتر بدون حق محدد',fix:'centers',tone:'bad'},
    {n:dangling,label:'مراجع طلاب مكسورة',fix:'directory',tone:'bad'},
    {n:noPw,label:'حساب بدون باسورد',fix:'accounts',tone:'warn'}
  ].filter(i=>i.n>0);
  const score=Math.max(0,100-issues.reduce((s,i)=>s+Math.min(15,i.n*2),0));
  body.innerHTML=`<div class="hs">
    <div class="hs-card ${score>=90?'jade':score>=70?'amber':'rose'} hs-a">
      <div class="hs-ch"><b>🩺 صحة الموقع</b><span class="hs-pill ${score>=90?'jade':score>=70?'amber':'rose'}">${score}%</span></div>
      <div class="hs-bar ${score>=70?'jade':'amber'}"><i style="width:${score}%"></i></div>
      <div class="hs-note ${score>=90?'jade':'amber'}">${issues.length?'فيه <b>'+issues.length+'</b> نوع مشكلة محتاجة مراجعة. كل واحدة ليها زر يفتح القسم المسؤول.':'🎉 البيانات سليمة تماماً — مفيش مشاكل مكتشفة.'}</div>
    </div>
    <div class="hs-kpis">
      <div class="hs-k jade"><i>🧑‍🎓</i><b>${fmt(students.length)}</b><span>طالب</span></div>
      <div class="hs-k"><i>🗂️</i><b>${fmt(groups.length)}</b><span>مجموعة</span></div>
      <div class="hs-k"><i>🧑‍🏫</i><b>${fmt(teachers.length)}</b><span>أستاذ</span></div>
      <div class="hs-k"><i>🧑‍💼</i><b>${fmt(assistants.length)}</b><span>أسست</span></div>
      <div class="hs-k"><i>🏢</i><b>${fmt(centers.length)}</b><span>سنتر</span></div>
      <div class="hs-k jade"><i>🕰️</i><b>${fmt(legacy)}</b><span>بكود قديم</span></div>
    </div>
    ${issues.length?`<div class="hs-card amber hs-a"><div class="hs-ch"><b>⚠️ محتاج مراجعة</b><span class="hs-pill amber">${issues.length}</span></div>
      ${issues.map(i=>`<div class="hs-chk ${i.tone==='bad'?'bad':'warn'}"><span class="mk">${i.tone==='bad'?'⛔':'⚠️'}</span>
        <div class="tx"><b>${fmt(i.n)} ${esc(i.label)}</b><small>افتح القسم وصلّحهم</small></div>
        <button class="hs-btn gh sm" data-go="${i.fix}">↗</button></div>`).join('')}</div>`
      :'<div class="hs-card jade hs-a"><div class="hs-empty">🎉 كل الفحوص عدّت — البيانات نضيفة</div></div>'}
    <div class="hs-card sky hs-a"><div class="hs-ch"><b>📈 النشاط</b></div>
      <div class="hs-line"><span>دفعات مسجّلة</span><b>${fmt(repo.list('payments').length)}</b></div>
      <div class="hs-line"><span>حصص مرصودة</span><b>${fmt(repo.list('attendance').length)}</b></div>
      <div class="hs-line"><span>تشيك-إن</span><b>${fmt(repo.list('checkIns').length)}</b></div>
      <div class="hs-line"><span>امتحانات</span><b>${fmt(repo.list('exams').length)}</b></div>
      <div class="hs-line"><span>محاولات</span><b>${fmt(repo.list('examAttempts').length)}</b></div>
      <div class="hs-line"><span>حركات نقاط</span><b>${fmt(repo.list('manualPoints').length)}</b></div>
      <div class="hs-line"><span>سبورات</span><b>${fmt(repo.list('classPosts').length)}</b></div>
      <div class="hs-line"><span>اعتراضات مفتوحة</span><b>${fmt(repo.query('disputes',d=>d.status==='pending').length)}</b></div>
    </div>
  </div>`;
  body.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{ location.hash='#'+b.dataset.go; });
}
async function dataTab(body,re){
  const q=await sys.quota();
  const imgs=await imageStats();
  const local=sys.collectionStats();
  body.innerHTML=`<div class="hs">
    <div class="hs-card hs-a"><div class="hs-ch"><b>🗄️ التخزين</b><span class="hs-pill ${q.warn?'rose':q.near?'amber':'jade'}">${q.pct}%</span></div>
      <div class="hs-bar ${q.warn||q.near?'amber':'jade'}"><i style="width:${Math.min(100,q.pct)}%"></i></div>
      <div class="hs-kpis">
        <div class="hs-k"><i>🧾</i><b>${fmt(local.total)}</b><span>مستند محلي</span></div>
        <div class="hs-k jade"><i>☁️</i><b>${S.serverCounts?fmt(Object.values(S.serverCounts).reduce((a,b)=>a+b,0)):'—'}</b><span>على السيرفر</span></div>
        <div class="hs-k"><i>📦</i><b>${local.mb}</b><span>MB بيانات</span></div>
        <div class="hs-k jade"><i>🖼️</i><b>${fmt(imgs.count)}</b><span>صورة</span></div>
        <div class="hs-k jade"><i>💾</i><b>${imgs.mb}</b><span>MB صور</span></div>
      </div>
      <div class="hs-acts"><button class="hs-btn" data-count ${remote()&&!S.busy?'':'disabled'}>🔢 عدّ السيرفر</button>
        <a class="hs-btn gh" href="verify.html">✅ التحقق الشامل</a>
        <a class="hs-btn gh" href="online.html">🌐 نقل البيانات</a></div>
    </div>
    <div class="hs-card hs-a"><div class="hs-ch"><b>📊 الكولكشنز</b><span class="hs-pill">${local.rows.length}</span></div>
      <div class="hs-cols">${local.rows.slice(0,44).map(r=>{
        const srv=S.serverCounts?.[r.col];
        const match=srv!==undefined&&srv===r.count;
        return `<div class="hs-col"><span class="n" title="${esc(r.col)}">${esc(r.col)}</span><span class="c" style="color:${srv===undefined?'var(--iris2)':match?'var(--jade2)':'var(--amber2)'}">${fmt(r.count)}${srv!==undefined?' / '+fmt(srv):''}</span></div>`;
      }).join('')}</div>
      ${S.serverCounts?'<div class="hs-note jade">الأرقام بصيغة <b>محلي / سيرفر</b>. الأخضر = مطابق · البرتقالي = مختلف.</div>':''}
    </div>
  </div>`;
  body.querySelector('[data-count]')?.addEventListener('click',async()=>{
    S.busy=true; re();
    try{ const a=await adapter(); S.serverCounts=await a.counts(ALL_COLLECTIONS); toast.success('اتعدّ ✅'); }
    catch(e){ toast.error(e.message); }
    S.busy=false; re();
  });
}
function healthTab(body,re){
  const checks=[];
  const students=repo.query('users',u=>u.role==='student');
  const groups=repo.list('groups');
  const enrolled=new Set(); groups.forEach(g=>(g.studentIds||[]).forEach(id=>enrolled.add(String(id))));
  checks.push({ok:students.length>0,label:'فيه طلاب',detail:students.length+' طالب في النظام'});
  checks.push({ok:groups.length>0,label:'فيه مجموعات',detail:groups.length+' مجموعة'});
  checks.push({ok:repo.list('centers').length>0,label:'فيه سناتر',detail:repo.list('centers').length+' سنتر'});
  checks.push({ok:students.every(s=>s.code),label:'كل الطلاب عندهم كود',detail:students.filter(s=>!s.code).length+' بدون كود'});
  checks.push({ok:students.filter(s=>!enrolled.has(String(s.id))).length===0,label:'كل الطلاب مربوطين',detail:students.filter(s=>!enrolled.has(String(s.id))).length+' من غير مجموعة'});
  checks.push({ok:remote(),label:'متصل بسيرفر',detail:remote()?'الوضع '+kind():'الوضع محلي — الطلاب مش هيمسحوا من موبايلاتهم'});
  checks.push({ok:!!S.ping?.ok,label:'الاتصال مختبر',detail:S.ping?.ok?S.ping.ms+'ms':'اضغط اختبر في تبويب الاتصال'});
  checks.push({ok:S.rules==='safe',label:'القواعد مقفولة',detail:S.rules==='safe'?'محمية':S.rules==='open'?'مفتوحة — للتجربة فقط':'مش مفحوصة'});
  const hrs=sys.hoursSinceBackup();
  checks.push({ok:hrs!==null&&hrs<48,label:'نسخة احتياطية حديثة',detail:hrs===null?'مفيش نسخة':'من '+hrs+' ساعة'});
  const good=checks.filter(c=>c.ok).length;
  const pct=Math.round(good*100/checks.length);
  body.innerHTML=`<div class="hs">
    <div class="hs-card ${pct>=90?'jade':pct>=70?'amber':'rose'} hs-a">
      <div class="hs-ch"><b>🩺 الفحص الشامل</b><span class="hs-pill ${pct>=90?'jade':pct>=70?'amber':'rose'}">${good}/${checks.length} · ${pct}%</span></div>
      <div class="hs-bar ${pct>=70?'jade':'amber'}"><i style="width:${pct}%"></i></div>
      ${checks.map(c=>`<div class="hs-chk ${c.ok?'ok':'warn'}"><span class="mk">${c.ok?'✅':'⚠️'}</span>
        <div class="tx"><b>${esc(c.label)}</b><small>${esc(c.detail)}</small></div></div>`).join('')}
      <div class="hs-acts"><button class="hs-btn" data-re>🔄 إعادة الفحص</button>
        <button class="hs-btn gh" data-report>⬇️ تقرير</button></div>
    </div>
  </div>`;
  body.querySelector('[data-re]').onclick=re;
  body.querySelector('[data-report]').onclick=()=>{
    const lines=['EduFlow platform status — '+new Date().toLocaleString('ar-EG'),
      'Score: '+pct+'% ('+good+'/'+checks.length+')','',
      'Connection: '+kind()+' / repo.mode='+mode(),
      'Ping: '+(S.ping?.ok?S.ping.ms+'ms':'not tested'),
      'Rules: '+S.rules,'',
      ...checks.map(c=>(c.ok?'[✓] ':'[!] ')+c.label+' — '+c.detail)];
    const u=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}));
    const a=document.createElement('a'); a.href=u; a.download='eduflow-status.txt'; a.click();
    setTimeout(()=>URL.revokeObjectURL(u),1400); toast.success('اتنزّل ⬇️');
  };
}
function ask(title,html,word,run){
  const w=document.createElement('div');
  w.style.cssText='position:fixed;inset:0;z-index:10000;background:rgba(4,7,20,.82);backdrop-filter:blur(9px);display:grid;place-items:center;padding:18px';
  w.innerHTML=`<div class="hs" style="max-width:520px;width:100%"><div class="hs-card jade hs-a">
    <div class="hs-ch"><b>${title}</b></div><div class="hs-note jade">${html}</div>
    <div><label style="font-size:11.5px;font-weight:800;color:var(--mute);display:block;margin-bottom:6px">اكتب «${word}»</label>
      <input id="hsAsk" style="width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line2);background:rgba(4,7,26,.6);color:var(--txt);font-family:inherit;font-size:14px;font-weight:700" placeholder="${word}" autocomplete="off"></div>
    <div class="hs-acts"><button class="hs-btn gh" data-x>إلغاء</button><button class="hs-btn jade" data-ok disabled>${word}</button></div>
  </div></div>`;
  document.body.appendChild(w);
  const i=w.querySelector('#hsAsk'), ok=w.querySelector('[data-ok]');
  i.oninput=()=>{ ok.disabled=i.value.trim()!==word; };
  i.onkeydown=e=>{ if(e.key==='Enter'&&!ok.disabled) ok.click(); };
  w.querySelector('[data-x]').onclick=()=>w.remove();
  ok.onclick=()=>{ w.remove(); run(); };
  setTimeout(()=>i.focus(),80);
}
export default mountStatusHub;