// Each signal on the page is the height of a point moving through a small 2D dynamical system.
// The phase portrait shows the system; the line shows the same point over time.
// Two-unit recurrent network, dx/dt = -x + J tanh(x), scaled so its activity spans about -1..1.
const S = 2.6;
export const rnn = (a, b, c, d) => (x, y) => {
  const p = Math.tanh(S * x), q = Math.tanh(S * y);
  return [(a * p + b * q) / S - x, (c * p + d * q) / S - y];
};
// FitzHugh-Nagumo neuron: y is voltage, x is recovery.
const neuron = (x, y) => {
  const v = 2.1 * y, r = 1.1 * x + 0.45;
  return [0.08 * (v + 0.7 - 0.8 * r) / 1.1, (v - v ** 3 / 3 - r + 0.36) / 2.1];
};
// Two wells with strong noise.
const markets = (x, y) => [2 * (y - x), 0.9 * (y - y ** 3 / 0.42)];
// A closed orbit with two peaks per lap: morning and evening rush, then a quiet night.
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const hump = (a, c) => Math.exp(-((wrap(a - c) / 0.36) ** 2));
const orbit = (a) => 0.55 + 1.2 * hump(a, 2.32) + 1.02 * hump(a, 0.82);
// Looked up rather than recomputed: the forecast evaluates this thousands of times a frame.
const TURN = 2048;
const ring = Float64Array.from({ length: TURN }, (_, i) => orbit(i / TURN * 2 * Math.PI));
const slopes = ring.map((_, i) => (ring[(i + 1) % TURN] - ring[(i + TURN - 1) % TURN]) * TURN / (4 * Math.PI));
const traffic = (x, y) => {
  const h = y + 0.4, r = Math.hypot(x, h) || 1e-6, i = Math.floor((Math.atan2(h, x) / (2 * Math.PI) + 1) * TURN) % TURN;
  const spin = -1;
  const dr = 2.2 * (ring[i] - r) + slopes[i] * spin * Math.min(1, r);
  return [dr * x / r - spin * h, dr * h / r + spin * x];
};

// flow, time step, substeps per sample, noise per sample in x and y
export const KINDS = {
  markets: { label: 'Markets', flow: markets, dt: 0.035, sub: 1, noise: [0.004, 0.055] },
  power: { label: 'Power', flow: rnn(1.8, -1.4, 1.4, 1.8), dt: 0.027, sub: 1, noise: [0.006, 0.006] },
  neurons: { label: 'Neurons', flow: neuron, dt: 0.11, sub: 4, noise: [0.004, 0.018] },
  traffic: { label: 'Traffic', flow: traffic, dt: 0.045, sub: 1, noise: [0.012, 0.012] },
  // The network on the Play page; its flow is replaced as the weights change.
  custom: { label: 'Your network', flow: rnn(1.8, -1.4, 1.4, 1.8), dt: 0.04, sub: 1, noise: [0.01, 0.01] },
};
const CAREER = ['markets', 'power', 'neurons', 'traffic'];
const SEGMENT = 430;  // samples the hero spends on each signal
const RATE = 60;      // samples per second
const TRAIL = 200;
const REACH = 1.45;   // world units from the centre of a plane to its nearest edge

const still = matchMedia('(prefers-reduced-motion: reduce)');
const dark = matchMedia('(prefers-color-scheme: dark)');
export const colour = {};
const probe = document.body.appendChild(document.createElement('i'));
probe.hidden = true;
const readColours = () => {
  for (const name of ['ink', 'soft', 'accent', 'bg', 'field', 'model']) {
    probe.style.color = `var(--${name})`;
    colour[name] = getComputedStyle(probe).color;
  }
};

