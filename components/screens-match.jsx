// 멀티플레이 라운드 화면: 시작 전 3초, 푸는 중(다른 사람 상태 실시간), 라운드 결과(풀이와 점수표).
// 시계 처리(라운드 닫기, 다음 라운드)는 방장이 하고, 방장이 조용하면 다른 사람이 잠시 뒤 대신한다(RoomRules.dueTick).
// 푸는 동안 방에는 풀이의 해시만 있고, 라운드가 닫히면 각자 풀이를 공개한다(RoomRules.dueReveal). 공개된 풀이는 모두가 확인한다.
const MT_unverified = (s, revealOver) => s.check === 'bad' || (s.check === 'wait' && revealOver);
const MT_status = (s, raw, live, revealOver) => {
  if (live) return !raw ? '아직' : raw.hit ? '맞힘' : raw.gaveup ? '그만둠' : raw.hash ? '제출함' : '아직';
  if (!s) return '';
  if (MT_unverified(s, revealOver)) return '확인 안 됨';
  if (s.check === 'wait') return '확인 중';
  if (s.hit) return `${s.order}등 · ${((s.at || 0) / 1000).toFixed(1)}초`;
  return s.closest === null ? '못 만듦' : `가까운 수 ${s.closest}`;
};

// hash checks of every revealed solution in the room; ready once each one has an answer
function useVerified(room) {
  const [verified, setVerified] = React.useState({});
  const missing = RoomRules.revealKeys(room).filter(k => !(k in verified));
  React.useEffect(() => {
    if (!missing.length) return undefined;
    let alive = true;
    RoomRules.verifyAll(room, verified).then(v => { if (alive) setVerified(v); }).catch(e => console.error('verify failed:', e));
    return () => { alive = false; };
  }, [missing.join('\n')]);
  return { verified, ready: missing.length === 0 };
}

function useClockDuty(roomId, room, uid) {
  const roomRef = React.useRef(room);
  roomRef.current = room;
  const revealing = React.useRef(false);
  // the reveal goes out as soon as the round closes and again every half second until the room holds it (failures, reconnects)
  const revealDuty = () => {
    const r = roomRef.current;
    if (revealing.current || !RoomRules.dueReveal(r, uid, MP.serverNow())) return;
    revealing.current = true;
    MP.reveal(roomId, uid, r).catch(e => console.error('reveal failed:', e)).finally(() => { revealing.current = false; });
  };
  React.useEffect(() => { revealDuty(); }, [room]);
  React.useEffect(() => {
    let busy = false;
    const t = setInterval(() => {
      revealDuty();
      const r = roomRef.current;
      const due = RoomRules.dueTick(r, uid, MP.serverNow());
      if (!due || busy) return;
      busy = true;
      MP.tick(roomId, uid, due === 'next' ? Target.generate(r.config.level, Target.randomSeed()) : null)
        .catch(e => console.error('tick failed:', e))
        .finally(() => { busy = false; });
    }, 500);
    return () => clearInterval(t);
  }, [roomId, uid]);
}

function MT_Players({ room, rd, userId, live, verified, now }) {
  const uids = RoomRules.present(room).map(([u]) => u);
  const scores = RoomRules.scoreRound(rd, uids, verified);
  const totals = RoomRules.standings(room, { verified });
  const revealOver = rd.revealBy != null && now > rd.revealBy;
  return (
    <div data-players style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 8, padding: '0 12px', fontSize: 12, color: 'var(--ink-mute)' }}>
        <span style={{ flex: 1 }}>{live ? '지금 상황' : '이번 라운드'}</span>
        {!live && <span style={{ width: 34, textAlign: 'right' }}>점수</span>}
        <span style={{ width: 40, textAlign: 'right' }}>합계</span>
      </div>
      {totals.map(t => {
        const s = scores[t.uid];
        const raw = RoomRules.resultOf(rd, t.uid);
        const lit = live ? !!(raw && raw.hit) : !!(s && s.hit);
        const mine = t.uid === userId;
        return (
          <div key={t.uid} data-player={t.uid} style={{
            display: 'flex', alignItems: 'center', gap: 8, minHeight: 40, padding: '4px 12px', borderRadius: 10, boxSizing: 'border-box',
            border: `1px solid ${lit ? 'var(--mark-light)' : 'var(--hairline)'}`, background: mine ? 'var(--paper-warm)' : 'var(--paper)',
          }}>
            {!live && <span style={{ width: 22, flexShrink: 0, fontFamily: 'var(--font-num)', fontWeight: 800, color: t.rank === 1 ? 'var(--accent)' : 'var(--ink-soft)' }}>{t.rank}</span>}
            <span style={{ ...LB_ellipsis, flex: 1, fontSize: 14, fontWeight: mine ? 700 : 500, color: 'var(--ink)' }}>{t.displayName}{mine ? ' (나)' : ''}</span>
            <span style={{ flexShrink: 0, fontSize: 13, fontWeight: 700, color: lit ? 'var(--mark)' : s && !live && MT_unverified(s, revealOver) ? 'var(--danger)' : 'var(--ink-mute)', fontVariantNumeric: 'tabular-nums' }}>{MT_status(s, raw, live, revealOver)}</span>
            {!live && s && <span style={{ flexShrink: 0, width: 34, textAlign: 'right', fontSize: 14, fontWeight: 800, color: 'var(--accent)', fontVariantNumeric: 'tabular-nums' }}>+{s.points}</span>}
            <span style={{ flexShrink: 0, width: 40, textAlign: 'right', fontFamily: 'var(--font-num)', fontWeight: 800, fontSize: 15, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{t.points}</span>
          </div>
        );
      })}
    </div>
  );
}

