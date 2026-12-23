// 마음잇기 AI — 메인 앱 로직 (v6: 종합 고도화 — 정렬·실행취소·학생전환·JSON백업·16:9전체화면·성능최적화)
const STORAGE_PREFIX = 'hc_';
const STORAGE_KEYS = {
  opened: `${STORAGE_PREFIX}opened`,
  favorites: `${STORAGE_PREFIX}favorites`,
  settings: `${STORAGE_PREFIX}settings`,
  swappedCount: `${STORAGE_PREFIX}swapped_count`,
  reflectionMeta: `${STORAGE_PREFIX}ref_meta`,
  unlockedBadges: `${STORAGE_PREFIX}unlocked_badges`,
  completed: `${STORAGE_PREFIX}completed`,
  migrated: `${STORAGE_PREFIX}migrated_v2`,
};

const MAX_REFLECTION_LEN = 2000;
const MAX_STEP_LEN = 500;
const MAX_SEARCH_LEN = 100;
const BACKUP_SCHEMA_VERSION = 1;
const ALLOWED_BADGE_IDS = new Set([
  'first_step',
  'voice_builder',
  'role_swap',
  'reflector',
  'explorer',
  'all_cats',
]);

let scenarios = [];
let cachedValidIds = new Set();
let cachedValidIdsLen = -1;
let currentScenario = null;
let currentFilter = 'all';
let currentEmotion = 'all';
let currentSort = 'recommended'; // recommended | unpracticed | title
let emotionPanelOpen = false;
let showingFavorites = false;
let showingReflections = false;
let displayLimit = 12;
let roleSwapped = false;
let swappedInCurrentScenario = false;
let searchQuery = '';
let currentStep = 1;
let stepInputs = { 1: '', 2: '', 3: '' };
let memoryMode = false;
let fontSizeLevel = 0; // 0: 보통, 1: 크게, 2: 아주 크게
let boardMode = false;
let boardStep = '1';
let kindHidden = false;
let savedIntroScrollY = 0;

// 처음 이용자 친화 상태
let welcomeForceOpen = false;
let guidedMode = true; // 기본: 1단계씩 차근차근 위저드
let wizardStep = 1; // 1..4
let quizSolved = false;
let asmFeeling = '';
let asmRequest = '';
let activeMood = null; // { type: 'emotion'|'category', value: string, label: string }
let moodPickOffset = 0;
let settingsOpen = false;

let lessonTimer = null;
let lessonTotalSeconds = 0;
let lessonRemaining = 0;
let lessonPaused = false;
let lessonPresetMinutes = 0;
let toastTimer = null;
let toastActionHandler = null;
let reflectionAutosaveTimer = null;
let stepAutosaveTimer = null;
let searchDebounceTimer = null;
let saveMessageTimer = null;
let lastClearedSnapshot = null;
let undoClearTimer = null;
let lastCelebrationAt = 0;
let lastStorageWarnAt = 0;

let activeTtsTarget = null;
let lastFocusedBeforeModal = null;
let openModalId = null;

const FONT_SIZE_LABELS = ['가 보통', '가 크게', '가 아주 크게'];
const CATEGORY_ORDER = [
  '친구 관계',
  '모둠 활동',
  '수업 중',
  '놀이터',
  '급식시간',
  '쉬는 시간',
  '온라인·디지털',
];

const encourageMessages = [
  '잘했어! 친구 마음을 생각해보는 게 정말 어려웠을 텐데 용감했어.',
  '멋진 성찰이야. 이렇게 마음을 돌아보는 습관이 중요해.',
  '오늘도 한 걸음 더 나아갔어. 정말 잘하고 있어!',
  '서로의 마음을 이해하려고 노력하는 모습이 보기 좋아.',
  '연습한 만큼 진짜 상황에서도 더 잘 말할 수 있을 거야.',
  '역할까지 바꿔서 생각해보다니 정말 대단해!',
];

const teacherTips = {
  '친구 관계': '쉬는 시간이나 점심시간에 간단히 함께 연습해 보세요. 학생이 직접 역할을 바꿔 해보게 하면 공감 효과가 커집니다.',
  '모둠 활동': '모둠 활동 시작 전에 2분 정도 관련 상황을 다뤄보면 갈등을 예방할 수 있습니다.',
  '수업 중': '수업 중 생긴 갈등을 바로 다루기보다 쉬는 시간에 성찰로 연결해 보세요.',
  '놀이터': '체육 시간이나 쉬는 시간 후 간단한 대화 자료로 활용하기 좋습니다.',
  '급식시간': '급식 후 짧은 성찰 활동으로 연결하면 효과가 있습니다.',
  '쉬는 시간': '갈등 상황 직후 바로 연습하기 좋은 주제입니다.',
  '온라인·디지털': '디지털 시민성·사이버 폭력 예방 수업에 활용해 보세요. “화면 너머에도 친구가 있다”는 점을 함께 짚어 주면 좋습니다.',
};

const EMOTION_CHIPS = [
  { label: '서운해', phrase: '서운했어' },
  { label: '속상해', phrase: '속상했어' },
  { label: '억울해', phrase: '억울했어' },
  { label: '화가 나', phrase: '화가 났어' },
  { label: '답답해', phrase: '답답했어' },
  { label: '창피해', phrase: '창피했어' },
  { label: '외로워', phrase: '외로웠어' },
  { label: '불편해', phrase: '불편했어' },
  { label: '당황스러워', phrase: '당황스러웠어' },
  { label: '미안해', phrase: '미안했어' },
];

const stepPrompts = {
  1: {
    title: '1. 내 마음 말하기',
    guide: '이 상황에서 내가 느낀 감정을 솔직하게 말해 보세요. 아래 감정 칩을 눌러 문장을 시작할 수도 있어요.',
    placeholder: '예: 나는 이야기를 다 끝내지 못해서 서운했어.',
  },
  2: {
    title: '2. 친구 입장 생각하기',
    guide: '친구는 어떤 마음이었을까요? 단정 짓기보다 "혹시 ~했니?"라고 물어볼 수도 있어요.',
    placeholder: '예: 혹시 급해서 그랬니? 아니면 장난이라고 생각했을 수도 있어.',
  },
  3: {
    title: '3. 좋은 말 찾기',
    guide: '내가 바라는 점이나 요청을 구체적으로 말해 보세요. "다음에는 ~해 줬으면 좋겠어."',
    placeholder: '예: 다음에는 이야기를 끝까지 들어줬으면 좋겠어.',
  },
};

const lessonPresets = {
  5: '5분 수업: 상황 1개 선택 → 1단계 내 마음 말하기 → 느낌 나누기',
  10: '10분 수업: 상황 1개 → 말 비교 & 3단계 연습 → 역할 바꾸기 → 짧은 성찰',
  40: '40분 수업: 추천 상황 2~3개 → 모둠 역할극 → 전체 나눔 → 활동지 성찰',
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateYmd(date = new Date()) {
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
}

function getValidScenarioIdSet() {
  if (cachedValidIdsLen !== scenarios.length) {
    cachedValidIds = new Set(scenarios.map(s => s.id));
    cachedValidIdsLen = scenarios.length;
  }
  return cachedValidIds;
}

function showToast(message, options = {}) {
  const el = document.getElementById('toast');
  if (!el) return;
  const textEl = document.getElementById('toast-text');
  const actionBtn = document.getElementById('toast-action-btn');

  if (textEl) textEl.textContent = message;
  else el.textContent = message;

  toastActionHandler = null;
  if (actionBtn) {
    if (options.actionLabel && typeof options.onAction === 'function') {
      actionBtn.textContent = options.actionLabel;
      actionBtn.classList.remove('hidden');
      toastActionHandler = options.onAction;
    } else {
      actionBtn.textContent = '';
      actionBtn.classList.add('hidden');
    }
  }

  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  const duration = Number(options.duration) > 0 ? Number(options.duration) : 2600;
  toastTimer = setTimeout(() => {
    el.classList.add('hidden');
    toastActionHandler = null;
  }, duration);
}

function updateCharCounter(elId, currentLen, maxLen) {
  const counter = document.getElementById(elId);
  if (!counter) return;
  counter.textContent = `${currentLen.toLocaleString('ko-KR')} / ${maxLen.toLocaleString('ko-KR')}자`;
  counter.classList.toggle('near-limit', currentLen >= Math.floor(maxLen * 0.9));
}

const KO_COLLATOR = typeof Intl !== 'undefined' && Intl.Collator ? new Intl.Collator('ko') : null;

function celebrateSparkles() {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const now = Date.now();
  if (now - lastCelebrationAt < 900) return;
  lastCelebrationAt = now;
  document.querySelectorAll('.sparkle-layer').forEach(el => el.remove());
  const layer = document.createElement('div');
  layer.className = 'sparkle-layer';
  layer.setAttribute('aria-hidden', 'true');
  const icons = ['💖', '✨', '🌟', '🎉', '💛', '💫'];
  for (let i = 0; i < 10; i++) {
    const p = document.createElement('span');
    p.className = 'sparkle-dot';
    p.textContent = icons[i % icons.length];
    p.style.left = `${18 + Math.random() * 64}%`;
    p.style.animationDelay = `${(i * 0.045).toFixed(2)}s`;
    p.style.setProperty('--drift', `${Math.round((Math.random() - 0.5) * 90)}px`);
    layer.appendChild(p);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 1250);
}

// ===== 설정 팝오버 =====
function setSettingsOpen(open) {
  settingsOpen = Boolean(open);
  const pop = document.getElementById('settings-popover');
  const btn = document.getElementById('settings-btn');
  if (pop) pop.classList.toggle('hidden', !settingsOpen);
  if (btn) btn.setAttribute('aria-expanded', settingsOpen ? 'true' : 'false');
}

// ===== 음성 읽어주기 (TTS) =====
function isTtsSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

function stopSpeaking() {
  if (isTtsSupported()) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
  activeTtsTarget = null;
  updateTtsButtons();
}

function updateTtsButtons() {
  const sitBtn = document.getElementById('tts-situation-btn');
  const scrBtn = document.getElementById('tts-scripts-btn');
  const supported = isTtsSupported();
  if (sitBtn) {
    sitBtn.classList.toggle('hidden', !supported);
    sitBtn.classList.toggle('speaking', activeTtsTarget === 'situation');
    sitBtn.textContent = activeTtsTarget === 'situation' ? '⏹ 멈추기' : '🔊 상황 듣기';
  }
  if (scrBtn) {
    scrBtn.classList.toggle('hidden', !supported);
    scrBtn.classList.toggle('speaking', activeTtsTarget === 'scripts');
    scrBtn.textContent = activeTtsTarget === 'scripts' ? '⏹ 멈추기' : '🔊 대화 듣기';
  }
}

function speakText(text, target) {
  if (!isTtsSupported()) {
    showToast('이 브라우저에서는 음성 읽어주기를 지원하지 않아요.');
    return;
  }
  if (activeTtsTarget === target) {
    stopSpeaking();
    return;
  }
  stopSpeaking();
  try {
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'ko-KR';
    utter.rate = 0.96;
    const voices = window.speechSynthesis.getVoices() || [];
    const koVoice = voices.find(v => v.lang && v.lang.toLowerCase().startsWith('ko'));
    if (koVoice) utter.voice = koVoice;
    activeTtsTarget = target;
    updateTtsButtons();
    utter.onend = () => {
      if (activeTtsTarget === target) {
        activeTtsTarget = null;
        updateTtsButtons();
      }
    };
    utter.onerror = () => {
      if (activeTtsTarget === target) {
        activeTtsTarget = null;
        updateTtsButtons();
      }
    };
    window.speechSynthesis.speak(utter);
  } catch {
    activeTtsTarget = null;
    updateTtsButtons();
    showToast('음성을 재생하지 못했어요.');
  }
}

// ===== 모달 접근성 =====
function getFocusableElements(container) {
  return [...container.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter(el => el.offsetParent !== null);
}

function openModal(id) {
  setSettingsOpen(false);
  const modal = document.getElementById(id);
  if (!modal) return;
  lastFocusedBeforeModal = document.activeElement;
  openModalId = id;
  modal.classList.remove('hidden');
  const focusables = getFocusableElements(modal);
  if (focusables.length > 0) focusables[0].focus();
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  if (openModalId === id) {
    openModalId = null;
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
      lastFocusedBeforeModal.focus();
    }
    lastFocusedBeforeModal = null;
  }
}

// ===== localStorage 격리 및 이관 =====
function migrateLegacyStorage() {
  try {
    if (localStorage.getItem(STORAGE_KEYS.migrated)) return;

    const legacyOpened = localStorage.getItem('opened');
    if (legacyOpened && !localStorage.getItem(STORAGE_KEYS.opened)) {
      const parsed = JSON.parse(legacyOpened);
      if (Array.isArray(parsed)) {
        const mine = parsed.filter(id => typeof id === 'string' && id.startsWith('conflict_'));
        if (mine.length) localStorage.setItem(STORAGE_KEYS.opened, JSON.stringify(mine));
      }
    }

    const legacyFavs = localStorage.getItem('favorites');
    if (legacyFavs && !localStorage.getItem(STORAGE_KEYS.favorites)) {
      const parsed = JSON.parse(legacyFavs);
      if (Array.isArray(parsed)) {
        const mine = parsed.filter(id => typeof id === 'string' && id.startsWith('conflict_'));
        if (mine.length) localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(mine));
      }
    }

    const keys = Object.keys(localStorage);
    for (const k of keys) {
      if (k.startsWith('reflection_conflict_')) {
        const targetKey = `${STORAGE_PREFIX}${k}`;
        if (!localStorage.getItem(targetKey)) {
          localStorage.setItem(targetKey, localStorage.getItem(k) || '');
        }
      }
    }
    localStorage.setItem(STORAGE_KEYS.migrated, '1');
  } catch {}
}

function isQuotaError(err) {
  if (!err) return false;
  return err.name === 'QuotaExceededError'
    || err.name === 'NS_ERROR_DOM_QUOTA_REACHED'
    || err.code === 22
    || err.code === 1014;
}

function reportStorageError(err) {
  const now = Date.now();
  if (now - lastStorageWarnAt < 4000) return;
  lastStorageWarnAt = now;
  if (isQuotaError(err)) {
    showToast('⚠️ 이 기기의 저장 공간이 가득 차서 기록을 저장하지 못했어요. 설정에서 기록을 백업·정리해 주세요.', { duration: 4800 });
  } else {
    showToast('⚠️ 브라우저 저장 설정 때문에 기록을 저장하지 못했어요.', { duration: 3800 });
  }
}

function getStorage(key, fallback) {
  if (memoryMode && key !== STORAGE_KEYS.settings) return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function setStorage(key, value) {
  if (memoryMode && key !== STORAGE_KEYS.settings) return false;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    reportStorageError(err);
    return false;
  }
}

