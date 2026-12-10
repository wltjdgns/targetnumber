function App() {
  const breakpoint = useBreakpoint();
  const [screen, setScreen] = React.useState('main');
  const [level, setLevel] = React.useState(DEFAULT_LEVEL);
  const [result, setResult] = React.useState(null);
  const [best, setBest] = React.useState(undefined);
  const [account, setAccount] = React.useState('none');
  const [saved, setSaved] = React.useState(undefined);
  const [earned, setEarned] = React.useState(undefined);
  const [run, setRun] = React.useState(0);
  const [user, setUser] = React.useState(null);
  const [roomId, setRoomId] = React.useState(null);
  const [room, setRoom] = React.useState(null);
  const [chat, setChat] = React.useState([]);
  const [lobbyNotice, setLobbyNotice] = React.useState('');
  const roomOffRef = React.useRef(null);

  React.useEffect(() => {
    if (!FIREBASE_READY) { Coins.refresh(); return; }
    return auth.onAuthStateChanged(async u => {
      Coins.refresh();
      if (u && !u.isAnonymous) {
        const name = await window.fetchUserNickname(u.uid);
        setUser({ uid: u.uid, name, guest: false });
      } else {
        setUser(isGuest && currentUser ? { uid: currentUser.uid, name: currentUser.displayName, guest: true } : null);
      }
    });
  }, []);

  const playingRoom = !!(roomId && room && room.status === 'playing');
  const leaveGuarded = screen === 'solo' || !!roomId;
  const inPlay = screen === 'solo' || playingRoom;
  React.useEffect(() => { GameHub.setPlaying(inPlay); }, [inPlay]);
  React.useEffect(() => {
    if (!leaveGuarded) return;
    const confirmLeave = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', confirmLeave);
    return () => window.removeEventListener('beforeunload', confirmLeave);
  }, [leaveGuarded]);

  const startRun = () => { setRun(r => r + 1); setScreen('solo'); };

  const handleGuest = async name => {
    const nickname = name?.trim() || '게스트' + Math.floor(Math.random() * 9000 + 1000);
    window.resetGuestSession();
    isGuest = true;
    let uid = 'guest-' + Math.random().toString(36).slice(2, 10);
    try {
      uid = (await auth.signInAnonymously()).user.uid;
    } catch (e) {
      console.warn('익명 로그인 실패:', e.code || e.message);
    }
    currentUser = { uid, displayName: nickname };
    Coins.refresh();
    setUser({ uid, name: nickname, guest: true });
  };

  const handleLogout = async () => {
    await window.logout();
    Coins.refresh();
    setUser(null);
    setScreen('main');
  };

  const handleFinish = async r => {
    const who = !currentUser ? 'none' : isGuest ? 'guest' : 'google';
    setResult(r);
    setAccount(who);
    setSaved(undefined);
    setBest(undefined);
    setEarned(undefined);
    setScreen('result');
    const key = 'solo:' + run;
    grantCoins(key, '점수', earnCoins(CoinRules.reward('targetnumber', { score: r.score }), 'targetnumber-run'));
    setEarned(await grantCoins(key, '오늘의 첫 판', claimDailyCoins));
    if (who === 'none') return;
    const solved = r.results.filter(x => x.hit).length;
    setSaved(await window.saveTargetResult(key, rec => GameRecords.addSolo(rec, { level: r.level, score: r.score, solved, count: r.results.length, time: r.time, at: Date.now() })));
    const fetched = await window.fetchTargetRecords();
    const mine = fetched && GameRecords.normalize(fetched).levels[r.level];
    setBest(mine ? mine.bestScore : null);
  };

  const toMain = () => setScreen('main');

  const exitRoom = notice => {
    const id = roomId;
    if (roomOffRef.current) roomOffRef.current();
    roomOffRef.current = null;
    setRoomId(null);
    setRoom(null);
    setChat([]);
    setLobbyNotice(notice);
    if (id) MP.leaveRoom(id, user.uid).catch(e => console.error('leaveRoom failed:', e));
  };

  React.useEffect(() => {
    if (!roomId) return;
    const offRoom = MP.listenRoom(roomId, data => {
      if (!data || !RoomRules.present(data).length) {
        if (data) MP.settleRoom(roomId).catch(() => {});
        return exitRoom('방이 없어졌어요.');
      }
      if (!data.players[user.uid]) return exitRoom(data.kicked && data.kicked[user.uid] ? '방장이 방에서 내보냈어요.' : '연결이 끊겨서 방에서 나왔어요.');
      setRoom(data);
      if (!data.players[data.host]) MP.settleRoom(roomId).catch(() => {});
    });
    const offChat = MP.listenChat(roomId, setChat);
    const offPresence = MP.watchPresence(roomId, user.uid);
    const off = () => { offRoom(); offChat(); offPresence(); };
    roomOffRef.current = off;
    return () => { if (roomOffRef.current === off) { off(); roomOffRef.current = null; } };
  }, [roomId]);

  const joined = id => { setLobbyNotice(''); setRoomId(id); };

  let content;
  if (screen === 'solo') {
    content = <SoloRun key={run} level={level} breakpoint={breakpoint} onFinish={handleFinish} onQuit={toMain} />;
  } else if (screen === 'setup') {
    content = <SoloSetupScreen level={level} onChange={setLevel} onStart={startRun} onBack={toMain} />;
  } else if (screen === 'result' && result) {
    content = <SoloResult result={result} account={account} saved={saved} best={best} earned={earned} onAgain={startRun} onMain={toMain} />;
  } else if (screen === 'records') {
    content = <RecordsScreen onMain={toMain} />;
  } else if (screen === 'lobby' && user && roomId && room) {
    const leave = () => exitRoom('');
    if (room.status === 'playing') {
      content = <MatchScreen key={roomId + ':' + room.gameAt} roomId={roomId} room={room} user={user} chat={chat} breakpoint={breakpoint} onLeave={leave} />;
    } else if (room.status === 'finished') {
      content = <MultiResult key={room.gameAt} room={room} roomId={roomId} user={user} chat={chat} onRematch={() => MP.rematch(roomId, user.uid)} onLeave={() => { leave(); toMain(); }} />;
    } else {
      content = <WaitingRoom roomId={roomId} room={room} user={user} chat={chat} breakpoint={breakpoint} onLeave={leave} />;
    }
  } else if (screen === 'lobby' && user && roomId) {
    content = <ScreenPage><p style={{ fontSize: 16, color: 'var(--ink-mute)', textAlign: 'center', margin: 0 }}>방에 들어가는 중이에요</p></ScreenPage>;
  } else if (screen === 'lobby' && user) {
    content = <LobbyScreen key={lobbyNotice} user={user} notice={lobbyNotice} onJoined={joined} onBack={() => { setLobbyNotice(''); toMain(); }} />;
  } else {
    content = (
      <MainScreen
        user={user}
        offline={!FIREBASE_READY}
        onSolo={() => setScreen('setup')}
        onMulti={() => setScreen('lobby')}
        onRecords={() => setScreen('records')}
        onLogin={() => window.login()}
        onLogout={handleLogout}
        onGuest={handleGuest}
        onNickname={name => setUser(u => ({ ...u, name }))}
      />
    );
  }

  return (
    <div style={{ minHeight: '100dvh', overflowX: 'hidden', background: 'var(--paper-warm)', color: 'var(--ink)', fontFamily: 'var(--font-body)', display: 'flex', flexDirection: 'column' }}>
      {content}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
