// Two planners cross an invented city where every road's speed depends on the time of day.
// One knows how speeds change; the other only knows each road's daily average.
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
const cost = (road, rush) => road.km / ROADS[road.type].speed * 60 * (1 + road.rush * rush) + (road.type === 'ring' ? 0.05 : 0.3);
const minutes = (road, t) => cost(road, rushAt(t));
const usual = Array.from({ length: 96 }, (_, i) => rushAt(i * 15)).reduce((a, b) => a + b) / 96;
const average = (road) => cost(road, usual);

// Dijkstra where a road costs whatever it costs at the moment you reach it.
const solve = (from, to, leave, price = minutes) => {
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
      const j = road.a === i ? road.b : road.a, t = time[i] + price(road, time[i]);
      if (t < time[j]) { time[j] = t; via[j] = road; }
    }
  }
  const path = [to], used = [];
  for (let i = to; i !== from;) { const road = via[i]; used.unshift(road); i = road.a === i ? road.b : road.a; path.unshift(i); }
  return { time: time[to] - leave, path, used, km: used.reduce((a, r) => a + r.km, 0) };
};

// Clock time at each junction of a route driven in real traffic.
const drive = ({ used }, leave) => { const at = [leave]; for (const road of used) at.push(at.at(-1) + minutes(road, at.at(-1))); return at; };

const $ = (id) => document.getElementById(id);
const map = $('map'), curve = $('curve'), slider = $('leave'), trip = $('trip'), dayButton = $('day'), raceButton = $('race');
const NIGHT = { river: '#2f3f7a', road: [92, 78, 138], jam: [255, 118, 87], route: '#efeaff', fixed: '#ffd257', under: '#1b1429' };
const pins = [COLS + 1, 5 * COLS + 10];
let leave = +slider.value, drag = -1;
let route, fixed;               // the two planners' routes
let times = [], fixedTimes = []; // how long each really takes, for every quarter hour of the day
let now = null;                 // clock during a race