function setRawStorage(key, rawString) {
  if (memoryMode && key !== STORAGE_KEYS.settings) return false;
  try {
    localStorage.setItem(key, rawString);
    return true;
  } catch (err) {
    reportStorageError(err);
    return false;
  }
}

function getReflectionKey(id) {
  return `${STORAGE_PREFIX}reflection_${id}`;
}

function getStepsKey(id) {
  return `${STORAGE_PREFIX}steps_${id}`;
}

function getReflectionMetaMap() {
  const meta = getStorage(STORAGE_KEYS.reflectionMeta, {});
  return meta && typeof meta === 'object' ? meta : {};
}

function setReflectionMetaDate(id, dateStr) {
  if (memoryMode) return false;
  const meta = getReflectionMetaMap();
  meta[id] = dateStr;
  return setStorage(STORAGE_KEYS.reflectionMeta, meta);
}

function getAllReflectionIds() {
  if (memoryMode) return [];
  const validIds = getValidScenarioIdSet();
  const ids = [];
  try {
    const prefix = `${STORAGE_PREFIX}reflection_`;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        const id = key.slice(prefix.length);
        const val = (localStorage.getItem(key) || '').trim();
        if (val && (validIds.size === 0 || validIds.has(id))) ids.push(id);
      }
    }
  } catch {}
  return ids;
}

function getAllPracticedStepsCount() {
  if (memoryMode) return 0;
  const validIds = getValidScenarioIdSet();
  let count = 0;
  try {
    const prefix = `${STORAGE_PREFIX}steps_`;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        const id = key.slice(prefix.length);
        if (validIds.size > 0 && !validIds.has(id)) continue;
        const obj = JSON.parse(localStorage.getItem(key) || '{}');
        if (obj[1]?.trim() || obj[2]?.trim() || obj[3]?.trim()) count++;
      }
    }
  } catch {}
  return count;
}

function loadSettings() {
  const settings = getStorage(STORAGE_KEYS.settings, {});
  const teacherEl = document.getElementById('teacher-mode');
  const memoryEl = document.getElementById('memory-mode');

  if (teacherEl && typeof settings.teacherMode === 'boolean') {
    teacherEl.checked = settings.teacherMode;
  }
  if (memoryEl && typeof settings.memoryMode === 'boolean') {
    memoryEl.checked = settings.memoryMode;
    memoryMode = settings.memoryMode;
  }
  if (typeof settings.fontSizeLevel === 'number') {
    fontSizeLevel = Math.max(0, Math.min(2, settings.fontSizeLevel));
  }
  if (typeof settings.guidedMode === 'boolean') {
    guidedMode = settings.guidedMode;
  }
  applyFontSize();
  updateMemoryBanner();
}

function saveSettings() {
  const teacherEl = document.getElementById('teacher-mode');
  setStorage(STORAGE_KEYS.settings, {
    teacherMode: Boolean(teacherEl?.checked),
    memoryMode,
    fontSizeLevel,
    guidedMode,
  });
}

function applyFontSize() {
  document.body.classList.remove('large-font', 'xlarge-font');
  if (fontSizeLevel === 1) document.body.classList.add('large-font');
  else if (fontSizeLevel === 2) document.body.classList.add('xlarge-font');
  const btn = document.getElementById('font-size-btn');
  if (btn) btn.textContent = FONT_SIZE_LABELS[fontSizeLevel];
}

function updateMemoryBanner() {
  const banner = document.getElementById('shared-device-banner');
  if (banner) banner.classList.toggle('hidden', !memoryMode);
}

function updateOnlineStatus(notify = false) {
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const banner = document.getElementById('offline-banner');
  if (banner) banner.classList.toggle('hidden', !isOffline);
  if (notify) {
    if (isOffline) {
      showToast('📡 오프라인 상태예요. 연습 내용과 기록은 이 기기에 안전하게 남아요.', { duration: 3600 });
    } else {
      showToast('🌐 인터넷에 다시 연결되었어요.');
      if (scenarios.length === 0) loadScenarios();
    }
  }
}

// 첫 방문자 vs 재방문자 점진적 노출 (Progressive Disclosure)
function updateHomeExperience() {
  const opened = getOpened();
  const isFirstVisit = opened.length === 0;
  const welcomeCard = document.getElementById('welcome-card');
  const returningBox = document.getElementById('returning-overview');
  const closeBtn = document.getElementById('welcome-close-btn');

  const showWelcome = isFirstVisit || welcomeForceOpen;
  if (welcomeCard) welcomeCard.classList.toggle('hidden', !showWelcome);
  if (returningBox) returningBox.classList.toggle('hidden', isFirstVisit);
  if (closeBtn) closeBtn.classList.toggle('hidden', isFirstVisit);
}

// ===== 1탭 기분별 상황 추천기 (3개만 딱 골라 보여주기) =====
function renderMoodPicks() {
  const picksBox = document.getElementById('mood-picks');
  const titleEl = document.getElementById('mood-picks-title');
  const listEl = document.getElementById('mood-picks-list');
  if (!picksBox || !listEl || !activeMood) return;

  let pool = activeMood.type === 'category'
    ? scenarios.filter(s => s.category === activeMood.value)
    : scenarios.filter(s => s.teaching?.emotion === activeMood.value);

  // 추천 상황을 앞으로 배치
  pool = [...pool.filter(s => s.teaching?.recommended), ...pool.filter(s => !s.teaching?.recommended)];
  if (pool.length === 0) {
    picksBox.classList.add('hidden');
    return;
  }

  const picked = [];
  const start = (moodPickOffset * 3) % pool.length;
  for (let i = 0; i < Math.min(3, pool.length); i++) {
    picked.push(pool[(start + i) % pool.length]);
  }

  if (titleEl) titleEl.textContent = `“${activeMood.label}”에 딱 맞는 상황 3가지`;
  listEl.innerHTML = picked.map(s => `
    <button type="button" class="mood-pick-card" data-id="${escapeHtml(s.id)}" data-cat="${escapeHtml(s.category)}">
      <div class="mood-pick-top">
        <span class="cat-badge" data-cat="${escapeHtml(s.category)}">${escapeHtml(s.category)}</span>
        ${s.teaching?.recommended ? '<span class="rec-badge">⭐ 추천</span>' : ''}
      </div>
      <div class="mood-pick-title">${escapeHtml(s.title)}</div>
      <span class="mood-pick-go">1분 연습 시작 →</span>
    </button>
  `).join('');

  listEl.querySelectorAll('.mood-pick-card').forEach(btn => {
    btn.addEventListener('click', () => openScenario(btn.dataset.id));
  });
  picksBox.classList.remove('hidden');
}

function buildSearchBlob(s) {
  return [
    s.title || '',
    s.situation || '',
    s.category || '',
    s.teaching?.emotion || '',
    ...(Array.isArray(s.keywords) ? s.keywords : []),
  ].join(' ').toLowerCase();
}

function prepareScenarioSearchIndex(list) {
  for (let i = 0; i < list.length; i++) {
    list[i]._searchBlob = buildSearchBlob(list[i]);
  }
}

function orderForAllView(items) {
  const recommended = items.filter(s => s.teaching?.recommended);
  const regular = items.filter(s => !s.teaching?.recommended);

  const interleave = (list) => {
    const knownSet = new Set(CATEGORY_ORDER);
    const buckets = CATEGORY_ORDER.map(cat => list.filter(s => s.category === cat));
    const extra = list.filter(s => !knownSet.has(s.category));
    if (extra.length > 0) buckets.push(extra);
    const result = [];
    let added = true;
    let idx = 0;
    while (added) {
      added = false;
      for (const bucket of buckets) {
        if (idx < bucket.length) {
          result.push(bucket[idx]);
          added = true;
        }
      }
      idx++;
    }
    return result;
  };

  return [...interleave(recommended), ...interleave(regular)];
}

async function loadScenarios() {
  const listEl = document.getElementById('scenario-list');
  if (listEl) {
    listEl.setAttribute('aria-busy', 'true');
    listEl.innerHTML = '<div class="loading-skeleton" role="status">상황 카드를 불러오는 중이에요...</div>';
  }
  try {
    const res = await fetch('scenarios.json');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data.scenarios || !Array.isArray(data.scenarios) || data.scenarios.length === 0) {
      throw new Error('empty or invalid data');
    }
    scenarios = data.scenarios;
    cachedValidIdsLen = -1;
    getValidScenarioIdSet();
    prepareScenarioSearchIndex(scenarios);
    if (listEl) listEl.setAttribute('aria-busy', 'false');
    renderDashboard(false);
    renderTodayRecommend();
    renderLessonPresets();
    updateModeUI();
    updateTtsButtons();
    updateHomeExperience();
    renderScenarioList('all');
    handleHashRoute();
  } catch {
    if (listEl) {
      listEl.setAttribute('aria-busy', 'false');
      listEl.innerHTML = `
        <div class="empty-state-box" role="alert">
          <p>상황 자료를 불러오지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.</p>
          <button type="button" id="retry-scenarios-btn" class="empty-reset-btn">🔄 다시 불러오기</button>
        </div>
      `;
      document.getElementById('retry-scenarios-btn')?.addEventListener('click', loadScenarios);
    }
    const statsEl = document.getElementById('stats');
    if (statsEl) statsEl.textContent = '자료를 불러오지 못했습니다.';
  }
}

function getOpened() {
  const validIds = getValidScenarioIdSet();
  const list = getStorage(STORAGE_KEYS.opened, []);
  return Array.isArray(list) ? list.filter(id => validIds.size === 0 || validIds.has(id)) : [];
}

function markOpened(id) {
  const opened = getOpened();
  if (!opened.includes(id)) {
    opened.push(id);
    setStorage(STORAGE_KEYS.opened, opened);
  }
}

function markCompleted(id) {
  const completed = getStorage(STORAGE_KEYS.completed, []);
  const list = Array.isArray(completed) ? completed : [];
  if (!list.includes(id)) {
    list.push(id);
    setStorage(STORAGE_KEYS.completed, list);
  }
}

function getFavorites() {
  const validIds = getValidScenarioIdSet();
  const list = getStorage(STORAGE_KEYS.favorites, []);
  return Array.isArray(list) ? list.filter(id => validIds.size === 0 || validIds.has(id)) : [];
}

function toggleFavorite(id) {
  let favs = getFavorites();
  const adding = !favs.includes(id);
  if (adding) favs.push(id);
  else favs = favs.filter(f => f !== id);
  setStorage(STORAGE_KEYS.favorites, favs);
  updateFavButton();
  renderDashboard(false);
  showToast(adding ? '⭐ 즐겨찾기에 저장했어요.' : '즐겨찾기에서 뺐어요.');
}

function updateFavButton() {
  const btn = document.getElementById('fav-btn');
  if (!currentScenario || !btn) return;
  const isFav = getFavorites().includes(currentScenario.id);
  btn.textContent = isFav ? '★ 저장됨' : '☆ 저장';
  btn.classList.toggle('active', isFav);
}

function computeBadges(openedIds, reflectionCount, stepsCount) {
  const openedSet = new Set(openedIds);
  const categoriesCovered = new Set(
    scenarios.filter(s => openedSet.has(s.id)).map(s => s.category)
  ).size;
  const swappedCount = Number(getStorage(STORAGE_KEYS.swappedCount, 0)) || 0;

  return [
    { id: 'first_step', icon: '🌱', label: '첫 발걸음', unlocked: openedIds.length >= 1 },
    { id: 'voice_builder', icon: '💬', label: '마음 표현가', unlocked: stepsCount >= 1 },
    { id: 'role_swap', icon: '🔄', label: '입장 바꾸기', unlocked: swappedCount >= 1 },
    { id: 'reflector', icon: '✍️', label: '성찰 기록가', unlocked: reflectionCount >= 1 },
    { id: 'explorer', icon: '🌟', label: '공감 탐험가', unlocked: openedIds.length >= 5 },
    { id: 'all_cats', icon: '🏆', label: '7개 영역 정복', unlocked: categoriesCovered >= CATEGORY_ORDER.length },
  ];
}

function renderAchievements(openedIds, reflectionCount, stepsCount, celebrateNew = false) {
  const el = document.getElementById('achievement');
  if (!el) return;
  if (memoryMode) {
    el.classList.add('hidden');
    return;
  }

  const badges = computeBadges(openedIds, reflectionCount, stepsCount);
  const unlocked = badges.filter(b => b.unlocked);
  const unlockedIds = unlocked.map(b => b.id);

  const prevUnlocked = getStorage(STORAGE_KEYS.unlockedBadges, []);
  if (celebrateNew && Array.isArray(prevUnlocked)) {
    const prevSet = new Set(prevUnlocked);
    const newlyUnlocked = unlocked.filter(b => !prevSet.has(b.id));
    if (newlyUnlocked.length > 0) {
      const first = newlyUnlocked[0];
      showToast(`🎉 새 배지 획득! [${first.icon} ${first.label}]`);
      celebrateSparkles();
    }
  }
  if (unlockedIds.length > 0) {
    setStorage(STORAGE_KEYS.unlockedBadges, unlockedIds);
  } else {
    try { localStorage.removeItem(STORAGE_KEYS.unlockedBadges); } catch {}
  }

  if (unlocked.length === 0) {
    el.innerHTML = '<span class="achievement-hint">상황을 하나 골라 연습하면 첫 배지(🌱)를 받아요!</span>';
    el.classList.remove('hidden');
    return;
  }

  el.innerHTML = unlocked
    .map(b => `<span class="badge-pill">${b.icon} ${escapeHtml(b.label)}</span>`)
    .join('');
  el.classList.remove('hidden');
}

function renderDashboard(celebrateNew = false) {
  const opened = getOpened();
  const reflectionCount = getAllReflectionIds().length;
  const stepsCount = getAllPracticedStepsCount();
  const favs = getFavorites().length;
  const total = scenarios.length;

  const statsEl = document.getElementById('stats');
  if (statsEl) {
    const modeSuffix = memoryMode ? ' · 기록 안 함' : '';
    statsEl.textContent = `본 상황 ${opened.length}/${total}개 · 성찰 ${reflectionCount}개 · 저장 ${favs}개${modeSuffix}`;
  }

  const favBadge = document.getElementById('fav-count-badge');
  const refBadge = document.getElementById('ref-count-badge');
  if (favBadge) favBadge.textContent = String(favs);
  if (refBadge) refBadge.textContent = String(reflectionCount);

  const hasAnySaved = !memoryMode && (opened.length > 0 || reflectionCount > 0 || favs > 0 || stepsCount > 0);
  document.getElementById('reset-data-btn')?.classList.toggle('hidden', !hasAnySaved);
  document.getElementById('settings-reset-row')?.classList.toggle('hidden', !hasAnySaved);

  const fillEl = document.getElementById('overall-progress-fill');
  if (fillEl) {
    const pct = total > 0 ? Math.min(100, Math.round((opened.length / total) * 100)) : 0;
    fillEl.style.width = `${pct}%`;
  }

  renderAchievements(opened, reflectionCount, stepsCount, celebrateNew);
  updateHomeExperience();
}

