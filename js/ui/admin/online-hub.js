// Online desk — one-click connect to the saved Firebase project, test, push/pull, and security rules.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { openModal, textField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { FIREBASE_CONFIG, PROJECT_LABEL, CONSOLE_URL, RULES_AUTH, RULES_OPEN, RULES_LIMITED, SECURITY_NOTES } from '../../core/firebase-config.js';
import * as sys from '../../domain/system-health.js';
import { countAll, reveal, bag } from '../components/motion.js';

const ADAPTER_KEY = 'eduflow_adapter';
const CFG_KEY = 'eduflow_adapter_cfg';
const LOCAL_MODES = new Set(['local','ls','idb','indexeddb','memory','']);
function readMode(){ try { return String(repo.mode || 'idb').toLowerCase(); } catch { return 'idb'; } }
function isRemote(){ const m = readMode(); const k = String(localStorage.getItem(ADAPTER_KEY)||'').toLowerCase(); return !LOCAL_MODES.has(m) || (k && !LOCAL_MODES.has(k)); }
function readCfg(){ try { return JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); } catch { return {}; } }

const CSS = `
.on{--ink:#060a1a;--pane:#0e1730;--line:rgba(139,148,255,.16);--line2:rgba(148,163,184,.12);
  --txt:#eef2ff;--txt2:#c1cae4;--mute:#8492b3;
  --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--jade:#10b981;--jade2:#34d399;
  --amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
  display:flex;flex-direction:column;gap:16px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.on *{box-sizing:border-box}
.on ::-webkit-scrollbar{width:10px;height:10px}
.on ::-webkit-scrollbar-track{background:rgba(124,109,242,.07);border-radius:99px;margin:3px}
.on ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.on ::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--iris2),var(--cyan));background-clip:padding-box}
@keyframes onIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes onPulse{0%,100%{box-shadow:0 0 0 0 rgba(52,211,153,.5)}70%{box-shadow:0 0 0 12px rgba(52,211,153,0)}}
@keyframes onSpin{to{transform:rotate(360deg)}}
.on-a{animation:onIn .45s cubic-bezier(.2,.85,.3,1) both}
.on-hero{position:relative;overflow:hidden;border-radius:22px;padding:24px;border:1px solid transparent;box-shadow:0 22px 60px rgba(3,7,24,.5)}
.on-hero.off{background:linear-gradient(140deg,rgba(148,163,184,.16),rgba(11,18,38,.9) 62%);border-color:rgba(148,163,184,.3)}
.on-hero.live{background:linear-gradient(140deg,rgba(16,185,129,.22),rgba(11,18,38,.9) 62%);border-color:rgba(52,211,153,.45)}
.on-hero::before{content:"";position:absolute;inset:0;opacity:.13;pointer-events:none;background-image:radial-gradient(rgba(255,255,255,.5) 1px,transparent 1px);background-size:20px 20px}
.on-hr{position:relative;display:flex;align-items:center;gap:20px;flex-wrap:wrap}
.on-big{width:86px;height:86px;border-radius:26px;display:grid;place-items:center;font-size:38px;flex:none;box-shadow:0 12px 34px rgba(3,7,24,.45);border:2px solid rgba(255,255,255,.25)}
.on-hero.off .on-big{background:linear-gradient(145deg,#94a3b8,#475569)}
.on-hero.live .on-big{background:linear-gradient(145deg,var(--jade2),var(--jade));animation:onPulse 2.4s infinite}
.on-ht{flex:1;min-width:210px}
.on-eye{font-size:11px;font-weight:800;letter-spacing:.6px;opacity:.85;text-transform:uppercase}
.on-ht h2{font-size:clamp(20px,3.4vw,28px);font-weight:900;margin:5px 0 7px;line-height:1.25}
.on-ht p{font-size:12.5px;line-height:1.9;color:var(--txt2);margin:0}
.on-hs{display:flex;gap:9px;flex-wrap:wrap}
.on-hst{background:rgba(6,10,26,.55);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:12px 16px;text-align:center;min-width:92px}
.on-hst b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:22px;font-weight:800;line-height:1.15}
.on-hero.live .on-hst b{color:var(--jade2)}
.on-hero.off .on-hst b{color:#cbd5e1}
.on-hst span{font-size:10px;color:var(--mute);font-weight:700}
.on-card{background:linear-gradient(150deg,rgba(14,23,48,.88),rgba(11,18,38,.72));border:1px solid var(--line);
  border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:13px;backdrop-filter:blur(12px);position:relative;overflow:hidden}
.on-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--iris),var(--iris2))}
.on-card.jade::before{background:linear-gradient(180deg,var(--jade2),var(--jade))}
.on-card.rose{border-color:rgba(248,113,113,.35);background:linear-gradient(150deg,rgba(239,68,68,.09),rgba(11,18,38,.82))}
.on-card.rose::before{background:linear-gradient(180deg,var(--rose2),var(--rose))}
.on-card.amber::before{background:linear-gradient(180deg,var(--amber2),var(--amber))}
.on-ch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.on-ch b{flex:1;min-width:140px;font-size:15px;font-weight:900}
.on-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:14px;align-items:start}
.on-line{display:flex;align-items:center;justify-content:space-between;gap:11px;padding:10px 0;border-bottom:1px dashed var(--line2);font-size:12px;flex-wrap:wrap}
.on-line:last-child{border:none}
.on-line span{color:var(--mute);font-weight:700}
.on-line b{font-family:var(--font-en,'Poppins',monospace);font-weight:800;word-break:break-all}
.on-pill{font-size:9.5px;font-weight:800;padding:4px 11px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap}
.on-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.on-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.on-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.on-pill.mute{background:rgba(148,163,184,.14);color:var(--mute)}
.on-note{border-radius:13px;padding:12px 15px;font-size:12px;line-height:1.9;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.on-note b{color:var(--iris2)}
.on-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}
.on-note.jade b{color:var(--jade2)}
.on-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}
.on-note.amber b{color:var(--amber2)}
.on-note.rose{background:rgba(239,68,68,.08);border-color:rgba(248,113,113,.3)}
.on-note.rose b{color:var(--rose2)}
.on-note code{font-family:var(--font-en,'Poppins',monospace);font-size:10.5px;background:rgba(148,163,184,.14);padding:2px 7px;border-radius:6px;color:var(--cyan);word-break:break-all}
.on-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:10px}
.on-k{background:rgba(6,10,26,.6);border:1px solid var(--line2);border-radius:15px;padding:15px 11px;text-align:center;transition:transform .2s}
.on-k:hover{transform:translateY(-3px)}
.on-k i{font-style:normal;font-size:20px;display:block}
.on-k b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:24px;font-weight:800;color:var(--iris2);margin-top:5px;line-height:1.1}
.on-k.jade b{color:var(--jade2)}.on-k.amber b{color:var(--amber2)}.on-k.rose b{color:var(--rose2)}
.on-k span{display:block;font-size:10px;color:var(--mute);font-weight:700;margin-top:4px}
.on-acts{display:flex;gap:9px;flex-wrap:wrap}
.on-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:150px;display:inline-flex;align-items:center;justify-content:center;gap:7px;
  padding:13px 18px;border-radius:13px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;
  font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;text-decoration:none!important;
  transition:transform .18s cubic-bezier(.2,.85,.3,1),box-shadow .18s;box-shadow:0 7px 20px rgba(92,79,214,.3)}
.on-btn::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 32%,rgba(255,255,255,.24),transparent 68%);transform:translateX(-130%);transition:transform .6s cubic-bezier(.2,.85,.3,1);pointer-events:none}
.on-btn:hover::after{transform:translateX(130%)}
.on-btn:hover{transform:translateY(-3px);box-shadow:0 14px 32px rgba(92,79,214,.44)}
.on-btn:active{transform:translateY(0) scale(.98)}
.on-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669);box-shadow:0 7px 20px rgba(5,150,105,.32)}
.on-btn.amber{background:linear-gradient(135deg,var(--amber2),#d97706);box-shadow:0 7px 20px rgba(217,119,6,.32)}
.on-btn.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c);box-shadow:0 7px 20px rgba(185,28,28,.32)}
.on-btn.gh{background:rgba(11,18,38,.75);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.on-btn.gh:hover{border-color:rgba(167,139,250,.55);color:var(--iris2);background:rgba(124,109,242,.1)}
.on-btn.sm{padding:9px 14px;font-size:11.5px;min-width:0;flex:0 0 auto;border-radius:11px}
.on-btn:disabled{opacity:.42;pointer-events:none;filter:grayscale(.5)}
.on-code{width:100%;min-height:230px;font-family:var(--font-en,'Poppins',monospace);font-size:11px;line-height:1.7;
  direction:ltr;text-align:left;background:rgba(6,10,26,.7);border:1px solid var(--line2);border-radius:13px;padding:14px;color:var(--txt2);resize:vertical}
.on-sec{display:flex;align-items:flex-start;gap:12px;padding:13px 15px;border:1px solid var(--line2);border-radius:13px;background:rgba(6,10,26,.5)}
.on-sec .ic{font-size:20px;flex:none;line-height:1.3}
.on-sec .tx{flex:1;min-width:0}
.on-sec b{display:block;font-size:12.5px;font-weight:800;margin-bottom:4px}
.on-sec small{display:block;font-size:11px;color:var(--mute);line-height:1.85}
.on-prog{height:10px;border-radius:99px;background:rgba(148,163,184,.16);overflow:hidden}
.on-prog i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--jade2),var(--cyan));transition:width .4s}
.on-empty{text-align:center;padding:26px;color:var(--mute);font-size:13px}
@media (max-width:640px){.on-grid{grid-template-columns:1fr}.on-kpis{grid-template-columns:repeat(2,1fr)}.on-hero{padding:18px}.on-big{width:64px;height:64px;font-size:29px}.on-hs{width:100%}.on-hst{flex:1;min-width:0;padding:10px 8px}.on-btn{flex:1 1 100%}.on-btn.sm{flex:0 0 auto}}
`;
function css(){ if(document.getElementById('onCss')) return; const s=document.createElement('style'); s.id='onCss'; s.textContent=CSS; document.head.appendChild(s); }
const state = { tab:'connect', ping:null, remoteCounts:null, busy:false, prog:0 };
const fmt = n => Number(n||0).toLocaleString('en-US');
let fx = bag();

