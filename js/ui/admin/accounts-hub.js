// Staff accounts desk — employees ONLY (admin / assistant / teacher / parent).
// Students live in سجل الطلاب. Full edit drawer: identity, credentials, photo, role, delete.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { openModal, textField, selectField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML, paintAvatars, openPhotoManager } from '../components/people.js';
import { ROLE_LABELS } from '../../core/roles.js';
import { personImage, initialAvatar, saveImage, removeImage } from '../../core/images.js';

const STAFF_ROLES = ['admin', 'assistant', 'teacher', 'parent'];
const CSS = `
.ac{--a:#8b8bf7;--b:#a5a5ff;--ok:#34d17f;--wn:#fbbf24;--bd:#f87171;display:flex;flex-direction:column;gap:15px;font-family:var(--font-ar,'Cairo',sans-serif)}
.ac *{box-sizing:border-box}
.ac-bar{display:flex;align-items:center;gap:9px;flex-wrap:wrap;background:linear-gradient(135deg,rgba(30,41,59,.6),rgba(15,23,42,.5));border:1px solid rgba(123,123,243,.16);border-radius:16px;padding:13px 15px;backdrop-filter:blur(10px)}
.ac-bar input,.ac-bar select{padding:10px 13px;border-radius:11px;border:1px solid rgba(148,163,184,.2);background:rgba(10,15,32,.6);color:var(--text,#f1f5f9);font-family:inherit;font-size:13px;font-weight:700;transition:.16s}
.ac-bar input:focus,.ac-bar select:focus{outline:none;border-color:var(--a);box-shadow:0 0 0 3px rgba(123,123,243,.15)}
.ac-bar input{flex:2;min-width:190px}
.ac-bar select{flex:1;min-width:130px;max-width:190px}
.ac-tbl{border:1px solid rgba(123,123,243,.16);border-radius:16px;overflow:auto;max-height:64vh;background:rgba(10,15,32,.5);scrollbar-width:thin;scrollbar-color:#7b7bf3 rgba(123,123,243,.08)}
.ac-tbl::-webkit-scrollbar{width:10px;height:10px}
.ac-tbl::-webkit-scrollbar-track{background:rgba(123,123,243,.07);border-radius:99px}
.ac-tbl::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#7b7bf3,#a5a5ff);border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.ac-tbl table{width:100%;border-collapse:collapse;font-size:12.5px}
.ac-tbl th{background:linear-gradient(180deg,rgba(123,123,243,.22),rgba(123,123,243,.1));padding:12px 10px;text-align:start;font-size:10.5px;font-weight:800;position:sticky;top:0;z-index:2;white-space:nowrap}
.ac-tbl td{padding:11px 10px;border-top:1px solid rgba(148,163,184,.1);vertical-align:middle}
.ac-tbl tbody tr:hover td{background:rgba(123,123,243,.06)}
.ac-tbl tr.off td{opacity:.5}
.ac-p{display:flex;align-items:center;gap:10px;min-width:0}
.ac-p b{display:block;font-size:13px;line-height:1.4;font-weight:800}
.ac-p small{display:block;font-size:10px;color:#8f9cb8;font-family:var(--font-en,'Poppins',monospace);margin-top:1px}
.ac-pill{font-size:9.5px;font-weight:800;padding:4px 10px;border-radius:99px;background:rgba(123,123,243,.16);color:var(--b);white-space:nowrap;display:inline-block}
.ac-pill.ok{background:rgba(52,209,127,.16);color:var(--ok)}
.ac-pill.bd{background:rgba(248,113,113,.16);color:var(--bd)}
.ac-pill.wn{background:rgba(251,191,36,.16);color:var(--wn)}
.ac-empty{text-align:center;padding:38px;color:#8f9cb8;font-size:13px}
.ae-hero{display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:17px;border-radius:18px;background:linear-gradient(135deg,rgba(123,123,243,.22),rgba(34,211,238,.08));border:1px solid rgba(123,123,243,.34);margin-bottom:15px;position:relative;overflow:hidden}
.ae-hero img{width:80px;height:80px;border-radius:50%;object-fit:cover;flex:none;border:3px solid rgba(255,255,255,.4);cursor:pointer;transition:transform .2s;box-shadow:0 8px 22px rgba(2,6,23,.35)}
.ae-hero img:hover{transform:scale(1.07)}
.ae-hm{flex:1;min-width:170px}
.ae-hm b{display:block;font-size:19px;font-weight:900;line-height:1.3}
.ae-hm small{display:block;font-size:11.5px;color:#c3cddf;margin-top:4px;font-family:var(--font-en,'Poppins',monospace)}
.ae-tabs{display:flex;gap:6px;overflow-x:auto;padding-bottom:5px;margin-bottom:14px;scrollbar-width:none}
.ae-tabs::-webkit-scrollbar{display:none}
.ae-tab{flex:none;padding:9px 16px;border-radius:99px;border:1px solid rgba(148,163,184,.2);background:rgba(10,15,32,.6);color:#c3cddf;font-family:inherit;font-size:11.5px;font-weight:800;cursor:pointer;white-space:nowrap;transition:.16s}
.ae-tab.on{background:linear-gradient(135deg,var(--a),#6d6df2);color:#fff;border-color:transparent;box-shadow:0 6px 18px rgba(109,109,242,.32)}
.ae-card{background:rgba(10,15,32,.55);border:1px solid rgba(148,163,184,.14);border-radius:15px;padding:15px;display:flex;flex-direction:column;gap:12px;margin-bottom:12px}
.ae-card.danger{border-color:rgba(248,113,113,.35);background:rgba(239,68,68,.05)}
.ae-ch{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.ae-ch b{flex:1;min-width:120px;font-size:13.5px;font-weight:900}
.ae-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px dashed rgba(148,163,184,.16);font-size:12px;flex-wrap:wrap}
.ae-line:last-child{border:none}
.ae-line span{color:#8f9cb8;font-weight:700}
.ae-line b{font-family:var(--font-en,'Poppins',monospace);font-weight:800}
.ae-pw{font-family:var(--font-en,'Poppins',monospace);font-size:18px;font-weight:800;background:rgba(251,191,36,.12);border:1px dashed rgba(251,191,36,.45);color:var(--wn);padding:10px 18px;border-radius:12px;display:inline-block;letter-spacing:2px}
.ae-note{border-radius:12px;padding:11px 14px;font-size:11.5px;line-height:1.85;background:rgba(59,130,246,.09);border:1px solid rgba(59,130,246,.28);color:#c3cddf}
.ae-note.wn{background:rgba(251,191,36,.1);border-color:rgba(251,191,36,.32)}
.ae-note.ok{background:rgba(52,209,127,.1);border-color:rgba(52,209,127,.32)}
.ae-note.bd{background:rgba(248,113,113,.09);border-color:rgba(248,113,113,.32)}
.ae-photo{display:flex;gap:15px;align-items:center;flex-wrap:wrap}
.ae-photo img{width:82px;height:82px;border-radius:50%;object-fit:cover;flex:none;border:3px solid rgba(123,123,243,.45)}
.ae-photo .pa{flex:1;min-width:170px;display:flex;gap:7px;flex-wrap:wrap}
@media (max-width:640px){.ac-bar input,.ac-bar select{flex:1 1 100%;max-width:100%}.ac-tbl{max-height:none}
 .ac-tbl table,.ac-tbl thead,.ac-tbl tbody,.ac-tbl tr,.ac-tbl td{display:block;width:100%}
 .ac-tbl thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
 .ac-tbl tr{border:1px solid rgba(123,123,243,.16);border-radius:14px;padding:12px;margin-bottom:10px;background:rgba(10,15,32,.4)}
 .ac-tbl td{border:none!important;padding:6px 0!important;display:flex;justify-content:space-between;gap:10px;align-items:center}
 .ac-tbl td[data-th]::before{content:attr(data-th);font-size:10px;font-weight:800;color:#8f9cb8;flex:none}
 .ae-hero img{width:62px;height:62px}}
`;
function css(){ if(document.getElementById('acCss')) return; const s=document.createElement('style'); s.id='acCss'; s.textContent=CSS; document.head.appendChild(s); }
const st = { q:'', role:'', status:'' };
const norm = s => String(s??'').toLowerCase().replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,' ').trim();
const fdate = t => t ? new Date(t).toLocaleString('ar-EG',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}) : '—';
const PREFIX = { teacher:'TCH-', assistant:'AST-', parent:'PAR-', admin:'ADM-' };
const nextCode = p => { let m=0; repo.list('users').forEach(x=>{ const r=String(x.code||'').match(new RegExp('^'+p+'(\\d+)$')); if(r) m=Math.max(m,+r[1]); }); return p+String(m+1).padStart(4,'0'); };
const staff = () => repo.list('users').filter(u => STAFF_ROLES.includes(u.role));