function formatPreview(text, maxLen) {
  const clean = String(text || '').trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}...` : clean;
}

function getTodayRecommendedScenario() {
  if (scenarios.length === 0) return null;
  const recommended = scenarios.filter(s => s.teaching?.recommended);
  const pool = recommended.length > 0 ? recommended : scenarios;
  const now = new Date();
  const daySeed = now.getFullYear() * 372 + (now.getMonth() + 1) * 31 + now.getDate();
  return pool[daySeed % pool.length];
}

function renderTodayRecommend() {
  const scenario = getTodayRecommendedScenario();
  if (!scenario) return;
  const emotionTag = scenario.teaching?.emotion
    ? `<span class="emotion-badge">#${escapeHtml(scenario.teaching.emotion)}</span>`
    : '';

  document.getElementById('today-card').innerHTML = `
    <button type="button" class="today-hero-btn scenario-item" data-id="${escapeHtml(scenario.id)}" data-cat="${escapeHtml(scenario.category)}">
      <div class="today-badges">
        <span class="cat-badge" data-cat="${escapeHtml(scenario.category)}">${escapeHtml(scenario.category)}</span>
        ${emotionTag}
      </div>
      <div class="today-title">${escapeHtml(scenario.title)} ⭐</div>
      <div class="today-preview">${escapeHtml(formatPreview(scenario.situation, 78))}</div>
      <span class="today-cta">바로 연습하기 →</span>
    </button>
  `;
  const card = document.querySelector('#today-card .scenario-item');
  if (card) card.addEventListener('click', () => openScenario(scenario.id));
}

let cachedAllOrder = null;
let cachedAllOrderLen = -1;

function getAllViewOrdered() {
  if (!cachedAllOrder || cachedAllOrderLen !== scenarios.length) {
    cachedAllOrder = orderForAllView(scenarios);
    cachedAllOrderLen = scenarios.length;
  }
  return cachedAllOrder;
}

function filterByEmotion(items) {
  if (currentEmotion === 'all') return items;
  return items.filter(s => s.teaching?.emotion === currentEmotion);
}

function filterBySearch(items) {
  if (!searchQuery) return items;
  const q = searchQuery.toLowerCase().trim();
  if (!q) return items;
  return items.filter(s => {
    if (typeof s._searchBlob !== 'string') s._searchBlob = buildSearchBlob(s);
    return s._searchBlob.includes(q);
  });
}

function applySorting(items) {
  if (currentSort === 'recommended') return items;
  const copy = items.slice();
  if (currentSort === 'unpracticed') {
    const openedSet = new Set(getOpened());
    copy.sort((a, b) => Number(openedSet.has(a.id)) - Number(openedSet.has(b.id)));
  } else if (currentSort === 'title') {
    if (KO_COLLATOR) {
      copy.sort((a, b) => KO_COLLATOR.compare(a.title || '', b.title || ''));
    } else {
      copy.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'ko'));
    }
  }
  return copy;
}

function hasActiveFilters() {
  return currentFilter !== 'all'
    || currentEmotion !== 'all'
    || currentSort !== 'recommended'
    || Boolean(searchQuery)
    || showingFavorites
    || showingReflections;
}

function resetAllFilters() {
  clearTimeout(searchDebounceTimer);
  currentFilter = 'all';
  currentEmotion = 'all';
  currentSort = 'recommended';
  showingFavorites = false;
  showingReflections = false;
  searchQuery = '';
  displayLimit = 12;

  const searchEl = document.getElementById('search-input');
  if (searchEl) searchEl.value = '';
  document.getElementById('search-clear-btn')?.classList.add('hidden');

  const sortEl = document.getElementById('sort-select');
  if (sortEl) sortEl.value = 'recommended';

  document.querySelectorAll('.filter-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.category === 'all');
  });
  document.querySelectorAll('.emotion-filter-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.emotion === 'all');
  });
  updateEmotionToggleUI();
  updateCollectionTabsUI();
  renderScenarioList('all');
}

function updateEmotionToggleUI() {
  const toggleBtn = document.getElementById('emotion-toggle-btn');
  const wrap = document.getElementById('emotion-filter-wrap');
  const pill = document.getElementById('active-emotion-pill');
  const resetBtn = document.getElementById('emotion-reset-btn');

  if (wrap) wrap.classList.toggle('hidden', !emotionPanelOpen);
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-expanded', emotionPanelOpen ? 'true' : 'false');
    toggleBtn.classList.toggle('open', emotionPanelOpen);
    toggleBtn.classList.toggle('has-selection', currentEmotion !== 'all');
  }
  if (pill) {
    if (currentEmotion !== 'all') {
      pill.textContent = currentEmotion;
      pill.classList.remove('hidden');
    } else {
      pill.textContent = '';
      pill.classList.add('hidden');
    }
  }
  if (resetBtn) resetBtn.classList.toggle('hidden', currentEmotion === 'all');
}

function updateCollectionTabsUI() {
  document.getElementById('favorites-btn')?.classList.toggle('active', showingFavorites);
  document.getElementById('reflections-btn')?.classList.toggle('active', showingReflections);
}

function renderProgressInfo(filtered, label) {
  const el = document.getElementById('progress-info');
  if (!el) return;
  const openedSet = new Set(getOpened());
  const practicedInView = filtered.filter(s => openedSet.has(s.id)).length;
  const total = filtered.length;
  const pct = total > 0 ? Math.round((practicedInView / total) * 100) : 0;

  const emotionSuffix = currentEmotion !== 'all' ? ` · #${currentEmotion}` : '';
  const resetBtnHtml = hasActiveFilters()
    ? '<button type="button" id="progress-reset-btn" class="progress-reset-btn">🔄 조건 초기화</button>'
    : '';

  if (searchQuery) {
    el.innerHTML = `
      <div class="progress-info-row">
        <span>“<strong>${escapeHtml(searchQuery)}</strong>”${escapeHtml(emotionSuffix)} 검색 결과 <strong>${total}개</strong></span>
        ${resetBtnHtml}
      </div>
    `;
  } else {
    el.innerHTML = `
      <div class="progress-info-row">
        <span><strong>${escapeHtml(label)}${escapeHtml(emotionSuffix)}</strong> · 총 ${total}개 중 ${practicedInView}개 연습함 (${pct}%)</span>
        ${resetBtnHtml}
      </div>
      <div class="mini-progress-track" aria-hidden="true">
        <div class="mini-progress-fill" style="width:${pct}%"></div>
      </div>
    `;
  }
  document.getElementById('progress-reset-btn')?.addEventListener('click', resetAllFilters);
}

function renderListItems(items, container, includeReflectionPreview = false) {
  const openedSet = new Set(getOpened());
  const reflectionSet = new Set(getAllReflectionIds());
  const metaMap = includeReflectionPreview ? getReflectionMetaMap() : {};
  const limited = items.slice(0, displayLimit);

  const cardsHtml = limited.map(s => {
    const isOpened = openedSet.has(s.id);
    const hasRef = reflectionSet.has(s.id);
    const emotion = s.teaching?.emotion
      ? `<span class="emotion-badge">#${escapeHtml(s.teaching.emotion)}</span>`
      : '';
    const statusBadge = hasRef
      ? '<span class="done-badge">성찰 완료</span>'
      : (isOpened ? '<span class="seen-badge">연습함</span>' : '');

    let refPreviewHtml = '';
    if (includeReflectionPreview && !memoryMode) {
      const refText = (localStorage.getItem(getReflectionKey(s.id)) || '').trim();
      const savedDate = metaMap[s.id] ? `<span class="ref-date">${escapeHtml(metaMap[s.id])}</span>` : '';
      if (refText) {
        refPreviewHtml = `
          <div class="reflection-snippet">
            <div class="reflection-snippet-head"><span>✍️ 나의 성찰</span>${savedDate}</div>
            <p>${escapeHtml(formatPreview(refText, 120))}</p>
          </div>
        `;
      }
    }

    return `
      <button type="button" class="scenario-item" data-id="${escapeHtml(s.id)}" data-cat="${escapeHtml(s.category)}">
        <div class="top-row">
          <span class="cat-badge" data-cat="${escapeHtml(s.category)}">${escapeHtml(s.category)}</span>
          ${emotion}
          ${statusBadge}
        </div>
        <div class="item-title">${escapeHtml(s.title)}${s.teaching?.recommended ? ' ⭐' : ''}</div>
        <div class="item-preview">${escapeHtml(formatPreview(s.situation, 76))}</div>
        ${refPreviewHtml}
      </button>
    `;
  }).join('');

  const loadMoreHtml = items.length > displayLimit
    ? `<button type="button" id="load-more" class="load-more-btn">더 보기 (${items.length - displayLimit}개 더)</button>`
    : '';

  container.innerHTML = cardsHtml + loadMoreHtml;
}

function updatePortfolioBar(items) {
  const bar = document.getElementById('portfolio-bar');
  const countEl = document.getElementById('portfolio-count-text');
  if (!bar) return;
  if (!showingReflections || memoryMode || items.length === 0) {
    bar.classList.add('hidden');
    return;
  }
  if (countEl) countEl.textContent = `총 ${items.length}개의 성찰 기록`;
  bar.classList.remove('hidden');
}

function buildPortfolioEntries() {
  if (memoryMode) return [];
  const metaMap = getReflectionMetaMap();
  const refIds = new Set(getAllReflectionIds());
  return scenarios
    .filter(s => refIds.has(s.id))
    .map(s => ({
      scenario: s,
      text: (localStorage.getItem(getReflectionKey(s.id)) || '').trim(),
      date: metaMap[s.id] || '',
    }))
    .filter(e => e.text);
}

function buildPortfolioPlainText() {
  const entries = buildPortfolioEntries();
  if (entries.length === 0) return '';
  const header = `마음잇기 AI · 나의 성찰 모음 (${formatDateYmd()})\n총 ${entries.length}개 기록\n${'='.repeat(40)}\n\n`;
  const body = entries.map((e, i) => {
    const datePart = e.date ? ` (${e.date})` : '';
    return `${i + 1}. [${e.scenario.category}] ${e.scenario.title}${datePart}\n${e.text}`;
  }).join('\n\n----------------------------------------\n\n');
  return header + body + '\n';
}

