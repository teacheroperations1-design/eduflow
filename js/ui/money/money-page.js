// Financial center — group filters (real / virtual / gap / stage / center / teacher / cycle).
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import * as payments from '../../domain/payments.js';
import * as cycles from '../../domain/cycles.js';
import { mountGroupFilter, loadState, applyFilter, realityOf, summary } from '../components/group-filter.js';
import { groupsInScope } from '../../domain/assignments.js';

const num = (v,d=0) => Number.isFinite(Number(v)) ? Number(v) : d;
const fmt = n => Number(n||0).toLocaleString('en-US');
const state = loadState('money');
const CSS = `
.mp{--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);--txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 display:flex;flex-direction:column;gap:15px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.mp *{box-sizing:border-box}
.mp ::-webkit-scrollbar{width:10px;height:10px}
.mp ::-webkit-scrollbar-track{background:rgba(124,109,242,.08);border-radius:99px;margin:4px}
.mp ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
@keyframes mpIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.mp-a{animation:mpIn .42s cubic-bezier(.2,.85,.3,1) both}
.mp-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(126px,1fr));gap:10px}
.mp-k{background:linear-gradient(150deg,rgba(14,19,50,.88),rgba(9,13,36,.74));border:1px solid var(--line);border-radius:15px;padding:15px 12px;text-align:center;position:relative;overflow:hidden;transition:transform .2s}
.mp-k:hover{transform:translateY(-3px)}
.mp-k::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--kh,var(--iris)),var(--kh2,var(--iris2)))}
.mp-k i{font-style:normal;font-size:19px;display:block}
.mp-k b{display:block;font-family:'Poppins',monospace;font-size:23px;font-weight:800;color:var(--kh2,var(--iris2));margin-top:5px;line-height:1.1}
.mp-k span{display:block;font-size:10px;color:var(--mute);font-weight:700;margin-top:4px}
.mp-tbl{border:1px solid var(--line);border-radius:15px;overflow:auto;max-height:60vh;background:rgba(4,6,26,.5);scrollbar-width:thin;scrollbar-color:var(--iris) rgba(124,109,242,.08)}
.mp-tbl table{width:100%;border-collapse:collapse;font-size:12px;min-width:820px}
.mp-tbl th{background:linear-gradient(180deg,rgba(124,109,242,.22),rgba(124,109,242,.09));padding:11px 10px;text-align:start;font-size:10px;font-weight:800;position:sticky;top:0;z-index:2;white-space:nowrap}
.mp-tbl td{padding:10px;border-top:1px solid var(--line2)}
.mp-tbl tbody tr:hover td{background:rgba(124,109,242,.06)}
.mp-tbl tr.gap td{background:rgba(245,158,11,.05)}
.mp-tbl tr.empty td{opacity:.6}
.mp-pill{font-size:9.5px;font-weight:800;padding:3px 9px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap}
.mp-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.mp-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.mp-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.mp-pill.mute{background:rgba(150,164,190,.14);color:var(--mute)}
.mp-b{display:inline-flex;align-items:center;gap:5px;padding:7px 11px;border-radius:9px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:10.5px;font-weight:800;cursor:pointer;text-decoration:none!important;transition:.16s;white-space:nowrap}
.mp-b:hover{transform:translateY(-2px);box-shadow:0 8px 18px rgba(92,79,214,.36)}
.mp-b.gh{background:rgba(9,13,36,.7);border:1px solid var(--line2);color:var(--txt2)}
.mp-b.jade{background:linear-gradient(135deg,var(--jade2),#059669)}
.mp-note{border-radius:12px;padding:11px 14px;font-size:11.5px;line-height:1.85;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.mp-note b{color:var(--iris2)}
.mp-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}
.mp-empty{text-align:center;padding:34px;color:var(--mute);font-size:13px}
.mp-empty i{font-style:normal;font-size:36px;display:block;margin-bottom:9px}
.mp-acts{display:flex;gap:8px;flex-wrap:wrap}
@media (max-width:900px){.mp-tbl{max-height:none}}
`;
function css(){ if(document.getElementById('mpCss')) return; const s=document.createElement('style'); s.id='mpCss'; s.textContent=CSS; document.head.appendChild(s); }

