// NTU English Arena — Minimalist Japanese Edition
// Features: 108-115 NTU A/B (16 exams), Passage-Grouped Quizzes, Mistake Notebook,
// Quiz History + Battle History Review/Delete, Separated 6-Char Friend Code & 8-Char Private Backup Code
(function () {
  const STORAGE_KEYS = {
    theme: 'ntu_arena_theme',
    user: 'ntu_arena_user_v2',
    accent: 'ntu_arena_accent',
    mistakes: 'ntu_arena_mistakes',
    bookmarks: 'ntu_arena_bookmarks',
    masteredVocab: 'ntu_arena_mastered_vocab',
    savedVocab: 'ntu_arena_saved_vocab',
    examBest: 'ntu_arena_exam_best'
  };

  const CAT_LABELS = {
    fast_all: '綜合速戰',
    vocab: '單字與片語',
    grammar: '文法與句構',
    cloze: '克漏字',
    reading: '閱讀測驗',
    all: '全題庫隨機',
    bookmarks: '我的收藏',
    mistakes: '我的錯題本'
  };

  const LEVEL_BADGE = {
    1: { label: 'L1 基礎必拿', cls: 'badge-matcha' },
    2: { label: 'L2 台大高頻', cls: 'badge-accent' },
    3: { label: 'L3 高階菁英', cls: 'badge-ochre' },
    4: { label: 'L4 片語搭配', cls: 'badge-violet' }
  };

  const state = {
    user: null,
    accent: safeGetItem(STORAGE_KEYS.accent) || 'en-US',
    mistakes: new Set(loadJson(STORAGE_KEYS.mistakes, [])),
    bookmarks: new Set(loadJson(STORAGE_KEYS.bookmarks, [])),
    masteredVocab: new Set(loadJson(STORAGE_KEYS.masteredVocab, [])),
    savedVocab: new Set(loadJson(STORAGE_KEYS.savedVocab, [])),
    examBest: loadJson(STORAGE_KEYS.examBest, {}),

    // Friends & Invites
    friends: [],
    friendsUnsub: null,
    invitesUnsub: null,

    // Battle config
    battleMode: 'pvp',
    battleRule: 'pressure',
    battleCount: 10,
    battleTime: 20,
    aiLevel: 'medium',

    // Active battle state
    roomCode: null,
    roomRole: null,
    roomUnsub: null,
    battleQuestions: [],
    battleSettings: null,
    battleIndex: 0,
    battleScore: 0,
    battleCorrect: 0,
    battleCombo: 0,
    battleAnswers: [],
    battleTimerId: null,
    battleNextTimerId: null,
    battleStartTime: 0,
    battleDurationSec: 0,
    battleTimeLeft: 20,
    battleLocked: false,
    battleFinished: false,
    battleRecordSaved: false,
    recentBattleIds: new Set(),
    lastBattleIds: new Set(),
    lastPvpOpponent: null,
    oppState: { name: '對手', seal: '敵', score: 0, progress: 0, correct: 0, finished: false },
    aiTimerId: null,

    // Study state
    vocabLevel: 'all',
    vocabCat: 'all',
    vocabMask: false,
    mistakeCat: 'all',
    bookmarkCat: 'all',

    // Quiz state
    quizFeedbackMode: 'instant',
    quizQuestions: [],
    quizIndex: 0,
    quizAnswers: {},
    quizStartTime: 0,
    quizTimerId: null,
    quizExamCode: null,
    quizTitle: '',

    // Records cache
    cachedHistory: [],
    cachedQuizHistory: []
  };

  function safeGetItem(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function safeSetItem(key, val) {
    try { localStorage.setItem(key, val); } catch {}
  }
  function loadJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }
  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  function saveSavedVocab() {
    const arr = Array.from(state.savedVocab);
    saveJson(STORAGE_KEYS.savedVocab, arr);
    if (state.user && state.user.uid) {
      window.ArenaCloud?.syncStudyField(state.user.uid, 'savedVocab', arr);
    }
  }

  function saveMasteredVocab() {
    const arr = Array.from(state.masteredVocab);
    saveJson(STORAGE_KEYS.masteredVocab, arr);
    if (state.user && state.user.uid) {
      window.ArenaCloud?.syncStudyField(state.user.uid, 'masteredVocab', arr);
    }
  }

  function saveExamBest() {
    saveJson(STORAGE_KEYS.examBest, state.examBest);
    if (state.user && state.user.uid) {
      window.ArenaCloud?.syncStudyField(state.user.uid, 'examBest', state.examBest);
    }
  }

  function saveMistakes() {
    const arr = Array.from(state.mistakes);
    saveJson(STORAGE_KEYS.mistakes, arr);
    if (state.user && state.user.uid) {
      window.ArenaCloud?.syncMistakes(state.user.uid, arr);
    }
    updateMistakeCountBadge();
  }

  function updateMistakeCountBadge() {
    const el = $('mistakeCountLabel');
    if (el) el.textContent = `${state.mistakes.size} 題`;
  }

  function saveBookmarks() {
    const arr = Array.from(state.bookmarks);
    saveJson(STORAGE_KEYS.bookmarks, arr);
    if (state.user && state.user.uid) {
      window.ArenaCloud?.syncBookmarks(state.user.uid, arr);
    }
    updateBookmarkCountBadge();
  }

  function updateBookmarkCountBadge() {
    const el = $('bookmarkCountLabel');
    if (el) el.textContent = `${state.bookmarks.size} 題`;
  }

  function toggleBookmark(qid) {
    if (!qid) return false;
    let saved = false;
    if (state.bookmarks.has(qid)) {
      state.bookmarks.delete(qid);
      showToast('已從我的收藏移除');
      saved = false;
    } else {
      state.bookmarks.add(qid);
      showToast('已加入我的收藏');
      saved = true;
    }
    saveBookmarks();
    return saved;
  }

  const BOOKMARK_SVG = '<svg class="svg-icon" viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>';

  function renderBookmarkBtnHtml(qid) {
    const saved = state.bookmarks.has(qid);
    return `<button class="bookmark-btn q-bookmark-toggle ${saved ? 'is-saved' : ''}" data-qid="${escapeHtml(qid)}" type="button" aria-pressed="${saved ? 'true' : 'false'}">${BOOKMARK_SVG}<span>${saved ? '已收藏' : '收藏'}</span></button>`;
  }

  function syncBookmarkButtonEl(btn, qid) {
    if (!btn) return;
    const saved = Boolean(qid && state.bookmarks.has(qid));
    btn.classList.toggle('is-saved', saved);
    btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
    const span = btn.querySelector('span');
    if (span) span.textContent = saved ? '已收藏' : '收藏';
    else btn.innerHTML = `${BOOKMARK_SVG}<span>${saved ? '已收藏' : '收藏'}</span>`;
  }

  function bindBookmarkButtons(container, onAfterToggle) {
    if (!container) return;
    container.querySelectorAll('.q-bookmark-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qid = btn.dataset.qid;
        toggleBookmark(qid);
        syncBookmarkButtonEl(btn, qid);
        if (typeof onAfterToggle === 'function') onAfterToggle(qid);
      });
    });
  }

  function $(id) { return document.getElementById(id); }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatStemHtml(str) {
    return escapeHtml(str).replace(/\*\*(.+?)\*\*/g, '<mark class="stem-highlight">$1</mark>');
  }

  function formatPassageHtml(passage, currentNum) {
    const raw = `${passage.title ? passage.title + '\n\n' : ''}${passage.text || ''}`;
    let html = escapeHtml(raw);
    if (currentNum) {
      const n = String(currentNum);
      // Highlight (23), [23], _23_, __23__
      const re = new RegExp(`(\\(\\s*${n}\\s*\\)|\\[\\s*${n}\\s*\\]|_+\\s*${n}\\s*_+)`, 'g');
      html = html.replace(re, '<span class="blank-focus">$1</span>');
    }
    return html;
  }

  function renderReviewOptionsHtml(q, chosenIdx) {
    const letters = ['A', 'B', 'C', 'D'];
    return `<div class="review-opts">${q.options.map((opt, i) => {
      const isAns = i === q.answer;
      const isChosenWrong = i === chosenIdx && !isAns;
      const cls = isAns ? 'is-correct' : (isChosenWrong ? 'is-wrong' : '');
      const tag = isAns ? '（正解）' : (isChosenWrong ? '（你的選擇）' : '');
      return `<div class="review-opt ${cls}">(${letters[i]}) ${escapeHtml(opt)}${tag}</div>`;
    }).join('')}</div>`;
  }

  function getQuestions() {
    return (window.NTU_EXAM_BANK && window.NTU_EXAM_BANK.questions) || [];
  }

  function getPassageMap() {
    if (!window._passageMap) {
      window._passageMap = {};
      const list = (window.NTU_EXAM_BANK && window.NTU_EXAM_BANK.passages) || [];
      list.forEach((p) => { window._passageMap[p.id] = p; });
    }
    return window._passageMap;
  }

  function getQuestionMap() {
    if (!window._questionMap) {
      window._questionMap = {};
      getQuestions().forEach((q) => { window._questionMap[q.id] = q; });
    }
    return window._questionMap;
  }

  function getPassageQuestionsMap() {
    if (!window._passageQuestionsMap) {
      window._passageQuestionsMap = {};
      getQuestions().forEach((q) => {
        if (q.passageId) {
          if (!window._passageQuestionsMap[q.passageId]) window._passageQuestionsMap[q.passageId] = [];
          window._passageQuestionsMap[q.passageId].push(q);
        }
      });
      Object.values(window._passageQuestionsMap).forEach((arr) => arr.sort((a, b) => a.num - b.num));
    }
    return window._passageQuestionsMap;
  }

  function getVocabList() {
    return window.NTU_VOCAB_BANK || [];
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast(successMsg),
        () => showToast(`代碼：${text}`)
      );
    } else {
      showToast(`代碼：${text}`);
    }
  }

  function formatBackupDisplay(code) {
    if (!code || code.length !== 8) return code || '--------';
    return `${code.slice(0, 4)}-${code.slice(4)}`;
  }

  function formatDurationMMSS(totalSec) {
    const s = Math.max(0, Math.round(Number(totalSec) || 0));
    const m = String(Math.floor(s / 60)).padStart(2, '0');
    const r = String(s % 60).padStart(2, '0');
    return `${m}:${r}`;
  }

  function formatBattleRuleLabel(rule, timeLimit) {
    const isCount = rule === 'count_only';
    const timeTxt = Number(timeLimit) > 0 ? `每題 ${timeLimit} 秒` : '不限時';
    return `${isCount ? '純題數' : '壓力賽'}・${timeTxt}`;
  }

  // ==================== PASSAGE-GROUP ATOMIC SELECTION ====================
  // Ensures Cloze & Reading passages are ALWAYS kept together as whole contiguous groups in order!
  function buildGroupedSelection(pool, targetCount, strictLimit = false) {
    const pMap = getPassageQuestionsMap();
    const seenPassages = new Set();
    const units = [];

    pool.forEach((q) => {
      if (q.passageId) {
        if (seenPassages.has(q.passageId)) return;
        seenPassages.add(q.passageId);
        // Pull the FULL passage group in ascending question order so no surrounding questions are missed
        const fullGroup = pMap[q.passageId] || [q];
        units.push(fullGroup);
      } else {
        units.push([q]);
      }
    });

    const shuffledUnits = shuffle(units);
    const selected = [];
    for (const unit of shuffledUnits) {
      if (strictLimit) {
        // For battles with fixed count: prefer units that fit, or if empty take the unit
        if (selected.length >= targetCount) break;
        if (selected.length > 0 && selected.length + unit.length > targetCount) {
          // Try to find a smaller unit first; skip this oversized one unless we still need more
          continue;
        }
        selected.push(...unit);
      } else {
        // For quizzes: always include complete passage groups; stop once we reach/exceed targetCount
        if (selected.length >= targetCount) break;
        selected.push(...unit);
      }
    }

    // Fallback for strictLimit if skipping oversized units left us short (e.g. 5-question battle on 6-question passages)
    if (strictLimit && selected.length < targetCount) {
      const pickedIds = new Set(selected.map((q) => q.id));
      for (const unit of shuffledUnits) {
        if (selected.length >= targetCount) break;
        const fresh = unit.filter((q) => !pickedIds.has(q.id));
        if (!fresh.length) continue;
        for (const q of fresh) {
          if (selected.length >= targetCount) break;
          selected.push(q);
          pickedIds.add(q.id);
        }
      }
    }

    return selected;
  }

  // Picks fresh battle questions/passage-groups that do NOT repeat the previous battle's questions
  function pickFreshBattleQuestions(pool, targetCount) {
    if (!pool.length) return [];
    const poolIds = new Set(pool.map((q) => q.id));

    // Identify passageIds that were recently used
    const recentPassages = new Set();
    const lastPassages = new Set();
    pool.forEach((q) => {
      if (q.passageId) {
        if (state.recentBattleIds.has(q.id)) recentPassages.add(q.passageId);
        if (state.lastBattleIds.has(q.id)) lastPassages.add(q.passageId);
      }
    });

    // 1. Prefer completely unseen questions/passages
    let unseenPool = pool.filter((q) =>
      !state.recentBattleIds.has(q.id) && (!q.passageId || !recentPassages.has(q.passageId))
    );

    // 2. If unseen pool is too small, reset history for this pool while still avoiding the immediately previous battle
    if (unseenPool.length < Math.min(targetCount, pool.length)) {
      poolIds.forEach((id) => state.recentBattleIds.delete(id));
      unseenPool = pool.filter((q) =>
        !state.lastBattleIds.has(q.id) && (!q.passageId || !lastPassages.has(q.passageId))
      );
    }

    // 3. Pick from unseenPool first, then top up from full pool only if the entire category is smaller than targetCount
    let picked = unseenPool.length ? buildGroupedSelection(unseenPool, targetCount, true) : [];
    if (picked.length < targetCount && picked.length < pool.length) {
      const pickedSet = new Set(picked.map((q) => q.id));
      const remainderPool = pool.filter((q) => !pickedSet.has(q.id));
      const extra = buildGroupedSelection(remainderPool, targetCount - picked.length, true);
      picked = picked.concat(extra);
    }

    // Record picked IDs so the next battle always rotates to fresh questions
    state.lastBattleIds = new Set(picked.map((q) => q.id));
    picked.forEach((q) => state.recentBattleIds.add(q.id));
    return picked;
  }

  // ==================== ZOOM & DOUBLE-TAP GUARD ====================
  function initZoomGuard() {
    ['gesturestart', 'gesturechange', 'gestureend'].forEach((evt) => {
      document.addEventListener(evt, (e) => e.preventDefault(), { passive: false });
    });
    document.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length > 1) e.preventDefault();
    }, { passive: false });
    document.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches.length > 1) e.preventDefault();
    }, { passive: false });
    document.addEventListener('dblclick', (e) => {
      e.preventDefault();
    }, { passive: false });
  }

  // ==================== THEME ====================
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    safeSetItem(STORAGE_KEYS.theme, theme);
    const meta = $('metaThemeColor');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#111315' : '#F5F2EB');
    $('themeIconSun')?.classList.toggle('hidden', theme !== 'dark');
    $('themeIconMoon')?.classList.toggle('hidden', theme === 'dark');
  }

  function initTheme() {
    const saved = safeGetItem(STORAGE_KEYS.theme);
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(saved || (prefersDark ? 'dark' : 'light'));
    $('themeToggleBtn').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      applyTheme(cur === 'dark' ? 'light' : 'dark');
    });
  }

  // ==================== TTS PRONUNCIATION ====================
  function speakWord(text) {
    if (!('speechSynthesis' in window)) {
      showToast('此瀏覽器不支援語音朗讀');
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = state.accent;
    u.rate = 0.92;
    window.speechSynthesis.speak(u);
  }

  // ==================== AUTH (6-CHAR FRIEND CODE + 8-CHAR PRIVATE BACKUP CODE) ====================
  let onboardingSeal = '學';
  let settingsSeal = '學';
  let backupCodeVisible = false;

  function openLoginModal() {
    $('loginModal').classList.remove('hidden');
  }

  function closeLoginModal() {
    $('loginModal').classList.add('hidden');
  }

  function openSettingsModal() {
    if (!state.user) { openLoginModal(); return; }
    $('settingsMyCode').textContent = state.user.code || '------';
    backupCodeVisible = false;
    $('settingsBackupCode').textContent = '••••-••••';
    $('toggleBackupVisibilityBtn').textContent = '顯示';
    $('settingsNickname').value = state.user.name || '';
    settingsSeal = state.user.seal || '學';
    $('settingsSealGrid').querySelectorAll('.seal-opt').forEach((b) => {
      b.classList.toggle('active', b.dataset.seal === settingsSeal);
    });
    $('switchCodeInput').value = '';
    $('settingsModal').classList.remove('hidden');
  }

  function closeSettingsModal() {
    $('settingsModal').classList.add('hidden');
  }

  async function setLoggedInUser(user) {
    // Ensure legacy accounts automatically receive a unique 8-char private backupCode
    const upgraded = await window.ArenaCloud.ensureBackupCode(user);
    state.user = upgraded;
    saveJson(STORAGE_KEYS.user, upgraded);
    $('topUserSeal').textContent = upgraded.seal || '學';
    $('topUserName').textContent = upgraded.name;
    window.ArenaCloud?.syncUserProfile(upgraded);

    // Sync ALL cloud study data (mistakes, bookmarks, savedVocab, masteredVocab, examBest)
    const cloudData = await window.ArenaCloud.fetchUserCloudData(upgraded.uid);
    const cloudMistakes = Array.isArray(upgraded.mistakes) ? upgraded.mistakes : cloudData?.mistakes;
    if (Array.isArray(cloudMistakes) && cloudMistakes.length) {
      cloudMistakes.forEach((id) => state.mistakes.add(id));
      saveJson(STORAGE_KEYS.mistakes, Array.from(state.mistakes));
    }

    const cloudBookmarks = Array.isArray(upgraded.bookmarks) ? upgraded.bookmarks : cloudData?.bookmarks;
    if (Array.isArray(cloudBookmarks) && cloudBookmarks.length) {
      cloudBookmarks.forEach((id) => state.bookmarks.add(id));
      saveJson(STORAGE_KEYS.bookmarks, Array.from(state.bookmarks));
    }

    const cloudSavedVocab = Array.isArray(upgraded.savedVocab) ? upgraded.savedVocab : cloudData?.savedVocab;
    if (Array.isArray(cloudSavedVocab) && cloudSavedVocab.length) {
      cloudSavedVocab.forEach((w) => state.savedVocab.add(w));
      saveJson(STORAGE_KEYS.savedVocab, Array.from(state.savedVocab));
    }

    const cloudMasteredVocab = Array.isArray(upgraded.masteredVocab) ? upgraded.masteredVocab : cloudData?.masteredVocab;
    if (Array.isArray(cloudMasteredVocab) && cloudMasteredVocab.length) {
      cloudMasteredVocab.forEach((w) => state.masteredVocab.add(w));
      saveJson(STORAGE_KEYS.masteredVocab, Array.from(state.masteredVocab));
    }

    const cloudExamBest = (upgraded.examBest && typeof upgraded.examBest === 'object') ? upgraded.examBest : cloudData?.examBest;
    if (cloudExamBest && typeof cloudExamBest === 'object') {
      Object.entries(cloudExamBest).forEach(([k, v]) => {
        state.examBest[k] = Math.max(state.examBest[k] || 0, Number(v) || 0);
      });
      saveJson(STORAGE_KEYS.examBest, state.examBest);
    }

    updateMistakeCountBadge();
    updateBookmarkCountBadge();
    renderVocabList();
    renderExamPaperGrid();
    renderMistakeNotebook();
    renderBookmarkList();
    bindFriendsAndInvites();
    refreshRecordsTab();
  }

  function bindFriendsAndInvites() {
    if (state.friendsUnsub) { state.friendsUnsub(); state.friendsUnsub = null; }
    if (state.invitesUnsub) { state.invitesUnsub(); state.invitesUnsub = null; }
    if (!state.user || !state.user.uid) return;

    state.friendsUnsub = window.ArenaCloud.watchFriends(state.user.uid, (list) => {
      state.friends = list;
      renderFriendsList();
    });

    state.invitesUnsub = window.ArenaCloud.watchInvites(state.user.uid, (invites) => {
      renderLiveInviteBanner(invites);
    });
  }

  function renderLiveInviteBanner(invites) {
    const banner = $('liveInviteBanner');
    if (!invites || !invites.length || state.roomCode) {
      banner.classList.add('hidden');
      banner.innerHTML = '';
      return;
    }
    const inv = invites[0];
    const s = inv.settings || {};
    banner.innerHTML = `
      <div class="stack-sm">
        <div class="row-between">
          <div class="row-wrap" style="gap:9px;">
            <span class="hanko-seal">${escapeHtml(inv.fromSeal || '友')}</span>
            <div>
              <strong style="font-size:14px;">${escapeHtml(inv.fromName || '好友')} 邀請你即時對戰</strong>
              <div class="body-muted">${escapeHtml(s.categoryLabel || '綜合')} · ${s.count || 10} 題 · ${formatBattleRuleLabel(s.rule, s.timeLimit)}</div>
            </div>
          </div>
          <span class="badge badge-shu">對戰邀請</span>
        </div>
        <div class="btn-grid-2">
          <button id="acceptInviteBtn" class="btn btn-primary btn-sm" style="width:100%;" type="button">接受挑戰</button>
          <button id="dismissInviteBtn" class="btn btn-secondary btn-sm" style="width:100%;" type="button">略過</button>
        </div>
      </div>
    `;
    banner.classList.remove('hidden');

    $('acceptInviteBtn').addEventListener('click', async () => {
      await window.ArenaCloud.dismissInvite(state.user.uid, inv.roomCode);
      banner.classList.add('hidden');
      switchTab('battle');
      joinPvpRoom(inv.roomCode);
    });
    $('dismissInviteBtn').addEventListener('click', async () => {
      await window.ArenaCloud.dismissInvite(state.user.uid, inv.roomCode);
      banner.classList.add('hidden');
    });
  }

  function renderFriendsList() {
    const el = $('friendsListContainer');
    if (!el) return;
    if (!state.friends.length) {
      el.innerHTML = `<p class="body-muted">尚未新增好友。點擊「複製好友碼」分享給朋友，或輸入對方的 6 碼好友代碼加入。</p>`;
      return;
    }
    el.innerHTML = state.friends.map((f) => `
      <div class="list-item">
        <div class="row-wrap" style="gap:10px; min-width:0;">
          <span class="hanko-seal indigo">${escapeHtml(f.seal || '友')}</span>
          <div style="min-width:0;">
            <div style="display:flex; align-items:center; gap:6px;">
              <strong style="font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(f.name)}</strong>
              <span class="status-dot ${f.online ? '' : 'offline'}" title="${f.online ? '線上' : '離線'}"></span>
            </div>
            <div class="body-muted" style="font-size:11.5px; font-family:ui-monospace,monospace; letter-spacing:0.08em;">${escapeHtml(f.code)} · ${f.online ? '線上' : '離線'}</div>
          </div>
        </div>
        <div class="row-wrap" style="gap:6px; flex-shrink:0;">
          <button class="btn btn-primary btn-sm challenge-friend-btn" data-fuid="${escapeHtml(f.uid)}" data-fname="${escapeHtml(f.name)}" type="button">邀請對戰</button>
          <button class="btn btn-secondary btn-sm remove-friend-btn" data-fuid="${escapeHtml(f.uid)}" data-fname="${escapeHtml(f.name)}" type="button" style="color:var(--shu); border-color:var(--shu-border); padding:5px 9px;">刪除</button>
        </div>
      </div>
    `).join('');

    el.querySelectorAll('.challenge-friend-btn').forEach((btn) => {
      btn.addEventListener('click', () => challengeFriend(btn.dataset.fuid, btn.dataset.fname));
    });

    el.querySelectorAll('.remove-friend-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const fuid = btn.dataset.fuid;
        const fname = btn.dataset.fname || '好友';
        if (!fuid || !state.user) return;
        if (!window.confirm(`確定要刪除好友「${fname}」嗎？`)) return;
        try {
          await window.ArenaCloud.removeFriend(state.user.uid, fuid);
          showToast(`已刪除好友 ${fname}`);
        } catch (err) {
          showToast(err.message || '刪除好友失敗');
        }
      });
    });
  }

  async function challengeFriend(friendUid, friendName) {
    if (!state.user) { openLoginModal(); return; }
    const cat = $('battleCategorySelect').value;
    const pool = filterQuestions(cat);
    const picked = pickFreshBattleQuestions(pool, state.battleCount);
    if (picked.length < Math.min(state.battleCount, 3)) {
      showToast(`此分類題目不足`);
      return;
    }
    const settings = {
      rule: state.battleRule,
      count: picked.length,
      timeLimit: state.battleTime,
      category: cat,
      categoryLabel: getCategoryLabel(cat)
    };
    try {
      const code = await window.ArenaCloud.createRoom(state.user, settings, picked.map((q) => q.id));
      await window.ArenaCloud.sendBattleInvite(state.user, friendUid, code, settings);
      state.roomCode = code;
      state.roomRole = 'host';
      state.lastPvpOpponent = { uid: friendUid, name: friendName };
      enterLobby(code);
      showToast(`已向 ${friendName} 發送對戰邀請`);
    } catch (err) {
      showToast(err.message || '發送邀請失敗');
    }
  }

  function initAuth() {
    $('authModeTabs').querySelectorAll('.seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const mode = b.dataset.amode;
        $('authModeTabs').querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
        $('authNewPanel').classList.toggle('hidden', mode !== 'new');
        $('authRecoverPanel').classList.toggle('hidden', mode !== 'recover');
      });
    });

    $('sealGrid').querySelectorAll('.seal-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        onboardingSeal = btn.dataset.seal;
        $('sealGrid').querySelectorAll('.seal-opt').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    $('settingsSealGrid').querySelectorAll('.seal-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        settingsSeal = btn.dataset.seal;
        $('settingsSealGrid').querySelectorAll('.seal-opt').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    $('createProfileBtn').addEventListener('click', async () => {
      const name = $('loginNickname').value.trim();
      if (!name) { showToast('請輸入玩家暱稱'); return; }
      try {
        $('createProfileBtn').disabled = true;
        const user = await window.ArenaCloud.registerNewUser(name, onboardingSeal);
        await setLoggedInUser(user);
        closeLoginModal();
        showToast(`建立完成！請至個人設定備份 8 碼私密備份碼`);
        checkUrlRoomInvite();
      } catch (err) {
        showToast(err.message || '建立失敗，請稍後再試');
      } finally {
        $('createProfileBtn').disabled = false;
      }
    });

    $('recoverProfileBtn').addEventListener('click', async () => {
      try {
        $('recoverProfileBtn').disabled = true;
        const user = await window.ArenaCloud.loginByBackupCode($('recoverCodeInput').value);
        await setLoggedInUser(user);
        closeLoginModal();
        showToast(`歡迎回來，${user.name}`);
        checkUrlRoomInvite();
      } catch (err) {
        showToast(err.message || '8 碼備份碼驗證失敗');
      } finally {
        $('recoverProfileBtn').disabled = false;
      }
    });

    $('userProfileBtn').addEventListener('click', openSettingsModal);
    $('openSettingsFromRecordsBtn').addEventListener('click', openSettingsModal);
    $('closeSettingsBtn').addEventListener('click', closeSettingsModal);

    $('settingsCopyCodeBtn').addEventListener('click', () => {
      if (state.user?.code) copyText(state.user.code, `已複製 6 碼好友代碼：${state.user.code}`);
    });
    $('copyMyCodeQuickBtn').addEventListener('click', () => {
      if (state.user?.code) copyText(state.user.code, `已複製 6 碼好友代碼：${state.user.code}`);
    });

    $('toggleBackupVisibilityBtn').addEventListener('click', () => {
      backupCodeVisible = !backupCodeVisible;
      $('settingsBackupCode').textContent = backupCodeVisible
        ? formatBackupDisplay(state.user?.backupCode)
        : '••••-••••';
      $('toggleBackupVisibilityBtn').textContent = backupCodeVisible ? '隱藏' : '顯示';
    });

    $('settingsCopyBackupBtn').addEventListener('click', () => {
      if (state.user?.backupCode) {
        copyText(state.user.backupCode, '已複製 8 碼私密備份碼（請妥善保存勿外流）');
      }
    });

    $('settingsCopyMagicLinkBtn')?.addEventListener('click', () => {
      if (state.user?.backupCode) {
        const url = `${window.location.origin}${window.location.pathname}#backup=${state.user.backupCode}`;
        copyText(url, '已複製快速登入網址（請妥善保存，開啟即可一鍵還原帳號）');
      }
    });

    $('saveSettingsBtn').addEventListener('click', async () => {
      const newName = $('settingsNickname').value.trim();
      if (!newName) { showToast('暱稱不可為空'); return; }
      const updated = { ...state.user, name: newName, seal: settingsSeal };
      await setLoggedInUser(updated);
      closeSettingsModal();
      showToast('已更新個人資料');
    });

    $('switchCodeBtn').addEventListener('click', async () => {
      try {
        $('switchCodeBtn').disabled = true;
        const user = await window.ArenaCloud.loginByBackupCode($('switchCodeInput').value);
        await setLoggedInUser(user);
        closeSettingsModal();
        showToast(`已切換帳號：${user.name}`);
      } catch (err) {
        showToast(err.message || '查無此 8 碼私密備份碼');
      } finally {
        $('switchCodeBtn').disabled = false;
      }
    });

    $('addFriendBtn').addEventListener('click', async () => {
      if (!state.user) { openLoginModal(); return; }
      const raw = $('addFriendCodeInput').value;
      try {
        $('addFriendBtn').disabled = true;
        const added = await window.ArenaCloud.addFriendByCode(state.user, raw);
        $('addFriendCodeInput').value = '';
        showToast(`已加入好友：${added.name}`);
      } catch (err) {
        showToast(err.message || '加入好友失敗');
      } finally {
        $('addFriendBtn').disabled = false;
      }
    });

    // Check magic backup hash link (#backup=XXXXXXXX) for 1-tap restore (e.g. incognito or new device)
    const hashMatch = window.location.hash.match(/backup=([A-Za-z0-9-]{8,9})/);
    if (hashMatch) {
      const rawCode = hashMatch[1];
      window.history.replaceState({}, '', window.location.pathname + window.location.search);
      window.ArenaCloud.loginByBackupCode(rawCode)
        .then(async (user) => {
          await setLoggedInUser(user);
          closeLoginModal();
          showToast(`已透過快速登入網址還原帳號：${user.name}`);
          setTimeout(checkUrlRoomInvite, 400);
        })
        .catch(() => {
          const savedUser = loadJson(STORAGE_KEYS.user, null);
          if (savedUser && savedUser.uid && savedUser.code && savedUser.name) {
            setLoggedInUser(savedUser).then(() => setTimeout(checkUrlRoomInvite, 400));
          } else {
            openLoginModal();
          }
        });
      return;
    }

    const savedUser = loadJson(STORAGE_KEYS.user, null);
    if (savedUser && savedUser.uid && savedUser.code && savedUser.name) {
      setLoggedInUser(savedUser).then(() => setTimeout(checkUrlRoomInvite, 400));
    } else {
      openLoginModal();
    }
  }

  function checkUrlRoomInvite() {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    if (room && /^\d{6}$/.test(room) && state.user && !state.roomCode) {
      $('joinRoomInput').value = room;
      switchTab('battle');
      joinPvpRoom(room);
      window.history.replaceState({}, '', window.location.pathname);
    }
  }

  // ==================== NAVIGATION ====================
  function switchTab(tab) {
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + tab));
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (tab === 'records') refreshRecordsTab();
    if (tab === 'quiz') renderExamPaperGrid();
    if (tab === 'study') {
      renderMistakeNotebook();
      renderBookmarkList();
    }
  }

  function initNav() {
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
  }

  // ==================== QUESTION POOL FILTER ====================
  function filterQuestions(category, difficulty = 'all') {
    let pool = getQuestions();
    if (category === 'fast_all') {
      pool = pool.filter((q) => q.category === 'vocab' || q.category === 'grammar');
    } else if (category === 'bookmarks') {
      pool = pool.filter((q) => state.bookmarks.has(q.id));
    } else if (category === 'mistakes') {
      pool = pool.filter((q) => state.mistakes.has(q.id));
    } else if (category && category.startsWith('exam:')) {
      const code = category.slice(5);
      pool = pool.filter((q) => q.exam === code);
    } else if (category && category !== 'all') {
      pool = pool.filter((q) => q.category === category);
    }
    if (difficulty && difficulty !== 'all') {
      const d = Number(difficulty);
      pool = pool.filter((q) => Number(q.difficulty) === d);
    }
    return pool;
  }

  function getCategoryLabel(catVal) {
    if (catVal.startsWith('exam:')) {
      const code = catVal.slice(5);
      const ex = (window.NTU_EXAM_BANK?.exams || []).find((e) => e.code === code);
      return ex ? ex.label : code;
    }
    return CAT_LABELS[catVal] || catVal;
  }

  function populateDynamicExamOptions() {
    const sel = $('battleCategorySelect');
    const exams = window.NTU_EXAM_BANK?.exams || [];
    if (!sel || !exams.length) return;
    // Append all exam papers dynamically
    exams.forEach((ex) => {
      const opt = document.createElement('option');
      opt.value = 'exam:' + ex.code;
      opt.textContent = ex.label;
      sel.appendChild(opt);
    });
  }

  // ==================== BATTLE ENGINE ====================
  function showBattleScreen(screen) {
    ['battle-setup', 'battle-lobby', 'battle-arena', 'battle-result'].forEach((id) => {
      $(id).classList.toggle('hidden', id !== screen);
    });
  }

  function initBattleSetup() {
    populateDynamicExamOptions();

    $('battleModeGroup').querySelectorAll('.seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.battleMode = b.dataset.bmode;
        $('battleModeGroup').querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
        $('pvpActionBox').classList.toggle('hidden', state.battleMode !== 'pvp');
        $('aiActionBox').classList.toggle('hidden', state.battleMode !== 'ai');
      });
    });

    $('battleRuleGroup').querySelectorAll('.seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.battleRule = b.dataset.brule;
        $('battleRuleGroup').querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
        const isCountOnly = state.battleRule === 'count_only';
        const unlimitedBtn = $('battleTimeUnlimitedBtn');
        const timeGroup = $('battleTimeGroup');
        if (unlimitedBtn) unlimitedBtn.classList.toggle('hidden', !isCountOnly);
        if (timeGroup) timeGroup.classList.toggle('seg-group-4', isCountOnly);
        // Pressure mode requires a per-question time limit (cannot be 0/unlimited)
        if (!isCountOnly && state.battleTime === 0) {
          state.battleTime = 20;
          timeGroup.querySelectorAll('.seg-btn').forEach((x) => {
            x.classList.toggle('active', Number(x.dataset.btime) === 20);
          });
        }
      });
    });

    $('battleCountGroup').querySelectorAll('.seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.battleCount = Number(b.dataset.bcount);
        $('battleCountGroup').querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      });
    });

    $('battleTimeGroup').querySelectorAll('.seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.battleTime = Number(b.dataset.btime);
        $('battleTimeGroup').querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      });
    });

    $('aiLevelGroup').querySelectorAll('.seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.aiLevel = b.dataset.ailevel;
        $('aiLevelGroup').querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      });
    });

    $('createRoomBtn').addEventListener('click', createPvpRoom);
    $('joinRoomBtn').addEventListener('click', () => joinPvpRoom($('joinRoomInput').value));
    $('startAiBattleBtn').addEventListener('click', startAiBattle);

    $('leaveLobbyBtn').addEventListener('click', async () => {
      if (state.roomCode && state.roomRole) {
        await window.ArenaCloud.leaveRoom(state.roomCode, state.roomRole);
      }
      cleanupRoomWatch();
      showBattleScreen('battle-setup');
    });

    $('copyRoomLinkBtn').addEventListener('click', () => {
      if (!state.roomCode) return;
      const url = `${window.location.origin}${window.location.pathname}?room=${state.roomCode}`;
      copyText(url, '已複製對戰邀請連結');
    });

    $('hostStartBattleBtn').addEventListener('click', async () => {
      if (!state.roomCode) return;
      await window.ArenaCloud.startRoom(state.roomCode);
    });

    $('battleAgainBtn').addEventListener('click', () => {
      const wasMode = state.battleMode;
      const prevRole = state.roomRole;
      const prevOpp = state.lastPvpOpponent;
      cleanupRoomWatch();
      if (wasMode === 'ai') {
        startAiBattle();
      } else if (prevOpp && prevOpp.uid && state.friends.some((f) => f.uid === prevOpp.uid)) {
        // Start a brand-new room with brand-new questions and re-invite the friend!
        challengeFriend(prevOpp.uid, prevOpp.name || '好友');
      } else if (prevRole === 'host') {
        createPvpRoom();
      } else {
        showBattleScreen('battle-setup');
        showToast('請建立新房間或等待好友發起新一局');
      }
    });

    $('battleBackBtn').addEventListener('click', () => {
      cleanupRoomWatch();
      showBattleScreen('battle-setup');
    });

    $('saveAllWrongBtn').addEventListener('click', () => {
      let added = 0;
      state.battleAnswers.forEach((a) => {
        if (!a.isCorrect) { state.mistakes.add(a.q.id); added++; }
      });
      saveMistakes();
      showToast(added > 0 ? `已將 ${added} 題錯題收入錯題本` : '本場全對，無錯題可收錄');
    });

    $('battleBookmarkBtn')?.addEventListener('click', () => {
      const q = state.battleQuestions[state.battleIndex];
      if (!q) return;
      toggleBookmark(q.id);
      syncBookmarkButtonEl($('battleBookmarkBtn'), q.id);
    });
  }

  function cleanupRoomWatch() {
    if (state.roomUnsub) { state.roomUnsub(); state.roomUnsub = null; }
    clearInterval(state.battleTimerId);
    clearTimeout(state.battleNextTimerId);
    clearTimeout(state.aiTimerId);
    state.roomCode = null;
    state.roomRole = null;
    const joinInput = $('joinRoomInput');
    if (joinInput) joinInput.value = '';
  }

  async function createPvpRoom() {
    if (!state.user) { openLoginModal(); return; }
    const cat = $('battleCategorySelect').value;
    const pool = filterQuestions(cat);
    const picked = pickFreshBattleQuestions(pool, state.battleCount);
    if (!picked.length) { showToast('此分類暫無題目'); return; }
    const settings = {
      rule: state.battleRule,
      count: picked.length,
      timeLimit: state.battleTime,
      category: cat,
      categoryLabel: getCategoryLabel(cat)
    };
    try {
      $('createRoomBtn').disabled = true;
      const code = await window.ArenaCloud.createRoom(state.user, settings, picked.map((q) => q.id));
      state.roomCode = code;
      state.roomRole = 'host';
      state.lastPvpOpponent = null;
      enterLobby(code);
    } catch (err) {
      showToast(err.message || '建立房間失敗');
    } finally {
      $('createRoomBtn').disabled = false;
    }
  }

  async function joinPvpRoom(code) {
    if (!state.user) { openLoginModal(); return; }
    try {
      $('joinRoomBtn').disabled = true;
      const res = await window.ArenaCloud.joinRoom(code, state.user);
      state.roomCode = res.room.code;
      state.roomRole = res.role;
      enterLobby(res.room.code);
    } catch (err) {
      showToast(err.message || '加入房間失敗');
    } finally {
      $('joinRoomBtn').disabled = false;
    }
  }

  function enterLobby(code) {
    $('liveInviteBanner').classList.add('hidden');
    showBattleScreen('battle-lobby');
    $('lobbyRoomCode').textContent = code;
    if (state.roomUnsub) state.roomUnsub();
    let battleLaunched = false;

    state.roomUnsub = window.ArenaCloud.watchRoom(code, (room) => {
      if (!room || room.status === 'closed') {
        showToast('房間已關閉');
        cleanupRoomWatch();
        showBattleScreen('battle-setup');
        return;
      }

      const s = room.settings || {};
      $('lobbySettingsSummary').innerHTML = `
        <span class="badge badge-accent">${escapeHtml(s.categoryLabel || '綜合')}</span>
        <span class="badge">${s.count || 10} 題</span>
        <span class="badge ${s.rule === 'count_only' ? 'badge-matcha' : 'badge-shu'}">${formatBattleRuleLabel(s.rule, s.timeLimit)}</span>
      `;

      const host = room.host;
      const guest = room.guest;
      $('lobbyPlayersList').innerHTML = `
        <div class="list-item">
          <div class="row-wrap" style="gap:9px;">
            <span class="hanko-seal">${escapeHtml(host.seal || '主')}</span>
            <strong>${escapeHtml(host.name)}</strong>
            <span class="badge badge-matcha">房主</span>
          </div>
          <span class="badge badge-matcha">就緒</span>
        </div>
        <div class="list-item">
          <div class="row-wrap" style="gap:9px;">
            ${guest ? `<span class="hanko-seal indigo">${escapeHtml(guest.seal || '客')}</span><strong>${escapeHtml(guest.name)}</strong><span class="badge badge-accent">挑戰者</span>` : '<span class="body-muted">等待對手進入房間…</span>'}
          </div>
          <span class="badge ${guest ? 'badge-matcha' : ''}">${guest ? '就緒' : '空席'}</span>
        </div>
      `;

      if (state.roomRole === 'host') {
        $('hostStartBattleBtn').classList.remove('hidden');
        $('guestWaitMsg').classList.add('hidden');
        $('hostStartBattleBtn').disabled = !guest;
        $('hostStartBattleBtn').textContent = guest ? '雙方就緒・開始對戰' : '等待對手進入房間…';
      } else {
        $('hostStartBattleBtn').classList.add('hidden');
        $('guestWaitMsg').classList.remove('hidden');
      }

      const opp = state.roomRole === 'host' ? room.guest : room.host;
      if (opp) {
        if (opp.uid) state.lastPvpOpponent = { uid: opp.uid, name: opp.name || '好友' };
        state.oppState = {
          name: opp.name,
          seal: opp.seal || '友',
          score: opp.score || 0,
          progress: opp.progress || 0,
          correct: opp.correct || 0,
          durationSec: opp.durationSec || 0,
          finished: !!opp.finished
        };
        updateOpponentHud();
        if (state.battleFinished) renderBattleResultScreen(room.settings);
      }

      if (room.status === 'playing' && !battleLaunched) {
        battleLaunched = true;
        const qMap = getQuestionMap();
        const qs = (room.questionIds || []).map((id) => qMap[id]).filter(Boolean);
        state.lastBattleIds = new Set(qs.map((q) => q.id));
        qs.forEach((q) => state.recentBattleIds.add(q.id));
        state.battleMode = 'pvp';
        state.battleRule = s.rule || (s.timeLimit === 0 ? 'count_only' : 'pressure');
        state.battleCount = s.count || qs.length;
        if (state.battleRule === 'pressure' && s.timeLimit > 0) {
          state.battleTime = s.timeLimit;
        }
        startBattleSession(qs, s);
      }
    });
  }

  function startAiBattle() {
    if (!state.user) { openLoginModal(); return; }
    cleanupRoomWatch();
    const cat = $('battleCategorySelect').value;
    const pool = filterQuestions(cat);
    const picked = pickFreshBattleQuestions(pool, state.battleCount);
    if (!picked.length) { showToast('此分類暫無題目'); return; }
    const aiProfiles = {
      easy: { name: '模擬對手 B2', seal: '穩', acc: 0.62 },
      medium: { name: '模擬對手 C1', seal: '研', acc: 0.78 },
      hard: { name: '模擬對手 C2', seal: '極', acc: 0.90 }
    };
    const prof = aiProfiles[state.aiLevel] || aiProfiles.medium;
    state.battleMode = 'ai';
    state.oppState = {
      name: prof.name,
      seal: prof.seal,
      acc: prof.acc,
      score: 0,
      progress: 0,
      correct: 0,
      combo: 0,
      durationSec: 0,
      finished: false
    };
    startBattleSession(picked, {
      rule: state.battleRule,
      count: picked.length,
      timeLimit: state.battleTime,
      category: cat,
      categoryLabel: getCategoryLabel(cat)
    });
  }

  function startBattleSession(questions, settings) {
    state.battleQuestions = questions;
    state.battleSettings = settings;
    state.battleRule = settings.rule || 'pressure';
    state.battleStartTime = Date.now();
    state.battleDurationSec = 0;
    state.battleIndex = 0;
    state.battleScore = 0;
    state.battleCorrect = 0;
    state.battleCombo = 0;
    state.battleAnswers = [];
    state.battleFinished = false;
    state.battleRecordSaved = false;

    showBattleScreen('battle-arena');
    $('hudMyName').textContent = state.user.name;
    $('hudMyScore').textContent = '0';
    $('hudMyMeta').textContent = state.battleRule === 'count_only' ? '答對 0 題' : '連擊 0';
    updateOpponentHud();
    renderBattleQuestion();
  }

  function updateOpponentHud() {
    const o = state.oppState;
    $('hudOppName').textContent = o.name || '對手';
    $('hudOppScore').textContent = String(o.score || 0);
    $('hudOppMeta').textContent = o.finished
      ? `已完賽 (${o.correct}/${state.battleQuestions.length})`
      : `進度 ${o.progress || 0}/${state.battleQuestions.length}`;
  }

  function renderBattleQuestion() {
    clearInterval(state.battleTimerId);
    clearTimeout(state.aiTimerId);
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    const q = state.battleQuestions[state.battleIndex];
    if (!q) { finishBattle(); return; }

    const activeTimeLimit = Number(state.battleSettings?.timeLimit ?? state.battleTime ?? 20);
    state.battleLocked = false;
    state.battleTimeLeft = activeTimeLimit;
    $('hudProgress').textContent = `${state.battleIndex + 1} / ${state.battleQuestions.length}`;
    $('battleQMeta').textContent = `${q.examLabel || q.exam} · ${CAT_LABELS[q.category] || q.category}`;
    syncBookmarkButtonEl($('battleBookmarkBtn'), q.id);
    $('battleFeedbackBox').classList.add('hidden');

    const pBox = $('battlePassageBox');
    const passage = q.passageId ? getPassageMap()[q.passageId] : null;
    if (passage) {
      pBox.innerHTML = formatPassageHtml(passage, q.num);
      pBox.classList.remove('hidden');
      const focusEl = pBox.querySelector('.blank-focus');
      if (focusEl) focusEl.scrollIntoView({ block: 'nearest' });
    } else {
      pBox.classList.add('hidden');
    }

    $('battleQuestionStem').innerHTML = formatStemHtml(q.question);
    const optsEl = $('battleOptions');
    optsEl.innerHTML = '';
    const letters = ['A', 'B', 'C', 'D'];
    q.options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-btn';
      btn.innerHTML = `<span class="opt-letter">${letters[idx]}</span><span>${escapeHtml(opt)}</span>`;
      btn.addEventListener('click', () => handleBattleAnswer(idx));
      optsEl.appendChild(btn);
    });

    if (activeTimeLimit > 0) {
      updateTimerUI(activeTimeLimit);
      state.battleTimerId = setInterval(() => {
        state.battleTimeLeft = Math.max(0, +(state.battleTimeLeft - 0.2).toFixed(1));
        updateTimerUI(activeTimeLimit);
        if (state.battleTimeLeft <= 0) {
          clearInterval(state.battleTimerId);
          handleBattleAnswer(-1);
        }
      }, 200);

      if (state.battleMode === 'ai') {
        const aiDelayMs = Math.min(activeTimeLimit * 800, 2200 + Math.random() * (activeTimeLimit * 420));
        state.aiTimerId = setTimeout(() => simulateAiStep(state.battleIndex, aiDelayMs / 1000), aiDelayMs);
      }
    } else {
      // Unlimited per-question time: show live total elapsed time without timeout
      const fill = $('battleTimerFill');
      fill.classList.remove('warn', 'danger');
      fill.style.width = `${Math.round(((state.battleIndex + 1) / state.battleQuestions.length) * 100)}%`;
      const updateElapsed = () => {
        const sec = Math.floor((Date.now() - state.battleStartTime) / 1000);
        $('battleTimerText').textContent = `不限時 · ${formatDurationMMSS(sec)}`;
      };
      updateElapsed();
      state.battleTimerId = setInterval(updateElapsed, 1000);

      if (state.battleMode === 'ai') {
        const aiDelayMs = 2600 + Math.random() * 2600;
        state.aiTimerId = setTimeout(() => simulateAiStep(state.battleIndex, aiDelayMs / 1000), aiDelayMs);
      }
    }
  }

  function simulateAiStep(qIdx, usedSec) {
    if (state.battleMode !== 'ai') return;
    if (state.oppState.progress > qIdx) return;
    const isHit = Math.random() < (state.oppState.acc || 0.75);
    const activeTimeLimit = Number(state.battleSettings?.timeLimit ?? state.battleTime ?? 20) || 20;
    state.oppState.progress = qIdx + 1;
    state.oppState.durationSec = Math.round((state.oppState.durationSec || 0) + (usedSec || 4));
    if (isHit) {
      state.oppState.correct++;
      state.oppState.combo = (state.oppState.combo || 0) + 1;
      if (state.battleRule === 'count_only') {
        state.oppState.score += 100;
      } else {
        const rem = Math.max(0, activeTimeLimit - usedSec);
        const pts = 100 + Math.round((rem / activeTimeLimit) * 60) + Math.min(state.oppState.combo - 1, 5) * 15;
        state.oppState.score += pts;
      }
    } else {
      state.oppState.combo = 0;
    }
    if (state.oppState.progress >= state.battleQuestions.length) {
      state.oppState.finished = true;
    }
    updateOpponentHud();
  }

  function updateTimerUI(limitOverride) {
    const limit = Number(limitOverride ?? state.battleSettings?.timeLimit ?? state.battleTime ?? 20) || 20;
    const pct = Math.max(0, (state.battleTimeLeft / limit) * 100);
    const fill = $('battleTimerFill');
    fill.style.width = pct + '%';
    fill.classList.toggle('warn', pct <= 45 && pct > 20);
    fill.classList.toggle('danger', pct <= 20);
    $('battleTimerText').textContent = Math.ceil(state.battleTimeLeft) + 's';
  }

  function handleBattleAnswer(choiceIdx) {
    if (state.battleLocked) return;
    state.battleLocked = true;
    clearInterval(state.battleTimerId);

    const q = state.battleQuestions[state.battleIndex];
    const isCorrect = choiceIdx === q.answer;
    if (isCorrect) {
      state.battleCorrect++;
      state.battleCombo++;
      if (state.battleRule === 'count_only') {
        state.battleScore += 100;
      } else {
        const activeTimeLimit = Number(state.battleSettings?.timeLimit ?? state.battleTime ?? 20) || 20;
        const speedBonus = Math.round((state.battleTimeLeft / activeTimeLimit) * 60);
        const comboBonus = Math.min(state.battleCombo - 1, 5) * 15;
        state.battleScore += 100 + speedBonus + comboBonus;
      }
    } else {
      state.battleCombo = 0;
      state.mistakes.add(q.id);
      saveMistakes();
    }

    state.battleAnswers.push({ q, chosen: choiceIdx, isCorrect });

    if (state.battleMode === 'ai' && state.oppState.progress <= state.battleIndex) {
      clearTimeout(state.aiTimerId);
      simulateAiStep(state.battleIndex, state.battleTime * (0.35 + Math.random() * 0.35));
    }

    const btns = $('battleOptions').querySelectorAll('.option-btn');
    btns.forEach((b, i) => {
      b.disabled = true;
      if (i === q.answer) b.classList.add('correct');
      else if (i === choiceIdx) b.classList.add('wrong');
    });

    $('hudMyScore').textContent = String(state.battleScore);
    $('hudMyMeta').textContent = state.battleRule === 'count_only'
      ? `答對 ${state.battleCorrect} 題`
      : `連擊 ${state.battleCombo}`;

    const fb = $('battleFeedbackBox');
    const verdict = isCorrect ? '答對' : (choiceIdx === -1 ? '逾時未答' : '答錯');
    const transHtml = q.translation ? `<div class="stem-trans">翻譯：${escapeHtml(q.translation)}</div>` : '';
    fb.innerHTML = `<strong>${verdict}</strong>｜${escapeHtml(q.explanation || '')}${transHtml}`;
    fb.classList.remove('hidden');

    if (state.battleMode === 'pvp' && state.roomCode && state.roomRole) {
      const isLast = state.battleIndex + 1 >= state.battleQuestions.length;
      const elapsedSec = Math.max(1, Math.round((Date.now() - state.battleStartTime) / 1000));
      window.ArenaCloud.updatePlayerProgress(state.roomCode, state.roomRole, {
        score: state.battleScore,
        progress: state.battleIndex + 1,
        correct: state.battleCorrect,
        combo: state.battleCombo,
        durationSec: elapsedSec,
        finished: isLast
      });
    }

    clearTimeout(state.battleNextTimerId);
    state.battleNextTimerId = setTimeout(() => {
      state.battleIndex++;
      if (state.battleIndex < state.battleQuestions.length) renderBattleQuestion();
      else finishBattle();
    }, 1350);
  }

  function finishBattle() {
    clearInterval(state.battleTimerId);
    clearTimeout(state.battleNextTimerId);
    clearTimeout(state.aiTimerId);
    state.battleFinished = true;
    state.battleDurationSec = Math.max(1, Math.round((Date.now() - state.battleStartTime) / 1000));
    showBattleScreen('battle-result');
    renderBattleResultScreen(state.battleSettings || {});
  }

  function renderBattleResultScreen(settings) {
    const total = state.battleQuestions.length || 1;
    const myAcc = Math.round((state.battleCorrect / total) * 100);
    const opp = state.oppState;
    const oppAcc = Math.round(((opp.correct || 0) / total) * 100);
    const myTimeStr = formatDurationMMSS(state.battleDurationSec);
    const oppTimeStr = opp.durationSec ? ` · 總時 ${formatDurationMMSS(opp.durationSec)}` : '';

    $('resMyName').textContent = state.user.name;
    $('resMyScore').textContent = String(state.battleScore);
    $('resMyAcc').textContent = `${myAcc}% (${state.battleCorrect}/${total}) · 總時 ${myTimeStr}`;

    $('resOppName').textContent = opp.name || '對手';
    $('resOppScore').textContent = String(opp.score || 0);
    $('resOppAcc').textContent = opp.finished || state.battleMode === 'ai'
      ? `${oppAcc}% (${opp.correct || 0}/${total})${oppTimeStr}`
      : '對手作答中…';

    let outcome = 'draw';
    if (state.battleScore > (opp.score || 0)) outcome = 'win';
    else if (state.battleScore < (opp.score || 0)) outcome = 'lose';

    const badge = $('battleOutcomeBadge');
    const title = $('battleOutcomeTitle');
    if (state.battleMode === 'pvp' && !opp.finished) {
      badge.className = 'badge badge-ochre';
      badge.textContent = '待結算';
      title.textContent = '等待對手完賽';
    } else if (outcome === 'win') {
      badge.className = 'badge badge-matcha';
      badge.textContent = '勝・VICTORY';
      title.textContent = '旗開得勝';
    } else if (outcome === 'lose') {
      badge.className = 'badge badge-shu';
      badge.textContent = '敗・DEFEAT';
      title.textContent = '再接再厲';
    } else {
      badge.className = 'badge badge-accent';
      badge.textContent = '平・DRAW';
      title.textContent = '勢均力敵';
    }

    if (!state.battleRecordSaved && (state.battleMode === 'ai' || opp.finished)) {
      state.battleRecordSaved = true;
      window.ArenaCloud.recordMatch(state.user, {
        timestamp: Date.now(),
        mode: state.battleMode,
        rule: settings.rule || state.battleRule || 'pressure',
        outcome,
        myScore: state.battleScore,
        oppScore: opp.score || 0,
        oppName: opp.name || '對手',
        myAcc,
        count: total,
        timeLimit: Number(settings.timeLimit ?? state.battleTime ?? 0),
        durationSec: state.battleDurationSec || 0,
        categoryLabel: settings.categoryLabel || '綜合',
        items: state.battleAnswers.map((a) => ({
          qid: a.q.id,
          chosen: a.chosen,
          isCorrect: a.isCorrect
        }))
      });
    }

    const battleRevEl = $('battleReviewList');
    battleRevEl.innerHTML = state.battleAnswers.map((item, idx) => `
      <div class="explain-box">
        <div class="row-between" style="margin-bottom:4px;">
          <strong>#${idx + 1} · ${escapeHtml(item.q.examLabel || item.q.exam)} Q${item.q.num}</strong>
          <div class="row-wrap" style="gap:6px;">
            ${renderBookmarkBtnHtml(item.q.id)}
            <span class="badge ${item.isCorrect ? 'badge-matcha' : 'badge-shu'}">${item.isCorrect ? '正確' : (item.chosen < 0 ? '未作答' : '錯誤')}</span>
          </div>
        </div>
        <div style="color:var(--text); margin-bottom:4px;">${formatStemHtml(item.q.question)}</div>
        ${item.q.translation ? `<div class="stem-trans">翻譯：${escapeHtml(item.q.translation)}</div>` : ''}
        ${renderReviewOptionsHtml(item.q, item.chosen)}
        <div>${escapeHtml(item.q.explanation || '')}</div>
      </div>
    `).join('');
    bindBookmarkButtons(battleRevEl);
  }

  // ==================== STUDY TAB (單字 / 錯題本 / 文法 / 分析) ====================
  function initStudyTab() {
    $('accentLabel').textContent = state.accent === 'en-GB' ? 'UK' : 'US';
    $('accentToggleBtn').addEventListener('click', () => {
      state.accent = state.accent === 'en-US' ? 'en-GB' : 'en-US';
      safeSetItem(STORAGE_KEYS.accent, state.accent);
      $('accentLabel').textContent = state.accent === 'en-GB' ? 'UK' : 'US';
      renderVocabList();
      showToast(`發音與音標已切換為${state.accent === 'en-GB' ? '英式 (UK)' : '美式 (US)'}`);
    });

    $('studySubTabs').querySelectorAll('.seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const target = b.dataset.stab;
        $('studySubTabs').querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
        ['vocab', 'bookmarks', 'mistakes', 'grammar', 'analysis'].forEach((k) => {
          $('study-' + k).classList.toggle('hidden', k !== target);
        });
        if (target === 'mistakes') renderMistakeNotebook();
        if (target === 'bookmarks') renderBookmarkList();
      });
    });

    $('vocabLevelChips').querySelectorAll('.chip').forEach((c) => {
      c.addEventListener('click', () => {
        state.vocabLevel = c.dataset.vlevel;
        $('vocabLevelChips').querySelectorAll('.chip').forEach((x) => x.classList.toggle('active', x === c));
        renderVocabList();
      });
    });

    const cats = Array.from(new Set(getVocabList().map((v) => v.category).filter(Boolean)));
    const catWrap = $('vocabCatChips');
    catWrap.innerHTML = `<button class="chip active" data-vcat="all" type="button">全部主題</button>` +
      cats.map((c) => `<button class="chip" data-vcat="${escapeHtml(c)}" type="button">${escapeHtml(c)}</button>`).join('');
    catWrap.querySelectorAll('.chip').forEach((c) => {
      c.addEventListener('click', () => {
        state.vocabCat = c.dataset.vcat;
        catWrap.querySelectorAll('.chip').forEach((x) => x.classList.toggle('active', x === c));
        renderVocabList();
      });
    });

    $('vocabSearchInput').addEventListener('input', renderVocabList);
    $('toggleMaskBtn').addEventListener('click', () => {
      state.vocabMask = !state.vocabMask;
      $('toggleMaskBtn').textContent = state.vocabMask ? '顯示中文' : '遮蔽中文';
      renderVocabList();
    });

    // Bookmarks filters & drill
    $('bookmarkCatChips').querySelectorAll('.chip').forEach((c) => {
      c.addEventListener('click', () => {
        state.bookmarkCat = c.dataset.bcat;
        $('bookmarkCatChips').querySelectorAll('.chip').forEach((x) => x.classList.toggle('active', x === c));
        renderBookmarkList();
      });
    });

    $('drillBookmarksBtn').addEventListener('click', () => {
      let pool = getQuestions().filter((q) => state.bookmarks.has(q.id));
      if (state.bookmarkCat !== 'all') pool = pool.filter((q) => q.category === state.bookmarkCat);
      if (!pool.length) { showToast('目前此分類沒有收藏題目'); return; }
      const grouped = buildGroupedSelection(pool, 999, false);
      switchTab('quiz');
      startQuizSession(grouped, null, `我的收藏測驗（${state.bookmarkCat === 'all' ? '全部' : CAT_LABELS[state.bookmarkCat]}）`);
    });

    // Mistake notebook filters & drill
    $('mistakeCatChips').querySelectorAll('.chip').forEach((c) => {
      c.addEventListener('click', () => {
        state.mistakeCat = c.dataset.mcat;
        $('mistakeCatChips').querySelectorAll('.chip').forEach((x) => x.classList.toggle('active', x === c));
        renderMistakeNotebook();
      });
    });

    $('drillMistakesBtn').addEventListener('click', () => {
      let pool = getQuestions().filter((q) => state.mistakes.has(q.id));
      if (state.mistakeCat !== 'all') pool = pool.filter((q) => q.category === state.mistakeCat);
      if (!pool.length) { showToast('目前此分類沒有錯題'); return; }
      const grouped = buildGroupedSelection(pool, 999, false);
      switchTab('quiz');
      startQuizSession(grouped, null, `錯題本專攻（${state.mistakeCat === 'all' ? '全部' : CAT_LABELS[state.mistakeCat]}）`);
    });

    $('vocabCountLabel').textContent = `${getVocabList().length} 詞`;
    updateMistakeCountBadge();
    updateBookmarkCountBadge();
    renderVocabList();
    renderBookmarkList();
    renderMistakeNotebook();
    renderGrammarGuides();
    renderExamAnalysis();
  }

  function renderBookmarkList() {
    updateBookmarkCountBadge();
    const qMap = getQuestionMap();
    const pMap = getPassageMap();
    const allBookmarks = Array.from(state.bookmarks).map((id) => qMap[id]).filter(Boolean);
    const filtered = state.bookmarkCat === 'all'
      ? allBookmarks
      : allBookmarks.filter((q) => q.category === state.bookmarkCat);

    $('bookmarkSummaryText').textContent = allBookmarks.length
      ? `共收藏 ${allBookmarks.length} 題精選題目（顯示 ${filtered.length} 題）`
      : '目前尚未收藏題目。在對戰、測驗、紀錄回顧或錯題本中，答對或答錯皆可點擊「收藏」。';

    const el = $('bookmarkListContainer');
    if (!filtered.length) {
      el.innerHTML = `<div class="surface-card"><p class="body-muted">${allBookmarks.length ? '此分類目前沒有收藏題目。' : '尚未收藏任何題目。作答或檢討時點選「收藏」即可加入於此。'}</p></div>`;
      return;
    }

    el.innerHTML = filtered.map((q) => {
      const passage = q.passageId ? pMap[q.passageId] : null;
      return `
        <div class="surface-card stack-xs">
          <div class="row-between">
            <div class="row-wrap" style="gap:6px;">
              <span class="badge badge-ochre">${escapeHtml(q.examLabel || q.exam)} Q${q.num}</span>
              <span class="badge">${CAT_LABELS[q.category] || q.category}</span>
            </div>
            <button class="btn btn-secondary btn-sm remove-bookmark-btn" data-qid="${escapeHtml(q.id)}" type="button" style="color:var(--shu); border-color:var(--shu-border);">取消收藏</button>
          </div>
          ${passage ? `<details style="font-size:12px;"><summary style="cursor:pointer; color:var(--accent-text);">展開原文章（${escapeHtml(passage.title || 'Passage')}）</summary><div class="passage-box" style="margin-top:6px;">${formatPassageHtml(passage, q.num)}</div></details>` : ''}
          <div style="color:var(--text); font-weight:500;">${formatStemHtml(q.question)}</div>
          ${q.translation ? `<div class="stem-trans">翻譯：${escapeHtml(q.translation)}</div>` : ''}
          ${renderReviewOptionsHtml(q, -1)}
          <div class="explain-box">${escapeHtml(q.explanation || '')}</div>
        </div>
      `;
    }).join('');

    el.querySelectorAll('.remove-bookmark-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.bookmarks.delete(btn.dataset.qid);
        saveBookmarks();
        renderBookmarkList();
        showToast('已從我的收藏移除');
      });
    });
  }

  function renderMistakeNotebook() {
    updateMistakeCountBadge();
    const qMap = getQuestionMap();
    const pMap = getPassageMap();
    const allMistakes = Array.from(state.mistakes).map((id) => qMap[id]).filter(Boolean);
    const filtered = state.mistakeCat === 'all'
      ? allMistakes
      : allMistakes.filter((q) => q.category === state.mistakeCat);

    $('mistakeSummaryText').textContent = allMistakes.length
      ? `共收錄 ${allMistakes.length} 題待複習錯題（顯示 ${filtered.length} 題）`
      : '目前錯題本為空。對戰或測驗中答錯的題目會自動收錄於此。';

    const el = $('mistakeListContainer');
    if (!filtered.length) {
      el.innerHTML = `<div class="surface-card"><p class="body-muted">${allMistakes.length ? '此分類目前沒有錯題。' : '尚無錯題，繼續保持！'}</p></div>`;
      return;
    }

    el.innerHTML = filtered.map((q) => {
      const passage = q.passageId ? pMap[q.passageId] : null;
      return `
        <div class="surface-card stack-xs">
          <div class="row-between">
            <div class="row-wrap" style="gap:6px;">
              <span class="badge badge-accent">${escapeHtml(q.examLabel || q.exam)} Q${q.num}</span>
              <span class="badge">${CAT_LABELS[q.category] || q.category}</span>
            </div>
            <div class="row-wrap" style="gap:6px;">
              ${renderBookmarkBtnHtml(q.id)}
              <button class="btn btn-secondary btn-sm remove-mistake-btn" data-qid="${escapeHtml(q.id)}" type="button" style="color:var(--matcha); border-color:var(--matcha-border);">已搞懂・移出</button>
            </div>
          </div>
          ${passage ? `<details style="font-size:12px;"><summary style="cursor:pointer; color:var(--accent-text);">展開原文章（${escapeHtml(passage.title || 'Passage')}）</summary><div class="passage-box" style="margin-top:6px;">${formatPassageHtml(passage, q.num)}</div></details>` : ''}
          <div style="color:var(--text); font-weight:500;">${formatStemHtml(q.question)}</div>
          ${q.translation ? `<div class="stem-trans">翻譯：${escapeHtml(q.translation)}</div>` : ''}
          ${renderReviewOptionsHtml(q, -1)}
          <div class="explain-box">${escapeHtml(q.explanation || '')}</div>
        </div>
      `;
    }).join('');

    bindBookmarkButtons(el);
    el.querySelectorAll('.remove-mistake-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mistakes.delete(btn.dataset.qid);
        saveMistakes();
        renderMistakeNotebook();
        showToast('已從錯題本移出');
      });
    });
  }

  function renderVocabList() {
    const all = getVocabList();
    const q = ($('vocabSearchInput').value || '').trim().toLowerCase();
    $('vocabMasteredStat').textContent = `已熟記 ${state.masteredVocab.size} / ${all.length}`;

    const filtered = all.filter((v) => {
      if (state.vocabLevel === 'saved') {
        if (!state.savedVocab.has(v.word)) return false;
      } else if (state.vocabLevel !== 'all') {
        if (String(v.level) !== String(state.vocabLevel)) return false;
      }
      if (state.vocabCat !== 'all' && v.category !== state.vocabCat) return false;
      if (q) {
        const hay = `${v.word} ${v.meaning} ${v.note || ''} ${(v.sources || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const container = $('vocabListContainer');
    if (!filtered.length) {
      container.innerHTML = `<div class="surface-card"><p class="body-muted">無符合條件之詞彙。</p></div>`;
      return;
    }

    container.innerHTML = filtered.slice(0, 120).map((v) => {
      const lb = LEVEL_BADGE[v.level] || LEVEL_BADGE[2];
      const isMastered = state.masteredVocab.has(v.word);
      const isSaved = state.savedVocab.has(v.word);
      const ipaText = state.accent === 'en-GB' ? (v.ipaUK || v.ipaUS || '') : (v.ipaUS || v.ipaUK || '');
      const ipaTag = state.accent === 'en-GB' ? 'UK' : 'US';
      return `
        <div class="vocab-card" data-word="${escapeHtml(v.word)}">
          <div class="row-between" style="align-items:flex-start;">
            <div style="min-width:0;">
              <div>
                <span class="vocab-word">${escapeHtml(v.word)}</span>
                <span class="vocab-pos">${escapeHtml(v.pos || '')}</span>
              </div>
              ${ipaText ? `<div class="vocab-ipa v-ipa-speak" title="點擊朗讀">${ipaTag} ${escapeHtml(ipaText)}</div>` : ''}
            </div>
            <div class="row-wrap" style="gap:5px;">
              <button class="icon-chip v-speak-btn" type="button" title="發音" aria-label="發音">
                <svg class="svg-icon" viewBox="0 0 24 24"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
              </button>
              <button class="icon-chip v-save-btn" type="button" style="${isSaved ? 'border-color:var(--ochre); color:var(--ochre);' : ''}">${isSaved ? '已收錄' : '收錄'}</button>
              <button class="icon-chip v-master-btn" type="button" style="${isMastered ? 'border-color:var(--matcha); color:var(--matcha);' : ''}">${isMastered ? '已熟記' : '熟記'}</button>
            </div>
          </div>
          <div class="row-wrap">
            <span class="badge ${lb.cls}">${lb.label}</span>
            ${v.category ? `<span class="badge">${escapeHtml(v.category)}</span>` : ''}
            ${(v.sources || []).map((s) => `<span class="badge">${escapeHtml(s)}</span>`).join('')}
          </div>
          <div class="vocab-meaning ${state.vocabMask ? 'masked' : ''}" title="${state.vocabMask ? '點擊查看釋義' : ''}">${escapeHtml(v.meaning)}</div>
          ${v.example ? `<div class="vocab-example">${escapeHtml(v.example)}</div>` : ''}
          ${v.note ? `<div class="vocab-note">註記：${escapeHtml(v.note)}</div>` : ''}
          ${v.confusable ? `<div class="vocab-note">辨析：${escapeHtml(v.confusable)}</div>` : ''}
        </div>
      `;
    }).join('') + (filtered.length > 120 ? `<p class="body-muted" style="text-align:center;">顯示前 120 筆（共 ${filtered.length} 筆），請使用篩選或搜尋縮小範圍。</p>` : '');

    container.querySelectorAll('.vocab-card').forEach((card) => {
      const word = card.dataset.word;
      card.querySelector('.v-speak-btn').addEventListener('click', () => speakWord(word));
      card.querySelector('.v-ipa-speak')?.addEventListener('click', () => speakWord(word));
      card.querySelector('.v-save-btn').addEventListener('click', () => {
        if (state.savedVocab.has(word)) state.savedVocab.delete(word);
        else state.savedVocab.add(word);
        saveSavedVocab();
        renderVocabList();
      });
      card.querySelector('.v-master-btn').addEventListener('click', () => {
        if (state.masteredVocab.has(word)) state.masteredVocab.delete(word);
        else state.masteredVocab.add(word);
        saveMasteredVocab();
        renderVocabList();
      });
      const meaningEl = card.querySelector('.vocab-meaning');
      if (meaningEl && state.vocabMask) {
        meaningEl.addEventListener('click', () => meaningEl.classList.toggle('masked'));
      }
    });
  }

  function renderGrammarGuides() {
    const guides = window.NTU_STUDY_GUIDES?.grammarGuides || [];
    $('study-grammar').innerHTML = guides.map((g) => `
      <div class="surface-card stack-xs">
        <div class="row-between">
          <strong style="font-family:var(--font-serif); font-size:15px;">${escapeHtml(g.title)}</strong>
          <span class="badge badge-shu">${escapeHtml(g.freq)}</span>
        </div>
        <div class="vocab-example"><strong>公式：</strong>${escapeHtml(g.formula)}</div>
        <div class="vocab-note"><strong>陷阱：</strong>${escapeHtml(g.trap)}</div>
        <div class="vocab-note" style="color:var(--accent-text);"><strong>例句：</strong>${escapeHtml(g.example)}</div>
      </div>
    `).join('');
  }

  function renderExamAnalysis() {
    const info = window.NTU_STUDY_GUIDES?.examAnalysis;
    if (!info) return;
    const qs = getQuestions();
    const counts = { vocab: 0, grammar: 0, cloze: 0, reading: 0 };
    qs.forEach((q) => { if (counts[q.category] !== undefined) counts[q.category]++; });
    const total = qs.length || 1;

    $('study-analysis').innerHTML = `
      <div class="metric-grid">
        ${info.overview.map((o) => `
          <div class="metric-box">
            <div class="metric-val">${escapeHtml(o.value)}</div>
            <div class="metric-label">${escapeHtml(o.label)}</div>
          </div>
        `).join('')}
      </div>

      <div class="surface-card stack-sm">
        <h3 class="card-heading" style="margin:0;">歷屆題型比例（共 ${qs.length} 題）</h3>
        ${Object.entries(counts).map(([k, v]) => `
          <div class="bar-row">
            <span style="width:80px; font-weight:600;">${CAT_LABELS[k]}</span>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round((v / total) * 100)}%"></div></div>
            <span style="width:66px; text-align:right; color:var(--muted);">${v} 題 (${Math.round((v / total) * 100)}%)</span>
          </div>
        `).join('')}
      </div>

      <div class="surface-card stack-sm">
        <h3 class="card-heading" style="margin:0;">命題趨勢解析</h3>
        ${info.trends.map((t) => `
          <div class="explain-box">
            <strong>${escapeHtml(t.title)}</strong>
            <div style="margin-top:4px;">${escapeHtml(t.body)}</div>
          </div>
        `).join('')}
      </div>

      <div class="surface-card stack-sm">
        <h3 class="card-heading" style="margin:0;">考場高分策略</h3>
        ${info.highScoreSOP.map((s) => `
          <div class="explain-box">
            <strong>${escapeHtml(s.step)}</strong>
            <div style="margin-top:4px;">${escapeHtml(s.detail)}</div>
          </div>
        `).join('')}
      </div>
    `;
  }

  // ==================== QUIZ TAB (PASSAGE-GROUPED + AUTO QUIZ HISTORY) ====================
  function showQuizScreen(screen) {
    ['quiz-setup', 'quiz-runner', 'quiz-result'].forEach((id) => {
      $(id).classList.toggle('hidden', id !== screen);
    });
  }

  function initQuizTab() {
    $('quizFeedbackModeGroup').querySelectorAll('.seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.quizFeedbackMode = b.dataset.qmode;
        $('quizFeedbackModeGroup').querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      });
    });

    $('startCustomQuizBtn').addEventListener('click', () => {
      const cat = $('quizCatSelect').value;
      const diff = $('quizDiffSelect').value;
      const cnt = Number($('quizCountSelect').value);
      const pool = filterQuestions(cat, diff);
      if (!pool.length) {
        if (cat === 'mistakes') showToast('錯題本目前為空');
        else if (cat === 'bookmarks') showToast('我的收藏目前為空');
        else showToast('無符合條件的題目');
        return;
      }
      // Keep passage groups intact (Cloze & Reading whole passages!)
      const selected = buildGroupedSelection(pool, cnt, false);
      const title = `主題測驗・${CAT_LABELS[cat] || cat}`;
      startQuizSession(selected, null, title);
    });

    $('exitQuizBtn').addEventListener('click', () => {
      clearInterval(state.quizTimerId);
      showQuizScreen('quiz-setup');
    });

    $('quizPrevBtn').addEventListener('click', () => {
      if (state.quizIndex > 0) { state.quizIndex--; renderQuizQuestion(); }
    });

    $('quizNextBtn').addEventListener('click', () => {
      if (state.quizIndex < state.quizQuestions.length - 1) {
        state.quizIndex++;
        renderQuizQuestion();
      } else {
        finishQuizSession();
      }
    });

    $('quizBookmarkBtn').addEventListener('click', () => {
      const q = state.quizQuestions[state.quizIndex];
      if (!q) return;
      toggleBookmark(q.id);
      updateQuizBookmarkBtn();
    });

    $('quizBackSetupBtn').addEventListener('click', () => showQuizScreen('quiz-setup'));
    $('quizRetryWrongBtn').addEventListener('click', () => {
      const wrongQs = state.quizQuestions.filter((q) => state.quizAnswers[q.id] !== q.answer);
      if (!wrongQs.length) { showToast('本回全對，無錯題可重練'); return; }
      startQuizSession(wrongQs, null, '重練錯題');
    });

    renderExamPaperGrid();
  }

  function renderExamPaperGrid() {
    const exams = window.NTU_EXAM_BANK?.exams || [];
    $('examPaperGrid').innerHTML = exams.map((ex) => {
      const best = state.examBest[ex.code];
      return `
        <button class="exam-card" data-exam="${escapeHtml(ex.code)}" type="button">
          <div class="row-between">
            <span class="badge badge-accent">${ex.year} · ${ex.track} 卷</span>
            ${best !== undefined ? `<span class="badge badge-matcha">最高 ${best} 分</span>` : ''}
          </div>
          <strong style="font-size:14px;">${escapeHtml(ex.label)}</strong>
          <span class="body-muted">${ex.count} 題完整試卷</span>
        </button>
      `;
    }).join('');

    $('examPaperGrid').querySelectorAll('.exam-card').forEach((card) => {
      card.addEventListener('click', () => {
        const code = card.dataset.exam;
        const ex = exams.find((e) => e.code === code);
        const qs = getQuestions().filter((q) => q.exam === code).sort((a, b) => a.num - b.num);
        if (!qs.length) return;
        startQuizSession(qs, code, `${ex ? ex.label : code} 模擬考`);
      });
    });
  }

  function startQuizSession(questions, examCode, title) {
    state.quizQuestions = questions;
    state.quizIndex = 0;
    state.quizAnswers = {};
    state.quizExamCode = examCode;
    state.quizTitle = title || '自主測驗';
    state.quizStartTime = Date.now();
    showQuizScreen('quiz-runner');

    clearInterval(state.quizTimerId);
    state.quizTimerId = setInterval(() => {
      const sec = Math.floor((Date.now() - state.quizStartTime) / 1000);
      const m = String(Math.floor(sec / 60)).padStart(2, '0');
      const s = String(sec % 60).padStart(2, '0');
      $('quizTimerLabel').textContent = `${m}:${s}`;
    }, 1000);

    renderQuizQuestion();
  }

  function updateQuizBookmarkBtn() {
    const q = state.quizQuestions[state.quizIndex];
    syncBookmarkButtonEl($('quizBookmarkBtn'), q && q.id);
  }

  function renderQuizQuestion() {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    const q = state.quizQuestions[state.quizIndex];
    const total = state.quizQuestions.length;
    $('quizProgressLabel').textContent = `${state.quizIndex + 1} / ${total}`;
    $('quizProgressFill').style.width = `${Math.round(((state.quizIndex + 1) / total) * 100)}%`;
    $('quizQTag').textContent = `${q.examLabel || q.exam} · Q${q.num} · ${CAT_LABELS[q.category] || q.category}`;
    updateQuizBookmarkBtn();

    // Passage group indicator badge
    const groupTag = $('quizGroupTag');
    if (q.passageId) {
      const sameGroup = state.quizQuestions.filter((x) => x.passageId === q.passageId);
      const posInGroup = sameGroup.findIndex((x) => x.id === q.id) + 1;
      groupTag.textContent = `完整題組 ${posInGroup} / ${sameGroup.length}`;
      groupTag.classList.remove('hidden');
    } else {
      groupTag.classList.add('hidden');
    }

    const pBox = $('quizPassageBox');
    const passage = q.passageId ? getPassageMap()[q.passageId] : null;
    if (passage) {
      pBox.innerHTML = formatPassageHtml(passage, q.num);
      pBox.classList.remove('hidden');
      const focusEl = pBox.querySelector('.blank-focus');
      if (focusEl) focusEl.scrollIntoView({ block: 'nearest' });
    } else {
      pBox.classList.add('hidden');
    }

    $('quizQuestionStem').innerHTML = formatStemHtml(q.question);
    const chosen = state.quizAnswers[q.id];
    const showInstant = state.quizFeedbackMode === 'instant' && chosen !== undefined;

    const optsEl = $('quizOptions');
    optsEl.innerHTML = '';
    const letters = ['A', 'B', 'C', 'D'];
    q.options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-btn';
      if (showInstant) {
        btn.disabled = true;
        if (idx === q.answer) btn.classList.add('correct');
        else if (idx === chosen) btn.classList.add('wrong');
      } else if (idx === chosen) {
        btn.classList.add('selected');
      }
      btn.innerHTML = `<span class="opt-letter">${letters[idx]}</span><span>${escapeHtml(opt)}</span>`;
      btn.addEventListener('click', () => {
        state.quizAnswers[q.id] = idx;
        if (idx !== q.answer) {
          state.mistakes.add(q.id);
          saveMistakes();
        }
        renderQuizQuestion();
      });
      optsEl.appendChild(btn);
    });

    const expBox = $('quizExplainBox');
    if (showInstant) {
      const transHtml = q.translation ? `<div class="stem-trans">翻譯：${escapeHtml(q.translation)}</div>` : '';
      expBox.innerHTML = `<strong>${chosen === q.answer ? '正確' : '錯誤'}</strong>｜正解為 (${letters[q.answer]})。${transHtml}<div style="margin-top:4px;">${escapeHtml(q.explanation || '')}</div>`;
      expBox.classList.remove('hidden');
    } else {
      expBox.classList.add('hidden');
    }

    $('quizPrevBtn').disabled = state.quizIndex === 0;
    $('quizNextBtn').textContent = state.quizIndex === total - 1 ? '交卷結算' : '下一題';
  }

  function finishQuizSession() {
    clearInterval(state.quizTimerId);
    const total = state.quizQuestions.length || 1;
    let correct = 0;
    const catStats = {};

    const items = state.quizQuestions.map((q) => {
      const ans = state.quizAnswers[q.id];
      const ok = ans === q.answer;
      if (ok) correct++;
      else state.mistakes.add(q.id);
      if (!catStats[q.category]) catStats[q.category] = { ok: 0, total: 0 };
      catStats[q.category].total++;
      if (ok) catStats[q.category].ok++;
      return { qid: q.id, chosen: ans !== undefined ? ans : -1, isCorrect: ok };
    });
    saveMistakes();

    const score = Math.round((correct / total) * 100);
    if (state.quizExamCode) {
      state.examBest[state.quizExamCode] = Math.max(state.examBest[state.quizExamCode] || 0, score);
      saveExamBest();
    }

    const durationSec = Math.floor((Date.now() - state.quizStartTime) / 1000);
    const m = String(Math.floor(durationSec / 60)).padStart(2, '0');
    const s = String(durationSec % 60).padStart(2, '0');

    // Save Quiz History to Firebase + localStorage!
    window.ArenaCloud.recordQuiz(state.user, {
      timestamp: Date.now(),
      title: state.quizTitle || '自主測驗',
      score,
      correct,
      total,
      durationSec,
      items
    });

    $('quizScoreBig').textContent = `${score} 分`;
    $('quizScoreSub').textContent = `答對 ${correct} / ${total} 題 · 用時 ${m}:${s}`;
    $('quizCatBreakdown').innerHTML = Object.entries(catStats).map(([k, v]) => `
      <div class="bar-row">
        <span style="width:80px; font-weight:600;">${CAT_LABELS[k] || k}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.round((v.ok / v.total) * 100)}%"></div></div>
        <span style="width:68px; text-align:right; color:var(--muted);">${v.ok}/${v.total} (${Math.round((v.ok / v.total) * 100)}%)</span>
      </div>
    `).join('');

    const quizRevEl = $('quizReviewList');
    quizRevEl.innerHTML = state.quizQuestions.map((q, idx) => {
      const chosen = state.quizAnswers[q.id];
      const ok = chosen === q.answer;
      return `
        <div class="explain-box">
          <div class="row-between" style="margin-bottom:4px;">
            <strong>#${idx + 1} · ${escapeHtml(q.examLabel || q.exam)} Q${q.num}</strong>
            <div class="row-wrap" style="gap:6px;">
              ${renderBookmarkBtnHtml(q.id)}
              <span class="badge ${ok ? 'badge-matcha' : 'badge-shu'}">${ok ? '正確' : (chosen === undefined ? '未作答' : '錯誤')}</span>
            </div>
          </div>
          <div style="color:var(--text); margin-bottom:4px;">${formatStemHtml(q.question)}</div>
          ${q.translation ? `<div class="stem-trans">翻譯：${escapeHtml(q.translation)}</div>` : ''}
          ${renderReviewOptionsHtml(q, chosen !== undefined ? chosen : -1)}
          <div>${escapeHtml(q.explanation || '')}</div>
        </div>
      `;
    }).join('');
    bindBookmarkButtons(quizRevEl);

    showQuizScreen('quiz-result');
  }

  // ==================== RECORDS & LEADERBOARD (BATTLE + QUIZ HISTORY) ====================
  function initRecordsSubTabs() {
    $('recordsSubTabs').querySelectorAll('.seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const target = b.dataset.rtab;
        $('recordsSubTabs').querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
        ['battle', 'quiz', 'rank'].forEach((k) => {
          $('records-' + k).classList.toggle('hidden', k !== target);
        });
      });
    });
  }

  async function refreshRecordsTab() {
    if (!state.user) return;
    $('historySyncBadge').textContent = window.ArenaCloud.isConnected() ? '雲端同步' : '本機紀錄';
    const [history, quizHist, lb] = await Promise.all([
      window.ArenaCloud.fetchHistory(state.user.uid),
      window.ArenaCloud.fetchQuizHistory(state.user.uid),
      window.ArenaCloud.fetchLeaderboard()
    ]);

    const total = history.length;
    const wins = history.filter((h) => h.outcome === 'win').length;
    const best = history.reduce((m, h) => Math.max(m, h.myScore || 0), 0);

    $('statMatches').textContent = String(total);
    $('statWinRate').textContent = total ? `${Math.round((wins / total) * 100)}%` : '0%';
    $('statBestScore').textContent = String(best);

    // 1. Battle History
    const histEl = $('battleHistoryList');
    state.cachedHistory = history;
    if (!history.length) {
      histEl.innerHTML = `<p class="body-muted">尚無對戰紀錄。</p>`;
    } else {
      histEl.innerHTML = history.slice(0, 30).map((h, idx) => {
        const dt = new Date(h.timestamp || Date.now());
        const timeStr = `${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        const badgeCls = h.outcome === 'win' ? 'badge-matcha' : (h.outcome === 'lose' ? 'badge-shu' : 'badge-accent');
        const badgeTxt = h.outcome === 'win' ? '勝' : (h.outcome === 'lose' ? '敗' : '平');
        const hasItems = Array.isArray(h.items) && h.items.length > 0;
        return `
          <div class="surface-card stack-xs" style="padding:13px 14px;">
            <div class="row-between">
              <div class="stack-xs" style="gap:2px;">
                <div><span class="badge ${badgeCls}">${badgeTxt}</span> <strong>vs ${escapeHtml(h.oppName || '對手')}</strong></div>
                <div class="body-muted" style="font-size:11.5px;">${escapeHtml(h.categoryLabel || '綜合')} · ${h.count} 題 / ${formatBattleRuleLabel(h.rule, h.timeLimit)}${h.durationSec ? ` · 總時 ${formatDurationMMSS(h.durationSec)}` : ''} · ${timeStr}</div>
              </div>
              <div style="text-align:right;">
                <strong style="font-family:var(--font-serif); font-size:17px; color:var(--accent-text);">${h.myScore}</strong>
                <span class="body-muted"> : ${h.oppScore}</span>
                <div class="body-muted" style="font-size:11px;">正確率 ${h.myAcc || 0}%</div>
              </div>
            </div>
            <div class="row-between" style="padding-top:6px; border-top:1px solid var(--border); gap:8px;">
              <button class="btn btn-secondary btn-sm hist-review-btn" data-hidx="${idx}" type="button" style="flex:1;">${hasItems ? '回顧題目與詳解' : '查看紀錄'}</button>
              <button class="btn btn-secondary btn-sm hist-delete-btn" data-hid="${escapeHtml(h.id || '')}" type="button" style="color:var(--shu); border-color:var(--shu-border);">刪除</button>
            </div>
          </div>
        `;
      }).join('');

      histEl.querySelectorAll('.hist-review-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const rec = state.cachedHistory[Number(btn.dataset.hidx)];
          if (rec) openHistoryReviewModal(rec, 'battle');
        });
      });

      histEl.querySelectorAll('.hist-delete-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const hid = btn.dataset.hid;
          if (!hid) return;
          if (!window.confirm('確定要刪除此筆對戰紀錄嗎？')) return;
          await window.ArenaCloud.deleteMatch(state.user.uid, hid);
          showToast('已刪除該筆對戰紀錄');
          refreshRecordsTab();
        });
      });
    }

    // 2. Quiz History
    state.cachedQuizHistory = quizHist;
    $('quizHistoryCountBadge').textContent = `${quizHist.length} 筆`;
    const qHistEl = $('quizHistoryList');
    if (!quizHist.length) {
      qHistEl.innerHTML = `<p class="body-muted">尚無測驗紀錄，完成一次自主測驗或模擬考後即會自動保存。</p>`;
    } else {
      qHistEl.innerHTML = quizHist.slice(0, 30).map((qrec, idx) => {
        const dt = new Date(qrec.timestamp || Date.now());
        const timeStr = `${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        const mins = Math.floor((qrec.durationSec || 0) / 60);
        const secs = String((qrec.durationSec || 0) % 60).padStart(2, '0');
        const scoreCls = qrec.score >= 80 ? 'badge-matcha' : (qrec.score >= 60 ? 'badge-ochre' : 'badge-shu');
        return `
          <div class="surface-card stack-xs" style="padding:13px 14px;">
            <div class="row-between">
              <div class="stack-xs" style="gap:2px;">
                <div><span class="badge ${scoreCls}">${qrec.score} 分</span> <strong>${escapeHtml(qrec.title || '自主測驗')}</strong></div>
                <div class="body-muted" style="font-size:11.5px;">答對 ${qrec.correct} / ${qrec.total} 題 · 用時 ${mins}:${secs} · ${timeStr}</div>
              </div>
            </div>
            <div class="row-between" style="padding-top:6px; border-top:1px solid var(--border); gap:8px;">
              <button class="btn btn-secondary btn-sm qhist-review-btn" data-qidx="${idx}" type="button" style="flex:1;">回顧題目與詳解</button>
              <button class="btn btn-secondary btn-sm qhist-delete-btn" data-qid="${escapeHtml(qrec.id || '')}" type="button" style="color:var(--shu); border-color:var(--shu-border);">刪除</button>
            </div>
          </div>
        `;
      }).join('');

      qHistEl.querySelectorAll('.qhist-review-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const rec = state.cachedQuizHistory[Number(btn.dataset.qidx)];
          if (rec) openHistoryReviewModal(rec, 'quiz');
        });
      });

      qHistEl.querySelectorAll('.qhist-delete-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const qid = btn.dataset.qid;
          if (!qid) return;
          if (!window.confirm('確定要刪除此筆測驗紀錄嗎？')) return;
          await window.ArenaCloud.deleteQuiz(state.user.uid, qid);
          showToast('已刪除該筆測驗紀錄');
          refreshRecordsTab();
        });
      });
    }

    // 3. Leaderboard
    const lbEl = $('leaderboardList');
    if (!lb.length) {
      lbEl.innerHTML = `<p class="body-muted">排行榜尚無紀錄。</p>`;
    } else {
      lbEl.innerHTML = lb.map((u, i) => {
        const rankCls = i === 0 ? 'top1' : (i === 1 ? 'top2' : (i === 2 ? 'top3' : ''));
        const wr = u.matches ? Math.round(((u.wins || 0) / u.matches) * 100) : 0;
        const isMe = state.user && u.uid === state.user.uid;
        return `
          <div class="list-item" style="${isMe ? 'border-color:var(--accent); background:var(--accent-soft);' : ''}">
            <div class="row-wrap" style="gap:10px;">
              <div class="rank-num ${rankCls}">${i + 1}</div>
              <span class="hanko-seal sm ${isMe ? '' : 'indigo'}">${escapeHtml(u.seal || '學')}</span>
              <div>
                <strong>${escapeHtml(u.name || '玩家')}${isMe ? '（你）' : ''}</strong>
                <div class="body-muted" style="font-size:11.5px;">${u.matches || 0} 場 · 勝率 ${wr}% · 最高 ${u.bestScore || 0}</div>
              </div>
            </div>
            <strong style="font-family:var(--font-serif); font-size:16px; color:var(--accent-text);">${u.totalPoints || 0}</strong>
          </div>
        `;
      }).join('');
    }
  }

  let activeReviewRecord = null;

  function openHistoryReviewModal(record, kind = 'battle') {
    activeReviewRecord = record;
    const dt = new Date(record.timestamp || Date.now());
    const timeStr = `${dt.getFullYear()}/${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;

    if (kind === 'quiz') {
      const mins = Math.floor((record.durationSec || 0) / 60);
      const secs = String((record.durationSec || 0) % 60).padStart(2, '0');
      $('historyReviewTitle').textContent = '測驗作答回顧';
      $('historyReviewMeta').innerHTML = `
        <div>
          <strong>${escapeHtml(record.title || '自主測驗')}</strong>
          <div class="body-muted" style="font-size:11.5px; margin-top:2px;">答對 ${record.correct} / ${record.total} 題 · 用時 ${mins}:${secs} · ${timeStr}</div>
        </div>
        <strong style="font-family:var(--font-serif); font-size:20px; color:var(--accent-text);">${record.score} 分</strong>
      `;
    } else {
      const badgeCls = record.outcome === 'win' ? 'badge-matcha' : (record.outcome === 'lose' ? 'badge-shu' : 'badge-accent');
      const badgeTxt = record.outcome === 'win' ? '勝' : (record.outcome === 'lose' ? '敗' : '平');
      $('historyReviewTitle').textContent = '對戰題目回顧';
      $('historyReviewMeta').innerHTML = `
        <div>
          <div><span class="badge ${badgeCls}">${badgeTxt}</span> <strong>vs ${escapeHtml(record.oppName || '對手')}</strong></div>
          <div class="body-muted" style="font-size:11.5px; margin-top:2px;">${escapeHtml(record.categoryLabel || '綜合')} · ${record.count} 題 / ${formatBattleRuleLabel(record.rule, record.timeLimit)}${record.durationSec ? ` · 總時 ${formatDurationMMSS(record.durationSec)}` : ''} · ${timeStr}</div>
        </div>
        <div style="text-align:right;">
          <strong style="font-family:var(--font-serif); font-size:18px; color:var(--accent-text);">${record.myScore} : ${record.oppScore}</strong>
          <div class="body-muted" style="font-size:11px;">正確率 ${record.myAcc || 0}%</div>
        </div>
      `;
    }

    const items = Array.isArray(record.items) ? record.items : [];
    const listEl = $('historyReviewList');
    const saveBtn = $('historySaveWrongBtn');

    if (!items.length) {
      saveBtn.classList.add('hidden');
      listEl.innerHTML = `<div class="explain-box"><p class="body-muted">此筆為舊版紀錄，尚未保存逐題明細。</p></div>`;
    } else {
      saveBtn.classList.remove('hidden');
      const qMap = getQuestionMap();
      const pMap = getPassageMap();
      listEl.innerHTML = items.map((it, idx) => {
        const q = qMap[it.qid];
        if (!q) return '';
        const passage = q.passageId ? pMap[q.passageId] : null;
        return `
          <div class="explain-box stack-xs">
            <div class="row-between">
              <strong>#${idx + 1} · ${escapeHtml(q.examLabel || q.exam)} Q${q.num}</strong>
              <div class="row-wrap" style="gap:6px;">
                ${renderBookmarkBtnHtml(q.id)}
                <span class="badge ${it.isCorrect ? 'badge-matcha' : 'badge-shu'}">${it.isCorrect ? '正確' : (it.chosen < 0 ? '未作答' : '錯誤')}</span>
              </div>
            </div>
            ${passage ? `<details style="font-size:12px;"><summary style="cursor:pointer; color:var(--accent-text);">展開原文章（${escapeHtml(passage.title || 'Passage')}）</summary><div class="passage-box" style="margin-top:6px;">${formatPassageHtml(passage, q.num)}</div></details>` : ''}
            <div style="color:var(--text);">${formatStemHtml(q.question)}</div>
            ${q.translation ? `<div class="stem-trans">翻譯：${escapeHtml(q.translation)}</div>` : ''}
            ${renderReviewOptionsHtml(q, it.chosen)}
            <div>${escapeHtml(q.explanation || '')}</div>
          </div>
        `;
      }).join('');
      bindBookmarkButtons(listEl);
    }

    $('historyReviewModal').classList.remove('hidden');
  }

  // ==================== BOOTSTRAP ====================
  function registerPwa() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    initZoomGuard();
    initTheme();
    initNav();
    initAuth();
    initBattleSetup();
    initStudyTab();
    initQuizTab();
    initRecordsSubTabs();
    $('refreshLeaderboardBtn').addEventListener('click', refreshRecordsTab);
    $('closeHistoryReviewBtn').addEventListener('click', () => $('historyReviewModal').classList.add('hidden'));
    $('historySaveWrongBtn').addEventListener('click', () => {
      if (!activeReviewRecord || !Array.isArray(activeReviewRecord.items)) return;
      let added = 0;
      activeReviewRecord.items.forEach((it) => {
        if (!it.isCorrect && it.qid) { state.mistakes.add(it.qid); added++; }
      });
      saveMistakes();
      showToast(added > 0 ? `已將本回 ${added} 題錯題收入錯題本` : '本回全對，無錯題可收錄');
    });
    registerPwa();
  });
})();