const clock = (t) => `${String(Math.floor(t % DAY / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const place = ({ u, v }) => {
  const w = map.clientWidth, h = map.clientHeight, pad = 30, a = u / (COLS - 1), b = v / (ROWS - 0.6);
  return h > w ? [pad + (1 - b) * (w - 2 * pad), pad + a * (h - 2 * pad)] : [pad + a * (w - 2 * pad), pad + b * (h - 2 * pad)];
};

// Where a car on this route is at the race clock.
const car = (r, at) => {
  const i = r.at.findIndex((t) => t > now);
  if (i < 0) return at[r.path.at(-1)];
  const k = (now - r.at[i - 1]) / (r.at[i] - r.at[i - 1]), p = at[r.path[i - 1]], q = at[r.path[i]];
  return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
};
const drawMap = () => {
  if (!map.clientWidth) return;
  const { g } = fit(map), at = nodes.map(place), rush = rushAt(now ?? leave);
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
  const trace = ({ path }, ink, width, dash = []) => {
    g.strokeStyle = ink; g.lineWidth = width; g.setLineDash(dash); g.beginPath();
    path.forEach((i) => g.lineTo(...at[i]));
    g.stroke(); g.setLineDash([]);
  };
  if (route) {
    trace(route, NIGHT.under, 13); trace(fixed, NIGHT.under, 13);
    trace(route, NIGHT.route, 7); trace(fixed, NIGHT.fixed, 4, [7, 10]);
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
  if (now !== null) for (const [r, ink] of [[fixed, NIGHT.fixed], [route, NIGHT.route]]) {
    const [x, y] = car(r, at);
    g.fillStyle = NIGHT.under; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill();
    g.fillStyle = ink; g.beginPath(); g.arc(x, y, 10, 0, 7); g.fill();
  }
};
const drawCurve = () => {
  if (!curve.clientWidth) return;
  const { g, w, h } = fit(curve);
  if (!route) return;
  // Inset by half the slider's thumb, so the marker sits right above it.
  const top = Math.max(...fixedTimes), base = Math.min(...times) * 0.7;
  const X = (t) => 12 + t / 1435 * (w - 24), Y = (m) => h - 4 - (m - base) / (top - base) * (h - 34);
  const line = (list) => list.forEach((m, i) => g.lineTo(X(Math.min(1435, i * 15)), Y(m)));
  g.fillStyle = NIGHT.fixed; g.globalAlpha = 0.22; g.beginPath(); // the time that knowing the time saves
  line(times); [...fixedTimes].reverse().forEach((m, i) => g.lineTo(X(Math.min(1435, (95 - i) * 15)), Y(m)));
  g.fill(); g.globalAlpha = 1;
  g.strokeStyle = NIGHT.fixed; g.lineWidth = 2.4; g.setLineDash([5, 7]); g.beginPath(); line(fixedTimes); g.stroke();
  g.strokeStyle = NIGHT.route; g.setLineDash([]); g.beginPath(); line(times); g.stroke();
  const x = X(leave);
  g.strokeStyle = `rgb(${NIGHT.jam})`; g.lineWidth = 2; g.beginPath(); g.moveTo(x, Y(fixed.time)); g.lineTo(x, h); g.stroke();
  for (const [r, ink] of [[fixed, NIGHT.fixed], [route, NIGHT.route]]) { g.fillStyle = ink; g.beginPath(); g.arc(x, Y(r.time), 6, 0, 7); g.fill(); }
};

const report = (el, minutes, note) => { el.innerHTML = `<b>${minutes}</b>${note}`; };
const show = () => {
  route = solve(...pins, leave);
  slider.value = leave;
  slider.setAttribute('aria-valuetext', clock(leave));
  if (!route) {
    trip.textContent = 'There’s no way through. Reopen a road or two.';
    report($('smart'), '–', 'No route'); report($('plain'), '–', 'No route');
  } else {
    route.at = drive(route, leave);
    fixed.at = drive(fixed, leave);
    fixed.time = fixed.at.at(-1) - leave;
    const mine = Math.round(route.time), other = Math.round(fixed.time), saved = other - mine;
    report($('smart'), `${mine} min`, `${route.km.toFixed(1)} km, planned ${mine}`);
    report($('plain'), `${other} min`, `${fixed.km.toFixed(1)} km, planned ${Math.round(fixed.planned)}`);
    const same = route.path.join() === fixed.path.join();
    let best = 0;
    for (let wait = 15; wait <= 120; wait += 15) if (times[Math.floor((leave + wait) / 15) % 96] < times[Math.floor((leave + best) / 15) % 96] - 0.5) best = wait;
    const then = best && Math.round(solve(...pins, leave + best).time);
    trip.textContent = (same ? `At ${clock(leave)} both planners pick the same roads.` : saved ? `At ${clock(leave)}, knowing the time saves ${saved} min.` : `At ${clock(leave)} the two routes take about as long.`)
      + (best && mine - then >= 2 ? ` Leaving at ${clock(leave + best)} instead would take ${then}.` : '');
  }
  $('block').disabled = raceButton.disabled = dayButton.disabled = !route;
  $('open').hidden = !roads.some((r) => r.closed);
  drawMap(); drawCurve();
};
// The trip or the roads changed: work out the whole day again.
const replan = () => {
  stop();
  fixed = solve(...pins, 0, average);
  if (fixed) {
    fixed.planned = fixed.time;
    times = Array.from({ length: 96 }, (_, i) => solve(...pins, i * 15).time);
    fixedTimes = times.map((_, i) => drive(fixed, i * 15).at(-1) - i * 15);
  }
  show();
};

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
function stop() {
  cancelAnimationFrame(running);
  running = 0; now = null;
  dayButton.textContent = 'Run the day'; raceButton.textContent = 'Race them';
  trip.removeAttribute('aria-live');
}
// Call step with the seconds since the start, every frame, until it returns false.
const animate = (button, step) => {
  const again = button.textContent === 'Stop';
  stop(); show();
  if (again) return;
  button.textContent = 'Stop';
  trip.setAttribute('aria-live', 'off'); // too fast to read out
  let began;
  const frame = (t) => { began ??= t; if (step((t - began) / 1000)) running = requestAnimationFrame(frame); };
  running = requestAnimationFrame(frame);
};
dayButton.addEventListener('click', () => {
  const from = leave;
  animate(dayButton, (s) => {
    const gone = s / 16 * DAY, over = gone >= DAY;
    leave = over ? from : Math.min(1435, Math.floor((from + gone) % DAY / 5) * 5);
    if (over) stop();
    show();
    return !over;
  });
});
raceButton.addEventListener('click', () => animate(raceButton, (s) => {
  const last = Math.max(route.at.at(-1), fixed.at.at(-1));
  now = leave + s * 4.5; // four and a half minutes a second
  if (now < last + 1) {
    const home = now > route.at.at(-1);
    trip.textContent = `${clock(now)}. ${home && now < last ? 'One is there, the other is still driving.' : now < last ? 'Both on the road.' : 'Both there.'}`;
    drawMap();
    return true;
  }
  const saved = Math.round(fixed.time) - Math.round(route.time);
  stop(); show();
  trip.textContent = saved > 0 ? `Knowing the time got there at ${clock(leave + Math.round(route.time))}, ${saved} min ahead.` : 'A tie. Try leaving at rush hour.';
  return false;
}));
slider.addEventListener('input', () => { stop(); leave = +slider.value; show(); });
$('block').addEventListener('click', () => { route.used[Math.floor(route.used.length / 2)].closed = true; replan(); });
$('open').addEventListener('click', () => { roads.forEach((r) => r.closed = false); replan(); });
$('move').addEventListener('click', () => {
  const pick = () => Math.floor(Math.random() * nodes.length);
  // On most trips both planners agree, so look for one where the evening rush makes a difference.
  for (let i = 0; i < 40; i++) {
    do { pins[0] = pick(); pins[1] = pick(); } while (Math.hypot(nodes[pins[0]].u - nodes[pins[1]].u, nodes[pins[0]].v - nodes[pins[1]].v) < 6);
    const plain = solve(...pins, 0, average);
    if (plain && drive(plain, 1050).at(-1) - 1050 - solve(...pins, 1050).time > 3) break;
  }
  replan();
});

replan();
for (const c of [map, curve]) new ResizeObserver(() => { drawMap(); drawCurve(); }).observe(c);
onTheme(() => { drawMap(); drawCurve(); });