export async function mountMoneyPage(el, opts = {}){
  css();
  const me = opts.user || auth.getCurrentUser();
  el.innerHTML = `<div class="mp">
    <div class="pg-head"><div><h2>💰 المركز المالي</h2><p class="pg-sub">فلتر المجموعات: واقعي · افتراضي · ناقص · مرحلة · سنتر · أستاذ</p></div>
      <div class="hub-row-actions"><button class="mp-b gh" data-csv>⬇️ CSV</button><a class="mp-b gh" href="#settlement">🤝 التسوية</a><a class="mp-b gh" href="#ledger">📒 الدفتر</a></div></div>
    <div id="mpFilter"></div>
    <div id="mpBody"></div></div>`;
  const body = el.querySelector('#mpBody');
  const render = groups => paintBody(body, groups, me, () => mountMoneyPage(el, opts));
  const draw = () => mountGroupFilter(el.querySelector('#mpFilter'), { screen:'money', state, user:me, onChange:render });
  draw();
  render(applyFilter(groupsInScope(me), state));
  el.querySelector('[data-csv]').onclick = () => exportCSV(applyFilter(groupsInScope(me), state));
}
function metrics(g){
  const key = cycles.openRangeOf(g).key;
  const ids = g.studentIds || [];
  let fee = 0, paid = 0, due = 0, arrears = 0;
  for(const sid of ids){
    const s = repo.get('users', sid); if(!s) continue;
    const rows = payments.dueMonths(sid, g);
    const cur = rows.find(r => r.month === key);
    if(cur){ fee += num(cur.fee); paid += num(cur.paid); due += num(cur.rem); }
    arrears += rows.filter(r => r.month !== key).reduce((x,r) => x + num(r.rem), 0);
  }
  const r = realityOf(g);
  const virtualFee = r.virtual * num(g.monthlyFee);
  return { key, fee, paid, due, arrears, virtualFee, ...r,
    potential: fee + virtualFee, pct: fee > 0 ? Math.round(paid*100/fee) : 0 };
}
function paintBody(body, groups, me, re){
  const rows = groups.map(g => ({ g, m: metrics(g) }));
  const T = rows.reduce((a,{m}) => ({ fee:a.fee+m.fee, paid:a.paid+m.paid, due:a.due+m.due, arrears:a.arrears+m.arrears, virtualFee:a.virtualFee+m.virtualFee, real:a.real+m.real, expected:a.expected+m.expected }), { fee:0,paid:0,due:0,arrears:0,virtualFee:0,real:0,expected:0 });
  body.innerHTML = `<div class="mp">
    <div class="mp-kpis">
      ${[['💵',fmt(T.fee),'مستهدف واقعي','--kh:#7c6df2;--kh2:#a78bfa'],
         ['✅',fmt(T.paid),'محصّل','--kh:#10b981;--kh2:#34d399'],
         ['⏳',fmt(T.due),'متبقي الدورة','--kh:#f59e0b;--kh2:#fbbf24'],
         ['⚠️',fmt(T.arrears),'متأخرات','--kh:#ef4444;--kh2:#f87171'],
         ['🔮',fmt(T.virtualFee),'إيراد افتراضي','--kh:#22d3ee;--kh2:#67e8f9'],
         ['📈',fmt(T.fee+T.virtualFee),'الإجمالي المتوقع','--kh:#ec4899;--kh2:#f9a8d4']]
        .map(([i,v,l,st],k)=>`<div class="mp-k mp-a" style="${st};animation-delay:${k*45}ms"><i>${i}</i><b>${v}</b><span>${l}</span></div>`).join('')}
    </div>
    ${T.virtualFee?`<div class="mp-note amber">🔮 <b>${fmt(T.virtualFee)} ج</b> إيراد افتراضي من <b>${Math.max(0,T.expected-T.real)}</b> مقعد لسه مش مسجّل. ده تقدير مش محصّل.</div>`:''}
    ${rows.length?`<div class="mp-tbl"><table><thead><tr>
      <th>المجموعة</th><th>الصف</th><th>السنتر</th><th>واقعي</th><th>متوقع</th><th>افتراضي</th><th>الشهرية</th><th>مستهدف</th><th>محصّل</th><th>متبقي</th><th>متأخرات</th><th>%</th><th></th>
    </tr></thead><tbody>${rows.map(({g,m}) => `<tr class="${m.isEmpty?'empty':m.hasGap?'gap':''}">
      <td><b>${esc(g.name)}</b></td>
      <td>${esc(g.grade||'—')}</td>
      <td>${esc(g.center||'—')}</td>
      <td style="font-family:'Poppins';color:${m.real?'#34d399':'#8b97ba'}">${m.real}</td>
      <td style="font-family:'Poppins'">${m.expected||'—'}</td>
      <td style="font-family:'Poppins';color:${m.virtual?'#fbbf24':'#8b97ba'}">${m.virtual||'—'}</td>
      <td style="font-family:'Poppins'">${fmt(num(g.monthlyFee))}</td>
      <td style="font-family:'Poppins'">${fmt(m.fee)}</td>
      <td style="font-family:'Poppins';color:#34d399">${fmt(m.paid)}</td>
      <td style="font-family:'Poppins';color:${m.due?'#fbbf24':'#34d399'}">${fmt(m.due)}</td>
      <td style="font-family:'Poppins';color:${m.arrears?'#f87171':'#8b97ba'}">${fmt(m.arrears)}</td>
      <td><span class="mp-pill ${m.pct>=100?'jade':m.pct>=50?'amber':'rose'}">${m.pct}%</span></td>
      <td><a class="mp-b gh" href="#ledger" data-g="${esc(g.id)}">📒</a></td></tr>`).join('')}</tbody></table></div>`
      :'<div class="mp-tbl"><div class="mp-empty"><i>🔎</i>مفيش مجموعات بالفلاتر دي</div></div>'}
  </div>`;
}
function exportCSV(groups){
  const head = ['المجموعة','الصف','السنتر','الأستاذ','مسجّل واقعي','متوقع','افتراضي','الشهرية','مستهدف','محصّل','متبقي','متأخرات','إيراد افتراضي','نسبة السداد'];
  const body = groups.map(g => { const m = metrics(g);
    return [g.name, g.grade||'', g.center||'', repo.get('users',g.teacherId)?.name||'', m.real, m.expected, m.virtual, num(g.monthlyFee), m.fee, m.paid, m.due, m.arrears, m.virtualFee, m.pct+'%']; });
  const csv = '\uFEFF'+[head,...body].map(r=>r.map(c=>'"'+String(c??'').replace(/"/g,'""')+'"').join(',')).join('\n');
  const u = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a = document.createElement('a'); a.href=u; a.download='eduflow-finance-'+new Date().toISOString().slice(0,10)+'.csv'; a.click();
  setTimeout(()=>URL.revokeObjectURL(u),1400); toast.success('اتنزّل '+groups.length+' مجموعة ⬇️');
}
export default mountMoneyPage;