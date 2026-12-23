// 마음잇기 AI — 메인 앱 로직
const STORAGE_PREFIX = 'hc_';
const STORAGE_KEYS = {
  opened: `${STORAGE_PREFIX}opened`,
  favorites: `${STORAGE_PREFIX}favorites`,
  settings: `${STORAGE_PREFIX}settings`,
  swappedCount: `${STORAGE_PREFIX}swapped_count`,
  migrated: `${STORAGE_PREFIX}migrated_v2`,
};

let scenarios = [];
let currentScenario = null;
let currentFilter = 'all';
let showingFavorites = false;
let showingReflections = false;
let displayLimit = 12;
let roleSwapped = false;
let searchQuery = '';
let currentStep = 1;
let stepInputs = { 1: '', 2: '', 3: '' };
let memoryMode = false;
let fontSizeLevel = 0; // 0: 보통, 1: 크게, 2: 아주 크게
let boardMode = false;

let lessonTimer = null;
let lessonTotalSeconds = 0;
let lessonRemaining = 0;
let lessonPaused = false;
let lessonPresetMinutes = 0;
let toastTimer = null;

const FONT_SIZE_LABELS = ['가 보통', '가 크게', '가 아주 크게'];
const CATEGORY_ORDER = ['친구 관계', '모둠 활동', '수업 중', '놀이터', '급식시간', '쉬는 시간'];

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
  10: '10분 수업: 상황 1개 → 3단계 말하기 → 역할 바꾸기 → 짧은 성찰',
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

function showToast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.add('hidden');
  }, 2600);
}

// 같은 도메인(gmlduqzhd123-lab.github.io)의 다른 엽쌤 앱과 충돌을 막기 위해 hc_ 접두어 사용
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
  } catch {
    // localStorage 접근 불가 환경(프라이빗 모드 등)에서는 조용히 무시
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
  if (memoryMode && key !== STORAGE_KEYS.settings) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function getReflectionKey(id) {
  return `${STORAGE_PREFIX}reflection_${id}`;
}

function getStepsKey(id) {
  return `${STORAGE_PREFIX}steps_${id}`;
}

function getAllReflectionIds() {
  if (memoryMode) return [];
  const ids = [];
  try {
    const prefix = `${STORAGE_PREFIX}reflection_`;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        const val = (localStorage.getItem(key) || '').trim();
        if (val) ids.push(key.slice(prefix.length));
      }
    }
  } catch {}
  return ids;
}