function MatchScreen({ roomId, room, user, chat, breakpoint, onLeave }) {
  const uid = user.uid;
  const rd = RoomRules.currentRound(room);
  const n = room.round;
  const [mine, setMine] = React.useState({ round: n, steps: [] });
  const [now, setNow] = React.useState(MP.serverNow());
  const sentRef = React.useRef({ round: n, distance: Infinity, steps: null });
  const { isMobile, isShortScreen, isDesktop } = breakpoint || {};
  const compact = isMobile || isShortScreen;
  useClockDuty(roomId, room, uid);
  const { verified } = useVerified(room);

  React.useEffect(() => {
    const t = setInterval(() => setNow(MP.serverNow()), 250);
    return () => clearInterval(t);
  }, []);
  const steps = mine.round === n ? mine.steps : [];
  React.useEffect(() => { if (window.__targetHarness) window.__match = { round: n, steps, phase: !rd ? null : rd.closedAt ? 'review' : now < rd.startAt ? 'ready' : 'play' }; });

  if (!rd || !Target.validPuzzle(rd.puzzle)) {
    return <ScreenPage><p style={{ textAlign: 'center', color: 'var(--ink-mute)' }}>문제를 불러오는 중이에요</p></ScreenPage>;
  }
  const puzzle = rd.puzzle;
  const myRaw = RoomRules.resultOf(rd, uid) || {};
  const done = !!(myRaw.hit || myRaw.gaveup);
  const phase = rd.closedAt ? 'review' : now < rd.startAt ? 'ready' : 'play';
  const mineTotal = (RoomRules.standings(room, { verified }).find(t => t.uid === uid) || { points: 0 }).points;
  const sentSteps = sentRef.current.round === n ? sentRef.current.steps : null;

  const send = list => {
    const j = Target.judge(puzzle, list);
    if (j.distance === null) return;
    if (sentRef.current.round !== n) sentRef.current = { round: n, distance: Infinity, steps: null };
    if (j.distance >= sentRef.current.distance) return;
    const prefix = Target.bestPrefix(puzzle, list);
    sentRef.current.distance = j.distance;
    sentRef.current.steps = prefix;
    MP.submitSteps(roomId, uid, rd, prefix).catch(e => console.error('submit failed:', e));
  };
  const step = s => {
    if (phase !== 'play' || done) return;
    const next = [...steps, s];
    setMine({ round: n, steps: next });
    send(next);
  };
  const giveUp = () => {
    if (!window.confirm('이번 라운드를 그만둘까요? 지금까지 가장 가까운 수로 점수를 받아요.')) return;
    MP.giveUp(roomId, uid).catch(e => console.error('give up failed:', e));
  };
  const leave = () => { if (window.confirm('방에서 나갈까요? 이번 게임 결과에서 빠져요.')) onLeave(); };

  const secLeft = phase === 'review' ? RoomRules.remainingSeconds(rd.nextAt, now) : RoomRules.remainingSeconds(rd.endAt, now);
  const small = { ...LB_smallButton, padding: '0 10px', fontWeight: 700 };
  const top = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
      <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <span data-hud="round" style={{ fontSize: 13, color: 'var(--ink-mute)', whiteSpace: 'nowrap' }}>라운드 {n}/{room.config.rounds} · {levelLabel(room.config.level)}</span>
        <span style={{ fontFamily: 'var(--font-num)', fontWeight: 800, fontSize: 18, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{mineTotal}점</span>
      </div>
      <span style={{ flex: 1 }} />
      {phase === 'play' && <span data-hud="time" style={{ fontFamily: 'var(--font-num)', fontWeight: 800, fontSize: 26, fontVariantNumeric: 'tabular-nums', color: secLeft <= 10 ? 'var(--danger)' : 'var(--ink)' }}>{SR_clock(secLeft)}</span>}
      <span style={{ flex: 1 }} />
      {phase === 'play' && !done && <button style={small} onClick={giveUp}>그만두기</button>}
      <button style={small} onClick={leave}>나가기</button>
    </div>
  );

  let body;
  if (phase === 'ready') {
    body = (
      <div data-phase="ready" style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, minHeight: 280 }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--ink-soft)' }}>라운드 {n} 시작까지</div>
        <div style={{ fontFamily: 'var(--font-num)', fontSize: 'clamp(88px, 28vmin, 140px)', fontWeight: 800, lineHeight: 1, color: 'var(--accent)' }}>{RoomRules.remainingSeconds(rd.startAt, now)}</div>
      </div>
    );
  } else if (phase === 'play') {
    body = (
      <>
        {done ? (
          <>
            <PB_Target target={puzzle.target} compact />
            <div data-waiting style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '12px 16px', borderRadius: 16, background: 'var(--paper)', border: '1px solid var(--hairline)' }}>
              <div style={{ fontSize: 17, fontWeight: 700, color: myRaw.hit ? 'var(--mark)' : 'var(--ink-soft)' }}>
                {myRaw.hit ? '맞혔어요! 다른 사람을 기다려요' : '그만뒀어요. 라운드가 끝나길 기다려요'}
              </div>
              {Target.describe(puzzle, sentSteps || []).map((t, i) => (
                <div key={i} style={{ fontFamily: 'var(--font-num)', fontSize: 16, fontWeight: 700, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{t}</div>
              ))}
            </div>
          </>
        ) : (
          <PuzzleBoard puzzle={puzzle} steps={steps} compact={compact} onStep={step}
            onUndo={() => setMine({ round: n, steps: steps.slice(0, -1) })} onReset={() => setMine({ round: n, steps: [] })} />
        )}
        <MT_Players room={room} rd={rd} userId={uid} live verified={verified} now={now} />
      </>
    );
  } else {
    const myScore = RoomRules.scoreRound(rd, RoomRules.present(room).map(([u]) => u), verified)[uid];
    const myResult = myScore || RoomRules.judgeResult(rd, uid, verified);
    // until my own reveal is checked, show what my last commit makes; the points follow the check
    const unverified = MT_unverified(myResult, rd.revealBy != null && now > rd.revealBy);
    const shown = myResult.check === 'wait' && !unverified && sentSteps ? Target.judge(puzzle, sentSteps) : myResult;
    const last = n >= room.config.rounds;
    body = (
      <div data-phase="review" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <PB_Target target={puzzle.target} compact />
        <OutcomeCard puzzle={puzzle} hit={shown.hit} closest={shown.closest} distance={shown.distance} points={myScore ? myScore.points : 0}
          extra={unverified ? <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--danger)' }}>풀이가 확인 안 됨 · 이번 라운드 0점</div>
            : myResult.check === 'wait' ? <div style={{ fontSize: 14, color: 'var(--ink-mute)' }}>풀이 확인 중</div> : null} />
        <MT_Players room={room} rd={rd} userId={uid} verified={verified} now={now} />
        <div style={{ textAlign: 'center', fontSize: 14, color: 'var(--ink-mute)', fontVariantNumeric: 'tabular-nums' }}>{last ? '최종 결과' : '다음 라운드'}까지 {secLeft}초</div>
        <RoomChat roomId={roomId} userId={uid} displayName={user.name} messages={chat} emptyText="라운드 사이에 이야기 나눠요." style={{ height: 220 }} />
      </div>
    );
  }

  return (
    <div data-screen="match" style={{ position: 'fixed', inset: 0, overflowY: 'auto', background: 'var(--paper-warm)', fontFamily: 'var(--font-body)' }}>
      <div style={{ minHeight: '100%', boxSizing: 'border-box', padding: compact ? '10px 12px 16px' : '20px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: compact ? 8 : 14, maxWidth: isDesktop ? 520 : 480, margin: '0 auto' }}>
        {top}
        {phase === 'play' && (
          <div style={{ height: 6, borderRadius: 3, background: 'var(--paper-dark)', overflow: 'hidden', flexShrink: 0 }}>
            <div style={{ width: `${Math.max(0, Math.min(100, (100 * (rd.endAt - now)) / (rd.endAt - rd.startAt)))}%`, height: '100%', background: secLeft <= 10 ? 'var(--danger)' : 'var(--accent)', transition: 'width 250ms linear' }} />
          </div>
        )}
        {body}
      </div>
    </div>
  );
}

Object.assign(window, { MatchScreen, useClockDuty, useVerified });
