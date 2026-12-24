// Firebase Realtime Database Service for NTU English Arena (No-Google PWA Auth + Live 1v1 PvP + History + Leaderboard)
(function () {
  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyAjE1DgVGsITrLQDFxU-VaQ0UMdwMPUlbM",
    authDomain: "ntu-eng-arena.firebaseapp.com",
    databaseURL: "https://ntu-eng-arena-default-rtdb.firebaseio.com",
    projectId: "ntu-eng-arena",
    storageBucket: "ntu-eng-arena.firebasestorage.app",
    messagingSenderId: "694160810317",
    appId: "1:694160810317:web:9c44a725e7a6431a69d704"
  };

  let db = null;
  let connected = false;

  try {
    if (window.firebase && !firebase.apps.length) {
      firebase.initializeApp(FIREBASE_CONFIG);
    }
    if (window.firebase && firebase.database) {
      db = firebase.database();
      db.ref('.info/connected').on('value', (snap) => {
        connected = !!snap.val();
        const dot = document.getElementById('cloudStatusDot');
        if (dot) {
          dot.classList.toggle('offline', !connected);
          dot.title = connected ? '雲端已連線（可即時對戰與同步）' : '離線模式（資料暫存本機）';
        }
      });
    }
  } catch (err) {
    console.warn('Firebase init fallback to local mode:', err);
  }

  function hashUid(nickname, pin) {
    const raw = (nickname.trim().toLowerCase() + '::' + String(pin).trim());
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < raw.length; i++) {
      const c = raw.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= (c + i);
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    return 'u_' + (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
  }

  function generateRoomCode() {
    return String(Math.floor(100000 + Math.random() * 900000));
  }

  const LOCAL_HISTORY_KEY = 'ntu_arena_history_v1';

  function getLocalHistory(uid) {
    try {
      const all = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY) || '{}');
      return Array.isArray(all[uid]) ? all[uid] : [];
    } catch { return []; }
  }

  function saveLocalHistory(uid, record) {
    try {
      const all = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY) || '{}');
      if (!Array.isArray(all[uid])) all[uid] = [];
      all[uid].unshift(record);
      all[uid] = all[uid].slice(0, 60);
      localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(all));
    } catch {}
  }

  window.ArenaCloud = {
    isConnected() { return connected && !!db; },
    hashUid,

    async syncUserProfile(user) {
      if (!db || !user || !user.uid) return;
      try {
        await db.ref('users/' + user.uid).update({
          name: user.name,
          avatar: user.avatar,
          lastLogin: Date.now()
        });
      } catch (e) { console.warn('syncUserProfile error', e); }
    },

    async createRoom(user, settings, questionIds) {
      if (!db) throw new Error('目前無法連線至雲端伺服器，請稍後再試或先使用 AI 對戰。');
      const code = generateRoomCode();
      const roomData = {
        code,
        status: 'waiting',
        createdAt: Date.now(),
        settings,
        questionIds,
        host: {
          uid: user.uid,
          name: user.name,
          avatar: user.avatar,
          score: 0,
          progress: 0,
          correct: 0,
          combo: 0,
          finished: false
        },
        guest: null
      };
      await db.ref('rooms/' + code).set(roomData);
      return code;
    },

    async joinRoom(code, user) {
      if (!db) throw new Error('目前無法連線至雲端伺服器。');
      const cleanCode = String(code || '').trim();
      if (!/^\d{6}$/.test(cleanCode)) throw new Error('請輸入正確的 6 位數字房號');
      const snap = await db.ref('rooms/' + cleanCode).once('value');
      const room = snap.val();
      if (!room) throw new Error('找不到此房間，請確認房號是否正確');
      if (room.host && room.host.uid === user.uid) {
        return { role: 'host', room };
      }
      if (room.guest && room.guest.uid === user.uid) {
        return { role: 'guest', room };
      }
      if (room.status !== 'waiting') throw new Error('此房間已經開始對戰或已結束');
      if (room.guest) throw new Error('此房間人數已滿');
      await db.ref('rooms/' + cleanCode + '/guest').set({
        uid: user.uid,
        name: user.name,
        avatar: user.avatar,
        score: 0,
        progress: 0,
        correct: 0,
        combo: 0,
        finished: false
      });
      const updated = (await db.ref('rooms/' + cleanCode).once('value')).val();
      return { role: 'guest', room: updated };
    },

    watchRoom(code, onChange) {
      if (!db) return () => {};
      const ref = db.ref('rooms/' + code);
      const handler = (snap) => onChange(snap.val());
      ref.on('value', handler);
      return () => ref.off('value', handler);
    },

    async startRoom(code) {
      if (!db) return;
      await db.ref('rooms/' + code).update({
        status: 'playing',
        startedAt: Date.now()
      });
    },

    async updatePlayerProgress(code, role, patch) {
      if (!db || !code) return;
      try {
        await db.ref('rooms/' + code + '/' + role).update(patch);
      } catch (e) { console.warn('updatePlayerProgress error', e); }
    },

    async leaveRoom(code, role) {
      if (!db || !code) return;
      try {
        if (role === 'host') {
          await db.ref('rooms/' + code + '/status').set('closed');
        } else if (role === 'guest') {
          await db.ref('rooms/' + code + '/guest').remove();
        }
      } catch {}
    },

    async recordMatch(user, record) {
      saveLocalHistory(user.uid, record);
      if (!db || !user || !user.uid) return;
      try {
        await db.ref('matches/' + user.uid).push(record);
        // Update leaderboard aggregate
        const lbRef = db.ref('leaderboard/' + user.uid);
        const snap = await lbRef.once('value');
        const cur = snap.val() || { totalPoints: 0, wins: 0, matches: 0, bestScore: 0 };
        await lbRef.set({
          uid: user.uid,
          name: user.name,
          avatar: user.avatar,
          totalPoints: (cur.totalPoints || 0) + (record.myScore || 0),
          wins: (cur.wins || 0) + (record.outcome === 'win' ? 1 : 0),
          matches: (cur.matches || 0) + 1,
          bestScore: Math.max(cur.bestScore || 0, record.myScore || 0),
          updatedAt: Date.now()
        });
      } catch (e) { console.warn('recordMatch cloud sync error', e); }
    },

    async fetchHistory(uid) {
      const local = getLocalHistory(uid);
      if (!db || !uid) return local;
      try {
        const snap = await db.ref('matches/' + uid).limitToLast(50).once('value');
        const val = snap.val();
        if (!val) return local;
        const cloud = Object.values(val).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        return cloud;
      } catch {
        return local;
      }
    },

    async fetchLeaderboard() {
      if (!db) return [];
      try {
        const snap = await db.ref('leaderboard').once('value');
        const val = snap.val();
        if (!val) return [];
        return Object.values(val)
          .sort((a, b) => (b.totalPoints || 0) - (a.totalPoints || 0))
          .slice(0, 20);
      } catch {
        return [];
      }
    }
  };
})();
