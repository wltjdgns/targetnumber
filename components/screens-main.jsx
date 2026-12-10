const LEVEL_OPTIONS = Target.LEVELS.map(l => [l, Target.LEVEL_LABELS[l], `숫자 ${Target.tileCount(l)}개`]);
const DEFAULT_LEVEL = 1;
const levelLabel = l => Target.LEVEL_LABELS[l] || Target.LEVEL_LABELS[DEFAULT_LEVEL];

// the rule in one picture: two tiles joined by an operation make the target
function HowToPicture() {
  const tile = (x, v, fill, ink, stroke) => (
    <g>
      <rect x={x} y={14} width={44} height={44} rx={10} fill={fill} stroke={stroke} strokeWidth={2} />
      <text x={x + 22} y={36} dy="0.36em" textAnchor="middle" fontSize={22} fontWeight={800} fontFamily="var(--font-num)" fill={ink}>{v}</text>
    </g>
  );
  const sym = (x, t) => <text x={x} y={36} dy="0.36em" textAnchor="middle" fontSize={22} fontWeight={700} fontFamily="var(--font-num)" fill="var(--ink-soft)">{t}</text>;
  return (
    <svg data-howto-picture viewBox="0 0 236 72" width={236} height={72} aria-hidden="true" style={{ display: 'block', margin: '0 auto' }}>
      {tile(4, 6, 'var(--tile)', 'var(--ink)', 'var(--hairline)')}
      {sym(66, '×')}
      {tile(84, 4, 'var(--tile)', 'var(--ink)', 'var(--hairline)')}
      {sym(146, '=')}
      {tile(166, 24, 'var(--made)', 'var(--made-ink)', 'var(--accent)')}
      <text x={188} y={8} dy="0.36em" textAnchor="middle" fontSize={11} fontWeight={700} fontFamily="var(--font-body)" fill="var(--accent)">목표</text>
    </svg>
  );
}

function PrimaryButton({ children, variant = 'primary', disabled = false, onClick }) {
  const styles = {
    primary: { bg: 'var(--accent)', color: 'var(--paper)', border: 'var(--accent)' },
    secondary: { bg: 'var(--paper)', color: 'var(--ink)', border: 'var(--hairline)' },
    ghost: { bg: 'transparent', color: 'var(--ink-soft)', border: 'var(--hairline)' },
  };
  const s = styles[variant] || styles.primary;
  return (
    <button disabled={disabled} onClick={onClick} style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      padding: '12px 14px', fontFamily: 'var(--font-body)', fontSize: 16, fontWeight: 600,
      background: s.bg, color: s.color, border: `1px solid ${s.border}`,
      borderRadius: 12, cursor: disabled ? 'not-allowed' : 'pointer',
      opacity: disabled ? 0.5 : 1, minHeight: 48, width: '100%', boxSizing: 'border-box',
    }}>
      {children}
    </button>
  );
}

function ScreenPage({ width = 360, children }) {
  return (
    <div style={{
      minHeight: '100dvh', display: 'flex', flexDirection: 'column', padding: 16, boxSizing: 'border-box',
      background: 'var(--paper-warm)', fontFamily: 'var(--font-body)',
    }}>
      <div style={{ margin: 'auto', width: `min(${width}px, 100%)`, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {children}
      </div>
    </div>
  );
}

const MS_input = {
  padding: 12, minHeight: 48, borderRadius: 12, border: '1px solid var(--hairline)', fontSize: 16,
  fontFamily: 'inherit', textAlign: 'center', background: 'var(--paper)', color: 'var(--ink)', boxSizing: 'border-box', width: '100%',
};
const MS_note = { fontSize: 14, color: 'var(--ink-mute)', textAlign: 'center', margin: 0 };

function useCoins() {
  const [coins, setCoins] = React.useState(Coins.balance());
  React.useEffect(() => Coins.subscribe(setCoins), []);
  return coins;
}

function CoinPill() {
  const coins = useCoins();
  return (
    <span data-coins style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0, padding: '3px 8px', borderRadius: 999,
      border: '1px solid var(--hairline)', background: 'var(--paper)', color: 'var(--ink)',
      fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 14, lineHeight: '20px', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap',
    }}>
      <span style={{ width: 12, height: 12, borderRadius: '50%', background: 'var(--coin)', flexShrink: 0 }} />
      코인 {coins}
    </span>
  );
}

