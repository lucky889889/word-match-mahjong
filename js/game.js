/**
 * 词牌连连看核心游戏引擎
 * - 支持 CEFR A1 / A2 / B1 / B2 四个英语等级切换（共 416 词）
 * - 支持「麻将混排牌阵」与「左英右中分栏」双布局
 * - 支持「明牌消除」与「盲翻记忆」双玩法
 * - 支持洗牌重排、连击计数、语音朗读、本地分等级掌握度记录与回合复盘
 */
(() => {
  const STORAGE_KEY = 'word_match_mahjong_mastered_v1';

  const isNarrow = window.innerWidth <= 640;

  const state = {
    level: 'A1',
    category: 'all',
    layout: 'mahjong',      // 'mahjong' | 'split'
    mode: 'match',          // 'match' | 'memory'
    pairCount: isNarrow ? 12 : 16,
    tableTheme: 'jade',     // 'jade' | 'wood'
    roundWords: [],
    mixedTiles: [],         // [{ word, side, uid }]
    splitEnTiles: [],
    splitZhTiles: [],
    selectedEn: null,       // { id, uid }
    selectedZh: null,       // { id, uid }
    matchedIds: new Set(),
    mistakeIds: new Set(),
    masteredByLevel: { A1: [], A2: [], B1: [], B2: [] },
    recentByLevel: { A1: [], A2: [], B1: [], B2: [] },
    attempts: 0,
    correctMatches: 0,
    combo: 0,
    maxCombo: 0,
    locked: false,
    timerId: null,
    startTime: null,
    elapsedSec: 0
  };

  const els = {
    levelTabs: document.getElementById('level-tabs'),
    activeLevelPill: document.getElementById('active-level-pill'),
    activeLevelDesc: document.getElementById('active-level-desc'),
    selectCategory: document.getElementById('select-category'),
    selectSize: document.getElementById('select-size'),
    layoutMahjong: document.getElementById('layout-mahjong'),
    layoutSplit: document.getElementById('layout-split'),
    modeMatch: document.getElementById('mode-match'),
    modeMemory: document.getElementById('mode-memory'),
    btnTheme: document.getElementById('btn-theme'),
    themeLabel: document.getElementById('theme-label'),
    btnSpeech: document.getElementById('btn-speech'),
    btnSound: document.getElementById('btn-sound'),
    btnShuffle: document.getElementById('btn-shuffle'),
    btnHint: document.getElementById('btn-hint'),
    btnRestart: document.getElementById('btn-restart'),
    statProgress: document.getElementById('stat-progress'),
    statCombo: document.getElementById('stat-combo'),
    statAccuracy: document.getElementById('stat-accuracy'),
    statTimer: document.getElementById('stat-timer'),
    statMastered: document.getElementById('stat-mastered'),
    progressFill: document.getElementById('progress-fill'),
    tableTip: document.getElementById('table-tip'),
    boardMahjong: document.getElementById('board-mahjong'),
    boardSplit: document.getElementById('board-split'),
    splitEn: document.getElementById('split-en'),
    splitZh: document.getElementById('split-zh'),
    roundSummary: document.getElementById('round-summary'),
    summaryKicker: document.getElementById('summary-kicker'),
    summaryTitle: document.getElementById('summary-title'),
    summaryStars: document.getElementById('summary-stars'),
    summaryTime: document.getElementById('summary-time'),
    summaryAccuracy: document.getElementById('summary-accuracy'),
    summaryMaxCombo: document.getElementById('summary-max-combo'),
    summaryMastered: document.getElementById('summary-mastered'),
    reviewList: document.getElementById('review-list'),
    btnReplaySame: document.getElementById('btn-replay-same'),
    btnNextRound: document.getElementById('btn-next-round')
  };

  const speakerSVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>`;
  const checkSVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

  function shuffle(list) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function formatTime(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        CEFR_LEVELS.forEach((l) => {
          if (Array.isArray(parsed[l.id])) {
            state.masteredByLevel[l.id] = parsed[l.id];
          }
        });
      }
    } catch (_) {
      // Ignore storage unavailable
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.masteredByLevel));
    } catch (_) {
      // Ignore storage unavailable
    }
  }

  function addMastered(level, wordId) {
    const arr = state.masteredByLevel[level];
    if (!arr.includes(wordId)) {
      arr.push(wordId);
      saveProgress();
      renderLevelTabs();
    }
  }

  function getCurrentLevelWords() {
    return WORD_BANK[state.level] || [];
  }

  function renderLevelTabs() {
    els.levelTabs.innerHTML = '';
    CEFR_LEVELS.forEach((lvl) => {
      const total = WORD_BANK[lvl.id].length;
      const mastered = state.masteredByLevel[lvl.id].length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.className = `level-tab${state.level === lvl.id ? ' active' : ''}`;
      btn.setAttribute('aria-selected', String(state.level === lvl.id));
      btn.dataset.level = lvl.id;
      btn.innerHTML = `
        <span class="level-tab-main">
          <span class="level-tab-name"><i class="level-dot" style="background:${lvl.accent}"></i>${lvl.label}</span>
          <span class="level-tab-desc">${lvl.desc}</span>
        </span>
        <span class="level-tab-count" title="已掌握 / 总词数">${mastered}/${total}</span>
      `;
      btn.addEventListener('click', () => switchLevel(lvl.id));
      els.levelTabs.appendChild(btn);
    });

    const activeInfo = CEFR_LEVELS.find((l) => l.id === state.level);
    els.activeLevelPill.textContent = `CEFR ${state.level}`;
    els.activeLevelPill.dataset.level = state.level;
    els.activeLevelDesc.textContent = `${activeInfo.desc} · 点选对应的英文牌与中文牌即可清脆翻牌消除`;
  }

  function populateCategories() {
    const cats = LEVEL_CATEGORIES[state.level] || [];
    const words = getCurrentLevelWords();
    els.selectCategory.innerHTML = '';
    cats.forEach((cat) => {
      const count = cat.id === 'all'
        ? words.length
        : words.filter((w) => w.category === cat.id).length;
      const opt = document.createElement('option');
      opt.value = cat.id;
      opt.textContent = `${cat.label} (${count})`;
      els.selectCategory.appendChild(opt);
    });
    els.selectCategory.value = state.category;
  }

  function pickRoundWords(reuseSame = false) {
    if (reuseSame && state.roundWords.length > 0) {
      return state.roundWords.slice();
    }

    const words = getCurrentLevelWords();
    let pool = state.category === 'all'
      ? words
      : words.filter((w) => w.category === state.category);

    // 如果单个主题只有 16 词而用户选了 20 组，则自动从本级其他词补齐
    if (pool.length < state.pairCount) {
      const extras = shuffle(words.filter((w) => !pool.some((p) => p.id === w.id)));
      pool = pool.concat(extras.slice(0, state.pairCount - pool.length));
    }

    const recent = state.recentByLevel[state.level];
    const fresh = pool.filter((w) => !recent.includes(w.id));
    let picked;
    if (fresh.length >= state.pairCount) {
      picked = shuffle(fresh).slice(0, state.pairCount);
    } else {
      const rest = pool.filter((w) => !fresh.some((f) => f.id === w.id));
      picked = shuffle(fresh).concat(shuffle(rest)).slice(0, state.pairCount);
    }

    state.recentByLevel[state.level] = recent.concat(picked.map((w) => w.id)).slice(-32);
    return picked;
  }

  function stopTimer() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function startTimerIfNeeded() {
    if (state.startTime !== null) return;
    state.startTime = Date.now();
    state.timerId = setInterval(() => {
      state.elapsedSec = Math.floor((Date.now() - state.startTime) / 1000);
      els.statTimer.textContent = formatTime(state.elapsedSec);
    }, 250);
  }

  function updateStats() {
    const total = state.roundWords.length;
    const matched = state.matchedIds.size;
    els.statProgress.textContent = `${matched} / ${total}`;
    els.statCombo.textContent = state.combo > 0 ? `×${state.combo}` : '0';
    const acc = state.attempts === 0
      ? 100
      : Math.round((state.correctMatches / state.attempts) * 100);
    els.statAccuracy.textContent = `${acc}%`;
    els.statTimer.textContent = formatTime(state.elapsedSec);
    els.statMastered.textContent = `${state.masteredByLevel[state.level].length} / ${getCurrentLevelWords().length}`;
    els.progressFill.style.width = `${total > 0 ? (matched / total) * 100 : 0}%`;
  }

  function createTileElement(item, index) {
    const { word, side, uid } = item;
    const isMemory = state.mode === 'memory';
    const isMatched = state.matchedIds.has(word.id);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mahjong-tile';
    btn.dataset.id = word.id;
    btn.dataset.side = side;
    btn.dataset.uid = uid;
    btn.setAttribute('role', 'listitem');
    btn.setAttribute('aria-pressed', 'false');

    if (isMemory) {
      btn.classList.add('memory-cover');
      if (!isMatched) btn.classList.add('is-flipped');
      else {
        btn.classList.add('is-matched', 'memory-matched');
        btn.disabled = true;
      }
    } else if (isMatched) {
      btn.classList.add('is-matched', 'is-flipped');
      btn.disabled = true;
    }

    const enLong = word.en.length >= 12 ? ' xlong' : word.en.length >= 9 ? ' long' : '';
    const zhLong = word.zh.length >= 5 ? ' long' : '';

    const frontHTML = side === 'en'
      ? `
        <span class="tile-seal">EN</span>
        <span class="tile-speak" role="button" tabindex="-1" title="朗读 ${word.en}" aria-label="朗读 ${word.en}">${speakerSVG}</span>
        <span class="tile-word-en${enLong}">${word.en}</span>
        <span class="tile-ipa">${word.ipa}</span>
      `
      : `
        <span class="tile-seal">中</span>
        <span class="tile-word-zh${zhLong}">${word.zh}</span>
        <span class="tile-pos">${word.pos}</span>
      `;

    const backHTML = isMemory
      ? `
        <span class="memory-glyph">${side === 'en' ? 'EN' : '中'}</span>
        <span class="memory-num">#${index + 1}</span>
      `
      : `
        <span class="cleared-mark">${checkSVG}已翻</span>
        <span class="cleared-word">${word.en}</span>
      `;

    btn.innerHTML = `
      <span class="tile-inner">
        <span class="tile-face tile-front">${frontHTML}</span>
        <span class="tile-face tile-back">${backHTML}</span>
      </span>
    `;

    btn.addEventListener('click', (e) => {
      if (e.target.closest('.tile-speak')) {
        e.stopPropagation();
        SoundManager.speak(word.en);
        return;
      }
      handleTileClick(item, btn);
    });

    return btn;
  }

  function renderBoard() {
    const isMahjong = state.layout === 'mahjong';
    els.boardMahjong.classList.toggle('hidden', !isMahjong);
    els.boardSplit.classList.toggle('hidden', isMahjong);

    els.tableTip.textContent = state.mode === 'memory'
      ? '盲翻模式：绿背为英文牌，红背为中文牌，各翻一张配对'
      : isMahjong
        ? '麻将牌阵：任意点选 1 张英文牌 + 1 张对应中文牌即可消除'
        : '左英右中：左侧选英文牌，右侧选对应中文牌即可消除';

    if (isMahjong) {
      els.boardMahjong.dataset.pairs = String(state.pairCount);
      els.boardMahjong.innerHTML = '';
      state.mixedTiles.forEach((item, idx) => {
        els.boardMahjong.appendChild(createTileElement(item, idx));
      });
    } else {
      els.splitEn.dataset.pairs = String(state.pairCount);
      els.splitZh.dataset.pairs = String(state.pairCount);
      els.splitEn.innerHTML = '';
      els.splitZh.innerHTML = '';
      state.splitEnTiles.forEach((item, idx) => els.splitEn.appendChild(createTileElement(item, idx)));
      state.splitZhTiles.forEach((item, idx) => els.splitZh.appendChild(createTileElement(item, idx)));
    }
  }

  function getActiveContainer() {
    return state.layout === 'mahjong' ? els.boardMahjong : els.boardSplit;
  }

  function getTileEl(uid) {
    return getActiveContainer().querySelector(`.mahjong-tile[data-uid="${uid}"]`);
  }

  function getTileElBySideAndId(side, id) {
    return getActiveContainer().querySelector(`.mahjong-tile[data-side="${side}"][data-id="${id}"]`);
  }

  function clearSelection() {
    if (state.selectedEn) {
      const el = getTileEl(state.selectedEn.uid);
      if (el) {
        el.classList.remove('is-selected');
        el.setAttribute('aria-pressed', 'false');
        if (state.mode === 'memory' && !state.matchedIds.has(state.selectedEn.id)) {
          el.classList.add('is-flipped');
        }
      }
      state.selectedEn = null;
    }
    if (state.selectedZh) {
      const el = getTileEl(state.selectedZh.uid);
      if (el) {
        el.classList.remove('is-selected');
        el.setAttribute('aria-pressed', 'false');
        if (state.mode === 'memory' && !state.matchedIds.has(state.selectedZh.id)) {
          el.classList.add('is-flipped');
        }
      }
      state.selectedZh = null;
    }
  }

  function handleTileClick(item, tileEl) {
    if (state.locked) return;
    if (state.matchedIds.has(item.word.id)) return;

    startTimerIfNeeded();

    const { word, side, uid } = item;
    const currentSameSide = side === 'en' ? state.selectedEn : state.selectedZh;

    // 再次点击已选中的牌：明牌模式下取消选中
    if (currentSameSide && currentSameSide.uid === uid) {
      if (state.mode === 'match') {
        tileEl.classList.remove('is-selected');
        tileEl.setAttribute('aria-pressed', 'false');
        if (side === 'en') state.selectedEn = null;
        else state.selectedZh = null;
      } else if (side === 'en') {
        SoundManager.speak(word.en);
      }
      return;
    }

    // 同侧切换另一张牌
    if (currentSameSide) {
      const prevEl = getTileEl(currentSameSide.uid);
      if (prevEl) {
        prevEl.classList.remove('is-selected');
        prevEl.setAttribute('aria-pressed', 'false');
        if (state.mode === 'memory') {
          prevEl.classList.add('is-flipped');
        }
      }
    }

    if (side === 'en') {
      state.selectedEn = { id: word.id, uid };
      SoundManager.speak(word.en);
    } else {
      state.selectedZh = { id: word.id, uid };
    }

    tileEl.classList.add('is-selected');
    tileEl.setAttribute('aria-pressed', 'true');
    if (state.mode === 'memory') {
      tileEl.classList.remove('is-flipped');
    }
    SoundManager.playSelect();

    if (state.selectedEn && state.selectedZh) {
      evaluatePair(state.selectedEn, state.selectedZh);
    }
  }

  function evaluatePair(enSel, zhSel) {
    state.locked = true;
    state.attempts += 1;

    const enEl = getTileEl(enSel.uid);
    const zhEl = getTileEl(zhSel.uid);

    if (enSel.id === zhSel.id) {
      state.correctMatches += 1;
      state.combo += 1;
      if (state.combo > state.maxCombo) state.maxCombo = state.combo;
      state.matchedIds.add(enSel.id);
      addMastered(state.level, enSel.id);

      SoundManager.playMatch(state.combo);
      enEl.classList.remove('is-selected');
      zhEl.classList.remove('is-selected');
      enEl.classList.add('is-match-flash');
      zhEl.classList.add('is-match-flash');

      setTimeout(() => {
        enEl.classList.remove('is-match-flash');
        zhEl.classList.remove('is-match-flash');
        enEl.classList.add('is-matched');
        zhEl.classList.add('is-matched');
        enEl.disabled = true;
        zhEl.disabled = true;

        if (state.mode === 'match') {
          enEl.classList.add('is-flipped');
          zhEl.classList.add('is-flipped');
        } else {
          enEl.classList.add('memory-matched');
          zhEl.classList.add('memory-matched');
        }

        state.selectedEn = null;
        state.selectedZh = null;
        state.locked = false;
        updateStats();

        if (state.matchedIds.size === state.roundWords.length) {
          finishRound();
        }
      }, 220);
    } else {
      state.combo = 0;
      state.mistakeIds.add(enSel.id);
      state.mistakeIds.add(zhSel.id);
      SoundManager.playMismatch();

      enEl.classList.add('is-mismatch');
      zhEl.classList.add('is-mismatch');

      setTimeout(() => {
        enEl.classList.remove('is-mismatch', 'is-selected');
        zhEl.classList.remove('is-mismatch', 'is-selected');
        enEl.setAttribute('aria-pressed', 'false');
        zhEl.setAttribute('aria-pressed', 'false');
        if (state.mode === 'memory') {
          enEl.classList.add('is-flipped');
          zhEl.classList.add('is-flipped');
        }
        state.selectedEn = null;
        state.selectedZh = null;
        state.locked = false;
        updateStats();
      }, state.mode === 'memory' ? 760 : 440);
    }
  }

  function shuffleRemaining() {
    if (state.locked) return;
    clearSelection();

    const shuffleUnmatchedInPlace = (arr) => {
      const unmatchedIndices = [];
      const unmatchedItems = [];
      arr.forEach((item, idx) => {
        if (!state.matchedIds.has(item.word.id)) {
          unmatchedIndices.push(idx);
          unmatchedItems.push(item);
        }
      });
      const mixed = shuffle(unmatchedItems);
      const next = arr.slice();
      unmatchedIndices.forEach((idx, i) => {
        next[idx] = mixed[i];
      });
      return next;
    };

    state.mixedTiles = shuffleUnmatchedInPlace(state.mixedTiles);
    state.splitEnTiles = shuffleUnmatchedInPlace(state.splitEnTiles);
    state.splitZhTiles = shuffleUnmatchedInPlace(state.splitZhTiles);
    SoundManager.playShuffle();
    renderBoard();
  }

  function showHint() {
    if (state.locked) return;
    const unmatched = state.roundWords.filter((w) => !state.matchedIds.has(w.id));
    if (unmatched.length === 0) return;

    const target = state.selectedEn
      ? unmatched.find((w) => w.id === state.selectedEn.id) || unmatched[0]
      : state.selectedZh
        ? unmatched.find((w) => w.id === state.selectedZh.id) || unmatched[0]
        : unmatched[Math.floor(Math.random() * unmatched.length)];

    const enEl = getTileElBySideAndId('en', target.id);
    const zhEl = getTileElBySideAndId('zh', target.id);
    [enEl, zhEl].forEach((el) => {
      if (!el) return;
      el.classList.remove('is-hint');
      void el.offsetWidth;
      el.classList.add('is-hint');
      setTimeout(() => el.classList.remove('is-hint'), 1600);
    });
    SoundManager.speak(target.en);
  }

  function finishRound() {
    stopTimer();
    SoundManager.playWin();

    const accuracy = state.attempts === 0
      ? 100
      : Math.round((state.correctMatches / state.attempts) * 100);

    let stars = '★★☆';
    let title = '本局清台，稳步提升！';
    if (accuracy >= 95) {
      stars = '★★★';
      title = '零失误清台，手感如神！';
    } else if (accuracy >= 82) {
      stars = '★★★';
      title = '漂亮清台，词汇掌握很扎实！';
    } else if (accuracy < 65) {
      stars = '★☆☆';
      title = '成功清台！记得复盘下方易错词';
    }

    els.summaryKicker.textContent = `本局清台 · CEFR ${state.level}（${state.roundWords.length} 组词）`;
    els.summaryTitle.textContent = title;
    els.summaryStars.textContent = stars;
    els.summaryTime.textContent = formatTime(state.elapsedSec);
    els.summaryAccuracy.textContent = `${accuracy}%`;
    els.summaryMaxCombo.textContent = `×${state.maxCombo}`;
    els.summaryMastered.textContent = `${state.masteredByLevel[state.level].length} / ${getCurrentLevelWords().length}`;

    const sorted = state.roundWords.slice().sort((a, b) => {
      return (state.mistakeIds.has(a.id) ? 0 : 1) - (state.mistakeIds.has(b.id) ? 0 : 1);
    });

    els.reviewList.innerHTML = '';
    sorted.forEach((word) => {
      const hadErr = state.mistakeIds.has(word.id);
      const li = document.createElement('li');
      li.className = `review-item${hadErr ? ' had-mistake' : ''}`;
      li.innerHTML = `
        <div>
          <div>
            <span class="review-en">${word.en}</span>
            <span class="review-zh">${word.zh}</span>
            <span class="review-ipa">${word.ipa}</span>
            ${hadErr ? '<span class="review-err">易错</span>' : ''}
          </div>
          <p class="review-ex">${word.example}</p>
        </div>
        <button class="review-speak" type="button" title="朗读 ${word.en}" aria-label="朗读 ${word.en}">
          ${speakerSVG}
        </button>
      `;
      li.querySelector('.review-speak').addEventListener('click', () => SoundManager.speak(word.en));
      els.reviewList.appendChild(li);
    });

    els.roundSummary.classList.remove('hidden');
    els.roundSummary.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function buildTileArrays(words) {
    const enItems = words.map((w) => ({ word: w, side: 'en', uid: `en-${w.id}` }));
    const zhItems = words.map((w) => ({ word: w, side: 'zh', uid: `zh-${w.id}` }));
    state.mixedTiles = shuffle(enItems.concat(zhItems));
    state.splitEnTiles = shuffle(enItems);
    state.splitZhTiles = shuffle(zhItems);
  }

  function startRound({ reuseSame = false } = {}) {
    stopTimer();
    state.roundWords = pickRoundWords(reuseSame);
    buildTileArrays(state.roundWords);
    state.selectedEn = null;
    state.selectedZh = null;
    state.matchedIds = new Set();
    state.mistakeIds = new Set();
    state.attempts = 0;
    state.correctMatches = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.locked = false;
    state.startTime = null;
    state.elapsedSec = 0;

    els.roundSummary.classList.add('hidden');
    renderBoard();
    updateStats();
  }

  function switchLevel(levelId) {
    if (state.level === levelId) return;
    state.level = levelId;
    state.category = 'all';
    renderLevelTabs();
    populateCategories();
    startRound();
  }

  function setLayout(layout) {
    if (state.layout === layout) return;
    clearSelection();
    state.layout = layout;
    els.layoutMahjong.classList.toggle('active', layout === 'mahjong');
    els.layoutMahjong.setAttribute('aria-selected', String(layout === 'mahjong'));
    els.layoutSplit.classList.toggle('active', layout === 'split');
    els.layoutSplit.setAttribute('aria-selected', String(layout === 'split'));
    renderBoard();
  }

  function setMode(mode) {
    if (state.mode === mode) return;
    state.mode = mode;
    els.modeMatch.classList.toggle('active', mode === 'match');
    els.modeMatch.setAttribute('aria-selected', String(mode === 'match'));
    els.modeMemory.classList.toggle('active', mode === 'memory');
    els.modeMemory.setAttribute('aria-selected', String(mode === 'memory'));
    startRound({ reuseSame: true });
  }

  function toggleTheme() {
    state.tableTheme = state.tableTheme === 'jade' ? 'wood' : 'jade';
    document.body.dataset.tableTheme = state.tableTheme;
    els.themeLabel.textContent = state.tableTheme === 'jade' ? '暖木桌' : '翡翠桌';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.content = state.tableTheme === 'jade' ? '#134136' : '#f3ede1';
    }
  }

  function bindEvents() {
    els.selectCategory.addEventListener('change', (e) => {
      state.category = e.target.value;
      startRound();
    });

    els.selectSize.addEventListener('change', (e) => {
      state.pairCount = Number(e.target.value);
      startRound();
    });

    els.layoutMahjong.addEventListener('click', () => setLayout('mahjong'));
    els.layoutSplit.addEventListener('click', () => setLayout('split'));
    els.modeMatch.addEventListener('click', () => setMode('match'));
    els.modeMemory.addEventListener('click', () => setMode('memory'));
    els.btnTheme.addEventListener('click', toggleTheme);

    els.btnSpeech.addEventListener('click', () => {
      const next = !SoundManager.isSpeechEnabled();
      SoundManager.setSpeechEnabled(next);
      els.btnSpeech.classList.toggle('active', next);
      els.btnSpeech.setAttribute('aria-pressed', String(next));
    });

    els.btnSound.addEventListener('click', () => {
      const next = !SoundManager.isSoundEnabled();
      SoundManager.setSoundEnabled(next);
      els.btnSound.classList.toggle('active', next);
      els.btnSound.setAttribute('aria-pressed', String(next));
      if (next) SoundManager.playSelect();
    });

    els.btnShuffle.addEventListener('click', shuffleRemaining);
    els.btnHint.addEventListener('click', showHint);
    els.btnRestart.addEventListener('click', () => {
      SoundManager.playShuffle();
      startRound();
    });
    els.btnReplaySame.addEventListener('click', () => startRound({ reuseSame: true }));
    els.btnNextRound.addEventListener('click', () => {
      SoundManager.playShuffle();
      startRound();
    });

    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
      if (e.key === 'Escape') clearSelection();
      else if (e.key === 'r' || e.key === 'R') startRound();
      else if (e.key === 's' || e.key === 'S') shuffleRemaining();
    });
  }

  function registerPWA() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  function init() {
    loadProgress();
    els.selectSize.value = String(state.pairCount);
    renderLevelTabs();
    populateCategories();
    bindEvents();
    startRound();
    registerPWA();
  }

  init();
})();
