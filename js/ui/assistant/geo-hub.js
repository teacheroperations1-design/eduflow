// Geofence desk — admin pins each center's coordinates + radius; staff watch outside check-ins.
// Map via Leaflet with a manual-coordinate fallback so it works without internet on first load.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { openModal, textField, selectField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML, paintAvatars } from '../components/people.js';
import * as geo from '../../domain/geo.js';
import { groupsInScope } from '../../domain/assignments.js';

const state = { tab:'centers', from:'', to:'', group:'', status:'outside' };
const fmt=n=>Number(n||0).toLocaleString('en-US');
const today=()=>new Date().toISOString().slice(0,10);
const daysAgo=n=>new Date(Date.now()-n*86400000).toISOString().slice(0,10);
let leaflet=null;

async function loadLeaflet(){
  if(leaflet) return leaflet;
  if(!document.getElementById('lfCss')){ const l=document.createElement('link'); l.id='lfCss'; l.rel='stylesheet'; l.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(l); }
  await new Promise((res,rej)=>{ if(window.L) return res();
    const s=document.createElement('script'); s.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    s.onload=res; s.onerror=()=>rej(new Error('الخريطة مش متاحة — استخدم الإحداثيات اليدوية')); document.head.appendChild(s); });
  leaflet=window.L; return leaflet;
}
const CSS=`
.gh{--ink:#04051a;--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);--txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--dim:#606d92;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 display:flex;flex-direction:column;gap:15px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.gh *{box-sizing:border-box}
.gh ::-webkit-scrollbar{width:10px;height:10px}
.gh ::-webkit-scrollbar-track{background:rgba(124,109,242,.08);border-radius:99px;margin:4px}
.gh ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
@keyframes ghIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.gh-a{animation:ghIn .42s cubic-bezier(.2,.85,.3,1) both}
.gh-tabs{display:flex;gap:7px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}
.gh-tabs::-webkit-scrollbar{display:none}
.gh-tab{flex:none;padding:10px 17px;border-radius:99px;border:1px solid var(--line2);background:rgba(9,13,36,.7);color:var(--txt2);font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap;transition:.16s}
.gh-tab:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.gh-tab.on{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;border-color:transparent}
.gh-hero{display:flex;align-items:center;gap:16px;padding:18px;border-radius:19px;flex-wrap:wrap;
 background:linear-gradient(140deg,rgba(34,211,238,.16),rgba(9,13,36,.9) 62%);border:1px solid rgba(34,211,238,.36)}
.gh-hero .ic{width:56px;height:56px;border-radius:17px;display:grid;place-items:center;font-size:26px;flex:none;background:linear-gradient(142deg,var(--cyan),#0891b2);box-shadow:0 10px 26px rgba(8,145,178,.4)}
.gh-hero .tx{flex:1;min-width:190px}
.gh-hero b{display:block;font-size:16px;font-weight:900}
.gh-hero small{display:block;font-size:11.5px;color:var(--txt2);margin-top:4px;line-height:1.7}
.gh-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:13px;align-items:start}
.gh-card{background:linear-gradient(150deg,rgba(14,19,50,.88),rgba(9,13,36,.74));border:1px solid var(--line);border-radius:17px;padding:17px;display:flex;flex-direction:column;gap:12px;position:relative;overflow:hidden}
.gh-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--ch,var(--iris)),var(--ch2,var(--iris2)))}
.gh-card.on{--ch:#34d399;--ch2:#10b981}
.gh-card.off{--ch:#94a3b8;--ch2:#64748b}
.gh-ch{display:flex;align-items:flex-start;gap:9px;flex-wrap:wrap}
.gh-ch b{flex:1;min-width:130px;font-size:14.5px;font-weight:900;line-height:1.4}
.gh-pill{font-size:9.5px;font-weight:800;padding:4px 10px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap}
.gh-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.gh-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.gh-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.gh-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px dashed var(--line2);font-size:12px;flex-wrap:wrap}
.gh-line:last-child{border:none}
.gh-line span{color:var(--mute);font-weight:700}
.gh-line b{font-family:'Poppins',monospace;font-weight:800}
.gh-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:10px}
.gh-k{background:rgba(4,6,26,.6);border:1px solid var(--line2);border-radius:14px;padding:14px 10px;text-align:center}
.gh-k i{font-style:normal;font-size:19px;display:block}
.gh-k b{display:block;font-family:'Poppins',monospace;font-size:23px;font-weight:800;color:var(--iris2);margin-top:5px;line-height:1.1}
.gh-k.jade b{color:var(--jade2)}.gh-k.amber b{color:var(--amber2)}.gh-k.rose b{color:var(--rose2)}
.gh-k span{display:block;font-size:9.5px;color:var(--mute);font-weight:700;margin-top:4px}
.gh-note{border-radius:12px;padding:11px 14px;font-size:11.5px;line-height:1.85;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.gh-note b{color:var(--iris2)}
.gh-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}.gh-note.jade b{color:var(--jade2)}
.gh-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}.gh-note.amber b{color:var(--amber2)}
.gh-bar{display:flex;align-items:center;gap:9px;flex-wrap:wrap;background:rgba(9,13,36,.6);border:1px solid var(--line);border-radius:14px;padding:12px 14px}
.gh-bar input,.gh-bar select{padding:9px 12px;border-radius:11px;border:1px solid var(--line2);background:rgba(4,6,26,.65);color:var(--txt);font-family:inherit;font-size:12.5px;font-weight:700}
.gh-bar input:focus,.gh-bar select:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
.gh-map{height:330px;border-radius:15px;overflow:hidden;border:1px solid rgba(124,109,242,.24);background:rgba(4,6,26,.6);position:relative}
.gh-map .leaflet-container{height:100%;width:100%;background:#0b1024}
.gh-hint{position:absolute;inset:0;display:grid;place-items:center;color:var(--mute);font-size:13px;text-align:center;padding:20px;z-index:1}
.gh-coords{display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:10px}
.gh-tbl{border:1px solid var(--line);border-radius:14px;overflow:auto;max-height:56vh;background:rgba(4,6,26,.5)}
.gh-tbl table{width:100%;border-collapse:collapse;font-size:12px;min-width:640px}
.gh-tbl th{background:linear-gradient(180deg,rgba(124,109,242,.2),rgba(124,109,242,.08));padding:11px 10px;text-align:start;font-size:10px;font-weight:800;position:sticky;top:0;z-index:2;white-space:nowrap}
.gh-tbl td{padding:10px;border-top:1px solid var(--line2)}
.gh-tbl tr.bad td{background:rgba(239,68,68,.05)}
.gh-p{display:flex;align-items:center;gap:9px}
.gh-p b{display:block;font-size:12.5px}
.gh-p small{display:block;font-size:10px;color:var(--mute);font-family:'Poppins',monospace}
.gh-acts{display:flex;gap:8px;flex-wrap:wrap}
.gh-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:120px;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:11px 15px;border-radius:11px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:11.5px;font-weight:800;cursor:pointer;text-decoration:none!important;transition:transform .18s,box-shadow .18s;box-shadow:0 6px 16px rgba(92,79,214,.3)}
.gh-btn:hover{transform:translateY(-2px);box-shadow:0 12px 26px rgba(92,79,214,.44)}
.gh-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669)}
.gh-btn.cyan{background:linear-gradient(135deg,var(--cyan),#0891b2)}
.gh-btn.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c)}
.gh-btn.gh2{background:rgba(9,13,36,.72);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.gh-btn.sm{padding:8px 12px;font-size:11px;min-width:0;flex:0 0 auto;border-radius:10px}
.gh-btn:disabled{opacity:.42;pointer-events:none}
.gh-empty{text-align:center;padding:32px;color:var(--mute);font-size:13px}
.gh-empty i{font-style:normal;font-size:36px;display:block;margin-bottom:9px}
.gh-chk{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:12px;border:1px solid var(--line2);background:rgba(4,6,26,.5);cursor:pointer;font-size:12.5px;font-weight:700}
.gh-chk input{width:19px;height:19px;accent-color:var(--jade);flex:none}
@media (max-width:640px){.gh-grid{grid-template-columns:1fr}.gh-map{height:250px}.gh-tbl{max-height:none}.gh-kpis{grid-template-columns:repeat(2,1fr)}.gh-btn{flex:1 1 100%}.gh-btn.sm{flex:0 0 auto}}
`;
function css(){ if(document.getElementById('ghCss')) return; const s=document.createElement('style'); s.id='ghCss'; s.textContent=CSS; document.head.appendChild(s); }

