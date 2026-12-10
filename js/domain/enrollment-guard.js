// Membership authority — ONE source (group.studentIds), grade rule enforced on every write,
// and stale writes can never resurrect a removed student. Fixes "removed but still enrolled".
import { repo } from '../core/repo.js';
import { auth } from '../core/auth.js';
import { EventBus } from '../core/bus.js';
import { esc } from '../ui/components/modal.js';

const norm = s => String(s??'').trim().replace(/\s+/g,' ').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه');
export const sameGrade = (a,b) => { const x=norm(a), y=norm(b); return (!x||!y) ? true : x===y; };
export function gradeMismatch(student, group){
  if(!student || !group || student.role!=='student') return false;
  if(!student.grade || !group.grade) return false;
  return !sameGrade(student.grade, group.grade);
}
export function assertGrade(studentId, groupId){
  const s=repo.get('users',studentId), g=repo.get('groups',groupId);
  if(!s) throw new Error('الطالب مش موجود');
  if(!g) throw new Error('المجموعة مش موجودة');
  if(gradeMismatch(s,g)) throw new Error(`⛔ ${s.name} في «${s.grade}» والمجموعة «${g.name}» لـ«${g.grade}» — مينفعش يضمّ طالب لمجموعة مش لصفه.`);
  return true;
}
export const studentGroups = sid => !sid ? [] : repo.list('groups').filter(g=>(g.studentIds||[]).map(String).includes(String(sid)));
export const leaderGroups = sid => !sid ? [] : studentGroups(sid).filter(g=>String(g.leaderId||'')===String(sid)||(Array.isArray(g.leaders)&&g.leaders.map(String).includes(String(sid))));

/** Authoritative removal: group array + enrollments + leader flags, in one shot. */
export function removeStudentFromGroup(sid, gid){
  const k=String(sid), g=repo.get('groups',gid);
  if(!g) throw new Error('المجموعة مش موجودة');
  const ids=(g.studentIds||[]).map(String);
  if(!ids.includes(k)) return { removed:false };
  const patch={ ...g, studentIds: ids.filter(x=>x!==k), updatedAt: Date.now() };
  if(String(patch.leaderId||'')===k) patch.leaderId=null;
  if(Array.isArray(patch.leaders)) patch.leaders=patch.leaders.filter(x=>String(x)!==k);
  repo.set('groups', gid, patch);
  for(const e of repo.query('enrollments', x=>String(x.studentId)===k && x.groupId===gid)){ try{ repo.remove('enrollments', e.id); }catch{} }
  try{ repo.remove('enrollments','en_'+k+'_'+gid); }catch{}
  EventBus.publish('groups:changed',{ groupId:gid, removedStudent:k });
  EventBus.publish('assignment:changed',{ studentId:k, groupId:gid });
  return { removed:true };
}
/** Authoritative add: grade-checked, dedup, enrollment mirrored. */
export function addStudentToGroup(sid, gid, { source='guard' }={}){
  assertGrade(sid,gid);
  const k=String(sid), g=repo.get('groups',gid);
  const ids=[...new Set([...(g.studentIds||[]).map(String), k])];
  repo.set('groups', gid, { ...g, studentIds: ids, expectedStudents: Math.max(Number(g.expectedStudents)||0, ids.length), updatedAt: Date.now() });
  const enId='en_'+k+'_'+gid;
  if(!repo.get('enrollments',enId)) repo.set('enrollments',enId,{ id:enId, studentId:k, groupId:gid, teacherId:g.teacherId, status:'active', enrolledAt:Date.now(), source });
  EventBus.publish('groups:changed',{ groupId:gid, addedStudent:k });
  EventBus.publish('assignment:changed',{ studentId:k, groupId:gid });
  return true;
}
export function reconcileStudent(sid){
  const k=String(sid);
  const report={ orphanEnrollments:0, leaderCleared:0, groups:0 };
  const member=new Set(studentGroups(sid).map(g=>g.id));
  report.groups=member.size;
  for(const e of repo.query('enrollments', x=>String(x.studentId)===k)){
    if(!member.has(e.groupId)){ try{ repo.remove('enrollments',e.id); report.orphanEnrollments++; }catch{} }
  }
  for(const g of repo.list('groups')){
    if((g.studentIds||[]).map(String).includes(k)) continue;
    const patch={};
    if(String(g.leaderId||'')===k) patch.leaderId=null;
    if(Array.isArray(g.leaders)&&g.leaders.map(String).includes(k)) patch.leaders=g.leaders.filter(x=>String(x)!==k);
    if(Object.keys(patch).length){ repo.set('groups',g.id,{ ...g, ...patch, updatedAt:Date.now() }); report.leaderCleared++; }
  }
  if(report.orphanEnrollments||report.leaderCleared){
    EventBus.publish('assignment:changed',{ studentId:sid, reconciled:true });
    EventBus.publish('groups:changed',{ reconciled:true });
  }
  return report;
}
export function reconcileAll(){
  let n=0;
  for(const s of repo.query('users',u=>u.role==='student')){ const r=reconcileStudent(s.id); n+=r.orphanEnrollments+r.leaderCleared; }
  return n;
}
export function mismatchedStudents(){
  const out=[];
  for(const g of repo.list('groups')) for(const sid of (g.studentIds||[])){
    const s=repo.get('users',sid);
    if(s?.role==='student'&&gradeMismatch(s,g)) out.push({ student:s, group:g });
  }
  return out;
}
export const studentsWithoutGrade = () => repo.query('users',u=>u.role==='student'&&!String(u.grade||'').trim());
export function fixMismatches({ dryRun=false }={}){
  const rows=mismatchedStudents();
  if(dryRun) return { count:rows.length, rows };
  let n=0;
  for(const r of rows){ try{ removeStudentFromGroup(r.student.id, r.group.id); n++; }catch{} }
  return { count:n, rows };
}

