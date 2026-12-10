// 싱글플레이 한 판: 문제 10개, 문제마다 제한 시간. 끝난 문제마다 점수와 가장 짧은 풀이를 보여준다.
const SR_clock = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const SR_small = {
  minHeight: 44, padding: '0 14px', borderRadius: 12, border: '1px solid var(--hairline)', background: 'var(--paper-warm)', color: 'var(--ink)',
  fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 14, cursor: 'pointer', touchAction: 'manipulation', flexShrink: 0,
};

// the "how it went" card under the target after a puzzle ends (solo and room rounds use it)
function OutcomeCard({ puzzle, hit, closest, distance, points, extra, children }) {
  const title = hit ? '맞혔어요' : closest === null ? '못 만들었어요' : `가장 가까운 수 ${closest}`;
  return (
    <div data-outcome style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center', padding: '14px 16px', borderRadius: 16, background: 'var(--paper)', border: '1px solid var(--hairline)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
        <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 22, color: hit ? 'var(--mark)' : 'var(--ink)' }}>{title}</span>
        <span data-points style={{ fontFamily: 'var(--font-num)', fontWeight: 800, fontSize: 22, color: 'var(--accent)', fontVariantNumeric: 'tabular-nums' }}>+{points}</span>
      </div>
      {!hit && distance !== null && <div style={{ fontSize: 14, color: 'var(--ink-mute)' }}>목표와 {distance} 차이</div>}
      {extra}
      <SolutionLines puzzle={puzzle} />
      {children}
    </div>
  );
}

function SoloRun({ level, breakpoint, onFinish, onQuit }) {
  const [runSeed] = React.useState(() => Target.randomSeed());
  const [index, setIndex] = React.useState(0);
  const [steps, setSteps] = React.useState([]);
  const [startedAt, setStartedAt] = React.useState(() => Date.now());
  const [ended, setEnded] = React.useState(null); // { points, hit, closest, distance, speed, ms }
  const [results, setResults] = React.useState([]);
  const [now, setNow] = React.useState(Date.now());
  const puzzle = React.useMemo(() => Target.generate(level, (runSeed + index * 7919) >>> 0), [level, runSeed, index]);
  const limitMs = Target.SPEC[level].seconds * 1000;
  const left = Math.max(0, limitMs - (now - startedAt));
  const { isMobile, isShortScreen } = breakpoint || {};
  const compact = isMobile || isShortScreen;
  const score = results.reduce((s, r) => s + r.points, 0);

  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);
  React.useEffect(() => { if (window.__targetHarness) window.__solo = { puzzle, steps, ended, index, results }; });

  const end = React.useCallback((list, at) => {
    const msLeft = Math.max(0, limitMs - (at - startedAt));
    const r = { ...Target.soloPoints(puzzle, list, msLeft), ms: Math.min(limitMs, at - startedAt) };
    setEnded(r);
    setResults(rs => [...rs, { ...r, target: puzzle.target }]);
  }, [puzzle, startedAt, limitMs]);

  React.useEffect(() => { if (!ended && left === 0) end(steps, startedAt + limitMs); }, [left, ended]);

  const step = s => {
    if (ended) return;
    const next = [...steps, s];
    setSteps(next);
    if (Target.judge(puzzle, next).hit) end(next, Date.now());
  };
  const skip = () => { if (!ended) end(steps, Date.now()); };
  const nextPuzzle = () => {
    if (index + 1 >= Target.RUN_LENGTH) {
      onFinish({ level, score, results, time: Math.round(results.reduce((s, r) => s + r.ms, 0) / 1000) });
      return;
    }
    setIndex(i => i + 1);
    setSteps([]);
    setEnded(null);
    setStartedAt(Date.now());
    setNow(Date.now());
  };
  const quit = () => { if (window.confirm('그만 나갈까요? 이번 판 점수는 남지 않아요.')) onQuit(); };

  const secLeft = Math.ceil(left / 1000);
  const last = index + 1 >= Target.RUN_LENGTH;
  return (
    <div data-screen="solo" style={{ position: 'fixed', inset: 0, overflowY: 'auto', background: 'var(--paper-warm)', fontFamily: 'var(--font-body)' }}>
      <div style={{ minHeight: '100%', boxSizing: 'border-box', padding: compact ? '10px 12px 16px' : '20px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: compact ? 8 : 14, maxWidth: 480, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <span data-hud="index" style={{ fontSize: 13, color: 'var(--ink-mute)', whiteSpace: 'nowrap' }}>{levelLabel(level)} · {index + 1}/{Target.RUN_LENGTH}</span>
            <span data-hud="score" style={{ fontFamily: 'var(--font-num)', fontWeight: 800, fontSize: 18, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{score}점</span>
          </div>
          <span style={{ flex: 1 }} />
          <span data-hud="time" style={{ fontFamily: 'var(--font-num)', fontWeight: 800, fontSize: compact ? 24 : 28, fontVariantNumeric: 'tabular-nums', color: !ended && secLeft <= 10 ? 'var(--danger)' : 'var(--ink)' }}>{SR_clock(ended ? Math.ceil((limitMs - ended.ms) / 1000) : secLeft)}</span>
          <span style={{ flex: 1 }} />
          {!ended && <button style={SR_small} onClick={skip}>넘기기</button>}
          <button style={SR_small} onClick={quit}>나가기</button>
        </div>
        <div style={{ height: 6, borderRadius: 3, background: 'var(--paper-dark)', overflow: 'hidden', flexShrink: 0 }}>
          <div style={{ width: `${(100 * (ended ? limitMs - ended.ms : left)) / limitMs}%`, height: '100%', background: secLeft <= 10 && !ended ? 'var(--danger)' : 'var(--accent)', transition: 'width 200ms linear' }} />
        </div>
        {ended ? (
          <>
            <PB_Target target={puzzle.target} compact={compact} />
            <OutcomeCard puzzle={puzzle} {...ended}
              extra={ended.hit && <div style={{ fontSize: 14, color: 'var(--ink-mute)' }}>기본 {Target.HIT_BASE} + 빠르기 {ended.speed}</div>}>
              {steps.length > 0 && !ended.hit && <div style={{ fontSize: 13, color: 'var(--ink-mute)', textAlign: 'center' }}>내 계산: {Target.describe(puzzle, steps).join(', ')}</div>}
            </OutcomeCard>
            <PrimaryButton onClick={nextPuzzle}>{last ? '결과 보기' : '다음 문제'}</PrimaryButton>
          </>
        ) : (
          <PuzzleBoard puzzle={puzzle} steps={steps} compact={compact} onStep={step}
            onUndo={() => setSteps(s => s.slice(0, -1))} onReset={() => setSteps([])} />
        )}
      </div>
    </div>
  );
}

Object.assign(window, { SoloRun, OutcomeCard, SR_clock });
