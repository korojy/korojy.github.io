// Quickest routes through an invented city where every road's speed depends on the time of day.
import { fit, onTheme } from './signal.js';

const COLS = 13, ROWS = 7, KM = 0.8, DAY = 1440;
let seed = 11;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

// Speed in km/h on an empty road, and how much rush hour slows it, at the edge of town and in the centre.
const ROADS = {
  ring: { speed: 44, rush: () => 0.35, width: 5 },
  main: { speed: 54, rush: (c) => 0.3 + 3 * c, width: 3.5 },
  street: { speed: 30, rush: (c) => 0.2 + 1.2 * c, width: 1.8 },
};
const RIVER = 3.45; // between the fourth and fifth rows
const nodes = [], roads = [];
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  const edge = !r || !c || r === ROWS - 1 || c === COLS - 1, j = edge ? 0 : 0.4;
  nodes.push({ u: c + (rnd() - 0.5) * j, v: r + (r > 3 ? 0.4 : 0) + (rnd() - 0.5) * j, out: [] });
}
const join = (a, b, type) => {
  const p = nodes[a], q = nodes[b], u = (p.u + q.u) / 2, v = (p.v + q.v) / 2;
  const centre = Math.exp(-(((u - 6) / 3.6) ** 2) - ((v - 3.2) / 2.1) ** 2);
  const road = { a, b, type, km: Math.hypot(p.u - q.u, p.v - q.v) * KM, rush: ROADS[type].rush(centre), closed: false };
  roads.push(road); p.out.push(road); q.out.push(road);
};
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  const i = r * COLS + c;
  if (c < COLS - 1) {
    const type = r % (ROWS - 1) === 0 ? 'ring' : r === 2 || r === 4 ? 'main' : 'street';
    if (type !== 'street' || rnd() > 0.14) join(i, i + 1, type);
  }
  if (r < ROWS - 1) {
    const type = c % (COLS - 1) === 0 ? 'ring' : c === 4 || c === 8 ? 'main' : 'street';
    if (type !== 'street' || (r === 3 ? c === 6 : rnd() > 0.14)) join(i, i + COLS, type); // five bridges
  }
}

const hump = (h, centre, width) => Math.exp(-(((h - centre) / width) ** 2));
const rushAt = (t) => { const h = t % DAY / 60; return hump(h, 8, 1.2) + 0.3 * hump(h, 13, 1.6) + 1.1 * hump(h, 17.6, 1.5); };
const minutes = (road, t) => road.km / ROADS[road.type].speed * 60 * (1 + road.rush * rushAt(t)) + (road.type === 'ring' ? 0.05 : 0.3);

// Dijkstra where a road costs whatever it costs at the moment you reach it.
const solve = (from, to, leave) => {
  const time = new Float64Array(nodes.length).fill(Infinity), via = [], done = new Uint8Array(nodes.length);
  time[from] = leave;
  for (;;) {
    let i = -1;
    for (let k = 0; k < nodes.length; k++) if (!done[k] && time[k] < Infinity && (i < 0 || time[k] < time[i])) i = k;
    if (i < 0) return null;
    if (i === to) break;
    done[i] = 1;
    for (const road of nodes[i].out) {
      if (road.closed) continue;
      const j = road.a === i ? road.b : road.a, t = time[i] + minutes(road, time[i]);
      if (t < time[j]) { time[j] = t; via[j] = road; }
    }
  }
  const path = [to], used = [];
  for (let i = to; i !== from;) { const road = via[i]; used.unshift(road); i = road.a === i ? road.b : road.a; path.unshift(i); }
  return { time: time[to] - leave, path, used, km: used.reduce((a, r) => a + r.km, 0) };
};

const $ = (id) => document.getElementById(id);
const map = $('map'), curve = $('curve'), slider = $('leave'), trip = $('trip'), dayButton = $('day');
const NIGHT = { river: '#2f3f7a', road: [92, 78, 138], jam: [255, 118, 87], route: '#efeaff', under: '#1b1429', soft: '#b3a9c9' };
const pins = [COLS + 1, 5 * COLS + 10];
let leave = +slider.value, route, times = [], drag = -1;

