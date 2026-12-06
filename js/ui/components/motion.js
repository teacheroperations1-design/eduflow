// Cinematic motion kit — count-up, scroll reveal, 3D tilt, spotlight, particle field, ring gauge,
// stagger, section transitions and a tiny sound engine with one global mute. Reduced-motion aware.
// Every animator returns a disposer; nothing leaks across section mounts.
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => REDUCED.matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const easeOut = t => 1 - Math.pow(1 - t, 3);
const SOUND_KEY = 'eduflow_ui_sound';

/* ---------------- count up ---------------- */
export function countUp(el, to, { dur = 1100, suffix = '', decimals = 0 } = {}){
  if(!el) return () => {};
  const target = Number(to) || 0;
  if(reduced()){ el.textContent = target.toFixed(decimals) + suffix; return () => {}; }
  const from = Number(String(el.textContent).replace(/[^\d.-]/g, '')) || 0;
  const t0 = performance.now();
  let raf = 0, dead = false;
  const step = now => {
    if(dead) return;
    const p = clamp((now - t0) / dur, 0, 1);
    const v = from + (target - from) * easeOut(p);
    el.textContent = (decimals ? v.toFixed(decimals) : Math.round(v).toLocaleString('en-US')) + suffix;
    if(p < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => { dead = true; cancelAnimationFrame(raf); };
}
export function countAll(root, sel = '[data-count]'){
  const offs = [...root.querySelectorAll(sel)].map(el => countUp(el, el.dataset.count, { suffix: el.dataset.suffix || '', decimals: Number(el.dataset.decimals || 0) }));
  return () => offs.forEach(f => f());
}

/* ---------------- stagger + reveal ---------------- */
export function stagger(root, sel, step = 55){
  [...root.querySelectorAll(sel)].forEach((el, i) => el.style.setProperty('--i', i));
  root.style.setProperty('--stagger', step + 'ms');
}
export function reveal(root, sel = '[data-reveal]'){
  const items = [...root.querySelectorAll(sel)];
  if(reduced() || !('IntersectionObserver' in window)){ items.forEach(el => el.classList.add('is-in')); return () => {}; }
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => { if(e.isIntersecting){ e.target.classList.add('is-in'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px', threshold: .08 });
  items.forEach(el => io.observe(el));
  return () => io.disconnect();
}

/* ---------------- pointer tilt + spotlight ---------------- */
export function tilt(el, { max = 7, scale = 1.015 } = {}){
  if(!el || reduced()) return () => {};
  let raf = 0, rect = null;
  const move = e => {
    rect = rect || el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - .5;
    const y = (e.clientY - rect.top) / rect.height - .5;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      el.style.transform = `perspective(900px) rotateX(${(-y * max).toFixed(2)}deg) rotateY(${(x * max).toFixed(2)}deg) scale(${scale})`;
      el.style.setProperty('--mx', ((x + .5) * 100).toFixed(1) + '%');
      el.style.setProperty('--my', ((y + .5) * 100).toFixed(1) + '%');
    });
  };
  const leave = () => { cancelAnimationFrame(raf); rect = null; el.style.transform = ''; el.style.setProperty('--mx', '50%'); el.style.setProperty('--my', '50%'); };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerleave', leave);
  return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); leave(); };
}
export function tiltAll(root, sel){ const offs = [...root.querySelectorAll(sel)].map(el => tilt(el)); return () => offs.forEach(f => f()); }
export function spotlight(el){
  if(!el || reduced()) return () => {};
  const move = e => { const r = el.getBoundingClientRect(); el.style.setProperty('--sx', (e.clientX - r.left) + 'px'); el.style.setProperty('--sy', (e.clientY - r.top) + 'px'); };
  el.addEventListener('pointermove', move);
  return () => el.removeEventListener('pointermove', move);
}
export function parallax(root, sel = '[data-depth]'){
  if(!root || reduced()) return () => {};
  const items = [...root.querySelectorAll(sel)];
  let raf = 0;
  const move = e => {
    const r = root.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => items.forEach(el => { const d = Number(el.dataset.depth) || 10; el.style.transform = `translate3d(${(-x * d).toFixed(1)}px,${(-y * d).toFixed(1)}px,0)`; }));
  };
  const leave = () => { cancelAnimationFrame(raf); items.forEach(el => el.style.transform = ''); };
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerleave', leave);
  return () => { root.removeEventListener('pointermove', move); root.removeEventListener('pointerleave', leave); leave(); };
}