function printPortfolio() {
  const entries = buildPortfolioEntries();
  if (entries.length === 0) {
    showToast('인쇄할 성찰 기록이 아직 없어요.');
    return;
  }
  const container = document.getElementById('print-portfolio');
  if (!container) return;
  container.innerHTML = `
    <div class="print-header">
      <div class="print-header-title">마음잇기 AI · 나의 성찰 포트폴리오</div>
      <div class="print-header-meta">
        <span>학년: ____</span>
        <span>반: ____</span>
        <span>이름: ____________</span>
        <span>출력일: ${escapeHtml(formatDateYmd())}</span>
      </div>
    </div>
    ${entries.map((e, i) => `
      <div class="portfolio-print-card">
        <div class="portfolio-print-title">${i + 1}. [${escapeHtml(e.scenario.category)}] ${escapeHtml(e.scenario.title)} ${e.date ? `<span class="portfolio-print-date">(${escapeHtml(e.date)})</span>` : ''}</div>
        <p class="portfolio-print-sit">${escapeHtml(e.scenario.situation)}</p>
        <div class="portfolio-print-body">${escapeHtml(e.text)}</div>
      </div>
    `).join('')}
  `;
  document.body.classList.add('printing-portfolio');
  const cleanup = () => {
    document.body.classList.remove('printing-portfolio');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  setTimeout(cleanup, 1500);
}

function refreshCurrentList() {
  if (showingFavorites) renderFavorites();
  else if (showingReflections) renderReflections();
  else renderScenarioList(currentFilter);
}

function renderEmptyListState(container, message, showReset = true) {
  const btnHtml = showReset
    ? '<button type="button" class="empty-reset-btn" data-action="reset-filters">🔄 검색·필터 모두 초기화</button>'
    : '';
  container.innerHTML = `
    <div class="empty-state-box">
      <p>${escapeHtml(message)}</p>
      ${btnHtml}
    </div>
  `;
}

function renderScenarioList(category) {
  currentFilter = category;
  showingFavorites = false;
  showingReflections = false;
  updateCollectionTabsUI();
  updatePortfolioBar([]);
  const container = document.getElementById('scenario-list');

  let filtered;
  let label;
  if (category === 'all') {
    filtered = currentSort === 'recommended' ? getAllViewOrdered() : scenarios;
    label = '전체 상황';
  } else if (category === 'recommended') {
    filtered = orderForAllView(scenarios.filter(s => s.teaching?.recommended));
    label = '추천 상황 ⭐';
  } else {
    filtered = scenarios.filter(s => s.category === category);
    label = category;
  }

  filtered = filterByEmotion(filtered);
  filtered = filterBySearch(filtered);
  filtered = applySorting(filtered);
  renderProgressInfo(filtered, label);
  document.getElementById('list-title').textContent = searchQuery
    ? `“${searchQuery}” 검색 결과`
    : (category === 'recommended' ? '추천 상황 모아보기 ⭐' : '상황 선택하기');

  if (filtered.length === 0) {
    renderEmptyListState(container, '조건에 맞는 상황이 아직 없어요. 검색어나 감정 필터를 초기화해 볼까요? 😊', true);
    return;
  }

  renderListItems(filtered, container, false);
}

function renderFavorites() {
  showingFavorites = true;
  showingReflections = false;
  updateCollectionTabsUI();
  updatePortfolioBar([]);
  const favs = new Set(getFavorites());
  let filtered = scenarios.filter(s => favs.has(s.id));
  filtered = filterByEmotion(filtered);
  filtered = filterBySearch(filtered);
  filtered = applySorting(filtered);
  const container = document.getElementById('scenario-list');
  document.getElementById('list-title').textContent = '내가 저장한 상황';
  renderProgressInfo(filtered, '즐겨찾기');
  if (filtered.length === 0) {
    const msg = favs.size === 0
      ? '아직 저장한 상황이 없어요. 마음에 드는 상황에서 ☆ 저장을 눌러 보세요!'
      : '저장한 상황 중 현재 검색·감정 조건에 맞는 항목이 없어요.';
    renderEmptyListState(container, msg, true);
    return;
  }
  renderListItems(filtered, container, false);
}

function renderReflections() {
  showingFavorites = false;
  showingReflections = true;
  updateCollectionTabsUI();
  const container = document.getElementById('scenario-list');
  document.getElementById('list-title').textContent = '내가 작성한 성찰';
  if (memoryMode) {
    updatePortfolioBar([]);
    document.getElementById('progress-info').innerHTML = '';
    renderEmptyListState(container, '공용 기기(기록 안 함) 모드에서는 성찰이 저장되지 않습니다.', true);
    return;
  }
  const refIds = new Set(getAllReflectionIds());
  let items = scenarios.filter(s => refIds.has(s.id));
  items = filterByEmotion(items);
  let filtered = filterBySearch(items);
  filtered = applySorting(filtered);
  updatePortfolioBar(filtered);
  renderProgressInfo(filtered, '작성한 성찰');
  if (filtered.length === 0) {
    const msg = refIds.size === 0
      ? '아직 작성한 성찰이 없어요. 상황을 연습한 뒤 한 줄 마무리를 남겨 보세요!'
      : '작성한 성찰 중 현재 검색·감정 조건에 맞는 항목이 없어요.';
    renderEmptyListState(container, msg, true);
    return;
  }
  renderListItems(filtered, container, true);
}

// ===== 4단계 차근차근 집중 위저드 =====
function applyPracticeViewMode() {
  const isGuidedActive = guidedMode && !boardMode;
  document.body.classList.toggle('guided-mode', isGuidedActive);

  const stepper = document.getElementById('wizard-stepper');
  const jumpNav = document.getElementById('practice-jump-nav');
  const toggleBtn = document.getElementById('view-mode-toggle-btn');

  if (stepper) stepper.classList.toggle('hidden', !isGuidedActive);
  if (jumpNav) jumpNav.classList.toggle('hidden', isGuidedActive || boardMode);
  if (toggleBtn) {
    toggleBtn.classList.toggle('hidden', boardMode);
    toggleBtn.textContent = guidedMode ? '📄 한눈에' : '✨ 1단계씩';
  }

  // Step 3 상세 입력 아코디언은 한눈에 보기에서는 펼치고, 차근차근 모드에서는 문장 조립기가 주인공이 되도록 접어둠
  const detailsEl = document.querySelector('.manual-steps-details');
  if (detailsEl && !isGuidedActive) {
    detailsEl.open = true;
  }

  // Step 2 퀴즈 vs 비교 정적 영역 표시
  updateCompareDisplayMode();

  document.querySelectorAll('.wiz-panel').forEach(panel => {
    if (!isGuidedActive) {
      panel.classList.remove('wizard-hidden');
    } else {
      panel.classList.toggle('wizard-hidden', panel.dataset.wizStep !== String(wizardStep));
    }
  });

  document.querySelectorAll('.wiz-step-btn').forEach(btn => {
    const num = parseInt(btn.dataset.wizTarget, 10);
    btn.classList.toggle('active', num === wizardStep);
    btn.classList.toggle('done', num < wizardStep);
  });
}

function setWizardStep(step, shouldScroll = true) {
  wizardStep = Math.max(1, Math.min(4, step));
  stopSpeaking();
  applyPracticeViewMode();
  if (shouldScroll) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

// Step 1: 1탭 기분 체크인 초기화
function initStep1Checkin() {
  document.querySelectorAll('.checkin-chip').forEach(c => c.classList.remove('active'));
  const fb = document.getElementById('checkin-feedback');
  if (fb) {
    fb.textContent = '';
    fb.classList.add('hidden');
  }
}

// Step 2: 2지선다 좋은 말 퀴즈 + 정적 비교 카드
function updateCompareDisplayMode() {
  const quizArea = document.getElementById('quiz-mode-area');
  const staticArea = document.getElementById('compare-static-area');
  const isGuidedActive = guidedMode && !boardMode;
  if (quizArea) quizArea.classList.toggle('hidden', !isGuidedActive);
  if (staticArea) staticArea.classList.toggle('hidden', isGuidedActive && !quizSolved);
}

function resetQuizAttempt() {
  quizSolved = false;
  const choicesEl = document.getElementById('quiz-choices');
  const fbEl = document.getElementById('quiz-feedback');
  const retryBtn = document.getElementById('quiz-retry-btn');
  choicesEl?.querySelectorAll('.quiz-choice-btn').forEach(b => {
    b.classList.remove('selected-wrong', 'selected-right');
  });
  if (fbEl) {
    fbEl.textContent = '';
    fbEl.className = 'quiz-feedback hidden';
  }
  retryBtn?.classList.add('hidden');
  updateCompareDisplayMode();
  choicesEl?.querySelector('.quiz-choice-btn')?.focus();
}

function renderCompareCard() {
  const card = document.getElementById('compare-card');
  if (!card || !currentScenario) return;
  const cmp = currentScenario.compare;
  if (!cmp || !cmp.harsh || !cmp.kind) {
    card.classList.add('hidden');
    return;
  }
  card.classList.remove('hidden');
  document.getElementById('compare-harsh-text').textContent = cmp.harsh;
  document.getElementById('compare-kind-text').textContent = cmp.kind;
  kindHidden = false;
  quizSolved = false;
  updateCompareCover();

  const hintBox = document.getElementById('quiz-hint-box');
  const hintBtn = document.getElementById('quiz-hint-btn');
  const retryBtn = document.getElementById('quiz-retry-btn');
  if (hintBox) {
    const emotionWord = currentScenario.teaching?.emotion || '속상함';
    hintBox.textContent = `💡 힌트: 친구를 탓하거나 명령하는 말 대신, “나는 (${emotionWord}) 마음을 느꼈어. 다음에는 ~해 줬으면 좋겠어”처럼 내 마음과 부탁을 전하는 말을 찾아보세요!`;
    hintBox.classList.add('hidden');
  }
  if (hintBtn) {
    hintBtn.setAttribute('aria-expanded', 'false');
    hintBtn.textContent = '💡 힌트 보기';
  }
  if (retryBtn) retryBtn.classList.add('hidden');

  // 시나리오 ID 끝자리 기반으로 A/B 순서 결정적 섞기
  const num = parseInt((currentScenario.id || '').replace(/\D/g, ''), 10) || 1;
  const options = num % 2 === 0
    ? [{ type: 'kind', text: cmp.kind }, { type: 'harsh', text: cmp.harsh }]
    : [{ type: 'harsh', text: cmp.harsh }, { type: 'kind', text: cmp.kind }];

  const choicesEl = document.getElementById('quiz-choices');
  const fbEl = document.getElementById('quiz-feedback');
  if (fbEl) {
    fbEl.textContent = '';
    fbEl.className = 'quiz-feedback hidden';
  }
  if (choicesEl) {
    choicesEl.innerHTML = options.map((opt, idx) => `
      <button type="button" class="quiz-choice-btn" data-choice="${opt.type}">
        <span class="quiz-letter">${idx === 0 ? 'A' : 'B'}</span>
        <span class="quiz-choice-text">“${escapeHtml(opt.text)}”</span>
      </button>
    `).join('');

    choicesEl.querySelectorAll('.quiz-choice-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const picked = btn.dataset.choice;
        choicesEl.querySelectorAll('.quiz-choice-btn').forEach(b => b.classList.remove('selected-wrong', 'selected-right'));
        retryBtn?.classList.remove('hidden');
        if (picked === 'kind') {
          btn.classList.add('selected-right');
          const wasAlreadySolved = quizSolved;
          quizSolved = true;
          if (fbEl) {
            fbEl.innerHTML = '🎉 <strong>정답이에요!</strong> 비난 대신 내 마음을 솔직하게 말하면 친구도 귀를 열어 줘요.';
            fbEl.className = 'quiz-feedback is-correct';
          }
          if (!wasAlreadySolved) celebrateSparkles();
          updateCompareDisplayMode();
        } else {
          btn.classList.add('selected-wrong');
          if (fbEl) {
            fbEl.innerHTML = '💡 이렇게 말하면 친구가 화가 나거나 변명하고 싶어질 수 있어요. <strong>다른 말풍선</strong>도 눌러 볼까요?';
            fbEl.className = 'quiz-feedback is-hint';
          }
        }
      });
    });
  }

  updateCompareDisplayMode();
}

function updateCompareCover() {
  const textEl = document.getElementById('compare-kind-text');
  const coverEl = document.getElementById('compare-kind-cover');
  const btn = document.getElementById('toggle-kind-btn');
  if (textEl) textEl.classList.toggle('hidden', kindHidden);
  if (coverEl) coverEl.classList.toggle('hidden', !kindHidden);
  if (btn) btn.textContent = kindHidden ? '💡 좋은 말 보기' : '👀 좋은 말 가리기';
}

// Step 3: 문장 조립 도우미
function resetSentenceAssembler() {
  asmFeeling = '';
  asmRequest = '';
  document.querySelectorAll('.asm-chip').forEach(c => c.classList.remove('active'));
  const prev = document.getElementById('assembler-preview');
  if (prev) {
    prev.innerHTML = '';
    prev.classList.add('hidden');
  }
  const detailsEl = document.querySelector('.manual-steps-details');
  if (detailsEl && guidedMode && !boardMode) {
    detailsEl.open = false;
  }
}

function applyAssembledSentence() {
  const prev = document.getElementById('assembler-preview');
  if (!asmFeeling && !asmRequest) {
    if (prev) prev.classList.add('hidden');
    return;
  }
  const sentence1 = asmFeeling ? `나는 이 상황에서 정말 ${asmFeeling}.` : '';
  const sentence3 = asmRequest ? `다음에는 ${asmRequest}.` : '';
  const combined = [sentence1, sentence3].filter(Boolean).join(' ');

  if (sentence1) stepInputs[1] = sentence1.slice(0, MAX_STEP_LEN);
  if (sentence3) stepInputs[3] = sentence3.slice(0, MAX_STEP_LEN);
  persistStepInputs();
  updateStepTabsState();
  renderDialogueSummary();
  syncPrintSteps();
  updateJumpNavCompletion();
  renderDashboard(true);

  // 현재 열려있는 step-input도 동기화
  const inputEl = document.getElementById('step-input');
  if (inputEl && (currentStep === 1 || currentStep === 3)) {
    inputEl.value = stepInputs[currentStep] || '';
    updateCharCounter('step-char-counter', inputEl.value.length, MAX_STEP_LEN);
  }

  if (prev) {
    prev.innerHTML = `<span class="asm-done-tag">✨ 완성된 나의 말</span><p>“${escapeHtml(combined)}”</p>`;
    prev.classList.remove('hidden');
  }
}

// ===== 3단계 말하기 & 활동지 인쇄 =====
function syncPrintSteps() {
  const box = document.getElementById('print-steps-box');
  if (!box) return;
  const rows = [
    { title: '1. 내 마음 말하기', text: stepInputs[1]?.trim() || '' },
    { title: '2. 친구 입장 생각하기', text: stepInputs[2]?.trim() || '' },
    { title: '3. 좋은 말 찾기', text: stepInputs[3]?.trim() || '' },
  ];
  box.innerHTML = `
    <div class="print-steps-title">3단계 말하기 연습 (나-전달법)</div>
    ${rows.map(r => `
      <div class="print-step-row">
        <div class="print-step-label">${escapeHtml(r.title)}</div>
        <div class="print-step-answer ${r.text ? '' : 'is-blank'}">${r.text ? escapeHtml(r.text) : ''}</div>
      </div>
    `).join('')}
  `;
}

function updateJumpNavCompletion() {
  const hasSteps = Boolean(stepInputs[1]?.trim() || stepInputs[2]?.trim() || stepInputs[3]?.trim());
  const hasRef = Boolean((document.getElementById('reflection')?.value || '').trim());
  const roleBtn = document.querySelector('.jump-btn[data-jump="sec-roleplay"]');
  const refBtn = document.querySelector('.jump-btn[data-jump="sec-reflection"]');
  if (roleBtn) {
    roleBtn.textContent = hasSteps ? '③ 3단계 연습 ✓' : '③ 3단계 연습';
    roleBtn.classList.toggle('completed', hasSteps);
  }
  if (refBtn) {
    refBtn.textContent = hasRef ? '④ 성찰 ✓' : '④ 성찰';
    refBtn.classList.toggle('completed', hasRef);
  }
}

function persistStepInputs() {
  if (!currentScenario || memoryMode) return false;
  return setStorage(getStepsKey(currentScenario.id), stepInputs);
}

function saveCurrentStepInput() {
  clearTimeout(stepAutosaveTimer);
  const input = document.getElementById('step-input');
  if (input && currentScenario) {
    const clipped = input.value.slice(0, MAX_STEP_LEN);
    if (input.value !== clipped) input.value = clipped;
    stepInputs[currentStep] = clipped;
    persistStepInputs();
    updateStepTabsState();
    renderDialogueSummary();
    syncPrintSteps();
    updateJumpNavCompletion();
  }
}

function updateStepTabsState() {
  document.querySelectorAll('.step').forEach(btn => {
    const stepNum = parseInt(btn.dataset.step, 10);
    const hasText = Boolean(stepInputs[stepNum] && stepInputs[stepNum].trim());
    btn.classList.toggle('active', stepNum === currentStep);
    btn.classList.toggle('completed', hasText);
    btn.setAttribute('aria-selected', stepNum === currentStep ? 'true' : 'false');
    const baseTitle = stepPrompts[stepNum].title;
    btn.textContent = hasText ? `${baseTitle} ✓` : baseTitle;
  });
}

function buildDialogueSummaryText() {
  const parts = [];
  if (stepInputs[1]?.trim()) parts.push(`[내 마음] ${stepInputs[1].trim()}`);
  if (stepInputs[2]?.trim()) parts.push(`[친구 입장] ${stepInputs[2].trim()}`);
  if (stepInputs[3]?.trim()) parts.push(`[바라는 점] ${stepInputs[3].trim()}`);
  return parts.join('\n');
}

function renderDialogueSummary() {
  const box = document.getElementById('dialogue-summary');
  const body = document.getElementById('dialogue-summary-body');
  if (!box || !body) return;

  const hasAny = Boolean(stepInputs[1]?.trim() || stepInputs[2]?.trim() || stepInputs[3]?.trim());
  if (!hasAny) {
    box.classList.add('hidden');
    body.innerHTML = '';
    return;
  }

  const rows = [
    { label: '1. 내 마음', text: stepInputs[1]?.trim() },
    { label: '2. 친구 입장', text: stepInputs[2]?.trim() },
    { label: '3. 좋은 말', text: stepInputs[3]?.trim() },
  ].filter(r => r.text);

  body.innerHTML = rows
    .map(r => `<div class="summary-line"><span class="summary-label">${escapeHtml(r.label)}</span><p>${escapeHtml(r.text)}</p></div>`)
    .join('');
  box.classList.remove('hidden');
}

