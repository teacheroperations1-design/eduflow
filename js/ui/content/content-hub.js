// Content hub — NO group-filter bar (that belongs to finance screens only).
// Exam cards show group size / opened / not-opened, publish pushes to every student,
// builder supports photo answers, submissions desk grades + releases with multi-channel notify.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML, paintAvatars } from '../components/people.js';
import { groupsInScope } from '../../domain/assignments.js';
import { loadAnswerPhotos, openAnswerViewer } from '../exam/photo-answer.js';

const TYPES = [
  { key:'mcq',   ar:'اختيار من متعدد', icon:'🔘', auto:true },
  { key:'multi', ar:'اختيارات متعددة', icon:'☑️', auto:true },
  { key:'tf',    ar:'صح وغلط',        icon:'✅', auto:true },
  { key:'short', ar:'إجابة قصيرة',    icon:'✏️', auto:true },
  { key:'order', ar:'ترتيب',          icon:'🔢', auto:true },
  { key:'essay', ar:'مقالي',          icon:'📄', auto:false }
];
const T = k => TYPES.find(t=>t.key===k) || TYPES[0];
const AR = Object.fromEntries(TYPES.map(t=>[t.ar,t.key]));
const canon = v => {
  const s=String(v||'').trim();
  if(TYPES.some(t=>t.key===s)) return s;
  if(AR[s]) return AR[s];
  const l=s.toLowerCase();
  if(/multi|متعدد/.test(l)) return 'multi';
  if(/mcq|choice|اختيار/.test(l)) return 'mcq';
  if(/^tf$|true|صح/.test(l)) return 'tf';
  if(/order|ترتيب/.test(l)) return 'order';
  if(/essay|مقال/.test(l)) return 'essay';
  if(/short|قصير|أكمل|fill/.test(l)) return 'short';
  return 'mcq';
};
const isManualQ = q => !T(canon(q.type)).auto || !!q.allowPhoto;
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2,6);
const num = (v,d=0) => Number.isFinite(Number(v)) ? Number(v) : d;
const fmt = n => Number(n||0).toLocaleString('en-US');
const fmtT = s => Math.floor(num(s)/60)+':'+String(num(s)%60).padStart(2,'0');
const timingOf = e => ({ mode:e?.timing?.mode==='perQuestion'?'perQuestion':'total',
  totalMin:num(e?.timing?.totalMin,num(e?.duration,30))||30, perQuestionSec:num(e?.timing?.perQuestionSec,45)||45 });
const releaseOf = e => e?.release==='approval'?'approval':'instant';
const STATUS = { submitted:['amber','مستني تصحيح'], graded:['cyan','متصحح — مستني إفراج'], released:['jade','ظهرت للطالب'], partial:['cyan','جزئي — يدوي مستني'] };
const state = { tab:'exams', q:'', group:'', status:'', examId:'', subStatus:'', rankScope:'group', rankGroup:'', rankGrade:'' };

const CSS = `
.ct{--ink:#04051a;--pane:#0e1332;--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);
 --txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--dim:#606d92;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--magenta:#ec4899;
 --jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 display:flex;flex-direction:column;gap:15px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.ct *{box-sizing:border-box}
.ct ::-webkit-scrollbar{width:10px;height:10px}
.ct ::-webkit-scrollbar-track{background:rgba(124,109,242,.08);border-radius:99px;margin:4px}
.ct ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.ct ::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--cyan),var(--iris2));background-clip:padding-box}
@keyframes ctIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.ct-a{animation:ctIn .42s cubic-bezier(.2,.85,.3,1) both}
.ct-tabs{display:flex;gap:7px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}
.ct-tabs::-webkit-scrollbar{display:none}
.ct-tab{flex:none;display:inline-flex;align-items:center;gap:6px;padding:10px 17px;border-radius:99px;border:1px solid var(--line2);
 background:rgba(9,13,36,.7);color:var(--txt2);font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap;transition:.16s}
.ct-tab:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.ct-tab.on{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;border-color:transparent}
.ct-tab .bdg{font-family:'Poppins',monospace;font-size:9.5px;padding:2px 7px;border-radius:99px;background:rgba(239,68,68,.9);color:#fff}
.ct-bar{display:flex;align-items:center;gap:9px;flex-wrap:wrap;background:linear-gradient(135deg,rgba(14,19,50,.85),rgba(9,13,36,.7));border:1px solid var(--line);border-radius:14px;padding:12px 14px}
.ct-bar input,.ct-bar select{padding:10px 12px;border-radius:11px;border:1px solid var(--line2);background:rgba(4,6,26,.65);color:var(--txt);font-family:inherit;font-size:12.5px;font-weight:700}
.ct-bar input{flex:2;min-width:180px}
.ct-bar select{flex:1;min-width:140px;max-width:220px}
.ct-bar input:focus,.ct-bar select:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
.ct-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr));gap:13px;align-items:start}
.ct-card{background:linear-gradient(150deg,rgba(14,19,50,.88),rgba(9,13,36,.74));border:1px solid var(--line);border-radius:17px;
 padding:17px;display:flex;flex-direction:column;gap:12px;position:relative;overflow:hidden;transition:transform .22s,box-shadow .22s}
.ct-card:hover{transform:translateY(-3px);box-shadow:0 16px 38px rgba(2,4,18,.34)}
.ct-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--ch,var(--iris)),var(--ch2,var(--iris2)))}
.ct-card.pub{--ch:#34d399;--ch2:#10b981}
.ct-card.draft{--ch:#fbbf24;--ch2:#f59e0b}
.ct-ch{display:flex;align-items:flex-start;gap:9px;flex-wrap:wrap}
.ct-ch b{flex:1;min-width:130px;font-size:14.5px;font-weight:900;line-height:1.4}
.ct-pill{font-size:9.5px;font-weight:800;padding:4px 10px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap;display:inline-block}
.ct-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.ct-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.ct-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.ct-pill.cyan{background:rgba(34,211,238,.16);color:var(--cyan)}
.ct-pill.mute{background:rgba(150,164,190,.14);color:var(--mute)}
.ct-chips{display:flex;gap:5px;flex-wrap:wrap}
.ct-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}
.ct-st{background:rgba(4,6,26,.55);border:1px solid var(--line2);border-radius:11px;padding:9px 6px;text-align:center}
.ct-st b{display:block;font-family:'Poppins',monospace;font-size:17px;font-weight:800;color:var(--iris2);line-height:1.1}
.ct-st.jade b{color:var(--jade2)}.ct-st.amber b{color:var(--amber2)}.ct-st.rose b{color:var(--rose2)}
.ct-st span{display:block;font-size:8.5px;color:var(--mute);font-weight:700;margin-top:3px;line-height:1.3}
.ct-cover{height:7px;border-radius:99px;background:rgba(150,164,190,.16);overflow:hidden}
.ct-cover i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--jade2),var(--cyan));transition:width .8s}
.ct-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px dashed var(--line2);font-size:12px;flex-wrap:wrap}
.ct-line:last-child{border:none}
.ct-line span{color:var(--mute);font-weight:700}
.ct-line b{font-family:'Poppins',monospace;font-weight:800}
.ct-sub{font-size:10.5px;color:var(--mute);line-height:1.7}
.ct-acts{display:flex;gap:7px;flex-wrap:wrap}
.ct-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:96px;display:inline-flex;align-items:center;justify-content:center;gap:6px;
 padding:10px 14px;border-radius:11px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;
 font-size:11.5px;font-weight:800;cursor:pointer;text-decoration:none!important;transition:transform .18s,box-shadow .18s;box-shadow:0 6px 16px rgba(92,79,214,.3)}
.ct-btn:hover{transform:translateY(-2px);box-shadow:0 12px 26px rgba(92,79,214,.44)}
.ct-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669)}
.ct-btn.amber{background:linear-gradient(135deg,var(--amber2),#d97706);color:#231402}
.ct-btn.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c)}
.ct-btn.cyan{background:linear-gradient(135deg,var(--cyan),#0891b2)}
.ct-btn.gh{background:rgba(9,13,36,.72);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.ct-btn.gh:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.ct-btn.sm{padding:8px 12px;font-size:11px;min-width:0;flex:0 0 auto;border-radius:10px}
.ct-btn:disabled{opacity:.42;pointer-events:none}
.ct-tbl{border:1px solid var(--line);border-radius:14px;overflow:auto;max-height:58vh;background:rgba(4,6,26,.5);scrollbar-width:thin;scrollbar-color:var(--iris) rgba(124,109,242,.08)}
.ct-tbl table{width:100%;border-collapse:collapse;font-size:12px;min-width:600px}
.ct-tbl th{background:linear-gradient(180deg,rgba(124,109,242,.22),rgba(124,109,242,.09));padding:11px 10px;text-align:start;font-size:10px;font-weight:800;position:sticky;top:0;z-index:2;white-space:nowrap}
.ct-tbl td{padding:10px;border-top:1px solid var(--line2)}
.ct-tbl tbody tr:hover td{background:rgba(124,109,242,.06)}
.ct-person{display:flex;align-items:center;gap:9px;min-width:0}
.ct-person b{display:block;font-size:12.5px;font-weight:800}
.ct-person small{display:block;font-size:10px;color:var(--mute);font-family:'Poppins',monospace}
.ct-prog{display:flex;align-items:center;gap:8px;min-width:110px}
.ct-prog .bar{flex:1;height:7px;border-radius:99px;background:rgba(150,164,190,.18);overflow:hidden}
.ct-prog .bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--jade2),var(--cyan))}
.ct-prog b{font-family:'Poppins',monospace;font-size:11.5px;font-weight:800}
.ct-empty{text-align:center;padding:34px;color:var(--mute);font-size:13px}
.ct-empty i{font-style:normal;font-size:36px;display:block;margin-bottom:9px}
.ct-note{border-radius:12px;padding:11px 14px;font-size:11.5px;line-height:1.85;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.ct-note b{color:var(--iris2)}
.ct-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}
.ct-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}
.ct-note.rose{background:rgba(239,68,68,.08);border-color:rgba(248,113,113,.3)}
.eb{display:flex;flex-direction:column;gap:14px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.eb *{box-sizing:border-box}
.eb-sec{background:rgba(4,6,26,.5);border:1px solid var(--line2);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:11px}
.eb-sh{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.eb-sh b{flex:1;min-width:120px;font-size:13.5px;font-weight:900}
.eb-2{display:grid;grid-template-columns:1fr 1fr;gap:11px}
.eb-3{display:grid;grid-template-columns:repeat(3,1fr);gap:11px}
.eb-f{display:flex;flex-direction:column;gap:5px}
.eb-f label{font-size:11px;font-weight:800;color:var(--txt2)}
.eb-f input,.eb-f select,.eb-f textarea{width:100%;padding:11px 13px;border-radius:11px;border:1px solid var(--line2);background:rgba(4,6,26,.7);color:var(--txt);font-family:inherit;font-size:13.5px;font-weight:600;transition:.18s}
.eb-f input:focus,.eb-f select:focus,.eb-f textarea:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
.eb-f textarea{resize:vertical;min-height:58px;line-height:1.7}
.eb-f small{font-size:9.5px;color:var(--dim);line-height:1.55}
.eb-chk{display:flex;align-items:center;gap:9px;font-size:12px;font-weight:700;cursor:pointer;padding:10px 12px;border:1px solid var(--line2);border-radius:11px;background:rgba(4,6,26,.5);transition:.16s}
.eb-chk:hover{border-color:rgba(167,139,250,.4)}
.eb-chk.on{border-color:rgba(251,191,36,.5);background:rgba(245,158,11,.08)}
.eb-chk input{width:18px;height:18px;accent-color:var(--amber);flex:none;cursor:pointer}
.eb-q{background:linear-gradient(150deg,rgba(14,19,50,.9),rgba(9,13,36,.76));border:1px solid var(--line);border-radius:15px;padding:14px;display:flex;flex-direction:column;gap:11px;position:relative}
.eb-q::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;border-radius:3px 0 0 3px;background:linear-gradient(180deg,var(--qh,var(--iris)),var(--qh2,var(--iris2)))}
.eb-q.photo{--qh:#fbbf24;--qh2:#f59e0b}
.eb-q.manual{--qh:#22d3ee;--qh2:#0891b2}
.eb-qh{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.eb-qn{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;font-family:'Poppins',monospace;font-size:13px;font-weight:800;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;flex:none}
.eb-qh select{flex:1;min-width:130px;padding:9px 11px;border-radius:10px;border:1px solid var(--line2);background:rgba(4,6,26,.7);color:var(--txt);font-family:inherit;font-size:12px;font-weight:800}
.eb-qh input[type=number]{width:68px;padding:9px;border-radius:10px;border:1px solid var(--line2);background:rgba(4,6,26,.7);color:var(--amber2);font-family:'Poppins',monospace;font-size:13px;font-weight:800;text-align:center}
.eb-x{width:30px;height:30px;border-radius:9px;border:1px solid rgba(248,113,113,.35);background:rgba(239,68,68,.14);color:var(--rose2);cursor:pointer;font-size:13px;flex:none;transition:.16s}
.eb-x:hover{background:rgba(239,68,68,.28);transform:rotate(90deg)}
.eb-mv{width:28px;height:28px;border-radius:8px;border:1px solid var(--line2);background:rgba(9,13,36,.6);color:var(--mute);cursor:pointer;font-size:11px;flex:none;transition:.16s}
.eb-mv:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.eb-hint{font-size:10px;color:var(--dim);line-height:1.6;padding:7px 10px;border-radius:9px;background:rgba(124,109,242,.08);border:1px solid rgba(167,139,250,.2)}
.eb-opt{display:flex;align-items:center;gap:9px}
.eb-opt input[type=radio],.eb-opt input[type=checkbox]{width:19px;height:19px;accent-color:var(--jade);flex:none;cursor:pointer}
.eb-opt input[type=text]{flex:1;padding:10px 12px;border-radius:10px;border:1px solid var(--line2);background:rgba(4,6,26,.7);color:var(--txt);font-family:inherit;font-size:13px;font-weight:600}
.eb-opt input[type=text]:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.15)}
.eb-opt .oi{width:24px;height:24px;border-radius:7px;display:grid;place-items:center;font-family:'Poppins',monospace;font-size:11px;font-weight:800;background:rgba(150,164,190,.14);color:var(--mute);flex:none}
.eb-opt.correct .oi{background:linear-gradient(135deg,var(--jade2),var(--jade));color:#fff}
.eb-opt.correct input[type=text]{border-color:rgba(52,211,153,.45)}
.eb-tf{display:flex;gap:9px}
.eb-tf label{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;padding:12px;border-radius:12px;border:1px solid var(--line2);background:rgba(4,6,26,.5);cursor:pointer;font-size:13px;font-weight:800;transition:.18s}
.eb-tf label.on{border-color:var(--jade2);background:rgba(16,185,129,.12);color:var(--jade2)}
.eb-tf input{width:18px;height:18px;accent-color:var(--jade);cursor:pointer}
.eb-add{width:100%;padding:11px;border-radius:11px;border:1px dashed rgba(167,139,250,.4);background:rgba(124,109,242,.08);color:var(--iris2);font-family:inherit;font-size:12px;font-weight:800;cursor:pointer;transition:.18s}
.eb-add:hover{background:rgba(124,109,242,.16);border-color:rgba(167,139,250,.65)}
.eb-total{display:flex;align-items:center;justify-content:space-between;gap:11px;padding:12px 14px;border-radius:12px;background:linear-gradient(120deg,rgba(16,185,129,.13),rgba(34,211,238,.06));border:1px solid rgba(52,211,153,.32);font-size:12.5px;font-weight:800;flex-wrap:wrap}
.eb-total b{font-family:'Poppins',monospace;font-size:17px;color:var(--jade2)}
.eb-err{border-radius:11px;padding:10px 13px;font-size:11.5px;font-weight:700;line-height:1.7;background:rgba(239,68,68,.1);border:1px solid rgba(248,113,113,.35);color:var(--rose2)}
.ct-shots{display:flex;gap:7px;flex-wrap:wrap;margin-top:8px}
.ct-shots img{width:74px;height:74px;object-fit:cover;border-radius:10px;border:1px solid var(--line);cursor:zoom-in;transition:transform .18s}
.ct-shots img:hover{transform:scale(1.07);border-color:rgba(167,139,250,.6)}
.ct-ans{background:rgba(4,6,26,.55);border:1px solid var(--line2);border-radius:11px;padding:10px 12px;font-size:12px;line-height:1.8;color:var(--txt2);white-space:pre-wrap;word-break:break-word;margin-top:7px}
.ct-model{background:rgba(16,185,129,.08);border:1px solid rgba(52,211,153,.28);border-radius:11px;padding:10px 12px;font-size:11.5px;line-height:1.8;color:var(--jade2);margin-top:7px}
.ct-fb{background:rgba(124,109,242,.1);border:1px solid rgba(167,139,250,.28);border-radius:10px;padding:8px 11px;font-size:11px;line-height:1.7;color:var(--iris2);margin-top:7px}
.ct-mq{border:1px solid var(--line2);border-radius:12px;padding:12px;background:rgba(4,6,26,.45);display:flex;flex-direction:column;gap:7px}
.ct-mq.pending{border-color:rgba(251,191,36,.4);background:rgba(245,158,11,.06)}
.ct-mq.done{border-color:rgba(52,211,153,.4);background:rgba(16,185,129,.06)}
.ct-mq b{font-size:12.5px;font-weight:800;line-height:1.5}
.ct-quick{display:flex;gap:6px;flex-wrap:wrap;margin-top:9px}
.nt{display:flex;flex-direction:column;gap:12px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.nt-ch{display:flex;align-items:flex-start;gap:11px;padding:12px 14px;border:1px solid var(--line2);border-radius:13px;background:rgba(4,6,26,.5);cursor:pointer;transition:.16s}
.nt-ch:hover{border-color:rgba(167,139,250,.45)}
.nt-ch.on{border-color:rgba(52,211,153,.5);background:rgba(16,185,129,.08)}
.nt-ch.off{opacity:.45}
.nt-ch input{width:19px;height:19px;accent-color:var(--jade);flex:none;margin-top:2px;cursor:pointer}
.nt-ch .ni{font-size:19px;flex:none;line-height:1.2}
.nt-ch .nx{flex:1;min-width:0}
.nt-ch .nx b{display:block;font-size:12.5px;font-weight:800}
.nt-ch .nx small{display:block;font-size:10.5px;color:var(--mute);margin-top:2px;line-height:1.6}
.nt-ch .nc{font-family:'Poppins',monospace;font-size:12px;font-weight:800;color:var(--iris2);flex:none}
@media (max-width:640px){.eb-2,.eb-3{grid-template-columns:1fr}.ct-grid{grid-template-columns:1fr}.ct-tbl{max-height:none}
 .ct-bar input,.ct-bar select{flex:1 1 100%;max-width:100%}.ct-stats{grid-template-columns:repeat(2,1fr)}}
`;
function css(){ if(document.getElementById('ctCss')) return; const s=document.createElement('style'); s.id='ctCss'; s.textContent=CSS; document.head.appendChild(s); }

