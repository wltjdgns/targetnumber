// 목표 숫자와 타일, 연산 버튼. 타일 → 연산 → 타일 순서로 눌러 두 타일을 합친다. 단계 목록(steps)은 부모가 가진다.
const PB_OP_KEYS = { '+': 0, '-': 1, '*': 2, x: 2, X: 2, '/': 3 };
const PB_REFUSE = { 1: '같은 수끼리는 뺄 수 없어요(0이 돼요)', 3: '나누어떨어지지 않아요' };

function PB_Target({ target, compact }) {
  return (
    <div data-target={target} style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, flexShrink: 0,
      padding: compact ? '6px 16px' : '10px 16px', borderRadius: 16, background: 'var(--target-bg)', border: '2px solid var(--accent)',
    }}>
      <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink-soft)' }}>목표</span>
      <span style={{ fontFamily: 'var(--font-num)', fontWeight: 800, fontSize: compact ? 44 : 56, lineHeight: 1.1, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{target}</span>
    </div>
  );
}

function PuzzleBoard({ puzzle, steps, onStep, onUndo, onReset, disabled = false, compact = false, done = false }) {
  const [sel, setSel] = React.useState(null);
  const [op, setOp] = React.useState(null);
  const [note, setNote] = React.useState(null);
  const { slots, made } = React.useMemo(() => Target.replay(puzzle, steps), [puzzle, steps]);
  const madeSlots = React.useMemo(() => {
    const set = new Set();
    for (const s of steps) { set.delete(s[0]); set.add(s[2]); }
    return set;
  }, [steps]);
  const lastSlot = steps.length ? steps[steps.length - 1][2] : null;
  const lines = React.useMemo(() => Target.describe(puzzle, steps), [puzzle, steps]);
  const live = slots.filter(v => v != null).length;

  React.useEffect(() => { setSel(null); setOp(null); }, [steps.length]);
  React.useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 1800);
    return () => clearTimeout(t);
  }, [note]);

  const stateRef = React.useRef();
  stateRef.current = { sel, op, slots, disabled, steps };

  const tapTile = React.useCallback(i => {
    const { sel, op, slots, disabled } = stateRef.current;
    if (disabled || slots[i] == null) return;
    if (sel === null || sel === i) { setSel(sel === i ? null : i); setOp(null); return; }
    if (op === null) { setSel(i); return; }
    const v = Target.calc(slots[sel], op, slots[i]);
    if (v === null) { setNote({ text: PB_REFUSE[op] || '그 계산은 안 돼요', at: Date.now() }); setOp(null); return; }
    onStep([sel, op, i]);
  }, [onStep]);

  const tapOp = React.useCallback(o => {
    const { sel, op, disabled } = stateRef.current;
    if (disabled) return;
    if (sel === null) { setNote({ text: '먼저 숫자를 하나 골라요', at: Date.now() }); return; }
    setOp(op === o ? null : o);
  }, []);

  const undo = React.useCallback(() => {
    const { disabled, steps } = stateRef.current;
    if (disabled || !steps.length) return;
    onUndo();
  }, [onUndo]);

  React.useEffect(() => {
    const onKey = e => {
      if (BP_isTyping(document.activeElement)) return;
      const { slots } = stateRef.current;
      if (/^[1-6]$/.test(e.key) && Number(e.key) <= slots.length) { tapTile(Number(e.key) - 1); e.preventDefault(); }
      else if (e.key in PB_OP_KEYS) { tapOp(PB_OP_KEYS[e.key]); e.preventDefault(); }
      else if (e.key === 'Backspace' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z')) { undo(); e.preventDefault(); }
      else if (e.key === 'Escape') { setSel(null); setOp(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tapTile, tapOp, undo]);

  const n = slots.length;
  const cols = n <= 4 ? 2 : 3;
  const tileH = compact ? 64 : 76;
  const hint = disabled ? '' : sel === null ? '숫자를 하나 골라요' : op === null ? '연산을 골라요' : `${slots[sel]} ${Target.OPS[op]} ?  다른 숫자를 골라요`;

  return (
    <div data-board style={{ display: 'flex', flexDirection: 'column', gap: compact ? 8 : 12, width: '100%', maxWidth: 440, margin: '0 auto', fontFamily: 'var(--font-body)' }}>
      <PB_Target target={puzzle.target} compact={compact} />
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 10 }}>
        {slots.map((v, i) => {
          const picked = sel === i;
          const isMade = madeSlots.has(i);
          const hit = v === puzzle.target && isMade;
          return (
            <button data-slot={i} disabled={v == null || disabled} onClick={() => tapTile(i)} aria-label={v == null ? '빈 자리' : `숫자 ${v}`} style={{
              height: tileH, minWidth: 0, borderRadius: 14, cursor: v == null || disabled ? 'default' : 'pointer', touchAction: 'manipulation', userSelect: 'none',
              fontFamily: 'var(--font-num)', fontWeight: 800, fontSize: compact ? 30 : 34, fontVariantNumeric: 'tabular-nums',
              border: v == null ? '2px dashed var(--hairline)' : `2px solid ${picked || hit ? 'var(--accent)' : isMade ? 'var(--mark-light)' : 'var(--hairline)'}`,
              boxShadow: v == null || picked ? 'none' : '0 4px 0 var(--tile-edge)',
              background: v == null ? 'transparent' : picked ? 'var(--accent)' : isMade ? 'var(--made)' : 'var(--tile)',
              color: picked ? 'var(--paper)' : isMade ? 'var(--made-ink)' : 'var(--ink)',
              transform: picked ? 'translateY(3px)' : 'none',
              animation: i === lastSlot && v != null ? 'tn-pop 220ms ease-out' : 'none',
            }} key={i + ':' + (i === lastSlot ? steps.length : 0)}>{v == null ? '' : v}</button>
          );
        })}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
        {Target.OPS.map((sym, o) => (
          <button key={o} data-op={o} onClick={() => tapOp(o)} disabled={disabled} aria-label={['더하기', '빼기', '곱하기', '나누기'][o]} style={{
            height: compact ? 52 : 60, borderRadius: 30, cursor: disabled ? 'default' : 'pointer', touchAction: 'manipulation', userSelect: 'none',
            fontFamily: 'var(--font-num)', fontSize: 30, fontWeight: 700, lineHeight: 1,
            border: `2px solid ${op === o ? 'var(--accent)' : 'var(--hairline)'}`,
            background: op === o ? 'var(--accent)' : 'var(--paper)', color: op === o ? 'var(--paper)' : 'var(--ink)',
            opacity: disabled ? 0.5 : 1,
          }}>{sym}</button>
        ))}
      </div>
      <div data-note style={{ minHeight: 22, textAlign: 'center', fontSize: 15, fontWeight: note ? 700 : 500, color: note ? 'var(--danger)' : 'var(--ink-mute)', animation: note ? 'tn-shake 240ms' : 'none' }} key={note ? note.at : 'hint'}>
        {note ? note.text : done ? '' : hint}
      </div>
      <div style={{ display: 'flex', gap: 10 }}>
        <button data-action="undo" onClick={undo} disabled={disabled || !steps.length} style={{ ...PB_tool, opacity: disabled || !steps.length ? 0.5 : 1 }}>되돌리기</button>
        <button data-action="reset" onClick={() => !disabled && steps.length && onReset()} disabled={disabled || !steps.length} style={{ ...PB_tool, opacity: disabled || !steps.length ? 0.5 : 1 }}>처음부터</button>
      </div>
      {lines.length > 0 && (
        <div data-lines style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
          {lines.map((t, i) => <span key={i} style={{ padding: '3px 10px', borderRadius: 999, background: 'var(--paper-dark)', color: 'var(--ink-soft)', fontSize: 14, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{t}</span>)}
        </div>
      )}
      {live === 1 && !done && !disabled && made.length > 0 && !made.includes(puzzle.target) && (
        <div style={{ textAlign: 'center', fontSize: 14, color: 'var(--ink-mute)' }}>숫자가 하나 남았어요. 되돌려서 다른 길을 찾아봐요.</div>
      )}
    </div>
  );
}

const PB_tool = {
  flex: 1, minHeight: 44, borderRadius: 12, border: '1px solid var(--hairline)', background: 'var(--paper-warm)', color: 'var(--ink)',
  fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 15, cursor: 'pointer', touchAction: 'manipulation',
};

// one shortest solution as lines, for the end of a puzzle
function SolutionLines({ puzzle, label = '가장 짧은 풀이' }) {
  const lines = React.useMemo(() => Target.describe(puzzle, Target.solve(puzzle.tiles, puzzle.target).steps), [puzzle]);
  return (
    <div data-solution style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-mute)' }}>{label}</div>
      {lines.map((t, i) => <div key={i} style={{ fontFamily: 'var(--font-num)', fontSize: 18, fontWeight: 700, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{t}</div>)}
    </div>
  );
}

Object.assign(window, { PuzzleBoard, SolutionLines, PB_Target });
