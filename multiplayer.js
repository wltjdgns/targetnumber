// 방 네트워크: 방 하나를 트랜잭션 하나로 RoomRules.reduce 에 넘긴다. db 는 Firebase RTDB 나 시험용 메모리 DB.
(function (root) {
  const ROOT = 'targetnumber-rooms';

  function createMultiplayer(db, { rules, now = () => Date.now() } = {}) {
    const ref = path => db.ref(ROOT + '/' + path);
    let offset = 0;
    db.ref('.info/serverTimeOffset').on('value', s => { offset = s.val() || 0; });
    const serverNow = () => now() + offset;

    const userError = (message, code) => {
      const e = new Error(message);
      e.userFacing = true;
      e.code = code;
      return e;
    };

    // runs one action through the rules inside a transaction; resolves to the room after it (or throws the refusal)
    async function dispatch(roomId, action) {
      let refusal = null;
      const res = await ref(roomId).transaction(cur => {
        refusal = null;
        // Firebase may first call with an empty local cache; handing null back makes the server send the real room
        if (cur === null) return null;
        const out = rules.reduce(cur, { ...action, now: serverNow() });
        if (out.error) { refusal = out; return; }
        if (out.same) return;
        return out.room;
      });
      if (refusal) throw userError(refusal.error, refusal.code);
      const room = res.snapshot && res.snapshot.exists() ? res.snapshot.val() : null;
      if (!room && action.type === 'join') throw userError('없는 방이에요.');
      return room;
    }

    const wait = ms => new Promise(r => setTimeout(r, ms));
    async function retry(fn, tries = 4) {
      for (let i = 0; ; i++) {
        try { return await fn(); } catch (e) {
          if (e.userFacing || i >= tries - 1) throw e;
          await wait(Math.min(4000, 400 * 2 ** i));
        }
      }
    }

    const secrets = new Map();
    let queue = Promise.resolve();

    const keepOnDisconnect = (roomId, uid) => ref(roomId + '/players/' + uid).onDisconnect().remove();

    return {
      serverNow,
      dispatch,

      async createRoom(opts, uid, name) {
        for (let i = 0; i < 5; i++) {
          const roomId = Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, '0');
          let taken = false;
          const res = await ref(roomId).transaction(cur => {
            taken = !!cur;
            if (cur) return;
            return rules.reduce(null, { type: 'create', uid, name, now: serverNow(), ...opts }).room;
          });
          if (taken || !res.committed) continue;
          await keepOnDisconnect(roomId, uid);
          return roomId;
        }
        throw userError('방을 만들지 못했어요. 다시 해 주세요.');
      },

      async joinRoom(roomId, uid, name, password) {
        await dispatch(roomId, { type: 'join', uid, name, password: password || null });
        await keepOnDisconnect(roomId, uid);
      },

      async leaveRoom(roomId, uid) {
        await ref(roomId + '/players/' + uid).onDisconnect().cancel();
        await retry(() => dispatch(roomId, { type: 'leave', uid }));
      },

      settleRoom: roomId => dispatch(roomId, { type: 'settle' }),
      setReady: (roomId, uid, ready) => dispatch(roomId, { type: 'ready', uid, ready }),
      kickPlayer: (roomId, uid, target) => dispatch(roomId, { type: 'kick', uid, target }),
      startGame: (roomId, uid, puzzle) => dispatch(roomId, { type: 'start', uid, puzzle }),
      // commit-reveal: only the hash (and a hit claim) goes into the room; steps and salt stay here, keyed by hash,
      // so whatever commit the room ended up holding can be opened. Commits go out one at a time, in order.
      submitSteps(roomId, uid, round, steps) {
        const send = async () => {
          const c = await rules.makeCommit(round, uid, steps);
          secrets.set(c.hash, { steps, salt: c.salt });
          return retry(() => dispatch(roomId, { type: 'submit', uid, roundId: round.id, hash: c.hash, hit: c.hit }));
        };
        const p = queue.then(send, send);
        queue = p.catch(() => {});
        return p;
      },
      // opens this client's commit for the closed round; the screen calls it again until the room holds the steps
      reveal(roomId, uid, room) {
        const rd = rules.currentRound(room);
        const mine = rules.resultOf(rd, uid);
        const s = mine && secrets.get(mine.hash);
        if (!s) return Promise.resolve(null);
        return dispatch(roomId, { type: 'reveal', uid, round: room.round, steps: s.steps, salt: s.salt });
      },
      giveUp: (roomId, uid) => retry(() => dispatch(roomId, { type: 'giveup', uid })),
      tick: (roomId, uid, puzzle) => dispatch(roomId, { type: 'tick', uid, puzzle: puzzle || null }),
      rematch: (roomId, uid) => dispatch(roomId, { type: 'rematch', uid }),

      // re-arms the disconnect cleanup after every reconnect
      watchPresence(roomId, uid) {
        const r = db.ref('.info/connected');
        const handler = snap => { if (snap.val() === true) keepOnDisconnect(roomId, uid); };
        r.on('value', handler);
        return () => r.off('value', handler);
      },

      listenRoom(roomId, callback) {
        const r = ref(roomId);
        const handler = snap => callback(snap.exists() ? snap.val() : null);
        r.on('value', handler);
        return () => r.off('value', handler);
      },

      listenRooms(callback) {
        const r = db.ref(ROOT);
        const handler = snap => {
          const rooms = [];
          snap.forEach(child => {
            const data = child.val() || {};
            const players = rules.present(data);
            if (players.length === 0) return;
            if (data.status !== 'waiting' || data.isPublic !== true) return;
            const host = players.find(([uid]) => uid === data.host);
            rooms.push({
              roomId: child.key, title: data.title || null, hostName: host ? host[1].displayName : players[0][1].displayName,
              playerCount: players.length, config: data.config || {}, hasPassword: !!data.password,
            });
          });
          callback(rooms.reverse());
        };
        r.on('value', handler);
        return () => r.off('value', handler);
      },

      async sendChat(roomId, uid, name, text) {
        if (!text || !text.trim()) return;
        await ref(roomId + '/chat').push({ userId: uid, displayName: name, text: text.trim().slice(0, 120), timestamp: serverNow() });
      },

      listenChat(roomId, callback) {
        const q = ref(roomId + '/chat').limitToLast(60);
        const handler = snap => {
          const msgs = [];
          snap.forEach(child => { msgs.push({ id: child.key, ...child.val() }); });
          callback(msgs);
        };
        q.on('value', handler);
        return () => q.off('value', handler);
      },
    };
  }

  const api = { ROOT, createMultiplayer };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.TargetMultiplayer = api;
    // the page's database: real Firebase, or a test page's stand-in set before this file loads
    const db = root.__fakeRtdb || (root.FIREBASE_READY ? root.rtdb : null);
    if (db) root.MP = createMultiplayer(db, { rules: root.RoomRules });
  }
})(typeof window !== 'undefined' ? window : globalThis);
