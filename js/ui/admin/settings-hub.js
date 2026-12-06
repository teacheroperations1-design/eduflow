// Platform settings — every tab explains itself. Connection state is derived from the REAL
// adapter (idb / local / ls are all LOCAL; only rest / firebase are remote).
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import * as sys from '../../domain/system-health.js';
import * as ops from '../../domain/ops.js';
import { saveImage, loadImage, removeImage, imageStats } from '../../core/images.js';
import { countAll, reveal, bag } from '../components/motion.js';

const ADAPTER_KEY = 'eduflow_adapter';
const CFG_KEY = 'eduflow_adapter_cfg';
const LOCAL_MODES = new Set(['local', 'ls', 'idb', 'indexeddb', 'memory', '']);

function readCfg(){
  try { const c = repo.config; const v = typeof c === 'function' ? c() : c; if(v && typeof v === 'object') return v; } catch {}
  try { return JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); } catch { return {}; }
}
function readMode(){ try { return String(repo.mode || 'idb').toLowerCase(); } catch { return 'idb'; } }
function readKind(){
  const cfg = readCfg();
  const stored = String(localStorage.getItem(ADAPTER_KEY) || '').toLowerCase();
  const mode = readMode();
  if(stored && !LOCAL_MODES.has(stored)) return stored;
  if(cfg.kind && !LOCAL_MODES.has(String(cfg.kind).toLowerCase())) return String(cfg.kind).toLowerCase();
  if(!LOCAL_MODES.has(mode)) return mode;
  return 'local';
}
function isRemote(){ return !LOCAL_MODES.has(readKind()); }
function hasRemoteConfig(){
  const c = readCfg();
  return !!(c.projectId || c.apiKey || c.baseUrl);
}
function writeCfg(cfg){ try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch {} }
async function applyAdapter(kind, cfg){
  try { sys.makeBackup('before-adapter-' + kind); } catch {}
  writeCfg(cfg);
  try { localStorage.setItem(ADAPTER_KEY, kind); } catch {}
  if(typeof repo.useAdapter === 'function'){ try { await repo.useAdapter(kind, cfg); } catch(e){ console.info('[adapter]', e?.message); } }
  return true;
}

