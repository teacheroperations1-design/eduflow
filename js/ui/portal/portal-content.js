// Portal views — FULLY SELF-CONTAINED. Imports only confirmed core/domain modules.
// No theme.js, no cycles-cards, no motion — those broke the whole file before.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { childrenOf } from '../../domain/assignments.js';
import * as attendance from '../../domain/attendance.js';
import * as payments from '../../domain/payments.js';
import * as cycles from '../../domain/cycles.js';
import * as points from '../../domain/points.js';
import * as profile from '../../domain/profile.js';
import * as notify from '../../domain/notify.js';
import { schedulesOf, durationOf, fmt12, dayAr } from '../../domain/schedule.js';

const CSS = `
.pcw{--pc:#7b7bf3;--pc2:#a5a5ff;--ok:#22c55e;--wn:#f59e0b;--bd:#ef4444;--nf:#3b82f6;
  display:flex;flex-direction:column;gap:15px;font-family:var(--font-ar,'Cairo',sans-serif)}
.pcw *{box-sizing:border-box}
.pcw ::-webkit-scrollbar{width:9px;height:9px}
.pcw ::-webkit-scrollbar-track{background:rgba(123,123,243,.08);border-radius:99px}
.pcw ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--pc),var(--pc2));border-radius:99px}
@keyframes pcIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
.pcw-a{animation:pcIn .42s cubic-bezier(.2,.8,.3,1) both}
.pcw-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.pcw-bar h2{flex:1;min-width:150px;font-size:19px;font-weight:900;margin:0}
.pcw-in,.pcw-sel{padding:9px 13px;border-radius:11px;border:1px solid var(--border,rgba(148,163,184,.2));background:var(--input-bg,rgba(15,23,42,.6));color:var(--text,#f1f5f9);font-family:inherit;font-size:13px;font-weight:700;max-width:210px}
.pcw-num{font-family:var(--font-en,'Poppins',monospace)}
.pcw-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.pcw-k{position:relative;overflow:hidden;background:var(--surface,rgba(30,41,59,.55));border:1px solid var(--border,rgba(148,163,184,.18));border-radius:15px;padding:15px 12px;text-align:center;transition:transform .2s}
.pcw-k:hover{transform:translateY(-3px)}
.pcw-k::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--pc),var(--pc2))}
.pcw-k.ok::before{background:linear-gradient(180deg,#22c55e,#10b981)}
.pcw-k.wn::before{background:linear-gradient(180deg,#f59e0b,#ef4444)}
.pcw-k i{font-style:normal;font-size:19px;display:block}
.pcw-k b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:25px;font-weight:800;color:var(--pc);line-height:1.15;margin-top:2px}
.pcw-k.ok b{color:var(--ok)}.pcw-k.wn b{color:var(--wn)}
.pcw-k span{display:block;font-size:10.5px;color:var(--muted,#94a3b8);font-weight:700;margin-top:3px;line-height:1.4}
.pcw-sec{display:flex;align-items:center;gap:9px;flex-wrap:wrap;font-size:16px;font-weight:900}
.pcw-sec .sp{flex:1}
.pcw-pill{font-family:var(--font-en,'Poppins',monospace);font-size:10.5px;font-weight:800;padding:3px 11px;border-radius:99px;background:rgba(123,123,243,.16);color:var(--pc2);white-space:nowrap}
.pcw-pill.ok{background:rgba(34,197,94,.16);color:var(--ok)}
.pcw-pill.wn{background:rgba(245,158,11,.16);color:var(--wn)}
.pcw-pill.bd{background:rgba(239,68,68,.16);color:var(--bd)}
.pcw-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,348px),1fr));gap:14px;align-items:start}
.pcw-c{background:var(--surface,rgba(30,41,59,.55));border:1px solid var(--border,rgba(148,163,184,.18));border-radius:17px;padding:17px;display:flex;flex-direction:column;gap:12px;position:relative;overflow:hidden}
.pcw-c::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:4px;background:linear-gradient(180deg,var(--pc),var(--pc2))}
.pcw-c.ok::before{background:linear-gradient(180deg,#22c55e,#10b981)}
.pcw-c.wn::before{background:linear-gradient(180deg,#f59e0b,#d97706)}
.pcw-c.bd::before{background:linear-gradient(180deg,#ef4444,#dc2626)}
.pcw-ch{display:flex;align-items:flex-start;gap:9px;flex-wrap:wrap}
.pcw-ch b{flex:1;min-width:126px;font-size:15px;font-weight:900;line-height:1.4}
.pcw-sub{font-size:10.5px;color:var(--muted,#94a3b8);line-height:1.65}
.pcw-sub b{color:var(--pc2)}
.pcw-money{display:flex;align-items:baseline;justify-content:space-between;gap:11px;flex-wrap:wrap;background:var(--surface-solid,#0f172a);border:1px solid var(--border,rgba(148,163,184,.18));border-radius:13px;padding:13px 15px}
.pcw-money .l{font-size:11.5px;color:var(--muted,#94a3b8);font-weight:700;line-height:1.6}
.pcw-money .v{font-family:var(--font-en,'Poppins',monospace);font-size:23px;font-weight:800}
.pcw-c.ok .v{color:var(--ok)}.pcw-c.wn .v{color:var(--wn)}.pcw-c.bd .v{color:var(--bd)}
.pcw-prog{height:9px;border-radius:99px;background:rgba(148,163,184,.18);overflow:hidden}
.pcw-prog i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#22c55e,#16a34a);transition:width .8s cubic-bezier(.2,.8,.3,1)}
.pcw-plbl{display:flex;justify-content:space-between;font-size:10px;color:var(--muted,#94a3b8);font-weight:700;margin-top:4px}
.pcw-note{border-radius:12px;padding:10px 13px;font-size:11.5px;line-height:1.8;background:rgba(59,130,246,.09);border:1px solid rgba(59,130,246,.3);color:var(--text-2,#cbd5e1)}
.pcw-note.wn{background:rgba(245,158,11,.1);border-color:rgba(245,158,11,.35)}
.pcw-note.bd{background:rgba(239,68,68,.09);border-color:rgba(239,68,68,.35)}
.pcw-note b{color:var(--wn)}
.pcw-note .dt{font-family:var(--font-en,'Poppins',monospace);background:rgba(245,158,11,.18);color:var(--wn);padding:1px 8px;border-radius:99px;font-weight:800}
.pcw-lines{display:flex;flex-direction:column}
.pcw-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 0;border-bottom:1px dashed var(--border,rgba(148,163,184,.18));font-size:12px;flex-wrap:wrap}
.pcw-line:last-child{border:none}
.pcw-line span{color:var(--muted,#94a3b8);font-weight:700}
.pcw-line b{font-family:var(--font-en,'Poppins',monospace);font-weight:800}
.pcw-line b.due{color:var(--bd)}.pcw-line b.clr{color:var(--ok)}
.pcw-acts{display:flex;gap:7px;flex-wrap:wrap}
.pcw-btn{flex:1 1 auto;min-width:104px;display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:10px 14px;border-radius:11px;border:none;background:linear-gradient(135deg,var(--pc),#6d6df2);color:#fff;font-family:inherit;font-size:11.5px;font-weight:800;cursor:pointer;transition:transform .18s,box-shadow .18s;text-decoration:none!important}
.pcw-btn:hover{transform:translateY(-2px);box-shadow:0 10px 24px rgba(123,123,243,.32)}
.pcw-btn.ok{background:linear-gradient(135deg,#22c55e,#16a34a)}
.pcw-btn.nf{background:linear-gradient(135deg,#3b82f6,#2563eb)}
.pcw-btn.gh{background:var(--surface-solid,#0f172a);border:1px solid var(--border,rgba(148,163,184,.24));color:var(--text-2,#cbd5e1)}
.pcw-btn.gh:hover{border-color:var(--pc2);color:var(--pc2)}
.pcw-tbl{border:1px solid var(--border,rgba(148,163,184,.18));border-radius:14px;overflow:auto;max-height:420px;background:var(--surface-solid,#0f172a)}
.pcw-tbl table{width:100%;border-collapse:collapse;font-size:12px}
.pcw-tbl th{background:rgba(123,123,243,.14);padding:9px;text-align:start;font-size:10.5px;font-weight:800;position:sticky;top:0;z-index:1;white-space:nowrap}
.pcw-tbl td{padding:9px;border-top:1px solid var(--border,rgba(148,163,184,.14))}
.pcw-tbl .n{font-family:var(--font-en,'Poppins',monospace)}
.pcw-empty{text-align:center;padding:30px 18px;color:var(--muted,#94a3b8);font-size:13px}
.pcw-empty i{font-style:normal;font-size:36px;display:block;margin-bottom:8px}
.pcw-tabs{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}
.pcw-tabs::-webkit-scrollbar{display:none}
.pcw-tab{flex:none;padding:9px 15px;border-radius:99px;border:1px solid var(--border,rgba(148,163,184,.2));background:var(--surface-solid,#0f172a);color:var(--text-2,#cbd5e1);font-family:inherit;font-size:12px;font-weight:800;cursor:pointer;white-space:nowrap;transition:.16s}
.pcw-tab.on{background:linear-gradient(135deg,var(--pc),#6d6df2);color:#fff;border-color:transparent}
.pcw-sw{position:relative;width:46px;height:26px;flex:none}
.pcw-sw input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer;z-index:2}
.pcw-sw i{position:absolute;inset:0;border-radius:99px;background:rgba(148,163,184,.3);transition:.2s}
.pcw-sw i::after{content:"";position:absolute;top:3px;inset-inline-start:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:.2s}
.pcw-sw input:checked + i{background:linear-gradient(135deg,#22c55e,#16a34a)}
.pcw-sw input:checked + i::after{inset-inline-start:23px}
.pcw-photo{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.pcw-photo img,.pcw-photo .ph{width:78px;height:78px;border-radius:50%;object-fit:cover;flex:none;border:3px solid rgba(123,123,243,.4);background:linear-gradient(135deg,var(--pc),var(--pc2));display:grid;place-items:center;font-size:26px;font-weight:900;color:#fff}
.pcw-f{display:flex;flex-direction:column;gap:5px}
.pcw-f label{font-size:11.5px;font-weight:800;color:var(--text-2,#cbd5e1)}
.pcw-f input,.pcw-f textarea,.pcw-f select{padding:10px 13px;border-radius:11px;border:1px solid var(--border,rgba(148,163,184,.2));background:var(--input-bg,rgba(15,23,42,.6));color:var(--text,#f1f5f9);font-family:inherit;font-size:14px}
.pcw-f input:focus,.pcw-f textarea:focus{outline:none;border-color:var(--pc);box-shadow:0 0 0 3px rgba(123,123,243,.16)}
.pcw-f small{font-size:10px;color:var(--muted,#94a3b8)}
.pcw-2{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,208px),1fr));gap:11px}
.pcw-mh{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:4px}
.pcw-mh span{font-size:8.5px;text-align:center;color:var(--muted,#94a3b8);font-weight:800}
.pcw-map{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}
.pcw-d{aspect-ratio:1;border-radius:8px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;border:1px solid var(--border,rgba(148,163,184,.16));background:var(--surface-solid,#0f172a);font-size:9.5px;font-weight:800;color:var(--muted,#94a3b8);min-width:0;transition:transform .15s}
.pcw-d:hover{transform:scale(1.09)}
.pcw-d.bl{border:none;background:transparent}
.pcw-d.hs{border-color:rgba(148,163,184,.42);color:var(--text-2,#cbd5e1)}
.pcw-d.p{background:linear-gradient(135deg,#22c55e,#16a34a);border-color:transparent;color:#fff}
.pcw-d.a{background:linear-gradient(135deg,#ef4444,#dc2626);border-color:transparent;color:#fff}
.pcw-d.w{background:rgba(245,158,11,.2);border-color:rgba(245,158,11,.45);color:var(--wn)}
.pcw-d.c{background:repeating-linear-gradient(45deg,rgba(148,163,184,.16),rgba(148,163,184,.16) 3px,transparent 3px,transparent 6px);opacity:.72}
.pcw-d.td{box-shadow:0 0 0 2px var(--pc2)}
.pcw-d i{font-style:normal;font-family:var(--font-en,'Poppins',monospace);font-size:10.5px;line-height:1}
.pcw-d em{font-style:normal;font-size:6.5px;line-height:1;opacity:.94}
.pcw-lg{display:flex;gap:9px;flex-wrap:wrap;margin-top:8px;font-size:9px;color:var(--muted,#94a3b8);font-weight:700}
.pcw-lg span{display:inline-flex;align-items:center;gap:4px}
.pcw-lg i{width:9px;height:9px;border-radius:3px;flex:none}
.pcw-imgs{display:flex;gap:7px;flex-wrap:wrap}
.pcw-imgs img{width:88px;height:88px;object-fit:cover;border-radius:11px;border:1px solid var(--border);cursor:zoom-in;transition:transform .18s}
.pcw-imgs img:hover{transform:scale(1.06)}
.pcw-hw{background:rgba(245,158,11,.1);border:1px solid rgba(245,158,11,.3);color:var(--wn);border-radius:10px;padding:8px 12px;font-size:11.5px;line-height:1.7}
@media (max-width:640px){.pcw-grid{grid-template-columns:1fr}.pcw-kpis{grid-template-columns:repeat(2,1fr)}.pcw-k b{font-size:21px}.pcw-btn{flex:1 1 calc(50% - 4px);min-width:0}.pcw-in,.pcw-sel{max-width:100%;flex:1}.pcw-2{grid-template-columns:1fr}.pcw-d em{font-size:6px}}
`;
function css(){ if(document.getElementById('pcwCss')) return; const s = document.createElement('style'); s.id = 'pcwCss'; s.textContent = CSS; document.head.appendChild(s); }
const fmt = n => Number(n || 0).toLocaleString('en-US');
const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const JS_DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const first = s => String(s?.name || 'ابنك').trim().split(/\s+/)[0];
const teamOf = g => { const t = repo.get('users', g?.teacherId); return t?.name ? 'تيم ' + t.name : 'تيم الأستاذ'; };
const groupsOf = sid => repo.list('groups').filter(g => Array.isArray(g.studentIds) && g.studentIds.map(String).includes(String(sid)));
const st = { child: '', ym: '', tab: 'profile', pq: '' };
function C(opts){
  const user = opts.user || auth.getCurrentUser();
  const parent = opts.parent === true || user?.role === 'parent';
  let kids = opts.kids || window.__efParentKids || (parent ? childrenOf(user) : []);
  if(parent){
    if(!st.child || !kids.some(k => k.id === st.child)) st.child = kids[0]?.id || '';
    return { user, parent, kids, sid: st.child, student: repo.get('users', st.child) };
  }
  const sid = opts.studentId || opts.sid || user?.id;
  return { user, parent: false, kids: [], sid, student: repo.get('users', sid) || user };
}
const picker = c => (c.parent && c.kids.length > 1) ? `<select class="pcw-sel" data-kid>${c.kids.map(k => `<option value="${esc(k.id)}" ${k.id === c.sid ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select>` : '';
function bindKid(el, re){ el.querySelector('[data-kid]')?.addEventListener('change', e => { st.child = e.target.value; re(); }); }
function warnOf(g){
  const key = cycles.openRangeOf(g).key;
  const v = cycles.groupSessions(g.id, key);
  const req = num(v.required, num(g.sessionsPerMonth, 8));
  const ws = Math.max(1, req - num(g.warnAt, 4) + 1);
  const held = num(v.done);
  const doc = repo.get('cycles', g.id);
  const ev = [...((doc?.months?.[key]?.events) || [])].filter(e => e.d && e.t !== 'cancelled' && e.t !== 'postponed').sort((a, b) => String(a.d).localeCompare(String(b.d)));
  let date = ev[ws - 1]?.d || null;
  if(!date){
    const slots = schedulesOf(g);
    if(slots.length){
      const start = ev.length ? new Date(ev[ev.length - 1].d + 'T12:00:00') : new Date();
      let c = held, guard = 0;
      for(let d = new Date(start); guard < 220; d.setDate(d.getDate() + 1), guard++){
        const ds = iso(d);
        if(ev.some(e => e.d === ds)) continue;
        if((repo.get('cancelledSessions', 'cs_' + ds)?.groups || []).includes(g.id)) continue;
        if(!slots.some(s => s.day === JS_DAYS[d.getDay()])) continue;
        if(++c >= ws){ date = ds; break; }
      }
    }
  }
  return { key, required: req, warnSession: ws, held, date, reached: held >= ws, remaining: Math.max(0, ws - held) };
}
export function monthMap(g, sid, ym){
  css();
  const [y, m] = String(ym || iso(new Date()).slice(0, 7)).split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const firstDow = (new Date(y, m - 1, 1).getDay() + 1) % 7;
  const slots = schedulesOf(g);
  const today = iso(new Date());
  const atts = new Map(repo.query('attendance', a => a.groupId === g.id && String(a.date || '').startsWith(ym)).map(a => [a.date, a]));
  const ins = new Set(repo.query('checkIns', c => c.studentId === sid && c.groupId === g.id && String(c.date || '').startsWith(ym)).map(c => c.date));
  const cells = [];
  for(let i = 0; i < firstDow; i++) cells.push('<div class="pcw-d bl"></div>');
  for(let d = 1; d <= days; d++){
    const ds = ym + '-' + pad(d);
    const cancelled = (repo.get('cancelledSessions', 'cs_' + ds)?.groups || []).includes(g.id);
    const extra = (repo.get('dayOverrides', ds)?.extra || []).some(e => e.gid === g.id);
    const has = slots.some(s => s.day === JS_DAYS[new Date(y, m - 1, d).getDay()]) || extra;
    if(!has){ cells.push(`<div class="pcw-d"><i>${d}</i></div>`); continue; }
    if(cancelled){ cells.push(`<div class="pcw-d c" title="${ds} · ملغية"><i>${d}</i><em>ملغية</em></div>`); continue; }
    const a = atts.get(ds);
    const rec = (a?.records || []).find(r => r.studentId === sid);
    let cls = 'hs', lbl = 'جاية';
    if(a?.status === 'approved' && rec){ cls = rec.status === 'absent' ? 'a' : 'p'; lbl = rec.status === 'absent' ? 'غايب' : 'حاضر'; }
    else if(ins.has(ds)){ cls = 'w'; lbl = 'مستني'; }
    else if(ds < today){ cls = 'w'; lbl = '—'; }
    cells.push(`<div class="pcw-d ${cls} ${ds === today ? 'td' : ''}" title="${ds} · ${lbl}"><i>${d}</i><em>${lbl}</em></div>`);
  }
  return `<div class="pcw-mh">${['سبت','حد','اثنين','ثلاثاء','أربعاء','خميس','جمعة'].map(x => `<span>${x}</span>`).join('')}</div>
    <div class="pcw-map">${cells.join('')}</div>
    <div class="pcw-lg"><span><i style="background:#22c55e"></i>حاضر</span><span><i style="background:#ef4444"></i>غايب</span>
      <span><i style="background:rgba(245,158,11,.55)"></i>مستني</span>
      <span><i style="background:repeating-linear-gradient(45deg,#94a3b8,#94a3b8 2px,transparent 2px,transparent 4px)"></i>ملغية</span></div>`;
}
function lastAtt(gid, sid){
  const rows = repo.query('attendance', a => a.groupId === gid && a.status === 'approved' && (a.records || []).some(r => r.studentId === sid)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const a = rows[0];
  return a ? { date: a.date, rec: (a.records || []).find(r => r.studentId === sid) } : null;
}
function dispute(p){
  const s = repo.get('users', p.studentId), g = repo.get('groups', p.groupId);
  const id = 'dp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  repo.set('disputes', id, { id, studentId: p.studentId, studentName: s?.name || '', groupId: p.groupId, groupName: g?.name || '',
    type: p.type, typeLabel: p.type === 'attendance' ? '📸 حضور' : p.type === 'payment' ? '💵 دفعة' : '⚠️ عطل',
    date: p.date || iso(new Date()), reason: p.reason, status: 'pending', by: p.studentId, byStudent: true, reply: '', at: Date.now(), ...(p.extra || {}) });
  const staff = new Set(); if(g?.teacherId) staff.add(g.teacherId);
  repo.query('users', u => u.role === 'assistant' && u.active !== false && u.teacherId === g?.teacherId).forEach(u => staff.add(u.id));
  for(const uid of staff){
    const nid = 'nt_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    repo.set('notifications', nid, { id: nid, targetUserId: uid, title: p.type === 'payment' ? '💵 بلاغ دفعة جديد' : '📸 اعتراض حضور جديد',
      message: (s?.name || '') + ' — ' + (g?.name || '') + ' · ' + String(p.reason).slice(0, 90), type: 'warning', priority: 'high',
      meta: { event: 'dispute:new', refId: id, groupId: g?.id, section: 'objections', url: 'pages/assistant.html#objections' }, read: false, reads: {}, at: Date.now() });
  }
  EventBus.publish('disputes:changed', { id });
}
const empty = (i, t) => `<div class="pcw-c pcw-empty"><i>${i}</i>${t}</div>`;

/* ============ PAYMENTS ============ */
export async function mountPaymentsView(el, opts = {}){
  css();
  const c = C(opts);
  if(!c.student){ el.innerHTML = `<div class="pcw">${empty('🔎', 'مفيش بيانات')}</div>`; return; }
  const N = first(c.student);
  const gs = groupsOf(c.sid);
  const per = gs.map(g => {
    const key = cycles.openRangeOf(g).key;
    const rows = payments.dueMonths(c.sid, g);
    const cur = rows.find(r => r.month === key) || { fee: payments.effFee(c.student, g), paid: 0, rem: payments.effFee(c.student, g) };
    const old = rows.filter(r => r.month !== key && num(r.rem) > 0);
    const fee = num(cur.fee), paid = num(cur.paid);
    return { g, key, cur, old, w: warnOf(g), fee, paid, rem: num(cur.rem), arr: old.reduce((s, r) => s + num(r.rem), 0), pct: fee > 0 ? Math.min(100, Math.round(paid * 100 / fee)) : 0 };
  });
  const pays = repo.query('payments', p => p.studentId === c.sid && !p.unregistered).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const tFee = per.reduce((s, x) => s + x.fee, 0), tPaid = per.reduce((s, x) => s + x.paid, 0);
  const tRem = per.reduce((s, x) => s + x.rem, 0), tArr = per.reduce((s, x) => s + x.arr, 0);
  const pctAll = tFee > 0 ? Math.min(100, Math.round(tPaid * 100 / tFee)) : 0;
  let list = pays;
  if(st.pq){ const k = st.pq.toLowerCase(); list = list.filter(p => [repo.get('groups', p.groupId)?.name, p.cycle, p.date, p.note].some(v => String(v || '').toLowerCase().includes(k))); }
  el.innerHTML = `<div class="pcw">
    <div class="pcw-bar"><h2>💰 ${c.parent ? 'مدفوعات ابنك ' + esc(N) : 'مدفوعاتي'}</h2>${picker(c)}
      <button class="pcw-btn gh" data-csv style="flex:0 0 auto">⬇️ CSV</button>
      <button class="pcw-btn gh" data-print style="flex:0 0 auto">🖨️</button></div>
    <div class="pcw-kpis">${[['💵', fmt(tFee), 'مستهدف الدورة', ''], ['✅', fmt(tPaid), 'مسدد', 'ok'], ['⏳', fmt(tRem), 'متبقي', tRem ? 'wn' : 'ok'], ['⚠️', fmt(tArr), 'متأخرات', tArr ? 'wn' : 'ok'], ['📊', pctAll + '%', 'نسبة السداد', pctAll >= 100 ? 'ok' : 'wn'], ['🧾', pays.length, 'دفعة', '']]
      .map(([i, v, l, k], n) => `<div class="pcw-k ${k} pcw-a" style="animation-delay:${n * 50}ms"><i>${i}</i><b>${v}</b><span>${l}</span></div>`).join('')}</div>
    <div class="pcw-c pcw-a"><div class="pcw-ch"><b>📊 السداد الكلي للدورة</b><span class="pcw-pill ${pctAll >= 100 ? 'ok' : 'wn'}">${pctAll}%</span></div>
      <div class="pcw-prog"><i style="width:${pctAll}%"></i></div>
      <div class="pcw-plbl"><span>مسدد ${fmt(tPaid)} ج</span><span>مستهدف ${fmt(tFee)} ج</span></div>
      ${tRem + tArr > 0 ? `<div class="pcw-note ${tArr ? 'bd' : 'wn'}">💡 المتبقي <b>${fmt(tRem + tArr)} ج</b>${tArr ? ' (منها ' + fmt(tArr) + ' ج متأخرات سابقة تتدفع الأول)' : ''}.</div>` : '<div class="pcw-note">🎉 كل الشهرية مسددة.</div>'}</div>
    <div class="pcw-sec"><span>🗂️</span> المجموعات <span class="pcw-pill">${per.length}</span></div>
    ${per.length ? `<div class="pcw-grid">${per.map((x, i) => {
      const cls = x.rem + x.arr <= 0 ? 'ok' : x.w.reached ? 'bd' : 'wn';
      return `<article class="pcw-c ${cls} pcw-a" style="animation-delay:${i * 60}ms">
        <div class="pcw-ch"><b>${esc(x.g.name)}</b><span class="pcw-pill">${esc(x.key.replace('cycle-', 'دورة '))}</span></div>
        <div class="pcw-sub">🧑‍🏫 <b>${esc(teamOf(x.g))}</b>${x.g.center ? ' · 🏢 ' + esc(x.g.center) : ''}</div>
        <div class="pcw-money"><span class="l">${x.rem + x.arr <= 0 ? 'الحالة' : 'المتبقي الكلي'}${x.arr ? '<br>منه ' + fmt(x.arr) + ' متأخرات' : ''}</span>
          <span class="v">${x.rem + x.arr <= 0 ? 'خالص ✅' : fmt(x.rem + x.arr) + ' ج'}</span></div>
        <div class="pcw-prog"><i style="width:${x.pct}%"></i></div>
        <div class="pcw-plbl"><span>مسدد ${fmt(x.paid)}</span><span>الشهرية ${fmt(x.fee)}</span></div>
        <div class="pcw-note ${x.w.reached ? 'wn' : ''}">${x.w.reached
          ? `🔔 <b>المطالبة بدأت</b> — الحصة <b>${x.w.warnSession}</b> من ${x.w.required}${x.w.date ? ' بتاريخ <span class="dt">' + esc(x.w.date) + '</span>' : ''}.`
          : `⏳ المطالبة عند <b>الحصة ${x.w.warnSession}</b> من ${x.w.required}${x.w.date ? ' — المتوقّع <span class="dt">' + esc(x.w.date) + '</span>' : ''} · فاضل <b>${x.w.remaining}</b> حصة.`}</div>
        <div class="pcw-lines"><div class="pcw-line"><span>الشهرية</span><b>${fmt(x.fee)} ج</b></div>
          <div class="pcw-line"><span>مسدد الدورة</span><b class="clr">${fmt(x.paid)} ج</b></div>
          <div class="pcw-line"><span>متبقي الدورة</span><b class="${x.rem ? 'due' : 'clr'}">${fmt(x.rem)} ج</b></div>
          ${x.old.map(o => `<div class="pcw-line"><span>متأخر ${esc(o.month.replace('cycle-', 'دورة '))}</span><b class="due">${fmt(o.rem)} ج</b></div>`).join('')}</div>
        <div class="pcw-acts">${!c.parent && x.rem + x.arr > 0 && x.w.reached ? `<button class="pcw-btn ok" data-paid="${esc(x.g.id)}">💵 أنا دفعت</button>` : ''}
          <button class="pcw-btn gh" data-hist="${esc(x.g.id)}">🧾 الدفعات</button></div>
      </article>`;
    }).join('')}</div>` : empty('🗂️', 'مفيش مجموعات')}
    <div class="pcw-sec"><span>🧾</span> سجل الدفعات <span class="pcw-pill">${pays.length}</span><span class="sp"></span>
      <input class="pcw-in" id="pcwPQ" placeholder="🔎 بحث…" value="${esc(st.pq)}"></div>
    ${list.length ? `<div class="pcw-tbl"><table><thead><tr><th>التاريخ</th><th>المجموعة</th><th>الدورة</th><th>المبلغ</th><th>ملاحظة</th><th></th></tr></thead>
      <tbody>${list.slice(0, 80).map(p => `<tr><td class="n">${esc(p.date)}</td><td>${esc(repo.get('groups', p.groupId)?.name || '—')}</td>
        <td class="n">${esc(String(p.cycle || '').replace('cycle-', 'دورة '))}</td><td class="n"><b>${fmt(p.amount)} ج</b></td><td>${esc(p.note || '—')}</td>
        <td><a class="pcw-btn gh" style="min-width:0;padding:6px 10px" href="${pageUrl('ticket.html')}?payment=${encodeURIComponent(p.id)}" target="_blank" rel="noopener">🧾</a></td></tr>`).join('')}</tbody></table></div>` : empty('🧾', 'مفيش دفعات')}
    <div class="pcw-c"><div class="pcw-line"><span>إجمالي كل الدفعات</span><b class="clr">${fmt(pays.reduce((s, p) => s + num(p.amount), 0))} ج</b></div></div>
  </div>`;
  const re = () => mountPaymentsView(el, opts);
  bindKid(el, re);
  let t = 0;
  el.querySelector('#pcwPQ')?.addEventListener('input', e => { clearTimeout(t); const v = e.target.value; t = setTimeout(() => { st.pq = v; re(); }, 240); });
  el.querySelector('[data-print]').onclick = () => window.print();
  el.querySelector('[data-csv]').onclick = () => {
    const rows = [['التاريخ','المجموعة','الدورة','المبلغ','ملاحظة'], ...pays.map(p => [p.date, repo.get('groups', p.groupId)?.name || '', p.cycle, p.amount, p.note || ''])];
    const csv = '\uFEFF' + rows.map(r => r.map(x => '"' + String(x ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
    const u = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = u; a.download = 'payments.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1200); toast.success('اتنزّل ⬇️');
  };
  el.querySelectorAll('[data-hist]').forEach(b => b.onclick = () => {
    const g = repo.get('groups', b.dataset.hist);
    const rows = pays.filter(p => p.groupId === g.id);
    openModal({ title: '🧾 دفعات ' + g.name, wide: true, submitLabel: false,
      bodyHtml: rows.length ? `<div class="pcw"><div class="pcw-tbl"><table><thead><tr><th>التاريخ</th><th>الدورة</th><th>المبلغ</th></tr></thead><tbody>${rows.map(p => `<tr><td class="n">${esc(p.date)}</td><td class="n">${esc(String(p.cycle || '').replace('cycle-', 'دورة '))}</td><td class="n">${fmt(p.amount)} ج</td></tr>`).join('')}</tbody></table></div></div>` : '<div class="pcw-empty">مفيش دفعات</div>' });
  });
  el.querySelectorAll('[data-paid]').forEach(b => b.onclick = () => {
    const g = repo.get('groups', b.dataset.paid);
    const key = cycles.openRangeOf(g).key;
    const cur = payments.dueMonths(c.sid, g).find(r => r.month === key) || { rem: payments.feeOf(g) };
    openModal({ title: '💵 أنا دفعت — ' + g.name, wide: true, submitLabel: '📨 ابعت البلاغ',
      bodyHtml: modalNote('لو دفعت لـ<b>' + esc(teamOf(g)) + '</b> ولسه متسجّلتش، ابعت بلاغ والتيم هيراجع الدفتر.') +
        `<div class="pcw-2">${textField('المبلغ (ج)', 'amount', 'number', cur.rem, true)}${textField('تاريخ الدفع', 'date', 'date', iso(new Date()), true)}</div>` +
        selectField('دفعت لمين؟', 'to', [{ value: 'center', label: 'السنتر / تيم الأستاذ' }, { value: 'leader', label: 'الليدر' }, { value: 'online', label: 'أونلاين' }], 'center') +
        textField('ملاحظة', 'note', 'text', ''),
      onSubmit: (d, close, R) => { if(!validateRequired(R)) return;
        dispute({ studentId: c.sid, groupId: g.id, type: 'payment', date: d.date, reason: 'دفعت ' + d.amount + ' ج — ' + (d.note || d.to), extra: { cycle: key, amount: Number(d.amount), paidTo: d.to, note: d.note } });
        close(true); confetti(70); toast.success('وصل بلاغك ✅'); re(); } });
  });
}

/* ============ ATTENDANCE ============ */
export async function mountAttendanceView(el, opts = {}){
  css();
  const c = C(opts);
  if(!c.student){ el.innerHTML = `<div class="pcw">${empty('🔎', 'مفيش بيانات')}</div>`; return; }
  const N = first(c.student);
  if(!st.ym) st.ym = iso(new Date()).slice(0, 7);
  const gs = groupsOf(c.sid);
  const all = attendance.studentAllStats(c.sid), mo = attendance.studentMonthStats(c.sid);
  const log = attendance.studentLog(c.sid, 40).filter(r => gs.some(g => g.id === r.groupId));
  el.innerHTML = `<div class="pcw">
    <div class="pcw-bar"><h2>📸 ${c.parent ? 'حضور ابنك ' + esc(N) : 'حضوري'}</h2>${picker(c)}<input type="month" class="pcw-in pcw-num" data-ym value="${st.ym}"></div>
    <div class="pcw-kpis">
      <div class="pcw-k ${num(all.pct) >= 80 ? 'ok' : 'wn'}"><i>📸</i><b>${num(all.pct)}%</b><span>النسبة الكلية</span></div>
      <div class="pcw-k"><i>🗓️</i><b>${num(mo.pct)}%</b><span>الشهر</span></div>
      <div class="pcw-k"><i>🔥</i><b>${attendance.studentStreak(c.sid)}</b><span>سلسلة</span></div>
      <div class="pcw-k"><i>📚</i><b>${num(all.sessions)}</b><span>حصة مرصودة</span></div>
    </div>
    <div class="pcw-grid">${gs.map(g => {
      const last = lastAtt(g.id, c.sid);
      const canObj = !c.parent && last?.rec?.status === 'absent';
      return `<div class="pcw-c pcw-a"><div class="pcw-ch"><b>${esc(g.name)}</b><span class="pcw-pill">${esc(g.grade || '')}</span></div>
        <div class="pcw-sub">🧑‍🏫 <b>${esc(teamOf(g))}</b></div>
        ${monthMap(g, c.sid, st.ym)}
        ${last ? `<div class="pcw-line"><span>آخر حصة <b class="n">${esc(last.date)}</b></span><span class="pcw-pill ${last.rec?.status === 'absent' ? 'bd' : 'ok'}">${last.rec?.status === 'absent' ? '❌ غايب' : '✅ حاضر'}</span></div>` : ''}
        ${canObj ? `<div class="pcw-acts"><button class="pcw-btn nf" data-obj="${esc(g.id)}" data-date="${esc(last.date)}">📸 حضرت فعلياً</button></div>
          <div class="pcw-sub">الاعتراض على <b>آخر حصة بس</b>.</div>` : ''}
        ${c.parent && last?.rec?.status === 'absent' ? `<div class="pcw-sub">لو ابنك ${esc(N)} حضر، كلّم ${esc(teamOf(g))}.</div>` : ''}</div>`;
    }).join('') || empty('🗂️', 'مفيش مجموعات')}</div>
    <div class="pcw-sec"><span>🧾</span> آخر الحصص</div>
    ${log.length ? `<div class="pcw-tbl"><table><thead><tr><th>التاريخ</th><th>المجموعة</th><th>الحالة</th></tr></thead><tbody>${log.map(r => `<tr><td class="n">${esc(r.date)}</td><td>${esc(r.group)}</td><td>${!r.approved ? '⏳ مستني' : r.recorded ? (r.status === 'present' ? '✅ حاضر' : '❌ غايب') : '—'}</td></tr>`).join('')}</tbody></table></div>` : empty('📸', 'مفيش سجل')}
  </div>`;
  const re = () => mountAttendanceView(el, opts);
  bindKid(el, re);
  el.querySelector('[data-ym]')?.addEventListener('change', e => { st.ym = e.target.value; re(); });
  el.querySelectorAll('[data-obj]').forEach(b => b.onclick = () => {
    const g = repo.get('groups', b.dataset.obj);
    openModal({ title: '📸 حضرت فعلياً — ' + b.dataset.date, wide: true, submitLabel: '📨 ابعت',
      bodyHtml: modalNote('اتسجّلت غايب في <b>' + esc(g.name) + '</b> يوم <b>' + esc(b.dataset.date) + '</b>. <b>' + esc(teamOf(g)) + '</b> هيراجع.') +
        textField('إثبات / ملاحظة', 'reason', 'text', '', true) + textField('وقت وصولك', 'time', 'time', ''),
      onSubmit: (d, close, R) => { if(!validateRequired(R)) return;
        dispute({ studentId: c.sid, groupId: g.id, type: 'attendance', date: b.dataset.date, reason: d.reason + (d.time ? ' — وصلت ' + d.time : '') });
        close(true); confetti(70); toast.success('وصل اعتراضك ✅'); re(); } });
  });
}

/* ============ GRADES ============ */
export async function mountGradesView(el, opts = {}){
  css();
  const c = C(opts);
  if(!c.student){ el.innerHTML = `<div class="pcw">${empty('🔎', 'مفيش بيانات')}</div>`; return; }
  const N = first(c.student);
  const rows = repo.query('examAttempts', a => a.studentId === c.sid && a.refType !== 'practice').sort((a, b) => (b.at || 0) - (a.at || 0));
  const rel = rows.filter(a => a.status === 'released');
  const avg = rel.length ? Math.round(rel.reduce((s, a) => s + num(a.pct), 0) / rel.length) : 0;
  const best = rel.length ? Math.max(...rel.map(a => num(a.pct))) : 0;
  el.innerHTML = `<div class="pcw">
    <div class="pcw-bar"><h2>📊 ${c.parent ? 'درجات ابنك ' + esc(N) : 'درجاتي'}</h2>${picker(c)}</div>
    <div class="pcw-kpis">
      <div class="pcw-k ${avg >= 75 ? 'ok' : 'wn'}"><i>📊</i><b>${avg}%</b><span>المتوسط</span></div>
      <div class="pcw-k ok"><i>🏅</i><b>${best}%</b><span>أعلى نتيجة</span></div>
      <div class="pcw-k"><i>📝</i><b>${rel.length}</b><span>نتيجة ظهرت</span></div>
      <div class="pcw-k ${rows.length - rel.length ? 'wn' : ''}"><i>⏳</i><b>${rows.length - rel.length}</b><span>مستني</span></div>
    </div>
    ${rows.length ? `<div class="pcw-tbl"><table><thead><tr><th>الامتحان</th><th>المجموعة</th><th>الدرجة</th><th>النسبة</th><th>الحالة</th><th>التاريخ</th></tr></thead>
      <tbody>${rows.map(a => `<tr><td><b>${esc(a.examTitle)}</b></td><td>${esc(repo.get('groups', a.groupId)?.name || '—')}</td>
        <td class="n">${a.status === 'released' ? a.score + '/' + a.max : '—'}</td><td class="n">${a.status === 'released' ? num(a.pct) + '%' : '—'}</td>
        <td><span class="pcw-pill ${a.status === 'released' ? (num(a.pct) >= 50 ? 'ok' : 'bd') : 'wn'}">${a.status === 'released' ? (num(a.pct) >= 50 ? 'ناجح' : 'راسب') : 'مستني'}</span></td>
        <td class="n">${new Date(a.at).toLocaleDateString('ar-EG')}</td></tr>`).join('')}</tbody></table></div>` : empty('📝', 'مفيش امتحانات')}
  </div>`;
  bindKid(el, () => mountGradesView(el, opts));
}

/* ============ POSTS ============ */
export async function mountPostsView(el, opts = {}){
  css();
  const c = C(opts);
  const N = first(c.student);
  const gs = groupsOf(c.sid);
  const posts = repo.query('classPosts', p => gs.some(g => g.id === p.groupId)).sort((a, b) => (b.at || 0) - (a.at || 0));
  el.innerHTML = `<div class="pcw">
    <div class="pcw-bar"><h2>📋 ${c.parent ? 'سبورات ابنك ' + esc(N) : 'سبورات مجموعاتي'}</h2>${picker(c)}<span class="pcw-pill">${posts.length}</span></div>
    ${posts.length ? `<div class="pcw-grid">${posts.map(p => `<article class="pcw-c pcw-a">
      <div class="pcw-ch"><b>${esc(p.title || 'سبورة الحصة')}</b><span class="pcw-pill">${esc(p.date || '')}</span></div>
      <div class="pcw-sub">${esc(p.groupName || '')}</div>
      ${p.summary ? `<div style="font-size:12.5px;line-height:1.85;color:var(--text-2,#cbd5e1)">${esc(p.summary)}</div>` : ''}
      ${p.homeworkText ? `<div class="pcw-hw">📝 الواجب: ${esc(p.homeworkText)}</div>` : ''}
      ${(p.boardImages || []).length ? `<div class="pcw-imgs">${p.boardImages.map(s => `<img src="${esc(s)}" alt="" loading="lazy" data-zoom="${esc(s)}">`).join('')}</div>` : ''}
    </article>`).join('')}</div>` : empty('📋', 'مفيش سبورات لسه')}
  </div>`;
  bindKid(el, () => mountPostsView(el, opts));
  el.querySelectorAll('[data-zoom]').forEach(im => im.onclick = () => openModal({ title: '📋 السبورة', wide: true, submitLabel: false, bodyHtml: `<img src="${esc(im.dataset.zoom)}" style="width:100%;border-radius:12px" alt="">` }));
}

/* ============ SETTINGS ============ */
export async function mountAccountSettings(el, opts = {}){
  css();
  const c = C(opts);
  const u = c.parent ? c.user : c.student;
  if(!u){ el.innerHTML = `<div class="pcw">${empty('🔐', 'سجّل دخول الأول')}</div>`; return; }
  const me = repo.get('users', u.id) || u;
  const isSt = me.role === 'student';
  const comp = isSt ? profile.completion(me) : 100;
  const ns = notify.getSettings(me.id);
  const tabs = [['profile', '👤 البروفايل'], ['security', '🔐 الأمان'], ['notify', '🔔 الإشعارات'], ['look', '🎨 المظهر'], ['data', '📦 بياناتي']];
  if(!tabs.some(t => t[0] === st.tab)) st.tab = 'profile';
  el.innerHTML = `<div class="pcw">
    <div class="pcw-bar"><h2>⚙️ إعدادات حسابي</h2><span class="pcw-pill">${esc(me.name)}</span></div>
    <div class="pcw-tabs">${tabs.map(([k, l]) => `<button class="pcw-tab ${st.tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="pcwSet"></div></div>`;
  const re = () => mountAccountSettings(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; re(); });
  const body = el.querySelector('#pcwSet');
  const save = (patch, msg) => { repo.set('users', me.id, { ...repo.get('users', me.id), ...patch, updatedAt: Date.now() }); EventBus.publish('users:changed', { id: me.id }); if(msg) toast.success(msg); };

  if(st.tab === 'profile'){
    body.innerHTML = `<div class="pcw">
      <div class="pcw-c pcw-a"><div class="pcw-ch"><b>👤 صورتي</b>${isSt ? `<span class="pcw-pill ${comp >= 100 ? 'ok' : 'wn'}">${comp}%</span>` : ''}</div>
        ${isSt ? `<div class="pcw-prog"><i style="width:${comp}%"></i></div>` : ''}
        <div class="pcw-photo">${me.photoUrl ? `<img src="${esc(me.photoUrl)}" alt="">` : `<div class="ph">${esc(String(me.name || '?')[0])}</div>`}
          <div class="pcw-acts" style="flex:1"><input type="file" id="pcwPh" accept="image/*" hidden>
            <button class="pcw-btn" data-pick>📷 ارفع</button><button class="pcw-btn gh" data-url>🔗 رابط</button>
            ${me.photoUrl ? '<button class="pcw-btn gh" data-rm>🗑️</button>' : ''}</div></div></div>
      <div class="pcw-c pcw-a"><div class="pcw-ch"><b>✏️ بياناتي</b></div>
        <div class="pcw-2"><div class="pcw-f"><label>الاسم</label><input id="pcwName" value="${esc(me.name || '')}"></div>
          <div class="pcw-f"><label>الموبايل</label><input id="pcwPhone" class="pcw-num" value="${esc(me.phone || '')}" placeholder="01xxxxxxxxx"></div>
          ${isSt ? `<div class="pcw-f"><label>المدرسة</label><input id="pcwSchool" value="${esc(me.school || '')}"></div>
          <div class="pcw-f"><label>الإيميل</label><input id="pcwEmail" type="email" value="${esc(me.email || '')}"></div>` : ''}</div>
        ${isSt ? `<div class="pcw-f"><label>العنوان</label><textarea id="pcwAddr" rows="2">${esc(me.address || '')}</textarea><small>هيفيدك في توصيل الكتب</small></div>` : ''}
        <div class="pcw-acts"><button class="pcw-btn ok" data-save>💾 حفظ</button></div></div>
      ${isSt ? `<div class="pcw-c pcw-a"><div class="pcw-ch"><b>🔒 بيانات مقفولة</b><span class="pcw-pill">تيم الأستاذ بس</span></div>
        <div class="pcw-line"><span>الكود</span><b>${esc(me.code || '—')}</b></div>
        <div class="pcw-line"><span>الصف</span><b>${esc(me.grade || '—')}</b></div>
        <div class="pcw-line"><span>ولي الأمر</span><b>${esc(me.parentName || '—')} · ${esc(me.parentPhone || '—')}</b></div>
        <div class="pcw-note">لو بيان غلط بلّغ من كارت المجموعة.</div></div>` : ''}
      ${c.parent ? `<div class="pcw-c pcw-a"><div class="pcw-ch"><b>👨‍👩‍👧 أبنائي</b></div>${c.kids.map(k => `<div class="pcw-line"><span>${esc(k.name)}</span><b>${esc(k.code || '')}</b></div>`).join('')}</div>` : ''}
    </div>`;
    const file = body.querySelector('#pcwPh');
    body.querySelector('[data-pick]').onclick = () => file.click();
    file.onchange = () => { const f = file.files?.[0]; if(!f) return; if(f.size > 1200000){ toast.error('أكبر من 1 ميجا'); return; } const r = new FileReader(); r.onload = () => { save({ photoUrl: String(r.result) }, 'اتحدّثت ✅'); confetti(50); re(); }; r.readAsDataURL(f); };
    body.querySelector('[data-url]').onclick = () => openModal({ title: '🔗 رابط صورة', bodyHtml: textField('الرابط', 'url', 'url', me.photoUrl || '', true), submitLabel: 'حفظ', onSubmit: (d, close, R) => { if(!validateRequired(R)) return; if(!/^https?:\/\//i.test(d.url)) throw new Error('لازم https://'); save({ photoUrl: d.url.trim() }, 'اتحدّثت ✅'); close(true); re(); } });
    body.querySelector('[data-rm]')?.addEventListener('click', () => { save({ photoUrl: '' }, 'اتشالت'); re(); });
    body.querySelector('[data-save]').onclick = () => {
      const name = body.querySelector('#pcwName').value.trim(), phone = body.querySelector('#pcwPhone').value.trim();
      if(name.length < 3){ toast.error('اكتب الاسم كامل'); return; }
      if(phone && !/^01[0125][0-9]{8}$/.test(phone)){ toast.error('موبايل مصري صحيح'); return; }
      const p = { name, phone };
      if(isSt){ p.school = body.querySelector('#pcwSchool').value.trim(); p.email = body.querySelector('#pcwEmail').value.trim(); p.address = body.querySelector('#pcwAddr').value.trim(); }
      save(p, 'اتحفظت ✅'); confetti(60); re();
    };
  } else if(st.tab === 'security'){
    body.innerHTML = `<div class="pcw"><div class="pcw-c pcw-a"><div class="pcw-ch"><b>🔐 تغيير الباسورد</b></div>
      <div class="pcw-2"><div class="pcw-f"><label>الحالي</label><input id="pcwOld" type="password"></div>
        <div class="pcw-f"><label>الجديد</label><input id="pcwNew" type="password"><small>6 أحرف على الأقل</small></div>
        <div class="pcw-f"><label>تأكيد</label><input id="pcwNew2" type="password"></div></div>
      <div class="pcw-acts"><button class="pcw-btn ok" data-pw>💾 غيّر</button><button class="pcw-btn gh" data-gen>🎲 ولّد قوي</button></div></div>
      <div class="pcw-c pcw-a"><div class="pcw-ch"><b>🚪 الجلسة</b></div><div class="pcw-acts"><button class="pcw-btn" data-out>تسجيل خروج</button></div></div></div>`;
    body.querySelector('[data-gen]').onclick = () => { const pw = 'Ef' + Math.random().toString(36).slice(2, 8) + '#' + Math.floor(10 + Math.random() * 89); body.querySelector('#pcwNew').value = pw; body.querySelector('#pcwNew2').value = pw; openModal({ title: '🎲 باسورد قوي', bodyHtml: modalNote('احفظه — مش هنقدر نرجّعه.') + `<div class="pcw-line"><span>الباسورد</span><b>${esc(pw)}</b></div>`, submitLabel: 'حفظته ✅', onSubmit: (d, close) => close(true) }); };
    body.querySelector('[data-pw]').onclick = () => {
      const o = body.querySelector('#pcwOld').value, a = body.querySelector('#pcwNew').value, b = body.querySelector('#pcwNew2').value;
      if(String(me.password || '') !== o){ toast.error('الحالي غلط'); return; }
      if(a.length < 6){ toast.error('6 أحرف على الأقل'); return; }
      if(a !== b){ toast.error('التأكيد مش مطابق'); return; }
      save({ password: a }, 'اتغيّر ✅'); confetti(70); re();
    };
    body.querySelector('[data-out]').onclick = () => openModal({ title: 'خروج', bodyHtml: modalNote('هتقفل جلستك.'), submitLabel: 'خروج', onSubmit: (d, close) => { close(true); auth.logout(); auth.goLogin(); } });
  } else if(st.tab === 'notify'){
    const types = ns.types || {};
    const rows = [['attendance','📸 الحضور'],['payment','💵 الدفعات'],['exam','📝 الدرجات'],['posts','📋 السبورات'],['points','✨ النقاط'],['schedule','🗓️ المواعيد']];
    body.innerHTML = `<div class="pcw"><div class="pcw-c pcw-a"><div class="pcw-ch"><b>🔔 عام</b></div>
      <div class="pcw-line"><span>صوت الإشعار</span><label class="pcw-sw"><input type="checkbox" data-ns="sound" ${ns.sound !== false ? 'checked' : ''}><i></i></label></div>
      <div class="pcw-line"><span>إشعارات المتصفح</span><label class="pcw-sw"><input type="checkbox" data-ns="push" ${ns.push ? 'checked' : ''}><i></i></label></div>
      <div class="pcw-acts"><button class="pcw-btn gh" data-test>🔔 جرّب</button></div></div>
      <div class="pcw-c pcw-a"><div class="pcw-ch"><b>🎯 الأنواع</b></div>
      ${rows.map(([k, l]) => `<div class="pcw-line"><span>${l}</span><label class="pcw-sw"><input type="checkbox" data-nt="${k}" ${types[k] !== false ? 'checked' : ''}><i></i></label></div>`).join('')}</div></div>`;
    body.querySelectorAll('[data-ns]').forEach(i => i.onchange = () => { notify.saveSettings(me.id, { [i.dataset.ns]: i.checked }); toast.success('اتحفظ ✅'); });
    body.querySelectorAll('[data-nt]').forEach(i => i.onchange = () => { const cur = notify.getSettings(me.id).types || {}; notify.saveSettings(me.id, { types: { ...cur, [i.dataset.nt]: i.checked } }); toast.success('اتحفظ ✅'); });
    body.querySelector('[data-test]').onclick = () => { notify.push({ targetUserId: me.id, title: '🔔 تجربة', message: 'الإشعارات شغالة ✅', type: 'success', meta: { event: 'test', section: 'settings' } }); toast.info('اتبعت إشعار'); };
  } else if(st.tab === 'look'){
    const th = (() => { try { return localStorage.getItem('eduflow_theme') || 'dark'; } catch { return 'dark'; } })();
    body.innerHTML = `<div class="pcw"><div class="pcw-c pcw-a"><div class="pcw-ch"><b>🎨 الثيم</b></div>
      <div class="pcw-acts"><button class="pcw-btn ${th === 'dark' ? '' : 'gh'}" data-th="dark">🌙 ليلي</button><button class="pcw-btn ${th === 'light' ? '' : 'gh'}" data-th="light">☀️ نهاري</button></div></div>
      <div class="pcw-c pcw-a"><div class="pcw-ch"><b>⚙️ راحة</b></div>
      <div class="pcw-line"><span>تقليل الحركة</span><label class="pcw-sw"><input type="checkbox" data-red ${localStorage.getItem('eduflow_reduce_motion') === '1' ? 'checked' : ''}><i></i></label></div>
      <div class="pcw-line"><span>حجم الخط</span><select class="pcw-sel" data-font>${[['100','عادي'],['110','أكبر'],['120','كبير']].map(([v,l]) => `<option value="${v}" ${(localStorage.getItem('eduflow_font') || '100') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div></div>`;
    body.querySelectorAll('[data-th]').forEach(b => b.onclick = () => {
      const v = b.dataset.th;
      try { localStorage.setItem('eduflow_theme', v); } catch {}
      document.documentElement.dataset.theme = v;
      document.documentElement.setAttribute('data-theme', v);
      document.dispatchEvent(new CustomEvent('ef:theme', { detail: v }));
      toast.success('اتغيّر الثيم ✅'); re();
    });
    body.querySelector('[data-red]').onchange = e => { try { localStorage.setItem('eduflow_reduce_motion', e.target.checked ? '1' : '0'); } catch {} document.documentElement.classList.toggle('reduce-motion', e.target.checked); toast.success('اتحفظ'); };
    body.querySelector('[data-font]').onchange = e => { try { localStorage.setItem('eduflow_font', e.target.value); } catch {} document.documentElement.style.fontSize = e.target.value + '%'; toast.success('اتغيّر'); };
  } else {
    const counts = [['💵 دفعات', repo.query('payments', p => p.studentId === me.id).length], ['📸 حصص', repo.query('attendance', a => (a.records || []).some(r => r.studentId === me.id)).length], ['📝 امتحانات', repo.query('examAttempts', a => a.studentId === me.id).length], ['✨ نقاط', repo.query('manualPoints', p => p.studentId === me.id).length]];
    body.innerHTML = `<div class="pcw"><div class="pcw-c pcw-a"><div class="pcw-ch"><b>📦 بياناتي</b></div>
      ${counts.map(([l, n]) => `<div class="pcw-line"><span>${l}</span><b>${n}</b></div>`).join('')}
      <div class="pcw-acts"><button class="pcw-btn" data-exp>⬇️ نزّل بياناتي</button><button class="pcw-btn gh" data-cache>🧹 مسح الكاش</button></div>
      <div class="pcw-note">التنزيل بيجيب بياناتك إنت بس. مسح الكاش مش بيمسح بيانات المنصة.</div></div></div>`;
    body.querySelector('[data-exp]').onclick = () => {
      const payload = { exportedAt: new Date().toISOString(), profile: { name: me.name, code: me.code, grade: me.grade, phone: me.phone, school: me.school, address: me.address },
        groups: groupsOf(me.id).map(g => ({ name: g.name, center: g.center, monthlyFee: g.monthlyFee, schedules: g.schedules })),
        payments: repo.query('payments', p => p.studentId === me.id), examAttempts: repo.query('examAttempts', a => a.studentId === me.id),
        points: repo.query('manualPoints', p => p.studentId === me.id), disputes: repo.query('disputes', d => d.studentId === me.id) };
      const u = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = u; a.download = 'eduflow-my-data.json'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1500); toast.success('اتنزّلت ⬇️');
    };
    body.querySelector('[data-cache]').onclick = () => openModal({ title: '🧹 مسح الكاش', bodyHtml: modalNote('هنمسح حالة الأقسام المشاهدة بس.'), submitLabel: 'امسح', onSubmit: (d, close) => { try { localStorage.removeItem('eduflow_section_seen'); } catch {} close(true); toast.success('اتمسح 🧹'); } });
  }
}
export default { mountPaymentsView, mountAttendanceView, mountGradesView, mountPostsView, mountAccountSettings, monthMap };