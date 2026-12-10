// People UI — avatars, compact photo manager with crop, and the custom notify modal
// that now carries the full-screen flag + alert kind used by priority-alerts.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from './modal.js';
import { toast } from './toast.js';
import { confetti } from './confetti.js';
import { personImage, initialAvatar, putDataUrl, removeImage, loadImage, applyToDom, paintImages, openCropper } from '../../core/images.js';
import { groupsInScope, studentsInScope, childrenOf } from '../../domain/assignments.js';
import * as notify from '../../domain/notify.js';
import * as wa from '../../domain/whatsapp.js';

const POLISH=`
.btn,.efx-btn{position:relative;overflow:hidden}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;font-weight:800;letter-spacing:.1px;border-radius:11px;transition:transform .16s cubic-bezier(.2,.85,.3,1),box-shadow .16s,filter .16s,border-color .16s}
.btn::after{content:"";position:absolute;inset:0;background:linear-gradient(120deg,transparent 30%,rgba(255,255,255,.22),transparent 70%);transform:translateX(-120%);transition:transform .55s cubic-bezier(.2,.85,.3,1);pointer-events:none}
.btn:hover::after{transform:translateX(120%)}
.btn:hover{transform:translateY(-2px)}
.btn:active{transform:translateY(0) scale(.97)}
.btn-primary{background:linear-gradient(135deg,#8b8bf7,#6d6df2)!important;box-shadow:0 6px 18px rgba(109,109,242,.32)}
.btn-success,.btn-ok{background:linear-gradient(135deg,#34d17f,#16a34a)!important}
.btn-danger,.btn-bd{background:linear-gradient(135deg,#f87171,#dc2626)!important}
.btn-info{background:linear-gradient(135deg,#60a5fa,#2563eb)!important}
.btn-warning,.btn-wn{background:linear-gradient(135deg,#fbbf24,#d97706)!important}
.btn-ghost{background:rgba(148,163,184,.07)!important;border:1px solid rgba(148,163,184,.24)!important;color:var(--text-2,#cbd5e1)!important;box-shadow:none}
.btn-ghost:hover{background:rgba(123,123,243,.13)!important;border-color:rgba(165,165,255,.55)!important;color:#c7c7ff!important}
.btn-sm{padding:7px 12px;font-size:11.5px;border-radius:9px}
.btn-icon{width:36px;height:36px;padding:0!important;border-radius:11px;font-size:15px}
.btn:disabled{opacity:.45;pointer-events:none;filter:grayscale(.4)}
.efx-backdrop{backdrop-filter:blur(8px) saturate(1.1)}
.efx-modal{border-radius:22px!important;border:1px solid rgba(123,123,243,.24)!important;box-shadow:0 32px 90px rgba(2,6,23,.62),0 0 0 1px rgba(255,255,255,.04) inset!important;overflow:hidden}
.efx-head{background:linear-gradient(135deg,rgba(123,123,243,.16),rgba(34,211,238,.06))!important;border-bottom:1px solid rgba(123,123,243,.2)!important;padding:15px 19px!important}
.efx-head b,.efx-head h3{font-size:15.5px!important;font-weight:900!important}
.efx-x{width:32px;height:32px;border-radius:10px!important;background:rgba(148,163,184,.1)!important;border:1px solid rgba(148,163,184,.2)!important;transition:.16s!important;font-size:14px!important}
.efx-x:hover{background:rgba(239,68,68,.18)!important;border-color:rgba(239,68,68,.45)!important;color:#fca5a5!important;transform:rotate(90deg)}
.efx-body{padding:17px 19px!important;scrollbar-width:thin;scrollbar-color:#7b7bf3 rgba(123,123,243,.08)}
.efx-body::-webkit-scrollbar{width:9px}
.efx-body::-webkit-scrollbar-track{background:rgba(123,123,243,.07);border-radius:99px}
.efx-body::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#7b7bf3,#a5a5ff);border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.efx-foot{background:rgba(15,23,42,.5)!important;border-top:1px solid rgba(123,123,243,.16)!important;padding:13px 19px!important;gap:9px}
.efx-field label{font-size:11.5px!important;font-weight:800!important;color:#a8b3c9!important;margin-bottom:5px!important}
.efx-field input,.efx-field select,.efx-field textarea,.input{border-radius:11px!important;border:1px solid rgba(148,163,184,.2)!important;background:rgba(10,15,32,.6)!important;transition:border-color .16s,box-shadow .16s!important;font-weight:600}
.efx-field input:focus,.efx-field select:focus,.efx-field textarea:focus,.input:focus{outline:none!important;border-color:#8b8bf7!important;box-shadow:0 0 0 3px rgba(123,123,243,.16)!important}
.efx-note{border-radius:12px!important;border-inline-start:3px solid rgba(123,123,243,.6)!important;font-size:11.5px!important;line-height:1.85!important}
.rg-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.pp-av{border-radius:50%;object-fit:cover;flex:none;background:rgba(123,123,243,.16);display:block;box-shadow:0 2px 8px rgba(2,6,23,.25)}
.pp-row{display:flex;align-items:center;gap:10px;min-width:0}
.pp-row .nm{flex:1;min-width:0}
.pp-row .nm b{display:block;font-size:13px;line-height:1.4}
.pp-row .nm small{display:block;font-size:10.5px;color:var(--muted,#94a3b8);font-family:var(--font-en,'Poppins',monospace)}
.ppm{display:flex;flex-direction:column;gap:12px;font-family:var(--font-ar,'Cairo',sans-serif)}
.ppm-top{display:flex;align-items:center;gap:13px}
.ppm-av{width:72px;height:72px;border-radius:50%;object-fit:cover;flex:none;border:3px solid rgba(123,123,243,.45);box-shadow:0 6px 18px rgba(2,6,23,.35);background:rgba(123,123,243,.14)}
.ppm-tx{flex:1;min-width:0}
.ppm-tx b{display:block;font-size:14px;font-weight:900;line-height:1.35}
.ppm-tx small{display:block;font-size:10.5px;color:var(--muted,#94a3b8);margin-top:3px;line-height:1.6}
.ppm-acts{display:flex;gap:7px;flex-wrap:wrap}
.ppm-b{flex:1;min-width:96px;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:11px 14px;border-radius:11px;border:none;background:linear-gradient(135deg,#8b8bf7,#6d6df2);color:#fff;font-family:inherit;font-size:11.5px;font-weight:800;cursor:pointer;transition:transform .18s,box-shadow .18s;box-shadow:0 6px 16px rgba(109,109,242,.3)}
.ppm-b:hover{transform:translateY(-2px);box-shadow:0 12px 26px rgba(109,109,242,.44)}
.ppm-b.gh{background:rgba(10,15,32,.6);border:1px solid rgba(148,163,184,.22);color:var(--text-2,#cbd5e1);box-shadow:none}
.ppm-b.bd{background:linear-gradient(135deg,#f87171,#dc2626)}
.ppm-note{border-radius:11px;padding:10px 13px;font-size:11px;line-height:1.8;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--text-2,#cbd5e1)}
.ppm-note b{color:#a78bfa}
.ppm-note.ok{background:rgba(34,197,94,.09);border-color:rgba(52,211,153,.3);color:#4ade80}
.ppm-note.wn{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3);color:#fbbf24}
.pp-pick{max-height:46vh;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding-inline-end:4px;scrollbar-width:thin;scrollbar-color:#7b7bf3 rgba(123,123,243,.08)}
.pp-pick::-webkit-scrollbar{width:8px}
.pp-pick::-webkit-scrollbar-track{background:rgba(123,123,243,.07);border-radius:99px}
.pp-pick::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#7b7bf3,#a5a5ff);border-radius:99px}
.pp-pickrow{display:flex;align-items:center;gap:9px;padding:9px 11px;border:1px solid rgba(148,163,184,.16);border-radius:11px;background:rgba(10,15,32,.55);cursor:pointer;font-size:12px;transition:.15s}
.pp-pickrow:hover{border-color:rgba(123,123,243,.5);background:rgba(123,123,243,.07)}
.pp-pickrow input{width:17px;height:17px;accent-color:#7b7bf3;flex:none}
.pp-full{display:flex;align-items:flex-start;gap:11px;padding:13px 15px;border:1px solid rgba(251,191,36,.35);border-radius:13px;background:rgba(245,158,11,.08);cursor:pointer;margin-top:12px;transition:.16s}
.pp-full:hover{border-color:rgba(251,191,36,.6)}
.pp-full.on{border-color:rgba(251,191,36,.75);background:rgba(245,158,11,.14)}
.pp-full input{width:19px;height:19px;accent-color:#f59e0b;flex:none;margin-top:2px;cursor:pointer}
.pp-full .fx{flex:1;min-width:0}
.pp-full .fx b{display:block;font-size:12.5px;font-weight:800;color:#fbbf24}
.pp-full .fx small{display:block;font-size:10.5px;color:#a8b3c9;margin-top:3px;line-height:1.6}
@media (max-width:640px){.rg-two{grid-template-columns:1fr}.efx-modal{border-radius:18px!important}.efx-body{padding:14px!important}.efx-head,.efx-foot{padding:12px 15px!important}}
`;
function css(){ if(document.getElementById('ppPolish')) return; const s=document.createElement('style'); s.id='ppPolish'; s.textContent=POLISH; document.head.appendChild(s); }
css();