/* ---------------- ring gauge (SVG) ---------------- */
export function ring(el, pct, { dur = 1300 } = {}){
  if(!el) return () => {};
  const circle = el.querySelector('[data-ring-arc]');
  if(!circle) return () => {};
  const r = Number(circle.getAttribute('r')) || 52;
  const c = 2 * Math.PI * r;
  circle.style.strokeDasharray = c.toFixed(2);
  const to = clamp(Number(pct) || 0, 0, 100);
  if(reduced()){ circle.style.strokeDashoffset = (c * (1 - to / 100)).toFixed(2); return () => {}; }
  circle.style.strokeDashoffset = c.toFixed(2);
  const t0 = performance.now();
  let raf = 0, dead = false;
  const step = now => {
    if(dead) return;
    const p = clamp((now - t0) / dur, 0, 1);
    circle.style.strokeDashoffset = (c * (1 - (to / 100) * easeOut(p))).toFixed(2);
    if(p < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => { dead = true; cancelAnimationFrame(raf); };
}

/* ---------------- particle field ---------------- */
export function particles(canvas, { count = 46, hues = ['#8b8bf7', '#a78bfa', '#22d3ee', '#f472b6'], speed = .22, link = true } = {}){
  if(!canvas || reduced()) return () => {};
  const ctx = canvas.getContext('2d', { alpha: true });
  if(!ctx) return () => {};
  let w = 0, h = 0, dpr = 1, raf = 0, dead = false, parts = [];
  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = canvas.clientWidth || innerWidth; h = canvas.clientHeight || innerHeight;
    canvas.width = Math.max(1, w * dpr); canvas.height = Math.max(1, h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const seed = () => {
    parts = Array.from({ length: count }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      vx: (Math.random() - .5) * speed, vy: (Math.random() - .5) * speed,
      r: .8 + Math.random() * 2.2, c: hues[(Math.random() * hues.length) | 0], a: .18 + Math.random() * .4, ph: Math.random() * 6.28
    }));
  };
  resize(); seed();
  const onResize = () => { resize(); seed(); };
  addEventListener('resize', onResize);
  let last = performance.now();
  const loop = now => {
    if(dead) return;
    raf = requestAnimationFrame(loop);
    if(document.hidden) { last = now; return; }
    const dt = Math.min(48, now - last); last = now;
    ctx.clearRect(0, 0, w, h);
    for(const p of parts){
      p.ph += dt * .0012;
      p.x += p.vx * dt * .06; p.y += p.vy * dt * .06;
      if(p.x < -20) p.x = w + 20; if(p.x > w + 20) p.x = -20;
      if(p.y < -20) p.y = h + 20; if(p.y > h + 20) p.y = -20;
      const a = p.a * (.6 + .4 * Math.sin(p.ph));
      ctx.beginPath(); ctx.fillStyle = p.c; ctx.globalAlpha = a;
      ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
    }
    if(link){
      ctx.globalAlpha = 1; ctx.lineWidth = .6;
      for(let i = 0; i < parts.length; i++) for(let j = i + 1; j < parts.length; j++){
        const a = parts[i], b = parts[j];
        const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
        if(d2 < 15000){ ctx.strokeStyle = a.c; ctx.globalAlpha = .07 * (1 - d2 / 15000); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
    }
    ctx.globalAlpha = 1;
  };
  raf = requestAnimationFrame(loop);
  return () => { dead = true; cancelAnimationFrame(raf); removeEventListener('resize', onResize); ctx.clearRect(0, 0, w, h); };
}

/* ---------------- section transition ---------------- */
export function enter(el, { y = 16, dur = 460 } = {}){
  if(!el || reduced()) return () => {};
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = `mvEnter ${dur}ms cubic-bezier(.16,.84,.3,1) both`;
  el.style.setProperty('--enter-y', y + 'px');
  return () => { el.style.animation = ''; };
}

/* ---------------- sound engine (one global mute) ---------------- */
const TONES = {
  tap: [[520, .05, 'sine', .05]],
  open: [[440, .07, 'sine', .05], [660, .09, 'sine', .045]],
  close: [[420, .06, 'sine', .04], [300, .08, 'sine', .035]],
  success: [[660, .09, 'sine', .06], [880, .11, 'sine', .055], [1174, .16, 'sine', .05]],
  reward: [[784, .1, 'triangle', .06], [1046, .12, 'triangle', .055], [1318, .2, 'sine', .05]],
  warn: [[320, .12, 'triangle', .05], [240, .16, 'triangle', .04]],
  tick: [[880, .03, 'square', .025]]
};
let audioCtx = null;
let enabled = (() => { try { return localStorage.getItem(SOUND_KEY) !== '0'; } catch { return true; } })();
export const sound = {
  get enabled(){ return enabled; },
  setEnabled(v){
    enabled = !!v;
    try { localStorage.setItem(SOUND_KEY, enabled ? '1' : '0'); } catch {}
    document.querySelectorAll('[data-sound-toggle]').forEach(b => paintToggle(b));
    if(enabled) sound.play('tap');
    return enabled;
  },
  toggle(){ return sound.setEnabled(!enabled); },
  play(name){
    if(!enabled || reduced()) return;
    const tones = TONES[name]; if(!tones) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if(!AC) return;
      audioCtx = audioCtx || new AC();
      if(audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      let t = audioCtx.currentTime;
      for(const [freq, dur, type, gain] of tones){
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = type; o.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(.0001, t);
        g.gain.exponentialRampToValueAtTime(gain, t + .012);
        g.gain.exponentialRampToValueAtTime(.0001, t + dur);
        o.connect(g).connect(audioCtx.destination);
        o.start(t); o.stop(t + dur + .02);
        t += dur * .62;
      }
    } catch {}
  }
};
function paintToggle(b){
  b.textContent = sound.enabled ? '🔊' : '🔇';
  b.title = sound.enabled ? 'كتم كل الأصوات' : 'تشغيل الأصوات';
  b.setAttribute('aria-label', b.title);
  b.setAttribute('aria-pressed', String(!sound.enabled));
  b.classList.toggle('is-muted', !sound.enabled);
}
let bound = false;
export function bindSound(root = document){
  root.querySelectorAll('[data-sound-toggle]').forEach(paintToggle);
  if(bound) return () => {};
  bound = true;
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-sound-toggle]');
    if(t){ sound.toggle(); return; }
    if(e.target.closest('.sd-sc,.sd-nav,.sd-gacts button,.btn-primary')) sound.play('tap');
  });
  return () => {};
}

/* ---------------- lifecycle bag ---------------- */
export function bag(){
  const offs = [];
  return {
    add(fn){ if(typeof fn === 'function') offs.push(fn); return fn; },
    dispose(){ while(offs.length){ try { offs.pop()(); } catch {} } }
  };
}