const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
// Fixed noise table, so each forecast path stays the same as time moves on.
const table = Float32Array.from({ length: 8192 }, gauss);
const clamp = (v) => Math.max(-3, Math.min(3, v));
const next = ([x, y], kind, nx, ny) => {
  const { flow, dt, sub, noise } = KINDS[kind];
  for (let i = 0; i < sub; i++) {
    const [a, b] = flow(x, y);
    const [c, d] = flow(x + a * dt / 2, y + b * dt / 2);
    x += c * dt;
    y += d * dt;
  }
  return [clamp(x + noise[0] * nx), clamp(y + noise[1] * ny)];
};

export const fit = (canvas) => {
  const r = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
  const W = Math.round(w * r), H = Math.round(h * r);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const g = canvas.getContext('2d');
  g.setTransform(r, 0, 0, r, 0, 0);
  g.clearRect(0, 0, w, h);
  g.lineCap = g.lineJoin = 'round';
  return { g, w, h, r };
};

// One system with its own history, portrait and line.
export class Scene {
  constructor(plane, line, kind, { hero = false, reach = REACH } = {}) {
    Object.assign(this, { plane, line, kind, hero, reach, points: [], auto: hero, left: SEGMENT, path: [], marks: [], count: 0, owed: 0, fade: 1 });
    this.state = [0.5, 0.2];
    this.onKind = () => {};
    if (hero) for (const k of [...CAREER, ...CAREER]) { this.begin(k); this.run(k === 'traffic' ? SEGMENT * 0.8 : SEGMENT); }
    else { this.begin(kind); this.run(2600); }
    this.fade = 1;
    plane.addEventListener('pointerdown', (e) => {
      const b = plane.getBoundingClientRect(), s = Math.min(b.width, b.height) / 2 / this.reach;
      this.jump([(e.clientX - b.left - b.width / 2) / s, (b.height / 2 - (e.clientY - b.top)) / s]);
      if (still.matches) this.run(300);
      this.draw();
    });
  }
  jump(to) {
    this.state = to.map(clamp);
    this.path.push([...this.state, true]); // true marks a jump
    this.count++;
  }
  // Without animation, show straight away where the system goes.
  settle() {
    if (still.matches || paused) { this.run(SEGMENT); this.fade = 1; }
    this.draw();
  }
  begin(kind) {
    this.kind = kind;
    this.left = SEGMENT;
    this.marks.push({ at: this.count, kind });
    this.old = this.field;
    this.field = null;
    this.fade = 0;
    this.onKind?.(kind);
  }
  run(n) {
    for (let i = 0; i < n; i++) {
      this.state = next(this.state, this.kind, gauss(), gauss());
      this.path.push(this.state);
      this.count++;
    }
    if (this.path.length > 5200) this.path.splice(0, this.path.length - 3900);
    while (this.marks.length > 1 && this.marks[1].at < this.count - this.path.length) this.marks.shift();
  }
  tick(ms) {
    this.owed += ms * RATE / 1000;
    const n = Math.floor(this.owed);
    this.owed -= n;
    this.run(n);
    this.fade = Math.min(1, this.fade + ms / 600);
    if (this.auto && (this.left -= n) <= 0) this.begin(CAREER[(CAREER.indexOf(this.kind) + 1) % 4]);
    this.draw();
  }
  draw() {
    if (!this.plane.clientWidth || !this.line.clientWidth) return;
    this.drawPlane();
    this.drawLine();
  }
  makeField(w, h, r) {
    const c = document.createElement('canvas');
    c.width = w * r; c.height = h * r; c.kind = this.kind; c.w = w; c.h = h;
    const g = c.getContext('2d'), s = Math.min(w, h) / 2 / this.reach, { flow } = KINDS[this.kind];
    g.setTransform(r, 0, 0, r, 0, 0);
    g.strokeStyle = colour.ink; g.lineCap = 'round'; g.lineWidth = 1.3;
    const gap = w > 320 ? 21 : 15, soft = this.hero && innerWidth > 700;
    for (let py = gap / 2, row = 0; py < h; py += gap, row++) for (let px = row % 2 ? gap : gap / 2; px < w; px += gap) {
      let x = (px - w / 2) / s, y = (h / 2 - py) / s;
      const v = Math.hypot(...flow(x, y));
      g.globalAlpha = (0.24 + 0.4 * Math.min(1, v)) * (soft ? Math.min(1, px / (w * 0.2)) : 1);
      g.beginPath(); g.moveTo(px, py);
      // Fixed-length streamline: follow the direction, not the speed.
      for (let i = 0; i < 9; i++) { const [a, b] = flow(x, y), l = Math.hypot(a, b) + 0.05, k = gap * 0.95 / 9 / s; x += a / l * k; y += b / l * k; g.lineTo(w / 2 + x * s, h / 2 - y * s); }
      g.stroke();
    }
    return c;
  }
  drawPlane() {
    const { g, w, h, r } = fit(this.plane), s = Math.min(w, h) / 2 / this.reach;
    if (!this.field || this.field.w !== w || this.field.h !== h) this.field = this.makeField(w, h, r);
    if (this.fade < 1 && this.old) { g.globalAlpha = 1 - this.fade; g.drawImage(this.old, 0, 0, w, h); }
    g.globalAlpha = this.fade; g.drawImage(this.field, 0, 0, w, h);
    const p = this.path.slice(-TRAIL), n = p.length, X = (q) => w / 2 + q[0] * s, Y = (q) => h / 2 - q[1] * s;
    // Fixed points, where known: filled if the system rests there, open if it is pushed away.
    g.strokeStyle = g.fillStyle = colour.ink; g.lineWidth = 2.5; g.globalAlpha = 1;
    for (const q of this.points) { g.beginPath(); g.arc(X(q), Y(q), 8, 0, 7); if (q.stable) g.fill(); else { g.save(); g.fillStyle = colour.field; g.fill(); g.restore(); g.stroke(); } }
    g.strokeStyle = g.fillStyle = colour.accent;
    for (let i = 0; i < n - 1; i += 8) {
      g.globalAlpha = 0.08 + 0.92 * i / n; g.lineWidth = 1 + 3 * i / n;
      g.beginPath(); g.moveTo(X(p[i]), Y(p[i]));
      for (let j = i + 1; j <= Math.min(i + 8, n - 1); j++) p[j][2] ? g.moveTo(X(p[j]), Y(p[j])) : g.lineTo(X(p[j]), Y(p[j]));
      g.stroke();
    }
    g.globalAlpha = 1; g.beginPath(); g.arc(X(p[n - 1]), Y(p[n - 1]), w > 320 ? 7 : 5, 0, 7); g.fill();
  }
  drawLine() {
    const { g, w, h } = fit(this.line), px = w < 600 ? 0.42 : 0.64, now = w * (this.hero ? 0.8 : 1) - (this.hero ? 0 : 7);
    const Y = (y) => h * (this.hero ? 0.55 : 0.5) - y * h * 0.36, n = this.path.length, from = Math.max(0, n - Math.ceil(now / px) - 2);
    if (this.hero) this.drawForecast(g, w, now, px, Y);
    g.strokeStyle = colour.ink; g.lineWidth = w < 600 ? 1.8 : 2.4; g.beginPath();
    for (let i = from; i < n; i++) g.lineTo(now - (n - 1 - i) * px, Y(this.path[i][1]));
    g.stroke();
    if (this.hero) {
      g.font = '600 15px "Schibsted Grotesk", system-ui, sans-serif'; g.fillStyle = colour.soft;
      this.marks.forEach((m, i) => {
        const start = now - (this.count - m.at) * px, end = i + 1 < this.marks.length ? now - (this.count - this.marks[i + 1].at) * px : now;
        const text = KINDS[m.kind].label, x = Math.max(12, start + 8);
        if (x + g.measureText(text).width < end - 4) g.fillText(text, x, 22);
      });
      g.fillStyle = colour.accent; g.fillText('Next', now + 12, 22);
    }
    g.fillStyle = colour.accent; g.beginPath(); g.arc(now, Y(this.state[1]), this.hero ? 7 : 5, 0, 7); g.fill();
  }
  // An ensemble of noisy runs of the same system, started from the current state.
  drawForecast(g, w, now, px, Y) {
    const PATHS = 14, steps = Math.ceil((w - now) / px), every = 4, runs = [];
    for (let k = 0; k < PATHS; k++) {
      let s = this.state; const ys = [s[1]];
      for (let i = 1; i <= steps; i++) {
        const t = (this.count + i) * 2 + k * 577;
        s = next(s, this.kind, 1.6 * table[t % 8192], 1.6 * table[(t + 1) % 8192]);
        if (i % every === 0) ys.push(s[1]);
      }
      runs.push(ys);
    }
    const len = runs[0].length, X = (i) => now + i * every * px, at = (i) => runs.map((q) => q[i]);
    g.fillStyle = g.strokeStyle = colour.accent;
    g.globalAlpha = 0.2; g.beginPath(); g.moveTo(now, Y(this.state[1]));
    for (let i = 0; i < len; i++) g.lineTo(X(i), Y(Math.max(...at(i))) - 5);
    for (let i = len - 1; i >= 0; i--) g.lineTo(X(i), Y(Math.min(...at(i))) + 5);
    g.fill();
    g.globalAlpha = 0.6; g.lineWidth = 1.1;
    for (const q of runs) { g.beginPath(); q.forEach((y, i) => g.lineTo(X(i), Y(y))); g.stroke(); }
    g.globalAlpha = 1;
  }
}