export const digits=s=>String(s??'').replace(/\D/g,'');
const last10=s=>digits(s).slice(-10);
export const waLink=p=>{ const d=digits(p); return d?'https://wa.me/'+(d.startsWith('0')?'2'+d:d):''; };
export function initialsOf(n){ return String(n||'?').trim().split(/\s+/).slice(0,2).map(w=>w[0]||'').join('')||'?'; }
const kindOf=u=>u?.role==='teacher'?'teacher':u?.role==='student'?'student':'staff';

export function parentUserOf(student){
  const s=typeof student==='string'?repo.get('users',student):student;
  if(!s) return null;
  if(s.parentId){ const p=repo.get('users',s.parentId); if(p?.role==='parent') return p; }
  const ph=last10(s.parentPhone);
  if(ph.length>=10){ const h=repo.query('users',u=>u.role==='parent'&&last10(u.phone)===ph)[0]; if(h) return h; }
  return null;
}
export const studentParent=parentUserOf;
export function childrenOfParent(p){ return childrenOf(typeof p==='string'?repo.get('users',p):p); }
export function siblingsOf(student){
  const s=typeof student==='string'?repo.get('users',student):student;
  if(!s) return [];
  const ph=last10(s.parentPhone);
  if(ph.length<10) return [];
  return repo.query('users',u=>u.role==='student'&&u.id!==s.id&&last10(u.parentPhone)===ph);
}
const peekCache=new Map();
export function avatarHTML(u,{size=36,cls=''}={}){
  css();
  const x=u||{}, kind=kindOf(x);
  const cached=x.id?peekCache.get(kind+'_'+x.id):null;
  const src=cached||initialAvatar(x.name,size);
  const flags=cached?'data-img-done="1"':'data-img-pending="1"';
  return `<img class="pp-av ${cls}" width="${size}" height="${size}" style="width:${size}px;height:${size}px"
    src="${src}" alt="${esc(x.name||'')}" data-person-img="${esc(String(x.id||''))}"
    data-img-kind="${kind}" data-img-id="${esc(String(x.id||''))}"
    data-img-name="${esc(x.name||'')}" ${flags} loading="eager" decoding="async">`;
}
export async function paintAvatars(root,users){
  const scope=root||document;
  const list=users||[...scope.querySelectorAll('[data-person-img]')].map(n=>repo.get('users',n.dataset.personImg)).filter(Boolean);
  const uniq=[...new Map(list.filter(Boolean).map(u=>[u.id,u])).values()];
  await Promise.all(uniq.map(async u=>{
    const kind=kindOf(u);
    const src=await personImage(u);
    if(src&&!/^data:image\/svg\+xml/.test(src)) peekCache.set(kind+'_'+u.id,src);
    const e=window.CSS?.escape?CSS.escape(String(u.id)):String(u.id).replace(/["\\]/g,'\\$&');
    scope.querySelectorAll(`[data-person-img="${e}"]`).forEach(n=>{
      n.src=src;
      if(/^data:image\/svg\+xml/.test(src)){ n.dataset.imgPending='1'; n.removeAttribute('data-img-done'); }
      else { n.dataset.imgDone='1'; n.removeAttribute('data-img-pending'); }
    });
  }));
  paintImages(scope).catch(()=>{});
}
export function personRowHTML(u,{size=36,sub=''}={}){
  const x=u||{};
  return `<div class="pp-row">${avatarHTML(x,{size})}<div class="nm"><b>${esc(x.name||'—')}</b><small>${esc(sub||x.code||x.phone||'')}</small></div></div>`;
}
export function openPhotoManager(user,{onDone,rewardKey=null}={}){
  css();
  const u=repo.get('users',user?.id)||user;
  if(!u){ toast.error('الحساب مش موجود'); return; }
  const kind=kindOf(u);
  const render=R=>{
    const box=R.querySelector('.efx-body')||R;
    box.innerHTML=`<div class="ppm">
      <div class="ppm-top"><img class="ppm-av" id="ppPrev" src="${initialAvatar(u.name,72)}" alt="">
        <div class="ppm-tx"><b>${esc(u.name)}</b><small>${u.photoLocal||u.photoUrl?'صورة موجودة — تقدر تغيّرها':'مفيش صورة لسه'}</small></div></div>
      <div class="ppm-acts"><input type="file" id="ppFile" accept="image/*" hidden>
        <button class="ppm-b" data-pick>📷 اختار صورة</button>
        <button class="ppm-b gh" data-link>🔗 رابط</button>
        <button class="ppm-b bd" data-rm>🗑️ شيل</button></div>
      <div class="ppm-note" id="ppMsg">📦 بعد الاختيار هتقص الصورة، وبعدها بتتضغط وتترفع على السحابة فتظهر عند الكل.${rewardKey?' أول رفع بيدي نقاط 🎁':''}</div>
    </div>`;
    personImage(u).then(s=>{ const i=box.querySelector('#ppPrev'); if(i) i.src=s; }).catch(()=>{});
    const msg=(t,tone='')=>{ const n=box.querySelector('#ppMsg'); n.className='ppm-note '+tone; n.innerHTML=t; };
    const file=box.querySelector('#ppFile');
    box.querySelector('[data-pick]').onclick=()=>file.click();
    file.onchange=async()=>{
      const f=file.files?.[0]; file.value=''; if(!f) return;
      let cropped=null;
      try{ cropped=await openCropper(f,{size:320,quality:.86,title:'قص الصورة الشخصية'}); }
      catch(e){ toast.error(e.message); return; }
      if(!cropped){ msg('📦 اتلغى الاختيار'); return; }
      try{
        msg('⏳ بيرفع على السحابة…');
        const sv=await putDataUrl(kind,u.id,cropped);
        const cur=repo.get('users',u.id)||u;
        repo.set('users',u.id,{ ...cur, photoUrl:'', photoLocal:true, updatedAt:Date.now() });
        peekCache.set(kind+'_'+u.id,sv.dataUrl);
        box.querySelector('#ppPrev').src=sv.dataUrl;
        applyToDom(kind,u.id,sv.dataUrl);
        let bonus='';
        if(rewardKey){
          try{ const m=await import('../../domain/admin-controls.js'); const g=m.grantReward(u.id,rewardKey); if(g?.granted) bonus=' · <b>+'+g.points+' نقطة</b> 🎁'; }catch{}
        }
        msg('✅ اتحفظت <b>'+Math.round(sv.bytes/1024)+' KB</b> وترفعت على السحابة'+bonus,'ok');
        toast.success('الصورة اتحفظت وترفعت ✅'); confetti(bonus?100:55);
        EventBus.publish('users:changed',{id:u.id});
        onDone?.();
      }catch(e){ msg('⛔ '+esc(e.message),'wn'); }
    };
    box.querySelector('[data-link]').onclick=()=>openModal({ title:'🔗 رابط صورة',
      bodyHtml:textField('الرابط','url','url',u.photoUrl||'',true)+modalNote('لو Drive لازم «Anyone with the link». الرفع من الجهاز أضمن.'),
      submitLabel:'حفظ',
      onSubmit:(d,close,RR)=>{ if(!validateRequired(RR))return;
        if(!/^https?:\/\//i.test(d.url)) throw new Error('لازم https://');
        const cur=repo.get('users',u.id)||u;
        repo.set('users',u.id,{ ...cur, photoUrl:d.url.trim(), photoLocal:false, updatedAt:Date.now() });
        removeImage(kind,u.id).catch(()=>{}); peekCache.delete(kind+'_'+u.id);
        close(true); toast.success('اتحفظ ✅'); render(R);
        EventBus.publish('users:changed',{id:u.id}); onDone?.(); }});
    box.querySelector('[data-rm]').onclick=async()=>{
      await removeImage(kind,u.id);
      const cur=repo.get('users',u.id)||u;
      repo.set('users',u.id,{ ...cur, photoUrl:'', photoLocal:false, updatedAt:Date.now() });
      peekCache.delete(kind+'_'+u.id);
      box.querySelector('#ppPrev').src=initialAvatar(u.name,72);
      msg('🗑️ اتشالت'); toast.info('اتشالت');
      EventBus.publish('users:changed',{id:u.id}); onDone?.();
    };
  };
  openModal({ title:'🖼️ صورة '+u.name, submitLabel:false, bodyHtml:'<div></div>', onOpen:render });
}
export function openMessageChooser(user,{groupId=null,title='',text='',target='student'}={}){
  css();
  const me=auth.getCurrentUser();
  const g=groupId?repo.get('groups',groupId):null;
  const students=g?(g.studentIds||[]).map(i=>repo.get('users',i)).filter(Boolean):(user?[user]:[]);
  openModal({ title:'💬 رسالة'+(g?' — '+g.name:user?' — '+user.name:''), wide:true, submitLabel:'📨 ابعت',
    bodyHtml:(g?selectField('لمين؟','target',[{value:'group',label:'كل طلاب المجموعة ('+students.length+')'},{value:'parents',label:'أولياء الأمور'}],target):'')+
      textField('العنوان','title','text',title||'رسالة من '+(me?.name||'الإدارة'))+
      textareaField('نص الرسالة','text','أهلاً {name} 👋…',4,true)+
      modalNote('{name} بتتبدل باسم كل طالب.'),
    onSubmit:(d,close,R)=>{ if(!validateRequired(R))return;
      const to=g?(R.querySelector('#f_target')?.value||'group'):'student';
      if(g&&to!=='student'){ const n=wa.waPushTargets(g.id,to==='parents'?'parents':'students',d.text); close(true); toast.success('اتحطّ '+n+' في الطابور 📦'); return; }
      let n=0;
      for(const s of students){
        notify.push({ targetUserId:s.id, title:d.title, message:d.text.replace(/\{name\}/g,String(s.name||'').split(' ')[0]),
          type:'info', priority:'high', meta:{event:'message:custom',groupId:g?.id||null,section:'home'} });
        n++;
      }
      close(true); toast.success('اتبعتت لـ'+n+' ✅'); }});
}
/** Custom notify — now carries alertKind + fullscreen so priority-alerts can pick it up. */
export function openCustomNotify({onDone}={}){
  css();
  const me=auth.getCurrentUser();
  const groups=groupsInScope(me), students=studentsInScope(me);
  const KINDS=[
    {value:'info',label:'📣 إعلان عام'},
    {value:'exam',label:'📝 امتحان'},
    {value:'payment',label:'💰 مطالبة دفع'},
    {value:'warning',label:'⚠️ تنبيه'},
    {value:'danger',label:'⛔ عاجل'},
    {value:'success',label:'🎉 خبر حلو'}
  ];
  openModal({
    title:'📣 إشعار مخصص', wide:true, submitLabel:'📨 ابعت الإشعار',
    bodyHtml: selectField('لمين؟','scope',[
      {value:'student',label:'طالب واحد'},{value:'group',label:'مجموعة كاملة'},
      {value:'students',label:'كل الطلاب في نطاقك ('+students.length+')'},{value:'parents',label:'أولياء الأمور'},
      ...(me?.role==='admin'?[{value:'teachers',label:'كل الأساتذة'},{value:'assistants',label:'كل الأسستات'},{value:'all',label:'الجميع'}]:[])
    ],'student')+'<div id="cnPick"></div>'+
      textField('العنوان','title','text','',true)+
      textareaField('نص الإشعار','message','{name} بتتبدل بالاسم…',4,true)+
      selectField('نوع الإشعار','alertKind',KINDS,'info')+
      `<div class="rg-two" style="margin-top:11px">
        <div class="efx-field" id="cnExamWrap" style="display:none"><label>الامتحان (لو النوع امتحان)</label>
          <select class="input" id="cnExam"><option value="">— اختار —</option>${repo.list('exams').filter(e=>e.published!==false).map(e=>`<option value="${esc(e.id)}">${esc(e.title)}</option>`).join('')}</select></div>
        <div class="efx-field"><label>قسم يفتحه الطالب</label>
          <select class="input" id="cnSection"><option value="home">🏠 الرئيسية</option><option value="exams">📝 امتحاناتي</option><option value="grades">📊 درجاتي</option><option value="payments">💰 مدفوعاتي</option><option value="attendance">📸 التزامي</option><option value="points">✨ نقاطي</option></select></div>
      </div>
      <label class="pp-full" id="cnFullWrap"><input type="checkbox" id="cnFull">
        <span class="fx"><b>🔔 يظهر ملء الشاشة أول ما الطالب يفتح</b>
        <small>بيغطي الشاشة لحد ما يتعامل معاه أو يأجّله. لو النوع امتحان بيظهر زر «امتحن الآن». بيتكرر كل 24 ساعة لو ما اتعاملتش.</small></span></label>`,
    onOpen:R=>{
      const sc=R.querySelector('#f_scope'), pk=R.querySelector('#cnPick');
      const kd=R.querySelector('#f_alertKind'), exWrap=R.querySelector('#cnExamWrap'), sec=R.querySelector('#cnSection');
      const full=R.querySelector('#cnFull'), fullWrap=R.querySelector('#cnFullWrap');
      const syncKind=()=>{
        const k=kd.value;
        exWrap.style.display=k==='exam'?'':'none';
        if(k==='exam') sec.value='exams';
        else if(k==='payment') sec.value='payments';
        if(['exam','payment','danger'].includes(k)&&!full.checked){ full.checked=true; fullWrap.classList.add('on'); }
      };
      kd.onchange=syncKind;
      full.onchange=()=>fullWrap.classList.toggle('on',full.checked);
      const paint=()=>{
        const v=sc.value;
        if(v==='student'){
          pk.innerHTML=`<div class="efx-field"><label>الطالب</label><input class="input" id="cnQ" placeholder="🔎 اسم أو كود…"><div class="pp-pick" id="cnList">${students.slice(0,200).map(s=>`<label class="pp-pickrow"><input type="radio" name="cnS" value="${esc(s.id)}">${avatarHTML(s,{size:26})}<span style="flex:1">${esc(s.name)}</span><small class="num" style="color:#94a3b8">${esc(s.code||'')}</small></label>`).join('')}</div></div>`;
          pk.querySelector('#cnQ').addEventListener('input',e=>{ const k=e.target.value.toLowerCase(); pk.querySelectorAll('.pp-pickrow').forEach(r=>r.style.display=r.textContent.toLowerCase().includes(k)?'':'none'); });
          paintAvatars(pk,students.slice(0,200)).catch(()=>{});
        } else if(v==='group'){
          pk.innerHTML=`<div class="efx-field"><label>المجموعة</label><select class="input" id="cnG">${groups.map(g=>`<option value="${esc(g.id)}">${esc(g.name)} · ${(g.studentIds||[]).length} طالب</option>`).join('')}</select></div>`;
        } else pk.innerHTML='';
      };
      sc.onchange=paint; paint(); syncKind();
    },
    onSubmit:(d,close,R)=>{
      if(!validateRequired(R)) return;
      const v=d.scope; let t=[];
      if(v==='student'){ const id=R.querySelector('input[name="cnS"]:checked')?.value; if(!id) throw new Error('اختار طالب'); t=[repo.get('users',id)].filter(Boolean); }
      else if(v==='group'){ const g=repo.get('groups',R.querySelector('#cnG')?.value); if(!g) throw new Error('اختار مجموعة'); t=(g.studentIds||[]).map(i=>repo.get('users',i)).filter(Boolean); }
      else if(v==='students') t=students;
      else if(v==='parents') t=repo.query('users',u=>u.role==='parent');
      else if(v==='teachers') t=repo.query('users',u=>u.role==='teacher');
      else if(v==='assistants') t=repo.query('users',u=>u.role==='assistant');
      else t=repo.query('users',u=>u.active!==false);
      if(!t.length) throw new Error('مفيش مستلمين');
      const kind=R.querySelector('#f_alertKind').value;
      const full=R.querySelector('#cnFull').checked;
      const examId=R.querySelector('#cnExam')?.value||'';
      const section=R.querySelector('#cnSection').value;
      if(kind==='exam'&&full&&!examId) throw new Error('اختار الامتحان عشان زر «امتحن الآن» يشتغل');
      const exam=examId?repo.get('exams',examId):null;
      let n=0;
      for(const x of t){
        const id='nt_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
        repo.set('notifications',id,{ id, targetUserId:x.id,
          title:d.title, message:d.message.replace(/\{name\}/g,String(x.name||'').split(' ')[0]),
          type:kind, alertKind:kind, fullscreen:full, priority:full?'high':'normal',
          meta:{ event:'staff:notify', section, examId:examId||null, examTitle:exam?.title||null },
          read:false, reads:{}, at:Date.now(), by:me?.id||null });
        EventBus.publish('notify:new',repo.get('notifications',id));
        n++;
      }
      EventBus.publish('notify:changed',{count:n});
      close(true); confetti(70);
      toast.success('اتبعت لـ'+n+(full?' · ملء الشاشة 🔔':'')+' ✅');
      onDone?.();
    }});
}
export function openWhatsApp(u,text=''){
  const l=waLink(u?.phone||u?.parentPhone);
  if(!l){ toast.warning('مفيش رقم موبايل'); return; }
  window.open(l+(text?'?text='+encodeURIComponent(text):''),'_blank','noopener');
}
export function groupWhatsAppLink(g){ return g?.whatsappLink||''; }
export function scopedStudents(u=auth.getCurrentUser()){
  const ids=new Set();
  for(const g of groupsInScope(u)) for(const s of (g.studentIds||[])) ids.add(s);
  return [...ids].map(i=>repo.get('users',i)).filter(Boolean);
}
export function notifyScheduleChange(g,text){
  if(!g) return;
  for(const sid of (g.studentIds||[])){
    notify.push({ targetUserId:sid, title:'🗓️ موعد الحصة اتحدّث', message:g.name+' — '+text,
      type:'warning', priority:'high', meta:{event:'schedule:changed',refId:g.id,groupId:g.id,section:'home'} });
  }
}
EventBus.subscribe('images:changed',p=>{
  if(!p?.kind||!p.id){ peekCache.clear(); return; }
  const k=p.kind+'_'+p.id;
  if(p.removed) peekCache.delete(k);
  else loadImage(p.kind,p.id).then(src=>{ if(src) peekCache.set(k,src); }).catch(()=>{});
});
EventBus.subscribe('sync:remote',()=>peekCache.clear());