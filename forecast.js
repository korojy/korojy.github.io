// Draw a forecast and compare it with a small model fitted in the browser.
import { colour, fit, onTheme } from './signal.js';

const TRAIN = 420, SHOW = 170, AHEAD = 64, LAGS = 56, DAY = 48;
const box = document.getElementById('forecast'), chart = document.getElementById('chart');
const say = document.getElementById('say'), reveal = document.getElementById('reveal');

const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const bump = (d, centre, width) => Math.exp(-(((d - centre) / width) ** 2));
const series = (step) => Array.from({ length: TRAIN + AHEAD }, (_, i) => step(i));
const KINDS = {
  Traffic: () => {
    const days = Array.from({ length: 20 }, () => [0.8 + 0.5 * Math.random(), 0.65 + 0.5 * Math.random()]);
    return series((i) => { const d = i % DAY / DAY, [a, b] = days[Math.floor(i / DAY)]; return a * bump(d, 0.34, 0.08) + b * bump(d, 0.73, 0.11) + 0.05 * gauss(); });
  },
  Power: () => {
    const p = Math.random() * 6; let level = 0;
    return series((i) => { level = level * 0.985 + 0.045 * gauss(); const x = 2 * Math.PI * i / DAY; return Math.sin(x + p) + 0.38 * Math.sin(2 * x + p * 2) + level + 0.05 * gauss(); });
  },
  Neurons: () => {
    let x = Math.random(), y = Math.random(); const w = 0.2 + 0.05 * Math.random();
    return series(() => { const q = 1 - x * x - y * y; [x, y] = [x + 0.14 * q * x - w * y + 0.06 * gauss(), y + 0.14 * q * y + w * x + 0.06 * gauss()]; return x + 0.4 * x * x; });
  },
  Markets: () => { let x = 0; return series(() => (x += gauss())); },
};