export async function mountAccountsHub(el, opts = {}){
  css();
  const me = auth.getCurrentUser();
  let users = staff();
  if(st.role) users = users.filter(u=>u.role===st.role);
  if(st.status==='off') users = users.filter(u=>u.active===false);
  if(st.status==='nopw') users = users.filter(u=>!u.password);
  if(st.status==='nophoto') users = users.filter(u=>!u.photoUrl && !u.photoLocal);
  if(st.status==='unlinked') users = users.filter(u=>u.role==='assistant' && !u.teacherId);
  if(st.q){ const k=norm(st.q); users=users.filter(u=>norm(u.name).includes(k)||norm(u.code).includes(k)||String(u.phone||'').includes(st.q)||String(u.email||'').toLowerCase().includes(st.q.toLowerCase())); }
  users.sort((a,b)=>{ const r={admin:0,assistant:1,teacher:2,parent:3}; return (r[a.role]??9)-(r[b.role]??9)||String(a.name).localeCompare(String(b.name),'ar'); });
  const all = staff(), c = r => all.filter(u=>u.role===r).length;
  const unlinked = all.filter(u=>u.role==='assistant' && !u.teacherId).length;

  el.innerHTML = `<div class="ac">
    <div class="pg-head"><div><h2>👥 حسابات الموظفين</h2><p class="pg-sub">أدمن · أسست · أستاذ · ولي أمر — الطلاب في «سجل الطلاب»</p></div>
      <div class="hub-row-actions"><button class="btn btn-primary btn-sm" data-add-staff>➕ موظف جديد</button></div></div>
    <div class="kpi-grid">
      <div class="kpi"><span class="ico">👥</span><div class="v num">${all.length}</div><div class="l">كل الموظفين</div></div>
      <div class="kpi"><span class="ico">🛡️</span><div class="v num">${c('admin')}</div><div class="l">أدمن</div></div>
      <div class="kpi"><span class="ico">🧑‍💼</span><div class="v num">${c('assistant')}</div><div class="l">أسست</div></div>
      <div class="kpi"><span class="ico">🧑‍🏫</span><div class="v num">${c('teacher')}</div><div class="l">أستاذ</div></div>
      <div class="kpi"><span class="ico">👨‍👩‍👦</span><div class="v num">${c('parent')}</div><div class="l">ولي أمر</div></div>
      <div class="kpi ${unlinked?'is-warn':'is-ok'}"><span class="ico">🔗</span><div class="v num">${unlinked}</div><div class="l">أسست بدون أستاذ</div></div>
    </div>
    <div class="ac-bar">
      <input id="acQ" placeholder="🔎 اسم / كود / موبايل / إيميل…" value="${esc(st.q)}">
      <select id="acRole"><option value="">كل الأدوار</option>${STAFF_ROLES.map(r=>`<option value="${r}" ${st.role===r?'selected':''}>${ROLE_LABELS[r]||r}</option>`).join('')}</select>
      <select id="acStatus"><option value="">كل الحالات</option><option value="off" ${st.status==='off'?'selected':''}>موقوف</option><option value="nopw" ${st.status==='nopw'?'selected':''}>من غير باسورد</option><option value="nophoto" ${st.status==='nophoto'?'selected':''}>من غير صورة</option><option value="unlinked" ${st.status==='unlinked'?'selected':''}>أسست بدون أستاذ</option></select>
      <span class="ac-pill">${users.length} حساب</span>
    </div>
    ${users.length ? `<div class="ac-tbl"><table><thead><tr><th>الحساب</th><th>الدور</th><th>الكود</th><th>الموبايل</th><th>الباسورد</th><th>الحالة</th><th>إجراءات</th></tr></thead>
      <tbody>${users.map(u=>`<tr class="${u.active===false?'off':''}">
        <td data-th="الحساب"><div class="ac-p">${avatarHTML(u,{size:38})}<div><b>${esc(u.name)}</b><small>${esc(u.email||u.subject||'')}</small></div></div></td>
        <td data-th="الدور"><span class="ac-pill">${ROLE_LABELS[u.role]||u.role}</span>${u.role==='assistant'?`<div style="font-size:9.5px;color:${u.teacherId?'#8f9cb8':'#fbbf24'};margin-top:3px">${esc(repo.get('users',u.teacherId)?.name||'غير مربوط ⚠️')}</div>`:''}</td>
        <td data-th="الكود"><span style="font-family:var(--font-en)">${esc(u.code||'—')}</span></td>
        <td data-th="الموبايل"><span style="font-family:var(--font-en)">${esc(u.phone||'—')}</span></td>
        <td data-th="الباسورد">${u.password?'<span class="ac-pill ok">موجود</span>':'<span class="ac-pill bd">مفيش</span>'}</td>
        <td data-th="الحالة"><span class="ac-pill ${u.active===false?'bd':'ok'}">${u.active===false?'موقوف':'نشط'}</span></td>
        <td data-th="إجراءات"><div class="hub-row-actions">
          <button class="btn btn-primary btn-sm" data-ac-edit="${esc(u.id)}">✏️ تفاصيل</button>
          <button class="btn btn-ghost btn-sm" data-ac-photo="${esc(u.id)}" title="صورة">🖼️</button>
          ${u.id!==me.id?`<button class="btn btn-danger btn-sm" data-ac-del="${esc(u.id)}" title="حذف">🗑️</button>`:''}
        </div></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="ac-tbl"><div class="ac-empty">🔎 مفيش حسابات مطابقة</div>'}
  </div>`;

  const re = () => mountAccountsHub(el, opts);
  let t=0;
  el.querySelector('#acQ').oninput = e => { clearTimeout(t); const v=e.target.value,cp=e.target.selectionStart; t=setTimeout(()=>{ st.q=v; re(); const n=el.querySelector('#acQ'); if(n){n.focus();try{n.setSelectionRange(cp,cp);}catch{}} },220); };
  el.querySelector('#acRole').onchange = e => { st.role=e.target.value; re(); };
  el.querySelector('#acStatus').onchange = e => { st.status=e.target.value; re(); };
  el.querySelector('[data-add-staff]').onclick = () => createAccount('assistant', re);
  el.querySelectorAll('[data-ac-edit]').forEach(b=>b.onclick=()=>editDrawer(b.dataset.acEdit,re));
  el.querySelectorAll('[data-ac-photo]').forEach(b=>b.onclick=()=>openPhotoManager(repo.get('users',b.dataset.acPhoto),{onDone:re}));
  el.querySelectorAll('[data-ac-del]').forEach(b=>b.onclick=()=>deleteAccount(b.dataset.acDel,re));
  paintAvatars(el).catch(()=>{});
}
export function deleteAccount(id, done){
  css();
  const me = auth.getCurrentUser();
  const u = repo.get('users', id);
  if(!u){ toast.error('الحساب مش موجود'); return; }
  if(u.id === me.id){ toast.error('مش تقدر تحذف حسابك إنت'); return; }
  const owned = repo.list('groups').filter(g=>g.teacherId===id);
  const linked = repo.query('users', x=>x.teacherId===id && x.role==='assistant');
  const kids = u.role==='parent' ? repo.query('users', x=>x.parentId===id) : [];
  openModal({
    title:'🗑️ حذف '+u.name, wide:true, submitLabel:'🗑️ احذف نهائياً',
    bodyHtml: modalNote('الحذف <b>نهائي</b>. نسخة احتياطية بتتاخد الأول.') +
      `<div class="ae-card"><div class="ae-ch"><b>📊 اللي هيحصل</b></div>
        <div class="ae-line"><span>الحساب</span><b>${esc(u.name)} · ${ROLE_LABELS[u.role]||u.role}</b></div>
        ${owned.length?`<div class="ae-line"><span>مجموعات بيملكها (تفضل بدون أستاذ)</span><b>${owned.length}</b></div>`:''}
        ${linked.length?`<div class="ae-line"><span>أسستات مربوطة بيه (تتفك)</span><b>${linked.length}</b></div>`:''}
        ${kids.length?`<div class="ae-line"><span>طلاب مربوطين بيه (يتفكوا)</span><b>${kids.length}</b></div>`:''}</div>` +
      (u.role==='admin'?'<div class="ae-note bd">⚠️ ده حساب أدمن — تأكد إن فيه أدمن تاني.</div>':'') +
      textField('اكتب «حذف» للتأكيد','c','text','',true),
    onSubmit: async (d,close,R)=>{
      if(!validateRequired(R))return;
      if(d.c.trim()!=='حذف') throw new Error('اكتب «حذف» بالظبط');
      try { const m=await import('../../domain/system-health.js'); m.makeBackup('before-delete-'+id); } catch {}
      repo.remove('users', id);
      for(const g of owned) repo.set('groups', g.id, {...g, teacherId:null, updatedAt:Date.now()});
      for(const a of linked) repo.set('users', a.id, {...a, teacherId:null, updatedAt:Date.now()});
      for(const k of kids) repo.set('users', k.id, {...k, parentId:null});
      try { const im=await import('../../core/images.js'); await im.removeImage(u.role==='teacher'?'teacher':'staff', id); } catch {}
      try { auth.auditLog('account-delete', id, {role:u.role,name:u.name}); } catch {}
      EventBus.publish('users:changed',{deleted:id}); EventBus.publish('groups:changed',{});
      close(true); toast.success('اتحذف '+u.name+' 🗑️'); done?.();
    }});
}
export function createAccount(role, done){
  css();
  const teachers = repo.query('users', u=>u.role==='teacher');
  openModal({
    title:'🧑‍💼 موظف جديد', wide:true, submitLabel:'إنشاء ✅',
    bodyHtml: `<div class="rg-two">${textField('الاسم الكامل *','name','text','',true)}${selectField('الدور','role',STAFF_ROLES.map(r=>({value:r,label:ROLE_LABELS[r]||r})),role)}</div>
      <div class="rg-two">${textField('الموبايل','phone','tel','')}${textField('الباسورد *','password','text','',true)}</div>
      <div id="acRB"></div>
      <div class="ae-note">الكود بيتولّد تلقائياً. بعد الإنشاء هتفتحلك التفاصيل تضيف الصورة وباقي البيانات.</div>`,
    onOpen: R => {
      const rs=R.querySelector('#f_role'), bx=R.querySelector('#acRB');
      const paint=()=>{ const r=rs.value;
        if(r==='assistant') bx.innerHTML=selectField('مربوط بأنهي أستاذ؟','teacherId',teachers.map(t=>({value:t.id,label:t.name})),teachers[0]?.id||'')+
          selectField('المستوى','level',[{value:'admin',label:'إداري كامل'},{value:'academic',label:'أكاديمي بس'}],'admin')+textField('الإيميل','email','email','');
        else if(r==='teacher') bx.innerHTML=`<div class="rg-two">${textField('المادة','subject','text','')}${textField('الإيميل','email','email','')}</div>`+textField('نبذة','bio','text','');
        else bx.innerHTML=textField('الإيميل','email','email','');
      };
      rs.onchange=paint; paint();
    },
    onSubmit:(d,close,R)=>{
      if(!validateRequired(R))return;
      if(String(d.name).trim().split(/\s+/).filter(Boolean).length<2) throw new Error('اكتب الاسم كامل');
      if(String(d.password).length<4) throw new Error('الباسورد 4 أحرف على الأقل');
      const g=k=>R.querySelector('#f_'+k)?.value||'';
      const nid='u_'+Date.now()+'_'+Math.random().toString(36).slice(2,6);
      const doc={ id:nid, name:String(d.name).trim(), role:d.role, phone:String(d.phone||'').trim(), email:g('email').trim(),
        password:String(d.password), code:nextCode(PREFIX[d.role]||'USR-'), active:true, createdAt:Date.now(), devices:[] };
      if(d.role==='assistant'){ doc.teacherId=g('teacherId')||null; doc.assistantLevel=g('level')||'admin'; }
      if(d.role==='teacher'){ doc.subject=g('subject').trim(); doc.bio=g('bio').trim(); }
      repo.set('users',nid,doc);
      EventBus.publish('users:changed',{created:nid}); EventBus.publish('user:created',{id:nid});
      close(true); confetti(110); toast.success('اتعمل الحساب — '+doc.code+' ✅'); done?.();
      setTimeout(()=>editDrawer(nid,done),320);
    }});
}
export function editDrawer(id, done){
  css();
  const me = auth.getCurrentUser();
  const teachers = repo.query('users',u=>u.role==='teacher');
  let tab='identity';
  const render = R => {
    const u = repo.get('users', id);
    if(!u){ toast.error('الحساب مش موجود'); return; }
    const box = R.querySelector('.efx-body') || R;
    const tabs=[['identity','👤 البيانات'],['login','🔑 الدخول'],['photo','🖼️ الصورة'],['role','🎭 الدور'],['danger','⚙️ إجراءات']];
    box.innerHTML=`<div class="ac">
      <div class="ae-hero"><img id="aeAv" src="${initialAvatar(u.name,80)}" alt="" data-jump>
        <div class="ae-hm"><b>${esc(u.name)}</b><small>${esc(u.code||'—')} · ${ROLE_LABELS[u.role]||u.role}</small>
          <div style="margin-top:7px"><span class="ac-pill ${u.active===false?'bd':'ok'}">${u.active===false?'موقوف':'نشط'}</span></div></div></div>
      <div class="ae-tabs">${tabs.map(([k,l])=>`<button class="ae-tab ${tab===k?'on':''}" data-t="${k}">${l}</button>`).join('')}</div>
      <div id="aeBody"></div></div>`;
    personImage(u).then(s=>{const i=box.querySelector('#aeAv');if(i)i.src=s;}).catch(()=>{});
    box.querySelector('[data-jump]').onclick=()=>{tab='photo';render(R);};
    box.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{tab=b.dataset.t;render(R);});
    const body=box.querySelector('#aeBody');
    const save=(p,m)=>{ repo.set('users',id,{...repo.get('users',id),...p,updatedAt:Date.now()}); EventBus.publish('users:changed',{id}); toast.success(m||'اتحفظ ✅'); render(R); done?.(); };
    if(tab==='identity'){
      body.innerHTML=`<div class="ae-card"><div class="ae-ch"><b>👤 البيانات</b></div>
        <div class="rg-two">${textField('الاسم الكامل','name','text',u.name||'',true)}${textField('الكود','code','text',u.code||'')}</div>
        <div class="rg-two">${textField('الموبايل','phone','tel',u.phone||'')}${textField('الإيميل','email','email',u.email||'')}</div>
        ${u.role==='teacher'?`<div class="rg-two">${textField('المادة','subject','text',u.subject||'')}${textField('نبذة','bio','text',u.bio||'')}</div>`:''}
        <div class="hub-row-actions"><button class="btn btn-success btn-sm" data-sid>💾 حفظ</button></div></div>`;
      body.querySelector('[data-sid]').onclick=()=>{
        const g=k=>body.querySelector('#f_'+k)?.value;
        const name=(g('name')||'').trim(); if(name.length<3) throw new Error('اكتب الاسم كامل');
        const p={name,code:(g('code')||'').trim(),phone:(g('phone')||'').trim(),email:(g('email')||'').trim()};
        if(u.role==='teacher'){ p.subject=(g('subject')||'').trim(); p.bio=(g('bio')||'').trim(); }
        save(p);
      };
    } else if(tab==='login'){
      body.innerHTML=`<div class="ae-card"><div class="ae-ch"><b>🔑 بيانات الدخول</b></div>
        <div class="ae-line"><span>طريقة الدخول</span><b>${u.role==='parent'?'الموبايل + كود المتابعة':'الموبايل/الإيميل + الباسورد'}</b></div>
        <div class="ae-line"><span>الكود</span><b>${esc(u.code||'—')}</b></div>
        <div class="ae-line"><span>الموبايل</span><b>${esc(u.phone||'—')}</b></div>
        <div style="text-align:center;margin:14px 0"><div style="font-size:11px;color:#8f9cb8;margin-bottom:8px">الباسورد الحالي</div><span class="ae-pw">${esc(u.password||'مفيش')}</span></div>
        <div class="hub-row-actions"><button class="btn btn-ghost btn-sm" data-cp>📋 نسخ</button><button class="btn btn-warning btn-sm" data-gp>🎲 ولّد قوي</button></div>
        <div class="rg-two" style="margin-top:13px">${textField('باسورد جديد','np','text','')}${textField('تأكيد','np2','text','')}</div>
        <div class="hub-row-actions"><button class="btn btn-success btn-sm" data-sp>💾 غيّر الباسورد</button></div>
        <div class="ae-note">الباسورد الحالي مش بيتغيّر إلا لو كتبت جديد.</div></div>`;
      body.querySelector('[data-cp]').onclick=async()=>{try{await navigator.clipboard.writeText(u.password||'');toast.success('اتنسخ 📋');}catch{}};
      body.querySelector('[data-gp]').onclick=()=>{const p='Ef'+Math.random().toString(36).slice(2,7)+'#'+Math.floor(10+Math.random()*89);body.querySelector('#f_np').value=p;body.querySelector('#f_np2').value=p;toast.info('اتولّد — دوس حفظ');};
      body.querySelector('[data-sp]').onclick=()=>{const a=body.querySelector('#f_np').value.trim(),b=body.querySelector('#f_np2').value.trim();
        if(!a)throw new Error('اكتب الباسورد');if(a.length<4)throw new Error('4 أحرف على الأقل');if(a!==b)throw new Error('التأكيد مش مطابق');
        save({password:a},'اتغيّر الباسورد ✅');confetti(60);};
    } else if(tab==='photo'){
      const kind=u.role==='teacher'?'teacher':'staff';
      body.innerHTML=`<div class="ae-card"><div class="ae-ch"><b>🖼️ الصورة</b></div>
        <div class="ae-photo"><img id="aePrev" src="${initialAvatar(u.name,82)}" alt="">
          <div class="pa"><input type="file" id="aeFile" accept="image/*" hidden>
            <button class="btn btn-primary btn-sm" data-pick>📷 ارفع من الجهاز</button>
            <button class="btn btn-ghost btn-sm" data-link>🔗 رابط</button>
            <button class="btn btn-danger btn-sm" data-rm>🗑️ شيل</button></div></div>
        <div class="ae-note">الرفع بيضغط الصورة لـ320×320 (~25KB) ويخزنها على الجهاز ويزامنها مرة واحدة بس.</div>
        <div class="ae-note" id="aeMsg" style="display:none"></div></div>`;
      personImage(u).then(s=>{const i=body.querySelector('#aePrev');if(i)i.src=s;}).catch(()=>{});
      const msg=(t,tone='wn')=>{const n=body.querySelector('#aeMsg');n.style.display='';n.className='ae-note '+tone;n.textContent=t;};
      const file=body.querySelector('#aeFile');
      body.querySelector('[data-pick]').onclick=()=>file.click();
      file.onchange=async()=>{const f=file.files?.[0];if(!f)return;
        try{ msg('بيضغط ويرفع…','');
          const sv=await saveImage(kind,u.id,f,{max:320,quality:0.82});
          repo.set('users',u.id,{...repo.get('users',u.id),photoUrl:'',photoLocal:true,updatedAt:Date.now()});
          body.querySelector('#aePrev').src=sv.dataUrl;
          msg('اتحفظت '+Math.round(sv.bytes/1024)+'KB ✅','ok');
          EventBus.publish('users:changed',{id:u.id}); confetti(70); done?.();
        }catch(e){msg(e.message);}};
      body.querySelector('[data-link]').onclick=()=>openModal({title:'🔗 رابط صورة',bodyHtml:textField('الرابط','url','url',u.photoUrl||'',true),submitLabel:'حفظ',
        onSubmit:(d,close,RR)=>{if(!validateRequired(RR))return;if(!/^https?:\/\//i.test(d.url))throw new Error('لازم https://');removeImage(kind,u.id).catch(()=>{});save({photoUrl:d.url.trim(),photoLocal:false});close(true);}});
      body.querySelector('[data-rm]').onclick=async()=>{await removeImage(kind,u.id);save({photoUrl:'',photoLocal:false},'اتشالت');body.querySelector('#aePrev').src=initialAvatar(u.name,82);};
    } else if(tab==='role'){
      body.innerHTML=`<div class="ae-card"><div class="ae-ch"><b>🎭 الدور والصلاحيات</b></div>
        ${selectField('الدور','role',STAFF_ROLES.map(r=>({value:r,label:ROLE_LABELS[r]||r})),u.role)}
        <div id="aeRB"></div>
        <div class="hub-row-actions"><button class="btn btn-success btn-sm" data-sr>💾 حفظ الدور</button></div>
        <div class="ae-note wn">تغيير الدور بيغيّر الصلاحيات فوراً.</div></div>`;
      const rs=body.querySelector('#f_role'),rb=body.querySelector('#aeRB');
      const paint=()=>{rb.innerHTML=rs.value==='assistant'?selectField('الأستاذ','teacherId',teachers.map(t=>({value:t.id,label:t.name})),u.teacherId||teachers[0]?.id||'')+selectField('المستوى','level',[{value:'admin',label:'إداري كامل'},{value:'academic',label:'أكاديمي بس'}],u.assistantLevel||'admin'):'';};
      rs.onchange=paint;paint();
      body.querySelector('[data-sr]').onclick=()=>{const p={role:rs.value};if(p.role==='assistant'){p.teacherId=body.querySelector('#f_teacherId')?.value||null;p.assistantLevel=body.querySelector('#f_level')?.value||'admin';}save(p,'اتغيّر الدور ✅');};
    } else {
      const owned=repo.list('groups').filter(g=>g.teacherId===u.id);
      body.innerHTML=`<div class="ae-card"><div class="ae-ch"><b>📊 النشاط</b></div>
        <div class="ae-line"><span>اتعمل</span><b>${fdate(u.createdAt)}</b></div>
        <div class="ae-line"><span>آخر تحديث</span><b>${fdate(u.updatedAt)}</b></div>
        <div class="ae-line"><span>أجهزة مربوطة</span><b>${(u.devices||[]).length}</b></div>
        ${owned.length?`<div class="ae-line"><span>مجموعات بيملكها</span><b>${owned.length}</b></div>`:''}</div>
      <div class="ae-card"><div class="ae-ch"><b>⚙️ إجراءات</b></div>
        <div class="hub-row-actions">
          <button class="btn ${u.active===false?'btn-success':'btn-warning'} btn-sm" data-tg>${u.active===false?'▶️ تفعيل':'⏸️ إيقاف'}</button>
          <button class="btn btn-ghost btn-sm" data-ul>📱 فك الأجهزة</button>
        </div></div>
      ${u.id!==me.id?`<div class="ae-card danger"><div class="ae-ch"><b style="color:#f87171">🗑️ حذف الحساب</b></div>
        <div class="ae-note bd">الحذف نهائي. نسخة احتياطية بتتاخد الأول.</div>
        <div class="hub-row-actions"><button class="btn btn-danger btn-sm" data-del>🗑️ احذف نهائياً</button></div></div>`:'<div class="ae-note">ده حسابك إنت — مش تقدر تحذفه.</div>'}`;
      body.querySelector('[data-tg]').onclick=()=>save({active:u.active===false},u.active===false?'اتفعّل ✅':'اتوقف ⏸️');
      body.querySelector('[data-ul]').onclick=()=>save({devices:[]},'اتفكت الأجهزة ✅');
      body.querySelector('[data-del]')?.addEventListener('click',()=>{ R.closest('.efx-backdrop')?.querySelector('.efx-x')?.click(); setTimeout(()=>deleteAccount(u.id,done),200); });
    }
  };
  openModal({ title:'✏️ '+(repo.get('users',id)?.name||'الحساب'), wide:true, submitLabel:false, bodyHtml:'<div></div>', onOpen:render });
}
export default mountAccountsHub;