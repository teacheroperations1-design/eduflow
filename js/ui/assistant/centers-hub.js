// Centers hub — 3 tabs: centers & shares · geofence map (admin edits, staff views) · outside watch.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML, paintAvatars } from '../components/people.js';
import * as centers from '../../domain/centers.js';
import * as geo from '../../domain/geo.js';
import { groupsInScope } from '../../domain/assignments.js';
import { countAll, reveal, bag } from '../components/motion.js';

const CSS = `
.cz{--a:#8b8bf7;--b:#a5a5ff;--ok:#34d17f;--wn:#fbbf24;--bd:#f87171;display:flex;flex-direction:column;gap:15px;font-family:var(--font-ar,'Cairo',sans-serif)}
.cz *{box-sizing:border-box}
.cz-tabs{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}
.cz-tabs::-webkit-scrollbar{display:none}
.cz-tab{flex:none;padding:10px 17px;border-radius:99px;border:1px solid rgba(148,163,184,.2);background:rgba(10,15,32,.6);color:#c3cddf;font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap;transition:.16s}
.cz-tab:hover{border-color:rgba(165,165,255,.5);color:var(--b)}
.cz-tab.on{background:linear-gradient(135deg,var(--a),#6d6df2);color:#fff;border-color:transparent;box-shadow:0 6px 18px rgba(109,109,242,.32)}
.cz-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr));gap:14px;align-items:start}
.cz-card{background:linear-gradient(135deg,rgba(30,41,59,.6),rgba(15,23,42,.5));border:1px solid rgba(123,123,243,.16);border-radius:17px;padding:17px;display:flex;flex-direction:column;gap:12px;backdrop-filter:blur(10px);transition:transform .2s,box-shadow .2s;position:relative;overflow:hidden}
.cz-card:hover{transform:translateY(-3px);box-shadow:0 16px 36px rgba(2,6,23,.3)}
.cz-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--a),var(--b))}
.cz-card.geo-on::before{background:linear-gradient(180deg,#34d17f,#16a34a)}
.cz-card.geo-off::before{background:linear-gradient(180deg,#94a3b8,#64748b)}
.cz-ch{display:flex;align-items:flex-start;gap:9px;flex-wrap:wrap}
.cz-ch b{flex:1;min-width:130px;font-size:15px;font-weight:900;line-height:1.4}
.cz-pill{font-size:9.5px;font-weight:800;padding:4px 10px;border-radius:99px;background:rgba(123,123,243,.16);color:var(--b);white-space:nowrap}
.cz-pill.ok{background:rgba(52,209,127,.16);color:var(--ok)}
.cz-pill.wn{background:rgba(251,191,36,.16);color:var(--wn)}
.cz-pill.bd{background:rgba(248,113,113,.16);color:var(--bd)}
.cz-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px dashed rgba(148,163,184,.16);font-size:12px;flex-wrap:wrap}
.cz-line:last-child{border:none}
.cz-line span{color:#8f9cb8;font-weight:700}
.cz-line b{font-family:var(--font-en,'Poppins',monospace);font-weight:800}
.cz-note{border-radius:12px;padding:11px 14px;font-size:11.5px;line-height:1.85;background:rgba(59,130,246,.09);border:1px solid rgba(59,130,246,.28);color:#c3cddf}
.cz-note.wn{background:rgba(251,191,36,.1);border-color:rgba(251,191,36,.32)}
.cz-note.ok{background:rgba(52,209,127,.1);border-color:rgba(52,209,127,.32)}
.cz-note.bd{background:rgba(248,113,113,.09);border-color:rgba(248,113,113,.32)}
.cz-bar{display:flex;align-items:center;gap:9px;flex-wrap:wrap;background:rgba(10,15,32,.5);border:1px solid rgba(123,123,243,.16);border-radius:14px;padding:12px 14px}
.cz-bar input,.cz-bar select{padding:9px 12px;border-radius:11px;border:1px solid rgba(148,163,184,.2);background:rgba(10,15,32,.6);color:#f1f5f9;font-family:inherit;font-size:12.5px;font-weight:700}
.cz-bar input:focus,.cz-bar select:focus{outline:none;border-color:var(--a);box-shadow:0 0 0 3px rgba(123,123,243,.15)}
.cz-map{height:340px;border-radius:15px;overflow:hidden;border:1px solid rgba(123,123,243,.24);background:rgba(10,15,32,.6);position:relative}
.cz-map .leaflet-container{height:100%;width:100%;background:#0f172a}
.cz-maphint{position:absolute;inset:0;display:grid;place-items:center;color:#8f9cb8;font-size:13px;text-align:center;padding:20px;z-index:1}
.cz-coords{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.cz-tbl{border:1px solid rgba(123,123,243,.16);border-radius:14px;overflow:auto;max-height:56vh;background:rgba(10,15,32,.5);scrollbar-width:thin;scrollbar-color:#7b7bf3 rgba(123,123,243,.08)}
.cz-tbl::-webkit-scrollbar{width:9px;height:9px}
.cz-tbl::-webkit-scrollbar-track{background:rgba(123,123,243,.07);border-radius:99px}
.cz-tbl::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#7b7bf3,#a5a5ff);border-radius:99px}
.cz-tbl table{width:100%;border-collapse:collapse;font-size:12px}
.cz-tbl th{background:linear-gradient(180deg,rgba(123,123,243,.2),rgba(123,123,243,.1));padding:11px 10px;text-align:start;font-size:10px;font-weight:800;position:sticky;top:0;z-index:2;white-space:nowrap}
.cz-tbl td{padding:10px;border-top:1px solid rgba(148,163,184,.1)}
.cz-tbl tr:hover td{background:rgba(123,123,243,.05)}
.cz-tbl tr.bad td{background:rgba(248,113,113,.05)}
.cz-p{display:flex;align-items:center;gap:9px}
.cz-p b{display:block;font-size:12.5px}
.cz-p small{display:block;font-size:10px;color:#8f9cb8;font-family:var(--font-en,'Poppins',monospace)}
.cz-empty{text-align:center;padding:34px;color:#8f9cb8;font-size:13px}
.cz-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}
.cz-k{background:rgba(10,15,32,.55);border:1px solid rgba(148,163,184,.14);border-radius:14px;padding:14px 11px;text-align:center}
.cz-k i{font-style:normal;font-size:19px;display:block}
.cz-k b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:24px;font-weight:800;color:var(--b);margin-top:3px}
.cz-k.ok b{color:var(--ok)}.cz-k.wn b{color:var(--wn)}.cz-k.bd b{color:var(--bd)}
.cz-k span{display:block;font-size:10px;color:#8f9cb8;font-weight:700;margin-top:3px}
@media (max-width:640px){.cz-grid{grid-template-columns:1fr}.cz-map{height:260px}.cz-tbl{max-height:none}
 .cz-tbl table,.cz-tbl thead,.cz-tbl tbody,.cz-tbl tr,.cz-tbl td{display:block;width:100%}
 .cz-tbl thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
 .cz-tbl tr{border:1px solid rgba(123,123,243,.16);border-radius:12px;padding:11px;margin-bottom:9px}
 .cz-tbl td{border:none!important;padding:5px 0!important;display:flex;justify-content:space-between;gap:10px}
 .cz-tbl td[data-th]::before{content:attr(data-th);font-size:10px;font-weight:800;color:#8f9cb8;flex:none}}
`;
function css(){ if(document.getElementById('czCss')) return; const s = document.createElement('style'); s.id = 'czCss'; s.textContent = CSS; document.head.appendChild(s); }
const state = { tab: 'list', from: '', to: '', group: '', status: 'outside' };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
let fx = bag(), leaflet = null;