function showStepContent(step) {
  currentStep = step;
  const container = document.getElementById('step-content');
  if (!container) return;
  const p = stepPrompts[step];

  const emotionChipsHtml = step === 1
    ? `
      <div class="emotion-chips-wrap">
        <span class="emotion-chips-label">감정 칩 눌러 넣기:</span>
        <div class="emotion-chips">
          ${EMOTION_CHIPS.map(c => `<button type="button" class="emotion-chip-btn" data-phrase="${escapeHtml(c.phrase)}">${escapeHtml(c.label)}</button>`).join('')}
        </div>
      </div>
    `
    : '';

  const initialVal = String(stepInputs[step] || '').slice(0, MAX_STEP_LEN);
  container.innerHTML = `
    <h4>${escapeHtml(p.title)}</h4>
    <p class="step-guide">${escapeHtml(p.guide)}</p>
    ${emotionChipsHtml}
    <textarea id="step-input" maxlength="${MAX_STEP_LEN}" aria-label="${escapeHtml(p.title)} 입력" aria-describedby="step-char-counter" placeholder="${escapeHtml(p.placeholder)}" rows="3">${escapeHtml(initialVal)}</textarea>
    <div class="textarea-meta">
      <span class="textarea-hint">최대 ${MAX_STEP_LEN}자</span>
      <span id="step-char-counter" class="char-counter"></span>
    </div>
    <div class="step-nav-row">
      <button type="button" id="step-prev-btn" class="step-nav-btn" ${step === 1 ? 'disabled' : ''}>← 이전 단계</button>
      <span class="step-counter">${step} / 3 단계</span>
      <button type="button" id="step-next-btn" class="step-nav-btn primary" ${step === 3 ? 'disabled' : ''}>다음 단계 →</button>
    </div>
  `;

  const inputEl = document.getElementById('step-input');
  updateCharCounter('step-char-counter', inputEl.value.length, MAX_STEP_LEN);

  inputEl.addEventListener('input', () => {
    const clipped = inputEl.value.slice(0, MAX_STEP_LEN);
    if (inputEl.value !== clipped) inputEl.value = clipped;
    stepInputs[currentStep] = clipped;
    updateCharCounter('step-char-counter', clipped.length, MAX_STEP_LEN);
    updateStepTabsState();
    renderDialogueSummary();
    syncPrintSteps();
    updateJumpNavCompletion();
    clearTimeout(stepAutosaveTimer);
    stepAutosaveTimer = setTimeout(() => {
      persistStepInputs();
      renderDashboard(true);
    }, 300);
  });

  inputEl.addEventListener('blur', () => {
    saveCurrentStepInput();
    renderDashboard(true);
  });

  container.querySelectorAll('.emotion-chip-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const phrase = btn.dataset.phrase;
      const current = inputEl.value.trim();
      let nextVal = current;
      if (!current) {
        nextVal = `나는 이 상황에서 정말 ${phrase}.`;
      } else if (!current.includes(phrase)) {
        nextVal = `${current} 그래서 ${phrase}.`;
      }
      inputEl.value = nextVal.slice(0, MAX_STEP_LEN);
      stepInputs[currentStep] = inputEl.value;
      updateCharCounter('step-char-counter', inputEl.value.length, MAX_STEP_LEN);
      clearTimeout(stepAutosaveTimer);
      persistStepInputs();
      updateStepTabsState();
      renderDialogueSummary();
      syncPrintSteps();
      updateJumpNavCompletion();
      renderDashboard(true);
      inputEl.focus();
    });
  });

  document.getElementById('step-prev-btn')?.addEventListener('click', () => {
    if (currentStep > 1) {
      saveCurrentStepInput();
      showStepContent(currentStep - 1);
    }
  });
  document.getElementById('step-next-btn')?.addEventListener('click', () => {
    if (currentStep < 3) {
      saveCurrentStepInput();
      showStepContent(currentStep + 1);
    }
  });

  updateStepTabsState();
}

function initPracticeSteps(id) {
  clearTimeout(stepAutosaveTimer);
  const saved = memoryMode ? null : getStorage(getStepsKey(id), null);
  stepInputs = {
    1: String(saved?.[1] || '').slice(0, MAX_STEP_LEN),
    2: String(saved?.[2] || '').slice(0, MAX_STEP_LEN),
    3: String(saved?.[3] || '').slice(0, MAX_STEP_LEN),
  };
  currentStep = 1;
  resetSentenceAssembler();
  showStepContent(1);
  renderDialogueSummary();
  syncPrintSteps();
  updateJumpNavCompletion();

  document.querySelectorAll('.step').forEach(stepBtn => {
    stepBtn.onclick = () => {
      saveCurrentStepInput();
      showStepContent(parseInt(stepBtn.dataset.step, 10));
    };
  });
}

// ===== 성찰 자동 저장 =====
function setAutosaveStatus(text, isError = false) {
  const el = document.getElementById('autosave-status');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('is-error', Boolean(isError));
}

function persistReflectionNow(silent = true) {
  if (!currentScenario) return false;
  const refEl = document.getElementById('reflection');
  const raw = refEl ? refEl.value.slice(0, MAX_REFLECTION_LEN) : '';
  if (refEl && refEl.value !== raw) refEl.value = raw;
  updateCharCounter('reflection-counter', raw.length, MAX_REFLECTION_LEN);
  const text = raw.trim();
  syncPrintReflection(text);
  updateJumpNavCompletion();
  if (memoryMode) {
    setAutosaveStatus('🔒 공용 기기 모드', false);
    return false;
  }
  if (text) {
    const ok = setRawStorage(getReflectionKey(currentScenario.id), text);
    if (!ok) {
      setAutosaveStatus('⚠️ 저장 실패 (공간 부족)', true);
      if (!silent) showToast('⚠️ 저장 공간이 부족해 성찰을 저장하지 못했어요.');
      return false;
    }
    setReflectionMetaDate(currentScenario.id, formatDateYmd());
    setAutosaveStatus('자동 저장됨 ✓', false);
    renderDashboard(true);
    return true;
  }
  try {
    localStorage.removeItem(getReflectionKey(currentScenario.id));
  } catch {}
  setAutosaveStatus('', false);
  renderDashboard(false);
  return false;
}

// ===== 시나리오 진입 및 라우팅 =====
function openScenario(id) {
  setSettingsOpen(false);
  const introEl = document.getElementById('intro');
  if (introEl && !introEl.classList.contains('hidden')) {
    savedIntroScrollY = window.scrollY;
  }
  const targetHash = `#scenario=${encodeURIComponent(id)}`;
  if (location.hash !== targetHash) {
    location.hash = targetHash;
  } else {
    showScenario(id);
  }
}

function showScenario(id) {
  stopSpeaking();
  clearTimeout(reflectionAutosaveTimer);
  clearTimeout(stepAutosaveTimer);
  const introEl = document.getElementById('intro');
  if (introEl && !introEl.classList.contains('hidden')) {
    savedIntroScrollY = window.scrollY;
  }
  currentScenario = scenarios.find(s => s.id === id);
  if (!currentScenario) return;
  roleSwapped = false;
  swappedInCurrentScenario = false;
  welcomeForceOpen = false;
  wizardStep = 1;
  markOpened(id);
  renderDashboard(true);

  document.body.classList.add('in-practice');
  introEl?.classList.add('hidden');
  document.getElementById('practice').classList.remove('hidden');
  document.getElementById('practice-complete-card')?.classList.add('hidden');
  document.querySelectorAll('.quick-ref-chip').forEach(c => c.classList.remove('active'));

  const metaEl = document.getElementById('scenario-meta');
  if (metaEl) {
    const badges = [
      `<span class="cat-badge" data-cat="${escapeHtml(currentScenario.category)}">${escapeHtml(currentScenario.category)}</span>`,
      currentScenario.teaching?.recommended ? '<span class="rec-badge">⭐ 추천 상황</span>' : '',
      currentScenario.teaching?.emotion ? `<span class="emotion-badge">감정: ${escapeHtml(currentScenario.teaching.emotion)}</span>` : '',
      currentScenario.teaching?.grade ? `<span class="grade-badge">${escapeHtml(currentScenario.teaching.grade)}</span>` : '',
    ].filter(Boolean);
    metaEl.innerHTML = badges.join('');
  }

  document.getElementById('scenario-title').textContent = currentScenario.title;
  document.getElementById('scenario-situation').textContent = currentScenario.situation;
  initStep1Checkin();
  renderCompareCard();
  renderScripts(false);
  initPracticeSteps(id);

  document.getElementById('empathy-list').innerHTML =
    (currentScenario.empathy_examples || []).map(ex => `<li>${escapeHtml(ex)}</li>`).join('');
  document.getElementById('questions-list').innerHTML =
    (currentScenario.questions || []).map(q => `<li>${escapeHtml(q)}</li>`).join('');

  const savedReflection = memoryMode ? '' : String(localStorage.getItem(getReflectionKey(id)) || '').slice(0, MAX_REFLECTION_LEN);
  const refEl = document.getElementById('reflection');
  if (refEl) refEl.value = savedReflection;
  updateCharCounter('reflection-counter', savedReflection.length, MAX_REFLECTION_LEN);
  syncPrintReflection(savedReflection);
  updateJumpNavCompletion();
  setAutosaveStatus(memoryMode ? '🔒 공용 기기 모드' : (savedReflection ? '저장된 성찰 불러옴 ✓' : ''), false);
  document.getElementById('save-message').classList.add('hidden');
  document.getElementById('encourage').classList.add('hidden');

  const dateEl = document.getElementById('print-date');
  if (dateEl) dateEl.textContent = `날짜: ${formatDateYmd()}`;

  updateFavButton();
  updateTeacherTip();
  updateRoleUI();
  updateTtsButtons();
  document.querySelectorAll('.jump-btn').forEach((b, i) => b.classList.toggle('active', i === 0));
  applyPracticeViewMode();
  if (boardMode) setBoardStep('1');
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function showIntro(skipHashUpdate = false, options = {}) {
  stopSpeaking();
  clearTimeout(reflectionAutosaveTimer);
  clearTimeout(stepAutosaveTimer);
  if (!options.skipSave) {
    saveCurrentStepInput();
    if (currentScenario && !memoryMode) {
      const val = (document.getElementById('reflection')?.value || '').trim();
      if (val) persistReflectionNow(true);
    }
  }
  if (boardMode) toggleBoardMode(false);
  document.body.classList.remove('in-practice', 'guided-mode');
  document.getElementById('practice').classList.add('hidden');
  document.getElementById('intro').classList.remove('hidden');
  currentScenario = null;
  roleSwapped = false;
  swappedInCurrentScenario = false;
  if (!skipHashUpdate && location.hash.startsWith('#scenario=')) {
    history.pushState(null, '', `${location.pathname}${location.search}`);
  }
  updateHomeExperience();
  refreshCurrentList();
  const targetY = options.scrollToTop ? 0 : savedIntroScrollY;
  requestAnimationFrame(() => {
    window.scrollTo({ top: targetY, behavior: 'auto' });
  });
}

function handleHashRoute() {
  const match = location.hash.match(/^#scenario=([^&]+)/);
  if (match) {
    let id = '';
    try { id = decodeURIComponent(match[1]); } catch { id = match[1]; }
    if (scenarios.some(s => s.id === id)) {
      showScenario(id);
      return;
    }
    if (scenarios.length > 0) {
      try { history.replaceState(null, '', `${location.pathname}${location.search}`); } catch {}
      if (currentScenario) showIntro(true);
      showToast('요청하신 상황을 찾지 못해 전체 목록으로 이동했어요.');
      return;
    }
  }
  if (currentScenario) {
    showIntro(true);
  }
}

function doRoleSwap() {
  if (!currentScenario) return;
  stopSpeaking();
  roleSwapped = !roleSwapped;
  if (roleSwapped && !swappedInCurrentScenario && !memoryMode) {
    swappedInCurrentScenario = true;
    const prev = Number(getStorage(STORAGE_KEYS.swappedCount, 0)) || 0;
    setStorage(STORAGE_KEYS.swappedCount, prev + 1);
    renderDashboard(true);
  }
  renderScripts(true);
  updateRoleUI();
  showToast(roleSwapped ? '🔄 친구 입장으로 역할을 바꿨어요!' : '🔄 원래 역할(나)로 돌아왔어요.');
}

function updateRoleUI() {
  const btn = document.getElementById('swap-role-btn');
  const inlineBtn = document.getElementById('inline-swap-btn');
  const badge = document.getElementById('role-status-badge');
  const peerRole = currentScenario?.scripts?.[1]?.role || '친구';
  if (btn) {
    btn.textContent = roleSwapped ? '🔄 원래대로' : '🔄 역할';
    btn.classList.toggle('active', roleSwapped);
  }
  if (inlineBtn) {
    inlineBtn.textContent = roleSwapped ? '🔄 원래 역할(나)로 돌아가기' : `🔄 ${peerRole} 입장으로 바꿔 보기`;
    inlineBtn.classList.toggle('speaking', roleSwapped);
  }
  if (badge) {
    badge.textContent = roleSwapped
      ? `지금 내 역할: ${peerRole} (입장 바꿔 보기)`
      : '지금 내 역할: 나';
    badge.classList.toggle('swapped', roleSwapped);
  }
}

function renderScripts(animate = false) {
  const scriptsEl = document.getElementById('scripts');
  let scripts = currentScenario.scripts || [];
  if (roleSwapped && scripts.length >= 2) {
    scripts = [scripts[1], scripts[0]];
  }
  scriptsEl.innerHTML = scripts.map((script, idx) => {
    const isFirst = idx === 0;
    const isMeRole = script.role === '나';
    const avatar = isMeRole ? '😊' : '🤝';
    const roleTag = isFirst ? `${script.role} (내가 말하기)` : script.role;
    return `
      <div class="script-bubble ${isFirst ? 'is-mine' : 'is-peer'}">
        <div class="bubble-role"><span class="bubble-avatar">${avatar}</span> <strong>${escapeHtml(roleTag)}</strong></div>
        <div class="bubble-body">
          ${(script.lines || []).map(line => `<p>${escapeHtml(line)}</p>`).join('')}
        </div>
      </div>
    `;
  }).join('');

  if (animate) {
    scriptsEl.classList.remove('is-swapping');
    void scriptsEl.offsetWidth;
    scriptsEl.classList.add('is-swapping');
  }
}

function updateTeacherTip() {
  const tipCard = document.getElementById('teacher-tip-card');
  const isTeacher = document.getElementById('teacher-mode')?.checked;
  if (isTeacher && currentScenario) {
    tipCard.style.display = 'block';
    const customTip = currentScenario.teaching?.tip;
    document.getElementById('teacher-tip-text').textContent =
      customTip || teacherTips[currentScenario.category] || '상황에 맞게 자유롭게 활용해 보세요.';
  } else if (tipCard) {
    tipCard.style.display = 'none';
  }
}

// ===== 단계별 칠판 보기 & 전체 화면 =====
function updateFullscreenBtnUI() {
  const btn = document.getElementById('board-fullscreen-btn');
  if (!btn) return;
  const isFs = Boolean(document.fullscreenElement);
  btn.textContent = isFs ? '⛶ 창으로 돌아가기' : '⛶ 전체 화면';
  btn.classList.toggle('active', isFs);
}

async function toggleBoardFullscreen() {
  try {
    if (!document.fullscreenElement) {
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else {
        showToast('이 브라우저에서는 전체 화면 전환을 지원하지 않아요.');
      }
    } else if (document.exitFullscreen) {
      await document.exitFullscreen();
    }
  } catch {
    showToast('전체 화면 전환이 차단되었어요. 키보드 F11을 눌러 보세요.');
  } finally {
    updateFullscreenBtnUI();
  }
}

function setBoardStep(step) {
  boardStep = step;
  document.querySelectorAll('.board-step-btn[data-board-step]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.boardStep === step);
  });
  document.querySelectorAll('.board-section').forEach(sec => {
    if (!boardMode || step === 'all') {
      sec.classList.remove('board-hidden');
    } else {
      sec.classList.toggle('board-hidden', sec.dataset.boardGroup !== step);
    }
  });
}

function toggleBoardMode(forceState) {
  boardMode = typeof forceState === 'boolean' ? forceState : !boardMode;
  document.body.classList.toggle('board-mode', boardMode);
  const btn = document.getElementById('board-mode-btn');
  if (btn) {
    btn.textContent = boardMode ? '🖥️ 일반' : '🖥️ 칠판';
    btn.classList.toggle('active', boardMode);
  }
  const stepBar = document.getElementById('board-step-bar');
  if (stepBar) stepBar.classList.toggle('hidden', !boardMode);
  applyPracticeViewMode();
  if (boardMode) {
    setBoardStep('1');
  } else {
    document.querySelectorAll('.board-section').forEach(sec => sec.classList.remove('board-hidden'));
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }
  updateFullscreenBtnUI();
}

function updateModeUI() {
  const isTeacher = Boolean(document.getElementById('teacher-mode')?.checked);
  document.body.classList.toggle('teacher-mode', isTeacher);
  updateTeacherTip();
  const presetCard = document.getElementById('lesson-preset-card');
  if (presetCard) presetCard.style.display = isTeacher ? 'block' : 'none';
  const boardBtn = document.getElementById('board-mode-btn');
  if (boardBtn) boardBtn.classList.toggle('hidden', !isTeacher);
  if (!isTeacher && boardMode) toggleBoardMode(false);
}

// 선생님 3초 수업 시작 (교사용 모드 ON + 타이머 + 추천 상황 + 칠판 보기 원클릭)
function launchTeacherQuickstart(minutes) {
  closeModal('teacher-quickstart-modal');
  const teacherEl = document.getElementById('teacher-mode');
  if (teacherEl && !teacherEl.checked) {
    teacherEl.checked = true;
    updateModeUI();
    saveSettings();
  }
  startLesson(minutes);

  let target = null;
  if (minutes === 40) {
    target = scenarios.find(s => s.category === '모둠 활동' && s.teaching?.recommended);
  }
  if (!target) {
    target = getTodayRecommendedScenario() || scenarios[0];
  }
  if (target) {
    openScenario(target.id);
    toggleBoardMode(true);
    showToast(`👩‍🏫 ${minutes}분 수업 칠판 모드를 바로 열었어요!`);
  }
}

function renderLessonPresets() {
  const container = document.getElementById('lesson-presets');
  if (!container) return;
  container.innerHTML =
    `<div class="lesson-btn-row">${Object.keys(lessonPresets)
      .map(min => `<button type="button" class="lesson-btn" data-min="${min}">⏱ ${min}분 수업</button>`)
      .join('')}</div>` +
    '<p id="lesson-desc" class="lesson-desc"></p>';
  container.querySelectorAll('.lesson-btn').forEach(btn => {
    btn.onclick = () => startLesson(parseInt(btn.dataset.min, 10));
  });
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + i * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.16 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.16);
      osc.stop(ctx.currentTime + i * 0.16 + 0.38);
    });
  } catch {}
}