/* ── helpers ── */
const studentsOf = gid => (repo.get('groups',gid)?.studentIds||[]).map(id=>repo.get('users',id)).filter(Boolean);
function examStats(e){
  const students = studentsOf(e.groupId);
  const rows = repo.query('examAttempts', a=>a.refId===e.id && a.refType!=='practice');
  const byStudent = new Map();
  rows.forEach(a=>{ const p=byStudent.get(a.studentId); if(!p||num(a.at)>num(p.at)) byStudent.set(a.studentId,a); });
  const opened = students.filter(s=>byStudent.has(s.id));
  const notOpened = students.filter(s=>!byStudent.has(s.id));
  const rel = [...byStudent.values()].filter(a=>a.status==='released');
  const avg = rel.length?Math.round(rel.reduce((s,a)=>s+num(a.pct),0)/rel.length):0;
  const pending = [...byStudent.values()].reduce((s,a)=>s+Math.max(0,num(a.manualCount)-num(a.manualGraded)),0);
  return { students, rows, byStudent, opened, notOpened, rel, avg, pending,
    cover: students.length?Math.round(opened.length*100/students.length):0 };
}
function pushNotify(ids,{title,message,type='info',section='exams',priority='high',meta={}}){
  const uniq=[...new Set(ids)].filter(Boolean);
  for(const t of uniq){
    const id='nt_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
    repo.set('notifications',id,{ id, targetUserId:t, title, message, type, priority,
      meta:{ event:'exam:published', section, ...meta }, read:false, reads:{}, at:Date.now() });
    EventBus.publish('notify:new',repo.get('notifications',id));
  }
  EventBus.publish('notify:changed',{count:uniq.length});
  return uniq.length;
}
function queueWA(entries,text){
  let n=0;
  for(const e of entries){
    const phone=String(e.phone||'').replace(/\D/g,'');
    if(phone.length<10) continue;
    const id='wq_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
    repo.set('waQueue',id,{ id, phone:phone.startsWith('0')?'2'+phone:phone, name:e.name||'', text, status:'pending', at:Date.now(), source:'exam-notify' });
    n++;
  }
  EventBus.publish('wa:queue',{count:n});
  return n;
}

/* ═════════ hub ═════════ */
export async function mountContentHub(el, opts={}){
  css();
  if(opts.tab) state.tab=opts.tab;
  const me = opts.user || auth.getCurrentUser();
  const groups = groupsInScope(me);
  const gids = new Set(groups.map(g=>g.id));
  const attempts = repo.query('examAttempts', a=>a.refType!=='practice' && (!gids.size||gids.has(a.groupId)));
  const waiting = attempts.filter(a=>a.status!=='released').length;
  const manualPending = attempts.reduce((s,a)=>s+Math.max(0,num(a.manualCount)-num(a.manualGraded)),0);
  const tabs=[['exams','📝 الامتحانات'],['submissions','📥 التسليمات'],['rankings','🏆 الترتيب'],['offline','✍️ رصد أوفلاين'],['results','📊 النتائج']];
  el.innerHTML=`<div class="ct">
    <div class="pg-head"><div><h2>📝 الإنشاء والتقدير</h2><p class="pg-sub">توقيت لكل سؤال أو للامتحان · مقالي وتصوير الحل · إفراج فوري أو بعد اعتمادك</p></div>
      ${state.tab==='exams'?'<div class="hub-row-actions"><button class="ct-btn jade" data-new>➕ امتحان جديد</button></div>':''}</div>
    <div class="ct-tabs">${tabs.map(([k,l])=>`<button class="ct-tab ${state.tab===k?'on':''}" data-tab="${k}">${l}${k==='submissions'&&waiting?`<span class="bdg">${waiting}</span>`:''}</button>`).join('')}</div>
    ${manualPending?`<div class="ct-note amber">🖊️ <b>${manualPending}</b> إجابة يدوية (مقالي أو صورة حل) مستنية تصحيح.</div>`:''}
    <div id="ctBody"></div></div>`;
  const re=()=>mountContentHub(el,opts);
  el.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{ state.tab=b.dataset.tab; re(); });
  el.querySelector('[data-new]')?.addEventListener('click',()=>builder(null,groups,re));
  const body=el.querySelector('#ctBody');
  if(state.tab==='exams') examsTab(body,groups,gids,re);
  else if(state.tab==='submissions') subsTab(body,groups,gids,re);
  else if(state.tab==='rankings') rankTab(body,groups,re);
  else if(state.tab==='offline') offlineTab(body,groups,gids,re);
  else resultsTab(body,gids,re);
  paintAvatars(body).catch(()=>{});
}
export const mountExamsHub = mountContentHub;
export const mountGradingHub = mountContentHub;

