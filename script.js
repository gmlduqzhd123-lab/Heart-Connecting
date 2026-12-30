// 마음잇기 AI — 메인 앱 오케스트레이션 (v15: 포근한 마음 정원 Botanical Porcelain 메인 커버 & 전체 디자인 통합 · 모듈형 6컨트롤러 + app-shell)
import {
  STORAGE_PREFIX,
  STORAGE_KEYS,
  POST_MOOD_OPTIONS,
  MAX_REFLECTION_LEN,
  FONT_SIZE_LABELS,
  THEME_MODES,
  TTS_RATES,
  CATEGORY_ORDER,
  encourageMessages,
  escapeHtml,
  formatDateYmd,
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
  snapshotStudentProgressStorage,
  wipeStudentProgressStorage,
  hasAnyStudentProgressStorage,
  loadCustomScenarios,
  encodeCustomScenarioShare,
  decodeCustomScenarioShare,
} from './js/storage.js';
import { renderQrSvg } from './js/qr.js';
import { buildBackupPayload as buildBackupData, validateAndApplyBackup } from './js/backup.js';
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
} from './js/mind-card.js';
import {
  renderMindGarden,
  loadWeeklyMissionState,
  markWeeklyMissionDone,
} from './js/garden.js';
import { analyzeSpeechWarmth } from './js/speech-coach.js';
import { renderClassPledgeCanvas } from './js/class-pledge.js';
import { buildGrowthReportData } from './js/growth-report.js';
import { recordTodayActivity } from './js/streak.js';
import { loadClassTaughtMap } from './js/class-log.js';
import { createAppShell, updateCharCounter, syncTabSelection, triggerPortfolioPrintHtml } from './js/app-shell.js';
import { createExploreController } from './js/explore-ui.js';
import { createPracticeController } from './js/practice-ui.js';
import { createTeacherController } from './js/teacher-ui.js';
import { createPracticeExtrasController } from './js/practice-extras-ui.js';
import { createStudentToolsController } from './js/student-tools-ui.js';
import { createTeacherToolsController } from './js/teacher-tools-ui.js';

let baseScenarios = [];
let customScenarios = [];
let scenarios = [];
let cachedValidIds = new Set();
let cachedValidIdsLen = -1;

let currentScenario = null;
let roleSwapped = false;
let swappedInCurrentScenario = false;

let memoryMode = false;
let persistedMemoryMode = false;
let sessionSharedLock = false;
let fontSizeLevel = 0; // 0..2
let themeIndex = 0; // 0: default, 1: dark, 2: contrast
let ttsRateIndex = 1; // 0: slow, 1: normal, 2: fast
let soundEnabled = true;
let savedIntroScrollY = 0;

// 처음 이용자 친화 & 설정 UI 상태
let welcomeForceOpen = false;
let guidedMode = true;
let settingsOpen = false;
let skipCover = false;
let persistedSkipCover = false;
let coverActive = false;
let selectedCoverPebble = '';
let selectedCoverEmotion = '';

const COVER_DEFAULT_WHISPER = '🌿 “지금 어떤 마음이라도 괜찮아. 함께 차분히 정리해 보자!”';
const COVER_PEBBLE_DATA = {
  sad: {
    emotion: '서운함',
    heart: '#EE7A9B',
    mouth: 'M52 117 Q58 123 64 117',
    msg: '😢 “서운한 마음을 꾹 참지 말고, ‘나는 그때 조금 서운했어’라고 부드럽게 전해 볼까?”',
  },
  angry: {
    emotion: '화남',
    heart: '#F29568',
    mouth: 'M53 119 Q58 117 63 119',
    msg: '🌬️ “화가 날 땐 10초만 숨을 고른 뒤, 비난은 빼고 내 기분만 말해 보면 훨씬 잘 통해요!”',
  },
  sorry: {
    emotion: '배려·사과',
    heart: '#52B390',
    mouth: 'M51 116 Q58 124 65 116',
    msg: '🤝 “먼저 미안하다고 말하는 용기가 제일 멋져요! 변명 빼고 다음 약속까지 전해 봐요.”',
  },
};

let reflectionAutosaveTimer = null;
let saveMessageTimer = null;
let lastClearedSnapshot = null;
let undoClearTimer = null;
let lastStorageWarnAt = 0;

let studentSessionEpoch = 0;
let isLoadingScenarios = false;
let lastSaveClickAt = 0;
let lastFinishClickAt = 0;