function startLesson(minutes) {
  if (lessonTimer) clearInterval(lessonTimer);
  lessonPresetMinutes = minutes;
  lessonTotalSeconds = minutes * 60;
  lessonRemaining = lessonTotalSeconds;
  lessonPaused = false;

  const descEl = document.getElementById('lesson-desc');
  if (descEl) descEl.textContent = lessonPresets[minutes];

  const bar = document.getElementById('floating-timer');
  const labelEl = document.getElementById('floating-timer-label');
  const toggleBtn = document.getElementById('timer-toggle-btn');
  if (bar) {
    bar.classList.remove('hidden', 'finished');
    document.body.classList.add('has-timer');
    if (labelEl) labelEl.textContent = `${minutes}분 수업 타이머`;
    if (toggleBtn) toggleBtn.textContent = '⏸ 일시정지';
  }

  updateTimerDisplay();
  runTimerInterval();
  showToast(`⏱ ${minutes}분 수업 타이머를 시작했어요.`);
}

function runTimerInterval() {
  if (lessonTimer) clearInterval(lessonTimer);
  lessonTimer = setInterval(() => {
    if (lessonPaused) return;
    lessonRemaining--;
    updateTimerDisplay();
    if (lessonRemaining <= 0) {
      clearInterval(lessonTimer);
      lessonTimer = null;
      const bar = document.getElementById('floating-timer');
      const timeEl = document.getElementById('floating-timer-time');
      if (bar) bar.classList.add('finished');
      if (timeEl) timeEl.textContent = '종료!';
      playGentleChime();
      showToast('⏰ 수업 시간이 종료되었어요!');
    }
  }, 1000);
}

function updateTimerDisplay() {
  const safe = Math.max(0, lessonRemaining);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  const formatted = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  const timeEl = document.getElementById('floating-timer-time');
  if (timeEl) timeEl.textContent = formatted;
}

function syncPrintReflection(text) {
  const el = document.getElementById('print-reflection-text');
  if (el) {
    el.textContent = text && text.trim() ? text.trim() : '';
    el.classList.toggle('is-blank', !text || !text.trim());
  }
}

function goNextInSameCategory() {
  if (!currentScenario) return;
  saveCurrentStepInput();
  const sameCat = scenarios.filter(s => s.category === currentScenario.category);
  const idx = sameCat.findIndex(s => s.id === currentScenario.id);
  const next = sameCat[(idx + 1) % sameCat.length];
  if (next) openScenario(next.id);
}

function goRandomScenario() {
  if (scenarios.length === 0) return;
  if (currentScenario) saveCurrentStepInput();
  const pool = scenarios.filter(s => !currentScenario || s.id !== currentScenario.id);
  const next = pool[Math.floor(Math.random() * pool.length)] || scenarios[0];
  openScenario(next.id);
}

function setupFilters() {
  // 웰컴 카드 & 1탭 기분 추천기
  document.getElementById('quick-start-btn')?.addEventListener('click', () => {
    const starter = scenarios.find(s => s.id === 'conflict_0001') || scenarios[0];
    if (starter) {
      guidedMode = true;
      saveSettings();
      openScenario(starter.id);
    }
  });

  document.getElementById('open-mood-btn')?.addEventListener('click', () => {
    const picker = document.getElementById('mood-picker');
    if (picker) {
      picker.scrollIntoView({ behavior: 'smooth', block: 'center' });
      picker.classList.remove('pulse-highlight');
      void picker.offsetWidth;
      picker.classList.add('pulse-highlight');
    }
  });

  document.getElementById('browse-all-btn')?.addEventListener('click', () => {
    document.getElementById('explore-section')?.scrollIntoView({ behavior: 'smooth' });
  });

  document.getElementById('welcome-reopen-btn')?.addEventListener('click', () => {
    welcomeForceOpen = true;
    if (currentScenario) {
      showIntro(false, { scrollToTop: true });
    } else {
      updateHomeExperience();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });

  document.getElementById('welcome-close-btn')?.addEventListener('click', () => {
    welcomeForceOpen = false;
    updateHomeExperience();
  });

  document.querySelectorAll('.mood-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mood-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeMood = {
        type: btn.dataset.moodType,
        value: btn.dataset.moodValue,
        label: btn.querySelector('span:last-child')?.textContent || btn.dataset.moodValue,
      };
      moodPickOffset = 0;
      renderMoodPicks();
    });
  });

  document.getElementById('mood-shuffle-btn')?.addEventListener('click', () => {
    moodPickOffset++;
    renderMoodPicks();
  });

  document.getElementById('mood-view-all-btn')?.addEventListener('click', () => {
    if (!activeMood) return;
    if (activeMood.type === 'category') {
      currentEmotion = 'all';
      document.querySelectorAll('.emotion-filter-btn').forEach(b => b.classList.toggle('active', b.dataset.emotion === 'all'));
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.toggle('active', b.dataset.category === activeMood.value));
      updateEmotionToggleUI();
      renderScenarioList(activeMood.value);
    } else {
      currentEmotion = activeMood.value;
      emotionPanelOpen = true;
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.toggle('active', b.dataset.category === 'all'));
      document.querySelectorAll('.emotion-filter-btn').forEach(b => b.classList.toggle('active', b.dataset.emotion === activeMood.value));
      updateEmotionToggleUI();
      renderScenarioList('all');
    }
    document.getElementById('explore-section')?.scrollIntoView({ behavior: 'smooth' });
  });

  // 선생님 3초 수업 시작 모달
  document.getElementById('teacher-quickstart-btn')?.addEventListener('click', () => openModal('teacher-quickstart-modal'));
  document.getElementById('open-teacher-quickstart-btn')?.addEventListener('click', () => openModal('teacher-quickstart-modal'));
  document.getElementById('close-tqs-modal')?.addEventListener('click', () => closeModal('teacher-quickstart-modal'));
  document.querySelectorAll('.tqs-card').forEach(btn => {
    btn.addEventListener('click', () => launchTeacherQuickstart(parseInt(btn.dataset.tqsMin, 10)));
  });

  // 설정 팝오버
  document.getElementById('settings-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    setSettingsOpen(!settingsOpen);
  });
  document.addEventListener('click', e => {
    if (settingsOpen && !e.target.closest('.settings-wrap')) {
      setSettingsOpen(false);
    }
  });

  // 이벤트 위임: 시나리오 목록 카드, 더 보기, 필터 초기화
  document.getElementById('scenario-list')?.addEventListener('click', e => {
    const resetBtn = e.target.closest('[data-action="reset-filters"]');
    if (resetBtn) {
      resetAllFilters();
      return;
    }
    const moreBtn = e.target.closest('#load-more');
    if (moreBtn) {
      displayLimit += 12;
      refreshCurrentList();
      return;
    }
    const card = e.target.closest('.scenario-item');
    if (card && card.dataset.id) {
      openScenario(card.dataset.id);
    }
  });

  // 정렬 선택
  document.getElementById('sort-select')?.addEventListener('change', e => {
    currentSort = e.target.value || 'recommended';
    displayLimit = 12;
    refreshCurrentList();
  });

  // 위저드 스텝 이동 & 보기 모드 전환
  document.getElementById('view-mode-toggle-btn')?.addEventListener('click', () => {
    guidedMode = !guidedMode;
    saveSettings();
    applyPracticeViewMode();
    showToast(guidedMode ? '✨ 1단계씩 차근차근 모드로 바꿨어요.' : '📄 전체 한눈에 보기 모드로 바꿨어요.');
  });

  document.querySelectorAll('.wiz-step-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      saveCurrentStepInput();
      setWizardStep(parseInt(btn.dataset.wizTarget, 10));
    });
  });

  document.querySelectorAll('[data-wiz-go]').forEach(btn => {
    btn.addEventListener('click', () => {
      saveCurrentStepInput();
      setWizardStep(parseInt(btn.dataset.wizGo, 10));
    });
  });

  // Step 1 기분 체크인
  document.querySelectorAll('.checkin-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.checkin-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      const feeling = chip.dataset.feeling;
      const phrase = chip.dataset.phrase;
      const fb = document.getElementById('checkin-feedback');
      if (fb) {
        fb.textContent = `맞아, 이런 일을 겪으면 정말 ${phrase} 할 수 있어! 내 마음을 잘 알아차렸네 💖`;
        fb.classList.remove('hidden');
      }
      // Step 3 문장 조립기에도 자연스럽게 연결
      asmFeeling = phrase;
      document.querySelectorAll('[data-asm-feeling]').forEach(b => {
        b.classList.toggle('active', b.dataset.asmFeeling === phrase);
      });
      applyAssembledSentence();
      showToast(`💭 “${feeling}” 기분을 선택했어요.`);
    });
  });

  // Step 2 퀴즈 힌트 & 재도전
  document.getElementById('quiz-hint-btn')?.addEventListener('click', () => {
    const hintBox = document.getElementById('quiz-hint-box');
    const hintBtn = document.getElementById('quiz-hint-btn');
    if (!hintBox || !hintBtn) return;
    const opening = hintBox.classList.contains('hidden');
    hintBox.classList.toggle('hidden', !opening);
    hintBtn.setAttribute('aria-expanded', opening ? 'true' : 'false');
    hintBtn.textContent = opening ? '💡 힌트 접기' : '💡 힌트 보기';
  });

  document.getElementById('quiz-retry-btn')?.addEventListener('click', resetQuizAttempt);

  // Step 3 문장 조립기
  document.querySelectorAll('[data-asm-feeling]').forEach(btn => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.asmFeeling;
      asmFeeling = asmFeeling === val ? '' : val;
      document.querySelectorAll('[data-asm-feeling]').forEach(b => b.classList.toggle('active', b.dataset.asmFeeling === asmFeeling));
      applyAssembledSentence();
    });
  });

  document.querySelectorAll('[data-asm-request]').forEach(btn => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.asmRequest;
      asmRequest = asmRequest === val ? '' : val;
      document.querySelectorAll('[data-asm-request]').forEach(b => b.classList.toggle('active', b.dataset.asmRequest === asmRequest));
      applyAssembledSentence();
    });
  });

  // Step 4 1탭 빠른 성찰 칩
  document.querySelectorAll('.quick-ref-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.quick-ref-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      const refEl = document.getElementById('reflection');
      if (refEl) {
        refEl.value = (chip.dataset.ref || '').slice(0, MAX_REFLECTION_LEN);
        persistReflectionNow(true);
      }
    });
  });

  // Step 4 연습 완료하기 버튼
  document.getElementById('finish-practice-btn')?.addEventListener('click', () => {
    if (!currentScenario) return;
    saveCurrentStepInput();
    const refEl = document.getElementById('reflection');
    if (refEl && !refEl.value.trim()) {
      const assembled = buildDialogueSummaryText();
      if (assembled) {
        refEl.value = assembled.slice(0, MAX_REFLECTION_LEN);
      }
    }
    if (!memoryMode) {
      if (refEl && refEl.value.trim()) persistReflectionNow(true);
      markCompleted(currentScenario.id);
    }
    renderDashboard(true);
    celebrateSparkles();

    const completeCard = document.getElementById('practice-complete-card');
    const summaryEl = document.getElementById('complete-summary-text');
    if (summaryEl) {
      summaryEl.textContent = encourageMessages[Math.floor(Math.random() * encourageMessages.length)];
    }
    if (completeCard) {
      completeCard.classList.remove('hidden');
      completeCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    showToast('🎉 이 상황 연습을 멋지게 끝냈어요!');
  });

  document.getElementById('complete-next-btn')?.addEventListener('click', goNextInSameCategory);
  document.getElementById('complete-home-btn')?.addEventListener('click', () => showIntro(false));

  // 기존 탐색 필터들
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      displayLimit = 12;
      clearTimeout(searchDebounceTimer);
      searchQuery = '';
      const input = document.getElementById('search-input');
      if (input) input.value = '';
      document.getElementById('search-clear-btn')?.classList.add('hidden');
      renderScenarioList(btn.dataset.category);
    });
  });

  document.getElementById('emotion-toggle-btn')?.addEventListener('click', () => {
    emotionPanelOpen = !emotionPanelOpen;
    updateEmotionToggleUI();
  });

  document.getElementById('emotion-reset-btn')?.addEventListener('click', () => {
    currentEmotion = 'all';
    document.querySelectorAll('.emotion-filter-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.emotion === 'all');
    });
    updateEmotionToggleUI();
    displayLimit = 12;
    refreshCurrentList();
  });

  document.querySelectorAll('.emotion-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.emotion-filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentEmotion = btn.dataset.emotion || 'all';
      updateEmotionToggleUI();
      displayLimit = 12;
      refreshCurrentList();
    });
  });

  document.querySelectorAll('.keyword-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      clearTimeout(searchDebounceTimer);
      const kw = (chip.dataset.keyword || '').slice(0, MAX_SEARCH_LEN);
      const input = document.getElementById('search-input');
      if (input) input.value = kw;
      searchQuery = kw;
      displayLimit = 12;
      document.getElementById('search-clear-btn')?.classList.toggle('hidden', !kw);
      refreshCurrentList();
    });
  });

  document.querySelectorAll('.board-step-btn[data-board-step]').forEach(btn => {
    btn.addEventListener('click', () => setBoardStep(btn.dataset.boardStep));
  });
  document.getElementById('board-fullscreen-btn')?.addEventListener('click', toggleBoardFullscreen);
  document.getElementById('board-exit-btn')?.addEventListener('click', () => toggleBoardMode(false));

  document.querySelectorAll('.jump-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.jump;
      const target = targetId && document.getElementById(targetId);
      document.querySelectorAll('.jump-btn').forEach(b => b.classList.toggle('active', b === btn));
      if (target) {
        const y = target.getBoundingClientRect().top + window.scrollY - 78;
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      }
    });
  });
}

