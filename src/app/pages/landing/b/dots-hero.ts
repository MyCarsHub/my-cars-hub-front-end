/**
 * Animação da abertura da versão B: o carro formado por pontos laranja.
 *
 * - Ao começar, os pontos entram pela direita e montam o carro.
 * - Uma faixa de luz branca passa por cima de tempos em tempos.
 * - O ponteiro (ou o dedo arrastando) afasta os pontos e revela a foto de baixo.
 * - Com "reduzir movimento", o carro aparece pronto e parado.
 * - Fora da tela, a animação para; volta quando a abertura reaparece.
 *
 * Desempenho: depois que os pontos assentam e ninguém mexe, a camada laranja vira uma
 * imagem guardada e só a faixa de luz é redesenhada (medido a 60 quadros por segundo
 * no Chrome a 1536 px de largura).
 */

interface Dot {
  hx: number;
  hy: number;
  l: number;
  sx: number;
  sy: number;
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  ph: number;
  dl: number;
}

const LEVELS = 8;

export function startDotsHero(
  canvas: HTMLCanvasElement,
  data: string,
  cols: number,
  rows: number,
  win: Window,
  random: () => number = Math.random,
): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => undefined;

  const dots: Dot[] = [];
  for (let i = 0; i < data.length; i++) {
    const d = data.charCodeAt(i) - 48;
    if (d <= 0) continue;
    const x = i % cols;
    const y = Math.floor(i / cols);
    const hx = (x + 0.5) / cols;
    const hy = (y + 0.5) / rows;
    dots.push({
      hx,
      hy,
      l: d / 9,
      sx: hx + 0.45 + random() * 0.9,
      sy: hy + (random() - 0.5) * 0.05,
      ox: 0,
      oy: 0,
      vx: 0,
      vy: 0,
      ph: random() * Math.PI * 2,
      dl: hx * 0.9 + random() * 0.3,
    });
  }

  const buf: Float32Array[][] = [[], []];
  const cnt: number[][] = [[], []];
  for (let c = 0; c < 2; c++) {
    for (let q = 0; q < LEVELS; q++) {
      buf[c].push(new Float32Array(dots.length * 2));
      cnt[c].push(0);
    }
  }

  const reduce = !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let t0: number | null = null;
  let mx = -9;
  let my = -9;
  let raf = 0;
  let stopped = false;
  let visible = true;
  let base: HTMLCanvasElement | null = null;
  let baseOk = false;
  let active = 0;

  const move = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    mx = (e.clientX - r.left) / r.width;
    my = (e.clientY - r.top) / r.height;
  };
  const leave = () => {
    mx = -9;
    my = -9;
  };
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('pointercancel', leave);

  const schedule = () => {
    if (!stopped && visible && !raf) raf = win.requestAnimationFrame(frame);
  };

  let observer: IntersectionObserver | null = null;
  const IO = (win as Window & { IntersectionObserver?: typeof IntersectionObserver })
    .IntersectionObserver;
  if (IO) {
    observer = new IO((entries) => {
      visible = entries.some((e) => e.isIntersecting);
      schedule();
    });
    observer.observe(canvas);
  }

  function frame(now: number): void {
    raf = 0;
    if (stopped || !visible) return;
    schedule();
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (!cw || !ch || !ctx) return;
    if (t0 === null) t0 = now;

    const dpr = Math.min(1.5, win.devicePixelRatio || 1);
    const W = Math.round(cw * dpr);
    const H = Math.round(ch * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
      baseOk = false;
    }
    const t = (now - t0) / 1000;
    ctx.clearRect(0, 0, W, H);

    const s = Math.max(1.2, (W / cols) * 0.74);
    const sweep = ((t * 0.2) % 1.9) - 0.35;
    const asp = H / W;
    const R = 0.09;
    const idle = (reduce || t > 2.6) && mx < -1 && active === 0;
    const useBase = idle && baseOk;
    const makeBase = idle && !baseOk;
    active = 0;

    for (let c = 0; c < 2; c++) for (let q = 0; q < LEVELS; q++) cnt[c][q] = 0;

    for (const p of dots) {
      let k = reduce ? 1 : (t - p.dl) / 1.15;
      k = k < 0 ? 0 : k > 1 ? 1 : k;
      const e = 1 - Math.pow(1 - k, 4);
      const bx = p.sx + (p.hx - p.sx) * e;
      const by = p.sy + (p.hy - p.sy) * e;

      if (mx > -1) {
        const dx = bx + p.ox - mx;
        const dy = (by + p.oy - my) * asp;
        const d2 = dx * dx + dy * dy;
        if (d2 < R * R) {
          const dd = Math.sqrt(d2) || 0.001;
          const f = (1 - dd / R) * 0.011;
          p.vx += (dx / dd) * f;
          p.vy += ((dy / dd) * f) / asp;
        }
      }
      if (p.ox || p.oy || p.vx || p.vy) {
        p.vx -= p.ox * 0.07;
        p.vy -= p.oy * 0.07;
        p.vx *= 0.84;
        p.vy *= 0.84;
        p.ox += p.vx;
        p.oy += p.vy;
        if (Math.abs(p.ox) + Math.abs(p.oy) + Math.abs(p.vx) + Math.abs(p.vy) < 0.00002) {
          p.ox = p.oy = p.vx = p.vy = 0;
        } else {
          active++;
        }
      }

      const X = (bx + p.ox) * W;
      const Y = (by + p.oy) * H;
      let band = (p.hx * 0.85 + p.hy * 0.4 - sweep) / 0.1;
      band = reduce ? 0 : Math.exp(-band * band);
      const tw = reduce ? 1 : 0.8 + 0.2 * Math.sin(t * 1.6 + p.ph);

      let a = (0.14 + p.l * 0.86) * (idle ? 0.9 : tw) * (0.3 + 0.7 * e);
      let q = Math.min(LEVELS - 1, Math.floor(a * LEVELS));
      if (q > 0 && !useBase) {
        const j = cnt[0][q];
        buf[0][q][j] = X;
        buf[0][q][j + 1] = Y;
        cnt[0][q] = j + 2;
      }
      a = (p.l > 0.66 ? (p.l - 0.66) * 2.6 * tw : 0) + band * (0.25 + p.l * 0.6);
      q = Math.min(LEVELS - 1, Math.floor(a * LEVELS));
      if (q > 0) {
        const j = cnt[1][q];
        buf[1][q][j] = X;
        buf[1][q][j + 1] = Y;
        cnt[1][q] = j + 2;
      }
    }

    if (useBase && base) ctx.drawImage(base, 0, 0);
    for (let c = useBase ? 1 : 0; c < 2; c++) {
      ctx.fillStyle = c === 0 ? '#F63B04' : '#FFFFFF';
      for (let q = 1; q < LEVELS; q++) {
        const j = cnt[c][q];
        if (!j) continue;
        const arr = buf[c][q];
        const lv = (q + 0.5) / LEVELS;
        const sz = c === 0 ? s * (0.34 + 0.9 * lv) : s * (0.5 + 0.6 * lv);
        const hz = sz / 2;
        ctx.globalAlpha = c === 0 ? (q === 1 ? 0.75 : 1) : lv;
        for (let i = 0; i < j; i += 2) ctx.fillRect(arr[i] - hz, arr[i + 1] - hz, sz, sz);
      }
      if (c === 0 && makeBase) {
        base ??= win.document.createElement('canvas');
        base.width = W;
        base.height = H;
        base.getContext('2d')?.drawImage(canvas, 0, 0);
        baseOk = true;
      }
    }
    ctx.globalAlpha = 1;
  }

  schedule();

  return () => {
    stopped = true;
    if (raf) win.cancelAnimationFrame(raf);
    raf = 0;
    observer?.disconnect();
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerleave', leave);
    canvas.removeEventListener('pointercancel', leave);
  };
}