// Coins.lastError() belongs to the operation whose promise just resolved, so read it in the first then
const coinStatus = p => p.then(value => ({ value, ok: !Coins.lastError() }));
const CN_grants = {};
function grantCoins(key, label, run) {
  const g = CN_grants[key] || (CN_grants[key] = { lines: [], error: false, seen: {}, chain: Promise.resolve() });
  if (label && !g.seen[label]) {
    g.seen[label] = true;
    g.chain = g.chain.then(async () => {
      const { value, ok } = await run();
      if (!ok) g.error = true;
      else if (value > 0) g.lines.push([label, value]);
    });
  }
  return g.chain.then(() => ({ lines: [...g.lines], error: g.error }));
}
const earnCoins = (amount, reason) => () => coinStatus(Coins.earn(amount, reason)).then(r => ({ ok: r.ok, value: amount }));
const claimDailyCoins = () => coinStatus(Coins.claimDaily());

function MS_Title() {
  return (
    <div style={{ textAlign: 'center', marginBottom: 16 }}>
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--ink)', margin: 0 }}>목표 숫자 만들기</h1>
      <p style={{ ...MS_note, marginTop: 6 }}>중간 광고 없이 혼자, 친구와 같이</p>
    </div>
  );
}

function MS_NicknameSetup({ user, onNickname, onLogout }) {
  const [name, setName] = React.useState('');
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setError('닉네임을 적어 주세요.');
    setBusy(true);
    let saved = false;
    try {
      if (!(await window.checkNicknameAvailable(trimmed, user.uid))) return setError('누가 벌써 쓰는 닉네임이에요.');
      saved = await window.saveGameNickname(user.uid, trimmed);
      if (!saved) setError('닉네임을 저장하지 못했어요.');
    } finally {
      setBusy(false);
    }
    if (saved) onNickname(trimmed);
  };

  return (
    <ScreenPage>
      <MS_Title />
      <p style={MS_note}>같이 풀 때 보일 닉네임을 정해 주세요.</p>
      <input autoFocus value={name} maxLength={12} placeholder="닉네임 (12자까지)"
        onChange={e => { setName(e.target.value); setError(''); }}
        onKeyDown={e => { if (e.key === 'Enter') submit(); }} style={MS_input} />
      {error && <p style={{ ...MS_note, color: 'var(--danger)' }}>{error}</p>}
      <PrimaryButton onClick={submit} disabled={busy}>{busy ? '확인 중' : '저장'}</PrimaryButton>
      <PrimaryButton variant="ghost" onClick={onLogout}>로그아웃</PrimaryButton>
    </ScreenPage>
  );
}

