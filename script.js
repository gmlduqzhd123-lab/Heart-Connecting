// 마음잇기 AI — 메인 앱 오케스트레이션 (v11: 10초 호흡 · 내 말 TTS/소리 내어 말하기 · 전자칠판 투표 바 · 가정 연계 A4 가이드 · 모바일 도구 팝오버 · 모듈형 CSS/JS 아키텍처)
import {
  STORAGE_PREFIX,
  STORAGE_KEYS,
  POST_MOOD_OPTIONS,
  MAX_REFLECTION_LEN,
  FONT_SIZE_LABELS,
  THEME_MODES,
  TTS_RATES,
  CATEGORY_ORDER,
  lessonPresets,
  encourageMessages,
  teacherTips,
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
} from './js/mind-card.js';
import {
  applyCustomTemplate,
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
import { analyzeSpeechWarmth } from './js/speech-coach.js';
import { renderClassPledgeCanvas } from './js/class-pledge.js';
import { buildGrowthReportData } from './js/growth-report.js';
import { createExploreController } from './js/explore-ui.js';
import { createPracticeController } from './js/practice-ui.js';
import { createFeaturesController } from './js/features-ui.js';

let baseScenarios = [];
let customScenarios = [];
let scenarios = [];
let cachedValidIds = new Set();
let cachedValidIdsLen = -1;

let currentScenario = null;
let roleSwapped = false;
let swappedInCurrentScenario = false;

let memoryMode = false;
let fontSizeLevel = 0; // 0..2
let themeIndex = 0; // 0: default, 1: dark, 2: contrast
let ttsRateIndex = 1; // 0: slow, 1: normal, 2: fast
let soundEnabled = true;
let boardMode = false;
let boardStep = '1';
let savedIntroScrollY = 0;

// 처음 이용자 친화 & 설정 UI 상태
let welcomeForceOpen = false;
let guidedMode = true;
let settingsOpen = false;

// 커스텀 편집 · 삭제 Undo · 묶음 인쇄 상태
let editingCustomId = null;
let lastDeletedCustom = null;
let undoCustomDeleteTimer = null;
let bundleSelectedIds = new Set();

let lessonTimer = null;
let lessonTotalSeconds = 0;
let lessonRemaining = 0;
let lessonPaused = false;
let lessonPresetMinutes = 0;
let toastTimer = null;
let toastActionHandler = null;
let reflectionAutosaveTimer = null;
let saveMessageTimer = null;
let lastClearedSnapshot = null;
let undoClearTimer = null;
let lastCelebrationAt = 0;
let lastStorageWarnAt = 0;

let lastFocusedBeforeModal = null;
let openModalId = null;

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

function applySoundToggleUI() {
  const btn = document.getElementById('sound-toggle-btn');
  if (!btn) return;
  btn.textContent = soundEnabled ? '🔔 켜짐' : '🔕 꺼짐';
  btn.setAttribute('aria-pressed', soundEnabled ? 'true' : 'false');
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
}

function saveSettings() {
  const teacherEl = document.getElementById('teacher-mode');
  setStorage(STORAGE_KEYS.settings, {
    teacherMode: Boolean(teacherEl?.checked),
    memoryMode,
    fontSizeLevel,
    themeIndex,
    ttsRateIndex,
    soundEnabled,
    guidedMode,
  });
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
  if (id === 'roulette-modal') {
    features.cancelRoulette();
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

// ===== 공통 탭 선택 · 포트폴리오/묶음 인쇄 유틸 =====
function syncTabSelection(selector, isMatchFn) {
  document.querySelectorAll(selector).forEach(btn => {
    const active = Boolean(isMatchFn(btn));
    btn.classList.toggle('active', active);
    if (btn.getAttribute('role') === 'tab') {
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }
  });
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
    explore.renderTodayRecommend();
    renderLessonPresets();
    features.renderCourseGrid();
    updateModeUI();
    updateTtsButtons();
    updateHomeExperience();
    explore.renderScenarioList('all');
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
  practice.clearAutosaveTimer();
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
  practice.initStep1Checkin();
  features.closeGlossaryTip();
  practice.renderCompareCard();
  renderScripts(false);
  practice.initPracticeSteps(id);
  features.initBranchSimulation(currentScenario);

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
  updateTeacherTip();
  updateRoleUI();
  updateTtsButtons();
  document.querySelectorAll('.jump-btn').forEach((b, i) => b.classList.toggle('active', i === 0));
  practice.applyPracticeViewMode();
  if (boardMode) setBoardStep('1');
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function showScenario(id) {
  const found = scenarios.find(s => s.id === id);
  if (found) showScenarioObject(found);
}

function showIntro(skipHashUpdate = false, options = {}) {
  stopSpeaking();
  features.cancelBreathing();
  features.cancelSpeakRehearsal();
  features.closeBoardPollPanel();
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
  explore.refreshCurrentList();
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
  practice.applyPracticeViewMode();
  if (boardMode) {
    setBoardStep('1');
  } else {
    features.closeBoardPollPanel();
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
    target = explore.getTodayRecommendedScenario() || scenarios[0];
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
    : explore.orderForAllView(scenarios);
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
  if (!soundEnabled) return;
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
  const snap = snapshotProgressStorage();
  const hasSnapshot = Object.keys(snap).length > 0;
  wipeProgressStorage(false);
  welcomeForceOpen = false;
  rebuildScenarios(true);
  renderDashboard(false);
  explore.refreshCurrentList();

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
  clearTimeout(undoClearTimer);
  clearTimeout(undoCustomDeleteTimer);
  clearTimeout(saveMessageTimer);
  lastClearedSnapshot = null;
  lastDeletedCustom = null;
  editingCustomId = null;
  explore.resetTransient();
  practice.resetTransient();
  features.resetAllTransient();

  stopSpeaking();
  setSettingsOpen(false);
  if (openModalId) closeModal(openModalId);
  if (boardMode) toggleBoardMode(false);

  wipeProgressStorage(false);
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
  explore.resetAllFilters();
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
    renderPostMoodUI();
  }

  renderDashboard(false);
  explore.refreshCurrentList();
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
  explore.refreshCurrentList();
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
  explore.refreshCurrentList();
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
  if (explore.getCurrentFilter() === 'custom' && customScenarios.length === 0) {
    syncTabSelection('.filter-btn', b => b.dataset.category === 'all');
    explore.renderScenarioList('all');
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

// ===== v11 도메인별 UI 컨트롤러 연결 (explore-ui · practice-ui · features-ui) =====
function enableTeacherBoardForScenario(scenarioId) {
  const teacherEl = document.getElementById('teacher-mode');
  if (teacherEl && !teacherEl.checked) {
    teacherEl.checked = true;
    updateModeUI();
    saveSettings();
  }
  openScenario(scenarioId);
  toggleBoardMode(true);
}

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
  isBoardMode: () => boardMode,
  isMemoryMode: () => memoryMode,
  stopSpeaking,
  showToast,
  celebrateSparkles,
  updateCharCounter,
  persistReflectionNow,
  renderDashboard,
  onSyncBranchDraft: () => features.syncBranchWithUserDraft(),
  onSyncSpeechCoach: () => features.updateSpeechCoachUI(),
  onCancelBreathing: () => features.cancelBreathing(),
  onCancelSpeakRehearsal: () => features.cancelSpeakRehearsal(),
  onHighlightBreathing: (active) => features.highlightBreathingOffer(active),
  onToggleBreathing: (open) => features.toggleBreathingBox(open),
});

const features = createFeaturesController({
  getStepInputs: () => practice.getStepInputs(),
  getCurrentScenario: () => currentScenario,
  applyCoachSuggestedFix: (text) => practice.applyCoachSuggestedFix(text),
  showToast,
  celebrateSparkles,
  completeWeeklyMission,
  getScenarios: () => scenarios,
  openModal,
  closeModal,
  isMemoryMode: () => memoryMode,
  openScenario,
  setWizardStep: (step, scroll) => practice.setWizardStep(step, scroll),
  pickMissionScenarioId,
  isTtsSupported,
  speakText,
  startLesson,
  enableTeacherBoardForScenario,
  triggerPortfolioPrintHtml,
  isRoleSwapped: () => roleSwapped,
  getCustomScenarios: () => customScenarios,
  setCustomScenarios: (list) => { customScenarios = list; },
  rebuildScenarios,
  renderDashboard,
  refreshCurrentList: () => explore.refreshCurrentList(),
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

  document.getElementById('save-shared-custom-btn')?.addEventListener('click', saveSharedCustomScenarioToLocal);
  document.getElementById('edit-custom-btn')?.addEventListener('click', openEditCurrentCustomModal);
  document.getElementById('delete-custom-btn')?.addEventListener('click', deleteCurrentCustomScenario);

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
    practice.saveCurrentStepInput();
    practice.syncPrintSteps();
    syncPrintReflection(document.getElementById('reflection')?.value || '');
    window.print();
  });

  document.getElementById('finish-practice-btn')?.addEventListener('click', () => {
    if (!currentScenario) return;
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
  document.querySelectorAll('[data-custom-template]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (applyCustomTemplate(btn.dataset.customTemplate)) {
        showToast('⚡ 빠른 템플릿을 채웠어요! 우리 반에 맞게 조금만 다듬어 보세요.');
      }
    });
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
  document.getElementById('board-tts-btn')?.addEventListener('click', () => {
    if (!currentScenario) return;
    speakText(`${currentScenario.title}. ${currentScenario.situation}`, 'situation');
  });
  document.getElementById('board-timer5-btn')?.addEventListener('click', () => startLesson(5));
  document.getElementById('board-timer10-btn')?.addEventListener('click', () => startLesson(10));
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
    'growth-report-modal',
    'pledge-modal',
    'family-guide-modal',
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
      return;
    }
    if (e.key === 'Escape' && document.getElementById('practice-more-menu')?.classList.contains('is-open')) {
      setPracticeMoreOpen(false);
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
    if (!currentScenario && !inField && e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const searchEl = document.getElementById('search-input');
      if (searchEl) {
        e.preventDefault();
        searchEl.focus();
        searchEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    if (boardMode && currentScenario && !inField) {
      const order = ['1', '2', '3', 'all'];
      const idx = order.indexOf(boardStep);
      if (e.key === 'ArrowRight' && idx < order.length - 1) {
        e.preventDefault();
        setBoardStep(order[idx + 1]);
      } else if (e.key === 'ArrowLeft' && idx > 0) {
        e.preventDefault();
        setBoardStep(order[idx - 1]);
      } else if (e.key === ' ' && !e.repeat) {
        e.preventDefault();
        speakText(`${currentScenario.title}. ${currentScenario.situation}`, 'situation');
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        startLesson(5);
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        features.toggleBoardPollPanel();
      }
      return;
    }

    if (guidedMode && !boardMode && currentScenario && e.altKey && !inField) {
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
      practice.saveCurrentStepInput();
      const val = (document.getElementById('reflection')?.value || '').trim();
      if (val) persistReflectionNow(true);
    }
  });

  window.addEventListener('hashchange', handleHashRoute);
}

function setupEventHandlers() {
  bindHomeAndSettingsEvents();
  explore.bindEvents();
  bindPracticeEvents();
  practice.bindEvents();
  bindTeacherAndModalEvents();
  features.bindEvents();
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
  analyzeSpeechWarmth,
  buildGrowthReportData,
  buildCustomPackPayload: (name) => features.buildCustomPackPayload(name),
  importCustomPackJson: (rawText) => features.handleImportCustomPack(rawText),
};

// 초기 실행
migrateLegacyStorage();
loadSettings();
setupEventHandlers();
explore.updateEmotionToggleUI();
updateOnlineStatus(false);
loadScenarios();
