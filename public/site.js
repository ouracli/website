// site.js: terminal demos, tabs, copy buttons and the scroll-driven bits.
// Everything here is an enhancement: the page reads fine without it.
import { createRing } from './ring.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/* ---------- copy buttons ---------- */

const live = $('#live');
$$('.copy-btn').forEach((btn) => {
  let timer;
  btn.addEventListener('click', async () => {
    const text = btn.getAttribute('data-copy');
    let ok = true;
    try { await navigator.clipboard.writeText(text); } catch {
      // no clipboard permission: fall back to a throwaway textarea
      const t = Object.assign(document.createElement('textarea'), { value: text });
      t.style.cssText = 'position:fixed;opacity:0';
      document.body.append(t); t.select();
      ok = document.execCommand('copy'); t.remove(); btn.focus();
    }
    btn.textContent = ok ? 'Copied' : 'Press ⌘C';
    btn.classList.toggle('ok', ok);
    live.textContent = ok ? 'Copied to clipboard' : 'Copy failed';
    clearTimeout(timer);
    timer = setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('ok'); live.textContent = ''; }, 1600);
  });
});

/* ---------- Claude / Codex tabs ---------- */

const tabs = $$('.tab');
function selectTab(tab, focus) {
  tabs.forEach((t) => { const on = t === tab; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
  $$('.panel').forEach((p) => p.classList.toggle('active', p.dataset.panel === tab.dataset.tab));
  $('#wire-agent').textContent = tab.dataset.tab === 'codex' ? 'Codex' : 'Claude';
  if (focus) tab.focus();
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', (e) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); selectTab(tabs[(to + tabs.length) % tabs.length], true);
  });
});

/* ---------- what each command draws ----------
   draw(first, all) gets the parsed sandbox documents and returns a shape for
   ring.js plus the sentence that explains it. `hot` marks the JSON keys used. */

const AMBER = ['#f4a259', '#f08a5f'], GREEN = ['#62e6a4', '#c9f2a8'], RED = ['#ff6a55', '#ffb199'],
  BLUE = ['#8fa8ff', '#d5c8ff'], CORAL = ['#f08a5f', '#f7c59a'], SAND = ['#f0d9b5', '#f4a259'];
const nums = (o) => Object.entries(o).filter(([, v]) => typeof v === 'number');
const pct = (v) => clamp(v / 100);

