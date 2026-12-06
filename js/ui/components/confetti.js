// Confetti — single reusable canvas + single rAF loop, palette colors, reduced-motion aware
const COLORS = ['#6366f1', '#a78bfa', '#22c55e', '#f59e0b', '#3b82f6', '#f472b6', '#22d3ee', '#facc15'];
let canvas = null, ctx = null, parts = [], raf = 0, running = false, sized = false;

function ensure(){
  if(canvas) return;
  canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;z-index:11000;pointer-events:none';
  document.body.appendChild(canvas);
  ctx = canvas.getContext('2d');
  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
    canvas.style.width = innerWidth + 'px'; canvas.style.height = innerHeight + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  if(!sized){ sized = true; addEventListener('resize', resize); }
}
export function confetti(count = 140){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  ensure();
  for(let i = 0; i < count; i++){
    parts.push({
      x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight * .3,
      vx: (Math.random() - .5) * 2.4, vy: 2 + Math.random() * 3.4,
      s: 5 + Math.random() * 6, r: Math.random() * Math.PI, vr: (Math.random() - .5) * .22,
      c: COLORS[(Math.random() * COLORS.length) | 0],
      shape: Math.random() < .35 ? 'circle' : 'rect', w: Math.random() * Math.PI * 2
    });
  }
  if(!running){ running = true; raf = requestAnimationFrame(loop); }
}
function loop(){
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter(p => p.y < innerHeight + 30);
  for(const p of parts){
    p.vy += .045; p.vx *= .996; p.w += .06;
    p.x += p.vx + Math.sin(p.w) * .6; p.y += p.vy; p.r += p.vr;
    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate(p.r);
    ctx.fillStyle = p.c; ctx.globalAlpha = .92;
    if(p.shape === 'circle'){ ctx.beginPath(); ctx.arc(0, 0, p.s / 2, 0, 7); ctx.fill(); }
    else ctx.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * .66);
    ctx.restore();
  }
  if(parts.length){ raf = requestAnimationFrame(loop); }
  else { running = false; cancelAnimationFrame(raf); ctx.clearRect(0, 0, innerWidth, innerHeight); }
}