/* ═════════ exams ═════════ */
function examsTab(body,groups,gids,re){
  let exams = repo.query('exams', e=>e.kind!=='practice' && (!gids.size||gids.has(e.groupId)));
  if(state.group) exams=exams.filter(e=>e.groupId===state.group);
  if(state.status==='pub') exams=exams.filter(e=>e.published);
  if(state.status==='draft') exams=exams.filter(e=>!e.published);
  if(state.q){ const k=state.q.toLowerCase(); exams=exams.filter(e=>String(e.title||'').toLowerCase().includes(k)); }
  exams.sort((a,b)=>num(b.at)-num(a.at));
  body.innerHTML=`<div class="ct">
    <div class="ct-bar">
      <input id="ctQ" placeholder="🔎 اسم الامتحان…" value="${esc(state.q)}">
      <select id="ctG"><option value="">كل المجموعات</option>${groups.map(g=>`<option value="${esc(g.id)}" ${state.group===g.id?'selected':''}>${esc(g.name)}</option>`).join('')}</select>
      <select id="ctS"><option value="">كل الحالات</option><option value="pub" ${state.status==='pub'?'selected':''}>منشور</option><option value="draft" ${state.status==='draft'?'selected':''}>مسودة</option></select>
      <span class="ct-pill">${exams.length}</span>
    </div>
    ${exams.length?`<div class="ct-grid">${exams.map((e,i)=>{
      const g=repo.get('groups',e.groupId), S=examStats(e), t=timingOf(e), qs=e.questions||[];
      const manual=qs.filter(isManualQ).length, photo=qs.filter(q=>q.allowPhoto).length;
      return `<article class="ct-card ${e.published?'pub':'draft'} ct-a" style="animation-delay:${i*45}ms">
        <div class="ct-ch"><b>${esc(e.title)}</b><span class="ct-pill ${e.published?'jade':'amber'}">${e.published?'منشور':'مسودة'}</span></div>
        <div class="ct-sub">🗂️ ${esc(g?.name||'—')} · ${esc(g?.grade||'')}</div>
        <div class="ct-chips">
          <span class="ct-pill">${e.kind==='online'?'🖥️ أونلاين':'📄 أوفلاين'}</span>
          ${e.kind==='online'?`<span class="ct-pill cyan">${t.mode==='total'?'⏱️ '+t.totalMin+' د للكل':'⏲️ '+t.perQuestionSec+'ث للسؤال'}</span>
            <span class="ct-pill">${qs.length} سؤال</span>
            ${manual?`<span class="ct-pill amber">🖊️ ${manual} يدوي</span>`:''}
            ${photo?`<span class="ct-pill amber">📸 ${photo} تصوير</span>`:''}
            <span class="ct-pill ${releaseOf(e)==='instant'?'jade':'cyan'}">${releaseOf(e)==='instant'?'الدرجة فورية':'بعد اعتمادك'}</span>`:''}
          <span class="ct-pill">${num(e.points)} درجة</span>
        </div>
        <div class="ct-stats">
          <div class="ct-st"><b>${S.students.length}</b><span>طالب بالمجموعة</span></div>
          <div class="ct-st jade"><b>${S.opened.length}</b><span>سلّموا</span></div>
          <div class="ct-st ${S.notOpened.length?'amber':'jade'}"><b>${S.notOpened.length}</b><span>لسه</span></div>
          <div class="ct-st"><b>${S.avg}%</b><span>المتوسط</span></div>
        </div>
        <div class="ct-cover"><i style="width:${S.cover}%"></i></div>
        <div class="ct-sub">التغطية <b>${S.cover}%</b> · ظهرت لـ <b>${S.rel.length}</b>${S.pending?` · <b>${S.pending}</b> إجابة مستنية تصحيح`:''}</div>
        ${!e.published?'<div class="ct-note amber">⚠️ مسودة — الطلاب مش شايفينه. اضغط «نشر» عشان يوصلهم إشعار.</div>':''}
        ${e.published&&!S.students.length?'<div class="ct-note rose">⛔ المجموعة فاضية — مفيش طالب هيوصله الامتحان.</div>':''}
        <div class="ct-acts">
          <button class="ct-btn gh sm" data-edit="${esc(e.id)}">✏️ تعديل</button>
          <button class="ct-btn ${e.published?'amber':'jade'} sm" data-pub="${esc(e.id)}">${e.published?'⏸️ إخفاء':'🚀 نشر'}</button>
          <button class="ct-btn cyan sm" data-who="${esc(e.id)}">👀 مين فتح</button>
          ${e.kind==='online'?`<button class="ct-btn sm" data-subs="${esc(e.id)}">📥 التسليمات</button>`:`<button class="ct-btn sm" data-off="${esc(e.id)}">✍️ رصد</button>`}
          <button class="ct-btn gh sm" data-nt="${esc(e.id)}">📣 بلّغ</button>
          <button class="ct-btn rose sm" data-del="${esc(e.id)}">🗑️</button>
        </div></article>`;
    }).join('')}</div>`:'<div class="ct-card ct-empty"><i>📝</i>مفيش امتحانات — اضغط «امتحان جديد»</div>'}
  </div>`;
  let t=0;
  body.querySelector('#ctQ').oninput=e=>{ clearTimeout(t); const v=e.target.value,c=e.target.selectionStart; t=setTimeout(()=>{ state.q=v; re(); const n=body.querySelector('#ctQ'); if(n){n.focus();try{n.setSelectionRange(c,c);}catch{}} },220); };
  body.querySelector('#ctG').onchange=e=>{ state.group=e.target.value; re(); };
  body.querySelector('#ctS').onchange=e=>{ state.status=e.target.value; re(); };
  body.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>builder(repo.get('exams',b.dataset.edit),groups,re));
  body.querySelectorAll('[data-pub]').forEach(b=>b.onclick=()=>{
    const e=repo.get('exams',b.dataset.pub);
    const next=!e.published;
    repo.set('exams',e.id,{ ...e, published:next, updatedAt:Date.now() });
    EventBus.publish('content:changed',{id:e.id});
    if(next){
      const students=studentsOf(e.groupId);
      const n=pushNotify(students.map(s=>s.id),{ title:'📝 امتحان جديد: '+e.title,
        message:`${repo.get('groups',e.groupId)?.name||''} · ${(e.questions||[]).length} سؤال · ${num(e.points)} درجة — افتح داشبوردك وابدأ`,
        type:'info', section:'exams', meta:{refId:e.id,groupId:e.groupId} });
      confetti(90); toast.success('اتنشر ووصل إشعار لـ'+n+' طالب 🚀');
    } else toast.info('اتخفى من الطلاب ⏸️');
    re();
  });
  body.querySelectorAll('[data-who]').forEach(b=>b.onclick=()=>whoModal(b.dataset.who,re));
  body.querySelectorAll('[data-subs]').forEach(b=>b.onclick=()=>{ state.examId=b.dataset.subs; state.tab='submissions'; re(); });
  body.querySelectorAll('[data-off]').forEach(b=>b.onclick=()=>{ state.examId=b.dataset.off; state.tab='offline'; re(); });
  body.querySelectorAll('[data-nt]').forEach(b=>b.onclick=()=>{
    const e=repo.get('exams',b.dataset.nt);
    notifyModal({ studentIds:studentsOf(e.groupId).map(s=>s.id), groupId:e.groupId, label:e.title, preset:'announce', exam:e });
  });
  body.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{
    const e=repo.get('exams',b.dataset.del);
    const n=repo.query('examAttempts',a=>a.refId===e.id).length;
    openModal({ title:'🗑️ حذف «'+e.title+'»',
      bodyHtml: modalNote(n?'عليه <b>'+n+'</b> محاولة — استخدم الإخفاء بدل الحذف.':'الامتحان هيتمسح نهائياً.'), submitLabel:'حذف',
      onSubmit:(d,close)=>{ if(n) throw new Error('عليه محاولات — استخدم الإخفاء');
        repo.remove('exams',e.id); EventBus.publish('content:changed',{deleted:e.id}); close(true); toast.info('اتمسح'); re(); }});
  });
}
function whoModal(examId,re){
  const e=repo.get('exams',examId); if(!e) return;
  const S=examStats(e);
  openModal({ title:'👀 '+e.title+' — مين فتح ومين لأ', wide:true, submitLabel:false,
    bodyHtml:`<div class="ct">
      <div class="ct-stats">
        <div class="ct-st"><b>${S.students.length}</b><span>طالب</span></div>
        <div class="ct-st jade"><b>${S.opened.length}</b><span>سلّموا</span></div>
        <div class="ct-st amber"><b>${S.notOpened.length}</b><span>لسه</span></div>
        <div class="ct-st"><b>${S.cover}%</b><span>التغطية</span></div>
      </div>
      ${S.notOpened.length?`<div class="ct-note amber">لسه <b>${S.notOpened.length}</b> طالب ما فتحوش الامتحان.</div>
        <div class="ct-acts"><button class="ct-btn amber" data-remind>📣 ذكّر اللي ما فتحوش</button></div>`:'<div class="ct-note jade">🎉 كل الطلاب سلّموا</div>'}
      <div class="ct-tbl"><table><thead><tr><th>الطالب</th><th>الحالة</th><th>الدرجة</th><th>الوقت</th></tr></thead>
        <tbody>${S.students.map(s=>{ const a=S.byStudent.get(s.id);
          return `<tr><td><div class="ct-person">${avatarHTML(s,{size:30})}<div><b>${esc(s.name)}</b><small>${esc(s.code||'')}</small></div></div></td>
            <td>${a?`<span class="ct-pill ${(STATUS[a.status]||['mute'])[0]}">${(STATUS[a.status]||['','—'])[1]}</span>`:'<span class="ct-pill amber">ما فتحش</span>'}</td>
            <td>${a?num(a.score)+'/'+num(a.max):'—'}</td><td>${a?fmtT(a.timeSpentSec):'—'}</td></tr>`; }).join('')||'<tr><td colspan="4">مفيش طلاب في المجموعة</td></tr>'}</tbody></table></div>
    </div>`,
    onOpen:R=>{
      paintAvatars(R,S.students).catch(()=>{});
      R.querySelector('[data-remind]')?.addEventListener('click',()=>{
        R.closest('.efx-backdrop')?.querySelector('.efx-x')?.click();
        setTimeout(()=>notifyModal({ studentIds:S.notOpened.map(s=>s.id), groupId:e.groupId, label:'تذكير — '+e.title, preset:'remind', exam:e }),220);
      });
    }});
}