const DRAW = {
  sleep: (d) => ({ shape: 'bars', args: [nums(d.contributors).map(([, v]) => pct(v))], colors: AMBER, arc: pct(d.score),
    hot: [...Object.keys(d.contributors), 'score'], say: `${nums(d.contributors).length} contributors, one sector each. The lit edge of the band is the score: ${d.score}.` }),
  readiness: (d) => ({ shape: 'bars', args: [nums(d.contributors).map(([, v]) => pct(v))], colors: GREEN, arc: pct(d.score),
    hot: [...nums(d.contributors).map(([k]) => k), 'score'], say: `${nums(d.contributors).length} contributors, one sector each. The lit edge of the band is the score: ${d.score}.` }),
  activity: (d) => ({ shape: 'beams', args: [d.met.items.map((v) => v / 150)], colors: CORAL, arc: pct(d.score),
    hot: ['met', 'items', 'score'], items: true, say: `${d.met.items.length} MET samples, one beam each. The lit edge of the band is the score: ${d.score}.` }),
  heartrate: (d, all) => ({ shape: 'pulse', args: [all.map((s) => s.bpm / 160)], colors: ['#62e6a4', '#ff8a6b'], arc: 1, bpm: 60,
    hot: ['bpm'], every: true, say: `${all.length} samples around the band. Taller spikes are higher bpm; the ring beats at 60.` }),
  battery: (d) => ({ shape: 'tracks', args: [[pct(d.level)], { span: 0.55 }], colors: GREEN, arc: pct(d.level),
    hot: ['level'], say: `One track, filled to the first reading: ${d.level}%.` }),
  'sleep-periods': (d, all) => {
    const s = all.find((x) => x.app_sleep_phase_5_min) || d;
    const levels = [...s.app_sleep_phase_5_min].map((c) => +c - 1);
    return { shape: 'steps', args: [levels], colors: ['#b9a5ff', '#8fa8ff'], arc: pct(s.efficiency),
      hot: ['app_sleep_phase_5_min', 'efficiency'], doc: all.indexOf(s), focus: 'app_sleep_phase_5_min', say: `app_sleep_phase_5_min as a clock: ${levels.length} five-minute steps from deep sleep (inner) to awake (outer).` };
  },
  resilience: (d) => ({ shape: 'tracks', args: [nums(d.contributors).map(([, v]) => pct(v))], colors: SAND, arc: 0.5,
    hot: Object.keys(d.contributors).concat('level'), say: `Three tracks: sleep recovery, daytime recovery, stress. Level: ${d.level}.` }),
  stress: (d) => ({ shape: 'split', args: [[d.recovery_high, d.stress_high]], colors: ['#62e6a4', '#ff6a55'], arc: d.recovery_high / (d.recovery_high + d.stress_high),
    hot: ['recovery_high', 'stress_high', 'day_summary'], say: `One circle split by time: recovery ${d.recovery_high}\u00a0s, high stress ${d.stress_high}\u00a0s. Summary: ${d.day_summary}.` }),
  spo2: (d) => ({ shape: 'tracks', args: [[pct(d.spo2_percentage.average)], { span: 0.62 }], colors: RED, led: '#ff4d3d', arc: pct(d.spo2_percentage.average),
    hot: ['average'], say: `One full turn is 100%. This night averaged ${d.spo2_percentage.average}%.` }),
  'cardio-age': (d) => ({ shape: 'dial', args: [{ count: d.vascular_age, every: 10, tick: 0.28, weight: 1.1 }], colors: RED, arc: 1, bpm: 52,
    hot: ['vascular_age'], say: `One tick per year, longer every tenth: ${d.vascular_age}.` }),
  vo2max: (d, all) => ({ shape: 'petals', args: [all.map((x) => x.vo2_max / 55)], colors: ['#8fd8ff', '#62e6a4'], arc: 1, breath: true,
    hot: ['vo2_max'], every: true, say: `${all.length} days, one petal each, opening with the breath. The first is ${d.vo2_max}.` }),
  workouts: (d, all) => ({ shape: 'tracks', args: [all.map((x) => x.calories / 1000)], colors: CORAL, arc: 1,
    hot: ['calories'], every: true, say: `${all.length} workouts as lanes on a track. A full lap is 1,000 calories.` }),
  sessions: (d, all) => ({ shape: 'petals', args: [all.map((x) => (x.type === 'breathing' ? 0.95 : 0.6))], colors: BLUE, arc: 1, breath: true,
    hot: ['type'], every: true, say: `${all.length} sessions. Tall petals are breathing, short ones are other types.` }),
  'sleep-time': (d, all) => {
    const s = all.find((x) => x.optimal_bedtime) || d, o = s.optimal_bedtime, a = Math.round(o.start_offset / 60), b = Math.round(o.end_offset / 60);
    return { shape: 'dial', args: [{ count: 60, from: 60 + a, to: 60 + b }], colors: BLUE, arc: 0,
      hot: ['start_offset', 'end_offset'], doc: all.indexOf(s), say: `The hour around midnight. The window opens ${-a} minutes before and closes ${b} after.` };
  },
  tags: (d, all) => ({ shape: 'clusters', args: [all.length], colors: SAND, arc: 0, spin: 0.05,
    hot: ['tag_type_code'], every: true, say: `${all.length} tags, one constellation each.` }),
  'tags-legacy': (d, all) => ({ shape: 'clusters', args: [all.length], colors: BLUE, arc: 0, spin: 0.05,
    hot: ['tags', 'text'], every: true, say: `${all.length} tags from the older tag endpoint, one constellation each.` }),
  'rest-mode': (d, all) => ({ shape: 'orbit', colors: BLUE, arc: 0, spin: 0.05,
    hot: ['start_day', 'end_day'], every: true, say: `${all.length} rest periods. The edge goes dark and the orbits slow down.` }),
  ring: (d) => ({ shape: 'shell', colors: CORAL, arc: 1,
    hot: ['color', 'hardware_type', 'size'], say: `The ring itself: ${d.color.replace('_', ' ')}, ${d.hardware_type}, size ${d.size}.` }),
  profile: () => ({ shape: 'scatter', colors: ['#ff6a55', '#f4a259'], led: '#ff4d3d', arc: 0,
    hot: ['kind', 'code', 'reason'], say: 'Personal info has no sandbox. You get a typed error on stdout and exit code 3.' }),
};

/* ---------- terminal ---------- */

const HERO_FIRST = 'sleep';
let demo = null;
const demoReady = fetch('/demo.json').then((r) => r.json()).then((d) => (demo = d.output)).catch(() => null);

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
function paint(line) {
  return esc(line).replace(/("(?:[^"\\]|\\.)*")(\s*:)?|(-?\b\d+(?:\.\d+)?\b)|\b(null|true|false)\b/g,
    (m, str, colon, num, lit) => (str ? (colon ? `<i class="k">${str}</i>${colon}` : `<i class="s">${str}</i>`) : num ? `<i class="n">${num}</i>` : `<i class="l">${lit}</i>`));
}