function getAllPracticedStepsCount() {
  if (memoryMode) return 0;
  let count = 0;
  try {
    const prefix = `${STORAGE_PREFIX}steps_`;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) {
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
  applyFontSize();
  updateMemoryBanner();
}

function saveSettings() {
  const teacherEl = document.getElementById('teacher-mode');
  setStorage(STORAGE_KEYS.settings, {
    teacherMode: Boolean(teacherEl?.checked),
    memoryMode,
    fontSizeLevel,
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

// 추천 시나리오(24개)를 6개 카테고리에서 번갈아 배치해 첫 화면부터 모든 영역이 골고루 보이게 정렬
function orderForAllView(items) {
  const recommended = items.filter(s => s.teaching?.recommended);
  const regular = items.filter(s => !s.teaching?.recommended);

  const interleave = (list) => {
    const buckets = CATEGORY_ORDER.map(cat => list.filter(s => s.category === cat));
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
  try {
    const res = await fetch('scenarios.json');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data.scenarios || !Array.isArray(data.scenarios) || data.scenarios.length === 0) {
      throw new Error('empty or invalid data');
    }
    scenarios = data.scenarios;
    renderDashboard();
    renderTodayRecommend();
    renderLessonPresets();
    updateModeUI();
    renderScenarioList('all');
    handleHashRoute();
  } catch {
    listEl.innerHTML =
      '<p style="text-align:center; color:#c00;">상황 자료를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.</p>' +
      '<button type="button" onclick="location.reload()" class="load-more-btn">다시 시도</button>';
    document.getElementById('stats').textContent = '자료를 불러오지 못했습니다.';
    document.getElementById('today-card').innerHTML = '<p>추천 자료를 준비 중입니다.</p>';
  }
}

function getOpened() {
  const validIds = new Set(scenarios.map(s => s.id));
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

function getFavorites() {
  const validIds = new Set(scenarios.map(s => s.id));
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
  renderDashboard();
  showToast(adding ? '⭐ 즐겨찾기에 저장했어요.' : '즐겨찾기에서 뺐어요.');
}

function updateFavButton() {
  const btn = document.getElementById('fav-btn');
  if (!currentScenario || !btn) return;
  const isFav = getFavorites().includes(currentScenario.id);
  btn.textContent = isFav ? '★ 즐겨찾기됨' : '☆ 즐겨찾기';
  btn.classList.toggle('active', isFav);
}

function renderAchievements(openedIds, reflectionCount, stepsCount) {
  const el = document.getElementById('achievement');
  if (!el) return;
  if (memoryMode) {
    el.classList.add('hidden');
    return;
  }

  const openedSet = new Set(openedIds);
  const categoriesCovered = new Set(
    scenarios.filter(s => openedSet.has(s.id)).map(s => s.category)
  ).size;
  const swappedCount = Number(getStorage(STORAGE_KEYS.swappedCount, 0)) || 0;

  const badges = [
    { icon: '🌱', label: '첫 발걸음', unlocked: openedIds.length >= 1 },
    { icon: '💬', label: '마음 표현가', unlocked: stepsCount >= 1 },
    { icon: '🔄', label: '입장 바꾸기', unlocked: swappedCount >= 1 },
    { icon: '✍️', label: '성찰 기록가', unlocked: reflectionCount >= 1 },
    { icon: '🌟', label: '공감 탐험가', unlocked: openedIds.length >= 5 },
    { icon: '🏆', label: '6개 영역 정복', unlocked: categoriesCovered >= 6 },
  ];

  const unlocked = badges.filter(b => b.unlocked);
  if (unlocked.length === 0) {
    el.innerHTML = '<span class="achievement-hint">상황을 하나 골라 연습하면 첫 배지(🌱)를 받을 수 있어요!</span>';
    el.classList.remove('hidden');
    return;
  }

  el.innerHTML = unlocked
    .map(b => `<span class="badge-pill">${b.icon} ${escapeHtml(b.label)}</span>`)
    .join('');
  el.classList.remove('hidden');
}

function renderDashboard() {
  const opened = getOpened();
  const reflectionCount = getAllReflectionIds().length;
  const stepsCount = getAllPracticedStepsCount();
  const favs = getFavorites().length;
  const total = scenarios.length;

  const statsEl = document.getElementById('stats');
  if (statsEl) {
    const modeSuffix = memoryMode ? ' · 기록 안 함' : '';
    statsEl.textContent = `본 상황 ${opened.length}/${total}개 · 성찰 ${reflectionCount}개 · 즐겨찾기 ${favs}개${modeSuffix}`;
  }

  const fillEl = document.getElementById('overall-progress-fill');
  if (fillEl) {
    const pct = total > 0 ? Math.min(100, Math.round((opened.length / total) * 100)) : 0;
    fillEl.style.width = `${pct}%`;
  }

  renderAchievements(opened, reflectionCount, stepsCount);
}

function formatPreview(text, maxLen) {
  const clean = String(text || '').trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}...` : clean;
}

function renderTodayRecommend() {
  if (scenarios.length === 0) return;
  const recommended = scenarios.filter(s => s.teaching?.recommended);
  const pool = recommended.length > 0 ? recommended : scenarios;
  const now = new Date();
  const daySeed = now.getFullYear() * 372 + (now.getMonth() + 1) * 31 + now.getDate();
  const scenario = pool[daySeed % pool.length];
  const emotionTag = scenario.teaching?.emotion
    ? `<span class="emotion-badge">#${escapeHtml(scenario.teaching.emotion)}</span>`
    : '';

  document.getElementById('today-card').innerHTML = `
    <div class="scenario-item" data-id="${escapeHtml(scenario.id)}" style="margin:0;">
      <div class="top-row">
        <span class="cat-badge">${escapeHtml(scenario.category)}</span>
        ${emotionTag}
        <span class="item-title">${escapeHtml(scenario.title)} ⭐</span>
      </div>
      <div class="item-preview">${escapeHtml(formatPreview(scenario.situation, 75))}</div>
    </div>
  `;
  const card = document.querySelector('#today-card .scenario-item');
  if (card) card.addEventListener('click', () => openScenario(scenario.id));
}

function filterBySearch(items) {
  if (!searchQuery) return items;
  const q = searchQuery.toLowerCase().trim();
  return items.filter(s =>
    (s.title || '').toLowerCase().includes(q) ||
    (s.situation || '').toLowerCase().includes(q) ||
    (s.category || '').toLowerCase().includes(q) ||
    (s.teaching?.emotion || '').toLowerCase().includes(q) ||
    (Array.isArray(s.keywords) && s.keywords.some(k => String(k).toLowerCase().includes(q)))
  );
}

function renderProgressInfo(filtered, label) {
  const el = document.getElementById('progress-info');
  if (!el) return;
  const openedSet = new Set(getOpened());
  const practicedInView = filtered.filter(s => openedSet.has(s.id)).length;
  const total = filtered.length;
  const pct = total > 0 ? Math.round((practicedInView / total) * 100) : 0;

  if (searchQuery) {
    el.innerHTML = `<span>“<strong>${escapeHtml(searchQuery)}</strong>” 검색 결과 <strong>${total}개</strong></span>`;
    return;
  }

  el.innerHTML = `
    <div class="progress-info-row">
      <span><strong>${escapeHtml(label)}</strong> · 총 ${total}개 중 ${practicedInView}개 연습함 (${pct}%)</span>
    </div>
    <div class="mini-progress-track" aria-hidden="true">
      <div class="mini-progress-fill" style="width:${pct}%"></div>
    </div>
  `;
}

function renderListItems(items, container) {
  const openedSet = new Set(getOpened());
  const reflectionSet = new Set(getAllReflectionIds());
  const limited = items.slice(0, displayLimit);

  container.innerHTML = limited.map(s => {
    const isOpened = openedSet.has(s.id);
    const hasRef = reflectionSet.has(s.id);
    const emotion = s.teaching?.emotion
      ? `<span class="emotion-badge">#${escapeHtml(s.teaching.emotion)}</span>`
      : '';
    const statusBadge = hasRef
      ? '<span class="done-badge">성찰 완료</span>'
      : (isOpened ? '<span class="seen-badge">연습함</span>' : '');

    return `
      <button type="button" class="scenario-item" data-id="${escapeHtml(s.id)}">
        <div class="top-row">
          <span class="cat-badge">${escapeHtml(s.category)}</span>
          ${emotion}
          <span class="item-title">${escapeHtml(s.title)}${s.teaching?.recommended ? ' ⭐' : ''}</span>
          ${statusBadge}
        </div>
        <div class="item-preview">${escapeHtml(formatPreview(s.situation, 76))}</div>
      </button>
    `;
  }).join('');

  if (items.length > displayLimit) {
    container.innerHTML += `<button type="button" id="load-more" class="load-more-btn">더 보기 (${items.length - displayLimit}개 더)</button>`;
    document.getElementById('load-more').onclick = () => {
      displayLimit += 12;
      refreshCurrentList();
    };
  }

  container.querySelectorAll('.scenario-item').forEach(item => {
    item.onclick = () => openScenario(item.dataset.id);
  });
}

function refreshCurrentList() {
  if (showingFavorites) renderFavorites();
  else if (showingReflections) renderReflections();
  else renderScenarioList(currentFilter);
}

function renderScenarioList(category) {
  currentFilter = category;
  showingFavorites = false;
  showingReflections = false;
  const container = document.getElementById('scenario-list');

  let filtered;
  let label;
  if (category === 'all') {
    filtered = orderForAllView(scenarios);
    label = '전체 상황';
  } else if (category === 'recommended') {
    filtered = orderForAllView(scenarios.filter(s => s.teaching?.recommended));
    label = '추천 상황 ⭐';
  } else {
    filtered = scenarios.filter(s => s.category === category);
    label = category;
  }

  filtered = filterBySearch(filtered);
  renderProgressInfo(filtered, label);
  document.getElementById('list-title').textContent = searchQuery
    ? `“${searchQuery}” 검색 결과`
    : (category === 'recommended' ? '추천 상황 모아보기 ⭐' : '상황 선택하기');

  if (filtered.length === 0) {
    container.innerHTML = '<p class="empty-message">해당 조건의 시나리오가 없습니다. 다른 키워드나 카테고리를 선택해 보세요. 😊</p>';
    return;
  }

  renderListItems(filtered, container);
}

function renderFavorites() {
  showingFavorites = true;
  showingReflections = false;
  const favs = getFavorites();
  let filtered = scenarios.filter(s => favs.includes(s.id));
  filtered = filterBySearch(filtered);
  const container = document.getElementById('scenario-list');
  document.getElementById('list-title').textContent = '내가 저장한 상황';
  renderProgressInfo(filtered, '즐겨찾기');
  if (filtered.length === 0) {
    container.innerHTML = '<p class="empty-message">아직 저장한 상황이 없어요. 마음에 드는 상황에서 ☆ 즐겨찾기를 눌러보세요!</p>';
    return;
  }
  renderListItems(filtered, container);
}

function renderReflections() {
  showingFavorites = false;
  showingReflections = true;
  const container = document.getElementById('scenario-list');
  document.getElementById('list-title').textContent = '내가 작성한 성찰';
  if (memoryMode) {
    document.getElementById('progress-info').innerHTML = '';
    container.innerHTML = '<p class="empty-message">기록 안 함(공용 기기) 모드에서는 성찰이 저장되지 않습니다.</p>';
    return;
  }
  const refIds = new Set(getAllReflectionIds());
  const items = scenarios.filter(s => refIds.has(s.id));
  const filtered = filterBySearch(items);
  renderProgressInfo(filtered, '작성한 성찰');
  if (filtered.length === 0) {
    container.innerHTML = '<p class="empty-message">아직 작성한 성찰이 없어요. 상황을 연습한 뒤 나의 성찰을 남겨보세요!</p>';
    return;
  }
  renderListItems(filtered, container);
}

function persistStepInputs() {
  if (!currentScenario || memoryMode) return;
  setStorage(getStepsKey(currentScenario.id), stepInputs);
}

function saveCurrentStepInput() {
  const input = document.getElementById('step-input');
  if (input) {
    stepInputs[currentStep] = input.value;
    persistStepInputs();
    updateStepTabsState();
    renderDialogueSummary();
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

  container.innerHTML = `
    <h4>${escapeHtml(p.title)}</h4>
    <p class="step-guide">${escapeHtml(p.guide)}</p>
    ${emotionChipsHtml}
    <textarea id="step-input" placeholder="${escapeHtml(p.placeholder)}" rows="3">${escapeHtml(stepInputs[step] || '')}</textarea>
    <div class="step-nav-row">
      <button type="button" id="step-prev-btn" class="step-nav-btn" ${step === 1 ? 'disabled' : ''}>← 이전 단계</button>
      <span class="step-counter">${step} / 3 단계</span>
      <button type="button" id="step-next-btn" class="step-nav-btn primary" ${step === 3 ? 'disabled' : ''}>다음 단계 →</button>
    </div>
  `;

  const inputEl = document.getElementById('step-input');
  inputEl.addEventListener('input', () => {
    stepInputs[currentStep] = inputEl.value;
    persistStepInputs();
    updateStepTabsState();
    renderDialogueSummary();
    renderDashboard();
  });

  container.querySelectorAll('.emotion-chip-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const phrase = btn.dataset.phrase;
      const current = inputEl.value.trim();
      if (!current) {
        inputEl.value = `나는 이 상황에서 정말 ${phrase}.`;
      } else if (!current.includes(phrase)) {
        inputEl.value = `${current} 그래서 ${phrase}.`;
      }
      stepInputs[currentStep] = inputEl.value;
      persistStepInputs();
      updateStepTabsState();
      renderDialogueSummary();
      renderDashboard();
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
  const saved = memoryMode ? null : getStorage(getStepsKey(id), null);
  stepInputs = {
    1: saved?.[1] || '',
    2: saved?.[2] || '',
    3: saved?.[3] || '',
  };
  currentStep = 1;
  showStepContent(1);
  renderDialogueSummary();

  document.querySelectorAll('.step').forEach(stepBtn => {
    stepBtn.onclick = () => {
      saveCurrentStepInput();
      showStepContent(parseInt(stepBtn.dataset.step, 10));
    };
  });
}

function openScenario(id) {
  const targetHash = `#scenario=${encodeURIComponent(id)}`;
  if (location.hash !== targetHash) {
    location.hash = targetHash;
  } else {
    showScenario(id);
  }
}

function showScenario(id) {
  currentScenario = scenarios.find(s => s.id === id);
  if (!currentScenario) return;
  roleSwapped = false;
  markOpened(id);
  renderDashboard();

  document.getElementById('intro').classList.add('hidden');
  document.getElementById('practice').classList.remove('hidden');

  const metaEl = document.getElementById('scenario-meta');
  if (metaEl) {
    const badges = [
      `<span class="cat-badge">${escapeHtml(currentScenario.category)}</span>`,
      currentScenario.teaching?.recommended ? '<span class="rec-badge">⭐ 추천 상황</span>' : '',
      currentScenario.teaching?.emotion ? `<span class="emotion-badge">감정: ${escapeHtml(currentScenario.teaching.emotion)}</span>` : '',
      currentScenario.teaching?.grade ? `<span class="grade-badge">${escapeHtml(currentScenario.teaching.grade)}</span>` : '',
    ].filter(Boolean);
    metaEl.innerHTML = badges.join('');
  }

  document.getElementById('scenario-title').textContent = currentScenario.title;
  document.getElementById('scenario-situation').textContent = currentScenario.situation;
  renderScripts();
  initPracticeSteps(id);

  document.getElementById('empathy-list').innerHTML =
    (currentScenario.empathy_examples || []).map(ex => `<li>${escapeHtml(ex)}</li>`).join('');
  document.getElementById('questions-list').innerHTML =
    (currentScenario.questions || []).map(q => `<li>${escapeHtml(q)}</li>`).join('');

  const savedReflection = memoryMode ? '' : (localStorage.getItem(getReflectionKey(id)) || '');
  document.getElementById('reflection').value = savedReflection;
  syncPrintReflection(savedReflection);
  document.getElementById('save-message').classList.add('hidden');
  document.getElementById('encourage').classList.add('hidden');

  const dateEl = document.getElementById('print-date');
  if (dateEl) {
    const now = new Date();
    dateEl.textContent = `날짜: ${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
  }

  updateFavButton();
  updateTeacherTip();
  updateRoleUI();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showIntro(skipHashUpdate = false) {
  saveCurrentStepInput();
  if (boardMode) toggleBoardMode(false);
  document.getElementById('practice').classList.add('hidden');
  document.getElementById('intro').classList.remove('hidden');
  currentScenario = null;
  roleSwapped = false;
  if (!skipHashUpdate && location.hash.startsWith('#scenario=')) {
    history.pushState(null, '', `${location.pathname}${location.search}`);
  }
  refreshCurrentList();
}

function handleHashRoute() {
  const match = location.hash.match(/^#scenario=([^&]+)/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    if (scenarios.some(s => s.id === id)) {
      showScenario(id);
      return;
    }
  }
  if (currentScenario) {
    showIntro(true);
  }
}

function updateRoleUI() {
  const btn = document.getElementById('swap-role-btn');
  const badge = document.getElementById('role-status-badge');
  const peerRole = currentScenario?.scripts?.[1]?.role || '친구';
  if (btn) btn.textContent = roleSwapped ? '🔄 원래 역할로' : '🔄 역할 바꾸기';
  if (badge) {
    badge.textContent = roleSwapped
      ? `지금 내 역할: ${peerRole} (입장 바꿔 보기)`
      : '지금 내 역할: 나';
    badge.classList.toggle('swapped', roleSwapped);
  }
}

function renderScripts() {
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

function toggleBoardMode(forceState) {
  boardMode = typeof forceState === 'boolean' ? forceState : !boardMode;
  document.body.classList.toggle('board-mode', boardMode);
  const btn = document.getElementById('board-mode-btn');
  if (btn) {
    btn.textContent = boardMode ? '🖥️ 일반 보기' : '🖥️ 칠판 보기';
    btn.classList.toggle('active', boardMode);
  }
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
    el.textContent = text && text.trim()
      ? text.trim()
      : '(여기에 오늘 연습하며 느낀 점이나 다음에 하고 싶은 말을 적어 보세요.)';
  }
}

function setupFilters() {
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      displayLimit = 12;
      searchQuery = '';
      const input = document.getElementById('search-input');
      if (input) input.value = '';
      document.getElementById('search-clear-btn')?.classList.add('hidden');
      renderScenarioList(btn.dataset.category);
    });
  });

  document.querySelectorAll('.keyword-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const kw = chip.dataset.keyword || '';
      const input = document.getElementById('search-input');
      if (input) input.value = kw;
      searchQuery = kw;
      displayLimit = 12;
      document.getElementById('search-clear-btn')?.classList.toggle('hidden', !kw);
      refreshCurrentList();
    });
  });
}

function clearAllHeartConnectingData() {
  try {
    const keys = Object.keys(localStorage).filter(
      k => k.startsWith(STORAGE_PREFIX) && k !== STORAGE_KEYS.settings && k !== STORAGE_KEYS.migrated
    );
    keys.forEach(k => localStorage.removeItem(k));
  } catch {}
  renderDashboard();
  refreshCurrentList();
  showToast('🧹 마음잇기 연습 기록을 모두 지웠어요.');
}

function closeModal(id) {
  document.getElementById(id)?.classList.add('hidden');
}

// ===== 이벤트 바인딩 =====
document.getElementById('back-btn')?.addEventListener('click', () => showIntro(false));

document.getElementById('fav-btn')?.addEventListener('click', () => {
  if (currentScenario) toggleFavorite(currentScenario.id);
});

document.getElementById('swap-role-btn')?.addEventListener('click', () => {
  if (!currentScenario) return;
  roleSwapped = !roleSwapped;
  if (roleSwapped && !memoryMode) {
    const prev = Number(getStorage(STORAGE_KEYS.swappedCount, 0)) || 0;
    setStorage(STORAGE_KEYS.swappedCount, prev + 1);
    renderDashboard();
  }
  renderScripts();
  updateRoleUI();
  showToast(roleSwapped ? '🔄 친구 입장으로 역할을 바꿨어요!' : '🔄 원래 역할(나)로 돌아왔어요.');
});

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
  const summary = buildDialogueSummaryText();
  if (!summary) return;
  const refEl = document.getElementById('reflection');
  if (!refEl) return;
  const existing = refEl.value.trim();
  refEl.value = existing ? `${existing}\n\n${summary}` : summary;
  syncPrintReflection(refEl.value);
  refEl.focus();
  showToast('📝 3단계 대화를 성찰 칸에 옮겨 적었어요.');
});

document.getElementById('reflection')?.addEventListener('input', e => {
  syncPrintReflection(e.target.value);
});

document.getElementById('save-reflection')?.addEventListener('click', () => {
  if (!currentScenario) return;
  if (memoryMode) {
    showToast('🔒 기록 안 함 모드에서는 저장되지 않아요. 상단에서 모드를 꺼 주세요.');
    return;
  }
  const text = document.getElementById('reflection').value.trim();
  if (!text) {
    showToast('성찰 내용을 먼저 조금 적어 보세요!');
    document.getElementById('reflection').focus();
    return;
  }
  try {
    localStorage.setItem(getReflectionKey(currentScenario.id), text);
  } catch {}
  syncPrintReflection(text);
  document.getElementById('save-message').classList.remove('hidden');
  document.getElementById('encourage').textContent =
    encourageMessages[Math.floor(Math.random() * encourageMessages.length)];
  document.getElementById('encourage').classList.remove('hidden');
  renderDashboard();
  showToast('💖 성찰을 저장했어요!');
  setTimeout(() => document.getElementById('save-message').classList.add('hidden'), 2500);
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
  syncPrintReflection(document.getElementById('reflection')?.value || '');
  window.print();
});

document.getElementById('random-btn')?.addEventListener('click', () => {
  if (scenarios.length === 0) return;
  const random = scenarios[Math.floor(Math.random() * scenarios.length)];
  openScenario(random.id);
});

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

document.getElementById('teacher-tips-btn')?.addEventListener('click', () => {
  document.getElementById('teacher-modal').classList.remove('hidden');
});
document.getElementById('close-modal')?.addEventListener('click', () => closeModal('teacher-modal'));

document.getElementById('reset-data-btn')?.addEventListener('click', () => {
  document.getElementById('reset-modal').classList.remove('hidden');
});
document.getElementById('cancel-reset-btn')?.addEventListener('click', () => closeModal('reset-modal'));
document.getElementById('confirm-reset-btn')?.addEventListener('click', () => {
  closeModal('reset-modal');
  clearAllHeartConnectingData();
});

['teacher-modal', 'reset-modal'].forEach(modalId => {
  document.getElementById(modalId)?.addEventListener('click', e => {
    if (e.target.id === modalId) closeModal(modalId);
  });
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeModal('teacher-modal');
    closeModal('reset-modal');
  }
});

document.getElementById('teacher-mode')?.addEventListener('change', () => {
  updateModeUI();
  saveSettings();
});

document.getElementById('memory-mode')?.addEventListener('change', e => {
  memoryMode = e.target.checked;
  updateMemoryBanner();
  saveSettings();
  renderDashboard();
  if (showingReflections) renderReflections();
  showToast(memoryMode ? '🔒 기록 안 함 모드를 켰어요.' : '✅ 이 기기에 연습 기록을 저장해요.');
});

document.getElementById('search-input')?.addEventListener('input', e => {
  searchQuery = e.target.value.trim();
  displayLimit = 12;
  document.getElementById('search-clear-btn')?.classList.toggle('hidden', !searchQuery);
  refreshCurrentList();
});

document.getElementById('search-clear-btn')?.addEventListener('click', () => {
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
  document.getElementById('floating-timer')?.classList.add('hidden');
});

window.addEventListener('hashchange', handleHashRoute);

// 초기 실행
migrateLegacyStorage();
loadSettings();
setupFilters();
loadScenarios();