async function loadLeaflet(){
  if(leaflet) return leaflet;
  if(!document.getElementById('lfCss')){
    const l = document.createElement('link'); l.id = 'lfCss'; l.rel = 'stylesheet';
    l.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(l);
  }
  await new Promise((res, rej) => {
    if(window.L) return res();
    const s = document.createElement('script');
    s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    s.onload = res; s.onerror = () => rej(new Error('الخريطة مش متاحة — استخدم الإحداثيات اليدوية'));
    document.head.appendChild(s);
  });
  leaflet = window.L;
  return leaflet;
}
export async function mountCentersHub(el, opts = {}){
  css(); fx.dispose(); fx = bag();
  const me = auth.getCurrentUser();
  const isAdmin = me?.role === 'admin';
  if(!state.from){ state.from = daysAgo(7); state.to = today(); }
  const tabs = [['list', '🏢 السناتر والأسعار'], ['geo', isAdmin ? '📍 تحديد المواقع' : '📍 مواقع السناتر'], ['watch', '⚠️ حضور من برّه']];
  el.innerHTML = `<div class="cz">
    <div class="pg-head"><div><h2>🏢 السناتر والمواقع</h2><p class="pg-sub">${isAdmin ? 'إعدادات السناتر والأسعار والموقع الجغرافي' : 'الأسعار والمواقع للاطلاع — وتحديد الموقع للأدمن'}</p></div>
      ${isAdmin ? '<div class="hub-row-actions"><button class="btn btn-primary btn-sm" data-new-center>➕ سنتر جديد</button><button class="btn btn-ghost btn-sm" data-default-shares>🎯 طبّق الافتراضي</button></div>' : ''}</div>
    <div class="cz-tabs">${tabs.map(([k, l]) => `<button class="cz-tab ${state.tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="czBody"></div></div>`;
  const re = () => mountCentersHub(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; re(); });
  el.querySelector('[data-new-center]')?.addEventListener('click', () => centerModal(null, re));
  el.querySelector('[data-default-shares]')?.addEventListener('click', () => {
    const n = centers.applyDefaultShares();
    toast[n ? 'success' : 'info'](n ? 'اتظبّط ' + n + ' سنتر ✅' : 'كل السناتر مسعّرة');
    re();
  });
  const body = el.querySelector('#czBody');
  if(state.tab === 'list') listTab(body, isAdmin, re);
  else if(state.tab === 'geo') await geoTab(body, isAdmin, re);
  else watchTab(body, me, re);
  fx.add(countAll(body)); fx.add(reveal(body));
  paintAvatars(body).catch(() => {});
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}
function listTab(body, isAdmin, re){
  const list = centers.listCenters();
  const groups = repo.list('groups');
  body.innerHTML = list.length ? `<div class="cz-grid">${list.map(c => {
    const gs = groups.filter(g => g.center === c.name);
    const g = centers.centerGeo(c);
    const students = new Set(); gs.forEach(x => (x.studentIds || []).forEach(i => students.add(i)));
    return `<article class="cz-card ${g.set && g.enabled ? 'geo-on' : 'geo-off'}">
      <div class="cz-ch"><b>${esc(c.name)}</b><span class="cz-pill ${c.active === false ? 'bd' : 'ok'}">${c.active === false ? 'موقوف' : 'نشط'}</span>
        ${g.set ? `<span class="cz-pill ${g.enabled ? 'ok' : ''}">📍 ${g.radiusM}م</span>` : '<span class="cz-pill">بدون موقع</span>'}</div>
      ${c.manager ? `<div class="cz-line"><span>المسؤول</span><b style="font-family:inherit">${esc(c.manager)}</b></div>` : ''}
      ${c.phone ? `<div class="cz-line"><span>الموبايل</span><b>${esc(c.phone)}</b></div>` : ''}
      ${c.address ? `<div class="cz-line"><span>العنوان</span><b style="font-family:inherit;font-size:11px">${esc(c.address)}</b></div>` : ''}
      <div class="cz-line"><span>مجموعات · طلاب</span><b>${gs.length} · ${students.size}</b></div>
      <div class="cz-line"><span>حق السنتر — ابتدائي</span><b>${centers.shareOf(c, 'ابتدائي')} ج</b></div>
      <div class="cz-line"><span>إعدادي</span><b>${centers.shareOf(c, 'إعدادي')} ج</b></div>
      <div class="cz-line"><span>ثانوي</span><b>${centers.shareOf(c, 'ثانوي')} ج</b></div>
      <div class="hub-row-actions">
        ${isAdmin ? `<button class="btn btn-primary btn-sm" data-edit-center="${esc(c.id)}">✏️ تعديل</button>
          <button class="btn btn-ghost btn-sm" data-geo-center="${esc(c.id)}">📍 الموقع</button>` : ''}
        ${c.phone ? `<a class="btn btn-ghost btn-sm" href="https://wa.me/${String(c.phone).replace(/\D/g, '').replace(/^0/, '2')}" target="_blank" rel="noopener">💬</a>` : ''}
        ${isAdmin && !gs.length ? `<button class="btn btn-danger btn-sm" data-del-center="${esc(c.id)}">🗑️</button>` : ''}
      </div></article>`;
  }).join('')}</div>` : '<div class="cz-card cz-empty">🏢 مفيش سناتر — ضيف واحد الأول</div>';
  body.querySelectorAll('[data-edit-center]').forEach(b => b.onclick = () => centerModal(b.dataset.editCenter, re));
  body.querySelectorAll('[data-geo-center]').forEach(b => b.onclick = () => geoModal(b.dataset.geoCenter, re));
  body.querySelectorAll('[data-del-center]').forEach(b => b.onclick = () => {
    const c = repo.get('centers', b.dataset.delCenter);
    openModal({ title: '🗑️ حذف ' + c.name, bodyHtml: modalNote('الحذف نهائي.'), submitLabel: 'حذف',
      onSubmit: (d, close) => { centers.removeCenter(c.id); close(true); toast.success('اتحذف'); re(); } });
  });
}
function centerModal(id, done){
  const c = id ? repo.get('centers', id) : null;
  openModal({ title: c ? '✏️ ' + c.name : '➕ سنتر جديد', wide: true, submitLabel: c ? 'حفظ' : 'إنشاء',
    bodyHtml: textField('اسم السنتر *', 'name', 'text', c?.name || '', true) +
      `<div class="rg-two">${textField('المسؤول', 'manager', 'text', c?.manager || '')}${textField('الموبايل', 'phone', 'tel', c?.phone || '')}</div>` +
      textField('العنوان', 'address', 'text', c?.address || '') +
      textField('رابط جروب واتساب', 'whatsappLink', 'url', c?.whatsappLink || '') +
      `<div class="rg-two">${textField('حق السنتر — ابتدائي', 's1', 'number', centers.shareOf(c || {}, 'ابتدائي'))}${textField('إعدادي', 's2', 'number', centers.shareOf(c || {}, 'إعدادي'))}</div>` +
      `<div class="rg-two">${textField('ثانوي', 's3', 'number', centers.shareOf(c || {}, 'ثانوي'))}${selectField('الحالة', 'active', [{ value: '1', label: 'نشط' }, { value: '0', label: 'موقوف' }], c?.active === false ? '0' : '1')}</div>` +
      textareaField('ملاحظات', 'notes', '', 2),
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      const g = k => R.querySelector('#f_' + k)?.value;
      centers.saveCenter({ id: c?.id, name: d.name, manager: d.manager, phone: d.phone, address: d.address,
        whatsappLink: d.whatsappLink, notes: R.querySelector('#f_notes')?.value || '',
        active: g('active') === '1', shareDefault: Number(g('s3')) || 30,
        shareByStage: { 'ابتدائي': Number(g('s1')) || 25, 'إعدادي': Number(g('s2')) || 25, 'ثانوي': Number(g('s3')) || 30 } });
      close(true); confetti(80); toast.success('اتحفظ ✅'); done?.();
    } });
}
async function geoTab(body, isAdmin, re){
  const cfg = centers.geoConfig();
  const list = centers.centersWithGeo();
  const withGeo = list.filter(x => x.geo.set).length;
  body.innerHTML = `<div class="cz">
    ${isAdmin ? `<div class="cz-card"><div class="cz-ch"><b>⚙️ إعداد الميزة</b>
      <span class="cz-pill ${cfg.enabled ? 'ok' : ''}">${cfg.enabled ? 'مفعّلة' : 'مقفولة'}</span></div>
      <div class="cz-note">لما تفعّلها، كل تشيك-إن بيتسجّل معاه المسافة من السنتر تلقائياً. <b>الطالب اللي يرفض إذن الموقع حضوره بيتسجّل عادي</b> — بس بيتعلّم «رفض الإذن» والأسست يشوفه.</div>
      <div class="rg-two">
        <div class="efx-field efx-check"><label for="czOn">تشغيل تسجيل الموقع</label><input id="czOn" type="checkbox" ${cfg.enabled ? 'checked' : ''}></div>
        ${textField('نصف القطر الافتراضي (متر)', 'radius', 'number', cfg.defaultRadius)}
      </div>
      ${textField('أقصى دقة مقبولة (متر) — أضعف من كده يتعلّم «دقة ضعيفة»', 'acc', 'number', cfg.maxAccuracyM)}
      <div class="hub-row-actions"><button class="btn btn-primary btn-sm" data-save-cfg>💾 حفظ الإعداد</button></div></div>` :
      `<div class="cz-note ${cfg.enabled ? 'ok' : 'wn'}">${cfg.enabled ? '✅ تسجيل الموقع مفعّل — نص Radius الافتراضي ' + cfg.defaultRadius + ' متر' : '⚪ الميزة مقفولة من الأدمن'}</div>`}
    <div class="cz-kpis">
      <div class="cz-k"><i>🏢</i><b>${list.length}</b><span>سنتر</span></div>
      <div class="cz-k ok"><i>📍</i><b>${withGeo}</b><span>بموقع محدد</span></div>
      <div class="cz-k ${list.length - withGeo ? 'wn' : 'ok'}"><i>⚪</i><b>${list.length - withGeo}</b><span>بدون موقع</span></div>
    </div>
    <div class="cz-grid">${list.map(x => `<article class="cz-card ${x.geo.set && x.geo.enabled ? 'geo-on' : 'geo-off'}">
      <div class="cz-ch"><b>${esc(x.center.name)}</b>
        <span class="cz-pill ${x.geo.set ? (x.geo.enabled ? 'ok' : 'wn') : ''}">${x.geo.set ? (x.geo.enabled ? '📍 مفعّل' : '⏸️ موقوف') : '⚪ بدون موقع'}</span></div>
      ${x.geo.set ? `<div class="cz-line"><span>الإحداثيات</span><b style="font-size:11px">${x.geo.lat.toFixed(6)}, ${x.geo.lng.toFixed(6)}</b></div>
        <div class="cz-line"><span>نصف القطر</span><b>${x.geo.radiusM} م</b></div>
        <div class="cz-line"><span>المساحة</span><b>${fmt(Math.round(Math.PI * x.geo.radiusM ** 2))} م²</b></div>` :
        '<div class="cz-note wn">لسه مش محدد — الحضور بيتسجّل بدون تحقق موقع.</div>'}
      <div class="hub-row-actions">
        ${isAdmin ? `<button class="btn btn-primary btn-sm" data-geo="${esc(x.center.id)}">📍 ${x.geo.set ? 'عدّل الموقع' : 'حدّد الموقع'}</button>` : ''}
        ${x.geo.set ? `<a class="btn btn-ghost btn-sm" href="${geo.mapLink(x.geo.lat, x.geo.lng)}" target="_blank" rel="noopener">🗺️ الخريطة</a>` : ''}
      </div></article>`).join('') || '<div class="cz-card cz-empty">مفيش سناتر</div>'}</div>
  </div>`;
  body.querySelector('[data-save-cfg]')?.addEventListener('click', () => {
    centers.saveGeoConfig({ enabled: body.querySelector('#czOn').checked,
      defaultRadius: Number(body.querySelector('#f_radius').value), maxAccuracyM: Number(body.querySelector('#f_acc').value) });
    toast.success('اتحفظ الإعداد ✅'); re();
  });
  body.querySelectorAll('[data-geo]').forEach(b => b.onclick = () => geoModal(b.dataset.geo, re));
}
/** Map picker — admin only. Click to place, drag to adjust, radius slider. */
function geoModal(centerId, done){
  const c = repo.get('centers', centerId);
  if(!c){ toast.error('السنتر مش موجود'); return; }
  const g = centers.centerGeo(c);
  const cfg = centers.geoConfig();
  let picked = g.set ? { lat: g.lat, lng: g.lng } : null;
  let radius = g.set ? g.radiusM : cfg.defaultRadius;
  let map = null, marker = null, circle = null;
  openModal({
    title: '📍 موقع ' + c.name, wide: true, submitLabel: '💾 حفظ الموقع',
    bodyHtml: `<div class="cz">
      <div class="cz-note">دوس على الخريطة لتحديد مكان السنتر، أو استخدم «موقعي الحالي» لو إنت واقف فيه. الدائرة هي مساحة السنتر — أي حضور جواها يتحسب «جوه».</div>
      <div class="cz-map" id="czMap"><div class="cz-maphint" id="czHint">⏳ بيحمّل الخريطة…</div></div>
      <div class="hub-row-actions">
        <button class="btn btn-ghost btn-sm" type="button" data-my-loc>📡 موقعي الحالي</button>
        <button class="btn btn-ghost btn-sm" type="button" data-clear-pin>🗑️ شيل التحديد</button>
      </div>
      <div class="cz-coords">
        ${textField('خط العرض (Lat)', 'lat', 'text', picked ? picked.lat.toFixed(6) : '')}
        ${textField('خط الطول (Lng)', 'lng', 'text', picked ? picked.lng.toFixed(6) : '')}
        ${textField('نصف القطر (متر)', 'r', 'number', radius)}
      </div>
      <div class="efx-field efx-check"><label for="czGeoOn">تفعيل التحقق لهذا السنتر</label><input id="czGeoOn" type="checkbox" ${g.set ? (g.enabled ? 'checked' : '') : 'checked'}></div>
      <div class="cz-note" id="czArea">المساحة: ${fmt(Math.round(Math.PI * radius ** 2))} م²</div>
      ${g.set ? '<div class="hub-row-actions"><button class="btn btn-danger btn-sm" type="button" data-del-geo>🗑️ امسح موقع السنتر</button></div>' : ''}
    </div>`,
    onOpen: async R => {
      const latI = R.querySelector('#f_lat'), lngI = R.querySelector('#f_lng'), rI = R.querySelector('#f_r');
      const area = R.querySelector('#czArea');
      const syncInputs = () => {
        if(picked){ latI.value = picked.lat.toFixed(6); lngI.value = picked.lng.toFixed(6); }
        else { latI.value = ''; lngI.value = ''; }
        rI.value = radius;
        area.textContent = 'المساحة: ' + fmt(Math.round(Math.PI * radius ** 2)) + ' م²';
        if(circle) circle.setRadius(radius);
        if(marker && picked) marker.setLatLng([picked.lat, picked.lng]);
      };
      const place = (lat, lng) => {
        picked = { lat, lng };
        if(map){
          if(!marker){
            marker = leaflet.marker([lat, lng], { draggable: true }).addTo(map);
            marker.on('dragend', () => { const p = marker.getLatLng(); picked = { lat: p.lat, lng: p.lng }; syncInputs(); });
          }
          if(!circle) circle = leaflet.circle([lat, lng], { radius, color: '#7b7bf3', fillColor: '#7b7bf3', fillOpacity: .18, weight: 2 }).addTo(map);
          circle.setLatLng([lat, lng]);
          map.setView([lat, lng], Math.max(map.getZoom(), 17));
        }
        syncInputs();
      };
      try {
        const L = await loadLeaflet();
        R.querySelector('#czHint')?.remove();
        const start = picked || { lat: 30.0444, lng: 31.2357 };
        map = L.map(R.querySelector('#czMap'), { zoomControl: true }).setView([start.lat, start.lng], picked ? 17 : 12);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
        map.on('click', e => place(e.latlng.lat, e.latlng.lng));
        if(picked) place(picked.lat, picked.lng);
        setTimeout(() => map.invalidateSize(), 220);
      } catch(e){
        const h = R.querySelector('#czHint');
        if(h) h.innerHTML = '🗺️ الخريطة مش متاحة (محتاج نت أول مرة).<br>اكتب الإحداثيات يدوي تحت — أو خدها من Google Maps.';
      }
      R.querySelector('[data-my-loc]').onclick = async () => {
        try { const p = await geo.getPosition({ timeout: 12000 }); place(p.lat, p.lng); toast.success('اتحدد موقعك — دقة ' + p.accuracy + 'م'); }
        catch(e){ toast.error(e.message); }
      };
      R.querySelector('[data-clear-pin]').onclick = () => {
        picked = null;
        if(marker){ map.removeLayer(marker); marker = null; }
        if(circle){ map.removeLayer(circle); circle = null; }
        syncInputs();
      };
      const manual = () => {
        const la = Number(latI.value), ln = Number(lngI.value);
        if(Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180 && (la || ln)) place(la, ln);
      };
      latI.onchange = manual; lngI.onchange = manual;
      rI.oninput = () => { radius = Math.min(2000, Math.max(30, Number(rI.value) || cfg.defaultRadius)); syncInputs(); };
      R.querySelector('[data-del-geo]')?.addEventListener('click', () => {
        centers.clearCenterGeo(c.id); toast.info('اتمسح الموقع');
        R.closest('.efx-backdrop')?.querySelector('.efx-x')?.click(); done?.();
      });
    },
    onSubmit: (d, close, R) => {
      const la = Number(R.querySelector('#f_lat').value), ln = Number(R.querySelector('#f_lng').value);
      if(!Number.isFinite(la) || !Number.isFinite(ln) || (!la && !ln)) throw new Error('حدّد الموقع من الخريطة أو اكتب الإحداثيات');
      centers.setCenterGeo(c.id, { lat: la, lng: ln, radiusM: Number(R.querySelector('#f_r').value), enabled: R.querySelector('#czGeoOn').checked });
      close(true); confetti(90); toast.success('اتحفظ موقع ' + c.name + ' ✅'); done?.();
    } });
}
function watchTab(body, me, re){
  const isAdmin = me?.role === 'admin';
  const myGroups = groupsInScope(me);
  const gids = new Set(myGroups.map(g => g.id));
  const stats = geo.geoStats({ from: state.from, to: state.to, groupId: state.group || null });
  let rows = geo.checkInsWithGeo({ from: state.from, to: state.to, groupId: state.group || null, status: state.status === 'all' ? null : state.status });
  if(!isAdmin) rows = rows.filter(r => gids.has(r.groupId));
  const rep = geo.repeatOutside({ days: 30, min: 2 }).filter(e => isAdmin || rows.some(r => r.studentId === e.student?.id));
  const cfg = centers.geoConfig();
  body.innerHTML = `<div class="cz">
    ${!cfg.enabled ? '<div class="cz-note wn">⚪ تسجيل الموقع مقفول من الأدمن — مفيش بيانات موقع جديدة. اللي اتسجّل قبل كده ظاهر تحت.</div>' : ''}
    ${isAdmin ? '<div class="cz-note">🛡️ إنت شايف أرقام وإحصائيات. قرار «الحضور من برّه مقبول ولا لأ» من الأسست المسؤول عن المجموعة.</div>' : ''}
    <div class="cz-bar">
      <input type="date" id="czFrom" value="${state.from}">
      <input type="date" id="czTo" value="${state.to}">
      <select id="czGroup"><option value="">كل المجموعات</option>${myGroups.map(g => `<option value="${esc(g.id)}" ${state.group === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>
      <select id="czStatus">
        <option value="outside" ${state.status === 'outside' ? 'selected' : ''}>⚠️ من برّه</option>
        <option value="fuzzy" ${state.status === 'fuzzy' ? 'selected' : ''}>🌫️ دقة ضعيفة</option>
        <option value="denied" ${state.status === 'denied' ? 'selected' : ''}>🚫 رفض الإذن</option>
        <option value="inside" ${state.status === 'inside' ? 'selected' : ''}>✅ جوه</option>
        <option value="all" ${state.status === 'all' ? 'selected' : ''}>الكل</option>
      </select>
      <button class="btn btn-ghost btn-sm" data-csv>⬇️ CSV</button>
    </div>
    <div class="cz-kpis">
      <div class="cz-k"><i>📸</i><b>${fmt(stats.total)}</b><span>تشيك-إن</span></div>
      <div class="cz-k ok"><i>✅</i><b>${fmt(stats.inside)}</b><span>جوه السنتر</span></div>
      <div class="cz-k ${stats.outside ? 'bd' : 'ok'}"><i>⚠️</i><b>${fmt(stats.outside)}</b><span>من برّه</span></div>
      <div class="cz-k ${stats.far ? 'bd' : ''}"><i>🚨</i><b>${fmt(stats.far)}</b><span>أبعد من 500م</span></div>
      <div class="cz-k wn"><i>🌫️</i><b>${fmt(stats.fuzzy)}</b><span>دقة ضعيفة</span></div>
      <div class="cz-k"><i>🚫</i><b>${fmt(stats.denied)}</b><span>رفض الإذن</span></div>
    </div>
    ${rep.length ? `<div class="cz-card"><div class="cz-ch"><b>🔁 تكرار الحضور من برّه (30 يوم)</b><span class="cz-pill bd">${rep.length}</span></div>
      ${rep.slice(0, 12).map(e => `<div class="cz-line"><span>${esc(e.student?.name || '—')}</span><b>${e.count} مرة · أبعد ${fmt(e.maxDistance)}م</b></div>`).join('')}</div>` : ''}
    ${rows.length ? `<div class="cz-tbl"><table><thead><tr><th>الطالب</th><th>المجموعة</th><th>السنتر</th><th>التاريخ</th><th>المسافة</th><th>الدقة</th><th>الحالة</th><th></th></tr></thead>
      <tbody>${rows.slice(0, 200).map(r => {
        const [ico, label] = geo.STATUS_AR[r.status] || ['⚪', r.status];
        const d = r.geo?.distance;
        return `<tr class="${r.status === 'outside' ? 'bad' : ''}">
          <td data-th="الطالب"><div class="cz-p">${avatarHTML(r.student || {}, { size: 32 })}<div><b>${esc(r.student?.name || '—')}</b><small>${esc(r.student?.code || '')}</small></div></div></td>
          <td data-th="المجموعة">${esc(r.group?.name || '—')}</td>
          <td data-th="السنتر">${esc(r.group?.center || '—')}</td>
          <td data-th="التاريخ"><span style="font-family:var(--font-en)">${esc(r.date || '')}</span></td>
          <td data-th="المسافة"><b style="font-family:var(--font-en);color:${d > 500 ? '#f87171' : d > (r.geo?.radiusM || 100) ? '#fbbf24' : '#34d17f'}">${Number.isFinite(d) ? fmt(d) + ' م' : '—'}</b></td>
          <td data-th="الدقة"><span style="font-family:var(--font-en)">${r.geo?.accuracy ? '±' + r.geo.accuracy + 'م' : '—'}</span></td>
          <td data-th="الحالة"><span class="cz-pill ${r.status === 'inside' ? 'ok' : r.status === 'outside' ? 'bd' : 'wn'}">${ico} ${label}</span></td>
          <td data-th="">${r.geo?.lat ? `<a class="btn btn-ghost btn-sm" href="${geo.mapLink(r.geo.lat, r.geo.lng)}" target="_blank" rel="noopener">🗺️</a>` : ''}</td></tr>`;
      }).join('')}</tbody></table></div>`
      : '<div class="cz-card cz-empty">🎉 مفيش سجلات بالفلاتر دي</div>'}
  </div>`;
  body.querySelector('#czFrom').onchange = e => { state.from = e.target.value; re(); };
  body.querySelector('#czTo').onchange = e => { state.to = e.target.value; re(); };
  body.querySelector('#czGroup').onchange = e => { state.group = e.target.value; re(); };
  body.querySelector('#czStatus').onchange = e => { state.status = e.target.value; re(); };
  body.querySelector('[data-csv]').onclick = () => {
    const out = [['الطالب','الكود','المجموعة','السنتر','التاريخ','المسافة (م)','الدقة (م)','نصف القطر','الحالة']];
    for(const r of rows) out.push([r.student?.name || '', r.student?.code || '', r.group?.name || '', r.group?.center || '', r.date || '', r.geo?.distance ?? '', r.geo?.accuracy ?? '', r.geo?.radiusM ?? '', (geo.STATUS_AR[r.status] || [, r.status])[1]]);
    const csv = '\uFEFF' + out.map(x => x.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
    const u = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = u; a.download = 'geo-checkins.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1200); toast.success('اتنزّل ⬇️');
  };
}
export default mountCentersHub;