/* ═════ write guard: blocks stale resurrection + grade violations ═════ */
let guardOn=false;
export function installMembershipGuard(){
  if(guardOn) return;
  guardOn=true;
  const oSet=repo.set.bind(repo);
  repo.set=function(col,id,doc){
    if(col!=='groups'||!doc||typeof doc!=='object') return oSet(col,id,doc);
    const cur=oSet===repo.set?null:repo.get('groups',id);
    let next={ ...doc };
    // 1) stale write protection — a cloud pull with an older stamp must not undo a local removal
    if(cur && Number(cur.updatedAt||0) > Number(next.updatedAt||0) && Array.isArray(next.studentIds)){
      const curIds=(cur.studentIds||[]).map(String), nextIds=next.studentIds.map(String);
      const revived=nextIds.filter(x=>!curIds.includes(x));
      if(revived.length){
        next.studentIds=nextIds.filter(x=>!revived.includes(x));
        next.updatedAt=Number(cur.updatedAt||0);
        if(String(next.leaderId||'')&&revived.includes(String(next.leaderId))) next.leaderId=cur.leaderId??null;
      }
    }
    // 2) grade rule — strip any member whose grade differs from the group's grade
    if(Array.isArray(next.studentIds)&&next.grade){
      const kept=[];
      let stripped=0;
      for(const sid of next.studentIds.map(String)){
        const s=repo.get('users',sid);
        if(s?.role==='student'&&s.grade&&!sameGrade(s.grade,next.grade)){ stripped++; continue; }
        kept.push(sid);
      }
      if(stripped){
        next.studentIds=kept;
        if(String(next.leaderId||'')&&!kept.includes(String(next.leaderId))) next.leaderId=null;
        if(Array.isArray(next.leaders)) next.leaders=next.leaders.filter(x=>kept.includes(String(x)));
        next.updatedAt=Date.now();
        try{ console.info('[guard] stripped '+stripped+' grade-mismatched member(s) from '+next.name); }catch{}
      }
    }
    // 3) leader must be a member
    if(Array.isArray(next.studentIds)){
      const ids=next.studentIds.map(String);
      if(String(next.leaderId||'')&&!ids.includes(String(next.leaderId))) next.leaderId=null;
      if(Array.isArray(next.leaders)) next.leaders=next.leaders.filter(x=>ids.includes(String(x)));
    }
    return oSet(col,id,next);
  };
}

