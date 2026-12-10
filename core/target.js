// 목표 숫자 만들기: 규칙, 풀이기, 퍼즐 만들기, 점수. 브라우저(window.Target)와 node(module.exports) 둘 다에서 쓴다.
(function (root) {
  const OPS = ['+', '−', '×', '÷'];
  const LEVELS = [1, 2, 3];
  const LEVEL_LABELS = { 1: '쉬움', 2: '보통', 3: '어려움' };
  // small: tiles drawn from 1..9; big: extra tiles drawn from that list; target: allowed range;
  // minTiles: fewest tiles any solution needs; solutions: allowed range of distinct expression trees reaching the target
  const SPEC = {
    1: { small: 4, big: [], target: [10, 40], use: [2, 3], minTiles: [2, 3], solutions: [6, Infinity], seconds: 60 },
    2: { small: 4, big: [10, 12, 15, 20], bigCount: 1, target: [40, 150], use: [3, 4], minTiles: [3, 3], solutions: [8, 100], seconds: 90 },
    3: { small: 4, big: [11, 13, 14, 16, 17, 19], bigCount: 2, target: [150, 480], use: [4, 5], minTiles: [4, 5], solutions: [1, 300], seconds: 120 },
  };
  const tileCount = level => SPEC[level].small + (SPEC[level].bigCount || 0);
  const RUN_LENGTH = 10;

  // a op b with the larger number first for − and ÷, so the tap order never matters; null when the result is not a positive integer
  function calc(a, o, b) {
    const hi = Math.max(a, b), lo = Math.min(a, b);
    if (o === 0) return a + b;
    if (o === 1) return hi - lo > 0 ? hi - lo : null;
    if (o === 2) return a * b;
    if (o === 3) return lo > 0 && hi % lo === 0 ? hi / lo : null;
    return null;
  }
  const stepText = (a, o, b) => `${Math.max(a, b)} ${OPS[o]} ${Math.min(a, b)} = ${calc(a, o, b)}`;
  const plainText = (a, o, b) => (o === 0 || o === 2 ? `${a} ${OPS[o]} ${b}` : stepText(a, o, b).split(' =')[0]);

  // step = [slot a, op, slot b]: the result lands in slot b and slot a empties
  function applyStep(slots, step) {
    if (!Array.isArray(step) || step.length !== 3) return null;
    const [a, o, b] = step;
    if (!Number.isInteger(a) || !Number.isInteger(b) || !Number.isInteger(o) || a === b) return null;
    if (slots[a] == null || slots[b] == null) return null;
    const v = calc(slots[a], o, slots[b]);
    if (v === null) return null;
    const next = slots.slice();
    next[a] = null;
    next[b] = v;
    return next;
  }

  // replays steps from the start; stops at the first bad step (ok false). made = every value an operation produced
  function replay(puzzle, steps) {
    let slots = puzzle.tiles.slice();
    const made = [];
    const list = Array.isArray(steps) ? steps : [];
    if (list.length > puzzle.tiles.length - 1) return { slots, made, ok: false };
    for (const s of list) {
      const next = applyStep(slots, s);
      if (!next) return { slots, made, ok: false };
      made.push(next[s[2]]);
      slots = next;
    }
    return { slots, made, ok: true };
  }

  // what a list of steps earns: hit when an operation produced the target; closest = nearest produced value (null when nothing made)
  function judge(puzzle, steps) {
    const r = replay(puzzle, steps);
    if (!r.ok || r.made.length === 0) return { ok: r.ok, hit: false, closest: null, distance: null };
    let closest = r.made[0];
    for (const v of r.made) if (Math.abs(v - puzzle.target) < Math.abs(closest - puzzle.target)) closest = v;
    const distance = Math.abs(closest - puzzle.target);
    return { ok: true, hit: distance === 0, closest, distance };
  }

  // the shortest prefix of steps that still reaches the closest value (so a player can send only what counts)
  function bestPrefix(puzzle, steps) {
    const j = judge(puzzle, steps);
    if (j.closest === null) return [];
    const r = replay(puzzle, steps);
    return steps.slice(0, r.made.findIndex(v => Math.abs(v - puzzle.target) === j.distance) + 1);
  }

  // ---- solver: every subset of tiles, every value it can make, how many distinct expression trees make it ----
  // trees are unordered at each node (a + b and b + a are one tree), − and ÷ only bigger-first, so counts match the input rules
  function solve(tiles, target) {
    const n = tiles.length, full = (1 << n) - 1;
    const vals = new Array(full + 1);
    const pop = m => { let c = 0; while (m) { m &= m - 1; c++; } return c; };
    const masks = [];
    for (let m = 1; m <= full; m++) masks.push(m);
    masks.sort((x, y) => pop(x) - pop(y));
    for (const S of masks) {
      const map = new Map();
      if (pop(S) === 1) {
        const i = 31 - Math.clz32(S);
        map.set(tiles[i], { count: 1, how: null });
      } else {
        const low = S & -S;
        // A holds the lowest tile of S, so each unordered split {A, B} is seen once
        for (let A = (S - 1) & S; A > 0; A = (A - 1) & S) {
          if (!(A & low)) continue;
          const B = S ^ A;
          if (!B) continue;
          for (const [va, ea] of vals[A]) {
            for (const [vb, eb] of vals[B]) {
              const c = ea.count * eb.count;
              for (let o = 0; o < 4; o++) {
                const v = calc(va, o, vb);
                if (v === null) continue;
                const e = map.get(v);
                if (e) e.count += c;
                else map.set(v, { count: c, how: [A, B, o, va, vb] });
              }
            }
          }
        }
      }
      vals[S] = map;
    }
    let solutions = 0, minTiles = Infinity, best = 0, shortest = 0;
    for (const S of masks) {
      const e = vals[S].get(target);
      if (!e || pop(S) < 2) continue;
      solutions += e.count;
      if (pop(S) < minTiles) { minTiles = pop(S); best = S; shortest = 0; }
      if (pop(S) === minTiles) shortest += e.count;
    }
    if (!best) return { solutions: 0, shortest: 0, minTiles: null, steps: null };
    // rebuild one shortest solution as slot steps: each subtree's value sits in the slot of its highest tile
    const steps = [];
    const build = (S, v) => {
      if (pop(S) === 1) return 31 - Math.clz32(S);
      const [A, B, o, va, vb] = vals[S].get(v).how;
      const sa = build(A, va), sb = build(B, vb);
      steps.push([sa, o, sb]);
      return sb;
    };
    build(best, target);
    return { solutions, shortest, minTiles, steps };
  }

  // lines like "8 × 6 = 48" for a list of steps
  function describe(puzzle, steps) {
    let slots = puzzle.tiles.slice();
    return (steps || []).map(s => {
      const line = stepText(slots[s[0]], s[1], slots[s[2]]);
      slots = applyStep(slots, s);
      return line;
    });
  }

  // ---- generator: draw tiles, combine a hidden subset at random, keep the result if the solver puts it in this level ----
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pickInt = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

  function drawTiles(level, r) {
    const s = SPEC[level];
    const tiles = [];
    while (tiles.length < s.small) {
      const v = pickInt(r, 1, 9);
      if (tiles.filter(x => x === v).length < 2) tiles.push(v);
    }
    const big = s.big.slice();
    for (let i = 0; i < (s.bigCount || 0); i++) tiles.push(big.splice(Math.floor(r() * big.length), 1)[0]);
    // shuffle so the big tiles are not always last
    for (let i = tiles.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    return tiles;
  }

  // ops weighted towards × and + so targets grow; − and ÷ keep it from being only products
  const OP_WEIGHTS = [3, 2, 4, 1];
  function hiddenTarget(tiles, use, r) {
    const idx = tiles.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    const work = idx.slice(0, use).map(i => tiles[i]);
    while (work.length > 1) {
      const a = work.splice(Math.floor(r() * work.length), 1)[0];
      const k = Math.floor(r() * work.length);
      const b = work[k];
      const options = [0, 1, 2, 3].filter(o => calc(a, o, b) !== null && !(o >= 2 && (a === 1 || b === 1)));
      if (!options.length) return null;
      let total = options.reduce((s, o) => s + OP_WEIGHTS[o], 0), x = r() * total, o = options[0];
      for (const c of options) { x -= OP_WEIGHTS[c]; if (x < 0) { o = c; break; } }
      work[k] = calc(a, o, b);
    }
    return work[0];
  }

  function generate(level, seed) {
    const s = SPEC[level];
    if (!s) throw new Error('unknown level ' + level);
    const r = rng(seed);
    for (let tries = 1; ; tries++) {
      const tiles = drawTiles(level, r);
      const target = hiddenTarget(tiles, pickInt(r, s.use[0], Math.min(s.use[1], tiles.length)), r);
      if (target === null || target < s.target[0] || target > s.target[1] || tiles.includes(target)) continue;
      const m = solve(tiles, target);
      if (m.minTiles < s.minTiles[0] || m.minTiles > s.minTiles[1]) continue;
      if (m.solutions < s.solutions[0] || m.solutions > s.solutions[1]) continue;
      return { level, seed: seed >>> 0, tiles, target, minTiles: m.minTiles, solutions: m.solutions, shortest: m.shortest, tries };
    }
  }

  const randomSeed = () => Math.floor(Math.random() * 4294967296) >>> 0;

  // a puzzle that came over the network: shape only, the solver is not rerun
  function validPuzzle(p) {
    return !!p && LEVELS.includes(p.level) && Array.isArray(p.tiles) && p.tiles.length === tileCount(p.level)
      && p.tiles.every(v => Number.isInteger(v) && v > 0 && v < 1000) && Number.isInteger(p.target) && p.target > 0 && p.target < 100000;
  }

  // ---- scoring ----
  // a miss still earns a little when the nearest made number is close
  function nearPoints(distance) {
    if (distance === null || distance === undefined) return 0;
    if (distance <= 1) return 4;
    if (distance <= 3) return 3;
    if (distance <= 6) return 2;
    if (distance <= 10) return 1;
    return 0;
  }
  const HIT_BASE = 15, SPEED_MAX = 10;
  // solo: a hit earns 15 plus up to 10 for time left; a miss (time out or skip) earns nearPoints
  function soloPoints(puzzle, steps, msLeft) {
    const j = judge(puzzle, steps);
    if (!j.hit) return { points: nearPoints(j.distance), hit: false, closest: j.closest, distance: j.distance, speed: 0 };
    const limit = SPEC[puzzle.level].seconds * 1000;
    const speed = Math.max(0, Math.min(SPEED_MAX, Math.round((SPEED_MAX * msLeft) / limit)));
    return { points: HIT_BASE + speed, hit: true, closest: j.closest, distance: 0, speed };
  }

  const api = {
    OPS, LEVELS, LEVEL_LABELS, SPEC, RUN_LENGTH, HIT_BASE, SPEED_MAX, tileCount, calc, stepText, plainText, applyStep, replay, judge, bestPrefix,
    solve, describe, rng, generate, randomSeed, validPuzzle, nearPoints, soloPoints,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Target = api;
})(typeof window !== 'undefined' ? window : globalThis);