const CSS = `
.sx{
  --ink:#070b1c; --deep:#0b1226; --pane:#111a33; --pane2:#0d1428;
  --line:rgba(139,148,255,.16); --line2:rgba(148,163,184,.13);
  --txt:#eef2ff; --txt2:#c2cbe4; --mute:#8593b4;
  --iris:#7c6df2; --iris2:#a78bfa; --cyan:#22d3ee;
  --jade:#10b981; --jade2:#34d399;
  --amber:#f59e0b; --amber2:#fbbf24;
  --rose:#ef4444; --rose2:#f87171;
  --sky:#3b82f6;
  display:flex;flex-direction:column;gap:16px;
  font-family:var(--font-ar,'Cairo',system-ui,sans-serif);color:var(--txt)
}
.sx *{box-sizing:border-box}
.sx ::-webkit-scrollbar{width:10px;height:10px}
.sx ::-webkit-scrollbar-track{background:rgba(124,109,242,.07);border-radius:99px;margin:3px}
.sx ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.sx ::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--iris2),var(--cyan));background-clip:padding-box}
.sx ::selection{background:rgba(124,109,242,.35);color:#fff}
@keyframes sxIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes sxFlow{0%{background-position:0 0}100%{background-position:28px 0}}
@keyframes sxBreath{0%,100%{opacity:.55;transform:scale(1)}50%{opacity:1;transform:scale(1.14)}}
@keyframes sxSpin{to{transform:rotate(360deg)}}
.sx-a{animation:sxIn .45s cubic-bezier(.2,.85,.3,1) both}

/* ---- tabs ---- */
.sx-tabs{display:flex;gap:7px;overflow-x:auto;padding:2px 2px 7px;scrollbar-width:thin;scrollbar-color:var(--iris) rgba(124,109,242,.08)}
.sx-tab{flex:none;display:inline-flex;align-items:center;gap:7px;padding:11px 18px;border-radius:99px;
  border:1px solid var(--line2);background:rgba(11,18,38,.7);color:var(--txt2);
  font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap;
  transition:transform .18s,border-color .18s,background .18s,color .18s}
.sx-tab:hover{transform:translateY(-2px);border-color:rgba(167,139,250,.5);color:var(--iris2)}
.sx-tab.on{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;border-color:transparent;box-shadow:0 8px 22px rgba(92,79,214,.4)}
.sx-tab.on.warn{background:linear-gradient(135deg,var(--amber),#d97706);box-shadow:0 8px 22px rgba(217,119,6,.4)}
.sx-tab.on.bad{background:linear-gradient(135deg,var(--rose),#b91c1c);box-shadow:0 8px 22px rgba(185,28,28,.4)}
.sx-tab i{font-style:normal;font-size:15px;line-height:1}

/* ---- explainer ---- */
.sx-why{display:flex;gap:14px;padding:16px 18px;border-radius:16px;
  background:linear-gradient(120deg,rgba(124,109,242,.14),rgba(34,211,238,.06));
  border:1px solid rgba(124,109,242,.28);position:relative;overflow:hidden}
.sx-why::after{content:"";position:absolute;width:190px;height:190px;top:-110px;inset-inline-end:-50px;border-radius:50%;
  background:radial-gradient(circle,rgba(167,139,250,.3),transparent 68%);filter:blur(22px);pointer-events:none}
.sx-why .ic{font-size:28px;flex:none;line-height:1.2;position:relative;z-index:1}
.sx-why .tx{flex:1;min-width:0;position:relative;z-index:1}
.sx-why b{display:block;font-size:15.5px;font-weight:900;margin-bottom:5px;letter-spacing:.1px}
.sx-why p{font-size:12.5px;line-height:1.9;color:var(--txt2);margin:0}
.sx-why p + p{margin-top:7px}
.sx-why em{font-style:normal;color:var(--iris2);font-weight:800}
.sx-why strong{color:var(--amber2)}

/* ---- connection hero ---- */
.sx-conn{position:relative;overflow:hidden;border-radius:22px;padding:24px;
  border:1px solid transparent;box-shadow:0 22px 60px rgba(3,7,24,.5)}
.sx-conn.local{background:linear-gradient(140deg,rgba(16,185,129,.22),rgba(11,18,38,.9) 62%);border-color:rgba(52,211,153,.42)}
.sx-conn.remote{background:linear-gradient(140deg,rgba(245,158,11,.22),rgba(11,18,38,.9) 62%);border-color:rgba(251,191,36,.42)}
.sx-conn::before{content:"";position:absolute;inset:0;opacity:.14;pointer-events:none;
  background-image:radial-gradient(rgba(255,255,255,.5) 1px,transparent 1px);background-size:20px 20px}
.sx-connrow{position:relative;display:flex;align-items:center;gap:20px;flex-wrap:wrap}
.sx-badgebig{width:88px;height:88px;border-radius:26px;display:grid;place-items:center;flex:none;font-size:40px;
  box-shadow:0 12px 34px rgba(3,7,24,.45)}
.sx-conn.local .sx-badgebig{background:linear-gradient(145deg,var(--jade2),var(--jade));border:2px solid rgba(255,255,255,.28)}
.sx-conn.remote .sx-badgebig{background:linear-gradient(145deg,var(--amber2),var(--amber));border:2px solid rgba(255,255,255,.28)}
.sx-conntx{flex:1;min-width:220px}
.sx-conntx .eyebrow{font-size:11px;font-weight:800;letter-spacing:.6px;opacity:.85;text-transform:uppercase}
.sx-conntx h2{font-size:clamp(21px,3.4vw,29px);font-weight:900;margin:5px 0 7px;line-height:1.25}
.sx-conntx p{font-size:13px;line-height:1.9;color:var(--txt2);margin:0}
.sx-connstat{display:flex;gap:9px;flex-wrap:wrap}
.sx-cs{background:rgba(7,11,28,.55);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:12px 16px;text-align:center;min-width:92px}
.sx-cs b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:22px;font-weight:800;line-height:1.15}
.sx-conn.local .sx-cs b{color:var(--jade2)}
.sx-conn.remote .sx-cs b{color:var(--amber2)}
.sx-cs span{font-size:10px;font-weight:700;color:var(--mute)}

/* ---- flow diagram ---- */
.sx-flow{display:flex;align-items:center;gap:0;flex-wrap:nowrap;overflow-x:auto;padding:20px 4px 8px;scrollbar-width:none}
.sx-flow::-webkit-scrollbar{display:none}
.sx-node{flex:none;display:flex;flex-direction:column;align-items:center;gap:7px;min-width:104px;text-align:center}
.sx-node .box{width:70px;height:70px;border-radius:20px;display:grid;place-items:center;font-size:30px;
  background:rgba(11,18,38,.85);border:2px solid var(--line);transition:.25s}
.sx-node.live .box{border-color:rgba(52,211,153,.6);box-shadow:0 0 0 4px rgba(16,185,129,.12)}
.sx-node.dead .box{opacity:.34;filter:grayscale(.85);border-style:dashed}
.sx-node b{font-size:11.5px;font-weight:800;line-height:1.4}
.sx-node small{font-size:9.5px;color:var(--mute);line-height:1.4}
.sx-link{flex:1;min-width:64px;height:5px;border-radius:99px;position:relative;margin:0 4px;align-self:flex-start;margin-top:33px}
.sx-link.on{background:repeating-linear-gradient(90deg,var(--jade2) 0 12px,rgba(52,211,153,.22) 12px 28px);
  background-size:28px 100%;animation:sxFlow .85s linear infinite}
.sx-link.off{background:repeating-linear-gradient(90deg,rgba(148,163,184,.28) 0 6px,transparent 6px 14px)}
.sx-link .tag{position:absolute;top:-25px;left:50%;transform:translateX(-50%);white-space:nowrap;
  font-size:9.5px;font-weight:800;padding:3px 9px;border-radius:99px}
.sx-link.on .tag{background:rgba(16,185,129,.2);color:var(--jade2);border:1px solid rgba(52,211,153,.4)}
.sx-link.off .tag{background:rgba(148,163,184,.14);color:var(--mute);border:1px solid var(--line2)}

/* ---- generic cards ---- */
.sx-card{background:linear-gradient(150deg,rgba(17,26,51,.85),rgba(11,18,38,.7));
  border:1px solid var(--line);border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:13px;
  backdrop-filter:blur(12px);position:relative;overflow:hidden}
.sx-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;
  background:linear-gradient(180deg,var(--iris),var(--iris2))}
.sx-card.jade::before{background:linear-gradient(180deg,var(--jade2),var(--jade))}
.sx-card.amber::before{background:linear-gradient(180deg,var(--amber2),var(--amber))}
.sx-card.rose{border-color:rgba(248,113,113,.34);background:linear-gradient(150deg,rgba(239,68,68,.09),rgba(11,18,38,.8))}
.sx-card.rose::before{background:linear-gradient(180deg,var(--rose2),var(--rose))}
.sx-card.sky::before{background:linear-gradient(180deg,#60a5fa,var(--sky))}
.sx-ch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.sx-ch b{flex:1;min-width:140px;font-size:15px;font-weight:900;letter-spacing:.1px}
.sx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,310px),1fr));gap:14px;align-items:start}
.sx-line{display:flex;align-items:center;justify-content:space-between;gap:11px;padding:10px 0;
  border-bottom:1px dashed var(--line2);font-size:12px;flex-wrap:wrap}
.sx-line:last-child{border:none}
.sx-line span{color:var(--mute);font-weight:700}
.sx-line b{font-family:var(--font-en,'Poppins',monospace);font-weight:800}
.sx-line b.ar{font-family:inherit}
.sx-pill{font-size:9.5px;font-weight:800;padding:4px 11px;border-radius:99px;
  background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap;display:inline-block}
.sx-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.sx-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.sx-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.sx-pill.mute{background:rgba(148,163,184,.14);color:var(--mute)}

/* ---- notes ---- */
.sx-note{border-radius:13px;padding:12px 15px;font-size:12px;line-height:1.9;
  background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.sx-note b{color:var(--iris2)}
.sx-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}
.sx-note.jade b{color:var(--jade2)}
.sx-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}
.sx-note.amber b{color:var(--amber2)}
.sx-note.rose{background:rgba(239,68,68,.08);border-color:rgba(248,113,113,.3)}
.sx-note.rose b{color:var(--rose2)}
.sx-note code{font-family:var(--font-en,'Poppins',monospace);font-size:10.5px;background:rgba(148,163,184,.14);
  padding:2px 7px;border-radius:6px;color:var(--cyan);word-break:break-all}

/* ---- compare table ---- */
.sx-cmp{border:1px solid var(--line);border-radius:15px;overflow:auto;background:rgba(7,11,28,.5);
  scrollbar-width:thin;scrollbar-color:var(--iris) rgba(124,109,242,.08)}
.sx-cmp table{width:100%;border-collapse:collapse;font-size:12px;min-width:520px}
.sx-cmp th{background:linear-gradient(180deg,rgba(124,109,242,.2),rgba(124,109,242,.08));
  padding:12px 11px;text-align:start;font-size:10.5px;font-weight:800;white-space:nowrap;position:sticky;top:0}
.sx-cmp td{padding:11px;border-top:1px solid var(--line2);line-height:1.65}
.sx-cmp tr.hi td{background:rgba(16,185,129,.07)}
.sx-cmp td:first-child{font-weight:800;color:var(--txt)}

/* ---- KPIs ---- */
.sx-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:10px}
.sx-k{background:rgba(7,11,28,.6);border:1px solid var(--line2);border-radius:15px;padding:15px 11px;text-align:center;transition:transform .2s}
.sx-k:hover{transform:translateY(-3px)}
.sx-k i{font-style:normal;font-size:20px;display:block;line-height:1}
.sx-k b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:24px;font-weight:800;color:var(--iris2);margin-top:5px;line-height:1.1}
.sx-k.jade b{color:var(--jade2)}.sx-k.amber b{color:var(--amber2)}.sx-k.rose b{color:var(--rose2)}
.sx-k span{display:block;font-size:10px;color:var(--mute);font-weight:700;margin-top:4px;line-height:1.4}

/* ---- action buttons ---- */
.sx-acts{display:flex;gap:9px;flex-wrap:wrap}
.sx-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:150px;display:inline-flex;align-items:center;justify-content:center;gap:7px;
  padding:13px 18px;border-radius:13px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;
  font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;text-decoration:none!important;
  transition:transform .18s cubic-bezier(.2,.85,.3,1),box-shadow .18s,filter .18s;box-shadow:0 7px 20px rgba(92,79,214,.3)}
.sx-btn::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 32%,rgba(255,255,255,.24),transparent 68%);
  transform:translateX(-130%);transition:transform .6s cubic-bezier(.2,.85,.3,1);pointer-events:none}
.sx-btn:hover::after{transform:translateX(130%)}
.sx-btn:hover{transform:translateY(-3px);box-shadow:0 14px 32px rgba(92,79,214,.44)}
.sx-btn:active{transform:translateY(0) scale(.98)}
.sx-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669);box-shadow:0 7px 20px rgba(5,150,105,.32)}
.sx-btn.jade:hover{box-shadow:0 14px 32px rgba(5,150,105,.46)}
.sx-btn.amber{background:linear-gradient(135deg,var(--amber2),#d97706);box-shadow:0 7px 20px rgba(217,119,6,.32)}
.sx-btn.amber:hover{box-shadow:0 14px 32px rgba(217,119,6,.46)}
.sx-btn.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c);box-shadow:0 7px 20px rgba(185,28,28,.32)}
.sx-btn.rose:hover{box-shadow:0 14px 32px rgba(185,28,28,.46)}
.sx-btn.gh{background:rgba(11,18,38,.75);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.sx-btn.gh:hover{border-color:rgba(167,139,250,.55);color:var(--iris2);background:rgba(124,109,242,.1);box-shadow:0 8px 20px rgba(124,109,242,.18)}
.sx-btn.sm{padding:9px 14px;font-size:11.5px;min-width:0;flex:0 0 auto;border-radius:11px}
.sx-btn:disabled{opacity:.42;pointer-events:none;filter:grayscale(.5)}

/* ---- action row with description ---- */
.sx-actrow{display:flex;align-items:flex-start;gap:13px;padding:14px;border-radius:14px;
  background:rgba(7,11,28,.5);border:1px solid var(--line2);flex-wrap:wrap;transition:.18s}
.sx-actrow:hover{border-color:rgba(167,139,250,.4)}
.sx-actrow .tx{flex:1;min-width:190px}
.sx-actrow .tx b{display:block;font-size:13px;font-weight:800;margin-bottom:4px}
.sx-actrow .tx small{display:block;font-size:11px;color:var(--mute);line-height:1.8}
.sx-actrow .go{flex:none;align-self:center}

/* ---- storage bars ---- */
.sx-bar{height:13px;border-radius:99px;background:rgba(148,163,184,.16);overflow:hidden;position:relative}
.sx-bar i{display:block;height:100%;border-radius:99px;transition:width .9s cubic-bezier(.2,.85,.3,1)}
.sx-bar.jade i{background:linear-gradient(90deg,var(--jade2),var(--cyan))}
.sx-bar.amber i{background:linear-gradient(90deg,var(--amber2),var(--rose2))}
.sx-cols{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,196px),1fr));gap:9px}
.sx-col{display:flex;align-items:center;gap:9px;padding:10px 12px;border:1px solid var(--line2);
  border-radius:11px;background:rgba(7,11,28,.5);font-size:11.5px;transition:.16s}
.sx-col:hover{border-color:rgba(167,139,250,.4);background:rgba(124,109,242,.07)}
.sx-col .n{flex:1;min-width:0;font-family:var(--font-en,'Poppins',monospace);font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sx-col .c{font-family:var(--font-en,'Poppins',monospace);font-weight:800;color:var(--iris2)}
.sx-col .k{font-size:9.5px;color:var(--mute);font-family:var(--font-en,'Poppins',monospace)}

/* ---- purge checkboxes ---- */
.sx-chk{display:flex;align-items:flex-start;gap:11px;padding:13px;border:1px solid var(--line2);
  border-radius:13px;background:rgba(7,11,28,.5);cursor:pointer;transition:.16s}
.sx-chk:hover{border-color:rgba(167,139,250,.45)}
.sx-chk.on{border-color:rgba(248,113,113,.55);background:rgba(239,68,68,.08)}
.sx-chk input{width:19px;height:19px;accent-color:var(--rose);flex:none;margin-top:2px;cursor:pointer}
.sx-chk .n{flex:1;min-width:0}
.sx-chk b{display:block;font-size:12.5px;line-height:1.45}
.sx-chk small{display:block;font-size:10.5px;color:var(--mute);margin-top:4px;line-height:1.7}
.sx-chk .cnt{font-family:var(--font-en,'Poppins',monospace);font-size:15px;font-weight:800;color:var(--amber2);flex:none}
.sx-risk{font-size:8.5px;font-weight:800;padding:3px 8px;border-radius:99px;flex:none;white-space:nowrap}
.sx-risk.high{background:rgba(245,158,11,.2);color:var(--amber2)}
.sx-risk.medium{background:rgba(59,130,246,.2);color:#60a5fa}
.sx-risk.low{background:rgba(16,185,129,.18);color:var(--jade2)}

/* ---- backups ---- */
.sx-bk{display:flex;align-items:center;gap:12px;padding:13px 15px;border:1px solid var(--line2);
  border-radius:13px;background:rgba(7,11,28,.5);flex-wrap:wrap;transition:.16s}
.sx-bk:hover{border-color:rgba(167,139,250,.4)}
.sx-bk .n{flex:1;min-width:150px}
.sx-bk b{font-size:12.5px;display:block;font-family:var(--font-en,'Poppins',monospace)}
.sx-bk small{font-size:10.5px;color:var(--mute);display:block;margin-top:3px}

/* ---- logo ---- */
.sx-logo{display:flex;gap:15px;align-items:center;flex-wrap:wrap}
.sx-logo img{width:76px;height:76px;border-radius:18px;object-fit:contain;background:#fff;padding:7px;
  flex:none;border:1px solid rgba(124,109,242,.35);box-shadow:0 8px 22px rgba(3,7,24,.4)}
.sx-logo .pa{flex:1;min-width:175px;display:flex;gap:8px;flex-wrap:wrap}
.sx-preview{border-radius:16px;padding:19px;color:#fff;position:relative;overflow:hidden}
.sx-preview .row{display:flex;align-items:center;gap:12px;position:relative;z-index:1}
.sx-preview img{width:44px;height:44px;border-radius:12px;background:#fff;padding:5px;box-sizing:border-box}
.sx-empty{text-align:center;padding:32px;color:var(--mute);font-size:13px}
.sx-empty i{font-style:normal;font-size:36px;display:block;margin-bottom:10px}
.sx-faq{display:flex;flex-direction:column;gap:9px}
.sx-qa{border:1px solid var(--line2);border-radius:13px;background:rgba(7,11,28,.45);overflow:hidden}
.sx-qa summary{padding:13px 15px;cursor:pointer;font-size:12.5px;font-weight:800;list-style:none;
  display:flex;align-items:center;gap:9px;transition:.16s}
.sx-qa summary::-webkit-details-marker{display:none}
.sx-qa summary::before{content:"▸";color:var(--iris2);transition:transform .2s;flex:none}
.sx-qa[open] summary::before{transform:rotate(90deg)}
.sx-qa summary:hover{background:rgba(124,109,242,.08)}
.sx-qa .ans{padding:0 15px 14px;font-size:12px;line-height:1.95;color:var(--txt2);border-top:1px dashed var(--line2);padding-top:12px;margin:0 15px 14px;padding-inline:0}
@media (max-width:640px){
  .sx-grid{grid-template-columns:1fr}
  .sx-kpis{grid-template-columns:repeat(2,1fr)}
  .sx-conn{padding:18px}
  .sx-badgebig{width:66px;height:66px;font-size:30px;border-radius:20px}
  .sx-connstat{width:100%}
  .sx-cs{flex:1;min-width:0;padding:10px 8px}
  .sx-btn{flex:1 1 100%}
  .sx-btn.sm{flex:0 0 auto}
  .sx-node{min-width:84px}
  .sx-node .box{width:56px;height:56px;font-size:24px}
}
`;
function css(){ if(document.getElementById('sxCss')) return; const s=document.createElement('style'); s.id='sxCss'; s.textContent=CSS; document.head.appendChild(s); }
const state = { tab:'conn', purge:[], days:30 };
const fmt = n => Number(n||0).toLocaleString('en-US');
const dt = t => t ? new Date(t).toLocaleString('ar-EG',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : '—';
let fx = bag();
const meta = () => repo.get('meta','platform') || { id:'platform' };
const saveMeta = p => repo.set('meta','platform',{ ...meta(), ...p });

export async function mountSettingsHub(el, opts = {}){
  css(); fx.dispose(); fx = bag();
  const tabs = [
    ['conn','🔌','الاتصال والمزامنة',''],
    ['brand','🎨','هوية المنصة',''],
    ['links','🔗','الروابط',''],
    ['auto','🔔','الأتمتة',''],
    ['storage','🗄️','التخزين',''],
    ['backups','💾','النسخ',''],
    ['danger','☢️','منطقة الخطر','bad']
  ];
  el.innerHTML = `<div class="sx">
    <div class="pg-head"><div><h2>⚙️ إعدادات المنصة</h2><p class="pg-sub">كل تبويب بيشرح نفسه — اقرا الشرح اللي فوق قبل أي إجراء</p></div></div>
    <div class="sx-tabs">${tabs.map(([k,i,l,m])=>`<button class="sx-tab ${m} ${state.tab===k?'on':''}" data-tab="${k}"><i>${i}</i>${l}</button>`).join('')}</div>
    <div id="sxBody"></div></div>`;
  const re = () => mountSettingsHub(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{ state.tab=b.dataset.tab; re(); });
  const body = el.querySelector('#sxBody');
  if(state.tab==='conn') connTab(body, re);
  else if(state.tab==='brand') await brandTab(body, re);
  else if(state.tab==='links') linksTab(body, re);
  else if(state.tab==='auto') autoTab(body, re);
  else if(state.tab==='storage') await storageTab(body, re);
  else if(state.tab==='backups') backupsTab(body, re);
  else dangerTab(body, re);
  fx.add(countAll(body)); fx.add(reveal(body));
  document.addEventListener('ef:section-change',()=>fx.dispose(),{once:true});
}

/* ================= CONNECTION ================= */
function connTab(body, re){
  const remote = isRemote();
  const kind = readKind();
  const mode = readMode();
  const cfg = readCfg();
  const stats = sys.collectionStats();
  const configured = hasRemoteConfig();

  body.innerHTML = `<div class="sx">
    <div class="sx-conn ${remote?'remote':'local'} sx-a">
      <div class="sx-connrow">
        <div class="sx-badgebig">${remote?'☁️':'💾'}</div>
        <div class="sx-conntx">
          <div class="eyebrow">${remote?'الوضع الحالي · متزامن':'الوضع الحالي · محلي'}</div>
          <h2>${remote?'بياناتك بتترفع على سيرفر':'بياناتك على الجهاز ده وبس'}</h2>
          <p>${remote
            ? 'كل حفظ بيتبعت لـFirestore. أي حد يفتح نفس المشروع من أي جهاز هيشوف نفس البيانات. مناسب لما الطلاب يمسحوا الباركود من موبايلاتهم.'
            : 'مفيش أي اتصال بالنت للبيانات. كل حاجة في IndexedDB جوه المتصفح ده. لو فتحت من موبايل أو متصفح تاني هتلاقي المنصة فاضية. مناسب للتجربة والشغل على جهاز واحد.'}</p>
        </div>
        <div class="sx-connstat">
          <div class="sx-cs"><b>${fmt(stats.total)}</b><span>مستند محفوظ</span></div>
          <div class="sx-cs"><b>${stats.mb}</b><span>MB</span></div>
          <div class="sx-cs"><b>${esc(mode)}</b><span>repo.mode</span></div>
        </div>
      </div>
    </div>

    <div class="sx-card ${remote?'amber':'jade'} sx-a">
      <div class="sx-ch"><b>🔄 رحلة البيانات — إيه اللي بيحصل بالظبط</b></div>
      <div class="sx-flow">
        <div class="sx-node live"><div class="box">💻</div><b>جهازك</b><small>المتصفح ده</small></div>
        <div class="sx-link ${remote?'on':'off'}"><span class="tag">${remote?'بيرفع ✓':'مقطوع ✕'}</span></div>
        <div class="sx-node ${remote?'live':'dead'}"><div class="box">☁️</div><b>Firestore</b><small>السيرفر</small></div>
        <div class="sx-link ${remote?'on':'off'}"><span class="tag">${remote?'بينزل ✓':'مقطوع ✕'}</span></div>
        <div class="sx-node ${remote?'live':'dead'}"><div class="box">📱</div><b>أجهزة تانية</b><small>موبايل الطالب</small></div>
      </div>
      <div class="sx-note ${remote?'amber':'jade'}">
        ${remote
          ? '<b>متزامن</b> معناها: حفظت طالب هنا → اترفع على السيرفر → ولي الأمر يفتحه من موبايله يلاقيه. ده اللي بيخلي الباركود يشتغل من أي جهاز.'
          : '<b>محلي</b> معناها: حفظت طالب هنا → اتخزن في المتصفح ده بس → لو الطالب مسح الباركود من موبايله مش هيلاقي حسابه. مفيش أي بيانات بتطلع بره الجهاز.'}
      </div>
    </div>

    <div class="sx-card sx-a">
      <div class="sx-ch"><b>📊 مقارنة الأوضاع التلاتة</b></div>
      <div class="sx-cmp"><table>
        <thead><tr><th>الوضع</th><th>البيانات فين؟</th><th>الطالب يمسح من موبايله؟</th><th>بيستهلك نت؟</th><th>إمتى تستخدمه؟</th></tr></thead>
        <tbody>
          <tr class="${!remote?'hi':''}"><td>💾 محلي (idb)</td><td>المتصفح ده بس</td><td>❌ لأ</td><td>❌ صفر</td><td>التجربة والتطوير على جهاز واحد</td></tr>
          <tr class="${remote&&kind==='firebase'?'hi':''}"><td>☁️ Firebase</td><td>سيرفر Google</td><td>✅ آه</td><td>✅ قراية وكتابة</td><td>التشغيل الحقيقي مع الطلاب</td></tr>
          <tr class="${remote&&kind==='rest'?'hi':''}"><td>🌐 REST API</td><td>سيرفرك الخاص</td><td>✅ آه</td><td>✅ قراية وكتابة</td><td>لو عندك سيرفر جاهز</td></tr>
        </tbody></table></div>
      <div class="sx-note">الصف المظلّل بالأخضر هو وضعك الحالي.</div>
    </div>

    <div class="sx-card sx-a">
      <div class="sx-ch"><b>🎛️ تحويل الوضع</b><span class="sx-pill ${remote?'amber':'jade'}">${remote?'متزامن دلوقتي':'محلي دلوقتي'}</span></div>

      <div class="sx-actrow">
        <div class="tx"><b>💾 التحويل للوضع المحلي</b>
          <small>البيانات اللي على جهازك <b>مش بتروح</b> — بس الرفع بيقف فوراً. اللي اترفع على السيرفر قبل كده بيفضل هناك لحد ما تمسحه من Firebase Console. لو رجعت تاني لـFirebase هتلاقي البيانات القديمة موجودة.</small></div>
        <div class="go"><button class="sx-btn jade sm" data-go-local ${remote?'':'disabled'}>${remote?'💾 حوّل محلي':'أنت محلي بالفعل'}</button></div>
      </div>

      <div class="sx-actrow">
        <div class="tx"><b>☁️ الاتصال بـFirebase</b>
          <small>هتدخل projectId و apiKey من Firebase Console. بعد الاتصال كل حفظ هيتزامن والطلاب يقدروا يمسحوا الباركود من موبايلاتهم. <b>البيانات المحلية بتترفع كلها</b> أول مرة.</small></div>
        <div class="go"><button class="sx-btn amber sm" data-go-fb>${remote&&kind==='firebase'?'✏️ عدّل الإعدادات':'☁️ اتصل'}</button></div>
      </div>

      <div class="sx-actrow">
        <div class="tx"><b>🌐 الاتصال بـREST API</b>
          <small>لو عندك سيرفر خاص بيوفّر GET/PUT/DELETE على <code>/{col}/{id}</code>. بديل لـFirebase لو عاوز تتحكم في السيرفر بنفسك.</small></div>
        <div class="go"><button class="sx-btn gh sm" data-go-rest>🌐 إعداد REST</button></div>
      </div>

      <div class="sx-actrow" style="border-color:rgba(248,113,113,.3)">
        <div class="tx"><b>🔄 إعادة تعيين الاتصال (Reset API)</b>
          <small><b>ده مش بيمسح بياناتك.</b> بيمسح بس <b>إعدادات الاتصال</b> المحفوظة في المتصفح (projectId · apiKey · رابط السيرفر · التوكن) ويرجّع الوضع محلي. استخدمه لو الاتصال بايظ أو عاوز تبدأ إعداد الاتصال من الصفر. البيانات اللي في IndexedDB بتفضل زي ما هي.</small></div>
        <div class="go"><button class="sx-btn rose sm" data-reset-api>🔄 إعادة تعيين</button></div>
      </div>

      <div class="sx-note jade">💡 كل تحويل بيعمل <b>نسخة احتياطية تلقائية</b> الأول وبيعيد تحميل الصفحة. تقدر تنزّل نسخة كملف كمان من تبويب «النسخ».</div>
      <div class="sx-acts"><button class="sx-btn gh" data-dl-now>⬇️ نزّل نسخة احتياطية دلوقتي</button></div>
    </div>

    <div class="sx-card sky sx-a">
      <div class="sx-ch"><b>🔍 التشخيص — إزاي عرفت أنا متصل ولا لأ</b></div>
      <div class="sx-line"><span>مفتاح الوضع في المتصفح</span><b>${esc(localStorage.getItem(ADAPTER_KEY)||'(فاضي)')}</b></div>
      <div class="sx-line"><span>repo.mode الفعلي</span><b>${esc(mode)}</b></div>
      <div class="sx-line"><span>النوع المستنتج</span><b>${esc(kind)}</b></div>
      <div class="sx-line"><span>projectId محفوظ</span><b>${esc(cfg.projectId||'—')}</b></div>
      <div class="sx-line"><span>رابط سيرفر محفوظ</span><b>${esc(cfg.baseUrl||'—')}</b></div>
      <div class="sx-line"><span>إعدادات سيرفر موجودة؟</span><span class="sx-pill ${configured?'amber':'jade'}">${configured?'آه — ممكن يتصل':'لأ — محلي تماماً'}</span></div>
      <div class="sx-note">
        <b>الخلاصة:</b> <code>idb</code> و <code>local</code> و <code>ls</code> كلهم <b>محليين</b>. الاتصال الحقيقي بيحصل بس لما النوع يكون <code>firebase</code> أو <code>rest</code>. الرفع على Vercel مالوش أي علاقة بالوضع — المنصة على جهازك تقدر تتصل بسيرفر عادي.
      </div>
    </div>

    <div class="sx-card sx-a">
      <div class="sx-ch"><b>❓ أسئلة بتتكرر</b></div>
      <div class="sx-faq">
        <details class="sx-qa"><summary>لو حوّلت محلي، بياناتي هتضيع؟</summary>
          <div class="ans">لأ. البيانات اللي في المتصفح بتفضل زي ما هي. اللي بيوقف هو <b>الرفع للسيرفر</b> بس. واللي اترفع قبل كده بيفضل على السيرفر — لو رجعت اتصلت تاني هتلاقيه.</div></details>
        <details class="sx-qa"><summary>الطلاب يقدروا يمسحوا الباركود في الوضع المحلي؟</summary>
          <div class="ans">من <b>نفس الجهاز</b> اللي فيه البيانات آه. من موبايل الطالب لأ — لأن الموبايل مفيهوش البيانات ومفيش سيرفر يجيبها منه. عشان يمسحوا من موبايلاتهم لازم تكون على Firebase أو REST.</div></details>
        <details class="sx-qa"><summary>إيه الفرق بين «إعادة تعيين الاتصال» و«مسح البيانات»؟</summary>
          <div class="ans"><b>إعادة تعيين الاتصال</b> بتمسح إعدادات السيرفر بس (projectId/apiKey/رابط) وترجّع محلي — بياناتك آمنة. <b>مسح البيانات</b> في منطقة الخطر بيمسح الطلاب والمجموعات والدفعات نفسها. حاجتين مختلفتين تماماً.</div></details>
        <details class="sx-qa"><summary>شارة «متزامن» فوق معناها إيه؟</summary>
          <div class="ans">معناها إن كل العمليات المحلية اتبعتت للسيرفر وخلصت. لو مكتوب «5 مستنية» يبقى فيه 5 عمليات لسه في الطابور هتترفع أول ما النت يرجع. في الوضع المحلي الشارة بتقول «محلي» لأن مفيش سيرفر أصلاً.</div></details>
        <details class="sx-qa"><summary>«التوفير» في نافذة المزامنة معناها إيه؟</summary>
          <div class="ans">عدد الكتابات اللي كانت هتوصل السيرفر واتمنعت. حاجتين: <b>مدموجة</b> — نفس المستند اتكتب 10 مرات في ثانية فرفعنا آخر نسخة بس. <b>محلية</b> — سجل الأمان وأمثاله مش بيتزامن خالص فكل كتاباته موفّرة.</div></details>
        <details class="sx-qa"><summary>الباركود القديم بتاع المنصة القديمة هيشتغل؟</summary>
          <div class="ans">الباركود فيه رابط لدومين معين. لو بيشاور على دومين المنصة القديمة هيفتحها هي مش دي. لو بيشاور على دومينك الجديد والوضع Firebase والطالب مربوط بـ<code>legacyCode</code> هيشتغل عادي من أي جهاز.</div></details>
      </div>
    </div>
  </div>`;

  body.querySelector('[data-dl-now]')?.addEventListener('click',()=>{ sys.downloadBackup(); toast.success('اتنزّلت النسخة ⬇️'); });
  body.querySelector('[data-go-local]')?.addEventListener('click',()=>openModal({
    title:'💾 التحويل للوضع المحلي', wide:true, submitLabel:'💾 حوّل محلي',
    bodyHtml: modalNote('الرفع للسيرفر هيقف فوراً. <b>بياناتك المحلية مش بتروح.</b>')+
      '<div class="sx"><div class="sx-note jade">✅ اللي بيفضل: كل الطلاب والمجموعات والدفعات على الجهاز ده.</div>'+
      '<div class="sx-note amber">⚠️ اللي بيقف: الرفع للسيرفر · الطلاب مش هيمسحوا من موبايلاتهم · الأجهزة التانية مش هتشوف تحديثاتك.</div>'+
      '<div class="sx-note">اللي اترفع قبل كده بيفضل على Firebase — امسحه من Console لو عاوز.</div></div>'+
      textField('اكتب «محلي» للتأكيد','c','text','',true),
    onSubmit: async (d,close,R)=>{
      if(!validateRequired(R))return;
      if(d.c.trim()!=='محلي') throw new Error('اكتب «محلي» بالظبط');
      await applyAdapter('local',{});
      close(true); toast.success('اتحوّل محلي — بيعيد التحميل…');
      setTimeout(()=>location.reload(),900);
    }}));
  body.querySelector('[data-go-fb]')?.addEventListener('click',()=>openModal({
    title:'☁️ الاتصال بـFirebase', wide:true, submitLabel:'☁️ اتصل واحفظ',
    bodyHtml: modalNote('من Firebase Console → Project settings → Your apps → SDK setup.:h')+
      `<div class="rg-two">${textField('projectId *','projectId','text',cfg.projectId||'',true)}${textField('apiKey *','apiKey','text',cfg.apiKey||'',true)}</div>`+
      textField('authDomain','authDomain','text',cfg.authDomain||'')+
      textField('appId','appId','text',cfg.appId||'')+
      '<div class="sx"><div class="sx-note amber">⚠️ القواعد الافتراضية عامة — أي حد يعرف projectId يقرا البيانات. اعمل Firebase Auth + Rules قبل النشر.</div>'+
      '<div class="sx-note jade">✅ بعد الاتصال: الطلاب يمسحوا الباركود من موبايلاتهم · ولي الأمر يتابع من جهازه · بياناتك متاحة من أي مكان.</div></div>'+
      textField('اكتب «اتصال» للتأكيد','c','text','',true),
    onSubmit: async (d,close,R)=>{
      if(!validateRequired(R))return;
      if(d.c.trim()!=='اتصال') throw new Error('اكتب «اتصال» بالظبط');
      await applyAdapter('firebase',{ kind:'firebase', projectId:d.projectId.trim(), apiKey:d.apiKey.trim(), authDomain:d.authDomain.trim(), appId:d.appId.trim() });
      close(true); toast.success('اتحفظ — بيعيد التحميل…');
      setTimeout(()=>location.reload(),900);
    }}).bodyHtml?.replace(':h',''));
  body.querySelector('[data-go-rest]')?.addEventListener('click',()=>openModal({
    title:'🌐 REST API', wide:true, submitLabel:'💾 حفظ',
    bodyHtml: textField('رابط الـAPI *','baseUrl','url',cfg.baseUrl||'',true)+
      textField('التوكن','token','text',cfg.token||'')+
      modalNote('السيرفر لازم يوفّر GET /{col} · GET /{col}/{id} · PUT /{col}/{id} · DELETE /{col}/{id}.'),
    onSubmit: async (d,close,R)=>{
      if(!validateRequired(R))return;
      await applyAdapter('rest',{ kind:'rest', baseUrl:d.baseUrl.trim(), token:d.token.trim() });
      close(true); toast.success('اتحفظ — بيعيد التحميل…');
      setTimeout(()=>location.reload(),900);
    }}));
  body.querySelector('[data-reset-api]')?.addEventListener('click',()=>openModal({
    title:'🔄 إعادة تعيين الاتصال', wide:true, submitLabel:'🔄 امسح الإعدادات',
    bodyHtml: modalNote('هيتمسح <b>إعدادات الاتصال بس</b> — projectId · apiKey · رابط السيرفر · التوكن. الوضع هيرجع محلي.')+
      '<div class="sx"><div class="sx-note jade">✅ <b>بياناتك آمنة تماماً</b> — الطلاب والمجموعات والدفعات مش بتتلمس. ده مش مسح بيانات.</div>'+
      '<div class="sx-note">استخدمه لو الاتصال بايظ أو عاوز تبدأ الإعداد من الصفر.</div></div>'+
      textField('اكتب «تصفير» للتأكيد','c','text','',true),
    onSubmit: async (d,close,R)=>{
      if(!validateRequired(R))return;
      if(d.c.trim()!=='تصفير') throw new Error('اكتب «تصفير» بالظبط');
      try { localStorage.removeItem(CFG_KEY); localStorage.removeItem(ADAPTER_KEY); } catch {}
      writeCfg({});
      try { localStorage.setItem(ADAPTER_KEY,'local'); } catch {}
      if(typeof repo.useAdapter==='function'){ try{ await repo.useAdapter('local',{}); }catch{} }
      close(true); toast.success('اتصفّرت إعدادات الاتصال — بياناتك آمنة ✅');
      setTimeout(()=>location.reload(),900);
    }}));
}

/* ================= BRANDING ================= */
async function brandTab(body, re){
  const m = meta(), b = m.branding || {};
  const logo = await loadImage('logo','platform');
  body.innerHTML = `<div class="sx">
    <div class="sx-why sx-a"><span class="ic">🎨</span><div class="tx">
      <b>التبويب ده بيعمل إيه؟</b>
      <p>بيغيّر <em>شكل المنصة</em> — الاسم والشعار والألوان اللي بتظهر في كل الصفحات والتقارير المطبوعة والكارنيهات. اللوغو اللي ترفعه بيتضغط ويتخزن على الجهاز وبيظهر فوراً في السايدبار والتوب بار.</p>
      <p>النبذة بتظهر في صفحة <em>«من نحن»</em> العامة. رقم الدعم بيظهر في فوتر كل صفحة وفي رسائل الواتساب.</p>
    </div></div>
    <div class="sx-grid">
      <div class="sx-card sx-a"><div class="sx-ch"><b>🖼️ الشعار والهوية</b></div>
        <div class="sx-logo"><img id="sxLogo" src="${logo || '../icon.svg'}" alt="">
          <div class="pa"><input type="file" id="sxLogoFile" accept="image/*" hidden>
            <button class="sx-btn sm" data-pick-logo>📷 ارفع من الجهاز</button>
            <button class="sx-btn gh sm" data-url-logo>🔗 رابط</button>
            <button class="sx-btn rose sm" data-rm-logo>🗑️</button></div></div>
        <div class="sx-note jade">الرفع من الجهاز بيضغط الصورة لـ256×256 ويخزنها محلياً — <b>بتشتغل دايماً حتى أوفلاين</b>. روابط Google Drive أحياناً بتقف.</div>
        ${textField('اسم المنصة','name','text',m.name||b.name||'EduFlow')}
        ${textField('الشركة / المجموعة','company','text',m.company||b.company||'')}
        ${textField('رقم الدعم','phone','tel',m.supportPhone||b.supportPhone||'')}
        <div class="rg-two">${textField('اللون الأساسي','c1','text',b.primary||'#6d6df2')}${textField('لون الأكسنت','c2','text',b.accent||'#a5a5ff')}</div>
        <div class="efx-field"><label>نبذة عن المنصة</label><textarea class="input" id="sxAbout" rows="3">${esc(m.about||'')}</textarea></div>
        <div class="sx-acts"><button class="sx-btn" data-save-brand>💾 حفظ وتطبيق فوراً</button></div></div>
      <div class="sx-card sky sx-a"><div class="sx-ch"><b>👁️ معاينة حية</b></div>
        <div class="sx-preview" style="background:linear-gradient(135deg,${esc(b.primary||'#6d6df2')},${esc(b.accent||'#a5a5ff')})">
          <div class="row"><img src="${logo||'../icon.svg'}" alt="">
            <div><b style="font-size:16px;display:block">${esc(m.name||'EduFlow')}</b><small style="opacity:.9;font-size:11.5px">${esc(m.company||'')}</small></div></div>
          <div style="margin-top:14px;font-size:12.5px;opacity:.96;position:relative;z-index:1">أهلاً أحمد 👋 · داشبورد الطالب</div></div>
        <div class="sx-line"><span>رقم الدعم</span><b>${esc(m.supportPhone||'—')}</b></div>
        <div class="sx-line"><span>النبذة</span><b class="ar" style="font-size:11px;max-width:60%;text-align:end">${esc((m.about||'—').slice(0,60))}</b></div>
        <div class="sx-note">المعاينة بتتحدث بعد الحفظ. الألوان بتتطبق على كل اللوحات فوراً.</div></div>
    </div>
  </div>`;
  const file = body.querySelector('#sxLogoFile');
  body.querySelector('[data-pick-logo]').onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files?.[0]; if(!f) return;
    try { const s = await saveImage('logo','platform',f,{max:256,quality:0.9});
      body.querySelector('#sxLogo').src = s.dataUrl;
      saveMeta({ branding:{ ...b, logoUrl:'' } });
      localStorage.removeItem('eduflow_logo_ok');
      window.dispatchEvent(new CustomEvent('ef:brand'));
      toast.success('الشعار اتحفظ ✅'); confetti(60);
    } catch(e){ toast.error(e.message); }
  };
  body.querySelector('[data-url-logo]').onclick = () => openModal({ title:'🔗 رابط شعار', bodyHtml: textField('الرابط','url','url',b.logoUrl||'',true)+modalNote('لو Google Drive لازم المشاركة تكون «Anyone with the link». الرفع من الجهاز أضمن بكتير.'), submitLabel:'حفظ',
    onSubmit:(d,close,R)=>{ if(!validateRequired(R))return; if(!/^https?:\/\//i.test(d.url))throw new Error('لازم https://');
      removeImage('logo','platform').catch(()=>{});
      saveMeta({ branding:{ ...b, logoUrl:d.url.trim() } });
      localStorage.removeItem('eduflow_logo_ok'); window.dispatchEvent(new CustomEvent('ef:brand'));
      close(true); toast.success('اتحفظ ✅'); re(); }});
  body.querySelector('[data-rm-logo]').onclick = async () => {
    await removeImage('logo','platform');
    saveMeta({ branding:{ ...b, logoUrl:'' } });
    localStorage.removeItem('eduflow_logo_ok'); window.dispatchEvent(new CustomEvent('ef:brand'));
    toast.info('اتشال الشعار'); re();
  };
  body.querySelector('[data-save-brand]').onclick = () => {
    const g = k => body.querySelector('#f_'+k)?.value || '';
    saveMeta({ name:g('name').trim()||'EduFlow', company:g('company').trim(), supportPhone:g('phone').trim(),
      about: body.querySelector('#sxAbout').value,
      branding:{ ...b, primary:g('c1').trim()||'#6d6df2', accent:g('c2').trim()||'#a5a5ff' } });
    document.documentElement.style.setProperty('--color-primary', g('c1').trim()||'#6d6df2');
    document.documentElement.style.setProperty('--accent', g('c2').trim()||'#a5a5ff');
    localStorage.removeItem('eduflow_logo_ok');
    window.dispatchEvent(new CustomEvent('ef:brand'));
    EventBus.publish('settings:changed',{branding:true});
    confetti(80); toast.success('اتحفظ وطُبّق على كل الصفحات ✅'); re();
  };
}

/* ================= LINKS ================= */
function linksTab(body, re){
  const m = meta();
  body.innerHTML = `<div class="sx">
    <div class="sx-why sx-a"><span class="ic">🔗</span><div class="tx">
      <b>التبويب ده بيعمل إيه؟</b>
      <p>بيحفظ <em>الروابط العامة</em> اللي بتظهر للطلاب وأولياء الأمور في الصفحات العامة ورسائل الواتساب. مش روابط داخلية — دي روابط لمواقع خارجية بتاعتك.</p>
      <p>روابط المنصات التانية (كتابي / حصتك) ليها تبويب منفصل: <em>المنظومة والدخول الموحّد</em>.</p>
    </div></div>
    <div class="sx-card sx-a"><div class="sx-ch"><b>🔗 الروابط</b></div>
      ${textField('جروب واتساب العام','wa','url',m.generalWaLink||'')}
      <div class="sx-note">بيظهر في صفحة «من نحن» وفي زر الدعم. الطلاب يدوسوا عليه يدخلوا الجروب.</div>
      ${textField('متجر الملاحظات / الكتب','notes','url',m.notesStoreUrl||'')}
      <div class="sx-note">بيظهر في داشبورد الطالب كزر «اطلب ملاحظاتك».</div>
      ${textField('صفحة التسجيل الخارجية','reg','url',m.registerUrl||'')}
      <div class="sx-note">لو عندك فورم تسجيل بره المنصة. لو فاضي بيستخدم صفحة التسجيل الداخلية.</div>
      <div class="sx-acts"><button class="sx-btn" data-save-links>💾 حفظ الروابط</button>
        <a class="sx-btn gh" href="#ecosystem">🛰️ روابط المنصات التانية</a></div></div>
  </div>`;
  body.querySelector('[data-save-links]').onclick = () => {
    const g = k => body.querySelector('#f_'+k)?.value?.trim() || '';
    saveMeta({ generalWaLink:g('wa'), notesStoreUrl:g('notes'), registerUrl:g('reg') });
    EventBus.publish('settings:changed',{links:true}); toast.success('اتحفظت الروابط ✅'); re();
  };
}

/* ================= AUTOMATION ================= */
function autoTab(body, re){
  const rules = ops.getAutoRules();
  const rows = [
    ['digest','📊 البريفينج اليومي','hour','ساعة اليوم (0–23) — بيوصلك ملخص الحصص والتحصيل والمعلق'],
    ['sessionReminder','⏰ تذكير قبل الحصة','minutesBefore','دقائق قبل الحصة — بيتبعت للطلاب «حصتك قربت»'],
    ['paymentReminder','💰 تذكير الدفعات','day','يوم الشهر (1–28) — بيجهّز رسائل واتساب للمتأخرين في الطابور']
  ];
  body.innerHTML = `<div class="sx">
    <div class="sx-why sx-a"><span class="ic">🔔</span><div class="tx">
      <b>التبويب ده بيعمل إيه؟</b>
      <p>بيشغّل أو يوقف <em>الرسائل التلقائية</em>. المنصة بتفحص كل دقيقة وتبعت اللي مستحق. لو قفلت مفتاح، الرسالة دي مش هتتبعت خالص.</p>
      <p>الأتمتة بتشتغل للأسست والأستاذ بس — <em>الأدمن بيوصله البريفينج فقط</em> مش رسائل تشغيلية.</p>
    </div></div>
    <div class="sx-card sx-a"><div class="sx-ch"><b>⚙️ القواعد</b></div>
      ${rows.map(([k,label,field,hint])=>`<div class="sx-actrow">
        <div class="tx"><b>${label}</b><small>${hint}</small></div>
        <div class="go" style="display:flex;gap:9px;align-items:center">
          <input type="number" class="input" style="width:78px;padding:8px 10px;text-align:center;font-family:var(--font-en)" value="${rules[k]?.[field] ?? 0}" data-rule-n="${k}|${field}">
          <input type="checkbox" data-rule-e="${k}" ${rules[k]?.enabled?'checked':''} style="width:20px;height:20px;accent-color:#10b981;cursor:pointer" title="تشغيل / إيقاف">
        </div></div>`).join('')}
      <div class="sx-acts"><button class="sx-btn" data-save-rules>💾 حفظ القواعد</button>
        <a class="sx-btn gh" href="#policy">🔔 سياسة الإشعارات التفصيلية</a></div></div>
  </div>`;
  body.querySelector('[data-save-rules]').onclick = () => {
    const next = { ...rules };
    body.querySelectorAll('[data-rule-n]').forEach(i=>{ const [k,f]=i.dataset.ruleN.split('|'); next[k]={ ...(next[k]||{}), [f]:Number(i.value)||0 }; });
    body.querySelectorAll('[data-rule-e]').forEach(i=>{ const k=i.dataset.ruleE; next[k]={ ...(next[k]||{}), enabled:i.checked }; });
    ops.saveAutoRules(next); EventBus.publish('settings:changed',{rules:true}); toast.success('اتحفظت القواعد ✅'); re();
  };
}

/* ================= STORAGE ================= */
async function storageTab(body, re){
  const q = await sys.quota();
  const imgs = await imageStats();
  body.innerHTML = `<div class="sx">
    <div class="sx-why sx-a"><span class="ic">🗄️</span><div class="tx">
      <b>التبويب ده بيعمل إيه؟</b>
      <p>بيعرض <em>مساحة المتصفح</em> على الجهاز ده — مش مساحة السيرفر. IndexedDB ليها حد (عادة مئات الميجا لعدة جيجا حسب المتصفح والجهاز).</p>
      <p>لو المساحة قربت تتملي، المتصفح ممكن يمسح بيانات قديمة تلقائياً. عشان كده فيه تنبيه لما توصل <strong>80%</strong>. الحل: نزّل نسخة احتياطية ونظّف القديم من منطقة الخطر.</p>
      <p><em>القراءة فقط</em> — مفيش أي إجراء هنا بيمسح حاجة. المسح في منطقة الخطر.</p>
    </div></div>
    <div class="sx-card ${q.warn?'rose':q.near?'amber':'jade'} sx-a">
      <div class="sx-ch"><b>💽 مساحة المتصفح</b><span class="sx-pill ${q.warn?'rose':q.near?'amber':'jade'}">${q.pct}% مستخدم</span></div>
      <div class="sx-bar ${q.warn||q.near?'amber':'jade'}"><i style="width:${Math.min(100,q.pct)}%"></i></div>
      <div class="sx-note ${q.warn?'rose':q.near?'amber':'jade'}">
        مستخدم <b>${q.mbUsage} MB</b>${q.mbQuota?' من <b>'+fmt(q.mbQuota)+' MB</b> متاح':''} · وضع التخزين <b>${esc(q.mode)}</b>
        ${q.warn?' — <b>المساحة قربت تتملي!</b> نزّل نسخة ونظّف القديم دلوقتي.':q.near?' — المساحة بتقرب، خليك منتبه.':' — المساحة مريحة ✅'}
      </div>
      <div class="sx-kpis">
        <div class="sx-k"><i>🧾</i><b>${fmt(q.stats.total)}</b><span>مستند</span></div>
        <div class="sx-k"><i>📦</i><b>${q.stats.mb}</b><span>MB بيانات</span></div>
        <div class="sx-k jade"><i>🖼️</i><b>${fmt(imgs.count)}</b><span>صورة مخزنة</span></div>
        <div class="sx-k jade"><i>💾</i><b>${imgs.mb}</b><span>MB صور</span></div>
      </div>
      <div class="sx-note">الصور ليها مخزن منفصل (<code>eduflow_images</code>) عشان ما تثقلش البيانات. كل صورة مضغوطة ~25KB فـ1000 طالب = 25MB بس.</div>
    </div>
    <div class="sx-card sx-a"><div class="sx-ch"><b>📊 أكبر الكولكشنز</b><span class="sx-pill">${q.stats.rows.length}</span></div>
      <div class="sx-cols">${q.stats.rows.slice(0,36).map(r=>`<div class="sx-col"><span class="n" title="${esc(r.col)}">${esc(r.col)}</span><span class="c">${fmt(r.count)}</span><span class="k">${fmt(r.kb)}KB</span></div>`).join('')}</div>
      <div class="sx-acts"><button class="sx-btn gh" data-to-danger>🧹 روح للتنظيف الانتقائي</button></div></div>
  </div>`;
  body.querySelector('[data-to-danger]').onclick = () => { state.tab='danger'; re(); };
}

/* ================= BACKUPS ================= */
function backupsTab(body, re){
  const list = sys.listBackups();
  const hrs = sys.hoursSinceBackup();
  body.innerHTML = `<div class="sx">
    <div class="sx-why sx-a"><span class="ic">💾</span><div class="tx">
      <b>التبويب ده بيعمل إيه؟</b>
      <p>بيحفظ <em>نسخة كاملة من كل البيانات</em> عشان ترجعها لو حصل حاجة. نوعين:</p>
      <p><em>نسخة على الجهاز</em> — سريعة، بتتحفظ في المتصفح، آخر 3 نسخ بس. بتتاخد تلقائياً كل 24 ساعة وقبل أي عملية خطيرة.<br>
      <em>تنزيل كملف JSON</em> — على硬盘 جهازك، دي الأأمن. لو المتصفح اتمسح أو الجهاز باظ، الملف ده بيرجّع كل حاجة.</p>
      <p><strong>نصيحة:</strong> نزّل ملف نسخة كل أسبوع واحفظه بره المتصفح.</p>
    </div></div>
    <div class="sx-card jade sx-a"><div class="sx-ch"><b>⚡ إجراءات سريعة</b>
      <span class="sx-pill ${hrs===null||hrs>48?'amber':'jade'}">${hrs===null?'مفيش نسخة بعد':'آخر نسخة من '+hrs+' ساعة'}</span></div>
      <div class="sx-actrow">
        <div class="tx"><b>💾 نسخة الآن على الجهاز</b><small>بتاخد لقطة كاملة فوراً وبتتحفظ في المتصفح. لو فيه 3 نسخ، الأقدم بتتمسح.</small></div>
        <div class="go"><button class="sx-btn sm" data-mk>💾 خد نسخة</button></div></div>
      <div class="sx-actrow">
        <div class="tx"><b>⬇️ تنزيل كل البيانات كملف</b><small>ملف JSON فيه كل حاجة — احفظه على الجهاز أو Google Drive. ده الأمان الحقيقي.</small></div>
        <div class="go"><button class="sx-btn jade sm" data-dl>⬇️ نزّل</button></div></div>
      <div class="sx-actrow">
        <div class="tx"><b>📥 استعادة من ملف</b><small>ارفع ملف نسخة قديم واسترجع بياناته. بيعمل نسخة أمان للحالي الأول.</small></div>
        <div class="go"><button class="sx-btn gh sm" data-import>📥 استعد</button><input type="file" id="sxBkFile" accept="application/json" hidden></div></div>
    </div>
    <div class="sx-card sx-a"><div class="sx-ch"><b>📦 النسخ المحفوظة على الجهاز</b><span class="sx-pill">${list.length}/3</span></div>
      ${list.length ? list.map(b=>`<div class="sx-bk">
        <div class="n"><b>${dt(b.at)}</b><small>${esc(b.reason)} · ${fmt(b.docs)} مستند · ${fmt(b.kb)} KB</small></div>
        <div class="sx-acts" style="flex:0 0 auto">
          <button class="sx-btn gh sm" data-bdl="${esc(b.id)}" title="تنزيل">⬇️</button>
          <button class="sx-btn amber sm" data-bres="${esc(b.id)}" title="استعادة">♻️ استعادة</button>
          <button class="sx-btn rose sm" data-bdel="${esc(b.id)}" title="حذف">🗑️</button></div></div>`).join('')
        : '<div class="sx-empty"><i>📦</i>مفيش نسخ محفوظة — خد واحدة دلوقتي</div>'}
      <div class="sx-note amber">⚠️ النسخ دي في المتصفح — لو مسحت بيانات المتصفح هتروح. عشان كده نزّل ملف كل فترة.</div></div>
  </div>`;
  body.querySelector('[data-mk]').onclick = () => { try{ const b=sys.makeBackup('manual'); toast.success('اتعملت نسخة ('+b.kb+' KB) 💾'); confetti(60); re(); }catch(e){ toast.error(e.message); } };
  body.querySelector('[data-dl]').onclick = () => { sys.downloadBackup(); toast.success('اتنزّلت ⬇️'); };
  const file = body.querySelector('#sxBkFile');
  body.querySelector('[data-import]').onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files?.[0]; if(!f) return;
    try {
      const data = JSON.parse(await f.text());
      const dump = data.dump || data;
      openModal({ title:'📥 استعادة من ملف', bodyHtml: modalNote('الملف فيه <b>'+Object.keys(dump).length+'</b> كولكشن. البيانات الحالية هتتستبدل.')+textField('اكتب «استعادة»','c','text','',true), submitLabel:'استعد',
        onSubmit:(d,close,R)=>{ if(!validateRequired(R))return; if(d.c.trim()!=='استعادة')throw new Error('اكتب «استعادة»');
          try{ sys.makeBackup('before-file-restore'); }catch{}
          repo.clear();
          let n=0; for(const col of Object.keys(dump)) for(const id of Object.keys(dump[col]||{})){ repo.set(col,id,dump[col][id]); n++; }
          close(true); confetti(100); toast.success('اتاسترجع '+n+' مستند ♻️'); re(); }});
    } catch(e){ toast.error('الملف مش صالح: '+e.message); }
  };
  body.querySelectorAll('[data-bdl]').forEach(b=>b.onclick=()=>{ sys.downloadBackup(b.dataset.bdl); toast.success('اتنزّلت ⬇️'); });
  body.querySelectorAll('[data-bdel]').forEach(b=>b.onclick=()=>{ sys.deleteBackup(b.dataset.bdel); toast.info('اتمسحت النسخة'); re(); });
  body.querySelectorAll('[data-bres]').forEach(b=>b.onclick=()=>openModal({
    title:'♻️ استعادة نسخة', bodyHtml: modalNote('كل البيانات الحالية هتتستبدل بالنسخة دي. نسخة أمان للحالي هتتاخد الأول.')+textField('اكتب «استعادة»','c','text','',true), submitLabel:'استعد',
    onSubmit:(d,close,R)=>{ if(!validateRequired(R))return; if(d.c.trim()!=='استعادة')throw new Error('اكتب «استعادة»');
      const n=sys.restoreBackup(b.dataset.bres); close(true); confetti(100); toast.success('اتاسترجع '+n+' مستند ♻️'); re(); }}));
}

