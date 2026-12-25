// 마음잇기 AI — 메인 앱 오케스트레이션 (v9: 3분 챌린지 · SVG 마음 정원 · 주간 미션 · 2턴 분기 대화 · 학사 수업 꾸러미 · 룰렛 · A4 QR 포스터 · 짝꿍 2인 모드 · 학년 필터/1탭 사전 · 커스텀 팩 공유)
import {
  STORAGE_PREFIX,
  STORAGE_KEYS,
  GLOSSARY_TERMS,
  POST_MOOD_OPTIONS,
  MAX_REFLECTION_LEN,
  MAX_STEP_LEN,
  MAX_SEARCH_LEN,
  FONT_SIZE_LABELS,
  THEME_MODES,
  TTS_RATES,
  CATEGORY_ORDER,
  CATEGORY_REQUEST_CHIPS,
  EMOTION_CHIPS,
  stepPrompts,
  lessonPresets,
  encourageMessages,
  teacherTips,
  escapeHtml,
  formatDateYmd,
  formatPreview,
  highlightMatchHtml,
} from './js/constants.js';
import {
  setMemoryModeFlag,
  setStorageErrorHandler,
  isQuotaError,
  migrateLegacyStorage,
  getStorage,
  setStorage,
  setRawStorage,
  getReflectionKey,
  getStepsKey,
  snapshotProgressStorage,
  wipeProgressStorage,
  loadCustomScenarios,
  saveCustomScenarios,
  encodeCustomScenarioShare,
  decodeCustomScenarioShare,
} from './js/storage.js';
import { renderQrSvg } from './js/qr.js';
import { buildBackupPayload as buildBackupData, validateAndApplyBackup } from './js/backup.js';
import { buildBundleWorksheetsHtml } from './js/bundle-print.js';
import {
  isTtsSupported,
  initTts,
  getTtsState,
  stopSpeaking,
  speakText as ttsSpeakText,
  startRoleplayTurns,
  advanceRoleplayTurn,
} from './js/tts.js';
import {
  renderMindCardCanvas,
  downloadMindCardPng,
  renderChallengeCardCanvas,
  downloadChallengeCardPng,
} from './js/mind-card.js';
import {
  populateCustomScenarioForm,
  readCustomScenarioForm,
  snapshotSingleCustomScenario,
  restoreDeletedCustomScenario,
} from './js/custom-ui.js';
import {
  renderMindGarden,
  loadWeeklyMissionState,
  markWeeklyMissionDone,
} from './js/garden.js';
import {
  createChallengeSession,
  getChallengeTitle,
  loadChallengeStats,
  recordChallengeResult,
} from './js/challenge.js';
import { buildBranchSimulation } from './js/branch-sim.js';
import {
  SCHOOL_COURSES,
  resolveCourseScenarios,
  buildCourseLessonPlanText,
} from './js/courses.js';
import { spinScenarioRoulette } from './js/roulette.js';
import { buildClassroomPosterHtml } from './js/poster-print.js';
import { buildPairRoleplayState } from './js/pair-roleplay.js';
import { buildCustomPackPayload, importCustomPackJson } from './js/custom-pack.js';

let baseScenarios = [];
let customScenarios = [];
let scenarios = [];
let cachedValidIds = new Set();
let cachedValidIdsLen = -1;
let cachedAllOrder = null;
let cachedAllOrderLen = -1;

let currentScenario = null;
let currentFilter = 'all';
let currentEmotion = 'all';
let currentGradeFilter = 'all'; // all | 4~6학년 | 5~6학년
let currentStatusFilter = 'all'; // all | todo | done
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
let fontSizeLevel = 0; // 0..2
let themeIndex = 0; // 0: default, 1: dark, 2: contrast
let ttsRateIndex = 1; // 0: slow, 1: normal, 2: fast
let boardMode = false;
let boardStep = '1';
let kindHidden = false;
let savedIntroScrollY = 0;

// 처음 이용자 친화 & SEL 마음 변화 상태
let welcomeForceOpen = false;
let guidedMode = true;
let wizardStep = 1;
let quizSolved = false;
let checkinMood = null; // { icon, feeling }
let asmFeeling = '';
let asmPeer = '';
let asmRequest = '';
let activeMood = null;
let moodPickOffset = 0;
let settingsOpen = false;

// 커스텀 편집 · 삭제 Undo · 묶음 인쇄 상태
let editingCustomId = null;
let lastDeletedCustom = null;
let undoCustomDeleteTimer = null;
let bundleSelectedIds = new Set();

// v9 인터랙션 상태 (사전 · 챌린지 · 2턴 분기 · 수업 코스 · 룰렛 · 짝꿍 2인 모드)
let activeGlossaryTerm = '';
let challengeSession = null;
let lastChallengeResult = null;
let branchState = null;
let activeCourseId = null;
let rouletteController = null;
let rouletteSelectedScenario = null;
let pairRoleplayState = null;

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

let lastFocusedBeforeModal = null;
let openModalId = null;

const KO_COLLATOR = typeof Intl !== 'undefined' && Intl.Collator ? new Intl.Collator('ko') : null;

// ===== 공통 UI 유틸 =====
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
setStorageErrorHandler(reportStorageError);

function getValidScenarioIdSet() {
  if (cachedValidIdsLen !== scenarios.length) {
    cachedValidIds = new Set(scenarios.map(s => s.id));
    cachedValidIdsLen = scenarios.length;
  }
  return cachedValidIds;
}

function buildSearchBlob(s) {
  return [
    s.title || '',
    s.situation || '',
    s.category || '',
    s.teaching?.emotion || '',
    s.isCustom ? '우리 반 커스텀' : '',
    ...(Array.isArray(s.keywords) ? s.keywords : []),
  ].join(' ').toLowerCase();
}

function rebuildScenarios(reloadCustom = true) {
  if (reloadCustom) {
    customScenarios = loadCustomScenarios();
  }
  scenarios = [...customScenarios, ...baseScenarios];
  for (let i = 0; i < scenarios.length; i++) {
    scenarios[i]._searchBlob = buildSearchBlob(scenarios[i]);
  }
  cachedValidIdsLen = -1;
  cachedAllOrder = null;
  cachedAllOrderLen = -1;
  getValidScenarioIdSet();
  updateCustomTabUI();
}

function updateCustomTabUI() {
  const btn = document.getElementById('custom-cat-btn');
  const badge = document.getElementById('custom-count-badge');
  if (badge) badge.textContent = String(customScenarios.length);
  if (btn) btn.classList.toggle('hidden', customScenarios.length === 0);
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

// ===== 설정 팝오버 · 테마 · 글자 크기 · TTS =====
function setSettingsOpen(open) {
  settingsOpen = Boolean(open);
  const pop = document.getElementById('settings-popover');
  const btn = document.getElementById('settings-btn');
  if (pop) pop.classList.toggle('hidden', !settingsOpen);
  if (btn) btn.setAttribute('aria-expanded', settingsOpen ? 'true' : 'false');
}

function applyFontSize() {
  document.body.classList.remove('large-font', 'xlarge-font');
  if (fontSizeLevel === 1) document.body.classList.add('large-font');
  else if (fontSizeLevel === 2) document.body.classList.add('xlarge-font');
  const btn = document.getElementById('font-size-btn');
  if (btn) btn.textContent = FONT_SIZE_LABELS[fontSizeLevel];
}

function applyThemeMode() {
  const mode = THEME_MODES[themeIndex] || THEME_MODES[0];
  document.body.classList.remove('theme-dark', 'theme-contrast');
  if (mode.id === 'dark') document.body.classList.add('theme-dark');
  else if (mode.id === 'contrast') document.body.classList.add('theme-contrast');
  const btn = document.getElementById('theme-mode-btn');
  if (btn) btn.textContent = mode.label;
}

function applyTtsRateUI() {
  const preset = TTS_RATES[ttsRateIndex] || TTS_RATES[1];
  const btn = document.getElementById('tts-rate-btn');
  if (btn) btn.textContent = preset.label;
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
      if (baseScenarios.length === 0) loadScenarios();
    }
  }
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
    setMemoryModeFlag(memoryMode);
  }
  if (typeof settings.fontSizeLevel === 'number') {
    fontSizeLevel = Math.max(0, Math.min(2, settings.fontSizeLevel));
  }
  if (typeof settings.themeIndex === 'number') {
    themeIndex = Math.max(0, Math.min(THEME_MODES.length - 1, settings.themeIndex));
  }
  if (typeof settings.ttsRateIndex === 'number') {
    ttsRateIndex = Math.max(0, Math.min(TTS_RATES.length - 1, settings.ttsRateIndex));
  }
  if (typeof settings.guidedMode === 'boolean') {
    guidedMode = settings.guidedMode;
  }
  applyFontSize();
  applyThemeMode();
  applyTtsRateUI();
  updateMemoryBanner();
}

function saveSettings() {
  const teacherEl = document.getElementById('teacher-mode');
  setStorage(STORAGE_KEYS.settings, {
    teacherMode: Boolean(teacherEl?.checked),
    memoryMode,
    fontSizeLevel,
    themeIndex,
    ttsRateIndex,
    guidedMode,
  });
}

// ===== 음성 읽어주기 (TTS) & 1인 번갈아 역할극 =====
function updateTtsButtons() {
  const { activeTarget, activeBubbleIndex, roleplayActive, roleplayTurnIdx, roleplayTotal, currentTurn } = getTtsState();
  const sitBtn = document.getElementById('tts-situation-btn');
  const scrBtn = document.getElementById('tts-scripts-btn');
  const rpBtn = document.getElementById('roleplay-turn-btn');
  const banner = document.getElementById('roleplay-turn-banner');
  const bannerText = document.getElementById('roleplay-turn-text');
  const nextBtn = document.getElementById('roleplay-next-btn');
  const supported = isTtsSupported();

  if (sitBtn) {
    sitBtn.classList.toggle('hidden', !supported);
    sitBtn.classList.toggle('speaking', activeTarget === 'situation');
    sitBtn.textContent = activeTarget === 'situation' ? '⏹ 멈추기' : '🔊 상황 듣기';
  }
  if (scrBtn) {
    scrBtn.classList.toggle('hidden', !supported);
    scrBtn.classList.toggle('speaking', activeTarget === 'scripts');
    scrBtn.textContent = activeTarget === 'scripts' ? '⏹ 멈추기' : '🔊 대화 듣기';
  }
  if (rpBtn) {
    rpBtn.classList.toggle('speaking', roleplayActive);
    rpBtn.textContent = roleplayActive ? '⏹ 역할극 종료' : '🎭 번갈아 말하기';
  }

  document.querySelectorAll('#scripts .script-bubble').forEach((el, idx) => {
    const isNow = activeBubbleIndex === idx;
    el.classList.toggle('is-speaking', isNow);
    const bBtn = el.querySelector('.bubble-tts-btn');
    if (bBtn) bBtn.textContent = (activeTarget === `bubble_${idx}` && isNow) ? '⏹' : '🔊';
  });

  if (banner && bannerText) {
    if (roleplayActive && currentTurn) {
      banner.classList.remove('hidden');
      const stepLabel = `(${roleplayTurnIdx + 1}/${roleplayTotal})`;
      bannerText.textContent = currentTurn.isMine
        ? `🎤 ${stepLabel} 내 차례(${currentTurn.role})! 강조된 말풍선을 소리 내어 말해 본 뒤 다음을 눌러 보세요.`
        : `👂 ${stepLabel} ${currentTurn.role} 차례예요. 잘 듣고 다음을 눌러 내 차례로 이어가요.`;
      if (nextBtn) {
        nextBtn.textContent = roleplayTurnIdx + 1 >= roleplayTotal ? '🎉 역할극 마치기' : '다음 대사 ▶';
      }
    } else {
      banner.classList.add('hidden');
    }
  }
}

initTts(updateTtsButtons);

function speakText(text, target, options = {}) {
  ttsSpeakText(text, target, ttsRateIndex, {
    ...options,
    onUnsupported: () => showToast('이 브라우저에서는 음성 읽어주기를 지원하지 않아요.'),
    onError: () => showToast('음성을 재생하지 못했어요.'),
  });
}

function buildRoleplayTurns() {
  if (!currentScenario) return [];
  let scripts = currentScenario.scripts || [];
  if (roleSwapped && scripts.length >= 2) scripts = [scripts[1], scripts[0]];
  return scripts.map((sc, idx) => ({
    index: idx,
    role: sc.role || (idx === 0 ? '나' : '친구'),
    text: (sc.lines || []).join(' '),
    isMine: idx === 0,
  }));
}

