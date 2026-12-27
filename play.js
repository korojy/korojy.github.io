import { KINDS, Scene, rnn, spy, watch } from './signal.js';
import './forecast.js';
import './routes.js';

spy(document.querySelector('.bar'));

for (const strip of document.querySelectorAll('.strip')) {
  watch(strip, new Scene(strip.querySelector('.plane'), strip.querySelector('.line'), strip.dataset.kind));
}

// A two-neuron network with weights the reader sets.
const box = document.getElementById('network');
const sliders = [...box.querySelectorAll('input')];
const examples = [...box.querySelectorAll('[data-w]')];
const scene = new Scene(box.querySelector('.plane'), box.querySelector('.line'), 'custom', { reach: 1.7 });

// Fixed points by Newton's method from a grid of starts. Stable if every eigenvalue is negative.
const restingPoints = (flow) => {
  const found = [], h = 1e-5;
  for (let i = 0; i < 121; i++) {
    let x = (i % 11 - 5) * 0.32, y = (Math.floor(i / 11) - 5) * 0.32, f, a, b, c, d;
    for (let n = 0; n < 40; n++) {
      f = flow(x, y);
      const p = flow(x + h, y), q = flow(x, y + h);
      a = (p[0] - f[0]) / h; b = (q[0] - f[0]) / h; c = (p[1] - f[1]) / h; d = (q[1] - f[1]) / h;
      const det = a * d - b * c;
      if (Math.hypot(...f) < 1e-10 || Math.abs(det) < 1e-9) break;
      const u = (d * f[0] - b * f[1]) / det, v = (a * f[1] - c * f[0]) / det, k = Math.min(1, 0.3 / Math.hypot(u, v));
      x -= u * k; y -= v * k;
    }
    if (Math.hypot(...f) > 1e-8 || found.some((q) => Math.hypot(q[0] - x, q[1] - y) < 0.01)) continue;
    found.push(Object.assign([x, y], { stable: a + d < 0 && a * d - b * c > 0 }));
  }
  return found;
};
// Does activity from anywhere keep moving for good?
const keepsMoving = (flow, rests) => {
  for (let i = 0; i < 8; i++) {
    let x = 1.5 * Math.cos(i * 0.785 + 0.1), y = 1.5 * Math.sin(i * 0.785 + 0.1);
    for (let n = 0; n < 4000; n++) { const [a, b] = flow(x, y), [c, d] = flow(x + a * 0.04, y + b * 0.04); x += c * 0.08; y += d * 0.08; }
    if (Math.hypot(...flow(x, y)) > 1e-3 && rests.every((q) => Math.hypot(q[0] - x, q[1] - y) > 0.05)) return true;
  }
  return false;
};
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five'];
const describe = (moving, n) => {
  if (moving && n) return ['It depends where it starts', `Some starts end up in a loop, others come to rest in one of ${WORDS[n]} places.`];
  if (moving) return ['It oscillates', 'A limit cycle: wherever you drop the dot, it ends up going round the same loop.'];
  if (n === 1) return ['It settles', 'One fixed point: every start fades to the same resting state, so the network forgets.'];
  if (n > 1) return ['It remembers', `${WORDS[n][0].toUpperCase()}${WORDS[n].slice(1)} resting states: where the dot ends up tells you where it started.`];
  return ['Right on the edge', 'These weights sit between two behaviours. Nudge one and it will pick a side.'];
};

const [title, text] = box.querySelector('.verdict').children;
const update = () => {
  const w = sliders.map((s) => +s.value);
  sliders.forEach((s) => s.previousElementSibling.textContent = (+s.value).toFixed(2).replace('-', '−'));
  examples.forEach((b) => b.setAttribute('aria-pressed', b.dataset.w.split(' ').every((v, i) => +v === w[i])));
  const flow = KINDS.custom.flow = rnn(...w);
  scene.points = restingPoints(flow);
  const rests = scene.points.filter((p) => p.stable), said = describe(keepsMoving(flow, rests), rests.length);
  if (title.textContent !== said[0]) title.textContent = said[0];
  if (text.textContent !== said[1]) text.textContent = said[1];
  scene.field = null;
  scene.settle();
};
const set = (w) => {
  sliders.forEach((s, i) => s.value = w[i]);
  const a = Math.random() * 2 * Math.PI;
  scene.jump([1.4 * Math.cos(a), 1.4 * Math.sin(a)]); // start away from rest, so there is something to see
  update();
};
sliders.forEach((s) => s.addEventListener('input', update));
examples.forEach((b) => b.addEventListener('click', () => set(b.dataset.w.split(' '))));
document.getElementById('shuffle').addEventListener('click', () => {
  const w = sliders.map(() => Math.random() * 4 - 2);
  // Loops need strong neurons pulling against each other, which is rare by chance, so help it along.
  if (Math.random() < 0.35) { const s = Math.sign(w[1]) || 1; w[0] = 1 + Math.random(); w[1] = s * (1 + Math.random()); w[2] = -s * (1 + Math.random()); w[3] = 1 + Math.random(); }
  set(w);
});
update();
watch(box, scene);