export async function mountGeoHub(el, opts={}){
  css();
  const me=opts.user||auth.getCurrentUser();
  const isAdmin=me?.role==='admin';
  if(!state.from){ state.from=daysAgo(7); state.to=today(); }
  const tabs=[['centers',isAdmin?'📍 تحديد مواقع السناتر':'📍 مواقع السناتر'],['watch','⚠️ حضور من برّه'],['settings','⚙️ إعداد الميزة']];
  if(!isAdmin&&state.tab==='settings') state.tab='centers';
  el.innerHTML=`<div class="gh">
    <div class="pg-head"><div><h2>📍 الموقع الجغرافي</h2><p class="pg-sub">حدّد مكان كل سنتر — والتشيك-إن يتسجّل معاه المسافة تلقائياً</p></div></div>
    <div class="gh-tabs">${tabs.filter(([k])=>isAdmin||k!=='settings').map(([k,l])=>`<button class="gh-tab ${state.tab===k?'on':''}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="ghBody"></div></div>`;
  const re=()=>mountGeoHub(el,opts);
  el.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{ state.tab=b.dataset.tab; re(); });
  const body=el.querySelector('#ghBody');
  if(state.tab==='centers') centersTab(body,isAdmin,re);
  else if(state.tab==='watch') watchTab(body,me,re);
  else settingsTab(body,re);
  paintAvatars(body).catch(()=>{});
}
export const mountGeoDesk = mountGeoHub;

