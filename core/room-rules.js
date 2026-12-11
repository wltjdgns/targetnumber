// 방 규칙: 상태 + 동작 -> 다음 상태. 네트워크 쪽(multiplayer.js)은 이 함수를 트랜잭션 안에서 부르기만 한다.
(function (root) {
  const Target = root.Target || (typeof require !== 'undefined' ? require('./target.js') : null);

  const MAX_PLAYERS = 6;
  const ROUND_OPTIONS = [3, 5, 7];
  // mutable so the test pages can shorten waits; the product never changes them
  const TIMING = { startDelayMs: 3000, reviewMs: 8000, revealMs: 6000, graceMs: 4000 };
  const HIT_POINTS = [12, 9, 7, 6, 5, 5];

  const clone = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
  const roundKey = n => 'r' + n;
  const present = room => Object.entries((room && room.players) || {}).filter(([, p]) => p && p.displayName);
  const byJoin = (a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0) || (a[0] < b[0] ? -1 : 1);
  function effectiveHost(room) {
    const list = present(room);
    if (list.some(([uid]) => uid === room.host)) return room.host;
    return list.length ? list.sort(byJoin)[0][0] : null;
  }
  const roundSeconds = room => Target.SPEC[room.config.level].seconds;
  const levelOf = config => (Target.LEVELS.includes(config && config.level) ? config.level : 1);
  const roundsOf = config => (ROUND_OPTIONS.includes(config && config.rounds) ? config.rounds : 5);

  function newRoom({ uid, name, now, level, rounds, isPublic, password, title }) {
    return {
      host: uid, status: 'waiting', config: { level: levelOf({ level }), rounds: roundsOf({ rounds }) },
      isPublic: !!isPublic, password: password || null, title: title || null, createdAt: now, round: 0,
      players: { [uid]: { displayName: name, joinedAt: now, ready: false } },
    };
  }

  function newRound(puzzle, now, seconds, id) {
    const startAt = now + TIMING.startDelayMs;
    return { id, puzzle, startAt, endAt: startAt + seconds * 1000, closedAt: null, nextAt: null, revealBy: null, results: {} };
  }

  const currentRound = room => (room && room.rounds && room.round ? room.rounds[roundKey(room.round)] : null);
  const resultOf = (round, uid) => (round && round.results && round.results[uid]) || null;

  // ---- commit-reveal: during the round a result holds only { hash, at, hit?, gaveup? }; steps and salt arrive after the close ----
  // hash = SHA-256(roundId | uid | JSON steps | salt). Node uses its crypto module, the browser crypto.subtle.
  async function sha256(text) {
    if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') {
      return require('crypto').createHash('sha256').update(text, 'utf8').digest('hex');
    }
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
  }
  function makeSalt() {
    const a = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(a);
    else require('crypto').randomFillSync(a);
    return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
  }
  const seal = (roundId, uid, steps, salt) => sha256(`${roundId}|${uid}|${JSON.stringify(steps)}|${salt}`);
  // what a client sends for its steps: the hash and whether it claims a hit; the salt stays with the client until the reveal
  async function makeCommit(round, uid, steps) {
    const salt = makeSalt();
    return { hash: await seal(round.id, uid, steps, salt), hit: Target.judge(round.puzzle, steps).hit, salt };
  }
  const isHash = h => typeof h === 'string' && /^[0-9a-f]{64}$/.test(h);
  const verifyKey = (round, uid, r) => [round.id, uid, r.hash, JSON.stringify(r.steps), r.salt].join('|');
  function revealed(room) {
    const out = [];
    for (let n = 1; n <= ((room && room.round) || 0); n++) {
      const rd = room.rounds && room.rounds[roundKey(n)];
      for (const [uid, r] of Object.entries((rd && rd.results) || {})) {
        if (r && r.hash && Array.isArray(r.steps) && typeof r.salt === 'string') out.push({ key: verifyKey(rd, uid, r), rd, uid, r });
      }
    }
    return out;
  }
  const revealKeys = room => revealed(room).map(x => x.key);
  // every reveal checked against its commit: { verifyKey: true|false }; known answers are reused
  async function verifyAll(room, known = {}) {
    const out = {};
    for (const { key, rd, uid, r } of revealed(room)) out[key] = key in known ? known[key] : (await seal(rd.id, uid, r.steps, r.salt)) === r.hash;
    return out;
  }

  // check: null (nothing committed), 'wait' (committed but not revealed, or not verified yet; still unrevealed after
  // revealBy means never), 'bad' (hash mismatch, or steps that do not make the claim: a claimed hit that misses or an
  // unclaimed one that hits), 'ok'. Only 'ok' earns anything.
  function judgeResult(round, uid, verified) {
    const r = resultOf(round, uid);
    const out = { hit: false, closest: null, distance: null, gaveup: !!(r && r.gaveup), at: null, check: r && r.hash ? 'wait' : null };
    if (!out.check) return out;
    const v = Array.isArray(r.steps) && verified ? verified[verifyKey(round, uid, r)] : undefined;
    if (v === undefined) return out;
    const j = Target.judge(round.puzzle, r.steps);
    if (!v || !j.ok || j.closest === null || j.hit !== !!r.hit) return { ...out, check: 'bad' };
    return { ...out, check: 'ok', hit: j.hit, closest: j.closest, distance: j.distance, at: Number.isFinite(r.at) ? r.at : null };
  }
  // the clock only needs the claims made in the clear
  const isDone = r => !!(r && (r.hit || r.gaveup));

  // per player points for one round: hits ranked by commit time, misses by how close they got; unverified commits earn 0
  function scoreRound(round, uids, verified) {
    const out = {};
    if (!round || !Target.validPuzzle(round.puzzle)) return out;
    for (const uid of uids) out[uid] = { ...judgeResult(round, uid, verified), points: 0, order: null };
    const hits = uids.filter(u => out[u].hit).sort((a, b) => (out[a].at ?? Infinity) - (out[b].at ?? Infinity) || (a < b ? -1 : 1));
    hits.forEach((u, i) => { out[u].points = HIT_POINTS[Math.min(i, HIT_POINTS.length - 1)]; out[u].order = i + 1; });
    for (const u of uids) if (!out[u].hit) out[u].points = Target.nearPoints(out[u].distance);
    return out;
  }

  // totals over closed rounds (and the open one when live), ranked: points, then hits, then total hit time
  function standings(room, { live = false, verified } = {}) {
    const list = present(room).sort(byJoin);
    const uids = list.map(([u]) => u);
    const rows = Object.fromEntries(list.map(([u, p]) => [u, { uid: u, displayName: p.displayName, points: 0, hits: 0, hitMs: 0, rounds: [] }]));
    for (let n = 1; n <= (room.round || 0); n++) {
      const rd = room.rounds && room.rounds[roundKey(n)];
      if (!rd || (!rd.closedAt && !live)) continue;
      const sc = scoreRound(rd, uids, verified);
      for (const u of uids) {
        const s = sc[u];
        if (!s) continue;
        rows[u].points += s.points;
        rows[u].rounds.push(s);
        if (s.hit) { rows[u].hits += 1; rows[u].hitMs += s.at || 0; }
      }
    }
    const ranked = Object.values(rows).sort((a, b) => b.points - a.points || b.hits - a.hits || a.hitMs - b.hitMs || (a.uid < b.uid ? -1 : 1));
    let rank = 0;
    return ranked.map((r, i) => {
      const prev = ranked[i - 1];
      if (!prev || prev.points !== r.points || prev.hits !== r.hits || prev.hitMs !== r.hitMs) rank = i + 1;
      return { ...r, rank };
    });
  }

  // what the clock asks for now: close the open round, or move on after the review; non-hosts step in after a grace period
  function dueTick(room, uid, now) {
    if (!room || room.status !== 'playing') return null;
    const rd = currentRound(room);
    if (!rd) return null;
    const host = effectiveHost(room) === uid;
    const grace = host ? 0 : TIMING.graceMs;
    if (!rd.closedAt) {
      const uids = present(room).map(([u]) => u);
      const allDone = uids.length > 0 && now >= rd.startAt && uids.every(u => isDone(resultOf(rd, u)));
      if ((allDone && host) || now >= rd.endAt + grace) return 'close';
      return null;
    }
    if (now >= rd.nextAt + grace) return room.round >= room.config.rounds ? 'finish' : 'next';
    return null;
  }

  // the reveal this client still owes: the current round is closed, its window open, its commit not yet opened
  function dueReveal(room, uid, now) {
    const rd = currentRound(room);
    const r = resultOf(rd, uid);
    return !!(rd && rd.closedAt && r && r.hash && !r.steps && now <= rd.revealBy);
  }

  const fail = error => ({ room: null, error });

  // returns { room } (null room = delete it), { error } for a refusal, or { same: true } when nothing changes
  function reduce(prev, action) {
    const a = action || {};
    if (!prev) return a.type === 'create' ? { room: newRoom(a) } : fail('없는 방이에요.');
    const room = clone(prev);
    room.players = room.players || {};
    const me = room.players[a.uid];
    const isHost = effectiveHost(room) === a.uid;
    const same = { same: true };

    switch (a.type) {
      case 'join': {
        if (!present(room).length) return fail('없는 방이에요.');
        if (me && me.displayName) return same;
        if (room.status !== 'waiting') return fail('벌써 시작한 방이에요.');
        if (room.password && room.password !== a.password) return { error: a.password ? '비밀번호가 달라요.' : '비밀번호가 필요해요.', code: 'password' };
        if (present(room).length >= MAX_PLAYERS) return fail('방이 꽉 찼어요.');
        room.players[a.uid] = { displayName: a.name, joinedAt: a.now, ready: false };
        if (room.kicked) delete room.kicked[a.uid];
        return { room };
      }
      case 'leave':
      case 'settle': {
        if (a.type === 'leave') delete room.players[a.uid];
        for (const [u, p] of Object.entries(room.players)) if (!p || !p.displayName) delete room.players[u];
        if (!present(room).length) return { room: null };
        const host = effectiveHost(room);
        if (a.type === 'settle' && host === room.host) return same;
        room.host = host;
        return { room };
      }
      case 'ready': {
        if (!me || room.status !== 'waiting') return same;
        me.ready = !!a.ready;
        return { room };
      }
      case 'kick': {
        if (!isHost || a.target === a.uid || !room.players[a.target]) return same;
        delete room.players[a.target];
        room.kicked = { ...(room.kicked || {}), [a.target]: true };
        return { room };
      }
      case 'start': {
        if (!isHost || room.status !== 'waiting') return same;
        const list = present(room);
        if (list.length < 2) return fail('두 명부터 할 수 있어요.');
        if (!list.every(([u, p]) => u === a.uid || p.ready)) return fail('모두 준비하기를 기다려요.');
        if (!Target.validPuzzle(a.puzzle) || a.puzzle.level !== room.config.level) return fail('퍼즐을 만들지 못했어요.');
        room.host = a.uid;
        room.status = 'playing';
        room.round = 1;
        room.gameAt = a.now;
        room.rounds = { r1: newRound(a.puzzle, a.now, roundSeconds(room), a.now + '-1') };
        return { room };
      }
      case 'submit':
      case 'giveup': {
        const rd = currentRound(room);
        if (!me || room.status !== 'playing' || !rd || rd.closedAt || a.now < rd.startAt || a.now > rd.endAt + TIMING.graceMs) return same;
        const old = resultOf(rd, a.uid) || {};
        if (old.hit) return same;
        let next;
        if (a.type === 'giveup') next = { ...old, gaveup: true };
        else {
          // only a commitment goes in: the latest one replaces the earlier, and its time is the one that ranks
          if (!isHash(a.hash) || a.roundId !== rd.id) return same;
          next = { hash: a.hash, at: Math.max(0, a.now - rd.startAt) };
          if (a.hit === true) next.hit = true;
          if (old.gaveup) next.gaveup = true;
        }
        rd.results = { ...(rd.results || {}), [a.uid]: next };
        return { room };
      }
      case 'reveal': {
        const rd = room.rounds && room.rounds[roundKey(a.round)];
        const old = resultOf(rd, a.uid);
        if (!me || !rd || !rd.closedAt || a.now > rd.revealBy || !old || !old.hash || old.steps) return same;
        if (!Array.isArray(a.steps) || a.steps.length > rd.puzzle.tiles.length - 1 || typeof a.salt !== 'string' || a.salt.length > 64) return same;
        rd.results[a.uid] = { ...old, steps: a.steps, salt: a.salt };
        return { room };
      }
      case 'tick': {
        const due = dueTick(room, a.uid, a.now);
        const rd = currentRound(room);
        if (due === 'close') {
          rd.closedAt = a.now;
          rd.nextAt = a.now + TIMING.reviewMs;
          rd.revealBy = a.now + Math.min(TIMING.revealMs, TIMING.reviewMs);
          return { room };
        }
        if (due === 'finish') {
          room.status = 'finished';
          return { room };
        }
        if (due === 'next') {
          if (!Target.validPuzzle(a.puzzle) || a.puzzle.level !== room.config.level) return same;
          room.round += 1;
          room.rounds[roundKey(room.round)] = newRound(a.puzzle, a.now, roundSeconds(room), room.gameAt + '-' + room.round);
          return { room };
        }
        return same;
      }
      case 'rematch': {
        if (!isHost || room.status !== 'finished') return same;
        room.status = 'waiting';
        room.round = 0;
        room.rounds = null;
        room.host = a.uid;
        for (const [, p] of present(room)) p.ready = false;
        return { room };
      }
      default:
        return same;
    }
  }

  function remainingSeconds(at, now) {
    if (at == null) return null;
    return Math.max(0, Math.ceil((at - now) / 1000));
  }

  const api = {
    MAX_PLAYERS, ROUND_OPTIONS, TIMING, HIT_POINTS, roundKey, present, effectiveHost, currentRound, resultOf, judgeResult, isDone,
    scoreRound, standings, dueTick, dueReveal, reduce, remainingSeconds, newRoom,
    sha256, makeSalt, seal, makeCommit, verifyKey, revealKeys, verifyAll,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RoomRules = api;
})(typeof window !== 'undefined' ? window : globalThis);