function MainScreen({ user, offline = false, onSolo, onMulti, onRecords, onLogin, onLogout, onGuest, onNickname }) {
  const [askName, setAskName] = React.useState(null);
  const [guestName, setGuestName] = React.useState('');

  if (user && !user.guest && !user.name) return <MS_NicknameSetup user={user} onNickname={onNickname} onLogout={onLogout} />;

  const startGuest = async () => {
    const next = askName;
    await onGuest(guestName);
    setAskName(null);
    if (next === 'multi') onMulti();
  };
  const multi = () => (user ? onMulti() : setAskName('multi'));

  return (
    <ScreenPage>
      <MS_Title />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, marginTop: -8 }}>
        <CoinPill />
        {!Coins.persistent() && <p style={MS_note}>로그인하면 코인이 남아요</p>}
      </div>
      <HowToPicture />
      <p data-howto style={{ ...MS_note, lineHeight: 1.5, wordBreak: 'keep-all' }}>숫자 두 개를 + − × ÷ 로 합쳐요. 계속 합쳐서 목표 숫자를 만들면 맞힌 거예요.</p>
      {offline && <p style={{ ...MS_note, color: 'var(--danger)' }}>서버에 연결할 수 없어서 혼자만 풀 수 있어요.</p>}
      <PrimaryButton onClick={onSolo}>싱글플레이</PrimaryButton>
      <PrimaryButton variant="secondary" onClick={multi} disabled={offline}>멀티플레이</PrimaryButton>
      <PrimaryButton variant="secondary" onClick={onRecords} disabled={offline}>기록</PrimaryButton>

      <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {user ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 16, fontWeight: 600, color: 'var(--ink)' }}>
              {user.name}{user.guest && <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--ink-mute)', marginLeft: 6 }}>게스트</span>}
            </span>
            <div style={{ flexShrink: 0 }}>
              <PrimaryButton variant="ghost" onClick={onLogout}>{user.guest ? '나가기' : '로그아웃'}</PrimaryButton>
            </div>
          </div>
        ) : askName ? (
          <>
            {askName === 'multi' && <p style={MS_note}>같이 하려면 닉네임이 필요해요.</p>}
            <input autoFocus value={guestName} maxLength={12} placeholder="게스트 닉네임 (비우면 자동)"
              onChange={e => setGuestName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') startGuest(); }} style={MS_input} />
            <PrimaryButton variant="secondary" onClick={startGuest}>이 닉네임으로 시작</PrimaryButton>
            <PrimaryButton variant="ghost" onClick={onLogin}>로그인(구글)</PrimaryButton>
          </>
        ) : (
          <>
            <p style={MS_note}>로그인하면 기록이 남아요.</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <PrimaryButton variant="ghost" onClick={onLogin} disabled={offline}>로그인(구글)</PrimaryButton>
              <PrimaryButton variant="ghost" onClick={() => setAskName('guest')} disabled={offline}>게스트로 시작</PrimaryButton>
            </div>
          </>
        )}
      </div>
      <AdSlot place="main" style={{ marginTop: 16 }} />
    </ScreenPage>
  );
}

const MS_label = { fontSize: 13, fontWeight: 600, color: 'var(--ink-soft)', marginBottom: 6, display: 'block' };

function MS_Choices({ label, options, value, onChange }) {
  return (
    <div>
      <span style={MS_label}>{label}</span>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${options.length}, 1fr)`, gap: 8 }}>
        {options.map(([v, text, sub]) => (
          <button key={v} data-choice={label + ':' + v} onClick={() => onChange(v)} style={{
            minHeight: 52, minWidth: 0, padding: '2px 4px', borderRadius: 12,
            fontFamily: 'var(--font-body)', fontWeight: 600, fontSize: 15, cursor: 'pointer', whiteSpace: 'nowrap',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', lineHeight: 1.25,
            border: `1px solid ${value === v ? 'var(--ink)' : 'var(--hairline)'}`,
            background: value === v ? 'var(--ink)' : 'var(--paper)', color: value === v ? 'var(--paper)' : 'var(--ink)',
          }}>
            <span>{text}</span>
            {sub && <span style={{ fontSize: 12, fontWeight: 500, opacity: 0.8 }}>{sub}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

function LevelPicker({ value, onChange }) {
  return <MS_Choices label="난이도" options={LEVEL_OPTIONS} value={value} onChange={onChange} />;
}

function SoloSetupScreen({ level, onChange, onStart, onBack }) {
  const spec = Target.SPEC[level];
  return (
    <ScreenPage>
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 700, color: 'var(--ink)', textAlign: 'center', margin: '0 0 4px' }}>싱글플레이</h1>
      <p data-howto style={{ ...MS_note, lineHeight: 1.5, wordBreak: 'keep-all' }}>숫자를 누르고, 연산을 누르고, 다른 숫자를 눌러요. 한 판은 {Target.RUN_LENGTH}문제예요.</p>
      <LevelPicker value={level} onChange={onChange} />
      <p style={{ ...MS_note, lineHeight: 1.5 }}>문제마다 {spec.seconds}초 · 빨리 맞힐수록 점수가 많아요</p>
      <div style={{ marginTop: 8 }}><PrimaryButton onClick={onStart}>시작</PrimaryButton></div>
      <PrimaryButton variant="ghost" onClick={onBack}>뒤로</PrimaryButton>
    </ScreenPage>
  );
}

Object.assign(window, { PrimaryButton, ScreenPage, MainScreen, CoinPill, useCoins, coinStatus, grantCoins, earnCoins, claimDailyCoins, SoloSetupScreen, LevelPicker, MS_Choices, HowToPicture, LEVEL_OPTIONS, DEFAULT_LEVEL, levelLabel });