function toggleRoleplayTurnMode() {
  const { roleplayActive } = getTtsState();
  if (roleplayActive) {
    stopSpeaking(false);
    showToast('🎭 번갈아 말하기 연습을 마쳤어요.');
    return;
  }
  const turns = buildRoleplayTurns();
  if (turns.length === 0) return;
  startRoleplayTurns(turns, ttsRateIndex);
  document.getElementById('scripts')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function handleRoleplayNext() {
  const res = advanceRoleplayTurn(ttsRateIndex);
  if (res.finished) {
    celebrateSparkles();
    showToast('🎉 역할극 한 편을 끝까지 소리 내어 연습했어요!');
    completeWeeklyMission('pair_or_turn');
  }
}

// ===== 모달 접근성 =====
function getFocusableElements(container) {
  return [...container.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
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
  if (id === 'roulette-modal' && rouletteController) {
    rouletteController.cancel();
    rouletteController = null;
  }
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

// ===== 진행 데이터 조회 =====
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

function isTrackableId(id, validIds) {
  return validIds.size === 0 || validIds.has(id) || (typeof id === 'string' && id.startsWith('custom_s_'));
}

function getOpened() {
  const validIds = getValidScenarioIdSet();
  const list = getStorage(STORAGE_KEYS.opened, []);
  return Array.isArray(list) ? list.filter(id => isTrackableId(id, validIds)) : [];
}

function markOpened(id) {
  if (!id) return;
  const opened = getOpened();
  if (!opened.includes(id)) {
    opened.push(id);
    setStorage(STORAGE_KEYS.opened, opened);
  }
}

function getCompleted() {
  const validIds = getValidScenarioIdSet();
  const list = getStorage(STORAGE_KEYS.completed, []);
  return Array.isArray(list) ? list.filter(id => isTrackableId(id, validIds)) : [];
}

function markCompleted(id) {
  if (!id) return;
  const list = getCompleted();
  if (!list.includes(id)) {
    list.push(id);
    setStorage(STORAGE_KEYS.completed, list);
  }
}

function getFavorites() {
  const validIds = getValidScenarioIdSet();
  const list = getStorage(STORAGE_KEYS.favorites, []);
  return Array.isArray(list) ? list.filter(id => isTrackableId(id, validIds)) : [];
}

function toggleFavorite(id) {
  if (!id) return;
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
  btn.setAttribute('aria-pressed', isFav ? 'true' : 'false');
}

function setLastScenarioId(id) {
  if (memoryMode || !id) return;
  setRawStorage(STORAGE_KEYS.lastScenario, String(id));
}

function getLastScenarioId() {
  if (memoryMode) return '';
  try { return localStorage.getItem(STORAGE_KEYS.lastScenario) || ''; } catch { return ''; }
}

function renderResumeBanner() {
  const banner = document.getElementById('resume-banner');
  const titleEl = document.getElementById('resume-banner-title');
  if (!banner || !titleEl) return;
  const lastId = getLastScenarioId();
  const completedSet = new Set(getCompleted());
  const target = lastId && !completedSet.has(lastId) ? scenarios.find(s => s.id === lastId) : null;
  if (!target || memoryMode) {
    banner.classList.add('hidden');
    return;
  }
  titleEl.textContent = `[${target.category}] ${target.title}`;
  banner.dataset.scenarioId = target.id;
  banner.classList.remove('hidden');
}

function getMoodShiftMap() {
  const raw = getStorage(STORAGE_KEYS.moodShift, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

function renderPostMoodUI() {
  const summaryEl = document.getElementById('post-mood-summary');
  const saved = currentScenario ? getMoodShiftMap()[currentScenario.id] : null;
  document.querySelectorAll('.post-mood-btn').forEach(btn => {
    const active = Boolean(saved && saved.after === btn.dataset.postMood);
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  if (!summaryEl) return;
  if (saved && saved.label) {
    summaryEl.textContent = saved.before
      ? `${saved.before} → ${saved.label}! 내 마음을 잘 돌봤어요 💖`
      : `${saved.label}! 멋진 성장이에요 💖`;
    summaryEl.classList.remove('hidden');
  } else {
    summaryEl.textContent = '';
    summaryEl.classList.add('hidden');
  }
}

function savePostMoodSelection(moodId) {
  if (!currentScenario) return;
  const opt = POST_MOOD_OPTIONS.find(o => o.id === moodId);
  if (!opt) return;
  const beforeLabel = checkinMood ? `${checkinMood.icon} ${checkinMood.feeling}` : '';
  const entry = {
    before: beforeLabel,
    after: opt.id,
    label: `${opt.icon} ${opt.label}`,
    date: formatDateYmd(),
  };
  if (!memoryMode) {
    const map = getMoodShiftMap();
    map[currentScenario.id] = entry;
    setStorage(STORAGE_KEYS.moodShift, map);
  }
  document.querySelectorAll('.post-mood-btn').forEach(btn => {
    const active = btn.dataset.postMood === opt.id;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  const summaryEl = document.getElementById('post-mood-summary');
  if (summaryEl) {
    summaryEl.textContent = beforeLabel
      ? `${beforeLabel} → ${entry.label}! 내 마음을 잘 돌봤어요 💖`
      : `${entry.label}! 멋진 성장이에요 💖`;
    summaryEl.classList.remove('hidden');
  }
  showToast(`🌈 마음 변화를 기록했어요: ${opt.icon} ${opt.label}`);
}

function buildMindCardPayload() {
  if (!currentScenario) return null;
  saveCurrentStepInput();
  const iMessage = [stepInputs[1], stepInputs[2], stepInputs[3]].map(v => (v || '').trim()).filter(Boolean).join(' ')
    || currentScenario.compare?.kind
    || '';
  const reflection = (document.getElementById('reflection')?.value || '').trim();
  const savedMood = getMoodShiftMap()[currentScenario.id];
  const moodBefore = savedMood?.before || (checkinMood ? `${checkinMood.icon} ${checkinMood.feeling}` : '');
  const moodAfter = savedMood?.label || '';
  return {
    category: currentScenario.category,
    title: currentScenario.title,
    date: formatDateYmd(),
    iMessage,
    reflection,
    moodBefore,
    moodAfter,
  };
}

async function handleDownloadMindCard() {
  const payload = buildMindCardPayload();
  if (!payload) return;
  const res = await downloadMindCardPng(payload);
  if (res.ok) {
    showToast('🖼️ 오늘의 마음 카드 PNG 이미지를 저장했어요!');
    completeWeeklyMission('reflection_or_card');
  } else {
    showToast('⚠️ 이미지 저장에 실패했어요. 인쇄 기능을 이용해 주세요.');
  }
}

function renderMindGardenAndMissions(opened, completed) {
  const svgWrap = document.getElementById('mind-garden-svg-wrap');
  const capEl = document.getElementById('mind-garden-caption');
  if (svgWrap && capEl) {
    const garden = renderMindGarden(scenarios, opened, completed);
    svgWrap.innerHTML = garden.svg;
    capEl.textContent = garden.caption;
  }

  const missionBox = document.getElementById('weekly-mission-box');
  const missionList = document.getElementById('weekly-mission-list');
  const missionCount = document.getElementById('weekly-mission-count');
  if (!missionBox || !missionList) return;

  if (memoryMode) {
    missionBox.classList.add('hidden');
    return;
  }
  missionBox.classList.remove('hidden');
  const state = loadWeeklyMissionState();
  const doneSet = new Set(state.done);
  if (missionCount) {
    missionCount.textContent = doneSet.size >= state.missions.length
      ? `🎉 ${doneSet.size} / ${state.missions.length} 완료!`
      : `${doneSet.size} / ${state.missions.length}`;
  }
  missionList.innerHTML = state.missions.map(m => {
    const isDone = doneSet.has(m.id);
    return `<div class="weekly-mission-chip ${isDone ? 'is-done' : ''}" data-mission-id="${escapeHtml(m.id)}">
      <span aria-hidden="true">${isDone ? '✅' : m.icon}</span>
      <span>${escapeHtml(m.label)}</span>
    </div>`;
  }).join('');
}

function completeWeeklyMission(missionId) {
  if (memoryMode) return;
  const res = markWeeklyMissionDone(missionId);
  if (!res.newlyCompleted) return;
  renderMindGardenAndMissions(getOpened(), getCompleted());
  celebrateSparkles();
  if (res.allCleared) {
    showToast('🎉 이번 주 마음 미션 3칸을 모두 완료했어요! 정말 대단해요!', { duration: 4000 });
  } else if (res.mission) {
    showToast(`🗓️ 이번 주 미션 달성! [${res.mission.icon} ${res.mission.label}]`, { duration: 3400 });
  }
}

// ===== 대시보드 · 성취 배지 · 웰컴 카드 =====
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
  renderResumeBanner();
}

function computeBadges(openedIds, completedIds, reflectionCount, stepsCount) {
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
    { id: 'completed_3', icon: '🏅', label: '3개 완주', unlocked: completedIds.length >= 3 },
    { id: 'completed_10', icon: '👑', label: '10개 완주', unlocked: completedIds.length >= 10 },
    { id: 'explorer', icon: '🌟', label: '공감 탐험가', unlocked: openedIds.length >= 5 },
    { id: 'all_cats', icon: '🏆', label: '7개 영역 정복', unlocked: categoriesCovered >= CATEGORY_ORDER.length },
  ];
}

function renderAchievements(openedIds, completedIds, reflectionCount, stepsCount, celebrateNew = false) {
  const el = document.getElementById('achievement');
  if (!el) return;
  if (memoryMode) {
    el.classList.add('hidden');
    return;
  }

  const badges = computeBadges(openedIds, completedIds, reflectionCount, stepsCount);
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
  const completed = getCompleted();
  const reflectionCount = getAllReflectionIds().length;
  const stepsCount = getAllPracticedStepsCount();
  const favs = getFavorites().length;
  const total = scenarios.length;

  const statsEl = document.getElementById('stats');
  if (statsEl) {
    const modeSuffix = memoryMode ? ' · 기록 안 함' : '';
    statsEl.textContent = `완료 ${completed.length}/${total}개 · 본 상황 ${opened.length}개 · 성찰 ${reflectionCount}개 · 저장 ${favs}개${modeSuffix}`;
  }

  const favBadge = document.getElementById('fav-count-badge');
  const refBadge = document.getElementById('ref-count-badge');
  if (favBadge) favBadge.textContent = String(favs);
  if (refBadge) refBadge.textContent = String(reflectionCount);

  const hasAnySaved = !memoryMode && (opened.length > 0 || completed.length > 0 || reflectionCount > 0 || favs > 0 || stepsCount > 0 || customScenarios.length > 0);
  document.getElementById('reset-data-btn')?.classList.toggle('hidden', !hasAnySaved);
  document.getElementById('settings-reset-row')?.classList.toggle('hidden', !hasAnySaved);

  const fillEl = document.getElementById('overall-progress-fill');
  if (fillEl) {
    const metric = completed.length > 0 ? completed.length : opened.length;
    const pct = total > 0 ? Math.min(100, Math.round((metric / total) * 100)) : 0;
    fillEl.style.width = `${pct}%`;
  }

  renderAchievements(opened, completed, reflectionCount, stepsCount, celebrateNew);
  renderMindGardenAndMissions(opened, completed);
  updateHomeExperience();
}

// ===== 1탭 기분 추천기 & 오늘의 추천 =====
function renderMoodPicks() {
  const picksBox = document.getElementById('mood-picks');
  const titleEl = document.getElementById('mood-picks-title');
  const listEl = document.getElementById('mood-picks-list');
  if (!picksBox || !listEl || !activeMood) return;

  let pool = activeMood.type === 'category'
    ? scenarios.filter(s => s.category === activeMood.value)
    : scenarios.filter(s => s.teaching?.emotion === activeMood.value);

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

function getTodayRecommendedScenario() {
  if (scenarios.length === 0) return null;
  const recommended = baseScenarios.filter(s => s.teaching?.recommended);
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

// ===== 목록 정렬 · 검색 · 필터 · 렌더링 =====
function orderForAllView(items) {
  const custom = items.filter(s => s.isCustom);
  const recommended = items.filter(s => !s.isCustom && s.teaching?.recommended);
  const regular = items.filter(s => !s.isCustom && !s.teaching?.recommended);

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

  return [...custom, ...interleave(recommended), ...interleave(regular)];
}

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

function filterByGrade(items) {
  if (currentGradeFilter === 'all') return items;
  return items.filter(s => s.teaching?.grade === currentGradeFilter);
}

function filterByStatus(items) {
  if (currentStatusFilter === 'all') return items;
  const completedSet = new Set(getCompleted());
  if (currentStatusFilter === 'done') return items.filter(s => completedSet.has(s.id));
  if (currentStatusFilter === 'todo') return items.filter(s => !completedSet.has(s.id));
  return items;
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
    const completedSet = new Set(getCompleted());
    const openedSet = new Set(getOpened());
    const rank = (id) => (completedSet.has(id) ? 2 : (openedSet.has(id) ? 1 : 0));
    copy.sort((a, b) => rank(a.id) - rank(b.id));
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
    || currentGradeFilter !== 'all'
    || currentStatusFilter !== 'all'
    || currentSort !== 'recommended'
    || Boolean(searchQuery)
    || showingFavorites
    || showingReflections;
}

function syncTabSelection(selector, isMatchFn) {
  document.querySelectorAll(selector).forEach(btn => {
    const active = Boolean(isMatchFn(btn));
    btn.classList.toggle('active', active);
    if (btn.getAttribute('role') === 'tab') {
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }
  });
}

function updateStatusFilterUI() {
  document.querySelectorAll('.status-filter-btn').forEach(btn => {
    const active = btn.dataset.status === currentStatusFilter;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function resetAllFilters() {
  clearTimeout(searchDebounceTimer);
  currentFilter = 'all';
  currentEmotion = 'all';
  currentGradeFilter = 'all';
  currentStatusFilter = 'all';
  currentSort = 'recommended';
  showingFavorites = false;
  showingReflections = false;
  searchQuery = '';
  displayLimit = 12;

  const searchEl = document.getElementById('search-input');
  if (searchEl) searchEl.value = '';
  document.getElementById('search-clear-btn')?.classList.add('hidden');

  const gradeEl = document.getElementById('grade-select');
  if (gradeEl) gradeEl.value = 'all';

  const sortEl = document.getElementById('sort-select');
  if (sortEl) sortEl.value = 'recommended';

  syncTabSelection('.filter-btn', b => b.dataset.category === 'all');
  syncTabSelection('.emotion-filter-btn', b => b.dataset.emotion === 'all');
  updateStatusFilterUI();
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
  const favBtn = document.getElementById('favorites-btn');
  const refBtn = document.getElementById('reflections-btn');
  if (favBtn) {
    favBtn.classList.toggle('active', showingFavorites);
    favBtn.setAttribute('aria-pressed', showingFavorites ? 'true' : 'false');
  }
  if (refBtn) {
    refBtn.classList.toggle('active', showingReflections);
    refBtn.setAttribute('aria-pressed', showingReflections ? 'true' : 'false');
  }
}

function renderProgressInfo(filtered, label) {
  const el = document.getElementById('progress-info');
  if (!el) return;
  const completedSet = new Set(getCompleted());
  const openedSet = new Set(getOpened());
  const completedInView = filtered.filter(s => completedSet.has(s.id)).length;
  const practicedInView = filtered.filter(s => openedSet.has(s.id)).length;
  const total = filtered.length;
  const pct = total > 0 ? Math.round(((completedInView || practicedInView) / total) * 100) : 0;

  const emotionSuffix = currentEmotion !== 'all' ? ` · #${currentEmotion}` : '';
  const gradeSuffix = currentGradeFilter !== 'all' ? ` · ${currentGradeFilter}` : '';
  const metaSuffix = `${emotionSuffix}${gradeSuffix}`;
  const resetBtnHtml = hasActiveFilters()
    ? '<button type="button" id="progress-reset-btn" class="progress-reset-btn">🔄 조건 초기화</button>'
    : '';

  if (searchQuery) {
    el.innerHTML = `
      <div class="progress-info-row">
        <span>“<strong>${escapeHtml(searchQuery)}</strong>”${escapeHtml(metaSuffix)} 검색 결과 <strong>${total}개</strong></span>
        ${resetBtnHtml}
      </div>
    `;
  } else {
    el.innerHTML = `
      <div class="progress-info-row">
        <span><strong>${escapeHtml(label)}${escapeHtml(metaSuffix)}</strong> · 총 ${total}개 중 ${completedInView}개 완료 · ${practicedInView}개 연습함 (${pct}%)</span>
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
  const completedSet = new Set(getCompleted());
  const reflectionSet = new Set(getAllReflectionIds());
  const metaMap = includeReflectionPreview ? getReflectionMetaMap() : {};
  const limited = items.slice(0, displayLimit);

  const cardsHtml = limited.map(s => {
    const isCompleted = completedSet.has(s.id);
    const isOpened = openedSet.has(s.id);
    const hasRef = reflectionSet.has(s.id);
    const emotion = s.teaching?.emotion
      ? `<span class="emotion-badge">#${escapeHtml(s.teaching.emotion)}</span>`
      : '';
    const customTag = s.isCustom ? '<span class="custom-badge">✨ 우리 반</span>' : '';

    let statusBadge = '';
    if (isCompleted && hasRef) statusBadge = '<span class="done-badge">🏆 완료·성찰</span>';
    else if (isCompleted) statusBadge = '<span class="completed-badge">✅ 연습 완료</span>';
    else if (hasRef) statusBadge = '<span class="done-badge">성찰 완료</span>';
    else if (isOpened) statusBadge = '<span class="seen-badge">연습함</span>';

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
          ${customTag}
          ${emotion}
          ${statusBadge}
        </div>
        <div class="item-title">${highlightMatchHtml(s.title, searchQuery)}${s.teaching?.recommended ? ' ⭐' : ''}</div>
        <div class="item-preview">${highlightMatchHtml(formatPreview(s.situation, 76), searchQuery)}</div>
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

function triggerPortfolioPrintHtml(html) {
  const container = document.getElementById('print-portfolio');
  if (!container) return;
  container.innerHTML = html;
  document.body.classList.add('printing-portfolio');
  const cleanup = () => {
    document.body.classList.remove('printing-portfolio');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  setTimeout(cleanup, 1500);
}

function printPortfolio() {
  const entries = buildPortfolioEntries();
  if (entries.length === 0) {
    showToast('인쇄할 성찰 기록이 아직 없어요.');
    return;
  }
  const html = `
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
  triggerPortfolioPrintHtml(html);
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
  } else if (category === 'custom') {
    filtered = scenarios.filter(s => s.isCustom);
    label = '우리 반 상황 ✨';
  } else {
    filtered = scenarios.filter(s => s.category === category);
    label = category;
  }

  filtered = filterByEmotion(filtered);
  filtered = filterByGrade(filtered);
  filtered = filterByStatus(filtered);
  filtered = filterBySearch(filtered);
  filtered = applySorting(filtered);
  renderProgressInfo(filtered, label);
  document.getElementById('list-title').textContent = searchQuery
    ? `“${searchQuery}” 검색 결과`
    : (category === 'recommended' ? '추천 상황 모아보기 ⭐' : (category === 'custom' ? '✨ 우리 반이 만든 상황' : '상황 선택하기'));

  if (filtered.length === 0) {
    renderEmptyListState(container, '조건에 맞는 상황이 아직 없어요. 검색어나 감정·학년·상태 필터를 초기화해 볼까요? 😊', true);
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
  filtered = filterByGrade(filtered);
  filtered = filterByStatus(filtered);
  filtered = filterBySearch(filtered);
  filtered = applySorting(filtered);
  const container = document.getElementById('scenario-list');
  document.getElementById('list-title').textContent = '내가 저장한 상황';
  renderProgressInfo(filtered, '즐겨찾기');
  if (filtered.length === 0) {
    const msg = favs.size === 0
      ? '아직 저장한 상황이 없어요. 마음에 드는 상황에서 ☆ 저장을 눌러 보세요!'
      : '저장한 상황 중 현재 검색·필터 조건에 맞는 항목이 없어요.';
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
  items = filterByGrade(items);
  items = filterByStatus(items);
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
    baseScenarios = data.scenarios;
    rebuildScenarios(true);
    if (listEl) listEl.setAttribute('aria-busy', 'false');
    renderDashboard(false);
    renderTodayRecommend();
    renderLessonPresets();
    renderCourseGrid();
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

  const detailsEl = document.querySelector('.manual-steps-details');
  if (detailsEl && !isGuidedActive) {
    detailsEl.open = true;
  }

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
    const isCurrent = num === wizardStep;
    btn.classList.toggle('active', isCurrent);
    btn.classList.toggle('done', num < wizardStep);
    if (isCurrent) btn.setAttribute('aria-current', 'step');
    else btn.removeAttribute('aria-current');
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

function initStep1Checkin() {
  checkinMood = null;
  document.querySelectorAll('.checkin-chip').forEach(c => c.classList.remove('active'));
  const fb = document.getElementById('checkin-feedback');
  if (fb) {
    fb.textContent = '';
    fb.classList.add('hidden');
  }
}

// Step 2: 2지선다 좋은 말 퀴즈 + 힌트 + 재도전 + 정적 비교 카드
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

// Step 3: 영역 맞춤 문장 조립 도우미 (감정 + 친구 입장 + 영역 맞춤 요청)
function renderAssemblerRequestChips(category) {
  const wrap = document.getElementById('asm-request-chips');
  const labelEl = document.getElementById('asm-request-label');
  if (!wrap) return;
  const chips = CATEGORY_REQUEST_CHIPS[category] || CATEGORY_REQUEST_CHIPS['친구 관계'];
  if (labelEl) labelEl.textContent = `3) 바라는 점 고르기 (${category || '기본'} 맞춤):`;
  wrap.innerHTML = chips.map(c => `
    <button type="button" class="asm-chip" data-asm-request="${escapeHtml(c.text)}">${escapeHtml(c.label)}</button>
  `).join('');
}

function resetSentenceAssembler() {
  asmFeeling = '';
  asmPeer = '';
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
  if (!asmFeeling && !asmPeer && !asmRequest) {
    if (prev) prev.classList.add('hidden');
    return;
  }
  const sentence1 = asmFeeling ? `나는 이 상황에서 정말 ${asmFeeling}.` : '';
  const sentence2 = asmPeer || '';
  const sentence3 = asmRequest ? `다음에는 ${asmRequest}.` : '';
  const combined = [sentence1, sentence2, sentence3].filter(Boolean).join(' ');

  if (sentence1) stepInputs[1] = sentence1.slice(0, MAX_STEP_LEN);
  if (sentence2) stepInputs[2] = sentence2.slice(0, MAX_STEP_LEN);
  if (sentence3) stepInputs[3] = sentence3.slice(0, MAX_STEP_LEN);
  persistStepInputs();
  updateStepTabsState();
  renderDialogueSummary();
  syncPrintSteps();
  updateJumpNavCompletion();
  renderDashboard(true);

  const inputEl = document.getElementById('step-input');
  if (inputEl && (currentStep === 1 || currentStep === 2 || currentStep === 3)) {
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
  renderAssemblerRequestChips(currentScenario?.category);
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
    completeWeeklyMission('reflection_or_card');
    return true;
  }
  try {
    localStorage.removeItem(getReflectionKey(currentScenario.id));
  } catch {}
  setAutosaveStatus('', false);
  renderDashboard(false);
  return false;
}

// ===== 시나리오 진입 · 공유 URL · 오프라인 QR · 라우팅 =====
function getCurrentScenarioShareUrl() {
  if (!currentScenario) return `${location.origin}${location.pathname}`;
  if (currentScenario.isCustom) {
    const encoded = encodeCustomScenarioShare(currentScenario);
    return `${location.origin}${location.pathname}#custom=${encoded}`;
  }
  return `${location.origin}${location.pathname}#scenario=${encodeURIComponent(currentScenario.id)}`;
}

function openScenarioQrModal() {
  if (!currentScenario) return;
  const url = getCurrentScenarioShareUrl();
  const box = document.getElementById('scenario-qr-box');
  const cap = document.getElementById('scenario-qr-caption');
  const note = document.getElementById('scenario-qr-note');
  if (cap) cap.textContent = `[${currentScenario.category}] ${currentScenario.title}`;
  if (box) {
    const svg = renderQrSvg(url, `${currentScenario.title} QR 코드`);
    if (svg) {
      box.innerHTML = svg;
      if (note) note.textContent = '학생 태블릿 카메라로 스캔하면 이 연습 화면으로 바로 들어옵니다.';
    } else {
      box.innerHTML = '<p class="empty-note">상황 내용이 너무 길어 QR 코드를 만들 수 없어요. 아래 링크 복사를 이용해 주세요.</p>';
      if (note) note.textContent = '';
    }
  }
  openModal('scenario-qr-modal');
}

function updateCustomToolbarButtons() {
  const id = currentScenario?.id;
  const inMyCustomList = Boolean(id && customScenarios.some(s => s.id === id));
  const canSaveShared = Boolean(currentScenario?.isShared && !inMyCustomList);
  document.getElementById('save-shared-custom-btn')?.classList.toggle('hidden', !canSaveShared);
  document.getElementById('edit-custom-btn')?.classList.toggle('hidden', !inMyCustomList);
  document.getElementById('delete-custom-btn')?.classList.toggle('hidden', !inMyCustomList);
}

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

function showScenarioObject(scenarioObj) {
  stopSpeaking();
  clearTimeout(reflectionAutosaveTimer);
  clearTimeout(stepAutosaveTimer);
  const introEl = document.getElementById('intro');
  if (introEl && !introEl.classList.contains('hidden')) {
    savedIntroScrollY = window.scrollY;
  }
  if (!scenarioObj) return;
  currentScenario = scenarioObj;
  const id = currentScenario.id;
  roleSwapped = false;
  swappedInCurrentScenario = false;
  welcomeForceOpen = false;
  wizardStep = 1;
  markOpened(id);
  setLastScenarioId(id);
  renderDashboard(true);

  document.body.classList.add('in-practice');
  introEl?.classList.add('hidden');
  document.getElementById('practice').classList.remove('hidden');
  document.getElementById('practice-complete-card')?.classList.add('hidden');
  document.querySelectorAll('.quick-ref-chip').forEach(c => c.classList.remove('active'));

  updateCustomToolbarButtons();

  const metaEl = document.getElementById('scenario-meta');
  if (metaEl) {
    const badges = [
      `<span class="cat-badge" data-cat="${escapeHtml(currentScenario.category)}">${escapeHtml(currentScenario.category)}</span>`,
      currentScenario.isCustom ? '<span class="custom-badge">✨ 우리 반 상황</span>' : '',
      currentScenario.teaching?.recommended ? '<span class="rec-badge">⭐ 추천 상황</span>' : '',
      currentScenario.teaching?.emotion ? `<span class="emotion-badge">감정: ${escapeHtml(currentScenario.teaching.emotion)}</span>` : '',
      currentScenario.teaching?.grade ? `<span class="grade-badge">${escapeHtml(currentScenario.teaching.grade)}</span>` : '',
    ].filter(Boolean);
    metaEl.innerHTML = badges.join('');
  }

  document.getElementById('scenario-title').textContent = currentScenario.title;
  document.getElementById('scenario-situation').textContent = currentScenario.situation;
  initStep1Checkin();
  closeGlossaryTip();
  renderCompareCard();
  renderScripts(false);
  initBranchSimulation(currentScenario);
  initPracticeSteps(id);

  document.getElementById('empathy-list').innerHTML =
    (currentScenario.empathy_examples || []).map(ex => `<li>${escapeHtml(ex)}</li>`).join('');
  document.getElementById('questions-list').innerHTML =
    (currentScenario.questions || []).map(q => `<li>${escapeHtml(q)}</li>`).join('');

  const savedReflection = memoryMode
    ? ''
    : String(localStorage.getItem(getReflectionKey(id)) || '').slice(0, MAX_REFLECTION_LEN);
  const refEl = document.getElementById('reflection');
  if (refEl) refEl.value = savedReflection;
  updateCharCounter('reflection-counter', savedReflection.length, MAX_REFLECTION_LEN);
  syncPrintReflection(savedReflection);
  updateJumpNavCompletion();
  setAutosaveStatus(memoryMode ? '🔒 공용 기기 모드' : (savedReflection ? '저장된 성찰 불러옴 ✓' : ''), false);
  document.getElementById('save-message').classList.add('hidden');
  document.getElementById('encourage').classList.add('hidden');
  renderPostMoodUI();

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

function showScenario(id) {
  const found = scenarios.find(s => s.id === id);
  if (found) showScenarioObject(found);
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
  if (!skipHashUpdate && (location.hash.startsWith('#scenario=') || location.hash.startsWith('#custom='))) {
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
  const customMatch = location.hash.match(/^#custom=([^&]+)/);
  if (customMatch) {
    const decoded = decodeCustomScenarioShare(customMatch[1]);
    if (decoded) {
      showScenarioObject(decoded);
      showToast('✨ 공유받은 우리 반 상황을 열었어요!');
      return;
    }
    try { history.replaceState(null, '', `${location.pathname}${location.search}`); } catch {}
    showToast('공유 링크가 손상되어 전체 목록으로 이동했어요.');
    return;
  }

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

// ===== 역할 바꾸기 · 예시 대화 · 교사용 팁 =====
function doRoleSwap() {
  if (!currentScenario) return;
  stopSpeaking();
  roleSwapped = !roleSwapped;
  if (roleSwapped && !swappedInCurrentScenario && !memoryMode) {
    swappedInCurrentScenario = true;
    const prev = Number(getStorage(STORAGE_KEYS.swappedCount, 0)) || 0;
    setStorage(STORAGE_KEYS.swappedCount, prev + 1);
    renderDashboard(true);
    completeWeeklyMission('role_swap');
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
  const showTts = isTtsSupported();
  scriptsEl.innerHTML = scripts.map((script, idx) => {
    const isFirst = idx === 0;
    const isMeRole = script.role === '나';
    const avatar = isMeRole ? '😊' : '🤝';
    const roleTag = isFirst ? `${script.role} (내가 말하기)` : script.role;
    const ttsBtnHtml = showTts
      ? `<button type="button" class="bubble-tts-btn" data-bubble-idx="${idx}" aria-label="${escapeHtml(script.role)} 대사 듣기">🔊</button>`
      : '';
    return `
      <div class="script-bubble ${isFirst ? 'is-mine' : 'is-peer'}" data-bubble-idx="${idx}">
        <div class="bubble-head-row">
          <div class="bubble-role"><span class="bubble-avatar">${avatar}</span> <strong>${escapeHtml(roleTag)}</strong></div>
          ${ttsBtnHtml}
        </div>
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
  syncTabSelection('.board-step-btn[data-board-step]', btn => btn.dataset.boardStep === step);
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

// ===== 교사용 묶음 활동지 인쇄 모달 =====
function renderBundleChecklist(query = '') {
  const listEl = document.getElementById('bundle-checklist');
  const countEl = document.getElementById('bundle-selected-count');
  if (countEl) countEl.textContent = `선택 ${bundleSelectedIds.size}개`;
  if (!listEl) return;

  const q = query.trim().toLowerCase();
  let pool = q
    ? scenarios.filter(s => (s._searchBlob || buildSearchBlob(s)).includes(q))
    : orderForAllView(scenarios);
  pool = pool.slice(0, 40);

  listEl.innerHTML = pool.map(s => {
    const checked = bundleSelectedIds.has(s.id);
    return `
      <label class="bundle-check-item ${checked ? 'is-checked' : ''}">
        <input type="checkbox" value="${escapeHtml(s.id)}" ${checked ? 'checked' : ''}>
        <span class="cat-badge" data-cat="${escapeHtml(s.category)}">${escapeHtml(s.category)}</span>
        <span class="bundle-check-title">${escapeHtml(s.title)}</span>
      </label>
    `;
  }).join('');
}

function openBundlePrintModal() {
  if (bundleSelectedIds.size === 0) {
    const defaultPicks = scenarios.filter(s => s.teaching?.recommended).slice(0, 3);
    defaultPicks.forEach(s => bundleSelectedIds.add(s.id));
  }
  const searchEl = document.getElementById('bundle-search-input');
  if (searchEl) searchEl.value = '';
  renderBundleChecklist('');
  openModal('bundle-print-modal');
}

function applyBundlePreset(type) {
  bundleSelectedIds.clear();
  const catMap = { group: '모둠 활동', digital: '온라인·디지털', friends: '친구 관계' };
  const targetCat = catMap[type];
  const picks = scenarios.filter(s => s.category === targetCat && s.teaching?.recommended).slice(0, 3);
  picks.forEach(s => bundleSelectedIds.add(s.id));
  renderBundleChecklist(document.getElementById('bundle-search-input')?.value || '');
}

function executeBundlePrint() {
  const selected = scenarios.filter(s => bundleSelectedIds.has(s.id));
  if (selected.length === 0) {
    showToast('인쇄할 상황을 1개 이상 선택해 주세요.');
    return;
  }
  closeModal('bundle-print-modal');
  const html = buildBundleWorksheetsHtml(selected);
  triggerPortfolioPrintHtml(html);
}

// ===== 수업 프리셋 & 플로팅 타이머 =====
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

// ===== 기록 초기화 + 10초 실행 취소(Undo) =====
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
  rebuildScenarios(true);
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
  wipeProgressStorage(false);
  welcomeForceOpen = false;
  rebuildScenarios(true);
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

// ===== 공용 태블릿 다음 학생 시작 =====
function switchToNextStudent() {
  clearTimeout(reflectionAutosaveTimer);
  clearTimeout(stepAutosaveTimer);
  clearTimeout(searchDebounceTimer);
  clearTimeout(undoClearTimer);
  clearTimeout(undoCustomDeleteTimer);
  clearTimeout(saveMessageTimer);
  lastClearedSnapshot = null;
  lastDeletedCustom = null;
  editingCustomId = null;
  if (rouletteController) {
    rouletteController.cancel();
    rouletteController = null;
  }
  rouletteSelectedScenario = null;
  challengeSession = null;
  lastChallengeResult = null;
  branchState = null;
  activeCourseId = null;
  pairRoleplayState = null;

  stopSpeaking();
  setSettingsOpen(false);
  if (openModalId) closeModal(openModalId);
  if (boardMode) toggleBoardMode(false);

  wipeProgressStorage(false);
  rebuildScenarios(true);

  currentScenario = null;
  roleSwapped = false;
  swappedInCurrentScenario = false;
  stepInputs = { 1: '', 2: '', 3: '' };
  currentStep = 1;
  checkinMood = null;
  asmFeeling = '';
  asmPeer = '';
  asmRequest = '';
  quizSolved = false;
  activeMood = null;
  moodPickOffset = 0;
  savedIntroScrollY = 0;
  welcomeForceOpen = false;
  closeGlossaryTip();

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
  document.getElementById('post-mood-summary')?.classList.add('hidden');
  document.querySelectorAll('.mood-btn, .quick-ref-chip, .checkin-chip, .asm-chip, .post-mood-btn').forEach(el => {
    el.classList.remove('active');
    if (el.hasAttribute('aria-pressed')) el.setAttribute('aria-pressed', 'false');
  });
  const checkinFb = document.getElementById('checkin-feedback');
  if (checkinFb) {
    checkinFb.textContent = '';
    checkinFb.classList.add('hidden');
  }

  try {
    history.replaceState(null, '', `${location.pathname}${location.search}`);
  } catch {}

  showIntro(true, { skipSave: true, scrollToTop: true });
  resetAllFilters();
  renderDashboard(false);
  showToast('👤 이전 학생의 화면과 기록을 비웠어요. 다음 학생이 바로 시작할 수 있어요!', { duration: 3600 });
}

// ===== JSON 백업/복원 래퍼 =====
function buildBackupPayload() {
  return buildBackupData({
    validIds: getValidScenarioIdSet(),
    opened: getOpened(),
    favorites: getFavorites(),
    reflectionMeta: getReflectionMetaMap(),
  });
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
  showToast(`💾 백업 저장 완료! (완료 ${payload.data.completed.length}개 · 성찰 ${Object.keys(payload.data.reflections).length}개)`);
}

function importBackupJson(rawText) {
  const baseIds = new Set(baseScenarios.map(s => s.id));
  const res = validateAndApplyBackup(rawText, baseIds);
  if (!res.ok) {
    showToast(res.message || '⚠️ 복원에 실패했어요.', { duration: 4200 });
    return res;
  }

  rebuildScenarios(true);
  if (currentScenario) {
    const savedRef = localStorage.getItem(getReflectionKey(currentScenario.id)) || '';
    const refEl = document.getElementById('reflection');
    if (refEl) refEl.value = savedRef;
    updateCharCounter('reflection-counter', savedRef.length, MAX_REFLECTION_LEN);
    initPracticeSteps(currentScenario.id);
    updateFavButton();
    renderPostMoodUI();
  }

  renderDashboard(false);
  refreshCurrentList();
  setSettingsOpen(false);
  showToast(`📂 기록 복원 완료! 본 상황 ${res.opened}개 · 완료 ${res.completed}개 · 성찰 ${res.reflections}개`, { duration: 4000 });
  return res;
}

// ===== 우리 반 커스텀 시나리오 생성 · 수정 · 공유 담기 · 삭제(10초 Undo) =====
function openCreateCustomModal() {
  editingCustomId = populateCustomScenarioForm(null);
  openModal('custom-scenario-modal');
}

function openEditCurrentCustomModal() {
  if (!currentScenario || !customScenarios.some(s => s.id === currentScenario.id)) return;
  editingCustomId = populateCustomScenarioForm(currentScenario);
  openModal('custom-scenario-modal');
}

function saveSharedCustomScenarioToLocal() {
  if (!currentScenario || !currentScenario.isShared) return;
  if (customScenarios.some(s => s.id === currentScenario.id)) {
    updateCustomToolbarButtons();
    showToast('이미 우리 반 목록에 담겨 있어요.');
    return;
  }
  const { isShared: _drop, ...cleanObj } = currentScenario;
  const nextList = [cleanObj, ...customScenarios];
  if (!memoryMode) {
    saveCustomScenarios(nextList);
    rebuildScenarios(true);
  } else {
    customScenarios = nextList;
    rebuildScenarios(false);
  }
  currentScenario = scenarios.find(s => s.id === cleanObj.id) || cleanObj;
  updateCustomToolbarButtons();
  renderDashboard(false);
  showToast('📥 내 기기의 ✨ 우리 반 목록에 담았어요!');
}

function handleCustomScenarioSubmit(e) {
  e.preventDefault();
  const isEditing = Boolean(editingCustomId);
  const built = readCustomScenarioForm(editingCustomId);
  if (!built) {
    showToast('제목과 상황 설명(5자 이상)을 입력해 주세요.');
    return;
  }

  let nextList;
  if (isEditing) {
    nextList = customScenarios.map(s => (s.id === editingCustomId ? built : s));
  } else {
    nextList = [built, ...customScenarios];
  }

  if (!memoryMode) {
    saveCustomScenarios(nextList);
    rebuildScenarios(true);
  } else {
    customScenarios = nextList;
    rebuildScenarios(false);
  }

  editingCustomId = null;
  populateCustomScenarioForm(null);
  closeModal('custom-scenario-modal');
  renderDashboard(false);
  refreshCurrentList();
  if (isEditing) {
    showScenario(built.id);
    showToast('💾 우리 반 상황을 수정했어요!');
  } else {
    openScenario(built.id);
    showToast('✨ 우리 반 상황을 만들었어요! 바로 연습하거나 QR로 공유해 보세요.');
  }
}

function undoDeleteCustomScenario() {
  if (!lastDeletedCustom) return;
  clearTimeout(undoCustomDeleteTimer);
  const snap = lastDeletedCustom;
  lastDeletedCustom = null;
  customScenarios = restoreDeletedCustomScenario(snap, customScenarios, memoryMode);
  rebuildScenarios(!memoryMode);
  renderDashboard(false);
  refreshCurrentList();
  showToast('↩️ 삭제했던 우리 반 상황을 복구했어요!');
}

function deleteCurrentCustomScenario() {
  if (!currentScenario || !customScenarios.some(s => s.id === currentScenario.id)) return;
  clearTimeout(undoCustomDeleteTimer);
  const targetId = currentScenario.id;
  lastDeletedCustom = snapshotSingleCustomScenario(currentScenario, memoryMode);
  customScenarios = customScenarios.filter(s => s.id !== targetId);
  if (!memoryMode) {
    saveCustomScenarios(customScenarios);
    try {
      localStorage.removeItem(getReflectionKey(targetId));
      localStorage.removeItem(getStepsKey(targetId));
    } catch {}
  }
  rebuildScenarios(!memoryMode);
  if (currentFilter === 'custom' && customScenarios.length === 0) {
    currentFilter = 'all';
    syncTabSelection('.filter-btn', b => b.dataset.category === 'all');
  }
  showIntro(false, { skipSave: true });
  renderDashboard(false);
  undoCustomDeleteTimer = setTimeout(() => {
    lastDeletedCustom = null;
  }, 10000);
  showToast('🗑️ 우리 반 상황을 삭제했어요.', {
    actionLabel: '↩️ 되돌리기',
    duration: 10000,
    onAction: undoDeleteCustomScenario,
  });
}

// ===== v9 기능 1: 1탭 어려운 말 사전 (Step 2) =====
function closeGlossaryTip() {
  activeGlossaryTerm = '';
  document.querySelectorAll('.glossary-term-btn').forEach(btn => {
    btn.classList.remove('active');
    btn.setAttribute('aria-expanded', 'false');
  });
  const tipBox = document.getElementById('glossary-tip-box');
  if (tipBox) {
    tipBox.innerHTML = '';
    tipBox.classList.add('hidden');
  }
}

function toggleGlossaryTerm(term) {
  const entry = GLOSSARY_TERMS[term];
  const tipBox = document.getElementById('glossary-tip-box');
  if (!entry || !tipBox) return;
  if (activeGlossaryTerm === term) {
    closeGlossaryTip();
    return;
  }
  activeGlossaryTerm = term;
  document.querySelectorAll('.glossary-term-btn').forEach(btn => {
    const active = btn.dataset.term === term;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-expanded', active ? 'true' : 'false');
  });
  tipBox.innerHTML = `<strong>${escapeHtml(entry.title)}</strong><span>${escapeHtml(entry.desc)}</span>`;
  tipBox.classList.remove('hidden');
}

// ===== v9 기능 2: 2턴 분기 대화 체험 (Step 4) =====
function initBranchSimulation(scenario) {
  const data = buildBranchSimulation(scenario);
  branchState = data ? { data, stage: 1, log: [], coach: null } : null;
  renderBranchSimulation();
}

function renderBranchSimulation() {
  const card = document.getElementById('branch-sim-card');
  const stageBadge = document.getElementById('branch-sim-stage-badge');
  const resetBtn = document.getElementById('branch-sim-reset-btn');
  const logEl = document.getElementById('branch-sim-log');
  const choicesEl = document.getElementById('branch-sim-choices');
  const coachEl = document.getElementById('branch-sim-coach');
  if (!card || !branchState) return;

  const { data, stage, log, coach } = branchState;
  if (stageBadge) {
    stageBadge.textContent = stage === 1
      ? '1턴 · 첫 마디 선택'
      : (stage === 2 ? '2턴 · 마무리 대화 선택' : '🎉 대화 해결 완료!');
  }
  if (resetBtn) resetBtn.classList.toggle('hidden', log.length === 0);

  if (logEl) {
    logEl.innerHTML = log.map(item => `
      <div class="branch-msg ${item.side === 'me' ? 'is-me' : 'is-peer'} ${item.tone ? `is-${item.tone}` : ''}">
        <span class="branch-msg-role">${escapeHtml(item.role)}</span>
        ${escapeHtml(item.text)}
      </div>
    `).join('');
  }

  if (coachEl) {
    if (coach) {
      coachEl.textContent = coach.text;
      coachEl.className = `branch-sim-coach ${coach.positive ? 'is-positive' : 'is-retry'}`;
    } else {
      coachEl.textContent = '';
      coachEl.className = 'branch-sim-coach hidden';
    }
  }

  if (choicesEl) {
    if (stage === 1) {
      choicesEl.innerHTML = data.turn1Options.map(opt => `
        <button type="button" class="branch-choice-btn" data-branch-choice="${escapeHtml(opt.id)}">
          <span class="branch-choice-badge">${escapeHtml(opt.badge)}</span>
          <span>“${escapeHtml(opt.text)}”</span>
        </button>
      `).join('');
    } else if (stage === 2) {
      choicesEl.innerHTML = data.turn2Options.map(opt => `
        <button type="button" class="branch-choice-btn" data-branch-choice="${escapeHtml(opt.id)}">
          <span class="branch-choice-badge">${escapeHtml(opt.badge)}</span>
          <span>“${escapeHtml(opt.text)}”</span>
        </button>
      `).join('');
    } else {
      choicesEl.innerHTML = '';
    }
  }
}

function handleBranchChoice(choiceId) {
  if (!branchState) return;
  const { data, stage } = branchState;
  if (stage === 1) {
    const opt = data.turn1Options.find(o => o.id === choiceId);
    if (!opt) return;
    const tone = opt.id === 'harsh' ? 'harsh' : (opt.advances ? 'warm' : '');
    branchState.log.push({ side: 'me', role: '나', text: opt.text });
    branchState.log.push({ side: 'peer', role: data.peerRole, text: opt.peerReply, tone });
    branchState.coach = {
      text: opt.advances ? `💖 ${opt.coaching}` : `💡 ${opt.coaching}`,
      positive: Boolean(opt.advances),
    };
    if (opt.advances) {
      branchState.stage = 2;
    }
    renderBranchSimulation();
  } else if (stage === 2) {
    const opt = data.turn2Options.find(o => o.id === choiceId);
    if (!opt) return;
    branchState.log.push({ side: 'me', role: '나', text: opt.text });
    branchState.log.push({ side: 'peer', role: data.peerRole, text: opt.peerReply, tone: 'warm' });
    branchState.coach = {
      text: `🎉 ${opt.coaching}`,
      positive: true,
    };
    branchState.stage = 'done';
    renderBranchSimulation();
    celebrateSparkles();
    showToast('🎉 2턴 분기 대화를 따뜻하게 해결했어요!');
    completeWeeklyMission('branch_solve');
  }
}

// ===== v9 기능 3: 🎯 3분 스피드 좋은 말 챌린지 =====
function openChallengeModal() {
  const session = createChallengeSession(scenarios, 5);
  if (!session) {
    showToast('상황 데이터를 불러온 뒤 챌린지를 시작할 수 있어요.');
    return;
  }
  challengeSession = session;
  lastChallengeResult = null;
  document.getElementById('challenge-play-view')?.classList.remove('hidden');
  document.getElementById('challenge-result-view')?.classList.add('hidden');
  renderChallengeQuestion();
  openModal('challenge-modal');
}

function renderChallengeQuestion() {
  if (!challengeSession) return;
  const { questions, index, combo } = challengeSession;
  const q = questions[index];
  if (!q) return;

  const progEl = document.getElementById('challenge-progress-pill');
  const comboEl = document.getElementById('challenge-combo-pill');
  const catEl = document.getElementById('challenge-cat-badge');
  const titleEl = document.getElementById('challenge-sc-title');
  const sitEl = document.getElementById('challenge-sc-sit');
  const choicesEl = document.getElementById('challenge-choices');
  const fbEl = document.getElementById('challenge-feedback');
  const nextBtn = document.getElementById('challenge-next-btn');

  if (progEl) progEl.textContent = `${index + 1} / ${questions.length}`;
  if (comboEl) comboEl.textContent = `🔥 ${combo}콤보`;
  if (catEl) {
    catEl.textContent = q.scenario.category;
    catEl.dataset.cat = q.scenario.category;
  }
  if (titleEl) titleEl.textContent = q.scenario.title;
  if (sitEl) sitEl.textContent = q.scenario.situation;
  if (fbEl) {
    fbEl.textContent = '';
    fbEl.className = 'challenge-feedback hidden';
  }
  if (nextBtn) nextBtn.classList.add('hidden');

  if (choicesEl) {
    choicesEl.innerHTML = q.choices.map((c, idx) => `
      <button type="button" class="challenge-choice-btn" data-challenge-idx="${idx}">
        ${idx === 0 ? '①' : '②'} “${escapeHtml(c.text)}”
      </button>
    `).join('');
  }
}

function handleChallengePick(choiceIdx) {
  if (!challengeSession) return;
  const q = challengeSession.questions[challengeSession.index];
  if (!q || q.answered) return;
  const picked = q.choices[choiceIdx];
  if (!picked) return;

  q.answered = true;
  q.isCorrect = picked.type === 'kind';

  if (q.isCorrect) {
    challengeSession.score += 1;
    challengeSession.combo += 1;
    challengeSession.maxCombo = Math.max(challengeSession.maxCombo, challengeSession.combo);
  } else {
    challengeSession.combo = 0;
  }

  const comboEl = document.getElementById('challenge-combo-pill');
  if (comboEl) comboEl.textContent = `🔥 ${challengeSession.combo}콤보`;

  document.querySelectorAll('#challenge-choices .challenge-choice-btn').forEach((btn, idx) => {
    btn.disabled = true;
    const item = q.choices[idx];
    if (item.type === 'kind') btn.classList.add('is-correct');
    else if (idx === choiceIdx) btn.classList.add('is-wrong');
  });

  const fbEl = document.getElementById('challenge-feedback');
  if (fbEl) {
    const emotion = q.scenario.teaching?.emotion || '속상함';
    fbEl.textContent = q.isCorrect
      ? `🎉 정답! 비난 대신 ‘${emotion}’ 내 마음과 바라는 점을 부드럽게 전했어요. (${challengeSession.combo}콤보!)`
      : `💡 아쉬워요! 상대를 탓하는 말 대신 내 마음(${emotion})을 전하는 초록색 표현을 기억해 봐요.`;
    fbEl.className = `challenge-feedback ${q.isCorrect ? 'is-correct' : 'is-wrong'}`;
  }

  const nextBtn = document.getElementById('challenge-next-btn');
  if (nextBtn) {
    const isLast = challengeSession.index + 1 >= challengeSession.questions.length;
    nextBtn.textContent = isLast ? '결과 카드 보기 🎉' : '다음 문제 →';
    nextBtn.classList.remove('hidden');
    nextBtn.focus();
  }
}

function showChallengeResult() {
  if (!challengeSession) return;
  challengeSession.finished = true;
  const total = challengeSession.questions.length;
  const { score, maxCombo } = challengeSession;
  const badge = getChallengeTitle(score, total);
  const stats = recordChallengeResult(score, maxCombo);

  lastChallengeResult = {
    score,
    total,
    maxCombo,
    badgeIcon: badge.icon,
    title: badge.title,
    comment: badge.comment,
    date: formatDateYmd(),
  };

  document.getElementById('challenge-play-view')?.classList.add('hidden');
  document.getElementById('challenge-result-view')?.classList.remove('hidden');
  const iconEl = document.getElementById('challenge-result-icon');
  const titleEl = document.getElementById('challenge-result-title');
  const commentEl = document.getElementById('challenge-result-comment');
  const scoreEl = document.getElementById('challenge-result-score');
  const comboEl = document.getElementById('challenge-result-combo');
  const bestEl = document.getElementById('challenge-best-note');

  if (iconEl) iconEl.textContent = badge.icon;
  if (titleEl) titleEl.textContent = badge.title;
  if (commentEl) commentEl.textContent = badge.comment;
  if (scoreEl) scoreEl.textContent = `${score} / ${total}`;
  if (comboEl) comboEl.textContent = `🔥 ${maxCombo}콤보`;
  if (bestEl) {
    bestEl.textContent = memoryMode
      ? '🔒 공용 기기 모드에서는 최고 기록이 저장되지 않아요.'
      : `🏆 누적 도전 ${stats.plays}회 · 최고 점수 ${stats.bestScore}/${total} · 최고 ${stats.bestCombo}콤보`;
  }

  celebrateSparkles();
  completeWeeklyMission('challenge_play');
}

async function handleDownloadChallengeCard() {
  if (!lastChallengeResult) return;
  const res = await downloadChallengeCardPng(lastChallengeResult);
  if (res.ok) {
    showToast('🖼️ 챌린지 결과 카드 PNG 이미지를 저장했어요!');
  } else {
    showToast('⚠️ 이미지 저장에 실패했어요.');
  }
}

// ===== v9 기능 4: 📚 학사 일정별 수업 꾸러미(커리큘럼 코스) =====
function renderCourseGrid() {
  const grid = document.getElementById('course-grid');
  if (!grid) return;
  grid.innerHTML = SCHOOL_COURSES.map(c => `
    <button type="button" class="course-card" data-course-id="${escapeHtml(c.id)}">
      <span class="course-card-season">${c.icon} ${escapeHtml(c.season)}</span>
      <strong class="course-card-title">${escapeHtml(c.title)}</strong>
      <span class="course-card-summary">${escapeHtml(c.summary)}</span>
    </button>
  `).join('');
}

function openCourseModal(courseId) {
  const { course, items } = resolveCourseScenarios(courseId, scenarios);
  if (!course) return;
  activeCourseId = course.id;

  const seasonEl = document.getElementById('course-modal-season');
  const durEl = document.getElementById('course-modal-duration');
  const titleEl = document.getElementById('course-modal-title');
  const summaryEl = document.getElementById('course-modal-summary');
  const goalEl = document.getElementById('course-modal-goal');
  const listEl = document.getElementById('course-modal-scenarios');
  const flowEl = document.getElementById('course-modal-flow');

  if (seasonEl) seasonEl.textContent = `${course.icon} ${course.season}`;
  if (durEl) durEl.textContent = `⏱ ${course.duration}`;
  if (titleEl) titleEl.textContent = course.title;
  if (summaryEl) summaryEl.textContent = course.summary;
  if (goalEl) goalEl.textContent = `🎯 수업 목표: ${course.lessonGoal}`;
  if (listEl) {
    listEl.innerHTML = items.map((s, idx) => `
      <button type="button" class="course-item-btn" data-course-scenario="${escapeHtml(s.id)}">
        ${idx + 1}. [${escapeHtml(s.category)}] ${escapeHtml(s.title)}
      </button>
    `).join('');
  }
  if (flowEl) {
    flowEl.innerHTML = course.flow.map(step => `<li>${escapeHtml(step)}</li>`).join('');
  }
  openModal('course-modal');
}

function launchCourseBoard() {
  const { course, items } = resolveCourseScenarios(activeCourseId, scenarios);
  if (!course || items.length === 0) return;
  closeModal('course-modal');
  const teacherEl = document.getElementById('teacher-mode');
  if (teacherEl && !teacherEl.checked) {
    teacherEl.checked = true;
    updateModeUI();
    saveSettings();
  }
  startLesson(40);
  openScenario(items[0].id);
  toggleBoardMode(true);
  showToast(`📚 ‘${course.season}’ 1번 상황으로 칠판 수업을 시작했어요!`);
}

function printCourseBundle() {
  const { items } = resolveCourseScenarios(activeCourseId, scenarios);
  if (items.length === 0) return;
  closeModal('course-modal');
  const html = buildBundleWorksheetsHtml(items);
  triggerPortfolioPrintHtml(html);
}

async function copyCourseLessonPlan() {
  const { course, items } = resolveCourseScenarios(activeCourseId, scenarios);
  const text = buildCourseLessonPlanText(course, items);
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showToast('📋 40분 수업 지도안을 클립보드에 복사했어요!');
  } catch {
    showToast('복사에 실패했어요. 브라우저 권한을 확인해 주세요.');
  }
}

// ===== v9 기능 5: 🎰 전자칠판 오늘의 상황 뽑기 룰렛 =====
function openRouletteModal() {
  rouletteSelectedScenario = null;
  const display = document.getElementById('roulette-display');
  const badge = document.getElementById('roulette-badge');
  const title = document.getElementById('roulette-title');
  const sit = document.getElementById('roulette-sit');
  display?.classList.remove('is-spinning', 'is-landed');
  if (badge) badge.textContent = '준비 완료';
  if (title) title.textContent = '아래 버튼을 눌러 룰렛을 돌려 보세요!';
  if (sit) sit.textContent = '선택한 범위에서 무작위로 1개 상황을 뽑아 드려요.';
  document.getElementById('roulette-open-practice-btn')?.classList.add('hidden');
  document.getElementById('roulette-open-board-btn')?.classList.add('hidden');
  const spinBtn = document.getElementById('roulette-spin-btn');
  if (spinBtn) spinBtn.disabled = false;
  openModal('roulette-modal');
}

function getRoulettePool() {
  const val = document.getElementById('roulette-pool-select')?.value || 'all';
  if (val === 'all') return scenarios;
  if (val === 'recommended') return scenarios.filter(s => s.teaching?.recommended);
  return scenarios.filter(s => s.category === val);
}

function runRouletteSpin() {
  const pool = getRoulettePool();
  if (pool.length === 0) {
    showToast('선택한 범위에 상황이 없어요.');
    return;
  }
  if (rouletteController) rouletteController.cancel();

  const display = document.getElementById('roulette-display');
  const badge = document.getElementById('roulette-badge');
  const title = document.getElementById('roulette-title');
  const sit = document.getElementById('roulette-sit');
  const spinBtn = document.getElementById('roulette-spin-btn');
  const practiceBtn = document.getElementById('roulette-open-practice-btn');
  const boardBtn = document.getElementById('roulette-open-board-btn');

  rouletteSelectedScenario = null;
  if (spinBtn) spinBtn.disabled = true;
  practiceBtn?.classList.add('hidden');
  boardBtn?.classList.add('hidden');
  display?.classList.remove('is-landed');
  display?.classList.add('is-spinning');

  rouletteController = spinScenarioRoulette(pool, {
    onTick: (sc) => {
      if (!sc) return;
      if (badge) badge.textContent = `🎲 ${sc.category}`;
      if (title) title.textContent = sc.title;
      if (sit) sit.textContent = formatPreview(sc.situation, 70);
    },
    onDone: (chosen) => {
      rouletteController = null;
      if (spinBtn) spinBtn.disabled = false;
      display?.classList.remove('is-spinning');
      if (!chosen) return;
      rouletteSelectedScenario = chosen;
      display?.classList.add('is-landed');
      if (badge) badge.textContent = `🎉 당첨! ${chosen.category}${chosen.teaching?.emotion ? ` · #${chosen.teaching.emotion}` : ''}`;
      if (title) title.textContent = chosen.title;
      if (sit) sit.textContent = chosen.situation;
      practiceBtn?.classList.remove('hidden');
      boardBtn?.classList.remove('hidden');
      celebrateSparkles();
    },
  });
}

// ===== v9 기능 6: 🖼️ 교실·위클래스 A4 QR 포스터 인쇄 =====
function getAppPosterUrl() {
  if (location.protocol === 'https:') {
    return `${location.origin}${location.pathname}`;
  }
  return document.documentElement.dataset.qrUrl || `${location.origin}${location.pathname}`;
}

function buildCurrentPosterHtml() {
  const placeLabel = (document.getElementById('poster-place-input')?.value || '').trim() || '우리 반 · 위클래스 마음 쉼터';
  const headline = (document.getElementById('poster-headline-input')?.value || '').trim() || '친구와 마음이 꼬였을 때, 잠깐 여기서 연습해 봐요 💖';
  const subtitle = (document.getElementById('poster-subtitle-input')?.value || '').trim() || '스마트폰·태블릿 카메라로 QR을 비추면 로그인 없이 바로 나-전달법을 연습할 수 있어요.';
  return buildClassroomPosterHtml({
    appUrl: getAppPosterUrl(),
    placeLabel,
    headline,
    subtitle,
  });
}

function renderPosterPreview() {
  const preview = document.getElementById('poster-preview-box');
  if (!preview) return;
  preview.innerHTML = buildCurrentPosterHtml();
}

function openPosterModal() {
  renderPosterPreview();
  openModal('poster-modal');
}

function printClassroomPoster() {
  const html = buildCurrentPosterHtml();
  closeModal('poster-modal');
  triggerPortfolioPrintHtml(html);
}

// ===== v9 기능 7: 👥 짝꿍 2인 1태블릿 역할극 카드 모드 =====
function openPairRoleplayModal() {
  if (!currentScenario) return;
  const data = buildPairRoleplayState(currentScenario, roleSwapped);
  if (!data || data.turns.length === 0) return;
  pairRoleplayState = {
    data,
    turnIdx: 0,
    flipped: false,
    swapped: roleSwapped,
  };
  renderPairRoleplayModal();
  openModal('pair-roleplay-modal');
}

function renderPairRoleplayModal() {
  if (!pairRoleplayState) return;
  const { data, turnIdx, flipped } = pairRoleplayState;
  const currentTurn = data.turns[turnIdx] || data.turns[0];

  const tipEl = document.getElementById('pair-coaching-tip');
  const flipBtn = document.getElementById('pair-flip-btn');
  const topCard = document.getElementById('pair-card-top');
  const bottomCard = document.getElementById('pair-card-bottom');
  const roleAEl = document.getElementById('pair-role-a-name');
  const roleBEl = document.getElementById('pair-role-b-name');
  const lineAEl = document.getElementById('pair-role-a-line');
  const lineBEl = document.getElementById('pair-role-b-line');
  const statusEl = document.getElementById('pair-turn-status');
  const prevBtn = document.getElementById('pair-prev-btn');
  const nextBtn = document.getElementById('pair-next-btn');

  if (tipEl) tipEl.textContent = data.coachingTip;
  if (flipBtn) {
    flipBtn.classList.toggle('active', flipped);
    flipBtn.setAttribute('aria-pressed', flipped ? 'true' : 'false');
    flipBtn.textContent = flipped ? '🔄 180° 회전 켜짐' : '🔄 180° 마주보기 회전';
  }
  if (topCard) {
    topCard.classList.toggle('is-flipped', flipped);
    topCard.classList.toggle('is-active-turn', currentTurn.speakerSlot === 'B');
  }
  if (bottomCard) {
    bottomCard.classList.toggle('is-active-turn', currentTurn.speakerSlot === 'A');
  }

  if (roleAEl) roleAEl.textContent = `역할: ${data.roleA.role}`;
  if (roleBEl) roleBEl.textContent = `역할: ${data.roleB.role}`;

  // 현재 차례에 해당하는 각 학생의 가장 최근/현재 대사 표시
  const findSlotLine = (slot) => {
    for (let i = turnIdx; i >= 0; i--) {
      if (data.turns[i].speakerSlot === slot) return data.turns[i].line;
    }
    const upcoming = data.turns.find(t => t.speakerSlot === slot);
    return upcoming ? `(잠시 후 차례) ${upcoming.line}` : '';
  };

  if (lineAEl) lineAEl.textContent = `“${findSlotLine('A')}”`;
  if (lineBEl) lineBEl.textContent = `“${findSlotLine('B')}”`;
  if (statusEl) {
    statusEl.textContent = `${turnIdx + 1} / ${data.turns.length} 차례 · 지금 말할 사람: 짝꿍 ${currentTurn.speakerSlot} (${currentTurn.roleName})`;
  }
  if (prevBtn) prevBtn.disabled = turnIdx <= 0;
  if (nextBtn) {
    nextBtn.textContent = turnIdx + 1 >= data.turns.length ? '🎉 역할극 완료' : '다음 차례 ▶';
  }
}

function togglePairFlip() {
  if (!pairRoleplayState) return;
  pairRoleplayState.flipped = !pairRoleplayState.flipped;
  renderPairRoleplayModal();
}

function swapPairRoles() {
  if (!pairRoleplayState || !currentScenario) return;
  pairRoleplayState.swapped = !pairRoleplayState.swapped;
  pairRoleplayState.data = buildPairRoleplayState(currentScenario, pairRoleplayState.swapped);
  pairRoleplayState.turnIdx = 0;
  renderPairRoleplayModal();
  showToast('⇄ 짝꿍 A와 짝꿍 B의 역할을 서로 맞바꿨어요!');
}

function stepPairTurn(delta) {
  if (!pairRoleplayState) return;
  const total = pairRoleplayState.data.turns.length;
  const next = pairRoleplayState.turnIdx + delta;
  if (next >= total) {
    celebrateSparkles();
    showToast('🎉 짝꿍과 2인 역할극을 끝까지 마쳤어요!');
    completeWeeklyMission('pair_or_turn');
    closeModal('pair-roleplay-modal');
    return;
  }
  pairRoleplayState.turnIdx = Math.max(0, next);
  renderPairRoleplayModal();
}

// ===== v9 기능 8: 📦 우리 학교 상황 꾸러미 내보내기 / 안전 병합 불러오기 =====
function renderPackSummary() {
  const box = document.getElementById('pack-summary-box');
  if (!box) return;
  box.textContent = customScenarios.length > 0
    ? `✨ 현재 이 기기에 저장된 ‘우리 반 상황’은 ${customScenarios.length}개예요.`
    : 'ℹ️ 아직 직접 만든 ‘우리 반 상황’이 없어요. 먼저 [➕ 우리 반 상황]으로 만들거나, 다른 선생님 꾸러미를 불러와 보세요!';
}

function openCustomPackModal() {
  renderPackSummary();
  const note = document.getElementById('pack-status-note');
  if (note) {
    note.textContent = '';
    note.className = 'pack-status-note hidden';
  }
  openModal('custom-pack-modal');
}

function exportCustomPackFile() {
  if (customScenarios.length === 0) {
    showToast('내보낼 ‘우리 반 상황’이 아직 없어요. 먼저 1개 이상 만들어 주세요!');
    return;
  }
  const packName = (document.getElementById('pack-name-input')?.value || '').trim() || '우리 학교 상황 꾸러미';
  const payload = buildCustomPackPayload(customScenarios, packName);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `마음잇기_상황꾸러미_${formatDateYmd().replace(/\./g, '')}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`📤 ‘${payload.packName}’ (${payload.scenarios.length}개 상황) 파일을 저장했어요!`);
}

function handleImportCustomPack(rawText) {
  const res = importCustomPackJson(rawText, customScenarios);
  const note = document.getElementById('pack-status-note');
  if (!res.ok) {
    if (note) {
      note.textContent = res.message;
      note.className = 'pack-status-note is-error';
    }
    showToast(res.message, { duration: 4200 });
    return res;
  }

  if (res.addedCount > 0) {
    if (!memoryMode) {
      saveCustomScenarios(res.merged);
      rebuildScenarios(true);
    } else {
      customScenarios = res.merged;
      rebuildScenarios(false);
    }
    renderDashboard(false);
    refreshCurrentList();
  }
  renderPackSummary();
  if (note) {
    note.textContent = res.message;
    note.className = 'pack-status-note';
  }
  showToast(res.message, { duration: 4000 });
  return res;
}

// ===== 이벤트 바인딩 (도메인별 5개 모듈형 바인더로 분리) =====
function bindHomeAndSettingsEvents() {
  document.getElementById('sw-reload-btn')?.addEventListener('click', () => location.reload());

  document.getElementById('resume-continue-btn')?.addEventListener('click', () => {
    const id = document.getElementById('resume-banner')?.dataset.scenarioId;
    if (id) openScenario(id);
  });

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
      syncTabSelection('.emotion-filter-btn', b => b.dataset.emotion === 'all');
      syncTabSelection('.filter-btn', b => b.dataset.category === activeMood.value);
      updateEmotionToggleUI();
      renderScenarioList(activeMood.value);
    } else {
      currentEmotion = activeMood.value;
      emotionPanelOpen = true;
      syncTabSelection('.filter-btn', b => b.dataset.category === 'all');
      syncTabSelection('.emotion-filter-btn', b => b.dataset.emotion === activeMood.value);
      updateEmotionToggleUI();
      renderScenarioList('all');
    }
    document.getElementById('explore-section')?.scrollIntoView({ behavior: 'smooth' });
  });

  // 설정 팝오버 · 테마 · 글자 · TTS 속도 · 공용 기기 · 백업/복원 · 액션 토스트
  document.getElementById('settings-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    setSettingsOpen(!settingsOpen);
  });
  document.addEventListener('click', e => {
    if (settingsOpen && !e.target.closest('.settings-wrap')) setSettingsOpen(false);
  });

  document.getElementById('font-size-btn')?.addEventListener('click', () => {
    fontSizeLevel = (fontSizeLevel + 1) % 3;
    applyFontSize();
    saveSettings();
    showToast(`글자 크기: ${FONT_SIZE_LABELS[fontSizeLevel]}`);
  });

  document.getElementById('theme-mode-btn')?.addEventListener('click', () => {
    themeIndex = (themeIndex + 1) % THEME_MODES.length;
    applyThemeMode();
    saveSettings();
    showToast(`화면 테마: ${THEME_MODES[themeIndex].label}`);
  });

  document.getElementById('tts-rate-btn')?.addEventListener('click', () => {
    ttsRateIndex = (ttsRateIndex + 1) % TTS_RATES.length;
    applyTtsRateUI();
    saveSettings();
    showToast(`음성 읽기 속도: ${TTS_RATES[ttsRateIndex].label}`);
  });

  document.getElementById('memory-mode')?.addEventListener('change', e => {
    memoryMode = e.target.checked;
    setMemoryModeFlag(memoryMode);
    if (memoryMode) {
      clearTimeout(reflectionAutosaveTimer);
      clearTimeout(stepAutosaveTimer);
    }
    rebuildScenarios(!memoryMode);
    updateMemoryBanner();
    saveSettings();
    renderDashboard(false);
    refreshCurrentList();
    if (currentScenario) setAutosaveStatus(memoryMode ? '🔒 공용 기기 모드' : '', false);
    showToast(memoryMode ? '🔒 공용 기기(기록 안 함) 모드를 켰어요.' : '✅ 이 기기에 연습 기록을 저장해요.');
  });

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

  document.getElementById('random-btn')?.addEventListener('click', goRandomScenario);
  document.getElementById('welcome-challenge-btn')?.addEventListener('click', openChallengeModal);
  document.getElementById('dash-challenge-btn')?.addEventListener('click', openChallengeModal);
  document.getElementById('dash-roulette-btn')?.addEventListener('click', openRouletteModal);
}

function bindExploreEvents() {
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

  document.getElementById('grade-select')?.addEventListener('change', e => {
    currentGradeFilter = e.target.value || 'all';
    displayLimit = 12;
    refreshCurrentList();
  });

  document.getElementById('sort-select')?.addEventListener('change', e => {
    currentSort = e.target.value || 'recommended';
    displayLimit = 12;
    refreshCurrentList();
  });

  document.querySelectorAll('.status-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentStatusFilter = btn.dataset.status || 'all';
      displayLimit = 12;
      updateStatusFilterUI();
      refreshCurrentList();
    });
  });

  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      syncTabSelection('.filter-btn', b => b === btn);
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
    syncTabSelection('.emotion-filter-btn', b => b.dataset.emotion === 'all');
    updateEmotionToggleUI();
    displayLimit = 12;
    refreshCurrentList();
  });

  document.querySelectorAll('.emotion-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      syncTabSelection('.emotion-filter-btn', b => b === btn);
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

  document.getElementById('favorites-btn')?.addEventListener('click', () => {
    syncTabSelection('.filter-btn', () => false);
    displayLimit = 12;
    renderFavorites();
  });

  document.getElementById('reflections-btn')?.addEventListener('click', () => {
    syncTabSelection('.filter-btn', () => false);
    displayLimit = 12;
    renderReflections();
  });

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
}

function bindPracticeEvents() {
  document.getElementById('back-btn')?.addEventListener('click', () => showIntro(false));
  document.getElementById('fav-btn')?.addEventListener('click', () => {
    if (currentScenario) toggleFavorite(currentScenario.id);
  });
  document.getElementById('swap-role-btn')?.addEventListener('click', doRoleSwap);
  document.getElementById('inline-swap-btn')?.addEventListener('click', doRoleSwap);

  document.getElementById('share-link-btn')?.addEventListener('click', async () => {
    if (!currentScenario) return;
    const shareUrl = getCurrentScenarioShareUrl();
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('🔗 이 상황의 링크를 복사했어요!');
    } catch {
      showToast('링크 복사에 실패했어요. 주소창 링크를 복사해 주세요.');
    }
  });

  document.getElementById('save-shared-custom-btn')?.addEventListener('click', saveSharedCustomScenarioToLocal);
  document.getElementById('edit-custom-btn')?.addEventListener('click', openEditCurrentCustomModal);
  document.getElementById('delete-custom-btn')?.addEventListener('click', deleteCurrentCustomScenario);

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

  // Step 1 기분 체크인
  document.querySelectorAll('.checkin-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.checkin-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      const feeling = chip.dataset.feeling;
      const phrase = chip.dataset.phrase;
      checkinMood = { icon: chip.dataset.icon || '💭', feeling };
      const fb = document.getElementById('checkin-feedback');
      if (fb) {
        fb.textContent = `맞아, 이런 일을 겪으면 정말 ${phrase} 할 수 있어! 내 마음을 잘 알아차렸네 💖`;
        fb.classList.remove('hidden');
      }
      asmFeeling = phrase;
      document.querySelectorAll('[data-asm-feeling]').forEach(b => {
        b.classList.toggle('active', b.dataset.asmFeeling === phrase);
      });
      applyAssembledSentence();
      showToast(`💭 “${feeling}” 기분을 선택했어요.`);
    });
  });

  // Step 2 퀴즈 힌트 · 재도전 · 비교 커버 · 1탭 사전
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

  document.getElementById('toggle-kind-btn')?.addEventListener('click', () => {
    kindHidden = !kindHidden;
    updateCompareCover();
  });
  document.getElementById('compare-kind-cover')?.addEventListener('click', () => {
    kindHidden = false;
    updateCompareCover();
  });

  document.querySelectorAll('.glossary-term-btn').forEach(btn => {
    btn.addEventListener('click', () => toggleGlossaryTerm(btn.dataset.term));
  });

  // Step 3 문장 조립기 & 대화 정리
  document.getElementById('sentence-assembler')?.addEventListener('click', e => {
    const feelingBtn = e.target.closest('[data-asm-feeling]');
    if (feelingBtn) {
      const val = feelingBtn.dataset.asmFeeling;
      asmFeeling = asmFeeling === val ? '' : val;
      document.querySelectorAll('[data-asm-feeling]').forEach(b => b.classList.toggle('active', b.dataset.asmFeeling === asmFeeling));
      applyAssembledSentence();
      return;
    }
    const peerBtn = e.target.closest('[data-asm-peer]');
    if (peerBtn) {
      const val = peerBtn.dataset.asmPeer;
      asmPeer = asmPeer === val ? '' : val;
      document.querySelectorAll('[data-asm-peer]').forEach(b => b.classList.toggle('active', b.dataset.asmPeer === asmPeer));
      applyAssembledSentence();
      return;
    }
    const reqBtn = e.target.closest('[data-asm-request]');
    if (reqBtn) {
      const val = reqBtn.dataset.asmRequest;
      asmRequest = asmRequest === val ? '' : val;
      document.querySelectorAll('[data-asm-request]').forEach(b => b.classList.toggle('active', b.dataset.asmRequest === asmRequest));
      applyAssembledSentence();
    }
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

  // Step 4 TTS · 말풍선 개별 듣기 · 1인 번갈아 역할극 · 짝꿍 2인 모드 · 2턴 분기 대화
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

  document.getElementById('scripts')?.addEventListener('click', e => {
    const btn = e.target.closest('.bubble-tts-btn');
    if (!btn || !currentScenario) return;
    const idx = parseInt(btn.dataset.bubbleIdx, 10);
    let scripts = currentScenario.scripts || [];
    if (roleSwapped && scripts.length >= 2) scripts = [scripts[1], scripts[0]];
    const sc = scripts[idx];
    if (!sc) return;
    speakText((sc.lines || []).join(' '), `bubble_${idx}`, { bubbleIndex: idx });
  });

  document.getElementById('roleplay-turn-btn')?.addEventListener('click', toggleRoleplayTurnMode);
  document.getElementById('roleplay-next-btn')?.addEventListener('click', handleRoleplayNext);
  document.getElementById('roleplay-stop-btn')?.addEventListener('click', () => {
    stopSpeaking(false);
    showToast('🎭 번갈아 말하기 연습을 마쳤어요.');
  });
  document.getElementById('pair-roleplay-btn')?.addEventListener('click', openPairRoleplayModal);

  document.getElementById('branch-sim-choices')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-branch-choice]');
    if (btn) handleBranchChoice(btn.dataset.branchChoice);
  });
  document.getElementById('branch-sim-reset-btn')?.addEventListener('click', () => {
    if (currentScenario) initBranchSimulation(currentScenario);
  });

  // Step 4 성찰 · 마음 카드 PNG · 연습 완료 · 마음 변화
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
    reflectionAutosaveTimer = setTimeout(() => persistReflectionNow(true), 400);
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

  document.getElementById('download-mindcard-btn')?.addEventListener('click', handleDownloadMindCard);
  document.getElementById('complete-mindcard-btn')?.addEventListener('click', handleDownloadMindCard);

  document.getElementById('print-reflection')?.addEventListener('click', () => {
    saveCurrentStepInput();
    syncPrintSteps();
    syncPrintReflection(document.getElementById('reflection')?.value || '');
    window.print();
  });

  document.getElementById('finish-practice-btn')?.addEventListener('click', () => {
    if (!currentScenario) return;
    saveCurrentStepInput();
    const refEl = document.getElementById('reflection');
    if (refEl && !refEl.value.trim()) {
      const assembled = buildDialogueSummaryText();
      if (assembled) refEl.value = assembled.slice(0, MAX_REFLECTION_LEN);
    }
    if (!memoryMode) {
      if (refEl && refEl.value.trim()) persistReflectionNow(true);
      markCompleted(currentScenario.id);
    }
    renderDashboard(true);
    completeWeeklyMission('complete_any');
    renderPostMoodUI();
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

  document.querySelectorAll('.post-mood-btn').forEach(btn => {
    btn.addEventListener('click', () => savePostMoodSelection(btn.dataset.postMood));
  });

  document.getElementById('complete-next-btn')?.addEventListener('click', goNextInSameCategory);
  document.getElementById('complete-home-btn')?.addEventListener('click', () => showIntro(false));
  document.getElementById('next-in-cat-btn')?.addEventListener('click', goNextInSameCategory);
  document.getElementById('next-random-btn')?.addEventListener('click', goRandomScenario);
  document.getElementById('next-random-full-btn')?.addEventListener('click', goRandomScenario);
}

function bindTeacherAndModalEvents() {
  document.getElementById('teacher-mode')?.addEventListener('change', () => {
    updateModeUI();
    saveSettings();
  });

  document.getElementById('teacher-quickstart-btn')?.addEventListener('click', () => openModal('teacher-quickstart-modal'));
  document.getElementById('open-teacher-quickstart-btn')?.addEventListener('click', () => openModal('teacher-quickstart-modal'));
  document.getElementById('close-tqs-modal')?.addEventListener('click', () => closeModal('teacher-quickstart-modal'));
  document.querySelectorAll('.tqs-card').forEach(btn => {
    btn.addEventListener('click', () => launchTeacherQuickstart(parseInt(btn.dataset.tqsMin, 10)));
  });

  document.getElementById('open-custom-modal-btn')?.addEventListener('click', openCreateCustomModal);
  document.getElementById('teacher-custom-btn')?.addEventListener('click', openCreateCustomModal);
  document.getElementById('cancel-custom-btn')?.addEventListener('click', () => {
    editingCustomId = null;
    closeModal('custom-scenario-modal');
  });
  document.getElementById('custom-scenario-form')?.addEventListener('submit', handleCustomScenarioSubmit);

  document.getElementById('scenario-qr-btn')?.addEventListener('click', openScenarioQrModal);
  document.getElementById('board-qr-btn')?.addEventListener('click', openScenarioQrModal);
  document.getElementById('close-scenario-qr-btn')?.addEventListener('click', () => closeModal('scenario-qr-modal'));
  document.getElementById('scenario-qr-copy-btn')?.addEventListener('click', async () => {
    const shareUrl = getCurrentScenarioShareUrl();
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('🔗 이 상황의 링크를 복사했어요!');
    } catch {
      showToast('링크 복사에 실패했어요. 주소창 링크를 복사해 주세요.');
    }
  });

  document.getElementById('open-bundle-print-btn')?.addEventListener('click', openBundlePrintModal);
  document.getElementById('cancel-bundle-btn')?.addEventListener('click', () => closeModal('bundle-print-modal'));
  document.getElementById('confirm-bundle-print-btn')?.addEventListener('click', executeBundlePrint);
  document.querySelectorAll('[data-bundle-preset]').forEach(btn => {
    btn.addEventListener('click', () => applyBundlePreset(btn.dataset.bundlePreset));
  });
  document.getElementById('bundle-search-input')?.addEventListener('input', e => {
    renderBundleChecklist(e.target.value);
  });
  document.getElementById('bundle-checklist')?.addEventListener('change', e => {
    const input = e.target;
    if (input && input.type === 'checkbox') {
      if (input.checked) {
        if (bundleSelectedIds.size >= 6) {
          input.checked = false;
          showToast('묶음 활동지는 한 번에 최대 6개까지 고를 수 있어요.');
          return;
        }
        bundleSelectedIds.add(input.value);
      } else {
        bundleSelectedIds.delete(input.value);
      }
      input.closest('.bundle-check-item')?.classList.toggle('is-checked', input.checked);
      const countEl = document.getElementById('bundle-selected-count');
      if (countEl) countEl.textContent = `선택 ${bundleSelectedIds.size}개`;
    }
  });

  document.getElementById('board-mode-btn')?.addEventListener('click', () => toggleBoardMode());
  document.querySelectorAll('.board-step-btn[data-board-step]').forEach(btn => {
    btn.addEventListener('click', () => setBoardStep(btn.dataset.boardStep));
  });
  document.getElementById('board-fullscreen-btn')?.addEventListener('click', toggleBoardFullscreen);
  document.getElementById('board-exit-btn')?.addEventListener('click', () => toggleBoardMode(false));

  document.getElementById('teacher-tips-btn')?.addEventListener('click', () => openModal('teacher-modal'));
  document.getElementById('close-modal')?.addEventListener('click', () => closeModal('teacher-modal'));

  document.getElementById('reset-data-btn')?.addEventListener('click', () => openModal('reset-modal'));
  document.getElementById('settings-reset-btn')?.addEventListener('click', () => openModal('reset-modal'));
  document.getElementById('cancel-reset-btn')?.addEventListener('click', () => closeModal('reset-modal'));
  document.getElementById('confirm-reset-btn')?.addEventListener('click', () => {
    closeModal('reset-modal');
    clearAllHeartConnectingData();
  });

  // v9: 3분 좋은 말 챌린지 모달
  document.getElementById('challenge-choices')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-challenge-idx]');
    if (btn) handleChallengePick(parseInt(btn.dataset.challengeIdx, 10));
  });
  document.getElementById('challenge-next-btn')?.addEventListener('click', () => {
    if (!challengeSession) return;
    if (challengeSession.index + 1 >= challengeSession.questions.length) {
      showChallengeResult();
    } else {
      challengeSession.index += 1;
      renderChallengeQuestion();
    }
  });
  document.getElementById('challenge-retry-btn')?.addEventListener('click', openChallengeModal);
  document.getElementById('challenge-download-png-btn')?.addEventListener('click', handleDownloadChallengeCard);
  document.getElementById('close-challenge-btn')?.addEventListener('click', () => closeModal('challenge-modal'));
  document.getElementById('close-challenge-result-btn')?.addEventListener('click', () => closeModal('challenge-modal'));

  // v9: 학사 일정별 수업 꾸러미(커리큘럼 코스)
  document.getElementById('course-grid')?.addEventListener('click', e => {
    const card = e.target.closest('[data-course-id]');
    if (card) openCourseModal(card.dataset.courseId);
  });
  document.getElementById('course-modal-scenarios')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-course-scenario]');
    if (btn) {
      closeModal('course-modal');
      openScenario(btn.dataset.courseScenario);
    }
  });
  document.getElementById('course-launch-board-btn')?.addEventListener('click', launchCourseBoard);
  document.getElementById('course-print-bundle-btn')?.addEventListener('click', printCourseBundle);
  document.getElementById('course-copy-plan-btn')?.addEventListener('click', copyCourseLessonPlan);
  document.getElementById('close-course-modal-btn')?.addEventListener('click', () => closeModal('course-modal'));

  // v9: 전자칠판 오늘의 상황 뽑기 룰렛
  document.getElementById('teacher-roulette-btn')?.addEventListener('click', openRouletteModal);
  document.getElementById('roulette-spin-btn')?.addEventListener('click', runRouletteSpin);
  document.getElementById('roulette-open-practice-btn')?.addEventListener('click', () => {
    if (!rouletteSelectedScenario) return;
    const targetId = rouletteSelectedScenario.id;
    closeModal('roulette-modal');
    openScenario(targetId);
  });
  document.getElementById('roulette-open-board-btn')?.addEventListener('click', () => {
    if (!rouletteSelectedScenario) return;
    const targetId = rouletteSelectedScenario.id;
    closeModal('roulette-modal');
    const teacherEl = document.getElementById('teacher-mode');
    if (teacherEl && !teacherEl.checked) {
      teacherEl.checked = true;
      updateModeUI();
      saveSettings();
    }
    openScenario(targetId);
    toggleBoardMode(true);
  });
  document.getElementById('close-roulette-modal-btn')?.addEventListener('click', () => closeModal('roulette-modal'));

  // v9: 교실·위클래스 A4 QR 포스터
  document.getElementById('open-poster-modal-btn')?.addEventListener('click', openPosterModal);
  ['poster-place-input', 'poster-headline-input', 'poster-subtitle-input'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', renderPosterPreview);
  });
  document.getElementById('print-poster-btn')?.addEventListener('click', printClassroomPoster);
  document.getElementById('close-poster-modal-btn')?.addEventListener('click', () => closeModal('poster-modal'));

  // v9: 짝꿍 2인 1태블릿 역할극 모달
  document.getElementById('pair-flip-btn')?.addEventListener('click', togglePairFlip);
  document.getElementById('pair-swap-btn')?.addEventListener('click', swapPairRoles);
  document.getElementById('pair-prev-btn')?.addEventListener('click', () => stepPairTurn(-1));
  document.getElementById('pair-next-btn')?.addEventListener('click', () => stepPairTurn(1));
  document.getElementById('close-pair-modal-btn')?.addEventListener('click', () => closeModal('pair-roleplay-modal'));

  // v9: 우리 학교 상황 꾸러미 공유 모달
  document.getElementById('open-pack-modal-btn')?.addEventListener('click', openCustomPackModal);
  document.getElementById('export-pack-btn')?.addEventListener('click', exportCustomPackFile);
  document.getElementById('import-pack-btn')?.addEventListener('click', () => {
    const input = document.getElementById('import-pack-file');
    if (input) {
      input.value = '';
      input.click();
    }
  });
  document.getElementById('import-pack-file')?.addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('⚠️ 꾸러미 파일 크기가 너무 커요(최대 2MB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => handleImportCustomPack(String(reader.result || ''));
    reader.onerror = () => showToast('⚠️ 파일을 읽지 못했어요.');
    reader.readAsText(file, 'utf-8');
  });
  document.getElementById('close-pack-modal-btn')?.addEventListener('click', () => closeModal('custom-pack-modal'));

  [
    'teacher-modal',
    'reset-modal',
    'teacher-quickstart-modal',
    'custom-scenario-modal',
    'scenario-qr-modal',
    'bundle-print-modal',
    'challenge-modal',
    'course-modal',
    'roulette-modal',
    'poster-modal',
    'pair-roleplay-modal',
    'custom-pack-modal',
  ].forEach(modalId => {
    document.getElementById(modalId)?.addEventListener('click', e => {
      if (e.target.id === modalId) {
        if (modalId === 'custom-scenario-modal') editingCustomId = null;
        closeModal(modalId);
      }
    });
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
}

function bindGlobalKeyboardAndLifecycle() {
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && settingsOpen) {
      setSettingsOpen(false);
      return;
    }

    if (openModalId) {
      if (e.key === 'Escape') {
        if (openModalId === 'custom-scenario-modal') editingCustomId = null;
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

    const inField = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (boardMode && currentScenario && !inField) {
      const order = ['1', '2', '3', 'all'];
      const idx = order.indexOf(boardStep);
      if (e.key === 'ArrowRight' && idx < order.length - 1) {
        e.preventDefault();
        setBoardStep(order[idx + 1]);
      } else if (e.key === 'ArrowLeft' && idx > 0) {
        e.preventDefault();
        setBoardStep(order[idx - 1]);
      }
      return;
    }

    if (guidedMode && !boardMode && currentScenario && e.altKey && !inField) {
      if (e.key === 'ArrowRight' && wizardStep < 4) {
        e.preventDefault();
        saveCurrentStepInput();
        setWizardStep(wizardStep + 1);
      } else if (e.key === 'ArrowLeft' && wizardStep > 1) {
        e.preventDefault();
        saveCurrentStepInput();
        setWizardStep(wizardStep - 1);
      }
    }
  });

  document.addEventListener('fullscreenchange', updateFullscreenBtnUI);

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
}

function setupEventHandlers() {
  bindHomeAndSettingsEvents();
  bindExploreEvents();
  bindPracticeEvents();
  bindTeacherAndModalEvents();
  bindGlobalKeyboardAndLifecycle();
}

// 테스트·진단 호환용 공개 브리지 (ES 모듈 스코프 유지)
window.buildBackupPayload = buildBackupPayload;
window.importBackupJson = importBackupJson;
window.persistReflectionNow = persistReflectionNow;
window.HeartConnecting = {
  getScenarios: () => scenarios,
  buildBackupPayload,
  importBackupJson,
  persistReflectionNow,
  buildMindCardPayload,
  renderMindCardCanvas,
  renderChallengeCardCanvas,
  buildCustomPackPayload: (name) => buildCustomPackPayload(customScenarios, name),
  importCustomPackJson: (rawText) => handleImportCustomPack(rawText),
};

// 초기 실행
migrateLegacyStorage();
loadSettings();
setupEventHandlers();
updateEmotionToggleUI();
updateOnlineStatus(false);
loadScenarios();