// Ridge regression on the last LAGS values, rolled forward one step at a time.
const predict = (raw) => {
  const mean = raw.reduce((a, b) => a + b) / raw.length, sd = Math.sqrt(raw.reduce((a, b) => a + (b - mean) ** 2, 0) / raw.length) || 1;
  const s = raw.map((v) => (v - mean) / sd), m = LAGS + 1, A = Array.from({ length: m }, () => new Float64Array(m + 1));
  for (let t = LAGS; t < s.length; t++) {
    const x = [...s.slice(t - LAGS, t), 1];
    for (let i = 0; i < m; i++) { for (let j = 0; j < m; j++) A[i][j] += x[i] * x[j]; A[i][m] += x[i] * s[t]; }
  }
  for (let i = 0; i < LAGS; i++) A[i][i] += 2;
  for (let i = 0; i < m; i++) {
    let p = i;
    for (let k = i + 1; k < m; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k;
    [A[i], A[p]] = [A[p], A[i]];
    for (let k = 0; k < m; k++) if (k !== i) { const f = A[k][i] / A[i][i]; for (let j = i; j <= m; j++) A[k][j] -= f * A[i][j]; }
  }
  const w = A.map((row, i) => row[m] / row[i]), out = [...s];
  for (let h = 0; h < AHEAD; h++) out.push(out.slice(-LAGS).reduce((a, v, i) => a + v * w[i], w[LAGS]));
  return out.slice(-AHEAD).map((v) => v * sd + mean);
};

let kind = 'Traffic', past, truth, model, mine, lo, hi, shown, last, cursor;
const wins = { you: 0, model: 0 };
const shownPast = () => chart.clientWidth < 600 ? 90 : SHOW;
const X = (i) => (i + shownPast()) / (shownPast() + AHEAD - 1) * chart.clientWidth; // i = 0 is the first future step
const Y = (v) => chart.clientHeight * (0.9 - 0.78 * (v - lo) / (hi - lo));

const draw = () => {
  if (!chart.clientWidth) return;
  const { g, w, h } = fit(chart), now = past.at(-1), x0 = X(-1);
  g.fillStyle = colour.field; g.fillRect(x0, 0, w, h);
  g.font = '600 15px "Schibsted Grotesk", system-ui, sans-serif';
  const line = (values, start, ink, width, dash = []) => {
    g.strokeStyle = ink; g.lineWidth = width; g.setLineDash(dash); g.beginPath();
    let pen = false;
    values.forEach((v, i) => { if (v == null) pen = false; else { pen ? g.lineTo(X(i + start), Y(v)) : g.moveTo(X(i + start), Y(v)); pen = true; } });
    g.stroke(); g.setLineDash([]);
  };
  line(past.slice(-shownPast()), -shownPast(), colour.ink, 2.4);
  if (shown) { line([now, ...truth], -1, colour.ink, 2.4); line([now, ...model], -1, colour.model, 3.5, [2, 7]); }
  line([now, ...mine], -1, colour.accent, 4.5);
  g.fillStyle = colour.accent; g.beginPath(); g.arc(x0, Y(now), 7, 0, 7); g.fill();
  if (document.activeElement === chart && !shown) g.fillRect(X(cursor) - 1, 0, 2, h);
  let x = x0 + 12;
  const label = (t, ink) => { g.fillStyle = ink; g.fillText(t, x, 24); x += g.measureText(t).width + 14; };
  if (shown) { label('Actual', colour.ink); label('Model', colour.model); label('You', colour.accent); }
  else if (mine.every((v) => v == null)) label('Draw here', colour.ink);
};
const deal = () => {
  const s = KINDS[kind]();
  past = s.slice(0, TRAIN); truth = s.slice(TRAIN); model = predict(past); mine = Array(AHEAD).fill(null);
  const view = past.slice(-SHOW), a = Math.min(...view), b = Math.max(...view), pad = (b - a) * (kind === 'Markets' ? 0.45 : 0.14);
  lo = a - pad; hi = b + pad; shown = false; last = null; cursor = 0;
  reveal.hidden = false; say.textContent = 'Draw your forecast in the shaded area.';
  draw();
};
const miss = (f) => f.reduce((a, v, i) => a + Math.abs(v - truth[i]), 0) / AHEAD / (hi - lo) * 100;
const compare = () => {
  if (mine.every((v) => v == null)) { say.textContent = 'Draw a line in the shaded area first.'; return; }
  let v = past.at(-1);
  mine = mine.map((m) => (v = m ?? v)); // gaps hold the value before them
  const all = [...truth, ...model]; lo = Math.min(lo, ...all); hi = Math.max(hi, ...all);
  const you = miss(mine), it = miss(model), won = you < it;
  wins[won ? 'you' : 'model']++;
  shown = true; reveal.hidden = true;
  say.textContent = `${won ? 'You beat it.' : 'The model wins this one.'} Your average miss was ${you.toFixed(1)}% of the chart height, the model’s was ${it.toFixed(1)}%. You ${wins.you}, model ${wins.model}.${kind === 'Markets' ? ' This one is a random walk, so any win here is luck.' : ''}`;
  draw();
};

const at = (e) => { const b = chart.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * (shownPast() + AHEAD - 1) - shownPast(), e.clientY - b.top]; };
const put = (e) => {
  const [i, y] = at(e), h = chart.clientHeight;
  if (i < -2) { last = null; return; }
  const j = Math.max(0, Math.min(AHEAD - 1, Math.round(i))), v = lo + (0.9 - Math.max(4, Math.min(h - 4, y)) / h) / 0.78 * (hi - lo);
  if (last) { const [k, u] = last, n = Math.abs(j - k); for (let q = 1; q <= n; q++) mine[k + Math.sign(j - k) * q] = u + (v - u) * q / n; }
  mine[j] = v; last = [j, v];
  draw();
};
// Drawing takes over the touch; the rest of the chart still scrolls the page.
chart.addEventListener('touchstart', (e) => { if (!shown && at(e.touches[0])[0] > -4) e.preventDefault(); }, { passive: false });
chart.addEventListener('pointerdown', (e) => { if (shown || at(e)[0] < -4) return; chart.setPointerCapture(e.pointerId); last = null; put(e); });
chart.addEventListener('pointermove', (e) => { if (!shown && e.buttons && chart.hasPointerCapture(e.pointerId)) put(e); });
chart.addEventListener('pointerup', () => {
  last = null;
  if (!shown && mine.some((v) => v != null)) say.textContent = mine.at(-1) == null ? 'Keep drawing to the right edge, or draw over any part to change it.' : 'Happy with it? Draw over any part to change it.';
});
chart.addEventListener('keydown', (e) => {
  const up = { ArrowUp: 1, ArrowDown: -1 }[e.key], move = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (shown || !(up || move)) return;
  e.preventDefault();
  const v = mine[cursor] ?? mine[cursor - 1] ?? past.at(-1);
  mine[cursor] = Math.max(lo, Math.min(hi, v + (up || 0) * (hi - lo) / 40));
  if (move) { const from = mine[cursor]; cursor = Math.max(0, Math.min(AHEAD - 1, cursor + move)); mine[cursor] ??= from; }
  draw();
});
chart.addEventListener('focus', draw);
chart.addEventListener('blur', draw);
reveal.addEventListener('click', compare);
document.getElementById('deal').addEventListener('click', deal);

const picks = box.querySelector('.pills');
for (const name of Object.keys(KINDS)) {
  const b = picks.appendChild(document.createElement('button'));
  b.type = 'button'; b.textContent = name; b.setAttribute('aria-pressed', name === kind);
  b.addEventListener('click', () => { kind = name; for (const x of picks.children) x.setAttribute('aria-pressed', x === b); deal(); });
}
deal();
new ResizeObserver(draw).observe(chart);
onTheme(draw);