/* ═════ warning banner ═════ */
const CSS=`
.eg{--line2:rgba(150,164,190,.14);--txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--amber2:#fbbf24;--rose2:#f87171;
 display:flex;align-items:center;gap:12px;padding:13px 15px;border-radius:15px;flex-wrap:wrap;
 background:linear-gradient(120deg,rgba(245,158,11,.14),rgba(239,68,68,.07));border:1px solid rgba(251,191,36,.42);
 font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt);margin-bottom:14px}
.eg *{box-sizing:border-box}
.eg .ic{font-size:22px;flex:none}
.eg .tx{flex:1;min-width:180px}
.eg .tx b{display:block;font-size:13px;font-weight:900;line-height:1.4}
.eg .tx small{display:block;font-size:11px;color:var(--txt2);margin-top:3px;line-height:1.65}
.eg .acts{display:flex;gap:7px;flex:none;flex-wrap:wrap}
.eg button{padding:9px 14px;border-radius:10px;border:none;font-family:inherit;font-size:11.5px;font-weight:800;cursor:pointer;transition:.16s;white-space:nowrap}
.eg .fix{background:linear-gradient(135deg,var(--amber2),#d97706);color:#231402}
.eg .fix:hover{transform:translateY(-2px);box-shadow:0 8px 20px rgba(217,119,6,.4)}
.eg .see{background:rgba(4,6,26,.6);border:1px solid var(--line2);color:var(--txt2)}
.eg .see:hover{border-color:rgba(167,139,250,.5);color:#a78bfa}
.eg .x{width:30px;height:30px;border-radius:9px;background:rgba(4,6,26,.5);border:1px solid var(--line2);color:var(--mute);font-size:12px}
.eg .x:hover{background:rgba(239,68,68,.18);color:#fca5a5}
.eg-tbl{border:1px solid var(--line2);border-radius:12px;overflow:auto;max-height:52vh;background:rgba(4,6,26,.5)}
.eg-tbl table{width:100%;border-collapse:collapse;font-size:12px}
.eg-tbl th{background:rgba(124,109,242,.16);padding:10px;text-align:start;font-size:10px;font-weight:800;position:sticky;top:0}
.eg-tbl td{padding:9px 10px;border-top:1px solid var(--line2)}
.eg-pill{font-size:9.5px;font-weight:800;padding:3px 9px;border-radius:99px;background:rgba(248,113,113,.16);color:var(--rose2)}
`;
function css(){ if(document.getElementById('egCss')) return; const s=document.createElement('style'); s.id='egCss'; s.textContent=CSS; document.head.appendChild(s); }
const HIDE_KEY='eduflow_eg_hidden';
let mounted=null;
export function mountGradeWarning(host,{ onChange }={}){
  css();
  if(!host) return ()=>{};
  const me=auth.getCurrentUser();
  if(!me||!['admin','assistant','teacher'].includes(me.role)) return ()=>{};
  if(mounted?.host===host) return mounted.stop;
  let box=null,t=0;
  const paint=()=>{
    const rows=mismatchedStudents(), noGrade=studentsWithoutGrade();
    if(!rows.length&&!noGrade.length){ box?.remove(); box=null; return; }
    try{ if(localStorage.getItem(HIDE_KEY)==='1'){ box?.remove(); box=null; return; } }catch{}
    if(!box){ box=document.createElement('div'); box.className='eg'; box.setAttribute('data-eg-banner',''); host.prepend(box); }
    box.innerHTML=`<span class="ic">⚠️</span>
      <div class="tx"><b>${rows.length?rows.length+' طالب في مجموعة مش لصفه':''}${rows.length&&noGrade.length?' · ':''}${noGrade.length?noGrade.length+' طالب من غير صف':''}</b>
        <small>${rows.length?'الطالب مينفعش يقعد في مجموعة لصف تاني — صلّحها عشان الحضور والتحصيلة يطلعوا صح.':'كمّل الصف في ملف الطالب.'}</small></div>
      <div class="acts">${rows.length?'<button class="see" data-see>👀 التفاصيل</button><button class="fix" data-fix>🔧 صلّح الكل</button>':''}
        <button class="x" data-x title="إخفاء">✕</button></div>`;
    box.querySelector('[data-x]').onclick=()=>{ try{localStorage.setItem(HIDE_KEY,'1');}catch{} box.remove(); box=null; };
    box.querySelector('[data-see]')?.addEventListener('click',async()=>{
      const m=await import('../ui/components/modal.js');
      const list=mismatchedStudents();
      m.openModal({ title:'⚠️ طلاب في مجموعات مش لصفهم', wide:true, submitLabel:false,
        bodyHtml:`<div class="eg-tbl"><table><thead><tr><th>الطالب</th><th>صفه</th><th>المجموعة</th><th>صف المجموعة</th></tr></thead>
          <tbody>${list.map(r=>`<tr><td><b>${esc(r.student.name)}</b></td><td>${esc(r.student.grade||'—')}</td><td>${esc(r.group.name)}</td><td><span class="eg-pill">${esc(r.group.grade||'—')}</span></td></tr>`).join('')}</tbody></table></div>` });
    });
    box.querySelector('[data-fix]')?.addEventListener('click',async()=>{
      const m=await import('../ui/components/modal.js'), tst=await import('../ui/components/toast.js'), c=await import('../ui/components/confetti.js');
      const rows2=mismatchedStudents();
      m.openModal({ title:'🔧 تصحيح', bodyHtml:m.modalNote(`هيتم شيل <b>${rows2.length}</b> اشتراك من مجموعات مش لصف الطالب.`),
        submitLabel:'صلّح', onSubmit:(d,close)=>{ const r=fixMismatches(); reconcileAll(); close(true); c.confetti(90); tst.toast.success('اتصلّح '+r.count+' ✅'); paint(); onChange?.(); }});
    });
  };
  const schedule=()=>{ clearTimeout(t); t=setTimeout(paint,350); };
  paint();
  const offs=['groups:changed','users:changed','assignment:changed'].map(ev=>EventBus.subscribe(ev,schedule));
  const stop=()=>{ clearTimeout(t); offs.forEach(f=>{try{f();}catch{}}); box?.remove(); box=null; if(mounted?.host===host) mounted=null; };
  mounted={host,stop};
  return stop;
}
export default mountGradeWarning;