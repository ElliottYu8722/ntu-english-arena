// Firebase Realtime Database Service — Unique 6-Char Code Auth, Friends, Live Invites & 1v1 PvP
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
          dot.title = connected ? '雲端已連線' : '離線模式';
        }
      });
    }
  } catch (err) {
    console.warn('Firebase init fallback to local mode:', err);
  }

  // Unambiguous uppercase alphanumeric charset (excludes O/0, I/1/L)
  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  function randomCode(len = 6) {
    let out = '';
    const arr = new Uint32Array(len);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(arr);
      for (let i = 0; i < len; i++) out += CODE_CHARS[arr[i] % CODE_CHARS.length];
    } else {
      for (let i = 0; i < len; i++) out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    return out;
  }

  function normalizeCode(raw) {
    return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  }

  function generateRoomCode() {
    return String(Math.floor(100000 + Math.random() * 900000));
  }

  const LOCAL_HISTORY_KEY = 'ntu_arena_history_v2';
  const LOCAL_FRIENDS_KEY = 'ntu_arena_friends_v2';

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
      all[uid] = all[uid].filter((r) => r.id !== record.id);
      all[uid].unshift(record);
      all[uid] = all[uid].slice(0, 60);
      localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(all));
    } catch {}
  }

  function deleteLocalHistory(uid, matchId) {
    try {
      const all = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY) || '{}');
      if (!Array.isArray(all[uid])) return;
      all[uid] = all[uid].filter((r) => r.id !== matchId);
      localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(all));
    } catch {}
  }

  function getLocalFriends(uid) {
    try {
      const all = JSON.parse(localStorage.getItem(LOCAL_FRIENDS_KEY) || '{}');
      return Array.isArray(all[uid]) ? all[uid] : [];
    } catch { return []; }
  }

  function saveLocalFriends(uid, list) {
    try {
      const all = JSON.parse(localStorage.getItem(LOCAL_FRIENDS_KEY) || '{}');
      all[uid] = list;
      localStorage.setItem(LOCAL_FRIENDS_KEY, JSON.stringify(all));
    } catch {}
  }

  window.ArenaCloud = {
    isConnected() { return connected && !!db; },
    normalizeCode,

    // Register a brand-new user with a guaranteed unique 6-char code
    async registerNewUser(name, seal) {
      const cleanName = name.trim();
      const cleanSeal = (seal || cleanName.charAt(0) || '學').slice(0, 1);
      let code = randomCode(6);
      let uid = 'u_' + code;

      if (db) {
        for (let attempt = 0; attempt < 8; attempt++) {
          const snap = await db.ref('codes/' + code).once('value');
          if (!snap.exists()) break;
          code = randomCode(6);
          uid = 'u_' + code;
        }
        const profile = {
          uid,
          code,
          name: cleanName,
          seal: cleanSeal,
          createdAt: Date.now(),
          lastSeen: Date.now(),
          online: true
        };
        await db.ref('codes/' + code).set({ uid, name: cleanName, seal: cleanSeal });
        await db.ref('users/' + uid).set(profile);
        return profile;
      }

      return { uid, code, name: cleanName, seal: cleanSeal, createdAt: Date.now() };
    },

    // Recover existing account on another device using its 6-char code
    async loginByCode(rawCode) {
      const code = normalizeCode(rawCode);
      if (code.length !== 6) throw new Error('請輸入完整的 6 碼專屬代碼');
      if (!db) throw new Error('目前處於離線狀態，無法驗證雲端代碼');
      const codeSnap = await db.ref('codes/' + code).once('value');
      const entry = codeSnap.val();
      if (!entry || !entry.uid) throw new Error('查無此 6 碼代碼，請確認後再試');
      const userSnap = await db.ref('users/' + entry.uid).once('value');
      const u = userSnap.val() || { uid: entry.uid, code, name: entry.name || '挑戰者', seal: entry.seal || '學' };
      return {
        uid: u.uid || entry.uid,
        code: u.code || code,
        name: u.name || entry.name || '挑戰者',
        seal: u.seal || entry.seal || '學'
      };
    },

    async syncUserProfile(user) {
      if (!db || !user || !user.uid || !user.code) return;
      try {
        const userRef = db.ref('users/' + user.uid);
        await userRef.update({
          uid: user.uid,
          code: user.code,
          name: user.name,
          seal: user.seal,
          online: true,
          lastSeen: Date.now()
        });
        await db.ref('codes/' + user.code).update({
          uid: user.uid,
          name: user.name,
          seal: user.seal
        });
        // Mark offline on disconnect
        userRef.child('online').onDisconnect().set(false);
        userRef.child('lastSeen').onDisconnect().set(firebase.database.ServerValue.TIMESTAMP);
      } catch (e) { console.warn('syncUserProfile error', e); }
    },

    // ==================== FRIENDS ====================
    async addFriendByCode(me, rawFriendCode) {
      const code = normalizeCode(rawFriendCode);
      if (code.length !== 6) throw new Error('請輸入對方的 6 碼專屬代碼');
      if (code === me.code) throw new Error('不能加入自己為好友');
      if (!db) throw new Error('需要網路連線才能加入好友');

      const snap = await db.ref('codes/' + code).once('value');
      const target = snap.val();
      if (!target || !target.uid) throw new Error('找不到此代碼對應的玩家');

      const targetUserSnap = await db.ref('users/' + target.uid).once('value');
      const targetUser = targetUserSnap.val() || target;

      const friendEntryForMe = {
        uid: target.uid,
        code,
        name: targetUser.name || target.name || '玩家',
        seal: targetUser.seal || target.seal || '友',
        addedAt: Date.now()
      };
      const meEntryForFriend = {
        uid: me.uid,
        code: me.code,
        name: me.name,
        seal: me.seal,
        addedAt: Date.now()
      };

      // Mutual friendship so both players immediately see each other and can battle
      await db.ref(`friends/${me.uid}/${target.uid}`).set(friendEntryForMe);
      await db.ref(`friends/${target.uid}/${me.uid}`).set(meEntryForFriend);
      return friendEntryForMe;
    },

    async removeFriend(meUid, friendUid) {
      if (!db) return;
      await db.ref(`friends/${meUid}/${friendUid}`).remove();
    },

    watchFriends(uid, onUpdate) {
      if (!db || !uid) {
        onUpdate(getLocalFriends(uid));
        return () => {};
      }
      const ref = db.ref('friends/' + uid);
      const handler = async (snap) => {
        const val = snap.val() || {};
        const list = Object.values(val);
        // Enrich with live online status & latest name
        const enriched = await Promise.all(list.map(async (f) => {
          try {
            const uSnap = await db.ref('users/' + f.uid).once('value');
            const u = uSnap.val();
            if (u) {
              return {
                ...f,
                name: u.name || f.name,
                seal: u.seal || f.seal,
                online: !!u.online && (Date.now() - (u.lastSeen || 0) < 1000 * 60 * 30),
                lastSeen: u.lastSeen || 0
              };
            }
          } catch {}
          return { ...f, online: false };
        }));
        enriched.sort((a, b) => Number(b.online) - Number(a.online) || (b.addedAt || 0) - (a.addedAt || 0));
        saveLocalFriends(uid, enriched);
        onUpdate(enriched);
      };
      ref.on('value', handler);
      return () => ref.off('value', handler);
    },

    // ==================== LIVE FRIEND BATTLE INVITES ====================
    async sendBattleInvite(fromUser, toUid, roomCode, settings) {
      if (!db) throw new Error('目前無法連線至雲端');
      const invite = {
        roomCode,
        fromUid: fromUser.uid,
        fromName: fromUser.name,
        fromSeal: fromUser.seal,
        settings,
        createdAt: Date.now()
      };
      await db.ref(`invites/${toUid}/${roomCode}`).set(invite);
    },

    watchInvites(uid, onUpdate) {
      if (!db || !uid) return () => {};
      const ref = db.ref('invites/' + uid);
      const handler = (snap) => {
        const val = snap.val() || {};
        const now = Date.now();
        // Only show invites from the last 10 minutes
        const fresh = Object.values(val)
          .filter((inv) => inv && now - (inv.createdAt || 0) < 1000 * 60 * 10)
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        onUpdate(fresh);
      };
      ref.on('value', handler);
      return () => ref.off('value', handler);
    },

    async dismissInvite(uid, roomCode) {
      if (!db || !uid || !roomCode) return;
      try { await db.ref(`invites/${uid}/${roomCode}`).remove(); } catch {}
    },

    // ==================== PVP ROOMS ====================
    async createRoom(user, settings, questionIds) {
      if (!db) throw new Error('目前無法連線至雲端伺服器，請先使用模擬對手模式。');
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
          seal: user.seal,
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
      if (!room) throw new Error('找不到此房間，可能已關閉');
      if (room.host && room.host.uid === user.uid) return { role: 'host', room };
      if (room.guest && room.guest.uid === user.uid) return { role: 'guest', room };
      if (room.status !== 'waiting') throw new Error('此房間已經開始對戰或已結束');
      if (room.guest) throw new Error('此房間人數已滿');
      await db.ref('rooms/' + cleanCode + '/guest').set({
        uid: user.uid,
        name: user.name,
        seal: user.seal,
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
      try { await db.ref('rooms/' + code + '/' + role).update(patch); } catch {}
    },

    async leaveRoom(code, role) {
      if (!db || !code) return;
      try {
        if (role === 'host') await db.ref('rooms/' + code + '/status').set('closed');
        else if (role === 'guest') await db.ref('rooms/' + code + '/guest').remove();
      } catch {}
    },

    // ==================== HISTORY & LEADERBOARD ====================
    async recordMatch(user, record) {
      const matchId = record.id || ('m_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6));
      const fullRecord = { ...record, id: matchId };
      saveLocalHistory(user.uid, fullRecord);
      if (!db || !user || !user.uid) return fullRecord;
      try {
        await db.ref(`matches/${user.uid}/${matchId}`).set(fullRecord);
        const lbRef = db.ref('leaderboard/' + user.uid);
        const snap = await lbRef.once('value');
        const cur = snap.val() || { totalPoints: 0, wins: 0, matches: 0, bestScore: 0 };
        await lbRef.set({
          uid: user.uid,
          code: user.code,
          name: user.name,
          seal: user.seal,
          totalPoints: (cur.totalPoints || 0) + (record.myScore || 0),
          wins: (cur.wins || 0) + (record.outcome === 'win' ? 1 : 0),
          matches: (cur.matches || 0) + 1,
          bestScore: Math.max(cur.bestScore || 0, record.myScore || 0),
          updatedAt: Date.now()
        });
      } catch (e) { console.warn('recordMatch cloud sync error', e); }
      return fullRecord;
    },

    async deleteMatch(uid, matchId) {
      if (!uid || !matchId) return;
      deleteLocalHistory(uid, matchId);
      if (!db) return;
      try {
        await db.ref(`matches/${uid}/${matchId}`).remove();
      } catch (e) { console.warn('deleteMatch cloud sync error', e); }
    },

    async fetchHistory(uid) {
      const local = getLocalHistory(uid);
      if (!db || !uid) return local;
      try {
        const snap = await db.ref('matches/' + uid).limitToLast(60).once('value');
        const val = snap.val();
        if (!val) return local;
        return Object.entries(val)
          .map(([key, item]) => ({ ...item, id: item.id || key }))
          .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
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