// Which printed lines hold the values that end up in the drawing: one document
// (the first, unless `doc` says otherwise) or `every` one.
function hotLines(lines, { hot = [], every, items, doc = 0 }) {
  let inItems = false, n = -1;
  return lines.map((l) => {
    if (l === '    {') n++;
    if (!every && n >= 0 && n !== doc) return false;
    if (items && /"items":/.test(l)) inItems = true;
    if (inItems) { if (/\]/.test(l)) inItems = false; return true; }
    const k = l.match(/"([^"]+)":/);
    return !!k && hot.includes(k[1]);
  });
}

class Terminal {
  constructor(root) {
    this.cmd = $('.term-cmd', root); this.out = $('.term-out', root); this.say = $('.term-say', root.closest('[data-demo]'));
    this.body = $('.term-body', root); this.root = root; this.job = 0;
  }
  async run(name, ring, { quick = false } = {}) {
    const job = ++this.job, stale = () => job !== this.job;
    await demoReady;
    if (!demo || stale()) return false;
    const text = demo[name], lines = text.split('\n');
    const json = JSON.parse(text), all = json.data || [];
    const pic = DRAW[name](all[0], all), hot = hotLines(lines, pic);
    const args = ` ${name} --sandbox --pretty`;
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    this.root.classList.add('typing');
    if (still) this.cmd.innerHTML = `<b>oura</b>${args}`;
    else {
      this.out.textContent = ''; this.cmd.textContent = '';
      this.body.scrollTop = 0;
      const full = `oura${args}`, step = quick ? 9 : 26;
      for (let i = 1; i <= full.length; i++) {
        this.cmd.innerHTML = `<b>${full.slice(0, Math.min(i, 4))}</b>${full.slice(4, i)}`;
        await pause(step + Math.random() * step);
        if (stale()) return false;
      }
      await pause(quick ? 60 : 220);
      if (stale()) return false;
    }
    this.root.classList.remove('typing');
    const html = lines.map((l, i) => `<span class="ln${hot[i] ? ' hot' : ''}">${paint(l)}</span>`);
    if (still) this.out.innerHTML = html.join('');
    else {
      const head = Math.min(26, html.length);
      ring?.show({ ...pic, emitFrom: this.body });
      this.say.textContent = pic.say;
      for (let i = 0; i < head; i++) {
        this.out.insertAdjacentHTML('beforeend', html[i]);
        if (i % 2) { await pause(26); if (stale()) return false; }
      }
      this.out.insertAdjacentHTML('beforeend', html.slice(head).join(''));
      await pause(500);
      if (!stale()) this.reveal(pic.focus);
      return true;
    }
    this.reveal(pic.focus);
    ring?.show(pic);
    this.say.textContent = pic.say;
    return true;
  }
  // Scroll the output to the values being drawn.
  reveal(focus) {
    const marked = $$('.hot', this.out), el = marked.find((l) => focus && l.textContent.includes(focus)) || marked[0];
    if (el) this.body.scrollTo({ top: Math.max(0, el.offsetTop - this.out.offsetTop - 21), behavior: still ? 'auto' : 'smooth' });
  }
}

/* ---------- one ring, two stages ---------- */

const ring = createRing({ still });
const root = document.documentElement;
if (ring) root.classList.add('gl');
else $$('.ring-anchor').forEach((a) => a.insertAdjacentHTML('beforeend', '<img class="still" src="/ring-still.webp" width="800" height="800" alt="">'));

const hero = $('.hero'), heroStage = $('.hero-stage'), con = $('#console');
const heroTerm = new Terminal($('.term', hero)), conTerm = new Terminal($('.term', con));
const seen = new Map();
let paused = still, current = 'sleep-periods', conStarted = false;