function centersTab(body,isAdmin,re){
  const list=geo.centersWithGeo();
  const withGeo=list.filter(x=>x.geo.set).length;
  const cfg=geo.config();
  body.innerHTML=`<div class="gh">
    <div class="gh-hero gh-a"><div class="ic">📍</div>
      <div class="tx"><b>${withGeo} من ${list.length} سنتر بموقع محدد</b>
        <small>${cfg.enabled?'✅ تسجيل الموقع مفعّل — كل تشيك-إن بيتسجّل معاه المسافة':'⚪ الميزة مقفولة — فعّلها من تبويب الإعداد'}</small></div></div>
    <div class="gh-kpis">
      <div class="gh-k"><i>🏢</i><b>${list.length}</b><span>سنتر</span></div>
      <div class="gh-k jade"><i>📍</i><b>${withGeo}</b><span>بموقع</span></div>
      <div class="gh-k ${list.length-withGeo?'amber':'jade'}"><i>⚪</i><b>${list.length-withGeo}</b><span>بدون موقع</span></div>
      <div class="gh-k"><i>📏</i><b>${cfg.defaultRadius}</b><span>متر افتراضي</span></div>
    </div>
    ${list.length?`<div class="gh-grid">${list.map(x=>`<article class="gh-card ${x.geo.set&&x.geo.enabled?'on':'off'} gh-a">
      <div class="gh-ch"><b>${esc(x.center.name)}</b>
        <span class="gh-pill ${x.geo.set?(x.geo.enabled?'jade':'amber'):''}">${x.geo.set?(x.geo.enabled?'📍 مفعّل':'⏸️ موقوف'):'⚪ بدون موقع'}</span></div>
      ${x.center.address?`<div class="gh-line"><span>العنوان</span><b style="font-family:inherit;font-size:11px">${esc(x.center.address)}</b></div>`:''}
      ${x.geo.set?`<div class="gh-line"><span>الإحداثيات</span><b style="font-size:11px">${x.geo.lat.toFixed(6)}, ${x.geo.lng.toFixed(6)}</b></div>
        <div class="gh-line"><span>نصف القطر</span><b>${x.geo.radiusM} م</b></div>
        <div class="gh-line"><span>المساحة</span><b>${fmt(Math.round(Math.PI*x.geo.radiusM**2))} م²</b></div>`
        :'<div class="gh-note amber">لسه مش محدد — الحضور بيتسجّل بدون تحقق موقع.</div>'}
      <div class="gh-acts">
        ${isAdmin?`<button class="gh-btn cyan sm" data-geo="${esc(x.center.id)}">📍 ${x.geo.set?'عدّل':'حدّد'} الموقع</button>`:''}
        ${x.geo.set?`<a class="gh-btn gh2 sm" href="${geo.mapLink(x.geo.lat,x.geo.lng)}" target="_blank" rel="noopener">🗺️ الخريطة</a>`:''}
      </div></article>`).join('')}</div>`:'<div class="gh-card gh-empty"><i>🏢</i>مفيش سناتر — ضيف سنتر الأول</div>'}
  </div>`;
  body.querySelectorAll('[data-geo]').forEach(b=>b.onclick=()=>geoModal(b.dataset.geo,re));
}
function geoModal(centerId,done){
  const c=repo.get('centers',centerId);
  if(!c){ toast.error('السنتر مش موجود'); return; }
  const g=geo.centerGeo(c), cfg=geo.config();
  let picked=g.set?{lat:g.lat,lng:g.lng}:null, radius=g.set?g.radiusM:cfg.defaultRadius;
  let map=null,marker=null,circle=null;
  openModal({ title:'📍 موقع '+c.name, wide:true, submitLabel:'💾 حفظ الموقع',
    bodyHtml:`<div class="gh">
      <div class="gh-note">دوس على الخريطة لتحديد مكان السنتر، أو «موقعي الحالي» لو إنت واقف فيه. الدائرة = مساحة السنتر.</div>
      <div class="gh-map" id="ghMap"><div class="gh-hint" id="ghHint">⏳ بيحمّل الخريطة…</div></div>
      <div class="gh-acts"><button class="gh-btn gh2 sm" type="button" data-my>📡 موقعي الحالي</button>
        <button class="gh-btn gh2 sm" type="button" data-clear>🗑️ شيل التحديد</button></div>
      <div class="gh-coords">
        ${textField('خط العرض (Lat)','lat','text',picked?picked.lat.toFixed(6):'')}
        ${textField('خط الطول (Lng)','lng','text',picked?picked.lng.toFixed(6):'')}
        ${textField('نصف القطر (متر)','r','number',radius)}
      </div>
      <label class="gh-chk"><input type="checkbox" id="ghOn" ${g.set?(g.enabled?'checked':''):'checked'}> تفعيل التحقق لهذا السنتر</label>
      <div class="gh-note" id="ghArea">المساحة: ${fmt(Math.round(Math.PI*radius**2))} م²</div>
      ${g.set?'<div class="gh-acts"><button class="gh-btn rose sm" type="button" data-del>🗑️ امسح موقع السنتر</button></div>':''}
    </div>`,
    onOpen:async R=>{
      const latI=R.querySelector('#f_lat'), lngI=R.querySelector('#f_lng'), rI=R.querySelector('#f_r'), area=R.querySelector('#ghArea');
      const sync=()=>{ if(picked){ latI.value=picked.lat.toFixed(6); lngI.value=picked.lng.toFixed(6); } else { latI.value=''; lngI.value=''; }
        rI.value=radius; area.textContent='المساحة: '+fmt(Math.round(Math.PI*radius**2))+' م²';
        if(circle) circle.setRadius(radius); if(marker&&picked) marker.setLatLng([picked.lat,picked.lng]); };
      const place=(lat,lng)=>{ picked={lat,lng};
        if(map){ if(!marker){ marker=leaflet.marker([lat,lng],{draggable:true}).addTo(map);
            marker.on('dragend',()=>{ const p=marker.getLatLng(); picked={lat:p.lat,lng:p.lng}; sync(); }); }
          if(!circle) circle=leaflet.circle([lat,lng],{radius,color:'#22d3ee',fillColor:'#22d3ee',fillOpacity:.18,weight:2}).addTo(map);
          circle.setLatLng([lat,lng]); map.setView([lat,lng],Math.max(map.getZoom(),17)); }
        sync(); };
      try{
        const L=await loadLeaflet();
        R.querySelector('#ghHint')?.remove();
        const start=picked||{lat:30.0444,lng:31.2357};
        map=L.map(R.querySelector('#ghMap')).setView([start.lat,start.lng],picked?17:12);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);
        map.on('click',e=>place(e.latlng.lat,e.latlng.lng));
        if(picked) place(picked.lat,picked.lng);
        setTimeout(()=>map.invalidateSize(),220);
      }catch(e){ const h=R.querySelector('#ghHint'); if(h) h.innerHTML='🗺️ الخريطة مش متاحة.<br>اكتب الإحداثيات يدوي — خدها من Google Maps.'; }
      R.querySelector('[data-my]').onclick=async()=>{ try{ const p=await geo.getPosition({timeout:12000}); place(p.lat,p.lng); toast.success('اتحدد موقعك — دقة '+p.accuracy+'م'); }catch(e){ toast.error(e.message); } };
      R.querySelector('[data-clear]').onclick=()=>{ picked=null; if(marker){map.removeLayer(marker);marker=null;} if(circle){map.removeLayer(circle);circle=null;} sync(); };
      const manual=()=>{ const la=Number(latI.value),ln=Number(lngI.value);
        if(Number.isFinite(la)&&Number.isFinite(ln)&&Math.abs(la)<=90&&Math.abs(ln)<=180&&(la||ln)) place(la,ln); };
      latI.onchange=manual; lngI.onchange=manual;
      rI.oninput=()=>{ radius=Math.min(2000,Math.max(30,Number(rI.value)||cfg.defaultRadius)); sync(); };
      R.querySelector('[data-del]')?.addEventListener('click',()=>{ geo.clearCenterGeo(c.id); toast.info('اتمسح الموقع');
        R.closest('.efx-backdrop')?.querySelector('.efx-x')?.click(); done?.(); });
    },
    onSubmit:(d,close,R)=>{
      const la=Number(R.querySelector('#f_lat').value), ln=Number(R.querySelector('#f_lng').value);
      if(!Number.isFinite(la)||!Number.isFinite(ln)||(!la&&!ln)) throw new Error('حدّد الموقع من الخريطة أو اكتب الإحداثيات');
      geo.setCenterGeo(c.id,{ lat:la, lng:ln, radiusM:Number(R.querySelector('#f_r').value), enabled:R.querySelector('#ghOn').checked });
      close(true); confetti(90); toast.success('اتحفظ موقع '+c.name+' ✅'); done?.();
    }});
}
function settingsTab(body,re){
  const cfg=geo.config();
  body.innerHTML=`<div class="gh"><div class="gh-card gh-a">
    <div class="gh-ch"><b>⚙️ إعداد الميزة</b><span class="gh-pill ${cfg.enabled?'jade':''}">${cfg.enabled?'مفعّلة':'مقفولة'}</span></div>
    <div class="gh-note">لما تفعّلها، كل تشيك-إن بيتسجّل معاه المسافة من السنتر. <b>الطالب اللي يرفض إذن الموقع حضوره بيتسجّل عادي</b> — بس بيتعلّم «رفض الإذن».</div>
    <label class="gh-chk"><input type="checkbox" id="ghEnable" ${cfg.enabled?'checked':''}> تشغيل تسجيل الموقع</label>
    <div class="gh-coords">
      ${textField('نصف القطر الافتراضي (متر)','radius','number',cfg.defaultRadius)}
      ${textField('أقصى دقة مقبولة (متر)','acc','number',cfg.maxAccuracyM)}
    </div>
    <label class="gh-chk"><input type="checkbox" id="ghBlock" ${cfg.blockOutside?'checked':''}> منع الحضور من برّه السنتر (مش منصوح بيه)</label>
    <div class="gh-note amber">⚠️ المنع ممكن يظلم طالب الـGPS بتاعه غلطان. الأفضل تسيبه مقفول والأسست يراجع الحالات.</div>
    <div class="gh-acts"><button class="gh-btn jade" data-save><span class="sh"></span>💾 حفظ الإعداد</button>
      <button class="gh-btn gh2" data-forget>🔄 إعادة طلب إذن الموقع</button></div>
  </div></div>`;
  body.querySelector('[data-save]').onclick=()=>{
    geo.saveConfig({ enabled:body.querySelector('#ghEnable').checked, blockOutside:body.querySelector('#ghBlock').checked,
      defaultRadius:Number(body.querySelector('#f_radius').value), maxAccuracyM:Number(body.querySelector('#f_acc').value) });
    confetti(70); toast.success('اتحفظ الإعداد ✅'); re();
  };
  body.querySelector('[data-forget]').onclick=async()=>{ try{ await geo.forgetPermission(); toast.success('اتطلب الإذن من جديد'); }catch(e){ toast.error(e.message); } };
}
function watchTab(body,me,re){
  const isAdmin=me?.role==='admin';
  const myGroups=groupsInScope(me), gids=new Set(myGroups.map(g=>g.id));
  const stats=geo.geoStats({ from:state.from, to:state.to, groupId:state.group||null });
  let rows=geo.checkInsWithGeo({ from:state.from, to:state.to, groupId:state.group||null, status:state.status==='all'?null:state.status });
  if(!isAdmin) rows=rows.filter(r=>gids.has(r.groupId));
  const rep=geo.repeatOutside({ days:30, min:2 });
  const cfg=geo.config();
  body.innerHTML=`<div class="gh">
    ${!cfg.enabled?'<div class="gh-note amber">⚪ تسجيل الموقع مقفول — مفيش بيانات موقع جديدة. اللي اتسجّل قبل كده ظاهر تحت.</div>':''}
    <div class="gh-bar">
      <input type="date" id="ghFrom" value="${state.from}"><input type="date" id="ghTo" value="${state.to}">
      <select id="ghGroup"><option value="">كل المجموعات</option>${myGroups.map(g=>`<option value="${esc(g.id)}" ${state.group===g.id?'selected':''}>${esc(g.name)}</option>`).join('')}</select>
      <select id="ghStatus">
        <option value="outside" ${state.status==='outside'?'selected':''}>⚠️ من برّه</option>
        <option value="fuzzy" ${state.status==='fuzzy'?'selected':''}>🌫️ دقة ضعيفة</option>
        <option value="denied" ${state.status==='denied'?'selected':''}>🚫 رفض الإذن</option>
        <option value="inside" ${state.status==='inside'?'selected':''}>✅ جوه</option>
        <option value="all" ${state.status==='all'?'selected':''}>الكل</option></select>
      <button class="gh-btn gh2 sm" data-csv>⬇️ CSV</button>
    </div>
    <div class="gh-kpis">
      <div class="gh-k"><i>📸</i><b>${fmt(stats.total)}</b><span>تشيك-إن</span></div>
      <div class="gh-k jade"><i>✅</i><b>${fmt(stats.inside)}</b><span>جوه</span></div>
      <div class="gh-k ${stats.outside?'rose':'jade'}"><i>⚠️</i><b>${fmt(stats.outside)}</b><span>من برّه</span></div>
      <div class="gh-k ${stats.far?'rose':''}"><i>🚨</i><b>${fmt(stats.far)}</b><span>أبعد من 500م</span></div>
      <div class="gh-k amber"><i>🌫️</i><b>${fmt(stats.fuzzy)}</b><span>دقة ضعيفة</span></div>
      <div class="gh-k"><i>🚫</i><b>${fmt(stats.denied)}</b><span>رفض الإذن</span></div>
    </div>
    ${rep.length?`<div class="gh-card gh-a"><div class="gh-ch"><b>🔁 تكرار الحضور من برّه (30 يوم)</b><span class="gh-pill rose">${rep.length}</span></div>
      ${rep.slice(0,12).map(e=>`<div class="gh-line"><span>${esc(e.student?.name||'—')}</span><b>${e.count} مرة · أبعد ${fmt(e.maxDistance)}م</b></div>`).join('')}</div>`:''}
    ${rows.length?`<div class="gh-tbl"><table><thead><tr><th>الطالب</th><th>المجموعة</th><th>السنتر</th><th>التاريخ</th><th>المسافة</th><th>الدقة</th><th>الحالة</th><th></th></tr></thead>
      <tbody>${rows.slice(0,200).map(r=>{ const [ico,label]=geo.STATUS_AR[r.status]||['⚪',r.status]; const d=r.geo?.distance;
        return `<tr class="${r.status==='outside'?'bad':''}">
          <td><div class="gh-p">${avatarHTML(r.student||{},{size:32})}<div><b>${esc(r.student?.name||'—')}</b><small>${esc(r.student?.code||'')}</small></div></div></td>
          <td>${esc(r.group?.name||'—')}</td><td>${esc(r.group?.center||'—')}</td>
          <td style="font-family:'Poppins'">${esc(r.date||'')}</td>
          <td><b style="font-family:'Poppins';color:${d>500?'#f87171':d>(r.geo?.radiusM||100)?'#fbbf24':'#34d399'}">${Number.isFinite(d)?fmt(d)+' م':'—'}</b></td>
          <td style="font-family:'Poppins'">${r.geo?.accuracy?'±'+r.geo.accuracy+'م':'—'}</td>
          <td><span class="gh-pill ${r.status==='inside'?'jade':r.status==='outside'?'rose':'amber'}">${ico} ${label}</span></td>
          <td>${r.geo?.lat?`<a class="gh-btn gh2 sm" href="${geo.mapLink(r.geo.lat,r.geo.lng)}" target="_blank" rel="noopener">🗺️</a>`:''}</td></tr>`; }).join('')}</tbody></table></div>`
      :'<div class="gh-card gh-empty"><i>🎉</i>مفيش سجلات بالفلاتر دي</div>'}
  </div>`;
  body.querySelector('#ghFrom').onchange=e=>{ state.from=e.target.value; re(); };
  body.querySelector('#ghTo').onchange=e=>{ state.to=e.target.value; re(); };
  body.querySelector('#ghGroup').onchange=e=>{ state.group=e.target.value; re(); };
  body.querySelector('#ghStatus').onchange=e=>{ state.status=e.target.value; re(); };
  body.querySelector('[data-csv]').onclick=()=>{
    const out=[['الطالب','الكود','المجموعة','السنتر','التاريخ','المسافة','الدقة','نصف القطر','الحالة']];
    for(const r of rows) out.push([r.student?.name||'',r.student?.code||'',r.group?.name||'',r.group?.center||'',r.date||'',r.geo?.distance??'',r.geo?.accuracy??'',r.geo?.radiusM??'',(geo.STATUS_AR[r.status]||[,r.status])[1]]);
    const csv='\uFEFF'+out.map(x=>x.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\n');
    const u=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a'); a.href=u; a.download='geo-checkins.csv'; a.click();
    setTimeout(()=>URL.revokeObjectURL(u),1400); toast.success('اتنزّل ⬇️');
  };
}
export default mountGeoHub;