export async function mountOnlineHub(el, opts = {}){
  css(); fx.dispose(); fx = bag();
  const tabs = [['connect','🔌 الاتصال'],['data','📤 البيانات'],['rules','🔒 القواعد والأمان']];
  el.innerHTML = `<div class="on">
    <div class="pg-head"><div><h2>🌐 الاتصال أونلاين</h2><p class="pg-sub">اربط المنصة بـFirebase عشان الطلاب يمسحوا الباركود من موبايلاتهم</p></div></div>
    <div class="on-acts" style="gap:7px">${tabs.map(([k,l])=>`<button class="on-btn ${state.tab===k?'':'gh'} sm" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="onBody"></div></div>`;
  const re = () => mountOnlineHub(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{ state.tab=b.dataset.tab; re(); });
  const body = el.querySelector('#onBody');
  if(state.tab==='connect') connectTab(body, re);
  else if(state.tab==='data') await dataTab(body, re);
  else rulesTab(body, re);
  fx.add(countAll(body)); fx.add(reveal(body));
  document.addEventListener('ef:section-change',()=>fx.dispose(),{once:true});
}
function connectTab(body, re){
  const remote = isRemote();
  const cfg = readCfg();
  const local = sys.collectionStats();
  body.innerHTML = `<div class="on">
    <div class="on-hero ${remote?'live':'off'} on-a">
      <div class="on-hr">
        <div class="on-big">${remote?'☁️':'💾'}</div>
        <div class="on-ht">
          <div class="on-eye">${remote?'متصل أونلاين':'محلي — مش متصل'}</div>
          <h2>${remote?'المنصة متصلة بـFirebase':'المنصة على الجهاز ده بس'}</h2>
          <p>${remote
            ? 'البيانات بتتزامن مع المشروع. الطلاب يمسحوا الباركود من موبايلاتهم وولي الأمر يتابع من جهازه.'
            : 'اضغط «اتصل بالمشروع المحفوظ» عشان تربط المنصة بمشروع follow-up-ee4cc. الإعدادات محفوظة جاهزة — مش محتاج تكتب حاجة.'}</p>
        </div>
        <div class="on-hs">
          <div class="on-hst"><b>${fmt(local.total)}</b><span>مستند محلي</span></div>
          <div class="on-hst"><b>${local.mb}</b><span>MB</span></div>
          <div class="on-hst"><b>${esc(readMode())}</b><span>الوضع</span></div>
        </div>
      </div>
    </div>

    <div class="on-card jade on-a">
      <div class="on-ch"><b>⚡ اتصال بضغطة واحدة</b><span class="on-pill jade">الإعدادات جاهزة</span></div>
      <div class="on-note jade">مشروع <b>${esc(PROJECT_LABEL)}</b> محفوظ في الكود. دوس الزر وهيتصل فوراً ويرفع بياناتك المحلية.</div>
      <div class="on-line"><span>projectId</span><b>${esc(FIREBASE_CONFIG.projectId)}</b></div>
      <div class="on-line"><span>authDomain</span><b>${esc(FIREBASE_CONFIG.authDomain)}</b></div>
      <div class="on-line"><span>المنطقة</span><b>europe-west1</b></div>
      <div class="on-acts">
        <button class="on-btn jade" data-connect>${remote?'🔄 إعادة الاتصال':'☁️ اتصل بالمشروع المحفوظ'}</button>
        <button class="on-btn gh" data-test>🧪 اختبر الاتصال</button>
        ${remote?'<button class="on-btn amber" data-local>💾 ارجع محلي</button>':''}
        <button class="on-btn gh" data-custom>✏️ مشروع تاني</button>
      </div>
      ${state.ping ? `<div class="on-note ${state.ping.ok?'jade':'rose'}">${state.ping.ok?'✅ الاتصال شغال — الاستجابة <b>'+state.ping.ms+'ms</b>':'⛔ فشل: '+esc(state.ping.error||'')}</div>` : ''}
    </div>

    <div class="on-card amber on-a">
      <div class="on-ch"><b>⚠️ اقرا ده قبل ما ترفع</b></div>
      ${SECURITY_NOTES.map(([i,t,d])=>`<div class="on-sec"><span class="ic">${i}</span><div class="tx"><b>${t}</b><small>${d}</small></div></div>`).join('')}
      <div class="on-acts"><button class="on-btn amber" data-go-rules>🔒 روح للقواعد الجاهزة</button>
        <a class="on-btn gh" href="${CONSOLE_URL}" target="_blank" rel="noopener">🔗 افتح Firebase Console</a></div>
    </div>

    <div class="on-card on-a">
      <div class="on-ch"><b>📋 خطوات الترتيب</b></div>
      <div class="on-sec"><span class="ic">1️⃣</span><div class="tx"><b>نزّل نسخة احتياطية</b><small>من إعدادات المنصة → النسخ → تنزيل الكل. عشان لو حصل حاجة ترجع.</small></div></div>
      <div class="on-sec"><span class="ic">2️⃣</span><div class="tx"><b>ظبّط القواعد في Console</b><small>انسخ القواعد من تبويب «القواعد والأمان» والصقها في Firestore → Rules → Publish.</small></div></div>
      <div class="on-sec"><span class="ic">3️⃣</span><div class="tx"><b>اتصل بالمشروع</b><small>دوس الزر الأخضر فوق. هيتصل ويختبر الاستجابة.</small></div></div>
      <div class="on-sec"><span class="ic">4️⃣</span><div class="tx"><b>ارفع البيانات المحلية</b><small>من تبويب «البيانات» → رفع للسيرفر. هيتعمل batch واحد لكل كولكشن.</small></div></div>
      <div class="on-sec"><span class="ic">5️⃣</span><div class="tx"><b>جرّب من موبايل</b><small>افتح رابط المنصة من موبايل الطالب وامسح الباركود — لازم يلاقي حسابه.</small></div></div>
      <div class="on-acts"><button class="on-btn gh" data-go-data>📤 روح لرفع البيانات</button></div>
    </div>
  </div>`;
  body.querySelector('[data-go-rules]').onclick = () => { state.tab='rules'; re(); };
  body.querySelector('[data-go-data]').onclick = () => { state.tab='data'; re(); };
  body.querySelector('[data-test]').onclick = async () => {
    state.ping = null; re();
    try {
      const m = await import('../../adapters/firebase-adapter.js');
      const a = await (m.createAdapter||m.default)(readCfg().projectId ? readCfg() : FIREBASE_CONFIG);
      state.ping = await a.ping();
      toast.success('الاتصال شغال ✅');
    } catch(e){ state.ping = { ok:false, error:e.message }; toast.error(e.message); }
    re();
  };
  body.querySelector('[data-connect]').onclick = () => openModal({
    title:'☁️ الاتصال بـ'+PROJECT_LABEL, wide:true, submitLabel:'☁️ اتصل',
    bodyHtml: modalNote('هيتم حفظ الإعدادات وتحويل الوضع لـFirebase. نسخة احتياطية هتتاخد الأول.')+
      '<div class="on"><div class="on-note amber">⚠️ تأكد إن القواعد في Console مظبوطة — لو مفتوحة أي حد يقرا بياناتك.</div>'+
      '<div class="on-note jade">✅ بعد الاتصال: الطلاب يمسحوا من موبايلاتهم · البيانات متاحة من أي جهاز.</div></div>'+
      textField('اكتب «اتصال» للتأكيد','c','text','',true),
    onSubmit: async (d,close,R)=>{
      if(!validateRequired(R))return;
      if(d.c.trim()!=='اتصال') throw new Error('اكتب «اتصال» بالظبط');
      try { sys.makeBackup('before-online'); } catch {}
      try { localStorage.setItem(CFG_KEY, JSON.stringify({ kind:'firebase', ...FIREBASE_CONFIG })); localStorage.setItem(ADAPTER_KEY,'firebase'); } catch {}
      if(typeof repo.useAdapter==='function'){ try{ await repo.useAdapter('firebase', FIREBASE_CONFIG); }catch(e){ console.info(e?.message); } }
      close(true); confetti(120); toast.success('اتصل بـ'+PROJECT_LABEL+' ✅ — بيعيد التحميل…');
      setTimeout(()=>location.reload(),1000);
    }});
  body.querySelector('[data-local]')?.addEventListener('click',()=>openModal({
    title:'💾 الرجوع للوضع المحلي', bodyHtml: modalNote('الرفع بيقف. بياناتك المحلية مش بتروح. اللي اترفع بيفضل على السيرفر.')+textField('اكتب «محلي»','c','text','',true), submitLabel:'💾 حوّل',
    onSubmit: async (d,close,R)=>{ if(!validateRequired(R))return; if(d.c.trim()!=='محلي')throw new Error('اكتب «محلي»');
      try{ sys.makeBackup('before-local'); }catch{}
      try{ localStorage.setItem(ADAPTER_KEY,'local'); localStorage.setItem(CFG_KEY,'{}'); }catch{}
      if(typeof repo.useAdapter==='function'){ try{ await repo.useAdapter('local',{}); }catch{} }
      close(true); toast.success('اتحوّل محلي'); setTimeout(()=>location.reload(),900); }}));
  body.querySelector('[data-custom]').onclick = () => openModal({
    title:'✏️ مشروع Firebase تاني', wide:true, submitLabel:'💾 حفظ واتصال',
    bodyHtml: `<div class="rg-two">${textField('projectId','projectId','text',cfg.projectId||FIREBASE_CONFIG.projectId,true)}${textField('apiKey','apiKey','text',cfg.apiKey||FIREBASE_CONFIG.apiKey,true)}</div>`+
      textField('authDomain','authDomain','text',cfg.authDomain||FIREBASE_CONFIG.authDomain)+
      textField('appId','appId','text',cfg.appId||FIREBASE_CONFIG.appId)+
      textField('اكتب «اتصال»','c','text','',true),
    onSubmit: async (d,close,R)=>{ if(!validateRequired(R))return; if(d.c.trim()!=='اتصال')throw new Error('اكتب «اتصال»');
      const conf={ kind:'firebase', projectId:d.projectId.trim(), apiKey:d.apiKey.trim(), authDomain:d.authDomain.trim(), appId:d.appId.trim() };
      try{ sys.makeBackup('before-custom-firebase'); }catch{}
      try{ localStorage.setItem(CFG_KEY,JSON.stringify(conf)); localStorage.setItem(ADAPTER_KEY,'firebase'); }catch{}
      if(typeof repo.useAdapter==='function'){ try{ await repo.useAdapter('firebase',conf); }catch{} }
      close(true); toast.success('اتحفظ واتصل ✅'); setTimeout(()=>location.reload(),900); }});
}
async function dataTab(body, re){
  const remote = isRemote();
  const local = sys.collectionStats();
  body.innerHTML = `<div class="on">
    <div class="on-card on-a"><div class="on-ch"><b>📤 رفع ونزول البيانات</b>
      <span class="on-pill ${remote?'jade':'rose'}">${remote?'متصل — جاهز':'مش متصل'}</span></div>
      ${remote?'':'<div class="on-note rose">⛔ لازم تتصل الأول من تبويب «الاتصال».</div>'}
      <div class="on-kpis">
        <div class="on-k"><i>💻</i><b>${fmt(local.total)}</b><span>مستند محلي</span></div>
        <div class="on-k jade"><i>☁️</i><b>${state.remoteCounts?fmt(Object.values(state.remoteCounts).reduce((a,b)=>a+b,0)):'—'}</b><span>على السيرفر</span></div>
        <div class="on-k"><i>📦</i><b>${local.mb}</b><span>MB</span></div>
      </div>
      ${state.busy?`<div class="on-prog"><i style="width:${state.prog}%"></i></div><div class="on-note">جاري التنفيذ… ${state.prog}%</div>`:''}
      <div class="on-acts">
        <button class="on-btn gh" data-count ${remote&&!state.busy?'':'disabled'}>🔢 عدّ اللي على السيرفر</button>
        <button class="on-btn jade" data-push ${remote&&!state.busy?'':'disabled'}>📤 ارفع المحلي للسيرفر</button>
        <button class="on-btn amber" data-pull ${remote&&!state.busy?'':'disabled'}>📥 نزّل من السيرفر</button>
      </div>
      <div class="on-note amber">⚠️ <b>الرفع</b> بيكتب فوق اللي على السيرفر بنفس الـid. <b>النزول</b> بيستبدل بياناتك المحلية. الاتنين بيعملوا نسخة احتياطية الأول.</div>
    </div>
    ${state.remoteCounts?`<div class="on-card on-a"><div class="on-ch"><b>☁️ اللي على السيرفر</b></div>
      <div class="on-grid">${Object.entries(state.remoteCounts).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1]).map(([c,n])=>{
        const l = local.rows.find(r=>r.col===c);
        return `<div class="on-line"><span>${esc(c)}</span><b>${fmt(n)}${l?' / محلي '+fmt(l.count):''}</b></div>`;
      }).join('') || '<div class="on-empty">السيرفر فاضي</div>'}</div></div>`:''}
  </div>`;
  const adapter = async () => {
    const m = await import('../../adapters/firebase-adapter.js');
    return await (m.createAdapter||m.default)(readCfg().projectId ? readCfg() : FIREBASE_CONFIG);
  };
  body.querySelector('[data-count]')?.addEventListener('click', async ()=>{
    state.busy=true; state.prog=20; re();
    try { const a = await adapter(); state.remoteCounts = await a.counts(); toast.success('اتعدّ ✅'); }
    catch(e){ toast.error(e.message); }
    state.busy=false; state.prog=100; re();
  });
  body.querySelector('[data-push]')?.addEventListener('click',()=>openModal({
    title:'📤 رفع البيانات للسيرفر', wide:true, submitLabel:'📤 ارفع',
    bodyHtml: modalNote('هيترفع <b class="num">'+fmt(local.total)+'</b> مستند على Firestore. اللي على السيرفر بنفس الـid هيتكتب فوقه.')+
      '<div class="on"><div class="on-note amber">⚠️ المشروع ده فيه بيانات المنصة القديمة — الرفع هيدمج ويكتب فوق المتشابه.</div>'+
      '<div class="on-note">💡 الاستهلاك: كتابة لكل مستند. '+fmt(local.total)+' مستند ≈ '+fmt(local.total)+' كتابة من حد الـ20 ألف اليومي.</div></div>'+
      textField('اكتب «ارفع» للتأكيد','c','text','',true),
    onSubmit: async (d,close,R)=>{
      if(!validateRequired(R))return; if(d.c.trim()!=='ارفع')throw new Error('اكتب «ارفع»');
      close(true);
      try{ sys.makeBackup('before-push'); }catch{}
      state.busy=true; state.prog=0; re();
      try {
        const a = await adapter();
        const dump = repo.dump();
        const cols = Object.keys(dump);
        let done=0, total=0;
        for(const c of cols) total += Object.keys(dump[c]||{}).length;
        let n=0;
        for(const c of cols){
          const docs = dump[c]||{};
          if(!Object.keys(docs).length) continue;
          await a.bulkSet(c, docs);
          n += Object.keys(docs).length;
          state.prog = Math.round(n*100/Math.max(1,total)); re();
        }
        done=n;
        try{ auth.auditLog('firebase-push','platform',{docs:done}); }catch{}
        confetti(140); toast.success('اترفع '+fmt(done)+' مستند ✅');
      } catch(e){ toast.error(e.message); }
      state.busy=false; state.prog=100; re();
    }}));
  body.querySelector('[data-pull]')?.addEventListener('click',()=>openModal({
    title:'📥 تنزيل من السيرفر', wide:true, submitLabel:'📥 نزّل',
    bodyHtml: modalNote('بياناتك المحلية هتتستبدل باللي على السيرفر. نسخة أمان هتتاخد الأول.')+
      textField('اكتب «نزّل» للتأكيد','c','text','',true),
    onSubmit: async (d,close,R)=>{
      if(!validateRequired(R))return; if(d.c.trim()!=='نزّل')throw new Error('اكتب «نزّل»');
      close(true);
      try{ sys.makeBackup('before-pull'); }catch{}
      state.busy=true; state.prog=10; re();
      try {
        const a = await adapter();
        const dump = await a.dump();
        state.prog=60; re();
        repo.clear();
        let n=0;
        for(const c of Object.keys(dump)) for(const id of Object.keys(dump[c]||{})){ repo.set(c,id,dump[c][id]); n++; }
        state.prog=100;
        for(const ev of ['users:changed','groups:changed','centers:changed','cycle:changed','ledger:refresh','settings:changed','seed:added']) EventBus.publish(ev,{pulled:n});
        confetti(140); toast.success('اتنزّل '+fmt(n)+' مستند ✅');
      } catch(e){ toast.error(e.message); }
      state.busy=false; re();
    }}));
}
function rulesTab(body, re){
  body.innerHTML = `<div class="on">
    <div class="on-card rose on-a"><div class="on-ch"><b>🚨 الوضع الأمني الحالي</b></div>
      <div class="on-note rose"><b>لو القواعد مفتوحة، أي حد يعرف projectId يقرا كل الطلاب والباسوردات ويمسح البيانات.</b> المفتاح اللي في الكود عام بطبيعته — الأمان بيجي من القواعد بس.</div>
      <div class="on-acts"><a class="on-btn rose" href="${CONSOLE_URL}" target="_blank" rel="noopener">🔗 افتح صفحة القواعد في Console</a></div>
    </div>
    <div class="on-card jade on-a"><div class="on-ch"><b>✅ القواعد الموصى بها (مع Firebase Auth)</b>
      <button class="on-btn jade sm" data-copy="auth">📋 نسخ</button></div>
      <div class="on-note jade">دي الأأمن. بتطلب تسجيل دخول حقيقي، والأدمن بس يقدر يعمل حسابات، والطالب يقرا بياناته بس. <b>محتاج تفعّل Authentication → Email/Password الأول.</b></div>
      <textarea class="on-code" readonly>${esc(RULES_AUTH)}</textarea>
    </div>
    <div class="on-card amber on-a"><div class="on-ch"><b>⚠️ قواعد مؤقتة — تحجب الباسوردات</b>
      <button class="on-btn amber sm" data-copy="limited">📋 نسخ</button></div>
      <div class="on-note amber">لو لسه مش عاوز تعمل Auth: دي بتقفل كولكشن <code>users</code> تماماً (فيه الباسوردات) وتسيب الباقي مفتوح للتجربة. <b>المنصة مش هتقدر تقرا الحسابات من السيرفر</b> — مناسبة لرفع باقي البيانات بس.</div>
      <textarea class="on-code" readonly>${esc(RULES_LIMITED)}</textarea>
    </div>
    <div class="on-card rose on-a"><div class="on-ch"><b>⛔ قواعد مفتوحة — للتجربة فقط</b>
      <button class="on-btn rose sm" data-copy="open">📋 نسخ</button></div>
      <div class="on-note rose"><b>متسيبهاش كده بعد النشر.</b> أي حد يفتح DevTools ويقرا projectId يقدر يسحب كل البيانات. استخدمها دقيقة واحدة للتجربة وبعدها غيّرها.</div>
      <textarea class="on-code" style="min-height:120px" readonly>${esc(RULES_OPEN)}</textarea>
    </div>
    <div class="on-card on-a"><div class="on-ch"><b>📌 ملاحظات مهمة</b></div>
      ${SECURITY_NOTES.map(([i,t,d])=>`<div class="on-sec"><span class="ic">${i}</span><div class="tx"><b>${t}</b><small>${d}</small></div></div>`).join('')}
    </div>
  </div>`;
  const map = { auth:RULES_AUTH, limited:RULES_LIMITED, open:RULES_OPEN };
  body.querySelectorAll('[data-copy]').forEach(b=>b.onclick=async()=>{
    try{ await navigator.clipboard.writeText(map[b.dataset.copy]); toast.success('اتنسخت — الصقها في Console 📋'); confetti(50); }
    catch{ toast.error('النسخ مش متاح — حدّد النص وانسخه يدوي'); }
  });
}
export default mountOnlineHub;