/* ═════════ builder ═════════ */
function blankQ(type='mcq'){
  const q={ id:uid('q_'), type, text:'', points:1, allowPhoto:false };
  if(type==='mcq'){ q.options=['','','','']; q.answer=0; }
  if(type==='multi'){ q.options=['','','','']; q.answers=[0]; }
  if(type==='tf') q.answer=true;
  if(type==='short') q.answers=[''];
  if(type==='order') q.items=['',''];
  if(type==='essay') q.modelAnswer='';
  return q;
}
function migrateQ(raw){
  const type=canon(raw?.type);
  const q={ id:raw?.id||uid('q_'), type, text:String(raw?.text||''), points:Math.max(0.5,num(raw?.points,1)), allowPhoto:!!raw?.allowPhoto, sec:num(raw?.sec,0)||undefined };
  if(type==='mcq'){ const o=Array.isArray(raw?.options)?raw.options.map(String):[]; q.options=o.length>=2?o:['','','','']; q.answer=Math.min(q.options.length-1,Math.max(0,num(raw?.answer,0))); }
  if(type==='multi'){ const o=Array.isArray(raw?.options)?raw.options.map(String):[]; q.options=o.length>=2?o:['','','','']; q.answers=Array.isArray(raw?.answers)&&raw.answers.length?raw.answers.map(Number):[0]; }
  if(type==='tf') q.answer=!(raw?.answer===false||raw?.answer==='false');
  if(type==='short'){ const a=Array.isArray(raw?.answers)?raw.answers.map(String):(raw?.answer?[String(raw.answer)]:['']); q.answers=a.length?a:['']; }
  if(type==='order'){ const it=Array.isArray(raw?.items)?raw.items.map(String):[]; q.items=it.length>=2?it:['','']; }
  if(type==='essay') q.modelAnswer=String(raw?.modelAnswer||raw?.rubric||'');
  return q;
}
function builder(exam,groups,done){
  if(!groups.length){ toast.warning('اعمل مجموعة الأول'); return; }
  const t=timingOf(exam);
  const D={ title:exam?.title||'', groupId:exam?.groupId||groups[0].id, kind:exam?.kind||'online',
    timingMode:t.mode, totalMin:t.totalMin, perQuestionSec:t.perQuestionSec, release:releaseOf(exam),
    passPct:num(exam?.passPct,75), reward:num(exam?.reward?.pass,5), allowRetry:!!exam?.allowRetry,
    shuffle:exam?.shuffle!==false, maxViolations:num(exam?.maxViolations,3), published:!!exam?.published,
    points:num(exam?.points,100), questions:(exam?.questions?.length?exam.questions:[blankQ('mcq')]).map(migrateQ) };
  const qHTML=(q,i)=>{
    const ty=T(q.type); let ed='';
    if(q.type==='mcq'||q.type==='multi'){
      const multi=q.type==='multi', correct=multi?q.answers:[q.answer];
      ed=`<div class="eb-f"><label>الاختيارات — ${multi?'علّم كل الصح':'علّم الصح'}</label>
        ${q.options.map((o,oi)=>`<div class="eb-opt ${correct.includes(oi)?'correct':''}" data-opt="${i}:${oi}">
          <input type="${multi?'checkbox':'radio'}" name="ebC${i}" data-correct="${i}:${oi}" ${correct.includes(oi)?'checked':''}>
          <span class="oi">${oi+1}</span><input type="text" data-choice="${i}:${oi}" value="${esc(o)}" placeholder="الاختيار ${oi+1}">
          ${q.options.length>2?`<button class="eb-x" data-rmopt="${i}:${oi}">✕</button>`:''}</div>`).join('')}
        <button class="eb-add" data-addopt="${i}">➕ اختيار</button></div>`;
    } else if(q.type==='tf'){
      ed=`<div class="eb-f"><label>الإجابة الصحيحة</label><div class="eb-tf">
        <label class="${q.answer===true?'on':''}"><input type="radio" name="ebT${i}" data-tf="${i}:1" ${q.answer===true?'checked':''}>✅ صح</label>
        <label class="${q.answer===false?'on':''}"><input type="radio" name="ebT${i}" data-tf="${i}:0" ${q.answer===false?'checked':''}>❌ غلط</label></div></div>`;
    } else if(q.type==='short'){
      ed=`<div class="eb-f"><label>الإجابات المقبولة</label>
        ${q.answers.map((a,ai)=>`<div class="eb-opt"><span class="oi">${ai+1}</span><input type="text" data-accept="${i}:${ai}" value="${esc(a)}" placeholder="إجابة ${ai+1}">
          ${q.answers.length>1?`<button class="eb-x" data-rmaccept="${i}:${ai}">✕</button>`:''}</div>`).join('')}
        <button class="eb-add" data-addaccept="${i}">➕ إجابة بديلة</button><small>المقارنة بتتجاهل حالة الأحرف والمسافات</small></div>`;
    } else if(q.type==='order'){
      ed=`<div class="eb-f"><label>العناصر بالترتيب الصحيح</label>
        ${q.items.map((x,xi)=>`<div class="eb-opt"><span class="oi">${xi+1}</span><input type="text" data-item="${i}:${xi}" value="${esc(x)}" placeholder="العنصر ${xi+1}">
          <button class="eb-mv" data-moveitem="${i}:${xi}:-1">▲</button><button class="eb-mv" data-moveitem="${i}:${xi}:1">▼</button>
          ${q.items.length>2?`<button class="eb-x" data-rmitem="${i}:${xi}">✕</button>`:''}</div>`).join('')}
        <button class="eb-add" data-additem="${i}">➕ عنصر</button></div>`;
    } else {
      ed=`<div class="eb-f"><label>الإجابة النموذجية / معايير التصحيح</label><textarea data-model="${i}" rows="3" placeholder="النقاط المطلوبة وتوزيع الدرجات">${esc(q.modelAnswer)}</textarea><small>بتظهرلك وإنت بتصحّح</small></div>`;
    }
    const manual=!ty.auto||q.allowPhoto;
    return `<div class="eb-q ${q.allowPhoto?'photo':manual?'manual':''}" data-q="${i}">
      <div class="eb-qh"><span class="eb-qn">${i+1}</span>
        <select data-type="${i}">${TYPES.map(x=>`<option value="${x.key}" ${q.type===x.key?'selected':''}>${x.icon} ${x.ar}</option>`).join('')}</select>
        <input type="number" min="0.5" step="0.5" data-points="${i}" value="${q.points}" title="الدرجة">
        <span data-secwrap="${i}" style="display:${D.timingMode==='perQuestion'?'':'none'}"><input type="number" min="5" data-sec="${i}" value="${num(q.sec,D.perQuestionSec)}" style="width:68px;padding:9px;border-radius:10px;border:1px solid var(--line2);background:rgba(4,6,26,.7);color:var(--cyan);font-family:'Poppins',monospace;font-weight:800;text-align:center"></span>
        <button class="eb-mv" data-moveq="${i}:-1">▲</button><button class="eb-mv" data-moveq="${i}:1">▼</button>
        <button class="eb-x" data-rmq="${i}">✕</button></div>
      <div class="eb-hint">${ty.icon} ${ty.auto?'⚡ تصحيح تلقائي':'🖊️ تصحيح يدوي'}${q.allowPhoto?' · 📸 الطالب يصوّر حلّه':''}</div>
      <div class="eb-f"><label>نص السؤال</label><textarea data-text="${i}" rows="2" placeholder="اكتب السؤال…">${esc(q.text)}</textarea></div>
      ${ed}
      <label class="eb-chk ${q.allowPhoto?'on':''}"><input type="checkbox" data-photo="${i}" ${q.allowPhoto?'checked':''}> 📸 السماح بتصوير الحل المكتوب</label>
      ${q.allowPhoto?'<div class="ct-note amber">درجة السؤال ده هتظهر للطالب <b>بعد التصحيح</b> حتى لو الإفراج فوري.</div>':''}
    </div>`;
  };
  const renderQs=R=>{
    R.querySelector('#ebQs').innerHTML=D.questions.map(qHTML).join('');
    const tot=R.querySelector('#ebTotal'); if(tot) tot.textContent=D.questions.reduce((s,q)=>s+num(q.points,1),0);
    const cnt=R.querySelector('#ebCount'); if(cnt) cnt.textContent=D.questions.length;
    const mc=R.querySelector('#ebManual'); if(mc) mc.textContent=D.questions.filter(isManualQ).length;
    wireQs(R);
  };
  const wireQs=R=>{
    R.querySelectorAll('[data-text]').forEach(x=>x.oninput=()=>D.questions[+x.dataset.text].text=x.value);
    R.querySelectorAll('[data-points]').forEach(x=>x.oninput=()=>{ D.questions[+x.dataset.points].points=Math.max(0.5,num(x.value,1)); const t=R.querySelector('#ebTotal'); if(t) t.textContent=D.questions.reduce((s,q)=>s+num(q.points,1),0); });
    R.querySelectorAll('[data-sec]').forEach(x=>x.oninput=()=>D.questions[+x.dataset.sec].sec=num(x.value,0)||undefined);
    R.querySelectorAll('[data-choice]').forEach(x=>x.oninput=()=>{ const [i,o]=x.dataset.choice.split(':').map(Number); D.questions[i].options[o]=x.value; });
    R.querySelectorAll('[data-accept]').forEach(x=>x.oninput=()=>{ const [i,a]=x.dataset.accept.split(':').map(Number); D.questions[i].answers[a]=x.value; });
    R.querySelectorAll('[data-item]').forEach(x=>x.oninput=()=>{ const [i,j]=x.dataset.item.split(':').map(Number); D.questions[i].items[j]=x.value; });
    R.querySelectorAll('[data-model]').forEach(x=>x.oninput=()=>D.questions[+x.dataset.model].modelAnswer=x.value);
    R.querySelectorAll('[data-type]').forEach(x=>x.onchange=()=>{ const i=+x.dataset.type,old=D.questions[i],f=blankQ(x.value);
      f.id=old.id; f.text=old.text; f.points=old.points; f.sec=old.sec; f.allowPhoto=old.allowPhoto; D.questions[i]=f; renderQs(R); R.querySelector(`[data-q="${i}"] [data-text]`)?.focus(); });
    R.querySelectorAll('[data-photo]').forEach(x=>x.onchange=()=>{ D.questions[+x.dataset.photo].allowPhoto=x.checked; renderQs(R); });
    R.querySelectorAll('[data-correct]').forEach(x=>x.onchange=()=>{ const [i,o]=x.dataset.correct.split(':').map(Number); const q=D.questions[i];
      if(q.type==='multi'){ const k=q.answers.indexOf(o); x.checked?(k<0&&q.answers.push(o)):(k>=0&&q.answers.splice(k,1)); if(!q.answers.length) q.answers=[o]; } else q.answer=o;
      R.querySelectorAll(`[data-opt^="${i}:"]`).forEach(row=>{ const oi=+row.dataset.opt.split(':')[1]; row.classList.toggle('correct',q.type==='multi'?q.answers.includes(oi):q.answer===oi); }); });
    R.querySelectorAll('[data-tf]').forEach(x=>x.onchange=()=>{ const [i,v]=x.dataset.tf.split(':').map(Number); D.questions[i].answer=v===1;
      x.closest('.eb-tf').querySelectorAll('label').forEach(l=>l.classList.toggle('on',l.contains(x))); });
    R.querySelectorAll('[data-addopt]').forEach(x=>x.onclick=()=>{ D.questions[+x.dataset.addopt].options.push(''); renderQs(R); });
    R.querySelectorAll('[data-rmopt]').forEach(x=>x.onclick=()=>{ const [i,o]=x.dataset.rmopt.split(':').map(Number); const q=D.questions[i]; q.options.splice(o,1);
      if(q.type==='multi'){ q.answers=q.answers.filter(a=>a!==o).map(a=>a>o?a-1:a); if(!q.answers.length) q.answers=[0]; }
      else { if(q.answer>=q.options.length) q.answer=q.options.length-1; else if(q.answer>o) q.answer--; } renderQs(R); });
    R.querySelectorAll('[data-addaccept]').forEach(x=>x.onclick=()=>{ D.questions[+x.dataset.addaccept].answers.push(''); renderQs(R); });
    R.querySelectorAll('[data-rmaccept]').forEach(x=>x.onclick=()=>{ const [i,a]=x.dataset.rmaccept.split(':').map(Number); D.questions[i].answers.splice(a,1); renderQs(R); });
    R.querySelectorAll('[data-additem]').forEach(x=>x.onclick=()=>{ D.questions[+x.dataset.additem].items.push(''); renderQs(R); });
    R.querySelectorAll('[data-rmitem]').forEach(x=>x.onclick=()=>{ const [i,j]=x.dataset.rmitem.split(':').map(Number); D.questions[i].items.splice(j,1); renderQs(R); });
    R.querySelectorAll('[data-moveitem]').forEach(x=>x.onclick=()=>{ const [i,j,d]=x.dataset.moveitem.split(':').map(Number); const a=D.questions[i].items,k=j+d; if(k<0||k>=a.length) return; [a[j],a[k]]=[a[k],a[j]]; renderQs(R); });
    R.querySelectorAll('[data-moveq]').forEach(x=>x.onclick=()=>{ const [i,d]=x.dataset.moveq.split(':').map(Number); const j=i+d; if(j<0||j>=D.questions.length) return; [D.questions[i],D.questions[j]]=[D.questions[j],D.questions[i]]; renderQs(R); });
    R.querySelectorAll('[data-rmq]').forEach(x=>x.onclick=()=>{ if(D.questions.length<=1){ toast.warning('لازم سؤال واحد على الأقل'); return; } D.questions.splice(+x.dataset.rmq,1); renderQs(R); });
  };
  const validate=()=>{
    const errs=[];
    if(!D.title.trim()) errs.push('اكتب عنوان الامتحان');
    if(D.kind==='online'){
      if(!D.questions.length) errs.push('ضيف سؤال واحد على الأقل');
      D.questions.forEach((q,i)=>{ const n=i+1;
        if(!q.text.trim()) errs.push(`سؤال ${n}: النص فاضي`);
        if(q.type==='mcq'||q.type==='multi'){
          if(q.options.filter(o=>o.trim()).length<2) errs.push(`سؤال ${n}: محتاج اختيارين`);
          const c=q.type==='multi'?q.answers:[q.answer];
          if(!c.some(k=>q.options[k]?.trim())) errs.push(`سؤال ${n}: علّم إجابة صحيحة غير فاضية`);
        }
        if(q.type==='short'&&!q.answers.some(a=>a.trim())) errs.push(`سؤال ${n}: اكتب إجابة مقبولة`);
        if(q.type==='order'&&q.items.filter(x=>x.trim()).length<2) errs.push(`سؤال ${n}: محتاج عنصرين`);
        if(q.type==='essay'&&!q.allowPhoto&&!q.modelAnswer.trim()) errs.push(`سؤال ${n}: اكتب معايير التصحيح`);
      });
    } else if(!(D.points>0)) errs.push('الدرجة الكلية لازم أكبر من صفر');
    return errs;
  };
  openModal({
    title:exam?'✏️ تعديل امتحان':'📝 امتحان جديد', wide:true, submitLabel:exam?'💾 حفظ':'✅ إنشاء',
    bodyHtml:`<div class="eb">
      <div class="eb-sec"><div class="eb-sh"><b>📋 الأساسي</b></div>
        <div class="eb-f"><label>عنوان الامتحان</label><input id="ebTitle" value="${esc(D.title)}" placeholder="امتحان الوحدة الأولى"></div>
        <div class="eb-2">
          <div class="eb-f"><label>المجموعة</label><select id="ebGroup">${groups.map(g=>`<option value="${esc(g.id)}" ${D.groupId===g.id?'selected':''}>${esc(g.name)} · ${(g.studentIds||[]).length} طالب</option>`).join('')}</select><small id="ebCountHint"></small></div>
          <div class="eb-f"><label>النوع</label><select id="ebKind"><option value="online" ${D.kind==='online'?'selected':''}>🖥️ أونلاين</option><option value="offline" ${D.kind==='offline'?'selected':''}>📄 أوفلاين (رصد يدوي)</option></select></div>
        </div></div>
      <div class="eb-sec" id="ebOnline">
        <div class="eb-sh"><b>⏱️ التوقيت</b></div>
        <div class="eb-f"><label>نظام التوقيت</label><select id="ebTM"><option value="total" ${D.timingMode==='total'?'selected':''}>وقت عام للامتحان كله</option><option value="perQuestion" ${D.timingMode==='perQuestion'?'selected':''}>وقت لكل سؤال لوحده</option></select></div>
        <div class="eb-2">
          <div class="eb-f" id="ebTotalWrap"><label>مدة الامتحان (دقيقة)</label><input type="number" id="ebMin" min="1" value="${D.totalMin}"></div>
          <div class="eb-f" id="ebPerWrap"><label>الوقت الافتراضي للسؤال (ثانية)</label><input type="number" id="ebSec" min="5" value="${D.perQuestionSec}"></div>
        </div>
        <div class="ct-note" id="ebTHint"></div>
        <div class="eb-sh" style="margin-top:4px"><b>📤 ظهور الدرجة</b></div>
        <div class="eb-f"><label>الدرجة تظهر</label><select id="ebRel"><option value="instant" ${D.release==='instant'?'selected':''}>فوراً بعد تسليم الطالب</option><option value="approval" ${D.release==='approval'?'selected':''}>بعد ما أعتمدها أنا</option></select></div>
        <div class="ct-note">لو فيها يدوي: الطالب يشوف التلقائي فوراً (لو فوري) واليدوي «قيد التصحيح».</div>
        <div class="eb-3">
          <div class="eb-f"><label>درجة النجاح (%)</label><input type="number" id="ebPass" min="0" max="100" value="${D.passPct}"></div>
          <div class="eb-f"><label>نقاط مكافأة النجاح</label><input type="number" id="ebReward" min="0" value="${D.reward}"></div>
          <div class="eb-f"><label>أقصى مخالفات</label><input type="number" id="ebViol" min="1" value="${D.maxViolations}"></div>
        </div>
        <div class="eb-2">
          <label class="eb-chk ${D.allowRetry?'on':''}"><input type="checkbox" id="ebRetry" ${D.allowRetry?'checked':''}> السماح بإعادة المحاولة</label>
          <label class="eb-chk ${D.shuffle?'on':''}"><input type="checkbox" id="ebShuffle" ${D.shuffle?'checked':''}> خلط الأسئلة والاختيارات</label>
        </div>
        <div class="eb-sh" style="margin-top:4px"><b>🧩 الأسئلة</b><span class="ct-pill" id="ebCount">${D.questions.length}</span><span class="ct-pill amber">🖊️ <span id="ebManual">0</span> يدوي</span></div>
        <div id="ebQs" style="display:flex;flex-direction:column;gap:12px"></div>
        <button class="eb-add" id="ebAddQ">➕ سؤال جديد</button>
        <div class="eb-total"><span>إجمالي الدرجة</span><b id="ebTotal">0</b></div>
      </div>
      <div class="eb-sec" id="ebOffline"><div class="eb-f"><label>الدرجة الكلية</label><input type="number" id="ebPoints" min="1" value="${D.points}"></div></div>
      <label class="eb-chk ${D.published?'on':''}"><input type="checkbox" id="ebPub" ${D.published?'checked':''}> 🚀 منشور للطلاب فوراً (هيوصلهم إشعار)</label>
      <div id="ebErr"></div>
    </div>`,
    onOpen:R=>{
      const g=id=>R.querySelector('#'+id);
      const hint=()=>{ const n=(repo.get('groups',g('ebGroup').value)?.studentIds||[]).length;
        g('ebCountHint').textContent = n?`هيوصل لـ ${n} طالب`:'⚠️ المجموعة فاضية'; };
      const syncKind=()=>{ const on=g('ebKind').value==='online'; R.querySelector('#ebOnline').style.display=on?'':'none'; R.querySelector('#ebOffline').style.display=on?'none':''; };
      const syncT=()=>{ const per=g('ebTM').value==='perQuestion';
        R.querySelector('#ebTotalWrap').style.display=per?'none':''; R.querySelector('#ebPerWrap').style.display=per?'':'none';
        R.querySelector('#ebTHint').textContent=per?'كل سؤال له مؤقت مستقل — لو الوقت خلص بيتنقل للي بعده.':'مؤقت واحد للامتحان كله — الطالب يتنقل بحرية.';
        R.querySelectorAll('[data-secwrap]').forEach(w=>w.style.display=per?'':'none'); };
      g('ebTitle').oninput=e=>D.title=e.target.value;
      g('ebGroup').onchange=e=>{ D.groupId=e.target.value; hint(); };
      g('ebKind').onchange=e=>{ D.kind=e.target.value; syncKind(); };
      g('ebTM').onchange=e=>{ D.timingMode=e.target.value; syncT(); };
      g('ebMin').oninput=e=>D.totalMin=Math.max(1,num(e.target.value,30));
      g('ebSec').oninput=e=>D.perQuestionSec=Math.max(5,num(e.target.value,45));
      g('ebRel').onchange=e=>D.release=e.target.value;
      g('ebPass').oninput=e=>D.passPct=Math.min(100,Math.max(0,num(e.target.value,75)));
      g('ebReward').oninput=e=>D.reward=Math.max(0,num(e.target.value,0));
      g('ebViol').oninput=e=>D.maxViolations=Math.max(1,num(e.target.value,3));
      g('ebPoints').oninput=e=>D.points=Math.max(1,num(e.target.value,100));
      const chk=(id,key)=>{ const n=g(id); n.onchange=()=>{ D[key]=n.checked; n.closest('.eb-chk').classList.toggle('on',n.checked); }; };
      chk('ebRetry','allowRetry'); chk('ebShuffle','shuffle'); chk('ebPub','published');
      g('ebAddQ').onclick=()=>{ D.questions.push(blankQ('mcq')); renderQs(R); syncT(); R.querySelector(`[data-q="${D.questions.length-1}"] [data-text]`)?.focus(); };
      renderQs(R); syncKind(); syncT(); hint();
      setTimeout(()=>g('ebTitle').focus(),90);
    },
    onSubmit:(d,close,R)=>{
      const errs=validate();
      if(errs.length){ R.querySelector('#ebErr').innerHTML=`<div class="eb-err">⛔ ${errs.slice(0,6).map(esc).join('<br>')}</div>`;
        R.querySelector('#ebErr').scrollIntoView({behavior:'smooth',block:'nearest'}); throw new Error(errs[0]); }
      const online=D.kind==='online';
      const questions=online?D.questions.map(q=>{
        const o={ id:q.id, type:q.type, text:q.text.trim(), points:num(q.points,1), allowPhoto:!!q.allowPhoto };
        if(q.sec) o.sec=q.sec;
        if(q.type==='mcq'){ o.options=q.options.map(x=>x.trim()).filter(Boolean); o.answer=Math.min(q.answer,o.options.length-1); }
        if(q.type==='multi'){ o.options=q.options.map(x=>x.trim()).filter(Boolean); o.answers=q.answers.filter(a=>a<o.options.length); if(!o.answers.length) o.answers=[0]; }
        if(q.type==='tf') o.answer=q.answer===true;
        if(q.type==='short') o.answers=q.answers.map(x=>x.trim()).filter(Boolean);
        if(q.type==='order') o.items=q.items.map(x=>x.trim()).filter(Boolean);
        if(q.type==='essay') o.modelAnswer=q.modelAnswer.trim();
        return o;
      }):[];
      const id=exam?.id||uid('ex_');
      const wasPublished=!!exam?.published;
      const doc={ id, title:D.title.trim(), groupId:D.groupId, kind:D.kind, published:D.published,
        timing:{mode:D.timingMode,totalMin:D.totalMin,perQuestionSec:D.perQuestionSec}, duration:D.totalMin,
        release:D.release, passPct:D.passPct, reward:{pass:D.reward}, allowRetry:D.allowRetry, shuffle:D.shuffle,
        maxViolations:D.maxViolations, points:online?questions.reduce((s,q)=>s+num(q.points,1),0):D.points,
        questions, hasManual:questions.some(isManualQ), hasPhoto:questions.some(q=>q.allowPhoto),
        by:auth.getCurrentUser()?.id||null, at:exam?.at||Date.now(), updatedAt:Date.now() };
      repo.set('exams',id,doc);
      EventBus.publish('content:changed',{id});
      if(D.published&&!wasPublished){
        const n=pushNotify(studentsOf(D.groupId).map(s=>s.id),{ title:'📝 امتحان جديد: '+doc.title,
          message:`${repo.get('groups',D.groupId)?.name||''} · ${questions.length} سؤال · ${doc.points} درجة`,
          section:'exams', meta:{refId:id,groupId:D.groupId} });
        toast.success('اتعمل واتنشر لـ'+n+' طالب 🚀');
      } else toast.success((exam?'اتحفظ':'اتعمل')+' «'+doc.title+'» ✅');
      close(true); confetti(110); done?.();
    }});
}

