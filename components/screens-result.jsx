const RS_CARD = { background: 'var(--paper)', border: '1px solid var(--hairline)', borderRadius: 16 };
const RS_TH = { padding: '10px 6px', fontSize: 13, fontWeight: 600, color: 'var(--ink-mute)', textAlign: 'right' };
const RS_TD = { padding: '10px 6px', fontVariantNumeric: 'tabular-nums', textAlign: 'right', fontSize: 15, color: 'var(--ink)' };
const RS_HEAD_ROW = { background: 'var(--paper-warm)', borderBottom: '1px solid var(--hairline)' };
const RS_LINE = { fontSize: 14, color: 'var(--ink-mute)', fontVariantNumeric: 'tabular-nums' };
const RS_big = { fontFamily: 'var(--font-num)', fontSize: 'clamp(48px, 14vw, 72px)', fontWeight: 800, lineHeight: 1.05, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' };

function RS_Earned({ earned }) {
  if (!earned) return <div style={RS_LINE}>코인 받는 중</div>;
  return (
    <div data-earned style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      {earned.lines.map(([label, n]) => <div key={label} style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink-soft)' }}>{label} +{n}</div>)}
      {earned.lines.length === 0 && !earned.error && <div style={RS_LINE}>이번 판은 코인이 없어요</div>}
      {earned.error && <div style={{ ...RS_LINE, color: 'var(--danger)' }}>코인을 저장하지 못했어요.</div>}
      <CoinPill />
    </div>
  );
}

function RS_Message({ children }) {
  return <div style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--ink-mute)', fontSize: 15 }}>{children}</div>;
}

function SoloResult({ result, account, saved, best, earned, onAgain, onMain }) {
  const solved = result.results.filter(r => r.hit).length;
  const isBest = typeof best === 'number' && result.score >= best && result.score > 0;
  return (
    <ScreenPage width={420}>
      <div style={{ textAlign: 'center' }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 700, color: 'var(--ink)', margin: 0 }}>한 판 끝</h1>
        <p style={{ ...RS_LINE, margin: '6px 0 0' }}>{levelLabel(result.level)} · {Target.RUN_LENGTH}문제 중 {solved}개 맞힘</p>
      </div>
      <div style={{ ...RS_CARD, padding: '16px 20px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {isBest && <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--accent)' }}>최고 점수</div>}
        <div data-score style={RS_big}>{result.score}<span style={{ fontSize: 22, marginLeft: 4 }}>점</span></div>
        {account === 'none' && <div style={RS_LINE}>로그인하면 기록이 남아요.</div>}
        {account !== 'none' && saved === undefined && <div style={RS_LINE}>기록 저장 중</div>}
        {saved === false && <div style={{ ...RS_LINE, color: 'var(--danger)' }}>기록을 저장하지 못했어요.</div>}
        {typeof best === 'number' && <div style={RS_LINE}>{levelLabel(result.level)} 최고 {best}점</div>}
        {account === 'guest' && <div style={RS_LINE}>게스트 기록은 이번 접속 동안만 남아요.</div>}
      </div>
      <div style={{ ...RS_LINE, fontSize: 13, marginBottom: -6 }}>문제별 점수 (작은 숫자는 목표)</div>
      <div data-run style={{ ...RS_CARD, padding: '8px 12px', display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
        {result.results.map((r, i) => (
          <div key={i} style={{ textAlign: 'center', padding: '6px 0', borderRadius: 10, background: r.hit ? 'var(--made)' : 'transparent' }}>
            <div style={{ fontSize: 11, color: 'var(--ink-mute)' }}>{r.target}</div>
            <div style={{ fontFamily: 'var(--font-num)', fontWeight: 800, fontSize: 16, color: r.hit ? 'var(--made-ink)' : 'var(--ink-soft)', fontVariantNumeric: 'tabular-nums' }}>+{r.points}</div>
          </div>
        ))}
      </div>
      <div style={{ ...RS_CARD, padding: '12px 20px', textAlign: 'center' }}><RS_Earned earned={earned} /></div>
      <PrimaryButton onClick={onAgain}>한 판 더</PrimaryButton>
      <PrimaryButton variant="secondary" onClick={onMain}>처음으로</PrimaryButton>
      <AdSlot place="result" style={{ marginTop: 16 }} />
    </ScreenPage>
  );
}

function MultiResult({ room, roomId, user, chat = [], onRematch, onLeave }) {
  const [busy, setBusy] = React.useState(false);
  const isHost = RoomRules.effectiveHost(room) === user.uid;
  // the table waits for every revealed solution to be checked, so coins and records use the final points
  const { verified, ready } = useVerified(room);
  const table = ready ? RoomRules.standings(room, { verified }) : [];
  const me = table.find(t => t.uid === user.uid);
  const coinKey = roomId + ':' + room.gameAt;
  const [earned, setEarned] = React.useState(null);
  React.useEffect(() => {
    if (!me) return;
    let alive = true;
    const won = table.length >= 2 && me.rank === 1;
    grantCoins(coinKey, '점수', earnCoins(CoinRules.reward('targetnumber', { score: me.points }), 'targetnumber-match'));
    grantCoins(coinKey, won ? '1등' : null, earnCoins(CoinRules.MATCH_WIN, 'targetnumber-match-win'));
    grantCoins(coinKey, '오늘의 첫 판', claimDailyCoins).then(e => alive && setEarned(e));
    window.saveTargetResult && window.saveTargetResult(coinKey, rec => GameRecords.addMulti(rec, {
      level: room.config.level, score: me.points, rank: me.rank, players: table.length, solved: me.hits, count: room.config.rounds,
      time: Math.round(me.rounds.reduce((s, r) => s + (r.hit ? r.at || 0 : Target.SPEC[room.config.level].seconds * 1000), 0) / 1000), at: Date.now(),
    }));
    return () => { alive = false; };
  }, [coinKey, ready]);
  const rematch = async () => {
    setBusy(true);
    try { await onRematch(); } finally { setBusy(false); }
  };

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', padding: 16, boxSizing: 'border-box', background: 'var(--paper-warm)', fontFamily: 'var(--font-body)' }}>
      <div style={{ margin: 'auto', width: 'min(780px, 100%)', display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'center', gap: 16 }}>
        <div style={{ width: 'min(420px, 100%)', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ textAlign: 'center' }}>
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 700, color: 'var(--ink)', margin: 0 }}>{me && me.rank === 1 && table.length >= 2 ? '1등이에요' : '최종 결과'}</h1>
            <p style={{ ...RS_LINE, margin: '6px 0 0' }}>{roomLabel(room.config)}{me ? ` · 내 순위 ${me.rank}위` : ''}</p>
          </div>
          {!ready && <div style={{ ...RS_LINE, textAlign: 'center' }}>풀이 확인 중</div>}
          {ready && <div data-final style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {table.map(t => (
              <div key={t.uid} style={{
                display: 'flex', alignItems: 'center', gap: 10, minHeight: 52, padding: '6px 14px', boxSizing: 'border-box', borderRadius: 12,
                border: `1px solid ${t.rank === 1 ? 'var(--accent)' : 'var(--hairline)'}`, background: t.uid === user.uid ? 'var(--paper)' : 'var(--paper-warm)',
              }}>
                <span style={{ width: 28, flexShrink: 0, fontFamily: 'var(--font-num)', fontWeight: 800, fontSize: 20, color: t.rank === 1 ? 'var(--accent)' : 'var(--ink-soft)' }}>{t.rank}</span>
                <span style={{ ...LB_ellipsis, flex: 1, fontSize: 15, fontWeight: t.uid === user.uid ? 700 : 500, color: 'var(--ink)' }}>{t.displayName}{t.uid === user.uid ? ' (나)' : ''}</span>
                <span style={{ flexShrink: 0, fontSize: 13, color: 'var(--ink-mute)' }}>맞힘 {t.hits}</span>
                <span style={{ flexShrink: 0, width: 56, textAlign: 'right', fontFamily: 'var(--font-num)', fontWeight: 800, fontSize: 18, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{t.points}점</span>
              </div>
            ))}
          </div>}
          {earned && <div style={{ ...RS_CARD, padding: '12px 20px', textAlign: 'center' }}><RS_Earned earned={earned} /></div>}
          {isHost
            ? <PrimaryButton onClick={rematch} disabled={busy}>한 판 더</PrimaryButton>
            : <p style={{ ...RS_LINE, textAlign: 'center', margin: '4px 0' }}>방장이 한 판 더 누르기를 기다려요</p>}
          <PrimaryButton variant="secondary" onClick={onLeave}>처음으로</PrimaryButton>
          <AdSlot place="result" style={{ marginTop: 16 }} />
        </div>
        <RoomChat roomId={roomId} userId={user.uid} displayName={user.name} messages={chat} style={{ width: 'min(320px, 100%)', height: 360 }} />
      </div>
    </div>
  );
}