// ===== 기록 초기화 + 10초 실행 취소(Undo) =====
function snapshotProgressStorage() {
  const snap = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX) && k !== STORAGE_KEYS.settings && k !== STORAGE_KEYS.migrated) {
        snap[k] = localStorage.getItem(k);
      }
    }
  } catch {}
  return snap;
}

function wipeProgressStorage() {
  try {
    const keys = Object.keys(localStorage).filter(
      k => k.startsWith(STORAGE_PREFIX) && k !== STORAGE_KEYS.settings && k !== STORAGE_KEYS.migrated
    );
    keys.forEach(k => localStorage.removeItem(k));
  } catch {}
}

function undoClearHeartConnectingData() {
  if (!lastClearedSnapshot) return;
  clearTimeout(undoClearTimer);
  const snap = lastClearedSnapshot;
  lastClearedSnapshot = null;
  let failed = false;
  try {
    for (const [k, v] of Object.entries(snap)) {
      if (v !== null) localStorage.setItem(k, v);
    }
  } catch (err) {
    failed = true;
    reportStorageError(err);
  }
  renderDashboard(false);
  refreshCurrentList();
  if (!failed) {
    showToast('↩️ 지웠던 연습 기록을 모두 복구했어요!');
  }
}

function clearAllHeartConnectingData() {
  clearTimeout(undoClearTimer);
  const snap = snapshotProgressStorage();
  const hasSnapshot = Object.keys(snap).length > 0;
  wipeProgressStorage();
  welcomeForceOpen = false;
  renderDashboard(false);
  refreshCurrentList();

  if (hasSnapshot) {
    lastClearedSnapshot = snap;
    undoClearTimer = setTimeout(() => {
      lastClearedSnapshot = null;
    }, 10000);
    showToast('🧹 마음잇기 연습 기록을 모두 지웠어요.', {
      actionLabel: '↩️ 되돌리기',
      duration: 10000,
      onAction: undoClearHeartConnectingData,
    });
  } else {
    showToast('🧹 마음잇기 연습 기록을 모두 지웠어요.');
  }
}

// ===== 공용 태블릿 다음 학생 시작 (화면·메모리·히스토리·저장소 완전 전환) =====
function switchToNextStudent() {
  clearTimeout(reflectionAutosaveTimer);
  clearTimeout(stepAutosaveTimer);
  clearTimeout(searchDebounceTimer);
  clearTimeout(undoClearTimer);
  clearTimeout(saveMessageTimer);
  lastClearedSnapshot = null;

  stopSpeaking();
  setSettingsOpen(false);
  if (openModalId) closeModal(openModalId);
  if (boardMode) toggleBoardMode(false);

  wipeProgressStorage();

  currentScenario = null;
  roleSwapped = false;
  swappedInCurrentScenario = false;
  stepInputs = { 1: '', 2: '', 3: '' };
  currentStep = 1;
  asmFeeling = '';
  asmRequest = '';
  quizSolved = false;
  activeMood = null;
  moodPickOffset = 0;
  savedIntroScrollY = 0;
  welcomeForceOpen = false;

  const refEl = document.getElementById('reflection');
  if (refEl) refEl.value = '';
  updateCharCounter('reflection-counter', 0, MAX_REFLECTION_LEN);
  const stepInputEl = document.getElementById('step-input');
  if (stepInputEl) stepInputEl.value = '';
  syncPrintReflection('');
  syncPrintSteps();
  setAutosaveStatus('', false);
  document.getElementById('save-message')?.classList.add('hidden');
  document.getElementById('encourage')?.classList.add('hidden');
  document.getElementById('practice-complete-card')?.classList.add('hidden');
  document.getElementById('mood-picks')?.classList.add('hidden');
  document.querySelectorAll('.mood-btn, .quick-ref-chip, .checkin-chip, .asm-chip').forEach(el => el.classList.remove('active'));
  const checkinFb = document.getElementById('checkin-feedback');
  if (checkinFb) {
    checkinFb.textContent = '';
    checkinFb.classList.add('hidden');
  }

  // 뒤로 가기 시 이전 학생의 #scenario=...로 돌아가지 않도록 현재 히스토리 엔트리를 교체
  try {
    history.replaceState(null, '', `${location.pathname}${location.search}`);
  } catch {}

  showIntro(true, { skipSave: true, scrollToTop: true });
  resetAllFilters();
  renderDashboard(false);
  showToast('👤 이전 학생의 화면과 기록을 비웠어요. 다음 학생이 바로 시작할 수 있어요!', { duration: 3600 });
}

// ===== JSON 백업 내보내기 / 안전 검증 복원 =====
function buildBackupPayload() {
  const validIds = getValidScenarioIdSet();
  const opened = Array.from(new Set(getOpened()));
  const favorites = Array.from(new Set(getFavorites()));
  const rawCompleted = getStorage(STORAGE_KEYS.completed, []);
  const completed = Array.isArray(rawCompleted)
    ? Array.from(new Set(rawCompleted.filter(id => validIds.size === 0 || validIds.has(id))))
    : [];
  const swappedCount = Math.max(0, Math.floor(Number(getStorage(STORAGE_KEYS.swappedCount, 0)) || 0));
  const rawBadges = getStorage(STORAGE_KEYS.unlockedBadges, []);
  const unlockedBadges = Array.isArray(rawBadges)
    ? Array.from(new Set(rawBadges.filter(id => ALLOWED_BADGE_IDS.has(id))))
    : [];
  const reflectionMeta = getReflectionMetaMap();

  const reflections = {};
  const steps = {};
  try {
    const refPrefix = `${STORAGE_PREFIX}reflection_`;
    const stepPrefix = `${STORAGE_PREFIX}steps_`;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k.startsWith(refPrefix)) {
        const id = k.slice(refPrefix.length);
        const val = (localStorage.getItem(k) || '').trim().slice(0, MAX_REFLECTION_LEN);
        if (val && (validIds.size === 0 || validIds.has(id))) reflections[id] = val;
      } else if (k.startsWith(stepPrefix)) {
        const id = k.slice(stepPrefix.length);
        if (validIds.size > 0 && !validIds.has(id)) continue;
        const parsed = JSON.parse(localStorage.getItem(k) || '{}');
        const cleaned = {
          1: String(parsed?.[1] || '').slice(0, MAX_STEP_LEN),
          2: String(parsed?.[2] || '').slice(0, MAX_STEP_LEN),
          3: String(parsed?.[3] || '').slice(0, MAX_STEP_LEN),
        };
        if (cleaned[1].trim() || cleaned[2].trim() || cleaned[3].trim()) steps[id] = cleaned;
      }
    }
  } catch {}

  return {
    app: 'heart-connecting',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      opened,
      favorites,
      completed,
      swappedCount,
      unlockedBadges,
      reflectionMeta,
      reflections,
      steps,
    },
  };
}

function exportBackupJson() {
  if (memoryMode) {
    showToast('🔒 공용 기기(기록 안 함) 모드에서는 저장된 기록이 없어 백업할 수 없어요.');
    return;
  }
  if (currentScenario) {
    saveCurrentStepInput();
    persistReflectionNow(true);
  }
  const payload = buildBackupPayload();
  const jsonText = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `마음잇기_백업_${formatDateYmd().replace(/\./g, '')}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setSettingsOpen(false);
  showToast(`💾 백업 저장 완료! (본 상황 ${payload.data.opened.length}개 · 성찰 ${Object.keys(payload.data.reflections).length}개)`);
}

function importBackupJson(rawText) {
  if (memoryMode) {
    showToast('🔒 공용 기기 모드를 먼저 끈 뒤 백업 파일을 복원해 주세요.');
    return { ok: false, reason: 'memory_mode' };
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    showToast('⚠️ 손상되었거나 올바른 JSON 형식이 아닌 파일이에요. 기존 기록은 안전하게 유지됐어요.', { duration: 4200 });
    return { ok: false, reason: 'invalid_json' };
  }

  if (!parsed || typeof parsed !== 'object' || parsed.app !== 'heart-connecting' || !parsed.data || typeof parsed.data !== 'object') {
    showToast('⚠️ 마음잇기 AI 백업 파일이 아니에요. 기존 기록은 그대로 유지됐어요.', { duration: 4200 });
    return { ok: false, reason: 'wrong_app' };
  }

  const ver = Number(parsed.schemaVersion);
  if (!Number.isInteger(ver) || ver < 1) {
    showToast('⚠️ 백업 파일의 버전 정보가 올바르지 않아요. 기존 기록은 유지됐어요.', { duration: 4200 });
    return { ok: false, reason: 'invalid_version' };
  }
  if (ver > BACKUP_SCHEMA_VERSION) {
    showToast('⚠️ 더 최신 버전에서 만든 백업 파일이에요. 앱을 새로고침한 뒤 다시 시도해 주세요.', { duration: 4500 });
    return { ok: false, reason: 'unsupported_version' };
  }

  const validIds = getValidScenarioIdSet();
  const isValidId = id => typeof id === 'string' && (validIds.size === 0 || validIds.has(id));
  const d = parsed.data;

  const opened = Array.isArray(d.opened) ? Array.from(new Set(d.opened.filter(isValidId))) : [];
  const favorites = Array.isArray(d.favorites) ? Array.from(new Set(d.favorites.filter(isValidId))) : [];
  const completed = Array.isArray(d.completed) ? Array.from(new Set(d.completed.filter(isValidId))) : [];
  const unlockedBadges = Array.isArray(d.unlockedBadges)
    ? Array.from(new Set(d.unlockedBadges.filter(b => typeof b === 'string' && ALLOWED_BADGE_IDS.has(b))))
    : [];
  const swappedCount = Math.max(0, Math.min(99999, Math.floor(Number(d.swappedCount) || 0)));

  const reflections = {};
  if (d.reflections && typeof d.reflections === 'object' && !Array.isArray(d.reflections)) {
    for (const [id, val] of Object.entries(d.reflections)) {
      if (isValidId(id) && typeof val === 'string') {
        const clean = val.trim().slice(0, MAX_REFLECTION_LEN);
        if (clean) reflections[id] = clean;
      }
    }
  }

  const reflectionMeta = {};
  if (d.reflectionMeta && typeof d.reflectionMeta === 'object' && !Array.isArray(d.reflectionMeta)) {
    for (const [id, val] of Object.entries(d.reflectionMeta)) {
      if (isValidId(id) && typeof val === 'string') {
        reflectionMeta[id] = val.trim().slice(0, 20);
      }
    }
  }

  const steps = {};
  if (d.steps && typeof d.steps === 'object' && !Array.isArray(d.steps)) {
    for (const [id, val] of Object.entries(d.steps)) {
      if (isValidId(id) && val && typeof val === 'object') {
        const cleaned = {
          1: typeof val[1] === 'string' ? val[1].slice(0, MAX_STEP_LEN) : '',
          2: typeof val[2] === 'string' ? val[2].slice(0, MAX_STEP_LEN) : '',
          3: typeof val[3] === 'string' ? val[3].slice(0, MAX_STEP_LEN) : '',
        };
        if (cleaned[1].trim() || cleaned[2].trim() || cleaned[3].trim()) steps[id] = cleaned;
      }
    }
  }

  // 원자적 적용: 실패 시 기존 기록 100% 롤백
  const prevSnapshot = snapshotProgressStorage();
  try {
    wipeProgressStorage();
    localStorage.setItem(STORAGE_KEYS.opened, JSON.stringify(opened));
    localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favorites));
    localStorage.setItem(STORAGE_KEYS.completed, JSON.stringify(completed));
    localStorage.setItem(STORAGE_KEYS.swappedCount, JSON.stringify(swappedCount));
    localStorage.setItem(STORAGE_KEYS.unlockedBadges, JSON.stringify(unlockedBadges));
    localStorage.setItem(STORAGE_KEYS.reflectionMeta, JSON.stringify(reflectionMeta));
    for (const [id, text] of Object.entries(reflections)) {
      localStorage.setItem(getReflectionKey(id), text);
    }
    for (const [id, obj] of Object.entries(steps)) {
      localStorage.setItem(getStepsKey(id), JSON.stringify(obj));
    }
  } catch (err) {
    // 롤백
    wipeProgressStorage();
    try {
      for (const [k, v] of Object.entries(prevSnapshot)) {
        if (v !== null) localStorage.setItem(k, v);
      }
    } catch {}
    reportStorageError(err);
    showToast('⚠️ 복원 중 저장 공간 오류가 발생해 기존 기록으로 안전하게 되돌렸어요.', { duration: 4500 });
    return { ok: false, reason: 'storage_error' };
  }

  if (currentScenario) {
    const savedRef = localStorage.getItem(getReflectionKey(currentScenario.id)) || '';
    const refEl = document.getElementById('reflection');
    if (refEl) refEl.value = savedRef;
    updateCharCounter('reflection-counter', savedRef.length, MAX_REFLECTION_LEN);
    initPracticeSteps(currentScenario.id);
    updateFavButton();
  }

  renderDashboard(false);
  refreshCurrentList();
  setSettingsOpen(false);
  showToast(`📂 기록 복원 완료! 본 상황 ${opened.length}개 · 성찰 ${Object.keys(reflections).length}개 · 저장 ${favorites.length}개`, { duration: 4000 });
  return { ok: true, opened: opened.length, reflections: Object.keys(reflections).length, favorites: favorites.length };
}

// ===== 이벤트 바인딩 =====
document.getElementById('toast-action-btn')?.addEventListener('click', () => {
  const fn = toastActionHandler;
  toastActionHandler = null;
  clearTimeout(toastTimer);
  document.getElementById('toast')?.classList.add('hidden');
  if (typeof fn === 'function') fn();
});

document.getElementById('next-student-btn')?.addEventListener('click', switchToNextStudent);
document.getElementById('banner-next-student-btn')?.addEventListener('click', switchToNextStudent);

document.getElementById('export-backup-btn')?.addEventListener('click', exportBackupJson);
document.getElementById('import-backup-btn')?.addEventListener('click', () => {
  if (memoryMode) {
    showToast('🔒 공용 기기 모드를 먼저 끈 뒤 백업 파일을 복원해 주세요.');
    return;
  }
  const input = document.getElementById('import-backup-file');
  if (input) {
    input.value = '';
    input.click();
  }
});
document.getElementById('import-backup-file')?.addEventListener('change', e => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) {
    showToast('⚠️ 백업 파일 크기가 너무 커요(최대 2MB). 올바른 파일인지 확인해 주세요.');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => importBackupJson(String(reader.result || ''));
  reader.onerror = () => showToast('⚠️ 파일을 읽지 못했어요. 다시 시도해 주세요.');
  reader.readAsText(file, 'utf-8');
});

document.getElementById('back-btn')?.addEventListener('click', () => showIntro(false));

document.getElementById('fav-btn')?.addEventListener('click', () => {
  if (currentScenario) toggleFavorite(currentScenario.id);
});

document.getElementById('swap-role-btn')?.addEventListener('click', doRoleSwap);
document.getElementById('inline-swap-btn')?.addEventListener('click', doRoleSwap);

document.getElementById('share-link-btn')?.addEventListener('click', async () => {
  if (!currentScenario) return;
  const shareUrl = `${location.origin}${location.pathname}#scenario=${encodeURIComponent(currentScenario.id)}`;
  try {
    await navigator.clipboard.writeText(shareUrl);
    showToast('🔗 이 상황의 링크를 복사했어요!');
  } catch {
    showToast('링크 복사에 실패했어요. 주소창 링크를 복사해 주세요.');
  }
});