let paused = false, last = 0;
const scenes = new Map(); // element watched for visibility -> scene
const visible = new Set();
const viewWatcher = new IntersectionObserver((entries) => {
  for (const e of entries) { const s = scenes.get(e.target); e.isIntersecting ? visible.add(s) : visible.delete(s); }
});
const sizeWatcher = new ResizeObserver((entries) => entries.forEach((e) => scenes.get(e.target).draw()));
// Animate a scene while its element is on screen.
export const watch = (el, scene) => { scenes.set(el, scene); viewWatcher.observe(el); sizeWatcher.observe(el); };

const loop = (now) => {
  const ms = Math.min(now - last, 60);
  last = now;
  if (paused || still.matches) return;
  visible.forEach((scene) => scene.tick(ms));
  requestAnimationFrame(loop);
};
const start = () => { last = performance.now(); requestAnimationFrame(loop); };
const pause = document.getElementById('pause');
pause.addEventListener('click', () => {
  paused = !paused;
  pause.textContent = paused ? 'Resume' : 'Pause';
  if (!paused) start();
});

const themed = [];
export const onTheme = (draw) => themed.push(draw);
const repaint = () => {
  readColours();
  scenes.forEach((s) => { s.field = s.old = null; s.draw(); });
  themed.forEach((draw) => draw());
};
dark.addEventListener('change', repaint);
addEventListener('load', repaint);
// Safari can run this before style.css has arrived, when every colour still reads as black.
const whenStyled = () => getComputedStyle(document.documentElement).getPropertyValue('--ink') ? repaint() : requestAnimationFrame(whenStyled);
whenStyled();
still.addEventListener('change', start);
document.fonts?.ready.then(() => { scenes.forEach((s) => s.draw()); themed.forEach((draw) => draw()); });
start();

// Smooth scrolling is for clicks only: during loading it can cancel the jump to a section in the address.
addEventListener('load', () => setTimeout(() => document.documentElement.classList.add('ready'), 200));

// A bar of links that marks the section being read. Links are in page order.
export const spy = (bar, before = () => -1) => {
  const links = [...bar.querySelectorAll('a')], targets = links.map((a) => document.querySelector(a.hash));
  const update = () => {
    const edge = bar.offsetHeight + 80;
    let at = targets.findLastIndex((t) => t.getBoundingClientRect().top <= edge);
    if (at < 0) at = bar.getBoundingClientRect().top <= 1 ? 0 : before(links);
    links.forEach((a, i) => i === at ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
  };
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update);
  onTheme(update);
  update();
  return update;
};
