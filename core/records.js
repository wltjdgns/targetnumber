// 기록: 난이도별(최고 점수, 판수, 맞힌 문제, 플레이 시간), 멀티(판수, 1등), 최근 20판. Firestore users/{uid}.targetnumberRecords 하나에 담는다.
(function (root) {
  const RECENT_CAP = 20;
  const num = v => (Number.isFinite(v) && v > 0 ? v : 0);

  function normalize(rec) {
    const r = rec && typeof rec === 'object' ? rec : {};
    const levels = {};
    for (const [k, v] of Object.entries(r.levels || {})) {
      if (!v || typeof v !== 'object') continue;
      levels[k] = { bestScore: num(v.bestScore), runs: num(v.runs), solved: num(v.solved), totalTime: num(v.totalTime) };
    }
    const m = r.multi || {};
    return { levels, multi: { games: num(m.games), wins: num(m.wins) }, recent: Array.isArray(r.recent) ? r.recent.slice(0, RECENT_CAP) : [] };
  }

  const push = (list, entry) => [entry, ...list].slice(0, RECENT_CAP);

  // one finished solo run: score, puzzles hit exactly, seconds played
  function addSolo(rec, { level, score, solved, count, time, at }) {
    const r = normalize(rec);
    const prev = r.levels[level] || { bestScore: 0, runs: 0, solved: 0, totalTime: 0 };
    r.levels[level] = { bestScore: Math.max(prev.bestScore, num(score)), runs: prev.runs + 1, solved: prev.solved + num(solved), totalTime: prev.totalTime + num(time) };
    r.recent = push(r.recent, { at, mode: 'solo', level, score: num(score), solved: num(solved), count: num(count) });
    return r;
  }

  // one finished room game: my points, my rank among how many, rounds hit exactly
  function addMulti(rec, { level, score, rank, players, solved, count, time, at }) {
    const r = normalize(rec);
    const prev = r.levels[level] || { bestScore: 0, runs: 0, solved: 0, totalTime: 0 };
    r.levels[level] = { ...prev, solved: prev.solved + num(solved), totalTime: prev.totalTime + num(time) };
    r.multi = { games: r.multi.games + 1, wins: r.multi.wins + (rank === 1 ? 1 : 0) };
    r.recent = push(r.recent, { at, mode: 'multi', level, score: num(score), solved: num(solved), count: num(count), rank, players });
    return r;
  }

  function totals(rec) {
    const r = normalize(rec);
    const lv = Object.values(r.levels);
    return {
      runs: lv.reduce((s, x) => s + x.runs, 0), solved: lv.reduce((s, x) => s + x.solved, 0),
      time: lv.reduce((s, x) => s + x.totalTime, 0), games: r.multi.games, wins: r.multi.wins,
    };
  }

  const api = { RECENT_CAP, normalize, addSolo, addMulti, totals };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GameRecords = api;
})(typeof window !== 'undefined' ? window : globalThis);