document.getElementById('board-mode-btn')?.addEventListener('click', () => toggleBoardMode());

document.getElementById('toggle-kind-btn')?.addEventListener('click', () => {
  kindHidden = !kindHidden;
  updateCompareCover();
});

document.getElementById('compare-kind-cover')?.addEventListener('click', () => {
  kindHidden = false;
  updateCompareCover();
});

document.getElementById('tts-situation-btn')?.addEventListener('click', () => {
  if (!currentScenario) return;
  speakText(`${currentScenario.title}. ${currentScenario.situation}`, 'situation');
});

document.getElementById('tts-scripts-btn')?.addEventListener('click', () => {
  if (!currentScenario) return;
  let scripts = currentScenario.scripts || [];
  if (roleSwapped && scripts.length >= 2) scripts = [scripts[1], scripts[0]];
  const spoken = scripts.map(s => `${s.role}. ${(s.lines || []).join(' ')}`).join(' ');
  speakText(spoken, 'scripts');
});

document.getElementById('copy-dialogue-btn')?.addEventListener('click', async () => {
  const text = buildDialogueSummaryText();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showToast('💬 내가 만든 대화를 복사했어요.');
  } catch {
    showToast('복사에 실패했어요. 직접 선택해 복사해 주세요.');
  }
});

document.getElementById('apply-to-reflection-btn')?.addEventListener('click', () => {
  saveCurrentStepInput();
  const summary = buildDialogueSummaryText();
  if (!summary) return;
  const refEl = document.getElementById('reflection');
  if (!refEl) return;
  const existing = refEl.value.trim();
  if (existing.includes(summary)) {
    if (guidedMode && !boardMode) setWizardStep(4);
    refEl.focus();
    showToast('이미 마무리 성찰 칸에 옮겨져 있어요.');
    return;
  }
  const combined = existing ? `${existing}\n\n${summary}` : summary;
  refEl.value = combined.slice(0, MAX_REFLECTION_LEN);
  persistReflectionNow(true);
  if (guidedMode && !boardMode) setWizardStep(4);
  refEl.focus();
  showToast('📝 3단계 대화를 마무리 성찰 칸에 옮겨 적었어요.');
});

document.getElementById('reflection')?.addEventListener('input', e => {
  const clipped = e.target.value.slice(0, MAX_REFLECTION_LEN);
  if (e.target.value !== clipped) e.target.value = clipped;
  updateCharCounter('reflection-counter', clipped.length, MAX_REFLECTION_LEN);
  syncPrintReflection(clipped);
  updateJumpNavCompletion();
  if (memoryMode) {
    setAutosaveStatus('🔒 공용 기기 모드', false);
    return;
  }
  setAutosaveStatus('저장 중...', false);
  clearTimeout(reflectionAutosaveTimer);
  reflectionAutosaveTimer = setTimeout(() => {
    persistReflectionNow(true);
  }, 400);
});

document.getElementById('save-reflection')?.addEventListener('click', () => {
  if (!currentScenario) return;
  if (memoryMode) {
    showToast('🔒 공용 기기(기록 안 함) 모드에서는 저장되지 않아요.');
    return;
  }
  const refEl = document.getElementById('reflection');
  const text = (refEl?.value || '').trim();
  if (!text) {
    showToast('성찰 내용을 먼저 조금 적어 보거나 위 버튼을 눌러 보세요!');
    refEl?.focus();
    return;
  }
  clearTimeout(reflectionAutosaveTimer);
  const ok = persistReflectionNow(false);
  if (!ok) return;
  const msgEl = document.getElementById('save-message');
  msgEl?.classList.remove('hidden');
  document.getElementById('encourage').textContent =
    encourageMessages[Math.floor(Math.random() * encourageMessages.length)];
  document.getElementById('encourage').classList.remove('hidden');
  celebrateSparkles();
  showToast('💖 성찰을 저장했어요!');
  clearTimeout(saveMessageTimer);
  saveMessageTimer = setTimeout(() => msgEl?.classList.add('hidden'), 2500);
});

document.getElementById('copy-reflection')?.addEventListener('click', async () => {
  const text = document.getElementById('reflection').value.trim();
  if (!text) {
    showToast('복사할 성찰 내용이 아직 없어요.');
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast('📋 성찰 내용을 복사했어요.');
  } catch {
    showToast('복사에 실패했어요. 직접 선택해 복사해 주세요.');
  }
});

document.getElementById('print-reflection')?.addEventListener('click', () => {
  saveCurrentStepInput();
  syncPrintSteps();
  syncPrintReflection(document.getElementById('reflection')?.value || '');
  window.print();
});

document.getElementById('next-in-cat-btn')?.addEventListener('click', goNextInSameCategory);
document.getElementById('next-random-btn')?.addEventListener('click', goRandomScenario);
document.getElementById('next-random-full-btn')?.addEventListener('click', goRandomScenario);

document.getElementById('copy-all-reflections-btn')?.addEventListener('click', async () => {
  const text = buildPortfolioPlainText();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showToast('📋 모든 성찰 기록을 복사했어요.');
  } catch {
    showToast('복사에 실패했어요.');
  }
});

document.getElementById('download-reflections-btn')?.addEventListener('click', () => {
  const text = buildPortfolioPlainText();
  if (!text) return;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `마음잇기_성찰모음_${formatDateYmd().replace(/\./g, '')}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('📥 성찰 모음 파일을 저장했어요.');
});

document.getElementById('print-portfolio-btn')?.addEventListener('click', printPortfolio);

document.getElementById('random-btn')?.addEventListener('click', goRandomScenario);

document.getElementById('favorites-btn')?.addEventListener('click', () => {
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  displayLimit = 12;
  renderFavorites();
});

document.getElementById('reflections-btn')?.addEventListener('click', () => {
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  displayLimit = 12;
  renderReflections();
});

document.getElementById('teacher-tips-btn')?.addEventListener('click', () => openModal('teacher-modal'));
document.getElementById('close-modal')?.addEventListener('click', () => closeModal('teacher-modal'));

document.getElementById('reset-data-btn')?.addEventListener('click', () => openModal('reset-modal'));
document.getElementById('settings-reset-btn')?.addEventListener('click', () => openModal('reset-modal'));
document.getElementById('cancel-reset-btn')?.addEventListener('click', () => closeModal('reset-modal'));
document.getElementById('confirm-reset-btn')?.addEventListener('click', () => {
  closeModal('reset-modal');
  clearAllHeartConnectingData();
});

['teacher-modal', 'reset-modal', 'teacher-quickstart-modal'].forEach(modalId => {
  document.getElementById(modalId)?.addEventListener('click', e => {
    if (e.target.id === modalId) closeModal(modalId);
  });
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && settingsOpen) {
    setSettingsOpen(false);
    return;
  }

  if (openModalId) {
    if (e.key === 'Escape') {
      closeModal(openModalId);
      return;
    }
    if (e.key === 'Tab') {
      const modal = document.getElementById(openModalId);
      const focusables = modal ? getFocusableElements(modal) : [];
      if (focusables.length > 0) {
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
      return;
    }
  }

  if (boardMode && currentScenario && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
    const order = ['1', '2', '3', 'all'];
    const idx = order.indexOf(boardStep);
    if (e.key === 'ArrowRight' && idx < order.length - 1) {
      e.preventDefault();
      setBoardStep(order[idx + 1]);
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      setBoardStep(order[idx - 1]);
    }
  }
});

document.addEventListener('fullscreenchange', updateFullscreenBtnUI);

document.getElementById('teacher-mode')?.addEventListener('change', () => {
  updateModeUI();
  saveSettings();
});

document.getElementById('memory-mode')?.addEventListener('change', e => {
  memoryMode = e.target.checked;
  if (memoryMode) {
    clearTimeout(reflectionAutosaveTimer);
    clearTimeout(stepAutosaveTimer);
  }
  updateMemoryBanner();
  saveSettings();
  renderDashboard(false);
  if (showingReflections) renderReflections();
  if (currentScenario) setAutosaveStatus(memoryMode ? '🔒 공용 기기 모드' : '', false);
  showToast(memoryMode ? '🔒 공용 기기(기록 안 함) 모드를 켰어요.' : '✅ 이 기기에 연습 기록을 저장해요.');
});

document.getElementById('search-input')?.addEventListener('input', e => {
  const clipped = e.target.value.slice(0, MAX_SEARCH_LEN);
  if (e.target.value !== clipped) e.target.value = clipped;
  const nextQuery = clipped.trim();
  document.getElementById('search-clear-btn')?.classList.toggle('hidden', !nextQuery);
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    searchQuery = nextQuery;
    displayLimit = 12;
    refreshCurrentList();
  }, 100);
});

document.getElementById('search-clear-btn')?.addEventListener('click', () => {
  clearTimeout(searchDebounceTimer);
  const input = document.getElementById('search-input');
  if (input) {
    input.value = '';
    input.focus();
  }
  searchQuery = '';
  displayLimit = 12;
  document.getElementById('search-clear-btn')?.classList.add('hidden');
  refreshCurrentList();
});

document.getElementById('font-size-btn')?.addEventListener('click', () => {
  fontSizeLevel = (fontSizeLevel + 1) % 3;
  applyFontSize();
  saveSettings();
  showToast(`글자 크기: ${FONT_SIZE_LABELS[fontSizeLevel]}`);
});

document.getElementById('timer-toggle-btn')?.addEventListener('click', () => {
  if (!lessonPresetMinutes) return;
  if (lessonRemaining <= 0) {
    startLesson(lessonPresetMinutes);
    return;
  }
  lessonPaused = !lessonPaused;
  const btn = document.getElementById('timer-toggle-btn');
  if (btn) btn.textContent = lessonPaused ? '▶ 이어서' : '⏸ 일시정지';
});

document.getElementById('timer-reset-btn')?.addEventListener('click', () => {
  if (lessonPresetMinutes) startLesson(lessonPresetMinutes);
});

document.getElementById('timer-close-btn')?.addEventListener('click', () => {
  if (lessonTimer) clearInterval(lessonTimer);
  lessonTimer = null;
  document.body.classList.remove('has-timer');
  document.getElementById('floating-timer')?.classList.add('hidden');
});

document.getElementById('scroll-top-btn')?.addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

window.addEventListener('scroll', () => {
  const btn = document.getElementById('scroll-top-btn');
  if (btn) btn.classList.toggle('hidden', window.scrollY < 360);
}, { passive: true });

window.addEventListener('online', () => updateOnlineStatus(true));
window.addEventListener('offline', () => updateOnlineStatus(true));

window.addEventListener('beforeunload', () => {
  if (currentScenario && !memoryMode) {
    saveCurrentStepInput();
    const val = (document.getElementById('reflection')?.value || '').trim();
    if (val) persistReflectionNow(true);
  }
});

window.addEventListener('hashchange', handleHashRoute);

// 초기 실행
migrateLegacyStorage();
loadSettings();
setupFilters();
updateEmotionToggleUI();
updateOnlineStatus(false);
loadScenarios();