const clock = (t) => `${String(Math.floor(t % DAY / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const place = ({ u, v }) => {
  const w = map.clientWidth, h = map.clientHeight, pad = 30, a = u / (COLS - 1), b = v / (ROWS - 0.6);
  return h > w ? [pad + (1 - b) * (w - 2 * pad), pad + a * (h - 2 * pad)] : [pad + a * (w - 2 * pad), pad + b * (h - 2 * pad)];
};

const drawMap = () => {
  if (!map.clientWidth) return;
  const { g } = fit(map), at = nodes.map(place), rush = rushAt(leave);
  g.strokeStyle = NIGHT.river; g.lineWidth = Math.min(26, map.clientWidth / 24); g.beginPath();
  for (let u = -1; u <= COLS; u += 0.25) g.lineTo(...place({ u, v: RIVER + 0.22 + 0.13 * Math.sin(u * 0.9) }));
  g.stroke();
  const segment = (road) => { g.beginPath(); g.moveTo(...at[road.a]); g.lineTo(...at[road.b]); g.stroke(); };
  for (const road of roads) {
    const jam = Math.min(1, road.rush * rush / 2.4);
    g.strokeStyle = `rgb(${NIGHT.road.map((c, i) => c + (NIGHT.jam[i] - c) * jam)})`;
    g.lineWidth = ROADS[road.type].width;
    g.globalAlpha = road.closed ? 0.35 : 1;
    segment(road);
  }
  g.globalAlpha = 1;
  if (route) for (const [ink, width] of [[NIGHT.under, 13], [NIGHT.route, 7]]) {
    g.strokeStyle = ink; g.lineWidth = width; g.beginPath();
    route.path.forEach((i) => g.lineTo(...at[i]));
    g.stroke();
  }
  g.strokeStyle = NIGHT.route; g.lineWidth = 3;
  for (const road of roads) if (road.closed) {
    const x = (at[road.a][0] + at[road.b][0]) / 2, y = (at[road.a][1] + at[road.b][1]) / 2;
    g.beginPath(); g.moveTo(x - 6, y - 6); g.lineTo(x + 6, y + 6); g.moveTo(x + 6, y - 6); g.lineTo(x - 6, y + 6); g.stroke();
  }
  g.font = '700 16px "Schibsted Grotesk", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  pins.forEach((n, i) => {
    const [x, y] = at[n];
    g.fillStyle = NIGHT.under; g.beginPath(); g.arc(x, y, 20, 0, 7); g.fill();
    g.fillStyle = NIGHT.route; g.beginPath(); g.arc(x, y, 16, 0, 7); g.fill();
    g.fillStyle = NIGHT.under; g.fillText('AB'[i], x, y + 1);
  });
};
const drawCurve = () => {
  if (!curve.clientWidth) return;
  const { g, w, h } = fit(curve), real = times.filter(Boolean);
  if (!real.length) return;
  // Inset by half the slider's thumb, so the marker sits right above it.
  const top = Math.max(...real), base = Math.min(...real) * 0.8, X = (t) => 12 + t / 1435 * (w - 24), Y = (m) => h - 4 - (m - base) / (top - base) * (h - 38);
  g.strokeStyle = NIGHT.soft; g.lineWidth = 2.4; g.beginPath();
  times.forEach((m, i) => g.lineTo(X(Math.min(1435, i * 15)), Y(m)));
  g.stroke();
  if (!route) return;
  const x = X(leave), y = Y(route.time);
  g.strokeStyle = g.fillStyle = `rgb(${NIGHT.jam})`; g.lineWidth = 2;
  g.beginPath(); g.moveTo(x, y); g.lineTo(x, h); g.stroke();
  g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill();
  g.font = '600 15px "Schibsted Grotesk", system-ui, sans-serif'; g.textAlign = x > w - 80 ? 'right' : 'left';
  g.fillText(`${Math.round(route.time)} min`, x + (x > w - 80 ? -12 : 12), Math.max(14, y - 12));
};

const show = () => {
  route = solve(...pins, leave);
  slider.value = leave;
  slider.setAttribute('aria-valuetext', clock(leave));
  if (!route) trip.textContent = 'There’s no way through. Reopen a road or two.';
  else {
    const now = Math.round(route.time), empty = Math.round(Math.min(...times));
    let best = 0;
    for (let wait = 15; wait <= 120; wait += 15) if (times[Math.floor((leave + wait) / 15) % 96] < times[Math.floor((leave + best) / 15) % 96] - 0.5) best = wait;
    const then = best && Math.round(solve(...pins, leave + best).time);
    trip.textContent = `Leaving at ${clock(leave)} takes ${now} min over ${route.km.toFixed(1)} km${now > empty ? `, against ${empty} on empty roads` : ''}.${now - then >= 2 && best ? ` Wait until ${clock(leave + best)} and it’s ${then}.` : ''}`;
  }
  $('block').disabled = !route;
  $('open').hidden = !roads.some((r) => r.closed);
  drawMap(); drawCurve();
};
// The trip or the roads changed: work out the whole day again.
const replan = () => { times = Array.from({ length: 96 }, (_, i) => solve(...pins, i * 15)?.time); show(); };

const spot = (e) => { const b = map.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
const gap = (p, [x, y]) => Math.hypot(p[0] - x, p[1] - y);
const pinAt = (p) => pins.findIndex((n) => gap(p, place(nodes[n])) < 28);
const roadAt = (p) => {
  let best = null, near = 14;
  for (const road of roads) {
    const a = place(nodes[road.a]), b = place(nodes[road.b]), dx = b[0] - a[0], dy = b[1] - a[1];
    const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
    const d = gap(p, [a[0] + k * dx, a[1] + k * dy]);
    if (d < near) { near = d; best = road; }
  }
  return best;
};
let dragged = false;
map.addEventListener('touchstart', (e) => { if (pinAt(spot(e.touches[0])) >= 0) e.preventDefault(); }, { passive: false });
map.addEventListener('pointerdown', (e) => { drag = pinAt(spot(e)); dragged = drag >= 0; if (dragged) map.setPointerCapture(e.pointerId); });
map.addEventListener('pointermove', (e) => {
  const p = spot(e);
  if (drag < 0) { map.style.cursor = pinAt(p) >= 0 ? 'grab' : roadAt(p) ? 'pointer' : ''; return; }
  map.style.cursor = 'grabbing';
  let to = 0;
  nodes.forEach((n, i) => { if (gap(p, place(n)) < gap(p, place(nodes[to]))) to = i; });
  if (to !== pins[drag] && to !== pins[1 - drag]) { pins[drag] = to; replan(); }
});
for (const type of ['pointerup', 'pointercancel']) map.addEventListener(type, () => { drag = -1; });
map.addEventListener('click', (e) => {
  const road = !dragged && roadAt(spot(e));
  if (road) { road.closed = !road.closed; replan(); }
});

let running = 0;
const stop = () => { cancelAnimationFrame(running); running = 0; dayButton.textContent = 'Run the day'; };
dayButton.addEventListener('click', () => {
  if (running) return stop();
  dayButton.textContent = 'Stop';
  trip.setAttribute('aria-live', 'off'); // too fast to read out
  const from = leave; let began;
  const step = (now) => {
    began ??= now;
    const gone = (now - began) / 16000 * DAY;
    leave = Math.min(1435, Math.floor((from + gone) % DAY / 5) * 5);
    if (gone >= DAY) { leave = from; stop(); trip.removeAttribute('aria-live'); } else running = requestAnimationFrame(step);
    show();
  };
  running = requestAnimationFrame(step);
});
slider.addEventListener('input', () => { if (running) stop(); trip.removeAttribute('aria-live'); leave = +slider.value; show(); });
$('block').addEventListener('click', () => { route.used[Math.floor(route.used.length / 2)].closed = true; replan(); });
$('open').addEventListener('click', () => { roads.forEach((r) => r.closed = false); replan(); });
$('move').addEventListener('click', () => {
  const pick = () => Math.floor(Math.random() * nodes.length);
  do { pins[0] = pick(); pins[1] = pick(); } while (Math.hypot(nodes[pins[0]].u - nodes[pins[1]].u, nodes[pins[0]].v - nodes[pins[1]].v) < 6);
  replan();
});

replan();
for (const c of [map, curve]) new ResizeObserver(() => { drawMap(); drawCurve(); }).observe(c);
onTheme(() => { drawMap(); drawCurve(); });