const RS_total = sec => {
  const m = Math.floor(sec / 60), h = Math.floor(m / 60);
  return h ? `${h}시간 ${m % 60}분` : m ? `${m}분` : `${sec}초`;
};
const RS_date = at => { const d = new Date(at); return `${d.getMonth() + 1}.${d.getDate()}`; };

function RecordsScreen({ onMain }) {
  const [rec, setRec] = React.useState(undefined);
  React.useEffect(() => { window.fetchTargetRecords().then(setRec); }, []);
  const r = rec ? GameRecords.normalize(rec) : null;
  const sum = r ? GameRecords.totals(r) : null;
  const rows = r ? Target.LEVELS.filter(l => r.levels[l]).map(l => [l, r.levels[l]]) : [];

  let body;
  if (rec === undefined) body = <RS_Message>불러오는 중</RS_Message>;
  else if (rec === null) body = <RS_Message>불러오지 못했어요. 잠시 뒤에 다시 열어 주세요.</RS_Message>;
  else if (!r.recent.length) body = <RS_Message>{currentUser ? '아직 기록이 없어요. 한 판 해 볼까요?' : '로그인하면 기록이 남아요.'}</RS_Message>;

  return (
    <ScreenPage width={560}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700, color: 'var(--ink)', margin: 0 }}>내 기록</h1>
          <p style={{ fontSize: 14, color: 'var(--ink-mute)', margin: '6px 0 0' }}>난이도별 최고 점수와 최근 {GameRecords.RECENT_CAP}판</p>
        </div>
        <div style={{ flexShrink: 0 }}><PrimaryButton variant="secondary" onClick={onMain}>처음으로</PrimaryButton></div>
      </div>
      {body ? <div style={RS_CARD}>{body}</div> : (
        <>
          <div data-totals style={{ ...RS_CARD, padding: '14px 8px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', rowGap: 12, textAlign: 'center' }}>
            {[['플레이 시간', RS_total(sum.time)], ['맞힌 문제', sum.solved + '개'], ['싱글 판수', sum.runs + '판'], ['멀티 판수', sum.games + '판'], ['멀티 1등', sum.wins + '번']].map(([label, value]) => (
              <div key={label}>
                <div style={{ fontSize: 13, color: 'var(--ink-mute)' }}>{label}</div>
                <div style={{ fontFamily: 'var(--font-num)', fontSize: 20, fontWeight: 800, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
              </div>
            ))}
          </div>
          {rows.length > 0 && (
            <div style={{ ...RS_CARD, overflow: 'hidden' }}>
              <table data-records style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
                <thead>
                  <tr style={RS_HEAD_ROW}>
                    <th style={{ ...RS_TH, textAlign: 'left', paddingLeft: 16, width: '26%' }}>난이도</th>
                    <th style={RS_TH}>최고</th>
                    <th style={RS_TH}>싱글</th>
                    <th style={RS_TH}>맞힘</th>
                    <th style={{ ...RS_TH, paddingRight: 16 }}>시간</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([l, x]) => (
                    <tr key={l} style={{ borderBottom: '1px solid var(--hairline)' }}>
                      <td style={{ ...RS_TD, textAlign: 'left', paddingLeft: 16, whiteSpace: 'nowrap' }}>{levelLabel(l)}</td>
                      <td style={{ ...RS_TD, fontWeight: 800, color: 'var(--accent)' }}>{x.runs ? x.bestScore : '-'}</td>
                      <td style={RS_TD}>{x.runs}</td>
                      <td style={RS_TD}>{x.solved}</td>
                      <td style={{ ...RS_TD, paddingRight: 16, color: 'var(--ink-soft)', whiteSpace: 'nowrap' }}>{RS_total(x.totalTime)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div data-recent style={{ ...RS_CARD, overflow: 'hidden' }}>
            <div style={{ ...RS_HEAD_ROW, padding: '12px 16px', fontSize: 15, fontWeight: 700, color: 'var(--ink)' }}>최근 결과</div>
            {r.recent.map((e, i) => (
              <div key={e.at + ':' + i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderBottom: i < r.recent.length - 1 ? '1px solid var(--hairline)' : 'none' }}>
                <span style={{ width: 40, flexShrink: 0, fontSize: 13, color: 'var(--ink-mute)', fontVariantNumeric: 'tabular-nums' }}>{RS_date(e.at)}</span>
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: 14, color: 'var(--ink)', ...LB_ellipsis }}>{e.mode === 'multi' ? `멀티 · ${e.players}명 중 ${e.rank}위` : '싱글'} · {levelLabel(e.level)}</span>
                  <span style={{ fontSize: 12, color: 'var(--ink-mute)' }}>{e.mode === 'multi' ? `${e.count}라운드 중 ${e.solved}번 맞힘` : `${e.count}문제 중 ${e.solved}개 맞힘`}</span>
                </span>
                <span style={{ flexShrink: 0, fontFamily: 'var(--font-num)', fontWeight: 800, fontSize: 16, color: e.mode === 'multi' && e.rank === 1 ? 'var(--accent)' : 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{e.score}점</span>
              </div>
            ))}
          </div>
        </>
      )}
    </ScreenPage>
  );
}

Object.assign(window, { SoloResult, MultiResult, RecordsScreen });