// The hero plays itself; the pause button and prefers-reduced-motion stop it.
const PLAYLIST = ['sleep', 'heartrate', 'sleep-periods', 'stress', 'vo2max', 'spo2'];
const heroActive = () => seen.get(hero) && !document.hidden && !paused;
let heroI = 0, heroNext = 0;
async function heroStep() {
  heroNext = performance.now() + 1e9;
  await heroTerm.run(PLAYLIST[heroI++ % PLAYLIST.length], seen.get(con) ? null : ring);
  heroNext = performance.now() + 5600;
}
// One pause state for every loop on the page.
const toggles = $$('.motion-toggle');
function setPaused(v) {
  paused = v;
  root.classList.toggle('paused', v);
  toggles.forEach((t) => { t.textContent = v ? 'Play' : 'Pause'; t.setAttribute('aria-label', v ? 'Play animations' : 'Pause animations'); });
  ring?.setVisible(!v && !!(seen.get(hero) || seen.get(con)));
  if (!v && seen.get(hero)) heroNext = Math.min(heroNext, performance.now() + 600);
}
if (still) { toggles.forEach((t) => (t.hidden = true)); heroTerm.run(HERO_FIRST, ring); }
else {
  setTimeout(heroStep, 700);
  heroNext = performance.now() + 1e9;
  setInterval(() => { if (heroActive() && performance.now() > heroNext) heroStep(); }, 400);
  toggles.forEach((t) => t.addEventListener('click', () => setPaused(!paused)));
}

function pick(name, opts) {
  current = name;
  $$('.key').forEach((k) => k.setAttribute('aria-pressed', k.dataset.cmd === name));
  return conTerm.run(name, ring, opts);
}
$$('.key').forEach((k) => k.addEventListener('click', () => {
  conStarted = true;
  if (paused && !still) setPaused(false);
  // On narrow screens the drawing sits above the keys, so bring it into view.
  const r = $('.console-stage').getBoundingClientRect();
  if (r.top < 0 || r.bottom < 200) $('.console-stage').scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  pick(k.dataset.cmd, { quick: true });
}));

const stageOf = new Map([[hero, [hero, $('.ring-anchor', hero)]], [con, [con, $('.ring-anchor', con)]]]);
const io = new IntersectionObserver((entries) => {
  entries.forEach((e) => seen.set(e.target, e.isIntersecting));
  const on = seen.get(con) ? con : seen.get(hero) ? hero : null;
  if (ring && on && !$('.ring-canvas', on)) {
    ring.mount(...stageOf.get(on));
    onScroll();
    if (on === hero && !still) { ring.show({ shape: 'orbit' }); if (heroI) heroNext = performance.now() + 500; }
  }
  ring?.setVisible(!!on && !paused);
  if (on === con && !conStarted) { conStarted = true; pick(current); }
  else if (on === con && still && ring) pick(current);
}, { rootMargin: '-4% 0px' });
io.observe(hero); io.observe(con);

/* ---------- loops elsewhere run only while they are on screen ---------- */

const liveIO = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle('live', e.isIntersecting)));
$$('[data-live]').forEach((el) => liveIO.observe(el));

// The 19-type dial: names step round it, or follow the pointer.
const dial = $('.dial');
if (dial) {
  const arcs = $$('path[data-t]', dial), name = $('.dial-name');
  let i = 0, hold = 0;
  const set = (n) => { arcs.forEach((a, j) => a.classList.toggle('on', j === n)); name.textContent = arcs[n].dataset.t; };
  arcs.forEach((a, j) => a.addEventListener('pointerenter', () => { hold = Date.now() + 2500; i = j; set(j); }));
  if (!still) setInterval(() => { if (dial.closest('.live') && !document.hidden && !paused && Date.now() > hold) set((i = (i + 1) % arcs.length)); }, 1100);
}

// Ciphertext that never settles, because the agent never sees the token.
const cipher = $('.cipher');
if (cipher && !still) {
  const hex = '0123456789abcdef';
  let chars = [...cipher.textContent];
  setInterval(() => {
    if (!cipher.closest('.live') || document.hidden || paused) return;
    for (let n = 0; n < 9; n++) { const j = Math.floor(Math.random() * chars.length); if (hex.includes(chars[j])) chars[j] = hex[Math.floor(Math.random() * 16)]; }
    cipher.textContent = chars.join('');
  }, 90);
}

/* ---------- scroll ---------- */

const nav = $('.nav'), shards = $('.shards'), trace = $('.night-trace');
let queued = false;
function onScroll() {
  queued = false;
  const y = scrollY, vh = innerHeight;
  ring?.setScroll($('.ring-canvas', hero) ? clamp(y / hero.offsetHeight) : 0);
  const mid = 32, dark = $$('[data-night]').some((s) => { const r = s.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; });
  nav.classList.toggle('on-night', dark);
  trace.style.setProperty('--p', clamp(y / Math.max(1, root.scrollHeight - vh)));
  if (shards && !still) { const r = shards.getBoundingClientRect(); shards.style.setProperty('--p', clamp((vh * 0.98 - r.top) / (vh * 0.62))); }
}
addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(onScroll); } }, { passive: true });
addEventListener('resize', onScroll);
onScroll();
