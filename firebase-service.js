// Firebase Realtime Database Service — Separated 6-Char Friend Code & 8-Char Private Backup Code,
// Friends, Live Invites, 1v1 PvP, Battle History, Quiz History & Mistake Notebook Sync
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

  function randomCode(len) {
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

  function normalizeCode(raw, len = 6) {
    return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, len);
  }

  function generateRoomCode() {
    return String(Math.floor(100000 + Math.random() * 900000));
  }

  const LOCAL_HISTORY_KEY = 'ntu_arena_history_v2';
  const LOCAL_QUIZ_HISTORY_KEY = 'ntu_arena_quiz_history_v1';
  const LOCAL_FRIENDS_KEY = 'ntu_arena_friends_v2';

  function readMapList(storageKey, uid) {
    try {
      const all = JSON.parse(localStorage.getItem(storageKey) || '{}');
      return Array.isArray(all[uid]) ? all[uid] : [];
    } catch { return []; }
  }

  function upsertMapList(storageKey, uid, record, limit = 60) {
    try {
      const all = JSON.parse(localStorage.getItem(storageKey) || '{}');
      if (!Array.isArray(all[uid])) all[uid] = [];
      all[uid] = all[uid].filter((r) => r.id !== record.id);
      all[uid].unshift(record);
      all[uid] = all[uid].slice(0, limit);
      localStorage.setItem(storageKey, JSON.stringify(all));
    } catch {}
  }

  function removeMapList(storageKey, uid, id) {
    try {
      const all = JSON.parse(localStorage.getItem(storageKey) || '{}');
      if (!Array.isArray(all[uid])) return;
      all[uid] = all[uid].filter((r) => r.id !== id);
      localStorage.setItem(storageKey, JSON.stringify(all));
    } catch {}
  }

  async function allocateUniqueKey(pathPrefix, len) {
    let candidate = randomCode(len);
    if (!db) return candidate;
    for (let attempt = 0; attempt < 10; attempt++) {
      const snap = await db.ref(`${pathPrefix}/${candidate}`).once('value');
      if (!snap.exists()) return candidate;
      candidate = randomCode(len);
    }
    return candidate;
  }

  window.ArenaCloud = {
    isConnected() { return connected && !!db; },
    normalizeCode,

    // Register a brand-new user with BOTH a 6-char public Friend Code AND an 8-char private Backup Code
    async registerNewUser(name, seal) {
      const cleanName = name.trim();
      const cleanSeal = (seal || cleanName.charAt(0) || '學').slice(0, 1);
      const friendCode = await allocateUniqueKey('codes', 6);
      const backupCode = await allocateUniqueKey('backups', 8);
      const uid = 'u_' + friendCode;

      const profile = {
        uid,
        code: friendCode,
        backupCode,
        name: cleanName,
        seal: cleanSeal,
        createdAt: Date.now(),
        lastSeen: Date.now(),
        online: true
      };

      if (db) {
        await db.ref('codes/' + friendCode).set({ uid, name: cleanName, seal: cleanSeal });
        await db.ref('backups/' + backupCode).set({ uid, createdAt: Date.now() });
        await db.ref('users/' + uid).set(profile);
      }
      return profile;
    },

    // Upgrade legacy user profiles that do not yet have an 8-char private backupCode
    async ensureBackupCode(user) {
      if (!user || !user.uid) return user;
      if (user.backupCode && user.backupCode.length === 8) {
        if (db) {
          try {
            const bSnap = await db.ref('backups/' + user.backupCode).once('value');
            if (!bSnap.exists()) {
              await db.ref('backups/' + user.backupCode).set({ uid: user.uid, createdAt: Date.now() });
            }
          } catch {}
        }
        return user;
      }

      // Check if cloud user already has a backupCode
      if (db) {
        try {
          const uSnap = await db.ref(`users/${user.uid}/backupCode`).once('value');
          if (uSnap.exists() && String(uSnap.val()).length === 8) {
            return { ...user, backupCode: String(uSnap.val()) };
          }
        } catch {}
      }

      const backupCode = await allocateUniqueKey('backups', 8);
      const upgraded = { ...user, backupCode };
      if (db) {
        try {
          await db.ref('backups/' + backupCode).set({ uid: user.uid, createdAt: Date.now() });
          await db.ref(`users/${user.uid}/backupCode`).set(backupCode);
        } catch {}
      }
      return upgraded;
    },

    // Restore account on another device ONLY via the 8-char Private Backup Code (NOT the 6-char friend code!)
    async loginByBackupCode(rawBackupCode) {
      const backupCode = normalizeCode(rawBackupCode, 8);
      if (backupCode.length !== 8) {
        throw new Error('請輸入完整的 8 碼私密備份碼（請勿使用 6 碼好友代碼）');
      }
      if (!db) throw new Error('目前處於離線狀態，無法驗證雲端備份碼');
      const snap = await db.ref('backups/' + backupCode).once('value');
      const entry = snap.val();
      if (!entry || !entry.uid) throw new Error('查無此 8 碼備份碼，請確認後再試');
      const userSnap = await db.ref('users/' + entry.uid).once('value');
      const u = userSnap.val();
      if (!u) throw new Error('找不到對應的使用者檔案');
      return {
        uid: u.uid || entry.uid,
        code: u.code,
        backupCode: u.backupCode || backupCode,
        name: u.name || '挑戰者',
        seal: u.seal || '學',
        mistakes: Array.isArray(u.mistakes) ? u.mistakes : null,
        bookmarks: Array.isArray(u.bookmarks) ? u.bookmarks : null,
        savedVocab: Array.isArray(u.savedVocab) ? u.savedVocab : null,
        masteredVocab: Array.isArray(u.masteredVocab) ? u.masteredVocab : null,
        examBest: (u.examBest && typeof u.examBest === 'object') ? u.examBest : null
      };
    },

    async syncUserProfile(user) {
      if (!db || !user || !user.uid || !user.code) return;
      try {
        const userRef = db.ref('users/' + user.uid);
        const patch = {
          uid: user.uid,
          code: user.code,
          name: user.name,
          seal: user.seal,
          online: true,
          lastSeen: Date.now()
        };
        if (user.backupCode) patch.backupCode = user.backupCode;
        await userRef.update(patch);
        await db.ref('codes/' + user.code).update({
          uid: user.uid,
          name: user.name,
          seal: user.seal
        });
        userRef.child('online').onDisconnect().set(false);
        userRef.child('lastSeen').onDisconnect().set(firebase.database.ServerValue.TIMESTAMP);
      } catch (e) { console.warn('syncUserProfile error', e); }
    },

    async syncMistakes(uid, mistakeArray) {
      if (!db || !uid) return;
      try {
        await db.ref(`users/${uid}/mistakes`).set(mistakeArray);
      } catch {}
    },

    async fetchMistakes(uid) {
      if (!db || !uid) return null;
      try {
        const snap = await db.ref(`users/${uid}/mistakes`).once('value');
        const val = snap.val();
        return Array.isArray(val) ? val : null;
      } catch { return null; }
    },

    async syncBookmarks(uid, bookmarkArray) {
      if (!db || !uid) return;
      try {
        await db.ref(`users/${uid}/bookmarks`).set(bookmarkArray);
      } catch {}
    },

    async fetchBookmarks(uid) {
      if (!db || !uid) return null;
      try {
        const snap = await db.ref(`users/${uid}/bookmarks`).once('value');
        const val = snap.val();
        return Array.isArray(val) ? val : null;
      } catch { return null; }
    },

    async syncStudyField(uid, field, value) {
      if (!db || !uid || !field) return;
      try {
        await db.ref(`users/${uid}/${field}`).set(value);
      } catch {}
    },

    async fetchUserCloudData(uid) {
      if (!db || !uid) return null;
      try {
        const snap = await db.ref(`users/${uid}`).once('value');
        const u = snap.val();
        if (!u) return null;
        return {
          mistakes: Array.isArray(u.mistakes) ? u.mistakes : null,
          bookmarks: Array.isArray(u.bookmarks) ? u.bookmarks : null,
          savedVocab: Array.isArray(u.savedVocab) ? u.savedVocab : null,
          masteredVocab: Array.isArray(u.masteredVocab) ? u.masteredVocab : null,
          examBest: (u.examBest && typeof u.examBest === 'object') ? u.examBest : null
        };
      } catch { return null; }
    },

    async removeFriend(meUid, friendUid) {
      if (!meUid || !friendUid) return;
      try {
        const all = JSON.parse(localStorage.getItem(LOCAL_FRIENDS_KEY) || '{}');
        if (Array.isArray(all[meUid])) {
          all[meUid] = all[meUid].filter((f) => f.uid !== friendUid);
          localStorage.setItem(LOCAL_FRIENDS_KEY, JSON.stringify(all));
        }
      } catch {}
      if (!db) return;
      await db.ref(`friends/${meUid}/${friendUid}`).remove();
      try { await db.ref(`friends/${friendUid}/${meUid}`).remove(); } catch {}
    },

    // ==================== FRIENDS (6-char Public Friend Code) ====================
    async addFriendByCode(me, rawFriendCode) {
      const code = normalizeCode(rawFriendCode, 6);
      if (code.length !== 6) throw new Error('請輸入對方的 6 碼好友代碼');
      if (code === me.code) throw new Error('不能加入自己為好友');
      if (!db) throw new Error('需要網路連線才能加入好友');

      const snap = await db.ref('codes/' + code).once('value');
      const target = snap.val();
      if (!target || !target.uid) throw new Error('找不到此 6 碼好友代碼對應的玩家');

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

      await db.ref(`friends/${me.uid}/${target.uid}`).set(friendEntryForMe);
      await db.ref(`friends/${target.uid}/${me.uid}`).set(meEntryForFriend);
      return friendEntryForMe;
    },

    watchFriends(uid, onUpdate) {
      if (!db || !uid) {
        onUpdate(readMapList(LOCAL_FRIENDS_KEY, uid));
        return () => {};
      }
      const ref = db.ref('friends/' + uid);
      const handler = async (snap) => {
        const val = snap.val() || {};
        const list = Object.values(val);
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
        try {
          const all = JSON.parse(localStorage.getItem(LOCAL_FRIENDS_KEY) || '{}');
          all[uid] = enriched;
          localStorage.setItem(LOCAL_FRIENDS_KEY, JSON.stringify(all));
        } catch {}
        onUpdate(enriched);
      };
      ref.on('value', handler);
      return () => ref.off('value', handler);
    },

    // ==================== LIVE FRIEND BATTLE INVITES ====================
    async sendBattleInvite(fromUser, toUid, roomCode, settings) {
      if (!db) throw new Error('目前無法連線至雲端');
      await db.ref(`invites/${toUid}/${roomCode}`).set({
        roomCode,
        fromUid: fromUser.uid,
        fromName: fromUser.name,
        fromSeal: fromUser.seal,
        settings,
        createdAt: Date.now()
      });
    },

    watchInvites(uid, onUpdate) {
      if (!db || !uid) return () => {};
      const ref = db.ref('invites/' + uid);
      const handler = (snap) => {
        const val = snap.val() || {};
        const now = Date.now();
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
      const bothDone = Boolean(room.host && room.host.finished && room.guest && room.guest.finished);
      if (room.status === 'closed' || room.status === 'finished' || bothDone) {
        throw new Error('此場對戰已結束，請建立新房間開始下一局');
      }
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
      await db.ref('rooms/' + code).update({ status: 'playing', startedAt: Date.now() });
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

    // ==================== BATTLE HISTORY & LEADERBOARD ====================
    async recordMatch(user, record) {
      const matchId = record.id || ('m_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6));
      const fullRecord = { ...record, id: matchId };
      upsertMapList(LOCAL_HISTORY_KEY, user.uid, fullRecord);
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
      removeMapList(LOCAL_HISTORY_KEY, uid, matchId);
      if (!db) return;
      try { await db.ref(`matches/${uid}/${matchId}`).remove(); } catch {}
    },

    async fetchHistory(uid) {
      const local = readMapList(LOCAL_HISTORY_KEY, uid);
      if (!db || !uid) return local;
      try {
        const snap = await db.ref('matches/' + uid).limitToLast(60).once('value');
        const val = snap.val();
        if (!val) return local;
        return Object.entries(val)
          .map(([key, item]) => ({ ...item, id: item.id || key }))
          .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      } catch { return local; }
    },

    // ==================== QUIZ HISTORY ====================
    async recordQuiz(user, record) {
      const uid = (user && user.uid) || 'guest';
      const quizId = record.id || ('q_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6));
      const fullRecord = { ...record, id: quizId };
      upsertMapList(LOCAL_QUIZ_HISTORY_KEY, uid, fullRecord);
      if (!db || !user || !user.uid) return fullRecord;
      try {
        await db.ref(`quizHistory/${user.uid}/${quizId}`).set(fullRecord);
      } catch (e) { console.warn('recordQuiz cloud sync error', e); }
      return fullRecord;
    },

    async deleteQuiz(uid, quizId) {
      if (!uid || !quizId) return;
      removeMapList(LOCAL_QUIZ_HISTORY_KEY, uid, quizId);
      if (!db) return;
      try { await db.ref(`quizHistory/${uid}/${quizId}`).remove(); } catch {}
    },

    async fetchQuizHistory(uid) {
      const local = readMapList(LOCAL_QUIZ_HISTORY_KEY, uid);
      if (!db || !uid) return local;
      try {
        const snap = await db.ref('quizHistory/' + uid).limitToLast(60).once('value');
        const val = snap.val();
        if (!val) return local;
        return Object.entries(val)
          .map(([key, item]) => ({ ...item, id: item.id || key }))
          .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      } catch { return local; }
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
      } catch { return []; }
    }
  };
})();