const shell = createAppShell({
  onBeforeModalOpen: () => setSettingsOpen(false),
  onBeforeModalClose: (id) => {
    if (id === 'roulette-modal') {
      teacherTools.cancelRoulette();
    } else if (id === 'challenge-modal') {
      studentTools.stopChallengeTimer();
      stopSpeaking();
    } else if (id === 'custom-scenario-modal') {
      teacher.clearEditingCustom();
    }
    if (
      (id === 'studio-modal' && /^#studio(?:&|$)/.test(location.hash))
      || (id === 'challenge-modal' && /^#challenge(?:&|$)/.test(location.hash))
      || (id === 'emotion-guide-modal' && /^#emotions(?:&|$)/.test(location.hash))
    ) {
      try {
        history.replaceState({ hcEpoch: studentSessionEpoch }, '', `${location.pathname}${location.search}`);
      } catch {}
    }
  },
});
const { showToast, celebrateSparkles, openModal, closeModal } = shell;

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
  explore.invalidateOrderCache();
  getValidScenarioIdSet();
  updateCustomTabUI();
}

function updateCustomTabUI() {
  const btn = document.getElementById('custom-cat-btn');
  const badge = document.getElementById('custom-count-badge');
  if (badge) badge.textContent = String(customScenarios.length);
  if (btn) btn.classList.toggle('hidden', customScenarios.length === 0);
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

function applySoundToggleUI() {
  const btn = document.getElementById('sound-toggle-btn');
  if (!btn) return;
  btn.textContent = soundEnabled ? '🔔 켜짐' : '🔕 꺼짐';
  btn.setAttribute('aria-pressed', soundEnabled ? 'true' : 'false');
}

function detectSharedUrlParam() {
  try {
    const sp = new URLSearchParams(location.search);
    if (sp.get('shared') === '1') return true;
  } catch {}
  return /(?:^#|&)shared=1(?:&|$)/.test(location.hash || '');
}

function updateMemoryBanner() {
  const banner = document.getElementById('shared-device-banner');
  if (!banner) return;
  banner.classList.toggle('hidden', !memoryMode);
  const textSpan = banner.querySelector('span');
  if (textSpan) {
    textSpan.innerHTML = sessionSharedLock
      ? '🔒 <strong>공용 태블릿 안전 링크(?shared=1)</strong>로 열려 기록이 저장되지 않습니다. 다음 친구에게 넘길 때 아래 버튼을 눌러 주세요.'
      : '🔒 <strong>공용 기기(기록 안 함) 모드</strong>가 켜져 있어요. 작성한 내용과 즐겨찾기는 이 기기에 저장되지 않습니다.';
  }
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
  persistedMemoryMode = typeof settings.memoryMode === 'boolean' ? settings.memoryMode : false;
  sessionSharedLock = detectSharedUrlParam();
  memoryMode = sessionSharedLock ? true : persistedMemoryMode;
  setMemoryModeFlag(memoryMode);
  if (memoryEl) {
    memoryEl.checked = memoryMode;
  }
  persistedSkipCover = typeof settings.skipCover === 'boolean' ? settings.skipCover : false;
  skipCover = sessionSharedLock ? false : persistedSkipCover;
  const coverSkipEl = document.getElementById('cover-skip-checkbox');
  if (coverSkipEl) {
    coverSkipEl.checked = skipCover;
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
  if (typeof settings.soundEnabled === 'boolean') {
    soundEnabled = settings.soundEnabled;
  }
  if (typeof settings.guidedMode === 'boolean') {
    guidedMode = settings.guidedMode;
  }
  applyFontSize();
  applyThemeMode();
  applyTtsRateUI();
  applySoundToggleUI();
  updateMemoryBanner();
  applyInitialCoverState();
}

function saveSettings() {
  const teacherEl = document.getElementById('teacher-mode');
  setStorage(STORAGE_KEYS.settings, {
    teacherMode: Boolean(teacherEl?.checked),
    memoryMode: sessionSharedLock ? persistedMemoryMode : memoryMode,
    skipCover: sessionSharedLock ? persistedSkipCover : skipCover,
    fontSizeLevel,
    themeIndex,
    ttsRateIndex,
    soundEnabled,
    guidedMode,
  });
}

// ===== v15 포근한 마음 정원 메인 커버 화면 제어 =====
function hasDeepLinkHash() {
  return /^#(scenario=|custom=|studio(?:&|$)|challenge(?:&|$)|emotions(?:&|$))/.test(location.hash || '');
}

function resetCoverPebbleUI() {
  selectedCoverPebble = '';
  selectedCoverEmotion = '';
  const heartEl = document.getElementById('cover-flower-heart');
  if (heartEl) heartEl.setAttribute('fill', '#EE7A9B');
  const mouthEl = document.getElementById('cover-pot-mouth');
  if (mouthEl) mouthEl.setAttribute('d', 'M52 117 Q58 123 64 117');
  const whisperEl = document.getElementById('cover-whisper');
  if (whisperEl) whisperEl.textContent = COVER_DEFAULT_WHISPER;
  document.querySelectorAll('.cover-pebble').forEach(btn => {
    btn.classList.remove('active');
    btn.setAttribute('aria-pressed', 'false');
  });
  const enterBtn = document.getElementById('cover-enter-btn');
  if (enterBtn) enterBtn.textContent = '🌱 정원 문 열고 시작하기 →';
}

function dismissCoverSilent() {
  coverActive = false;
  document.body.classList.remove('in-cover');
  document.getElementById('garden-cover')?.classList.add('hidden');
}

function applyInitialCoverState() {
  if (!skipCover && !hasDeepLinkHash()) {
    coverActive = true;
    document.body.classList.add('in-cover');
    document.getElementById('garden-cover')?.classList.remove('hidden');
    document.getElementById('intro')?.classList.add('hidden');
    document.getElementById('practice')?.classList.add('hidden');
  } else {
    dismissCoverSilent();
    document.getElementById('intro')?.classList.remove('hidden');
  }
}

function showGardenCover(resetPebble = true) {
  stopSpeaking();
  practiceExtras.cancelBreathing();
  practiceExtras.cancelSpeakRehearsal();
  teacherTools.closeBoardPollPanel();
  teacherTools.closeBoardMemoPanel();
  setPracticeMoreOpen(false);
  setSettingsOpen(false);
  clearTimeout(reflectionAutosaveTimer);
  practice.clearAutosaveTimer();
  if (currentScenario) {
    practice.saveCurrentStepInput();
    if (!memoryMode) {
      const val = (document.getElementById('reflection')?.value || '').trim();
      if (val) persistReflectionNow(true);
    }
    if (teacher.isBoardMode()) teacher.toggleBoardMode(false);
    currentScenario = null;
    roleSwapped = false;
    swappedInCurrentScenario = false;
    if (location.hash.startsWith('#scenario=') || location.hash.startsWith('#custom=')) {
      try {
        history.pushState({ hcEpoch: studentSessionEpoch }, '', `${location.pathname}${location.search}`);
      } catch {}
    }
  }
  document.body.classList.remove('in-practice', 'guided-mode');
  document.getElementById('practice')?.classList.add('hidden');
  document.getElementById('intro')?.classList.add('hidden');
  document.getElementById('garden-cover')?.classList.remove('hidden');
  document.body.classList.add('in-cover');
  coverActive = true;
  const coverSkipEl = document.getElementById('cover-skip-checkbox');
  if (coverSkipEl) coverSkipEl.checked = skipCover;
  if (resetPebble) resetCoverPebbleUI();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function enterWorkspaceFromCover({ emotion = '', openTool = null, scrollToTop = true } = {}) {
  dismissCoverSilent();
  document.getElementById('intro')?.classList.remove('hidden');
  updateHomeExperience();
  if (scenarios.length > 0) {
    explore.refreshCurrentList();
  }
  if (emotion) {
    explore.filterByEmotionFromGuide(emotion);
    return;
  }
  if (openTool === 'challenge') {
    studentTools.openChallengeModal();
    return;
  }
  if (openTool === 'studio') {
    studentTools.openStudioModal();
    return;
  }
  if (openTool === 'emotions') {
    studentTools.openEmotionGuideModal();
    return;
  }
  if (openTool === 'teacher') {
    openModal('teacher-quickstart-modal');
    return;
  }
  if (scrollToTop) {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
}

function selectCoverPebble(pebbleKey) {
  const data = COVER_PEBBLE_DATA[pebbleKey];
  if (!data) return;
  if (selectedCoverPebble === pebbleKey) {
    enterWorkspaceFromCover({ emotion: data.emotion });
    return;
  }
  selectedCoverPebble = pebbleKey;
  selectedCoverEmotion = data.emotion;
  const heartEl = document.getElementById('cover-flower-heart');
  if (heartEl) heartEl.setAttribute('fill', data.heart);
  const mouthEl = document.getElementById('cover-pot-mouth');
  if (mouthEl) mouthEl.setAttribute('d', data.mouth);
  const whisperEl = document.getElementById('cover-whisper');
  if (whisperEl) whisperEl.textContent = data.msg;
  document.querySelectorAll('.cover-pebble').forEach(btn => {
    const isActive = btn.dataset.coverPebble === pebbleKey;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  });
  const enterBtn = document.getElementById('cover-enter-btn');
  if (enterBtn) enterBtn.textContent = `🌱 ‘#${data.emotion}’ 정원 문 열고 시작하기 →`;
}

// ===== 음성 읽어주기 (TTS) & 1인 번갈아 역할극 =====
function updateTtsButtons() {
  const { activeTarget, activeBubbleIndex, roleplayActive, roleplayTurnIdx, roleplayTotal, currentTurn } = getTtsState();
  const sitBtn = document.getElementById('tts-situation-btn');
  const boardTtsBtn = document.getElementById('board-tts-btn');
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
  if (boardTtsBtn) {
    boardTtsBtn.classList.toggle('hidden', !supported);
    boardTtsBtn.classList.toggle('active', activeTarget === 'situation');
    boardTtsBtn.textContent = activeTarget === 'situation' ? '⏹ 멈추기' : '🔊 듣기';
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
  if (!memoryMode) recordTodayActivity();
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
  const cm = practice.getCheckinMood();
  const beforeLabel = cm ? `${cm.icon} ${cm.feeling}` : '';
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
  practice.saveCurrentStepInput();
  const si = practice.getStepInputs();
  const iMessage = [si[1], si[2], si[3]].map(v => (v || '').trim()).filter(Boolean).join(' ')
    || currentScenario.compare?.kind
    || '';
  const reflection = (document.getElementById('reflection')?.value || '').trim();
  const savedMood = getMoodShiftMap()[currentScenario.id];
  const cm = practice.getCheckinMood();
  const moodBefore = savedMood?.before || (cm ? `${cm.icon} ${cm.feeling}` : '');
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
    const nextBtn = document.getElementById('garden-next-cat-btn');
    if (nextBtn) {
      if (garden.nextUnbloomedCat && !memoryMode) {
        nextBtn.dataset.cat = garden.nextUnbloomedCat;
        nextBtn.textContent = `🌱 [${garden.nextUnbloomedCat}] 첫 꽃 피우러 가기 →`;
        nextBtn.classList.remove('hidden');
      } else {
        nextBtn.classList.add('hidden');
      }
    }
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
    return `<button type="button" class="weekly-mission-chip ${isDone ? 'is-done' : ''}" data-mission-id="${escapeHtml(m.id)}" title="${escapeHtml(isDone ? '완료한 미션이에요! 다시 해볼 수 있어요' : '누르면 이 미션으로 바로 이동해요')}">
      <span class="mission-chip-ico" aria-hidden="true">${isDone ? '✅' : m.icon}</span>
      <span class="mission-chip-label">${escapeHtml(m.label)}</span>
    </button>`;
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
    { id: 'all_cats', icon: '🏆', label: '8개 영역 정복', unlocked: categoriesCovered >= CATEGORY_ORDER.length },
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

  const hasAnySaved = !memoryMode && (opened.length > 0 || completed.length > 0 || reflectionCount > 0 || favs > 0 || stepsCount > 0 || hasAnyStudentProgressStorage());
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
  studentTools.renderStreakWidget();
  teacherTools.updateClassTaughtBadge();
  updateHomeExperience();
}

async function loadScenarios() {
  if (isLoadingScenarios) return;
  isLoadingScenarios = true;
  const listEl = document.getElementById('scenario-list');
  if (listEl) {
    listEl.setAttribute('aria-busy', 'true');
    listEl.innerHTML = '<div class="loading-skeleton" role="status">상황 카드를 불러오는 중이에요...</div>';
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 10000) : null;
  try {
    const res = await fetch('scenarios.json', controller ? { signal: controller.signal } : undefined);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data.scenarios || !Array.isArray(data.scenarios) || data.scenarios.length === 0) {
      throw new Error('empty or invalid data');
    }
    baseScenarios = data.scenarios;
    rebuildScenarios(true);
    if (listEl) listEl.setAttribute('aria-busy', 'false');
    renderDashboard(false);
    explore.renderTodayRecommend();
    teacher.renderLessonPresets();
    teacherTools.renderCourseGrid();
    teacher.updateModeUI(false);
    updateTtsButtons();
    updateHomeExperience();
    explore.renderScenarioList('all');
    handleHashRoute();
  } catch (err) {
    const isTimeout = err && err.name === 'AbortError';
    if (listEl) {
      listEl.setAttribute('aria-busy', 'false');
      const errMsg = isTimeout
        ? '인터넷 응답이 너무 늦어 상황 자료를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
        : '상황 자료를 불러오지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.';
      listEl.innerHTML = `
        <div class="empty-state-box" role="alert">
          <p>${errMsg}</p>
          <button type="button" id="retry-scenarios-btn" class="empty-reset-btn">🔄 다시 불러오기</button>
        </div>
      `;
      document.getElementById('retry-scenarios-btn')?.addEventListener('click', loadScenarios);
    }
    const statsEl = document.getElementById('stats');
    if (statsEl) statsEl.textContent = '자료를 불러오지 못했습니다.';
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    isLoadingScenarios = false;
  }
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
  practice.updateJumpNavCompletion();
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
    recordTodayActivity();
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
function getCurrentScenarioShareUrl(includeShared = false) {
  const base = `${location.origin}${location.pathname}`;
  const query = includeShared ? '?shared=1' : '';
  if (!currentScenario) return `${base}${query}`;
  if (currentScenario.isCustom) {
    const encoded = encodeCustomScenarioShare(currentScenario);
    return `${base}${query}#custom=${encoded}`;
  }
  return `${base}${query}#scenario=${encodeURIComponent(currentScenario.id)}`;
}

function renderScenarioQrModal() {
  if (!currentScenario) return;
  const includeShared = Boolean(document.getElementById('scenario-qr-shared-toggle')?.checked);
  const url = getCurrentScenarioShareUrl(includeShared);
  const box = document.getElementById('scenario-qr-box');
  const cap = document.getElementById('scenario-qr-caption');
  const note = document.getElementById('scenario-qr-note');
  if (cap) cap.textContent = `[${currentScenario.category}] ${currentScenario.title}`;
  if (box) {
    const svg = renderQrSvg(url, `${currentScenario.title} QR 코드`);
    if (svg) {
      box.innerHTML = svg;
      if (note) {
        note.textContent = includeShared
          ? '🔒 공용 태블릿 안전 링크(?shared=1) QR이에요. 스캔하면 기록 안 함 모드가 자동으로 켜집니다.'
          : '학생 태블릿 카메라로 스캔하면 이 연습 화면으로 바로 들어옵니다.';
      }
    } else {
      box.innerHTML = '<p class="empty-note">상황 내용이 너무 길어 QR 코드를 만들 수 없어요. 아래 링크 복사를 이용해 주세요.</p>';
      if (note) note.textContent = '';
    }
  }
}

function openScenarioQrModal() {
  if (!currentScenario) return;
  const sharedToggle = document.getElementById('scenario-qr-shared-toggle');
  if (sharedToggle) sharedToggle.checked = sessionSharedLock;
  renderScenarioQrModal();
  openModal('scenario-qr-modal');
}

function openScenario(id) {
  setSettingsOpen(false);
  const introEl = document.getElementById('intro');
  if (introEl && !introEl.classList.contains('hidden')) {
    savedIntroScrollY = window.scrollY;
  }
  const targetHash = `#scenario=${encodeURIComponent(id)}`;
  if (location.hash !== targetHash) {
    try {
      history.pushState({ hcEpoch: studentSessionEpoch }, '', `${location.pathname}${location.search}${targetHash}`);
      showScenario(id);
    } catch {
      location.hash = targetHash;
    }
  } else {
    showScenario(id);
  }
}

function showScenarioObject(scenarioObj) {
  stopSpeaking();
  clearTimeout(reflectionAutosaveTimer);
  practice.clearAutosaveTimer();
  teacherTools.closeBoardMemoPanel();
  teacherTools.clearBoardMemoInput();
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
  practice.setWizardStepSilent(1);
  markOpened(id);
  setLastScenarioId(id);
  renderDashboard(true);

  dismissCoverSilent();
  document.body.classList.add('in-practice');
  introEl?.classList.add('hidden');
  document.getElementById('practice').classList.remove('hidden');
  document.getElementById('practice-complete-card')?.classList.add('hidden');
  document.querySelectorAll('.quick-ref-chip').forEach(c => c.classList.remove('active'));
  const step4Guide = document.getElementById('step4-guide-details');
  if (step4Guide) step4Guide.open = false;

  teacher.updateCustomToolbarButtons();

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
  practice.initStep1Checkin();
  practiceExtras.closeGlossaryTip();
  practice.renderCompareCard();
  renderScripts(false);
  practice.initPracticeSteps(id);
  practiceExtras.initBranchSimulation(currentScenario);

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
  practice.updateJumpNavCompletion();
  setAutosaveStatus(memoryMode ? '🔒 공용 기기 모드' : (savedReflection ? '저장된 성찰 불러옴 ✓' : ''), false);
  document.getElementById('save-message').classList.add('hidden');
  document.getElementById('encourage').classList.add('hidden');
  renderPostMoodUI();

  const dateEl = document.getElementById('print-date');
  if (dateEl) dateEl.textContent = `날짜: ${formatDateYmd()}`;

  updateFavButton();
  teacherTools.updateClassTaughtButton();
  teacher.updateTeacherTip();
  updateRoleUI();
  updateTtsButtons();
  document.querySelectorAll('.jump-btn').forEach((b, i) => b.classList.toggle('active', i === 0));
  document.querySelectorAll('.step4-jump-chip').forEach((c, i) => c.classList.toggle('active', i === 0));
  practice.applyPracticeViewMode();
  if (teacher.isBoardMode()) teacher.setBoardStep('1');
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function showScenario(id) {
  const found = scenarios.find(s => s.id === id);
  if (found) showScenarioObject(found);
}

function showIntro(skipHashUpdate = false, options = {}) {
  stopSpeaking();
  practiceExtras.cancelBreathing();
  practiceExtras.cancelSpeakRehearsal();
  teacherTools.closeBoardPollPanel();
  teacherTools.closeBoardMemoPanel();
  setPracticeMoreOpen(false);
  clearTimeout(reflectionAutosaveTimer);
  practice.clearAutosaveTimer();
  if (!options.skipSave) {
    practice.saveCurrentStepInput();
    if (currentScenario && !memoryMode) {
      const val = (document.getElementById('reflection')?.value || '').trim();
      if (val) persistReflectionNow(true);
    }
  }
  if (teacher.isBoardMode()) teacher.toggleBoardMode(false);
  dismissCoverSilent();
  document.body.classList.remove('in-practice', 'guided-mode');
  document.getElementById('practice').classList.add('hidden');
  document.getElementById('intro').classList.remove('hidden');
  currentScenario = null;
  roleSwapped = false;
  swappedInCurrentScenario = false;
  if (!skipHashUpdate && (location.hash.startsWith('#scenario=') || location.hash.startsWith('#custom='))) {
    try {
      history.pushState({ hcEpoch: studentSessionEpoch }, '', `${location.pathname}${location.search}`);
    } catch {}
  }
  updateHomeExperience();
  explore.refreshCurrentList();
  const targetY = options.scrollToTop ? 0 : savedIntroScrollY;
  window.scrollTo({ top: targetY, behavior: 'auto' });
  requestAnimationFrame(() => {
    window.scrollTo({ top: targetY, behavior: 'auto' });
  });
}

function handleHashRoute() {
  // 공용 기기에서 '다음 학생 시작' 이후 브라우저 뒤로 가기로 이전 학생의 시나리오/공유 이력이 다시 열리는 것을 차단한다.
  if (
    studentSessionEpoch > 0
    && history.state
    && typeof history.state.hcEpoch === 'number'
    && history.state.hcEpoch < studentSessionEpoch
  ) {
    try {
      history.replaceState({ hcEpoch: studentSessionEpoch }, '', `${location.pathname}${location.search}`);
    } catch {}
    if (currentScenario) showIntro(true, { skipSave: true, scrollToTop: true });
    return;
  }

  // 해시 변경으로 #shared=1 이 들어온 경우에도 세션 전용 공용 기기 안전 모드를 자동 활성화한다.
  if (detectSharedUrlParam() && !sessionSharedLock) {
    sessionSharedLock = true;
    memoryMode = true;
    setMemoryModeFlag(true);
    const memoryEl = document.getElementById('memory-mode');
    if (memoryEl) memoryEl.checked = true;
    updateMemoryBanner();
    renderDashboard(false);
  }

  const deepMatch = location.hash.match(/^#(studio|challenge|emotions)(?:&|$)/);
  if (deepMatch) {
    dismissCoverSilent();
    document.getElementById('intro')?.classList.remove('hidden');
    if (currentScenario) showIntro(true, { skipSave: true });
    const target = deepMatch[1];
    if (target === 'studio') studentTools.openStudioModal();
    else if (target === 'challenge') studentTools.openChallengeModal();
    else if (target === 'emotions') studentTools.openEmotionGuideModal();
    return;
  }

  const customMatch = location.hash.match(/^#custom=([^&]+)/);
  if (customMatch) {
    const decoded = decodeCustomScenarioShare(customMatch[1]);
    if (decoded) {
      showScenarioObject(decoded);
      showToast('✨ 공유받은 우리 반 상황을 열었어요!');
      return;
    }
    try { history.replaceState({ hcEpoch: studentSessionEpoch }, '', `${location.pathname}${location.search}`); } catch {}
    dismissCoverSilent();
    document.getElementById('intro')?.classList.remove('hidden');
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
      try { history.replaceState({ hcEpoch: studentSessionEpoch }, '', `${location.pathname}${location.search}`); } catch {}
      if (currentScenario) showIntro(true);
      else {
        dismissCoverSilent();
        document.getElementById('intro')?.classList.remove('hidden');
      }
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

function syncPrintReflection(text) {
  const el = document.getElementById('print-reflection-text');
  if (el) {
    el.textContent = text && text.trim() ? text.trim() : '';
    el.classList.toggle('is-blank', !text || !text.trim());
  }
}

function goNextInSameCategory() {
  if (!currentScenario) return;
  practice.saveCurrentStepInput();
  const sameCat = scenarios.filter(s => s.category === currentScenario.category);
  const idx = sameCat.findIndex(s => s.id === currentScenario.id);
  const next = sameCat[(idx + 1) % sameCat.length];
  if (next) openScenario(next.id);
}

function goRandomScenario() {
  if (scenarios.length === 0) return;
  if (currentScenario) practice.saveCurrentStepInput();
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
  explore.refreshCurrentList();
  if (!failed) {
    showToast('↩️ 지웠던 연습 기록을 모두 복구했어요!');
  }
}

function clearAllHeartConnectingData() {
  clearTimeout(undoClearTimer);
  const snap = snapshotStudentProgressStorage();
  const hasSnapshot = Object.keys(snap).length > 0;
  wipeStudentProgressStorage();
  studentTools.resetStudioForm();
  const certNameEl = document.getElementById('cert-student-name');
  if (certNameEl) certNameEl.value = '';
  const printPort = document.getElementById('print-portfolio');
  if (printPort) printPort.innerHTML = '';
  welcomeForceOpen = false;
  rebuildScenarios(true);
  renderDashboard(false);
  explore.refreshCurrentList();

  if (hasSnapshot) {
    lastClearedSnapshot = snap;
    undoClearTimer = setTimeout(() => {
      lastClearedSnapshot = null;
    }, 10000);
    showToast('🧹 학생 연습 기록을 모두 지웠어요. (교사 자료는 유지돼요)', {
      actionLabel: '↩️ 되돌리기',
      duration: 10000,
      onAction: undoClearHeartConnectingData,
    });
  } else {
    showToast('🧹 학생 연습 기록을 모두 지웠어요. (교사 자료는 유지돼요)');
  }
}

// ===== 공용 태블릿 다음 학생 시작 =====
function switchToNextStudent() {
  clearTimeout(reflectionAutosaveTimer);
  clearTimeout(undoClearTimer);
  clearTimeout(saveMessageTimer);
  lastClearedSnapshot = null;
  explore.resetTransient();
  practice.resetTransient();
  teacher.resetTransient();
  practiceExtras.resetTransient();
  studentTools.resetTransient();
  teacherTools.resetTransient();
  resetCoverPebbleUI();

  stopSpeaking();
  setSettingsOpen(false);
  const activeModal = shell.getOpenModalId();
  if (activeModal) closeModal(activeModal);

  // 학생 개인 연습 기록만 비우고, 교사·학급 공용 자산(우리 반 상황·수업 체크·학급 약속)은 보존한다.
  wipeStudentProgressStorage();
  rebuildScenarios(true);

  currentScenario = null;
  roleSwapped = false;
  swappedInCurrentScenario = false;
  savedIntroScrollY = 0;
  welcomeForceOpen = false;

  const refEl = document.getElementById('reflection');
  if (refEl) refEl.value = '';
  updateCharCounter('reflection-counter', 0, MAX_REFLECTION_LEN);
  const stepInputEl = document.getElementById('step-input');
  if (stepInputEl) stepInputEl.value = '';
  syncPrintReflection('');
  practice.syncPrintSteps();
  const printPort = document.getElementById('print-portfolio');
  if (printPort) printPort.innerHTML = '';
  ['import-backup-file', 'import-pack-file'].forEach(id => {
    const fileEl = document.getElementById(id);
    if (fileEl) fileEl.value = '';
  });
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

  studentSessionEpoch += 1;
  try {
    history.replaceState({ hcEpoch: studentSessionEpoch }, '', `${location.pathname}${location.search}`);
  } catch {}

  showIntro(true, { skipSave: true, scrollToTop: true });
  explore.resetAllFilters();
  renderDashboard(false);
  teacherTools.updateClassTaughtButton();
  showToast('👤 이전 학생의 입력과 연습 기록을 비웠어요. (교사 상황·수업 체크·학급 약속은 유지돼요)', { duration: 4000 });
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
    practice.saveCurrentStepInput();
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
    practice.initPracticeSteps(currentScenario.id);
    updateFavButton();
    teacherTools.updateClassTaughtButton();
    renderPostMoodUI();
  }

  renderDashboard(false);
  explore.refreshCurrentList();
  setSettingsOpen(false);
  showToast(`📂 기록 복원 완료! 본 상황 ${res.opened}개 · 완료 ${res.completed}개 · 성찰 ${res.reflections}개`, { duration: 4000 });
  return res;
}

// ===== v14 도메인별 UI 컨트롤러 연결 (explore · practice · practice-extras · student-tools · teacher · teacher-tools) =====
function pickMissionScenarioId(category = null) {
  const completedSet = new Set(getCompleted());
  const pool = category ? scenarios.filter(s => s.category === category) : scenarios;
  const uncompletedRec = pool.find(s => s.teaching?.recommended && !completedSet.has(s.id));
  if (uncompletedRec) return uncompletedRec.id;
  const uncompletedAny = pool.find(s => !completedSet.has(s.id));
  if (uncompletedAny) return uncompletedAny.id;
  return pool[0]?.id || scenarios[0]?.id || null;
}

const explore = createExploreController({
  getScenarios: () => scenarios,
  getBaseScenarios: () => baseScenarios,
  isMemoryMode: () => memoryMode,
  isTeacherMode: () => Boolean(document.getElementById('teacher-mode')?.checked),
  getClassTaughtMap: loadClassTaughtMap,
  getOpened,
  getCompleted,
  getFavorites,
  getAllReflectionIds,
  getReflectionMetaMap,
  buildSearchBlob,
  syncTabSelection,
  openScenario,
  showToast,
  triggerPortfolioPrintHtml,
});

const practice = createPracticeController({
  getCurrentScenario: () => currentScenario,
  isGuidedMode: () => guidedMode,
  isBoardMode: () => teacher.isBoardMode(),
  isMemoryMode: () => memoryMode,
  stopSpeaking,
  showToast,
  celebrateSparkles,
  updateCharCounter,
  persistReflectionNow,
  renderDashboard,
  onSyncBranchDraft: () => practiceExtras.syncBranchWithUserDraft(),
  onSyncSpeechCoach: () => practiceExtras.updateSpeechCoachUI(),
  onCancelBreathing: () => practiceExtras.cancelBreathing(),
  onCancelSpeakRehearsal: () => practiceExtras.cancelSpeakRehearsal(),
  onHighlightBreathing: (active) => practiceExtras.highlightBreathingOffer(active),
  onToggleBreathing: (open) => practiceExtras.toggleBreathingBox(open),
});

const teacher = createTeacherController({
  getScenarios: () => scenarios,
  getCustomScenarios: () => customScenarios,
  setCustomScenarios: (list) => { customScenarios = list; },
  getCurrentScenario: () => currentScenario,
  setCurrentScenario: (sc) => { currentScenario = sc; },
  isMemoryMode: () => memoryMode,
  isSoundEnabled: () => soundEnabled,
  buildSearchBlob,
  orderForAllView: (items) => explore.orderForAllView(items),
  getTodayRecommendedScenario: () => explore.getTodayRecommendedScenario(),
  getCurrentFilter: () => explore.getCurrentFilter(),
  renderScenarioList: (cat) => explore.renderScenarioList(cat),
  refreshCurrentList: () => explore.refreshCurrentList(),
  rebuildScenarios,
  renderDashboard,
  saveSettings,
  syncTabSelection,
  showToast,
  openModal,
  closeModal,
  openScenario,
  showScenario,
  showIntro,
  speakText,
  triggerPortfolioPrintHtml,
  applyPracticeViewMode: () => practice.applyPracticeViewMode(),
  closeBoardPollPanel: () => teacherTools.closeBoardPollPanel(),
  closeBoardMemoPanel: () => teacherTools.closeBoardMemoPanel(),
  updateClassTaughtButton: () => teacherTools.updateClassTaughtButton(),
  updateClassTaughtBadge: () => teacherTools.updateClassTaughtBadge(),
});

const practiceExtras = createPracticeExtrasController({
  getStepInputs: () => practice.getStepInputs(),
  getCurrentScenario: () => currentScenario,
  applyCoachSuggestedFix: (text) => practice.applyCoachSuggestedFix(text),
  showToast,
  celebrateSparkles,
  completeWeeklyMission,
  openModal,
  closeModal,
  isTtsSupported,
  speakText,
  stopSpeaking,
  isRoleSwapped: () => roleSwapped,
});

const studentTools = createStudentToolsController({
  getScenarios: () => scenarios,
  openModal,
  closeModal,
  isMemoryMode: () => memoryMode,
  openScenario,
  setWizardStep: (step, scroll) => practice.setWizardStep(step, scroll),
  pickMissionScenarioId,
  filterByEmotionFromGuide: (emotion) => {
    if (currentScenario) showIntro(false, { skipSave: false });
    explore.filterByEmotionFromGuide(emotion);
  },
  isTtsSupported,
  speakText,
  stopSpeaking,
  showToast,
  celebrateSparkles,
  completeWeeklyMission,
  recordTodayActivity: () => {
    if (!memoryMode) {
      recordTodayActivity();
      studentTools.renderStreakWidget();
    }
  },
  triggerPortfolioPrintHtml,
  getOpened,
  getCompleted,
  getReflectionIds: getAllReflectionIds,
  getMoodShiftMap,
  getUnlockedBadges: () => computeBadges(
    getOpened(),
    getCompleted(),
    getAllReflectionIds().length,
    getAllPracticedStepsCount()
  ).filter(b => b.unlocked).map(b => b.id),
});

const teacherTools = createTeacherToolsController({
  getScenarios: () => scenarios,
  getCurrentScenario: () => currentScenario,
  getCustomScenarios: () => customScenarios,
  setCustomScenarios: (list) => { customScenarios = list; },
  isMemoryMode: () => memoryMode,
  openModal,
  closeModal,
  openScenario,
  startLesson: (minutes) => teacher.startLesson(minutes),
  enableTeacherBoardForScenario: (id) => teacher.enableTeacherBoardForScenario(id),
  rebuildScenarios,
  renderDashboard,
  refreshCurrentList: () => explore.refreshCurrentList(),
  showToast,
  celebrateSparkles,
  triggerPortfolioPrintHtml,
});

// ===== 이벤트 바인딩 (도메인별 5개 모듈형 바인더로 분리) =====
function bindHomeAndSettingsEvents() {
  document.getElementById('sw-reload-btn')?.addEventListener('click', () => location.reload());

  document.getElementById('garden-next-cat-btn')?.addEventListener('click', e => {
    const cat = e.currentTarget.dataset.cat;
    const targetId = pickMissionScenarioId(cat);
    if (targetId) {
      openScenario(targetId);
      showToast(`🌱 [${cat}] 영역의 첫 꽃을 피워 볼까요!`);
    }
  });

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

  // v15 포근한 마음 정원 메인 커버 인터랙션
  document.querySelectorAll('.cover-pebble').forEach(btn => {
    btn.addEventListener('click', () => selectCoverPebble(btn.dataset.coverPebble));
  });
  document.getElementById('cover-enter-btn')?.addEventListener('click', () => {
    enterWorkspaceFromCover({ emotion: selectedCoverEmotion });
  });
  document.getElementById('cover-challenge-btn')?.addEventListener('click', () => {
    enterWorkspaceFromCover({ openTool: 'challenge' });
  });
  document.getElementById('cover-studio-btn')?.addEventListener('click', () => {
    enterWorkspaceFromCover({ openTool: 'studio' });
  });
  document.getElementById('cover-emotion-btn')?.addEventListener('click', () => {
    enterWorkspaceFromCover({ openTool: 'emotions' });
  });
  document.getElementById('cover-teacher-btn')?.addEventListener('click', () => {
    enterWorkspaceFromCover({ openTool: 'teacher' });
  });
  document.getElementById('cover-skip-checkbox')?.addEventListener('change', e => {
    skipCover = e.target.checked;
    if (!sessionSharedLock) {
      persistedSkipCover = skipCover;
      saveSettings();
    }
    showToast(skipCover
      ? '⚡ 다음부터 바로 연습실로 열도록 저장했어요. (상단 로고·설정에서 언제든 다시 열 수 있어요)'
      : '🌱 다음에도 포근한 마음 정원 첫 화면으로 맞이할게요.');
  });
  document.getElementById('open-cover-btn')?.addEventListener('click', () => {
    showGardenCover(true);
  });
  const headerHomeEl = document.getElementById('header-home-title');
  headerHomeEl?.addEventListener('click', () => showGardenCover(true));
  headerHomeEl?.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      showGardenCover(true);
    }
  });

  document.getElementById('welcome-reopen-btn')?.addEventListener('click', () => {
    welcomeForceOpen = true;
    if (coverActive) {
      enterWorkspaceFromCover({ scrollToTop: true });
      return;
    }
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

  document.getElementById('sound-toggle-btn')?.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    applySoundToggleUI();
    saveSettings();
    showToast(soundEnabled ? '🔔 타이머·알림 효과음을 켰어요.' : '🔕 조용한 교실 모드: 효과음을 껐어요.');
  });

  document.getElementById('memory-mode')?.addEventListener('change', e => {
    sessionSharedLock = false;
    persistedMemoryMode = e.target.checked;
    memoryMode = e.target.checked;
    setMemoryModeFlag(memoryMode);
    if (memoryMode) {
      clearTimeout(reflectionAutosaveTimer);
      practice.clearAutosaveTimer();
    }
    rebuildScenarios(!memoryMode);
    updateMemoryBanner();
    saveSettings();
    renderDashboard(false);
    explore.refreshCurrentList();
    if (currentScenario) setAutosaveStatus(memoryMode ? '🔒 공용 기기 모드' : '', false);
    showToast(memoryMode ? '🔒 공용 기기(기록 안 함) 모드를 켰어요.' : '✅ 이 기기에 연습 기록을 저장해요.');
  });

  shell.bindToastEvents();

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
}

function bindPracticeEvents() {
  document.getElementById('back-btn')?.addEventListener('click', () => showIntro(false));
  document.getElementById('practice-more-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    const isOpen = document.getElementById('practice-more-menu')?.classList.contains('is-open');
    setPracticeMoreOpen(!isOpen);
  });
  document.getElementById('practice-more-menu')?.addEventListener('click', e => {
    if (e.target.closest('button')) setPracticeMoreOpen(false);
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('.practice-more-wrap')) setPracticeMoreOpen(false);
  });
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

  document.getElementById('view-mode-toggle-btn')?.addEventListener('click', () => {
    guidedMode = !guidedMode;
    saveSettings();
    practice.applyPracticeViewMode();
    showToast(guidedMode ? '✨ 1단계씩 차근차근 모드로 바꿨어요.' : '📄 전체 한눈에 보기 모드로 바꿨어요.');
  });

  // Step 4 TTS · 말풍선 개별 듣기(화자 음높이 구분) · 1인 번갈아 역할극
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
    const pitch = sc.role === '나' ? 1.06 : 0.92;
    speakText((sc.lines || []).join(' '), `bubble_${idx}`, { bubbleIndex: idx, pitch });
  });

  document.getElementById('roleplay-turn-btn')?.addEventListener('click', toggleRoleplayTurnMode);
  document.getElementById('roleplay-next-btn')?.addEventListener('click', handleRoleplayNext);
  document.getElementById('roleplay-stop-btn')?.addEventListener('click', () => {
    stopSpeaking(false);
    showToast('🎭 번갈아 말하기 연습을 마쳤어요.');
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
    practice.updateJumpNavCompletion();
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
    const now = Date.now();
    if (now - lastSaveClickAt < 350) return;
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
    lastSaveClickAt = now;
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
    practice.saveCurrentStepInput();
    practice.syncPrintSteps();
    syncPrintReflection(document.getElementById('reflection')?.value || '');
    window.print();
  });

  document.getElementById('finish-practice-btn')?.addEventListener('click', () => {
    if (!currentScenario) return;
    const now = Date.now();
    if (now - lastFinishClickAt < 350) return;
    lastFinishClickAt = now;
    practice.saveCurrentStepInput();
    const refEl = document.getElementById('reflection');
    if (refEl && !refEl.value.trim()) {
      const assembled = practice.buildDialogueSummaryText();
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

function bindModalCommonEvents() {
  document.getElementById('scenario-qr-btn')?.addEventListener('click', openScenarioQrModal);
  document.getElementById('board-qr-btn')?.addEventListener('click', openScenarioQrModal);
  document.getElementById('scenario-qr-shared-toggle')?.addEventListener('change', renderScenarioQrModal);
  document.getElementById('close-scenario-qr-btn')?.addEventListener('click', () => closeModal('scenario-qr-modal'));
  document.getElementById('scenario-qr-copy-btn')?.addEventListener('click', async () => {
    const includeShared = Boolean(document.getElementById('scenario-qr-shared-toggle')?.checked);
    const shareUrl = getCurrentScenarioShareUrl(includeShared);
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast(includeShared ? '🔒 공용 태블릿 안전 링크(?shared=1)를 복사했어요!' : '🔗 이 상황의 링크를 복사했어요!');
    } catch {
      showToast('링크 복사에 실패했어요. 주소창 링크를 복사해 주세요.');
    }
  });

  document.getElementById('reset-data-btn')?.addEventListener('click', () => openModal('reset-modal'));
  document.getElementById('settings-reset-btn')?.addEventListener('click', () => openModal('reset-modal'));
  document.getElementById('cancel-reset-btn')?.addEventListener('click', () => closeModal('reset-modal'));
  document.getElementById('confirm-reset-btn')?.addEventListener('click', () => {
    closeModal('reset-modal');
    clearAllHeartConnectingData();
  });

  shell.bindModalBackdropClose([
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
    'growth-report-modal',
    'pledge-modal',
    'family-guide-modal',
    'studio-modal',
    'class-log-modal',
    'emotion-guide-modal',
  ]);
}

function setPracticeMoreOpen(open) {
  const menu = document.getElementById('practice-more-menu');
  const btn = document.getElementById('practice-more-btn');
  if (menu) menu.classList.toggle('is-open', Boolean(open));
  if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function bindGlobalKeyboardAndLifecycle() {
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && settingsOpen) {
      setSettingsOpen(false);
      document.getElementById('settings-btn')?.focus();
      return;
    }
    if (e.key === 'Escape' && document.getElementById('practice-more-menu')?.classList.contains('is-open')) {
      setPracticeMoreOpen(false);
      document.getElementById('practice-more-btn')?.focus();
      return;
    }
    if (e.key === 'Escape' && explore.closeMobileFilterDrawer()) {
      document.getElementById('mobile-filter-toggle-btn')?.focus();
      return;
    }

    const activeModalId = shell.getOpenModalId();
    if (activeModalId) {
      if (e.key === 'Escape') {
        closeModal(activeModalId);
        return;
      }
      if (activeModalId === 'challenge-modal' && studentTools.handleChallengeKeydown(e)) {
        return;
      }
      if (shell.handleModalTabTrap(e)) {
        return;
      }
    }

    // WAI-ARIA role="tablist" 좌우/Home/End 키보드 탐색 지원
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) && !e.altKey && !e.ctrlKey && !e.metaKey) {
      const tablist = document.activeElement?.closest('[role="tablist"]');
      if (tablist) {
        const tabs = [...tablist.querySelectorAll('[role="tab"]:not([disabled])')]
          .filter(el => el.offsetParent !== null);
        const idx = tabs.indexOf(document.activeElement);
        if (idx >= 0 && tabs.length > 1) {
          e.preventDefault();
          let nextIdx = idx;
          if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
          else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
          else if (e.key === 'Home') nextIdx = 0;
          else if (e.key === 'End') nextIdx = tabs.length - 1;
          tabs[nextIdx].focus();
          tabs[nextIdx].click();
          return;
        }
      }
    }

    const inField = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (!currentScenario && !inField && e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const searchEl = document.getElementById('search-input');
      if (searchEl) {
        e.preventDefault();
        searchEl.focus();
        searchEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    if (teacher.isBoardMode() && currentScenario && !inField) {
      const order = ['1', '2', '3', 'all'];
      const idx = order.indexOf(teacher.getBoardStep());
      if (e.key === 'ArrowRight' && idx < order.length - 1) {
        e.preventDefault();
        teacher.setBoardStep(order[idx + 1]);
      } else if (e.key === 'ArrowLeft' && idx > 0) {
        e.preventDefault();
        teacher.setBoardStep(order[idx - 1]);
      } else if (e.key === ' ' && !e.repeat) {
        e.preventDefault();
        speakText(`${currentScenario.title}. ${currentScenario.situation}`, 'situation');
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        teacher.startLesson(5);
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        teacherTools.toggleBoardPollPanel();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        teacherTools.toggleBoardMemoPanel();
      }
      return;
    }

    if (guidedMode && !teacher.isBoardMode() && currentScenario && e.altKey && !inField) {
      const curWiz = practice.getWizardStep();
      if (e.key === 'ArrowRight' && curWiz < 4) {
        e.preventDefault();
        practice.saveCurrentStepInput();
        practice.setWizardStep(curWiz + 1);
      } else if (e.key === 'ArrowLeft' && curWiz > 1) {
        e.preventDefault();
        practice.saveCurrentStepInput();
        practice.setWizardStep(curWiz - 1);
      }
    }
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
      practice.saveCurrentStepInput();
      const val = (document.getElementById('reflection')?.value || '').trim();
      if (val) persistReflectionNow(true);
    }
  });

  window.addEventListener('popstate', handleHashRoute);
  window.addEventListener('hashchange', handleHashRoute);
}

function setupEventHandlers() {
  bindHomeAndSettingsEvents();
  explore.bindEvents();
  bindPracticeEvents();
  practice.bindEvents();
  practiceExtras.bindEvents();
  studentTools.bindEvents();
  teacher.bindEvents();
  teacherTools.bindEvents();
  bindModalCommonEvents();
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
  renderClassPledgeCanvas,
  renderStudioCardCanvas: studentTools.renderStudioCardCanvas,
  analyzeSpeechWarmth,
  buildGrowthReportData,
  buildCustomPackPayload: (name) => teacherTools.buildCustomPackPayload(name),
  importCustomPackJson: (rawText) => teacherTools.handleImportCustomPack(rawText),
};

// 초기 실행
try {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  history.replaceState({ hcEpoch: studentSessionEpoch }, '', location.href);
} catch {}
migrateLegacyStorage();
loadSettings();
setupEventHandlers();
explore.updateEmotionToggleUI();
updateOnlineStatus(false);
loadScenarios();
