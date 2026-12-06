// Loaded by EVERY page (plain script). Owns brand painting with a guaranteed local fallback,
// broken-image recovery, module-error banner, and a smart watchdog.
(function(){
  var ROOT = (function(){
    var s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/js\/boot\/health-check\.js.*$/, '') : location.origin + '/';
  })();
  var ICON = ROOT + 'icon.svg';
  var BRAND_KEY = 'eduflow_brand';
  var LOGO_KEY = 'eduflow_logo_ok';
  var applied = null;

  function readBrand(){ try { return JSON.parse(localStorage.getItem(BRAND_KEY) || 'null'); } catch(e){ return null; } }
  function readOk(){ try { return JSON.parse(localStorage.getItem(LOGO_KEY) || 'null'); } catch(e){ return null; } }
  function writeOk(raw, url){ try { localStorage.setItem(LOGO_KEY, JSON.stringify({ raw: raw, url: url })); } catch(e){} }

  function candidates(raw){
    var s = String(raw || '').trim();
    if(!s) return [];
    if(/^(data:|blob:)/i.test(s)) return [s];
    var out = [];
    var m = s.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})/)
         || s.match(/(?:drive|docs)\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]{10,})/);
    if(m){
      out.push('https://lh3.googleusercontent.com/d/' + m[1] + '=w512');
      out.push('https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w512');
      out.push('https://drive.google.com/uc?export=view&id=' + m[1]);
    } else {
      var d = s.match(/dropbox\.com\/s\/([a-zA-Z0-9]+)\//);
      if(d) out.push('https://dl.dropboxusercontent.com/s/' + d[1] + '?raw=1');
      var u = s;
      if(/github\.com\/.+\/blob\//i.test(u)) u = u.replace('github.com','raw.githubusercontent.com').replace('/blob/','/');
      if(/^\/\//.test(u)) u = 'https:' + u;
      if(/^https?:/i.test(u)) out.push(u);
      else out.push(ROOT + u.replace(/^(\.?\/|\.\.\/)+/, ''));
    }
    return out.filter(function(x, i, a){ return x && a.indexOf(x) === i; });
  }
  function apply(url){
    applied = url;
    var nodes = document.querySelectorAll('[data-brand-logo]');
    for(var i = 0; i < nodes.length; i++){
      var im = nodes[i];
      if(im.getAttribute('src') !== url) im.setAttribute('src', url);
      im.style.objectFit = 'contain';
      im.dataset.logoDone = '1';
    }
    var fav = document.querySelector('link[rel="icon"]');
    if(fav && url !== ICON) fav.setAttribute('href', url);
  }
  function probe(list, i, raw){
    if(i >= list.length){ apply(ICON); return; }
    var im = new Image(), done = false;
    var fin = function(ok){
      if(done) return; done = true;
      if(ok && im.naturalWidth > 1){ writeOk(raw, list[i]); apply(list[i]); }
      else probe(list, i + 1, raw);
    };
    im.onload = function(){ fin(true); };
    im.onerror = function(){ fin(false); };
    im.referrerPolicy = 'no-referrer';
    im.src = list[i];
    setTimeout(function(){ fin(false); }, 6000);
  }
  function paint(){
    var b = readBrand();
    if(b){
      if(b.name){ var ns = document.querySelectorAll('[data-brand-name]'); for(var i=0;i<ns.length;i++) ns[i].textContent = b.name; }
      if(b.company){ var cs = document.querySelectorAll('[data-brand-company]'); for(var j=0;j<cs.length;j++) cs[j].textContent = b.company; }
      if(b.supportPhone){ var ps = document.querySelectorAll('[data-brand-phone]'); for(var k=0;k<ps.length;k++) ps[k].textContent = b.supportPhone; }
      if(b.name && document.title.indexOf(b.name) < 0) document.title = document.title.replace(/EduFlow/g, b.name);
    }
    var raw = b ? (b.logoUrl || b.logo || '') : '';
    if(!raw){ apply(ICON); return; }
    var ok = readOk();
    if(ok && ok.raw === raw && ok.url){ apply(ok.url); return; }
    if(applied && applied !== ICON){ apply(applied); return; }
    apply(ICON);              // show local icon immediately — never a blank box
    probe(candidates(raw), 0, raw);
  }
  paint();
  document.addEventListener('DOMContentLoaded', paint);
  setTimeout(paint, 250); setTimeout(paint, 1000); setTimeout(paint, 2500);
  window.addEventListener('ef:brand', function(){ try { localStorage.removeItem(LOGO_KEY); } catch(e){} applied = null; paint(); });
  document.addEventListener('ef:section-change', function(){ setTimeout(function(){ if(applied) apply(applied); else paint(); }, 60); });
  try {
    new MutationObserver(function(muts){
      for(var i=0;i<muts.length;i++){
        var ns = muts[i].addedNodes;
        for(var j=0;j<ns.length;j++){
          var n = ns[j];
          if(n.nodeType !== 1) continue;
          if((n.hasAttribute && n.hasAttribute('data-brand-logo')) || (n.querySelector && n.querySelector('[data-brand-logo]'))){
            if(applied) apply(applied); else paint();
            return;
          }
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  } catch(e){}

  document.addEventListener('error', function(e){
    var t = e.target;
    if(!t || t.tagName !== 'IMG' || t.dataset.fbFixed) return;
    t.dataset.fbFixed = '1';
    t.src = t.hasAttribute('data-brand-logo') ? (applied || ICON) : ICON;
  }, true);

  function banner(html, tone){
    if(document.getElementById('hcBanner')) return;
    var d = document.createElement('div');
    d.id = 'hcBanner';
    d.style.cssText = 'position:fixed;bottom:12px;left:50%;transform:translateX(-50%);z-index:10900;max-width:min(620px,calc(100vw - 20px));padding:11px 16px;border-radius:14px;font-family:Cairo,Tahoma,sans-serif;font-size:12.5px;font-weight:700;line-height:1.7;box-shadow:0 16px 40px rgba(2,6,23,.45);display:flex;align-items:flex-start;gap:10px;' +
      (tone === 'bad' ? 'background:linear-gradient(135deg,#ef4444,#b91c1c);color:#fff' : 'background:linear-gradient(135deg,#f59e0b,#d97706);color:#231402');
    d.innerHTML = '<span style="font-size:16px;flex:none">' + (tone === 'bad' ? '⛔' : '⚠️') + '</span><div style="flex:1;min-width:0">' + html + '</div>' +
      '<button type="button" style="border:none;background:rgba(0,0,0,.25);color:inherit;border-radius:8px;padding:4px 9px;cursor:pointer;font-family:inherit;font-weight:800;flex:none">✕</button>';
    d.querySelector('button').onclick = function(){ d.remove(); };
    document.body.appendChild(d);
  }
  window.addEventListener('error', function(e){
    var msg = String((e && e.message) || '');
    if(/Failed to fetch dynamically imported module|does not provide an export|Importing a module script failed/i.test(msg)){
      banner('ملف مش راضى يتحمّل:<br><span style="font-family:monospace;font-size:11px;word-break:break-all">' + msg.replace(/[<>]/g, '') + '</span>', 'bad');
    }
  });
  function painted(){
    var ids = ['sectionRoot','hubRoot','qrRoot','srRoot','exRoot','rpRoot','tkRoot','pbRoot','app','root'];
    for(var i = 0; i < ids.length; i++){
      var el = document.getElementById(ids[i]);
      if(el && el.children.length && !el.querySelector('.skeleton') && el.textContent.trim().length > 40) return true;
    }
    var m = document.querySelector('main');
    return !!(m && m.textContent.trim().length > 120 && !m.querySelector('.skeleton'));
  }
  setTimeout(function(){
    if(window._pageReady || painted()) return;
    banner('الصفحة أخدت وقت أطول من المعتاد. جرّب Ctrl+Shift+R — لو استمرت افتح الكونسول وابعتلي الخطأ.', 'warn');
  }, 4500);
})();