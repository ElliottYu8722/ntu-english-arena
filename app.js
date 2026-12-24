// NTU English Arena — Main Application Logic
(function () {
  const STORAGE_KEYS = {
    theme: 'ntu_arena_theme',
    user: 'ntu_arena_user',
    accent: 'ntu_arena_accent',
    mistakes: 'ntu_arena_mistakes',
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
    mistakes: '我的錯題本'
  };

  const LEVEL_BADGE = {
    1: { label: 'L1 基礎必拿', cls: 'badge-pine' },
    2: { label: 'L2 台大高頻', cls: 'badge-accent' },
    3: { label: 'L3 高階菁英', cls: 'badge-ochre' },
    4: { label: 'L4 片語搭配', cls: 'badge-violet' }
  };

  const state = {
    user: null,
    accent: localStorage.getItem(STORAGE_KEYS.accent) || 'en-US',
    mistakes: new Set(loadJson(STORAGE_KEYS.mistakes, [])),
    masteredVocab: new Set(loadJson(STORAGE_KEYS.masteredVocab, [])),
    savedVocab: new Set(loadJson(STORAGE_KEYS.savedVocab, [])),
    examBest: loadJson(STORAGE_KEYS.examBest, {}),

    // Battle config
    battleMode: 'pvp',
    battleCount: 10,
    battleTime: 20,
    aiLevel: 'medium',

    // Active battle state
    roomCode: null,
    roomRole: null,
    roomUnsub: null,
    battleQuestions: [],
    battleIndex: 0,
    battleScore: 0,
    battleCorrect: 0,
    battleCombo: 0,
    battleAnswers: [],
    battleTimerId: null,
    battleTimeLeft: 20,
    battleLocked: false,
    battleFinished: false,
    battleRecordSaved: false,
    oppState: { name: '對手', avatar: '🤖', score: 0, progress: 0, correct: 0, finished: false },
    aiTimerId: null,

    // Study state
    vocabLevel: 'all',
    vocabCat: 'all',
    vocabMask: false,

    // Quiz state
    quizFeedbackMode: 'instant',
    quizQuestions: [],
    quizIndex: 0,
    quizAnswers: {},
    quizStartTime: 0,
    quizTimerId: null,
    quizExamCode: null
  };

  function loadJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }
  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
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

  // ==================== THEME ====================
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_KEYS.theme, theme);
    const meta = $('metaThemeColor');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0E1114' : '#F7F6F2');
    $('themeIconSun')?.classList.toggle('hidden', theme !== 'dark');
    $('themeIconMoon')?.classList.toggle('hidden', theme === 'dark');
  }

  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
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

  // ==================== AUTH (NO-GOOGLE PWA LOGIN) ====================
  let selectedAvatar = '🎓';

  function openLoginModal() {
    $('loginModal').classList.remove('hidden');
    if (state.user) {
      $('loginNickname').value = state.user.name || '';
      $('loginPin').value = state.user.pin || '';
      selectedAvatar = state.user.avatar || '🎓';
      document.querySelectorAll('.avatar-opt').forEach((b) => {
        b.classList.toggle('active', b.dataset.avatar === selectedAvatar);
      });
    }
  }

  function closeLoginModal() {
    $('loginModal').classList.add('hidden');
  }

  function setLoggedInUser(user) {
    state.user = user;
    saveJson(STORAGE_KEYS.user, user);
    $('topUserAvatar').textContent = user.avatar || '🎓';
    $('topUserName').textContent = user.name;
    window.ArenaCloud?.syncUserProfile(user);
    refreshRecordsTab();
  }

  function initAuth() {
    document.querySelectorAll('.avatar-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedAvatar = btn.dataset.avatar;
        document.querySelectorAll('.avatar-opt').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    $('loginSubmitBtn').addEventListener('click', () => {
      const name = $('loginNickname').value.trim();
      const pin = $('loginPin').value.trim();
      if (!name) { showToast('請輸入玩家暱稱'); return; }
      if (!/^\d{4}$/.test(pin)) { showToast('請輸入 4 位數字 PIN 碼'); return; }
      const uid = window.ArenaCloud.hashUid(name, pin);
      setLoggedInUser({ uid, name, pin, avatar: selectedAvatar });
      closeLoginModal();
      showToast(`歡迎回來，${name}！`);
      checkUrlRoomInvite();
    });

    $('userProfileBtn').addEventListener('click', openLoginModal);
    $('switchAccountBtn').addEventListener('click', openLoginModal);

    const savedUser = loadJson(STORAGE_KEYS.user, null);
    if (savedUser && savedUser.uid && savedUser.name) {
      setLoggedInUser(savedUser);
      setTimeout(checkUrlRoomInvite, 400);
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
      // Clean URL without reload
      const cleanUrl = window.location.pathname;
      window.history.replaceState({}, '', cleanUrl);
    }
  }

  // ==================== NAVIGATION ====================
  function switchTab(tab) {
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + tab));
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (tab === 'records') refreshRecordsTab();
    if (tab === 'quiz') renderExamPaperGrid();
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

  // ==================== BATTLE ENGINE ====================
  function showBattleScreen(screen) {
    ['battle-setup', 'battle-lobby', 'battle-arena', 'battle-result'].forEach((id) => {
      $(id).classList.toggle('hidden', id !== screen);
    });
  }

  function initBattleSetup() {
    // Mode switch
    $('battleModeGroup').querySelectorAll('.seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.battleMode = b.dataset.bmode;
        $('battleModeGroup').querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
        $('pvpActionBox').classList.toggle('hidden', state.battleMode !== 'pvp');
        $('aiActionBox').classList.toggle('hidden', state.battleMode !== 'ai');
      });
    });

    // Count
    $('battleCountGroup').querySelectorAll('.seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.battleCount = Number(b.dataset.bcount);
        $('battleCountGroup').querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      });
    });

    // Time
    $('battleTimeGroup').querySelectorAll('.seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.battleTime = Number(b.dataset.btime);
        $('battleTimeGroup').querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      });
    });

    // AI level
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
      navigator.clipboard?.writeText(url).then(
        () => showToast('已複製對戰邀請連結！傳給好友點擊即可加入'),
        () => showToast(`房號：${state.roomCode}`)
      );
    });

    $('hostStartBattleBtn').addEventListener('click', async () => {
      if (!state.roomCode) return;
      await window.ArenaCloud.startRoom(state.roomCode);
    });

    $('battleAgainBtn').addEventListener('click', () => {
      cleanupRoomWatch();
      if (state.battleMode === 'ai') {
        startAiBattle();
      } else {
        showBattleScreen('battle-setup');
      }
    });

    $('battleBackBtn').addEventListener('click', () => {
      cleanupRoomWatch();
      showBattleScreen('battle-setup');
    });

    $('saveAllWrongBtn').addEventListener('click', () => {
      let added = 0;
      state.battleAnswers.forEach((a) => {
        if (!a.isCorrect) {
          state.mistakes.add(a.q.id);
          added++;
        }
      });
      saveJson(STORAGE_KEYS.mistakes, Array.from(state.mistakes));
      showToast(added > 0 ? `已將本場 ${added} 題錯題收入錯題本！` : '本場全對，沒有錯題！');
    });
  }

  function cleanupRoomWatch() {
    if (state.roomUnsub) { state.roomUnsub(); state.roomUnsub = null; }
    clearInterval(state.battleTimerId);
    clearTimeout(state.aiTimerId);
    state.roomCode = null;
    state.roomRole = null;
  }

  async function createPvpRoom() {
    if (!state.user) { openLoginModal(); return; }
    const cat = $('battleCategorySelect').value;
    const pool = shuffle(filterQuestions(cat));
    if (pool.length < state.battleCount) {
      showToast(`此分類僅有 ${pool.length} 題，不足 ${state.battleCount} 題`);
      return;
    }
    const picked = pool.slice(0, state.battleCount);
    const settings = {
      count: state.battleCount,
      timeLimit: state.battleTime,
      category: cat,
      categoryLabel: getCategoryLabel(cat)
    };
    try {
      $('createRoomBtn').disabled = true;
      const code = await window.ArenaCloud.createRoom(state.user, settings, picked.map((q) => q.id));
      state.roomCode = code;
      state.roomRole = 'host';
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

      // Render settings pills
      const s = room.settings || {};
      $('lobbySettingsSummary').innerHTML = `
        <span class="badge badge-accent">${escapeHtml(s.categoryLabel || '綜合')}</span>
        <span class="badge">${s.count || 10} 題</span>
        <span class="badge">每題 ${s.timeLimit || 20} 秒</span>
      `;

      // Render players
      const host = room.host;
      const guest = room.guest;
      $('lobbyPlayersList').innerHTML = `
        <div class="list-item">
          <div><strong>${escapeHtml(host.avatar)} ${escapeHtml(host.name)}</strong> <span class="badge badge-pine">房主</span></div>
          <span class="badge badge-pine">已就緒</span>
        </div>
        <div class="list-item">
          <div>${guest ? `<strong>${escapeHtml(guest.avatar)} ${escapeHtml(guest.name)}</strong> <span class="badge badge-accent">挑戰者</span>` : '<span class="body-muted">等待對手加入中…</span>'}</div>
          <span class="badge ${guest ? 'badge-pine' : ''}">${guest ? '已就緒' : '空位'}</span>
        </div>
      `;

      if (state.roomRole === 'host') {
        $('hostStartBattleBtn').classList.remove('hidden');
        $('guestWaitMsg').classList.add('hidden');
        $('hostStartBattleBtn').disabled = !guest;
        $('hostStartBattleBtn').textContent = guest ? '🔥 雙方就緒！立即開始對戰' : '等待對手加入中…';
      } else {
        $('hostStartBattleBtn').classList.add('hidden');
        $('guestWaitMsg').classList.remove('hidden');
      }

      // Sync opponent HUD during/after battle
      const opp = state.roomRole === 'host' ? room.guest : room.host;
      if (opp) {
        state.oppState = {
          name: opp.name,
          avatar: opp.avatar,
          score: opp.score || 0,
          progress: opp.progress || 0,
          correct: opp.correct || 0,
          finished: !!opp.finished
        };
        updateOpponentHud();
        if (state.battleFinished) {
          renderBattleResultScreen(room.settings);
        }
      }

      // Launch battle when host starts
      if (room.status === 'playing' && !battleLaunched) {
        battleLaunched = true;
        const qMap = getQuestionMap();
        const qs = (room.questionIds || []).map((id) => qMap[id]).filter(Boolean);
        state.battleMode = 'pvp';
        state.battleCount = s.count || qs.length;
        state.battleTime = s.timeLimit || 20;
        startBattleSession(qs, s);
      }
    });
  }

  function startAiBattle() {
    if (!state.user) { openLoginModal(); return; }
    cleanupRoomWatch();
    const cat = $('battleCategorySelect').value;
    const pool = shuffle(filterQuestions(cat));
    if (pool.length < state.battleCount) {
      showToast(`此分類僅有 ${pool.length} 題，不足 ${state.battleCount} 題`);
      return;
    }
    const picked = pool.slice(0, state.battleCount);
    const aiProfiles = {
      easy: { name: 'AI 穩健派 (B2)', avatar: '🤖', acc: 0.62 },
      medium: { name: 'AI 上榜生 (C1)', avatar: '🦉', acc: 0.78 },
      hard: { name: 'AI 滿分王 (C2)', avatar: '👑', acc: 0.90 }
    };
    const prof = aiProfiles[state.aiLevel] || aiProfiles.medium;
    state.battleMode = 'ai';
    state.oppState = {
      name: prof.name,
      avatar: prof.avatar,
      acc: prof.acc,
      score: 0,
      progress: 0,
      correct: 0,
      combo: 0,
      finished: false
    };
    startBattleSession(picked, {
      count: state.battleCount,
      timeLimit: state.battleTime,
      category: cat,
      categoryLabel: getCategoryLabel(cat)
    });
  }

  function startBattleSession(questions, settings) {
    state.battleQuestions = questions;
    state.battleSettings = settings;
    state.battleIndex = 0;
    state.battleScore = 0;
    state.battleCorrect = 0;
    state.battleCombo = 0;
    state.battleAnswers = [];
    state.battleFinished = false;
    state.battleRecordSaved = false;

    showBattleScreen('battle-arena');
    $('hudMyName').textContent = `${state.user.avatar} ${state.user.name}`;
    $('hudMyScore').textContent = '0';
    $('hudMyMeta').textContent = 'Combo 0';
    updateOpponentHud();
    renderBattleQuestion();
  }

  function updateOpponentHud() {
    const o = state.oppState;
    $('hudOppName').textContent = `${o.avatar || '🤖'} ${o.name || '對手'}`;
    $('hudOppScore').textContent = String(o.score || 0);
    $('hudOppMeta').textContent = o.finished
      ? `已完賽 (${o.correct}/${state.battleQuestions.length})`
      : `第 ${o.progress || 0}/${state.battleQuestions.length} 題`;
  }

  function renderBattleQuestion() {
    clearInterval(state.battleTimerId);
    clearTimeout(state.aiTimerId);
    const q = state.battleQuestions[state.battleIndex];
    if (!q) { finishBattle(); return; }

    state.battleLocked = false;
    state.battleTimeLeft = state.battleTime;
    $('hudProgress').textContent = `${state.battleIndex + 1} / ${state.battleQuestions.length}`;
    $('battleQMeta').textContent = `${q.examLabel || q.exam} · ${CAT_LABELS[q.category] || q.category}`;
    $('battleFeedbackBox').classList.add('hidden');

    // Passage if cloze/reading
    const pBox = $('battlePassageBox');
    const passage = q.passageId ? getPassageMap()[q.passageId] : null;
    if (passage) {
      pBox.textContent = `${passage.title ? passage.title + '\n\n' : ''}${passage.text}`;
      pBox.classList.remove('hidden');
      pBox.scrollTop = 0;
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

    // Start countdown
    updateTimerUI();
    state.battleTimerId = setInterval(() => {
      state.battleTimeLeft = Math.max(0, +(state.battleTimeLeft - 0.2).toFixed(1));
      updateTimerUI();
      if (state.battleTimeLeft <= 0) {
        clearInterval(state.battleTimerId);
        handleBattleAnswer(-1);
      }
    }, 200);

    // Simulate AI opponent answer for this question
    if (state.battleMode === 'ai') {
      const aiDelayMs = Math.min(state.battleTime * 800, 2200 + Math.random() * (state.battleTime * 420));
      state.aiTimerId = setTimeout(() => {
        simulateAiStep(state.battleIndex, aiDelayMs / 1000);
      }, aiDelayMs);
    }
  }

  function simulateAiStep(qIdx, usedSec) {
    if (state.battleMode !== 'ai') return;
    if (state.oppState.progress > qIdx) return;
    const isHit = Math.random() < (state.oppState.acc || 0.75);
    state.oppState.progress = qIdx + 1;
    if (isHit) {
      state.oppState.correct++;
      state.oppState.combo = (state.oppState.combo || 0) + 1;
      const rem = Math.max(0, state.battleTime - usedSec);
      const pts = 100 + Math.round((rem / state.battleTime) * 60) + Math.min(state.oppState.combo - 1, 5) * 15;
      state.oppState.score += pts;
    } else {
      state.oppState.combo = 0;
    }
    if (state.oppState.progress >= state.battleQuestions.length) {
      state.oppState.finished = true;
    }
    updateOpponentHud();
  }

  function updateTimerUI() {
    const pct = Math.max(0, (state.battleTimeLeft / state.battleTime) * 100);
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
      const speedBonus = Math.round((state.battleTimeLeft / state.battleTime) * 60);
      const comboBonus = Math.min(state.battleCombo - 1, 5) * 15;
      state.battleScore += 100 + speedBonus + comboBonus;
    } else {
      state.battleCombo = 0;
      state.mistakes.add(q.id);
      saveJson(STORAGE_KEYS.mistakes, Array.from(state.mistakes));
    }

    state.battleAnswers.push({ q, chosen: choiceIdx, isCorrect });

    // Ensure AI advances if player answered faster than AI timer
    if (state.battleMode === 'ai' && state.oppState.progress <= state.battleIndex) {
      clearTimeout(state.aiTimerId);
      simulateAiStep(state.battleIndex, state.battleTime * (0.35 + Math.random() * 0.35));
    }

    // Highlight buttons
    const btns = $('battleOptions').querySelectorAll('.option-btn');
    btns.forEach((b, i) => {
      b.disabled = true;
      if (i === q.answer) b.classList.add('correct');
      else if (i === choiceIdx) b.classList.add('wrong');
    });

    $('hudMyScore').textContent = String(state.battleScore);
    $('hudMyMeta').textContent = isCorrect ? `🔥 Combo ${state.battleCombo}` : 'Combo 0';

    const fb = $('battleFeedbackBox');
    fb.innerHTML = `<strong>${isCorrect ? '✅ 答對！' : (choiceIdx === -1 ? '⏱️ 時間到！' : '❌ 答錯')}</strong> ${escapeHtml(q.explanation || '')}`;
    fb.classList.remove('hidden');

    // Sync to Firebase RTDB if PvP
    if (state.battleMode === 'pvp' && state.roomCode && state.roomRole) {
      window.ArenaCloud.updatePlayerProgress(state.roomCode, state.roomRole, {
        score: state.battleScore,
        progress: state.battleIndex + 1,
        correct: state.battleCorrect,
        combo: state.battleCombo,
        finished: state.battleIndex + 1 >= state.battleQuestions.length
      });
    }

    setTimeout(() => {
      state.battleIndex++;
      if (state.battleIndex < state.battleQuestions.length) {
        renderBattleQuestion();
      } else {
        finishBattle();
      }
    }, 1350);
  }

  function finishBattle() {
    clearInterval(state.battleTimerId);
    clearTimeout(state.aiTimerId);
    state.battleFinished = true;
    showBattleScreen('battle-result');
    renderBattleResultScreen(state.battleSettings || {});
  }

  function renderBattleResultScreen(settings) {
    const total = state.battleQuestions.length || 1;
    const myAcc = Math.round((state.battleCorrect / total) * 100);
    const opp = state.oppState;
    const oppAcc = Math.round(((opp.correct || 0) / total) * 100);

    $('resMyName').textContent = `${state.user.avatar} ${state.user.name}`;
    $('resMyScore').textContent = String(state.battleScore);
    $('resMyAcc').textContent = `${myAcc}% 正確率 (${state.battleCorrect}/${total})`;

    $('resOppName').textContent = `${opp.avatar || '🤖'} ${opp.name || '對手'}`;
    $('resOppScore').textContent = String(opp.score || 0);
    $('resOppAcc').textContent = opp.finished || state.battleMode === 'ai'
      ? `${oppAcc}% 正確率 (${opp.correct || 0}/${total})`
      : '對手作答中（分數即時更新）…';

    let outcome = 'draw';
    if (state.battleScore > (opp.score || 0)) outcome = 'win';
    else if (state.battleScore < (opp.score || 0)) outcome = 'lose';

    const badge = $('battleOutcomeBadge');
    const title = $('battleOutcomeTitle');
    if (state.battleMode === 'pvp' && !opp.finished) {
      badge.className = 'badge badge-ochre';
      badge.textContent = '⏳ 等待對手完賽';
      title.textContent = '你已完賽！等待對手結算…';
    } else if (outcome === 'win') {
      badge.className = 'badge badge-pine';
      badge.textContent = '🏆 勝利 VICTORY';
      title.textContent = '精彩獲勝！手感火燙！';
    } else if (outcome === 'lose') {
      badge.className = 'badge badge-crimson';
      badge.textContent = '💪 惜敗 DEFEAT';
      title.textContent = '差一點！快檢討錯題再戰！';
    } else {
      badge.className = 'badge badge-accent';
      badge.textContent = '🤝 平手 DRAW';
      title.textContent = '勢均力敵的精彩對決！';
    }

    // Save record once (for AI immediately, for PvP once opponent finishes or after 1st finish)
    if (!state.battleRecordSaved && (state.battleMode === 'ai' || opp.finished)) {
      state.battleRecordSaved = true;
      window.ArenaCloud.recordMatch(state.user, {
        timestamp: Date.now(),
        mode: state.battleMode,
        outcome,
        myScore: state.battleScore,
        oppScore: opp.score || 0,
        oppName: opp.name || '對手',
        myAcc,
        count: total,
        timeLimit: settings.timeLimit || state.battleTime,
        categoryLabel: settings.categoryLabel || '綜合'
      });
    }

    // Render review list
    const letters = ['A', 'B', 'C', 'D'];
    $('battleReviewList').innerHTML = state.battleAnswers.map((item, idx) => `
      <div class="explain-box">
        <div class="row-between" style="margin-bottom:4px;">
          <strong>#${idx + 1} · ${escapeHtml(item.q.examLabel || item.q.exam)}</strong>
          <span class="badge ${item.isCorrect ? 'badge-pine' : 'badge-crimson'}">${item.isCorrect ? '答對' : '答錯'}</span>
        </div>
        <div style="color:var(--text); margin-bottom:6px;">${escapeHtml(item.q.question)}</div>
        <div style="font-size:12.5px; margin-bottom:4px;">
          正解：<strong>(${letters[item.q.answer]}) ${escapeHtml(item.q.options[item.q.answer])}</strong>
          ${!item.isCorrect ? ` ｜ 你的選擇：${item.chosen >= 0 ? `(${letters[item.chosen]}) ${escapeHtml(item.q.options[item.chosen])}` : '未作答'}` : ''}
        </div>
        <div>${escapeHtml(item.q.explanation || '')}</div>
      </div>
    `).join('');
  }

  // ==================== STUDY TAB (學習專區) ====================
  function initStudyTab() {
    $('accentLabel').textContent = state.accent === 'en-GB' ? 'UK' : 'US';
    $('accentToggleBtn').addEventListener('click', () => {
      state.accent = state.accent === 'en-US' ? 'en-GB' : 'en-US';
      localStorage.setItem(STORAGE_KEYS.accent, state.accent);
      $('accentLabel').textContent = state.accent === 'en-GB' ? 'UK' : 'US';
      showToast(`已切換為${state.accent === 'en-GB' ? '英式 (UK)' : '美式 (US)'}發音`);
    });

    // Sub-tabs
    $('studySubTabs').querySelectorAll('.seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const target = b.dataset.stab;
        $('studySubTabs').querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
        ['vocab', 'grammar', 'analysis'].forEach((k) => {
          $('study-' + k).classList.toggle('hidden', k !== target);
        });
      });
    });

    // Vocab level chips
    $('vocabLevelChips').querySelectorAll('.chip').forEach((c) => {
      c.addEventListener('click', () => {
        state.vocabLevel = c.dataset.vlevel;
        $('vocabLevelChips').querySelectorAll('.chip').forEach((x) => x.classList.toggle('active', x === c));
        renderVocabList();
      });
    });

    // Build dynamic category chips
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
      $('toggleMaskBtn').textContent = state.vocabMask ? '👁️ 顯示中文' : '🙈 遮中文';
      renderVocabList();
    });

    $('vocabCountLabel').textContent = `${getVocabList().length} 核心詞`;
    renderVocabList();
    renderGrammarGuides();
    renderExamAnalysis();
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
      container.innerHTML = `<div class="surface-card"><p class="body-muted">找不到符合條件的單字。</p></div>`;
      return;
    }

    container.innerHTML = filtered.slice(0, 120).map((v) => {
      const lb = LEVEL_BADGE[v.level] || LEVEL_BADGE[2];
      const isMastered = state.masteredVocab.has(v.word);
      const isSaved = state.savedVocab.has(v.word);
      return `
        <div class="vocab-card" data-word="${escapeHtml(v.word)}">
          <div class="row-between">
            <div>
              <span class="vocab-word">${escapeHtml(v.word)}</span>
              <span class="vocab-pos">${escapeHtml(v.pos || '')}</span>
            </div>
            <div class="row-wrap" style="gap:5px;">
              <button class="icon-chip v-speak-btn" type="button" title="發音">🔊</button>
              <button class="icon-chip v-save-btn" type="button" title="加入生字本">${isSaved ? '⭐' : '☆'}</button>
              <button class="icon-chip v-master-btn" type="button" style="${isMastered ? 'border-color:var(--pine); color:var(--pine);' : ''}">${isMastered ? '✓ 已熟' : '熟記'}</button>
            </div>
          </div>
          <div class="row-wrap">
            <span class="badge ${lb.cls}">${lb.label}</span>
            ${v.category ? `<span class="badge">${escapeHtml(v.category)}</span>` : ''}
            ${(v.sources || []).map((s) => `<span class="badge">${escapeHtml(s)}</span>`).join('')}
          </div>
          <div class="vocab-meaning ${state.vocabMask ? 'masked' : ''}" title="${state.vocabMask ? '點擊偷看中文' : ''}">${escapeHtml(v.meaning)}</div>
          ${v.example ? `<div class="vocab-example">${escapeHtml(v.example)}</div>` : ''}
          ${v.note ? `<div class="vocab-note">💡 ${escapeHtml(v.note)}</div>` : ''}
          ${v.confusable ? `<div class="vocab-note">⚠️ 易混淆：${escapeHtml(v.confusable)}</div>` : ''}
        </div>
      `;
    }).join('') + (filtered.length > 120 ? `<p class="body-muted" style="text-align:center;">顯示前 120 筆（共 ${filtered.length} 筆），請用篩選或搜尋縮小範圍。</p>` : '');

    container.querySelectorAll('.vocab-card').forEach((card) => {
      const word = card.dataset.word;
      card.querySelector('.v-speak-btn').addEventListener('click', () => speakWord(word));
      card.querySelector('.v-save-btn').addEventListener('click', () => {
        if (state.savedVocab.has(word)) state.savedVocab.delete(word);
        else state.savedVocab.add(word);
        saveJson(STORAGE_KEYS.savedVocab, Array.from(state.savedVocab));
        renderVocabList();
      });
      card.querySelector('.v-master-btn').addEventListener('click', () => {
        if (state.masteredVocab.has(word)) state.masteredVocab.delete(word);
        else state.masteredVocab.add(word);
        saveJson(STORAGE_KEYS.masteredVocab, Array.from(state.masteredVocab));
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
          <strong style="font-size:15px;">${escapeHtml(g.title)}</strong>
          <span class="badge badge-crimson">${escapeHtml(g.freq)}</span>
        </div>
        <div class="vocab-example"><strong>公式：</strong>${escapeHtml(g.formula)}</div>
        <div class="vocab-note"><strong>⚠️ 考場陷阱：</strong>${escapeHtml(g.trap)}</div>
        <div class="vocab-note" style="color:var(--accent-text);"><strong>原題例句：</strong>${escapeHtml(g.example)}</div>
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
        <h3 class="card-heading" style="margin:0;">📊 9 份考卷題型分布統計（共 ${qs.length} 題）</h3>
        ${Object.entries(counts).map(([k, v]) => `
          <div class="bar-row">
            <span style="width:84px; font-weight:600;">${CAT_LABELS[k]}</span>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round((v / total) * 100)}%"></div></div>
            <span style="width:62px; text-align:right; color:var(--muted);">${v} 題 (${Math.round((v / total) * 100)}%)</span>
          </div>
        `).join('')}
      </div>

      <div class="surface-card stack-sm">
        <h3 class="card-heading" style="margin:0;">🔍 歷屆命題核心趨勢</h3>
        ${info.trends.map((t) => `
          <div class="explain-box">
            <strong>${escapeHtml(t.title)}</strong>
            <div style="margin-top:4px;">${escapeHtml(t.body)}</div>
          </div>
        `).join('')}
      </div>

      <div class="surface-card stack-sm">
        <h3 class="card-heading" style="margin:0;">🚀 考場高分搶分 SOP</h3>
        ${info.highScoreSOP.map((s) => `
          <div class="explain-box">
            <strong>${escapeHtml(s.step)}</strong>
            <div style="margin-top:4px;">${escapeHtml(s.detail)}</div>
          </div>
        `).join('')}
      </div>
    `;
  }

  // ==================== QUIZ TAB (測驗專區) ====================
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
      const pool = shuffle(filterQuestions(cat, diff));
      if (!pool.length) {
        showToast(cat === 'mistakes' ? '目前錯題本是空的，真棒！' : '找不到符合條件的題目');
        return;
      }
      startQuizSession(pool.slice(0, Math.min(cnt, pool.length)), null);
    });

    $('exitQuizBtn').addEventListener('click', () => {
      clearInterval(state.quizTimerId);
      showQuizScreen('quiz-setup');
    });

    $('quizPrevBtn').addEventListener('click', () => {
      if (state.quizIndex > 0) {
        state.quizIndex--;
        renderQuizQuestion();
      }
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
      if (state.mistakes.has(q.id)) {
        state.mistakes.delete(q.id);
        showToast('已從錯題本移除');
      } else {
        state.mistakes.add(q.id);
        showToast('已加入錯題本');
      }
      saveJson(STORAGE_KEYS.mistakes, Array.from(state.mistakes));
      updateQuizBookmarkBtn();
    });

    $('quizBackSetupBtn').addEventListener('click', () => showQuizScreen('quiz-setup'));
    $('quizRetryWrongBtn').addEventListener('click', () => {
      const wrongQs = state.quizQuestions.filter((q) => state.quizAnswers[q.id] !== q.answer);
      if (!wrongQs.length) { showToast('本回全對，沒有錯題可重練！'); return; }
      startQuizSession(wrongQs, null);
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
            <span class="badge badge-accent">${ex.year} 年 · ${ex.track} 卷</span>
            ${best !== undefined ? `<span class="badge badge-pine">最高 ${best} 分</span>` : ''}
          </div>
          <strong style="font-size:14.5px;">${escapeHtml(ex.label)}</strong>
          <span class="body-muted">${ex.count} 題完整試卷</span>
        </button>
      `;
    }).join('');

    $('examPaperGrid').querySelectorAll('.exam-card').forEach((card) => {
      card.addEventListener('click', () => {
        const code = card.dataset.exam;
        const qs = getQuestions().filter((q) => q.exam === code).sort((a, b) => a.num - b.num);
        if (!qs.length) { showToast('此考卷尚無題目'); return; }
        startQuizSession(qs, code);
      });
    });
  }

  function startQuizSession(questions, examCode) {
    state.quizQuestions = questions;
    state.quizIndex = 0;
    state.quizAnswers = {};
    state.quizExamCode = examCode;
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
    const saved = q && state.mistakes.has(q.id);
    $('quizBookmarkBtn').textContent = saved ? '★ 已收錯題' : '☆ 收藏錯題';
  }

  function renderQuizQuestion() {
    const q = state.quizQuestions[state.quizIndex];
    const total = state.quizQuestions.length;
    $('quizProgressLabel').textContent = `${state.quizIndex + 1} / ${total}`;
    $('quizProgressFill').style.width = `${Math.round(((state.quizIndex + 1) / total) * 100)}%`;
    $('quizQTag').textContent = `${q.examLabel || q.exam} · Q${q.num} · ${CAT_LABELS[q.category] || q.category}`;
    updateQuizBookmarkBtn();

    const pBox = $('quizPassageBox');
    const passage = q.passageId ? getPassageMap()[q.passageId] : null;
    if (passage) {
      pBox.textContent = `${passage.title ? passage.title + '\n\n' : ''}${passage.text}`;
      pBox.classList.remove('hidden');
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
          saveJson(STORAGE_KEYS.mistakes, Array.from(state.mistakes));
        }
        renderQuizQuestion();
      });
      optsEl.appendChild(btn);
    });

    const expBox = $('quizExplainBox');
    if (showInstant) {
      expBox.innerHTML = `<strong>${chosen === q.answer ? '✅ 正確！' : '❌ 答錯'}</strong> 正解為 (${letters[q.answer]})。<br>${escapeHtml(q.explanation || '')}`;
      expBox.classList.remove('hidden');
    } else {
      expBox.classList.add('hidden');
    }

    $('quizPrevBtn').disabled = state.quizIndex === 0;
    $('quizNextBtn').textContent = state.quizIndex === total - 1 ? '交卷看成績' : '下一題';
  }

  function finishQuizSession() {
    clearInterval(state.quizTimerId);
    const total = state.quizQuestions.length || 1;
    let correct = 0;
    const catStats = {};

    state.quizQuestions.forEach((q) => {
      const ans = state.quizAnswers[q.id];
      const ok = ans === q.answer;
      if (ok) correct++;
      else state.mistakes.add(q.id);
      if (!catStats[q.category]) catStats[q.category] = { ok: 0, total: 0 };
      catStats[q.category].total++;
      if (ok) catStats[q.category].ok++;
    });
    saveJson(STORAGE_KEYS.mistakes, Array.from(state.mistakes));

    const score = Math.round((correct / total) * 100);
    if (state.quizExamCode) {
      state.examBest[state.quizExamCode] = Math.max(state.examBest[state.quizExamCode] || 0, score);
      saveJson(STORAGE_KEYS.examBest, state.examBest);
    }

    const sec = Math.floor((Date.now() - state.quizStartTime) / 1000);
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');

    $('quizScoreBig').textContent = `${score} 分`;
    $('quizScoreSub').textContent = `答對 ${correct} / ${total} 題 · 用時 ${m}:${s}`;
    $('quizCatBreakdown').innerHTML = Object.entries(catStats).map(([k, v]) => `
      <div class="bar-row">
        <span style="width:84px; font-weight:600;">${CAT_LABELS[k] || k}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.round((v.ok / v.total) * 100)}%"></div></div>
        <span style="width:66px; text-align:right; color:var(--muted);">${v.ok}/${v.total} (${Math.round((v.ok / v.total) * 100)}%)</span>
      </div>
    `).join('');

    const letters = ['A', 'B', 'C', 'D'];
    $('quizReviewList').innerHTML = state.quizQuestions.map((q, idx) => {
      const chosen = state.quizAnswers[q.id];
      const ok = chosen === q.answer;
      return `
        <div class="explain-box">
          <div class="row-between" style="margin-bottom:4px;">
            <strong>#${idx + 1} · ${escapeHtml(q.examLabel || q.exam)} Q${q.num}</strong>
            <span class="badge ${ok ? 'badge-pine' : 'badge-crimson'}">${ok ? '答對' : '答錯'}</span>
          </div>
          <div style="color:var(--text); margin-bottom:6px;">${escapeHtml(q.question)}</div>
          <div style="font-size:12.5px; margin-bottom:4px;">
            正解：<strong>(${letters[q.answer]}) ${escapeHtml(q.options[q.answer])}</strong>
            ${!ok ? ` ｜ 你的選擇：${chosen !== undefined ? `(${letters[chosen]}) ${escapeHtml(q.options[chosen])}` : '未作答'}` : ''}
          </div>
          <div>${escapeHtml(q.explanation || '')}</div>
        </div>
      `;
    }).join('');

    showQuizScreen('quiz-result');
  }

  // ==================== RECORDS & LEADERBOARD ====================
  async function refreshRecordsTab() {
    if (!state.user) return;
    $('historySyncBadge').textContent = window.ArenaCloud.isConnected() ? 'Firebase 雲端同步' : '本機離線紀錄';
    const history = await window.ArenaCloud.fetchHistory(state.user.uid);
    const total = history.length;
    const wins = history.filter((h) => h.outcome === 'win').length;
    const best = history.reduce((m, h) => Math.max(m, h.myScore || 0), 0);

    $('statMatches').textContent = String(total);
    $('statWinRate').textContent = total ? `${Math.round((wins / total) * 100)}%` : '0%';
    $('statBestScore').textContent = String(best);

    const histEl = $('battleHistoryList');
    if (!history.length) {
      histEl.innerHTML = `<p class="body-muted">尚無對戰紀錄，快去「對戰」打一場吧！</p>`;
    } else {
      histEl.innerHTML = history.slice(0, 25).map((h) => {
        const dt = new Date(h.timestamp || Date.now());
        const timeStr = `${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        const badgeCls = h.outcome === 'win' ? 'badge-pine' : (h.outcome === 'lose' ? 'badge-crimson' : 'badge-accent');
        const badgeTxt = h.outcome === 'win' ? '勝' : (h.outcome === 'lose' ? '敗' : '平');
        return `
          <div class="list-item">
            <div class="stack-xs" style="gap:2px;">
              <div><span class="badge ${badgeCls}">${badgeTxt}</span> <strong>vs ${escapeHtml(h.oppName || '對手')}</strong></div>
              <div class="body-muted" style="font-size:12px;">${escapeHtml(h.categoryLabel || '綜合')} · ${h.count}題/${h.timeLimit}秒 · ${timeStr}</div>
            </div>
            <div style="text-align:right;">
              <strong style="font-size:16px; color:var(--accent-text);">${h.myScore}</strong>
              <span class="body-muted"> : ${h.oppScore}</span>
              <div class="body-muted" style="font-size:11px;">正確率 ${h.myAcc || 0}%</div>
            </div>
          </div>
        `;
      }).join('');
    }

    const lb = await window.ArenaCloud.fetchLeaderboard();
    const lbEl = $('leaderboardList');
    if (!lb.length) {
      lbEl.innerHTML = `<p class="body-muted">排行榜尚無紀錄，打完第一場對戰即可上榜！</p>`;
    } else {
      lbEl.innerHTML = lb.map((u, i) => {
        const rankCls = i === 0 ? 'top1' : (i === 1 ? 'top2' : (i === 2 ? 'top3' : ''));
        const wr = u.matches ? Math.round(((u.wins || 0) / u.matches) * 100) : 0;
        const isMe = state.user && u.uid === state.user.uid;
        return `
          <div class="list-item" style="${isMe ? 'border-color:var(--accent); background:var(--accent-soft);' : ''}">
            <div class="row-wrap" style="gap:10px;">
              <div class="rank-num ${rankCls}">${i + 1}</div>
              <div>
                <strong>${escapeHtml(u.avatar || '🎓')} ${escapeHtml(u.name || '玩家')}${isMe ? ' (你)' : ''}</strong>
                <div class="body-muted" style="font-size:11.5px;">${u.matches || 0} 場 · 勝率 ${wr}% · 最高 ${u.bestScore || 0}</div>
              </div>
            </div>
            <strong style="font-size:16px; color:var(--accent-text);">${u.totalPoints || 0} pts</strong>
          </div>
        `;
      }).join('');
    }
  }

  // ==================== BOOTSTRAP ====================
  function registerPwa() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    initNav();
    initAuth();
    initBattleSetup();
    initStudyTab();
    initQuizTab();
    $('refreshLeaderboardBtn').addEventListener('click', refreshRecordsTab);
    registerPwa();
  });
})();