/* ═════════ submissions ═════════ */
function attemptView(a){
  const pq=a.perQuestion||[];
  const manualAll=pq.filter(x=>x.manual===true||!T(canon(x.type)).auto||x.hasPhoto);
  const graded=manualAll.filter(x=>x.manualDone===true).length;
  return { manualAll, graded, pending:manualAll.length-graded };
}
function subsTab(body,groups,gids,re){
  const exams=repo.query('exams',e=>e.kind==='online'&&(!gids.size||gids.has(e.groupId))).sort((a,b)=>num(b.at)-num(a.at));
  if(!state.examId||!exams.some(e=>e.id===state.examId)) state.examId=exams[0]?.id||'';
  let rows=repo.query('examAttempts',a=>a.refType!=='practice'&&a.kind==='online'&&(!state.examId||a.refId===state.examId)&&(!gids.size||gids.has(a.groupId)));
  if(state.subStatus) rows=rows.filter(a=>a.status===state.subStatus);
  rows.sort((a,b)=>num(b.at)-num(a.at));
  const releasable=rows.filter(a=>a.status!=='released'&&attemptView(a).pending===0);
  const exam=repo.get('exams',state.examId);
  const S=exam?examStats(exam):null;
  body.innerHTML=exams.length?`<div class="ct">
    <div class="ct-bar">
      <select id="sbExam">${exams.map(e=>`<option value="${esc(e.id)}" ${e.id===state.examId?'selected':''}>${esc(e.title)}</option>`).join('')}</select>
      <select id="sbStatus"><option value="">كل الحالات</option>${Object.entries(STATUS).map(([k,v])=>`<option value="${k}" ${state.subStatus===k?'selected':''}>${v[1]}</option>`).join('')}</select>
      <button class="ct-btn jade sm" data-rel-all ${releasable.length?'':'disabled'}>📤 أفرج عن الكل (${releasable.length})</button>
      <button class="ct-btn cyan sm" data-nt-all ${rows.length?'':'disabled'}>📣 إشعار للكل</button>
    </div>
    ${S?`<div class="ct-stats">
      <div class="ct-st"><b>${S.students.length}</b><span>طالب</span></div>
      <div class="ct-st jade"><b>${S.opened.length}</b><span>سلّموا</span></div>
      <div class="ct-st amber"><b>${S.notOpened.length}</b><span>لسه</span></div>
      <div class="ct-st"><b>${S.avg}%</b><span>المتوسط</span></div></div>`:''}
    ${rows.length?`<div class="ct-grid">${rows.map((a,i)=>{
      const s=repo.get('users',a.studentId), V=attemptView(a);
      const st=a.status==='submitted'&&a.partialReleased?'partial':a.status;
      const [cls,label]=STATUS[st]||['mute',a.status];
      return `<article class="ct-card ct-a" style="animation-delay:${i*40}ms">
        <div class="ct-ch">${avatarHTML(s,{size:38})}<div style="flex:1;min-width:0"><b>${esc(s?.name||'طالب')}</b>
          <div class="ct-sub">${new Date(a.at).toLocaleString('ar-EG')} · ${fmtT(a.timeSpentSec)}${a.autoSubmitted?' · تسليم تلقائي':''}</div></div>
          <span class="ct-pill ${cls}">${label}</span></div>
        <div class="ct-chips">
          <span class="ct-pill">تلقائي ${num(a.autoScore)}/${num(a.autoMax)}</span>
          ${V.manualAll.length?`<span class="ct-pill ${V.pending?'amber':'jade'}">🖊️ ${V.graded}/${V.manualAll.length}</span>`:''}
          ${a.hasPhoto?'<span class="ct-pill amber">📸 صور</span>':''}
          ${a.violations?`<span class="ct-pill rose">⚠️ ${a.violations}</span>`:''}
          <span class="ct-pill ${num(a.pct)>=num(a.passPct,75)?'jade':'rose'}">${a.status==='released'||a.status==='graded'?num(a.pct)+'%':'—'}</span>
        </div>
        <div class="ct-acts">
          <button class="ct-btn gh sm" data-review="${esc(a.id)}">📋 الإجابات</button>
          ${V.pending?`<button class="ct-btn amber sm" data-grade="${esc(a.id)}">🖊️ صحّح (${V.pending})</button>`:''}
          ${a.status!=='released'?`<button class="ct-btn jade sm" data-rel="${esc(a.id)}" ${V.pending?'disabled':''}>📤 أفرج</button>`:'<span class="ct-pill jade">ظهرت ✅</span>'}
          <button class="ct-btn cyan sm" data-nt="${esc(a.id)}">📣</button>
        </div></article>`;
    }).join('')}</div>`:'<div class="ct-card ct-empty"><i>📥</i>مفيش تسليمات لسه</div>'}
  </div>`:'<div class="ct-card ct-empty"><i>📝</i>اعمل امتحان أونلاين الأول</div>';
  body.querySelector('#sbExam')?.addEventListener('change',e=>{ state.examId=e.target.value; re(); });
  body.querySelector('#sbStatus')?.addEventListener('change',e=>{ state.subStatus=e.target.value; re(); });
  body.querySelector('[data-rel-all]')?.addEventListener('click',()=>releaseFlow(releasable.map(a=>a.id),re,{label:releasable.length+' طالب',groupId:state.examId?repo.get('exams',state.examId)?.groupId:null}));
  body.querySelector('[data-nt-all]')?.addEventListener('click',()=>notifyModal({studentIds:rows.map(a=>a.studentId),groupId:exam?.groupId,label:'طلاب الامتحان',preset:'released',attempts:rows}));
  body.querySelectorAll('[data-grade]').forEach(b=>b.onclick=()=>gradeFlow(b.dataset.grade,re));
  body.querySelectorAll('[data-rel]').forEach(b=>b.onclick=()=>releaseFlow([b.dataset.rel],re,{label:repo.get('users',repo.get('examAttempts',b.dataset.rel)?.studentId)?.name||'الطالب'}));
  body.querySelectorAll('[data-nt]').forEach(b=>b.onclick=()=>{ const a=repo.get('examAttempts',b.dataset.nt); notifyModal({studentIds:[a.studentId],groupId:a.groupId,label:repo.get('users',a.studentId)?.name||'الطالب',preset:'released',attempts:[a]}); });
  body.querySelectorAll('[data-review]').forEach(b=>b.onclick=()=>reviewModal(b.dataset.review,re));
  paintAvatars(body).catch(()=>{});
}
function gradeFlow(attemptId,done){
  const a=repo.get('examAttempts',attemptId), e=repo.get('exams',a.refId);
  const V=attemptView(a), targets=V.manualAll;
  if(!targets.length){ toast.info('مفيش إجابة يدوية'); return; }
  const scores={},notes={};
  targets.forEach(x=>{ scores[x.qid]=num(x.manualScore,0); notes[x.qid]=x.feedback||''; });
  openModal({ title:'🖊️ تصحيح — '+(repo.get('users',a.studentId)?.name||''), wide:true, submitLabel:'💾 حفظ التصحيح',
    bodyHtml:`<div class="eb">
      <div class="eb-sec"><div class="eb-sh"><b>${esc(a.examTitle||e?.title||'')}</b>
        <span class="ct-pill">تلقائي ${num(a.autoScore)}/${num(a.autoMax)}</span><span class="ct-pill amber">${V.pending} مستني</span></div>
        ${a.violations?`<div class="eb-err">⚠️ ${a.violations} مخالفة${a.autoSubmitted?' · تسليم تلقائي':''}</div>`:''}</div>
      ${targets.map((x,i)=>{ const q=(e?.questions||[]).find(y=>y.id===x.qid);
        return `<div class="eb-q ${x.hasPhoto?'photo':'manual'}">
          <div class="eb-qh"><span class="eb-qn">${i+1}</span><b style="flex:1;font-size:12.5px">${esc(x.text)}</b>
            <span class="ct-pill ${x.manualDone?'jade':'amber'}">${x.manualDone?'متصحّح':'مستني'}</span>
            <span class="ct-pill">${x.hasPhoto?'📸 صورة':'📄 مقالي'}</span></div>
          ${q?.modelAnswer?`<div class="ct-model"><b>النموذجية:</b> ${esc(q.modelAnswer)}</div>`:''}
          ${x.hasPhoto?`<div class="ct-shots" data-shots="${esc(x.qid)}"><span class="ct-sub">بيحمّل الصور…</span></div>`:`<div class="ct-ans">${esc(String(x.given||'— مفيش إجابة —'))}</div>`}
          <div class="eb-2">
            <div class="eb-f"><label>الدرجة (من ${num(x.max)})</label><input type="number" min="0" max="${num(x.max)}" step="0.25" data-score="${esc(x.qid)}" value="${scores[x.qid]}"></div>
            <div class="eb-f"><label>ملاحظة للطالب</label><input type="text" data-note="${esc(x.qid)}" value="${esc(notes[x.qid])}"></div>
          </div>
          <div class="ct-quick">${[0,.25,.5,.75,1].map(f=>`<button type="button" class="ct-btn gh sm" data-frac="${esc(x.qid)}:${f}">${Math.round(f*100)}%</button>`).join('')}</div>
        </div>`; }).join('')}
    </div>`,
    onOpen:R=>{
      targets.filter(x=>x.hasPhoto).forEach(async x=>{
        const host=R.querySelector(`[data-shots="${x.qid}"]`);
        const shots=await loadAnswerPhotos(attemptId,x.qid);
        if(!host) return;
        host.innerHTML=shots.length?shots.map(s=>`<img src="${s.dataUrl}" data-pg="${s.page}" alt="">`).join(''):'<span class="ct-pill rose">مفيش صورة</span>';
        host.querySelectorAll('[data-pg]').forEach(im=>im.onclick=()=>openAnswerViewer(attemptId,x.qid,{title:'حل الطالب',start:+im.dataset.pg}));
      });
      R.querySelectorAll('[data-frac]').forEach(b=>b.onclick=()=>{ const [qid,f]=b.dataset.frac.split(':'); const x=targets.find(y=>y.qid===qid);
        const inp=R.querySelector(`[data-score="${qid}"]`); if(inp) inp.value=Math.round(Number(f)*num(x.max)*100)/100; });
    },
    onSubmit:(d,close,R)=>{
      R.querySelectorAll('[data-score]').forEach(x=>scores[x.dataset.score]=Math.max(0,num(x.value,0)));
      R.querySelectorAll('[data-note]').forEach(x=>notes[x.dataset.note]=x.value);
      const pq=(a.perQuestion||[]).map(x=>{ if(!targets.some(y=>y.qid===x.qid)) return x;
        const sc=Math.min(num(x.max),scores[x.qid]);
        return { ...x, manualScore:sc, points:sc, manualDone:true, needsGrading:false, feedback:notes[x.qid], correct:sc>=num(x.max) }; });
      const manualScore=pq.filter(x=>x.manual).reduce((s,x)=>s+num(x.manualScore),0);
      const manualMax=pq.filter(x=>x.manual).reduce((s,x)=>s+num(x.max),0);
      const total=num(a.autoScore)+manualScore, max=num(a.autoMax)+manualMax||num(a.max);
      const allDone=pq.filter(x=>x.manual).every(x=>x.manualDone);
      const instant=releaseOf(e)==='instant';
      const status=allDone?(instant?'released':'graded'):'submitted';
      const patch={ ...a, perQuestion:pq, manualScore, manualMax, manualCount:pq.filter(x=>x.manual).length,
        manualGraded:pq.filter(x=>x.manual&&x.manualDone).length, score:total, max,
        pct:max>0?Math.round(total*100/max):0, status, gradedAt:Date.now(), gradedBy:auth.getCurrentUser()?.id||null,
        partialReleased:instant&&!allDone, releasedAt:status==='released'?Date.now():a.releasedAt };
      repo.set('examAttempts',attemptId,patch);
      EventBus.publish('grades:approved',{id:attemptId});
      if(status==='released') pushNotify([a.studentId],{ title:'📝 درجتك اتصححت', message:`${a.examTitle}: ${total}/${max} (${patch.pct}%)`, type:patch.pct>=num(a.passPct,75)?'success':'info', section:'grades' });
      close(true); confetti(status==='released'?110:70);
      toast.success(status==='released'?'اتصحح والدرجة ظهرت 🎉':'اتصحح ✅ — مستني الإفراج');
      done?.();
    }});
}
function releaseFlow(ids,done,{label='الطلاب',groupId=null}={}){
  const list=ids.map(id=>repo.get('examAttempts',id)).filter(Boolean);
  if(!list.length){ toast.info('مفيش تسليمات جاهزة'); return; }
  const gid=groupId||list[0].groupId;
  openModal({ title:'📤 إفراج عن الدرجات', wide:true, submitLabel:'📤 أفرج وابعت',
    bodyHtml: modalNote(`هتظهر الدرجة لـ <b>${list.length}</b> طالب. اللي فيه يدوي متصححش هيتخطّى.`)+
      `<div class="eb"><div class="eb-f"><label>رسالة إضافية (اختياري)</label><textarea id="rlMsg" rows="2"></textarea></div></div>`,
    onSubmit:(d,close,R)=>{
      const msg=R.querySelector('#rlMsg').value.trim();
      let ok=0,skipped=0; const released=[];
      for(const a of list){ if(attemptView(a).pending){ skipped++; continue; }
        repo.set('examAttempts',a.id,{ ...a, status:'released', releasedAt:Date.now(), releasedBy:auth.getCurrentUser()?.id||null, releaseNote:msg });
        released.push(a); ok++; }
      EventBus.publish('grades:approved',{count:ok});
      close(true); confetti(120); toast.success('ظهرت لـ'+ok+' طالب'+(skipped?' · اتخطّى '+skipped:'')); done?.();
      if(released.length) setTimeout(()=>notifyModal({studentIds:released.map(a=>a.studentId),groupId:gid,label,preset:'released',attempts:released}),320);
    }});
}
function notifyModal({studentIds=[],groupId=null,label='الطلاب',preset='released',attempts=[],exam=null}){
  const ids=[...new Set(studentIds)].filter(Boolean);
  const students=ids.map(id=>repo.get('users',id)).filter(Boolean);
  const g=groupId?repo.get('groups',groupId):null;
  const parents=students.map(s=>{ const ph=String(s.parentPhone||'').replace(/\D/g,'');
    const acc=repo.query('users',u=>u.role==='parent'&&String(u.phone||'').replace(/\D/g,'').slice(-10)===ph.slice(-10))[0];
    return { student:s, phone:ph, account:acc }; }).filter(p=>p.phone.length>=10);
  const title0=exam?.title||attempts[0]?.examTitle||'الامتحان';
  const avg=attempts.length?Math.round(attempts.reduce((s,a)=>s+num(a.pct),0)/attempts.length):0;
  const defTitle=preset==='released'?'📝 درجتك في '+title0:preset==='remind'?'⏰ تذكير: '+title0:'📝 '+title0;
  const defMsg=preset==='released'
    ?(attempts.length===1?`درجتك في ${title0}: ${num(attempts[0].score)}/${num(attempts[0].max)} (${num(attempts[0].pct)}%)`:`نتيجة ${title0} اتنشرت — افتح داشبوردك.`)
    :preset==='remind'?`لسه ما فتحتش ${title0} — ادخل داشبوردك وابدأ قبل ما يقفل.`
    :`امتحان ${title0} متاح دلوقتي — ${exam?(exam.questions||[]).length+' سؤال · '+num(exam.points)+' درجة':''}`;
  const CH=[
    { key:'dash', icon:'🔔', ar:'إشعار داشبورد الطالب', hint:'بيظهر فوراً مع جرس', n:students.length },
    { key:'wa', icon:'💬', ar:'واتساب لكل طالب', hint:'بيدخل طابور الواتساب', n:students.filter(s=>String(s.phone||'').replace(/\D/g,'').length>=10).length },
    { key:'parent_dash', icon:'👨‍👩‍👦', ar:'إشعار ولي الأمر', hint:'لحسابات ولي الأمر المربوطة', n:parents.filter(p=>p.account).length },
    { key:'parent_wa', icon:'📱', ar:'واتساب ولي الأمر', hint:'طابور واتساب لأولياء الأمور', n:parents.length },
    { key:'group', icon:'👥', ar:'جروب المجموعة واتساب', hint:'بيفتح الجروب برسالة جاهزة', n:g?.whatsappLink?1:0 }
  ];
  const picked=new Set(['dash']);
  openModal({ title:'📣 إرسال إشعار — '+label, wide:true, submitLabel:'📨 ابعت',
    bodyHtml:`<div class="nt">
      ${modalNote('اختار قنوات الوصول. القناة اللي مالهاش مستلمين بتتعطّل.')}
      ${CH.map(c=>`<label class="nt-ch ${picked.has(c.key)?'on':''} ${c.n?'':'off'}"><input type="checkbox" data-c="${c.key}" ${picked.has(c.key)?'checked':''} ${c.n?'':'disabled'}>
        <span class="ni">${c.icon}</span><span class="nx"><b>${c.ar}</b><small>${c.hint}</small></span><span class="nc">${c.n}</span></label>`).join('')}
      <div class="eb-f"><label>العنوان</label><input id="ntTitle" value="${esc(defTitle)}"></div>
      <div class="eb-f"><label>الرسالة</label><textarea id="ntMsg" rows="3">${esc(defMsg)}</textarea><small>{name} {score} {max} {pct} بتتبدل لكل طالب</small></div>
      ${avg?`<div class="ct-note">متوسط المجموعة: <b>${avg}%</b></div>`:''}
    </div>`,
    onOpen:R=>R.querySelectorAll('[data-c]').forEach(x=>x.onchange=()=>{ x.checked?picked.add(x.dataset.c):picked.delete(x.dataset.c); x.closest('.nt-ch').classList.toggle('on',x.checked); }),
    onSubmit:(d,close,R)=>{
      const title=R.querySelector('#ntTitle').value.trim(), raw=R.querySelector('#ntMsg').value.trim();
      if(!title||!raw) throw new Error('اكتب العنوان والرسالة');
      if(!picked.size) throw new Error('اختار قناة واحدة على الأقل');
      const personal=s=>{ const a=attempts.find(x=>x.studentId===s.id);
        return raw.replace(/\{name\}/g,String(s.name||'').split(' ')[0]).replace(/\{score\}/g,a?num(a.score):'—').replace(/\{max\}/g,a?num(a.max):'—').replace(/\{pct\}/g,a?num(a.pct)+'%':'—'); };
      const done=[];
      if(picked.has('dash')){
        for(const s of students){ const id='nt_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
          repo.set('notifications',id,{ id, targetUserId:s.id, title, message:personal(s), type:'info', priority:'high', meta:{event:'exam:notify',section:'exams'}, read:false, reads:{}, at:Date.now() });
          EventBus.publish('notify:new',repo.get('notifications',id)); }
        done.push('🔔 '+students.length);
      }
      if(picked.has('wa')) done.push('💬 '+queueWA(students.map(s=>({phone:s.phone,name:s.name})),raw));
      if(picked.has('parent_dash')){ const accs=parents.filter(p=>p.account);
        for(const p of accs){ const id='nt_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
          repo.set('notifications',id,{ id, targetUserId:p.account.id, title, message:personal(p.student), type:'info', priority:'high', meta:{event:'exam:notify',section:'grades'}, read:false, reads:{}, at:Date.now() });
          EventBus.publish('notify:new',repo.get('notifications',id)); }
        done.push('👨‍👩‍👦 '+accs.length);
      }
      if(picked.has('parent_wa')) done.push('📱 '+queueWA(parents.map(p=>({phone:p.phone,name:p.student.parentName||('ولي أمر '+p.student.name)})),raw));
      EventBus.publish('notify:changed',{});
      close(true); confetti(80); toast.success('اتبعت: '+done.join(' · '));
      if(picked.has('group')&&g?.whatsappLink){
        const text=title+'\n\n'+raw.replace(/\{name\}/g,'أعزائي الطلاب')+(avg?'\n\nمتوسط المجموعة: '+avg+'%':'');
        setTimeout(()=>window.open(g.whatsappLink+(g.whatsappLink.includes('?')?'&':'?')+'text='+encodeURIComponent(text),'_blank','noopener'),400);
      }
    }});
}
function reviewModal(attemptId,done){
  const a=repo.get('examAttempts',attemptId), e=repo.get('exams',a.refId), pq=a.perQuestion||[];
  openModal({ title:'📋 إجابات — '+(repo.get('users',a.studentId)?.name||''), wide:true, submitLabel:false,
    bodyHtml:`<div class="eb">
      <div class="eb-sec"><div class="eb-sh"><b>${esc(a.examTitle||e?.title||'')}</b>
        <span class="ct-pill">${num(a.score)}/${num(a.max)} · ${num(a.pct)}%</span><span class="ct-pill">${fmtT(a.timeSpentSec)}</span>
        ${a.violations?`<span class="ct-pill rose">⚠️ ${a.violations}</span>`:''}</div>
        <div class="ct-chips"><span class="ct-pill">تلقائي ${num(a.autoScore)}/${num(a.autoMax)}</span>
          ${num(a.manualMax)?`<span class="ct-pill amber">يدوي ${num(a.manualScore)}/${num(a.manualMax)}</span>`:''}
          <span class="ct-pill ${a.status==='released'?'jade':'amber'}">${(STATUS[a.status]||['','—'])[1]}</span></div></div>
      ${pq.map((x,i)=>{ const q=(e?.questions||[]).find(y=>y.id===x.qid);
        const correctText=q?(q.type==='essay'?(q.modelAnswer||'—'):q.type==='tf'?(q.answer?'صح':'غلط'):q.type==='short'?(q.answers||[]).join(' / '):q.type==='order'?(q.items||[]).join(' ← '):q.type==='multi'?(q.answers||[]).map(k=>q.options?.[k]).join(' + '):q.options?.[q.answer]):'—';
        const givenText=x.hasPhoto?'📸 صورة مرفوعة':x.type==='essay'?String(x.given||'—'):x.type==='tf'?(String(x.given)==='true'?'صح':String(x.given)==='false'?'غلط':'—'):(x.type==='mcq'||x.type==='multi')?(Array.isArray(x.given)?x.given.map(k=>q?.options?.[k]).join(' + '):q?.options?.[x.given]??'—'):Array.isArray(x.given)?x.given.join(' ← '):String(x.given??'—');
        return `<div class="ct-mq ${x.manual?(x.manualDone?'done':'pending'):(x.correct?'done':'pending')}">
          <b>${i+1}. ${esc(x.text)}</b>
          <div class="ct-chips"><span class="ct-pill">${T(canon(x.type)).icon} ${T(canon(x.type)).ar}</span>
            <span class="ct-pill ${x.manual?'amber':'cyan'}">${x.manual?'🖊️ يدوي':'⚡ تلقائي'}</span>
            <span class="ct-pill">${num(x.points)}/${num(x.max)}</span><span class="ct-pill">${num(x.timeSec)}ث</span></div>
          ${x.hasPhoto?`<div class="ct-shots" data-rshots="${esc(x.qid)}"><span class="ct-sub">بيحمّل…</span></div>`:`<div class="ct-ans"><b>إجابته:</b> ${esc(givenText)}</div><div class="ct-model"><b>الصح:</b> ${esc(correctText)}</div>`}
          ${x.feedback?`<div class="ct-fb">💬 ${esc(x.feedback)}</div>`:''}</div>`; }).join('')}
      <div class="ct-acts">
        ${pq.some(x=>x.manual)?`<button class="ct-btn amber" data-grade>🖊️ صحّح / عدّل</button>`:''}
        ${a.status!=='released'?`<button class="ct-btn jade" data-rel ${attemptView(a).pending?'disabled':''}>📤 أفرج</button>`:''}
        <button class="ct-btn cyan" data-nt>📣 إشعار</button></div>
    </div>`,
    onOpen:R=>{
      pq.filter(x=>x.hasPhoto).forEach(async x=>{ const host=R.querySelector(`[data-rshots="${x.qid}"]`);
        const shots=await loadAnswerPhotos(attemptId,x.qid); if(!host) return;
        host.innerHTML=shots.length?shots.map(s=>`<img src="${s.dataUrl}" data-pg="${s.page}" alt="">`).join(''):'<span class="ct-pill rose">مفيش صورة</span>';
        host.querySelectorAll('[data-pg]').forEach(im=>im.onclick=()=>openAnswerViewer(attemptId,x.qid,{title:'حل الطالب',start:+im.dataset.pg})); });
      R.querySelector('[data-grade]')?.addEventListener('click',()=>{ R.closest('.efx-backdrop')?.querySelector('.efx-x')?.click(); setTimeout(()=>gradeFlow(attemptId,done),220); });
      R.querySelector('[data-rel]')?.addEventListener('click',()=>{ R.closest('.efx-backdrop')?.querySelector('.efx-x')?.click(); setTimeout(()=>releaseFlow([attemptId],done,{label:repo.get('users',a.studentId)?.name}),220); });
      R.querySelector('[data-nt]')?.addEventListener('click',()=>notifyModal({studentIds:[a.studentId],groupId:a.groupId,label:repo.get('users',a.studentId)?.name||'الطالب',preset:'released',attempts:[a]}));
    }});
}
function rankTab(body,groups,re){
  const grades=[...new Set(groups.map(g=>g.grade).filter(Boolean))];
  if(!state.rankGroup) state.rankGroup=groups[0]?.id||'';
  if(!state.rankGrade) state.rankGrade=grades[0]||'';
  const gids=new Set(groups.map(g=>g.id));
  let rows=repo.query('examAttempts',a=>a.status==='released'&&a.refType!=='practice'&&gids.has(a.groupId));
  if(state.rankScope==='group') rows=rows.filter(a=>a.groupId===state.rankGroup);
  else rows=rows.filter(a=>repo.get('groups',a.groupId)?.grade===state.rankGrade);
  const best=new Map();
  for(const a of rows){ const p=best.get(a.studentId); if(!p||num(a.pct)>num(p.pct)||(num(a.pct)===num(p.pct)&&num(a.timeSpentSec)<num(p.timeSpentSec))) best.set(a.studentId,a); }
  const list=[...best.values()].sort((x,y)=>num(y.pct)-num(x.pct)||num(x.timeSpentSec)-num(y.timeSpentSec));
  body.innerHTML=`<div class="ct">
    <div class="ct-bar">
      <button class="ct-btn ${state.rankScope==='group'?'':'gh'} sm" data-scope="group">👥 مجموعة</button>
      <button class="ct-btn ${state.rankScope==='grade'?'':'gh'} sm" data-scope="grade">🎓 الصف كامل</button>
      ${state.rankScope==='group'?`<select id="rkG">${groups.map(g=>`<option value="${esc(g.id)}" ${g.id===state.rankGroup?'selected':''}>${esc(g.name)}</option>`).join('')}</select>`
        :`<select id="rkGr">${grades.map(g=>`<option ${g===state.rankGrade?'selected':''}>${esc(g)}</option>`).join('')}</select>`}
      <span class="ct-pill">${list.length} طالب</span></div>
    ${list.length?`<div class="ct-tbl"><table><thead><tr><th>#</th><th>الطالب</th><th>المجموعة</th><th>النتيجة</th><th>الدرجة</th><th>الوقت</th></tr></thead>
      <tbody>${list.map((a,i)=>{ const s=repo.get('users',a.studentId);
        return `<tr><td>${['🥇','🥈','🥉'][i]||i+1}</td>
          <td><div class="ct-person">${avatarHTML(s,{size:32})}<div><b>${esc(s?.name||'—')}</b><small>${esc(s?.code||'')}</small></div></div></td>
          <td>${esc(repo.get('groups',a.groupId)?.name||'')}</td>
          <td><div class="ct-prog"><div class="bar"><i style="width:${num(a.pct)}%"></i></div><b>${num(a.pct)}%</b></div></td>
          <td>${num(a.score)}/${num(a.max)}</td><td>${fmtT(a.timeSpentSec)}</td></tr>`; }).join('')}</tbody></table></div>`
      :'<div class="ct-card ct-empty"><i>🏆</i>مفيش نتائج مفرّج عنها</div>'}</div>`;
  body.querySelectorAll('[data-scope]').forEach(b=>b.onclick=()=>{ state.rankScope=b.dataset.scope; re(); });
  body.querySelector('#rkG')?.addEventListener('change',e=>{ state.rankGroup=e.target.value; re(); });
  body.querySelector('#rkGr')?.addEventListener('change',e=>{ state.rankGrade=e.target.value; re(); });
  paintAvatars(body).catch(()=>{});
}
function offlineTab(body,groups,gids,re){
  const exams=repo.query('exams',e=>!gids.size||gids.has(e.groupId)).sort((a,b)=>num(b.at)-num(a.at));
  if(!exams.length){ body.innerHTML='<div class="ct-card ct-empty"><i>📄</i>اعمل امتحان الأول</div>'; return; }
  if(!state.examId||!exams.some(e=>e.id===state.examId)) state.examId=exams.find(e=>e.kind==='offline')?.id||exams[0].id;
  const exam=repo.get('exams',state.examId), students=studentsOf(exam.groupId);
  const prev={}; repo.query('examAttempts',a=>a.refId===exam.id).sort((a,b)=>num(a.at)-num(b.at)).forEach(a=>prev[a.studentId]=a);
  body.innerHTML=`<div class="ct"><div class="ct-card">
    <div class="ct-bar">
      <select id="ofExam">${exams.map(e=>`<option value="${esc(e.id)}" ${e.id===exam.id?'selected':''}>${esc(e.title)}</option>`).join('')}</select>
      <span class="ct-pill">الدرجة الكلية ${num(exam.points)}</span><span class="ct-pill">${students.length} طالب</span>
      <button class="ct-btn gh sm" data-full>الكل درجة كاملة</button><button class="ct-btn jade sm" data-save>💾 حفظ</button></div>
    <div class="ct-note">الرصد الأوفلاين بيتسجّل ويظهر للطالب فوراً مع إشعار.</div>
    ${students.length?`<div style="display:flex;flex-direction:column;gap:8px">${students.map(s=>`<div class="ct-bar" style="padding:9px 12px">
      ${avatarHTML(s,{size:30})}<b style="flex:1;min-width:110px;font-size:12.5px">${esc(s.name)}</b>
      <span class="ct-pill mute">${esc(s.code||'')}</span>
      ${prev[s.id]?`<span class="ct-pill jade">${num(prev[s.id].score)}/${num(prev[s.id].max)}</span>`:''}
      <input type="number" min="0" max="${num(exam.points)}" data-sid="${esc(s.id)}" value="${prev[s.id]?num(prev[s.id].score):''}" placeholder="—" style="width:86px;text-align:center;font-family:'Poppins',monospace;font-weight:800;color:var(--amber2)"></div>`).join('')}</div>`:'<div class="ct-empty">مفيش طلاب في المجموعة</div>'}
  </div></div>`;
  body.querySelector('#ofExam')?.addEventListener('change',e=>{ state.examId=e.target.value; re(); });
  body.querySelector('[data-full]')?.addEventListener('click',()=>body.querySelectorAll('[data-sid]').forEach(i=>i.value=num(exam.points)));
  body.querySelector('[data-save]')?.addEventListener('click',()=>{
    let n=0;
    body.querySelectorAll('[data-sid]').forEach(i=>{ if(i.value==='') return;
      const sid=i.dataset.sid, score=Math.min(num(exam.points),Math.max(0,num(i.value))), max=num(exam.points), pct=max>0?Math.round(score*100/max):0;
      const old=prev[sid], id=old?.id||uid('at_');
      repo.set('examAttempts',id,{ id, refId:exam.id, refType:'exam', kind:'offline', examTitle:exam.title, groupId:exam.groupId, studentId:sid,
        score, max, pct, autoScore:score, autoMax:max, manualScore:0, manualMax:0, manualCount:0, manualGraded:0, perQuestion:[],
        passPct:num(exam.passPct,75), status:'released', releasedAt:Date.now(), at:old?.at||Date.now(), timeSpentSec:0, violations:0, by:auth.getCurrentUser()?.id||null });
      pushNotify([sid],{ title:'📝 درجتك اتسجّلت', message:`${exam.title}: ${score}/${max} (${pct}%)`, type:pct>=num(exam.passPct,75)?'success':'info', section:'grades' });
      n++; });
    if(n){ EventBus.publish('grades:approved',{count:n}); confetti(90); toast.success('اتسجّلت '+n+' درجة ✅'); } else toast.info('مفيش درجات جديدة');
    re();
  });
  paintAvatars(body).catch(()=>{});
}
function resultsTab(body,gids,re){
  const rows=repo.query('examAttempts',a=>!gids.size||gids.has(a.groupId)).sort((a,b)=>num(b.at)-num(a.at)).slice(0,150);
  body.innerHTML=rows.length?`<div class="ct-tbl"><table><thead><tr><th>الطالب</th><th>الامتحان</th><th>الدرجة</th><th>%</th><th>الحالة</th><th></th></tr></thead>
    <tbody>${rows.map(a=>{ const st=a.status==='submitted'&&a.partialReleased?'partial':a.status; const [cls,label]=STATUS[st]||['mute',a.status];
      return `<tr><td><b>${esc(repo.get('users',a.studentId)?.name||'—')}</b></td>
        <td>${esc(a.examTitle||'')}<div class="ct-sub">${a.refType==='practice'?'🎯 تدريب':a.kind==='offline'?'أوفلاين':'أونلاين'}</div></td>
        <td>${num(a.score)}/${num(a.max)}</td><td><b>${num(a.pct)}%</b></td>
        <td><span class="ct-pill ${a.refType==='practice'?'mute':cls}">${a.refType==='practice'?'تدريب':label}</span></td>
        <td><button class="ct-btn gh sm" data-rev="${esc(a.id)}">تفاصيل</button></td></tr>`; }).join('')}</tbody></table></div>`
    :'<div class="ct-card ct-empty"><i>📊</i>مفيش محاولات لسه</div>';
  body.querySelectorAll('[data-rev]').forEach(b=>b.onclick=()=>reviewModal(b.dataset.rev,re));
}
export default mountContentHub;