/* ================= DANGER ================= */
function dangerTab(body, re){
  const plan = sys.purgePreview(state.days);
  const chosen = plan.filter(g=>state.purge.includes(g.id));
  const total = chosen.reduce((s,g)=>s+g.count,0);
  const kb = chosen.reduce((s,g)=>s+g.kb,0);
  body.innerHTML = `<div class="sx">
    <div class="sx-why sx-a" style="background:linear-gradient(120deg,rgba(239,68,68,.14),rgba(245,158,11,.06));border-color:rgba(248,113,113,.32)">
      <span class="ic">☢️</span><div class="tx">
      <b>التبويب ده بيعمل إيه؟</b>
      <p>بيمسح <em>السجلات القديمة اللي مالهاش قيمة</em> عشان يفضي مساحة ويقلل الاستهلاك. زي سجل منع تكرار الإشعارات وإيصالات القراءة وسجل التدقيق.</p>
      <p><strong>مفيش حاجة مالية أو أكاديمية في القائمة أصلاً</strong> — الدفعات والحضور المعتمد والدرجات والنقاط مش موجودين هنا. أقصى حاجة «تشيك-إن قديم» و«سجل حركات الدفتر» ومعلّمين <em>عالي</em>.</p>
      <p>كل عملية مسح بتاخد <em>نسخة احتياطية تلقائية</em> الأول وبتطلب كتابة كلمة تأكيد.</p>
    </div></div>

    <div class="sx-card sx-a"><div class="sx-ch"><b>🧽 تنظيف انتقائي</b>
      <span class="sx-pill ${total?'amber':'jade'}">${state.purge.length} مجموعة · ${fmt(total)} سجل · ${fmt(kb)} KB</span></div>
      <div class="sx-line"><span>امسح الأقدم من</span>
        <select class="input" id="sxDays" style="max-width:160px;padding:9px 13px">${[7,14,30,60,90,180,365].map(d=>`<option value="${d}" ${state.days===d?'selected':''}>${d} يوم</option>`).join('')}</select></div>
      <div class="sx-note">الرقم اللي جنب كل مجموعة = عدد السجلات اللي هتتمسح بالمدى الزمني ده. لو صفر يبقى مفيش حاجة قديمةEnough.</div>
      <div class="sx-grid">${plan.map(g=>`<label class="sx-chk ${state.purge.includes(g.id)?'on':''}">
        <input type="checkbox" data-p="${g.id}" ${state.purge.includes(g.id)?'checked':''}>
        <div class="n"><b>${g.label}</b><small>${g.desc}${g.local?' · 💾 محلي على الجهاز':''}</small></div>
        <span class="sx-risk ${g.risk}">${g.risk==='high'?'عالي':g.risk==='medium'?'متوسط':'آمن'}</span>
        <span class="cnt">${fmt(g.count)}</span></label>`).join('')}</div>
      <div class="sx-acts">
        <button class="sx-btn gh" data-p-none>إلغاء التحديد</button>
        <button class="sx-btn jade" data-p-safe>✅ اختار الآمن بس</button>
        <button class="sx-btn rose" data-p-run ${state.purge.length?'':'disabled'}>🧽 امسح المحدّد (${fmt(total)})</button></div></div>

    <div class="sx-card rose sx-a"><div class="sx-ch"><b style="color:var(--rose2)">🗑️ مسح كامل — للبدء من الصفر</b></div>
      <div class="sx-note rose"><b>ده مختلف تماماً عن التنظيف الانتقائي.</b> بيمسح <b>كل</b> الطلاب والمجموعات والدفعات والحضور والنقاط. حساب الأدمن بيفضل بس. استخدمه لو عاوز تبدأ ترم جديد تماماً أو تفضي المنصة للتجربة.</div>
      <div class="sx-acts">
        <button class="sx-btn rose" data-wipe>🗑️ مسح كل البيانات</button>
        <a class="sx-btn gh" href="#controls">🎛️ مسح مجموعات كاملة باختيارك</a></div>
      <div class="sx-note">البديل الأنضف: <b>النقاط والتجميد والمسح</b> فيه مسح انتقائي متقدم تختار فيه بالظبط أنهي كولكشن يروح وأنهي يفضل.</div></div>
  </div>`;
  body.querySelector('#sxDays').onchange = e => { state.days=Number(e.target.value); re(); };
  body.querySelectorAll('[data-p]').forEach(i=>i.onchange=()=>{ const id=i.dataset.p,k=state.purge.indexOf(id); k>=0?state.purge.splice(k,1):state.purge.push(id); re(); });
  body.querySelector('[data-p-none]').onclick = () => { state.purge=[]; re(); };
  body.querySelector('[data-p-safe]').onclick = () => { state.purge=plan.filter(g=>g.risk==='low').map(g=>g.id); re(); toast.info('اتحدد الآمن بس ✅'); };
  body.querySelector('[data-p-run]')?.addEventListener('click', () => openModal({
    title:'🧽 تأكيد التنظيف', wide:true, submitLabel:'🧽 امسح',
    bodyHtml: modalNote('هيتمسح <b class="num">'+fmt(total)+'</b> سجل ('+fmt(kb)+' KB) أقدم من <b>'+state.days+'</b> يوم. نسخة احتياطية هتتاخد الأول.')+
      '<div class="sx">'+chosen.map(g=>`<div class="sx-line"><span>${g.label}</span><b>${fmt(g.count)}</b></div>`).join('')+'</div>'+
      textField('اكتب «امسح» للتأكيد','c','text','',true),
    onSubmit:(d,close,R)=>{ if(!validateRequired(R))return;
      const r=sys.purgeSelected(state.purge,{days:state.days,confirm:d.c});
      close(true); state.purge=[]; confetti(90); toast.success('اتمسح '+fmt(r.removed)+' سجل ('+r.kb+' KB) 🧽'); re(); }}));
  body.querySelector('[data-wipe]').onclick = () => openModal({
    title:'🗑️ مسح كل البيانات', wide:true, submitLabel:'🗑️ امسح الكل',
    bodyHtml: modalNote('<b>كل</b> الطلاب والمجموعات والدفعات والحضور والنقاط هتروح. حساب الأدمن بيفضل. نسخة أمان هتتاخد الأول.')+
      '<div class="sx"><div class="sx-note rose">⛔ العملية دي مش هترجع. تأكد إنك نزّلت نسخة كملف الأول.</div></div>'+
      textField('اكتب «مسح الكل» للتأكيد','c','text','',true),
    onSubmit: async (d,close,R)=>{ if(!validateRequired(R))return;
      if(d.c.trim()!=='مسح الكل') throw new Error('اكتب «مسح الكل» بالظبط');
      try{ sys.makeBackup('before-wipe'); }catch{}
      try{ const m=await import('../../core/wipe-all.js'); if(typeof m.wipeAll==='function') await m.wipeAll({ keepAdmin:true }); else repo.clear(); }catch{ repo.clear(); }
      close(true); toast.success('اتمسح الكل — ابدأ من جديد'); setTimeout(()=>location.reload(),1200); }});
}
export default mountSettingsHub;