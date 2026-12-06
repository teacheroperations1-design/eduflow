// Cleanup desk v4 — reads the shared inventory (js/core/inventory.js) so the file list
// lives in ONE place. Real reference graph: static imports · export-from · literal import() ·
// any relative path string (mod:'../ui/…') · new URL(...,import.meta.url) · HTML href/src ·
// CSS @import/url · manifest src · sw precache. Plus a basename safety net.
import { esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { countAll, reveal, bag } from '../components/motion.js';
import { ALL, ENTRY, DELETED, isText } from '../../core/inventory.js';

const ROOT = new URL('../../../', import.meta.url).href;
const CSS = `
.cl-prog{display:flex;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap}
.cl-bar{flex:1;min-width:180px;height:10px;border-radius:99px;background:rgba(148,163,184,.18);overflow:hidden}
.cl-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#6366f1,#a78bfa,#22d3ee);transition:width .25s}
.cl-pt{font-size:12px;color:var(--muted);font-weight:700;font-family:var(--font-en)}
.cl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:9px}
.cl-file{display:flex;align-items:flex-start;gap:9px;padding:9px 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface-solid);font-size:11.5px}
.cl-file.dead{border-color:rgba(245,158,11,.5);background:rgba(245,158,11,.07)}
.cl-file.missing{border-color:rgba(239,68,68,.5);background:rgba(239,68,68,.07)}
.cl-file.used{border-color:rgba(34,197,94,.3)}
.cl-file.saved{border-color:rgba(59,130,246,.45);background:rgba(59,130,246,.06)}
.cl-file.gone{border-color:rgba(148,163,184,.3);opacity:.75}
.cl-file .n{flex:1;min-width:0}
.cl-file b{display:block;font-family:var(--font-en);font-size:10.5px;word-break:break-all;line-height:1.5}
.cl-file small{display:block;color:var(--muted);font-size:9.5px;line-height:1.5;margin-top:2px}
.cl-file .mk{font-size:14px;flex:none}
.cl-file .kb{font-family:var(--font-en);font-size:10px;color:var(--muted);flex:none}
.cl-note{background:rgba(59,130,246,.1);border:1px solid rgba(59,130,246,.3);color:var(--text-2);border-radius:var(--radius-sm);padding:10px 14px;font-size:12.5px;line-height:1.85;margin-bottom:12px}
.cl-note.warn{background:rgba(245,158,11,.1);border-color:rgba(245,158,11,.4);color:var(--warning);font-weight:700}
.cl-note.ok{background:rgba(34,197,94,.1);border-color:rgba(34,197,94,.35)}
.cl-note.bad{background:rgba(239,68,68,.1);border-color:rgba(239,68,68,.4);color:var(--danger);font-weight:700}
.cl-sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:9px;margin-bottom:14px}
.cl-sb{background:var(--surface-solid);border:1px solid var(--border);border-radius:var(--radius-sm);padding:12px;text-align:center}
.cl-sb b{display:block;font-family:var(--font-en);font-size:22px;font-weight:800;color:var(--accent)}
.cl-sb span{font-size:10px;color:var(--muted);font-weight:700}
.cl-sb.ok{border-color:rgba(34,197,94,.4)}.cl-sb.ok b{color:var(--success)}
.cl-sb.warn{border-color:rgba(245,158,11,.45)}.cl-sb.warn b{color:var(--warning)}
.cl-sb.bad{border-color:rgba(239,68,68,.5)}.cl-sb.bad b{color:var(--danger)}
.cl-sb.info{border-color:rgba(59,130,246,.4)}.cl-sb.info b{color:var(--info)}
.cl-cmd{width:100%;min-height:80px;font-family:var(--font-en);font-size:11.5px;line-height:1.7;direction:ltr;text-align:left;background:var(--surface-solid);border:1px solid var(--border);border-radius:var(--radius-sm);padding:11px;color:var(--text-2);resize:vertical}
.cl-acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
@media (max-width:640px){.cl-grid{grid-template-columns:1fr}.cl-sum{grid-template-columns:repeat(2,1fr)}}
`;
function ensureCss(){ if(document.getElementById('clCss')) return; const s = document.createElement('style'); s.id = 'clCss'; s.textContent = CSS; document.head.appendChild(s); }
const state = { result: null, running: false };
let fx = bag();

function resolve(spec, fromFile){
  if(!spec) return null;
  const s = String(spec).trim().split('?')[0].split('#')[0];
  if(!s || /^(https?:|data:|blob:|mailto:|tel:|#)/i.test(s)) return null;
  if(!/\.(js|css|html|svg|json|webmanifest|png|jpg|jpeg|webp|woff2?)$/i.test(s)) return null;
  try {
    const url = new URL(s, ROOT + fromFile);
    if(!url.href.startsWith(ROOT)) return null;
    return decodeURIComponent(url.href.slice(ROOT.length));
  } catch { return null; }
}
function extractRefs(text, file){
  const out = new Set();
  const add = (spec, base) => { const n = resolve(spec, base || file); if(n) out.add(n); };
  if(/\.html?$/i.test(file)){
    for(const re of [/(?:href|src)\s*=\s*["']([^"']+)["']/gi]){ let m; while((m = re.exec(text))) add(m[1]); }
    for(const re of [/import\s+["']([^"']+)["']/g, /from\s+["']([^"']+)["']/g, /import\s*\(\s*["']([^"']+)["']\s*\)/g]){ let m; while((m = re.exec(text))) add(m[1]); }
    for(const re of [/["'`](\.\.?\/[^"'`\s]+\.(?:js|css|html|json|svg|webmanifest))["'`]/g]){ let m; while((m = re.exec(text))) add(m[1]); }
  } else if(/\.js$/i.test(file)){
    for(const re of [
      /import\s+(?:[\w*{}\s,$]*?\s+from\s+)?["'](\.[^"']+)["']/g,
      /export\s+(?:\*|\{[^}]*\})\s+from\s+["'](\.[^"']+)["']/g,
      /import\s*\(\s*["'](\.[^"']+)["']\s*\)/g
    ]){ let m; while((m = re.exec(text))){ const s = m[1]; add(/\.(js|css|json)$/i.test(s) ? s : s + '.js'); } }
    for(const re of [/["'`](\.\.?\/[^"'`\s]+?\.(?:js|css|html|json|svg|webmanifest))["'`]/g]){ let m; while((m = re.exec(text))) add(m[1]); }
    for(const re of [/new\s+URL\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url\s*\)/g]){ let m; while((m = re.exec(text))) add(m[1]); }
  } else if(/\.css$/i.test(file)){
    for(const re of [/@import\s+(?:url\()?["']?([^"')]+)["']?\)?/g, /url\(\s*["']?([^"')]+)["']?\s*\)/g]){ let m; while((m = re.exec(text))) add(m[1]); }
  } else if(/manifest/i.test(file)){
    for(const re of [/"(?:src|href)"\s*:\s*"([^"]+)"/g]){ let m; while((m = re.exec(text))) add(m[1]); }
  } else if(/^sw\.js$/.test(file)){
    for(const re of [/["']([^"'\s]+\.(?:css|js|html|svg|json|webmanifest))["']/g]){ let m; while((m = re.exec(text))) add(m[1], 'sw.js'); }
  }
  return [...out];
}
async function crawl(onProgress){
  const texts = new Map(), sizes = new Map(), absent = new Set();
  let done = 0;
  const BATCH = 12;
  for(let i = 0; i < ALL.length; i += BATCH){
    await Promise.all(ALL.slice(i, i + BATCH).map(async f => {
      try {
        const r = await fetch(ROOT + f, { cache: 'no-store' });
        if(r.ok){ const t = isText(f) ? await r.text() : ''; texts.set(f, t); sizes.set(f, Math.round(t.length / 1024)); }
        else absent.add(f);
      } catch { absent.add(f); }
      done++; onProgress(done, ALL.length);
    }));
  }
  const refs = new Map();
  const addRef = (t, s) => { if(!refs.has(t)) refs.set(t, new Set()); refs.get(t).add(s); };
  for(const [f, txt] of texts) for(const t of extractRefs(txt, f)) addRef(t, f);
  const rescued = [];
  for(const f of ALL.filter(x => texts.has(x) && !ENTRY.has(x) && !refs.has(x))){
    const base = f.split('/').pop();
    const sources = [];
    for(const [g, txt] of texts){ if(g === f) continue; if(txt.includes(base)){ sources.push(g); if(sources.length >= 3) break; } }
    if(sources.length){ for(const s of sources) addRef(f, s); rescued.push({ file: f, sources }); }
  }
  const srcOf = t => [...(refs.get(t) || [])];
  const broken = [...refs.keys()].filter(t => !texts.has(t) && !absent.has(t));
  const dead = ALL.filter(f => texts.has(f) && !ENTRY.has(f) && !refs.has(f));
  const used = ALL.filter(f => texts.has(f) && (ENTRY.has(f) || refs.has(f)));
  const totalKb = [...sizes.values()].reduce((a, b) => a + b, 0);
  return {
    expected: ALL.length, present: texts.size, totalKb,
    absent: [...absent], broken, rescued,
    dead: dead.map(f => ({ file: f, kb: sizes.get(f) || 0 })),
    used: used.map(f => ({ file: f, kb: sizes.get(f) || 0, sources: srcOf(f).slice(0, 4), entry: ENTRY.has(f) })),
    biggest: [...sizes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([file, kb]) => ({ file, kb })),
    refs
  };
}
export async function mountCleanupHub(el, opts = {}){
  ensureCss(); fx.dispose(); fx = bag();
  el.innerHTML = `
    <div class="pg-head"><div><h2>🧹 تنظيف الملفات</h2><p class="pg-sub">v4 — القائمة من <code>core/inventory.js</code> (مصدر واحد) · ${ALL.length} ملف متوقّع</p></div>
      <div class="hub-row-actions"><button class="btn btn-primary btn-sm" data-run>${state.result ? '🔄 إعادة الفحص' : '▶️ ابدأ الفحص'}</button></div></div>
    <div class="cl-note">الأداة <b>مش بتمسح حاجة</b>. نقط الدخول مستثناة، وأي ملف اسمه مذكور في ملف تاني بيتعتبر مستخدم. القائمة بتتحدّث من <code>js/core/inventory.js</code> بس.</div>
    <div class="cl-prog"><div class="cl-bar"><i id="clBar" style="width:0%"></i></div><span class="cl-pt" id="clPt">0 / ${ALL.length}</span></div>
    <div id="clBody"><div class="card empty"><span class="ico">🧹</span>دوس «ابدأ الفحص».</div></div>`;
  el.querySelector('[data-run]').onclick = async () => {
    if(state.running) return;
    state.running = true;
    const btn = el.querySelector('[data-run]'); btn.disabled = true; btn.textContent = 'بيفحص…';
    const body = el.querySelector('#clBody');
    body.innerHTML = '<div class="card empty">⏳ بيقرا الملفات…</div>';
    try {
      state.result = await crawl((d, t) => {
        const bar = el.querySelector('#clBar'); if(bar) bar.style.width = Math.round(d * 100 / t) + '%';
        const pt = el.querySelector('#clPt'); if(pt) pt.textContent = d + ' / ' + t;
      });
      render(body, state.result);
      fx.add(countAll(body)); fx.add(reveal(body));
      toast.success('خلص — ' + state.result.dead.length + ' ميت · ' + state.result.broken.length + ' مكسور');
    } catch(e){ body.innerHTML = `<div class="card empty">⛔ ${esc(e.message)}</div>`; }
    state.running = false; btn.disabled = false; btn.textContent = '🔄 إعادة الفحص';
  };
  if(state.result){ render(el.querySelector('#clBody'), state.result); el.querySelector('#clBar').style.width = '100%'; el.querySelector('#clPt').textContent = ALL.length + ' / ' + ALL.length; }
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}
function render(body, R){
  const deadPaths = R.dead.map(d => d.file);
  body.innerHTML = `
    <div class="cl-sum">
      <div class="cl-sb"><b class="num" data-count="${R.present}">0</b><span>ملف موجود</span></div>
      <div class="cl-sb ok"><b class="num" data-count="${R.used.length}">0</b><span>مستخدم</span></div>
      <div class="cl-sb warn"><b class="num" data-count="${R.dead.length}">0</b><span>ميت 🗑️</span></div>
      <div class="cl-sb info"><b class="num" data-count="${R.rescued.length}">0</b><span>ديناميكي</span></div>
      <div class="cl-sb ${R.broken.length ? 'bad' : 'ok'}"><b class="num" data-count="${R.broken.length}">0</b><span>مرجع مكسور</span></div>
      <div class="cl-sb"><b class="num">${R.totalKb}</b><span>KB كود</span></div>
    </div>
    ${R.absent.length ? `<div class="card" data-reveal><div class="card-title">⛔ في القائمة ومش موجود <span class="chip bad num">${R.absent.length}</span></div>
      <div class="cl-note warn">ملفات لسه في <code>inventory.js</code> بس اتحذفت من المشروع — شيلها من القائمة.</div>
      <div class="cl-grid">${R.absent.map(f => `<div class="cl-file missing"><span class="mk">⛔</span><div class="n"><b>${esc(f)}</b><small>مش موجود على السيرفر</small></div></div>`).join('')}</div></div>` : ''}
    ${R.dead.length ? `<div class="card" data-reveal>
      <div class="card-title">🗑️ ملفات ميتة <span class="chip warn num">${R.dead.length}</span></div>
      <div class="cl-note warn">لا مرجع ولا اسمها مذكور في أي ملف — آمنة للحذف.</div>
      <div class="cl-grid">${R.dead.map(d => `<div class="cl-file dead"><span class="mk">🗑️</span><div class="n"><b>${esc(d.file)}</b><small>مفيش أي أثر ليه</small></div><span class="kb">${d.kb}KB</span></div>`).join('')}</div>
      <div class="hub-sub">⌨️ أوامر حذف</div>
      <div class="rg-two">
        <div><label class="hub-muted">Mac / Linux</label><textarea class="cl-cmd" id="clRm" readonly>${esc(deadPaths.map(f => 'rm "' + f + '"').join('\n'))}</textarea><button class="btn btn-ghost btn-sm" data-copy="#clRm" style="margin-top:6px">📋 نسخ</button></div>
        <div><label class="hub-muted">PowerShell</label><textarea class="cl-cmd" id="clPs" readonly>${esc(deadPaths.map(f => 'Remove-Item "' + f + '"').join('\n'))}</textarea><button class="btn btn-ghost btn-sm" data-copy="#clPs" style="margin-top:6px">📋 نسخ</button></div>
      </div></div>`
      : `<div class="card" data-reveal><div class="card-title">🎉 المشروع نضيف</div><div class="cl-note ok">مفيش ولا ملف ميت — كل الموجود مستخدم فعلاً.</div></div>`}
    ${R.rescued.length ? `<div class="card" data-reveal><div class="card-title">🛡️ تحميل ديناميكي <span class="chip info num">${R.rescued.length}</span></div>
      <div class="cl-note">بتتحمّل عبر <code>mod:'../ui/…'</code> ثم <code>import(sec.mod)</code> — <b>مستخدمين ومش ميتة</b>.</div>
      <div class="cl-grid">${R.rescued.map(r => `<div class="cl-file saved"><span class="mk">🛡️</span><div class="n"><b>${esc(r.file)}</b><small>مذكور في: ${r.sources.map(esc).join(' · ')}</small></div></div>`).join('')}</div></div>` : ''}
    ${R.broken.length ? `<div class="card" data-reveal><div class="card-title">🔌 مراجع مكسورة <span class="chip bad num">${R.broken.length}</span></div>
      <div class="cl-note bad">ملف مطلوب في الكود ومش موجود — بيسبب خطأ تحميل. ابعتلي القائمة وأصلحها.</div>
      <div class="cl-grid">${R.broken.map(f => `<div class="cl-file missing"><span class="mk">🔌</span><div class="n"><b>${esc(f)}</b><small>مطلوب من: ${[...(R.refs.get(f) || [])].slice(0, 3).map(esc).join(' · ')}</small></div></div>`).join('')}</div></div>`
      : '<div class="card" data-reveal><div class="cl-note ok">✅ مفيش مراجع مكسورة.</div></div>'}
    <div class="card" data-reveal><div class="card-title">✅ اتحذف بنجاح <span class="chip ok num">${DELETED.length}</span></div>
      <div class="cl-grid">${DELETED.map(f => `<div class="cl-file gone"><span class="mk">✅</span><div class="n"><b>${esc(f)}</b><small>اتشال من المشروع والقائمة</small></div></div>`).join('')}</div></div>
    <div class="card" data-reveal><div class="card-title">📦 أكبر 10 ملفات</div>
      <div class="cl-grid">${R.biggest.map(b => `<div class="cl-file"><span class="mk">📄</span><div class="n"><b>${esc(b.file)}</b></div><span class="kb">${b.kb}KB</span></div>`).join('')}</div></div>
    <div class="card" data-reveal><div class="card-title">✅ المستخدمة <span class="chip ok num">${R.used.length}</span></div>
      <details><summary class="hub-muted" style="cursor:pointer;padding:6px 0">عرض القائمة</summary>
        <div class="cl-grid" style="margin-top:9px">${R.used.map(u => `<div class="cl-file used"><span class="mk">✅</span><div class="n"><b>${esc(u.file)}</b><small>${u.entry ? 'نقطة دخول' : u.sources.map(esc).join(' · ')}</small></div><span class="kb">${u.kb}KB</span></div>`).join('')}</div></details></div>
    <div class="cl-acts"><button class="btn btn-ghost" data-report>⬇️ تنزيل التقرير</button><button class="btn btn-ghost" data-copy-all>📋 نسخ النتائج</button></div>`;
  body.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => {
    const ta = body.querySelector(b.dataset.copy);
    try { await navigator.clipboard.writeText(ta.value); toast.success('اتنسخ 📋'); } catch { toast.error('النسخ مش متاح'); }
  });
  const report = () => [
    'EduFlow cleanup v4 — ' + new Date().toLocaleString('ar-EG'),
    'Expected: ' + R.expected + ' · present: ' + R.present + ' · used: ' + R.used.length + ' · dead: ' + R.dead.length + ' · dynamic: ' + R.rescued.length + ' · broken: ' + R.broken.length + ' · code: ' + R.totalKb + 'KB',
    '', '=== DEAD ===', ...R.dead.map(d => d.file),
    '', '=== IN INVENTORY BUT ABSENT ===', ...R.absent,
    '', '=== BROKEN REFS ===', ...R.broken.map(f => f + '  ← ' + [...(R.refs.get(f) || [])].join(', ')),
    '', '=== DYNAMIC (do not delete) ===', ...R.rescued.map(r => r.file + '  ← ' + r.sources.join(', ')),
    '', '=== ALREADY DELETED ===', ...DELETED,
    '', '=== BIGGEST ===', ...R.biggest.map(b => b.kb + 'KB  ' + b.file),
    '', '=== USED ===', ...R.used.map(u => u.file + (u.entry ? '  [entry]' : '  ← ' + u.sources.join(', ')))
  ].join('\n');
  body.querySelector('[data-report]').onclick = () => {
    const url = URL.createObjectURL(new Blob([report()], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'eduflow-cleanup.txt'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1200); toast.success('اتنزّل ⬇️');
  };
  body.querySelector('[data-copy-all]').onclick = async () => { try { await navigator.clipboard.writeText(report()); toast.success('اتنسخ 📋'); } catch {} };
}