// 마음잇기 AI — 탐색 · 검색 · 필터 · 정렬 · 기분 추천기 · 오늘의 추천 · 성찰 포트폴리오 UI 컨트롤러
import {
  CATEGORY_ORDER,
  MAX_SEARCH_LEN,
  escapeHtml,
  formatDateYmd,
  formatPreview,
  highlightMatchHtml,
} from './constants.js';
import { getReflectionKey } from './storage.js';

const KO_COLLATOR = typeof Intl !== 'undefined' ? new Intl.Collator('ko') : null;

export function createExploreController(ctx) {
  let cachedAllOrder = null;
  let cachedAllOrderLen = -1;

  let currentFilter = 'all';
  let currentEmotion = 'all';
  let currentGradeFilter = 'all';
  let currentStatusFilter = 'all';
  let currentSort = 'recommended';
  let emotionPanelOpen = false;
  let showingFavorites = false;
  let showingReflections = false;
  let displayLimit = 12;
  let searchQuery = '';
  let searchDebounceTimer = null;
  let activeMood = null;
  let moodPickOffset = 0;

  function invalidateOrderCache() {
    cachedAllOrder = null;
    cachedAllOrderLen = -1;
  }

  // ===== 1탭 기분 추천기 & 오늘의 추천 =====
  function renderMoodPicks() {
    const picksBox = document.getElementById('mood-picks');
    const titleEl = document.getElementById('mood-picks-title');
    const listEl = document.getElementById('mood-picks-list');
    if (!picksBox || !listEl || !activeMood) return;

    const scenarios = ctx.getScenarios();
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
      btn.addEventListener('click', () => ctx.openScenario(btn.dataset.id));
    });
    picksBox.classList.remove('hidden');
  }

  function getTodayRecommendedScenario() {
    const scenarios = ctx.getScenarios();
    const baseScenarios = ctx.getBaseScenarios();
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
    const emotionName = scenario.teaching?.emotion || '공감';
    const emotionTag = scenario.teaching?.emotion
      ? `<span class="emotion-badge">#${escapeHtml(scenario.teaching.emotion)}</span>`
      : '';

    const todayCard = document.getElementById('today-card');
    if (!todayCard) return;
    todayCard.innerHTML = `
      <button type="button" class="today-hero-btn scenario-item" data-id="${escapeHtml(scenario.id)}" data-cat="${escapeHtml(scenario.category)}">
        <div class="today-badges">
          <span class="cat-badge" data-cat="${escapeHtml(scenario.category)}">${escapeHtml(scenario.category)}</span>
          ${emotionTag}
        </div>
        <div class="today-title">${escapeHtml(scenario.title)} ⭐</div>
        <div class="today-preview">${escapeHtml(formatPreview(scenario.situation, 92))}</div>
        <div class="today-meta-strip">
          <span>⏱ 약 1분 · 4단계 연습</span>
          <span>💬 ‘${escapeHtml(emotionName)}’ 마음을 상처 없이 전해 봐요</span>
        </div>
        <span class="today-cta">바로 연습하기 →</span>
      </button>
    `;
    const card = todayCard.querySelector('.scenario-item');
    if (card) card.addEventListener('click', () => ctx.openScenario(scenario.id));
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
    const scenarios = ctx.getScenarios();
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
    if (currentStatusFilter === 'untaught') {
      const taughtMap = ctx.getClassTaughtMap ? ctx.getClassTaughtMap() : {};
      return items.filter(s => !taughtMap[s.id]);
    }
    const completedSet = new Set(ctx.getCompleted());
    if (currentStatusFilter === 'done') return items.filter(s => completedSet.has(s.id));
    if (currentStatusFilter === 'todo') return items.filter(s => !completedSet.has(s.id));
    return items;
  }

  function filterBySearch(items) {
    if (!searchQuery) return items;
    const q = searchQuery.toLowerCase().trim();
    if (!q) return items;
    return items.filter(s => {
      if (typeof s._searchBlob !== 'string') s._searchBlob = ctx.buildSearchBlob(s);
      return s._searchBlob.includes(q);
    });
  }

  function applySorting(items) {
    if (currentSort === 'recommended') return items;
    const copy = items.slice();
    if (currentSort === 'unpracticed') {
      const completedSet = new Set(ctx.getCompleted());
      const openedSet = new Set(ctx.getOpened());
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

  let mobileFiltersOpen = false;

  function updateMobileFilterDrawerUI() {
    const drawer = document.getElementById('explore-advanced-filters');
    const toggleBtn = document.getElementById('mobile-filter-toggle-btn');
    const countPill = document.getElementById('mobile-filter-count');
    const activeCount = (currentGradeFilter !== 'all' ? 1 : 0)
      + (currentSort !== 'recommended' ? 1 : 0)
      + (currentEmotion !== 'all' ? 1 : 0)
      + (currentStatusFilter !== 'all' ? 1 : 0);
    if (drawer) drawer.classList.toggle('is-open', mobileFiltersOpen);
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', mobileFiltersOpen ? 'true' : 'false');
      toggleBtn.classList.toggle('is-open', mobileFiltersOpen);
      toggleBtn.classList.toggle('has-selection', activeCount > 0);
    }
    if (countPill) {
      countPill.textContent = String(activeCount);
      countPill.classList.toggle('hidden', activeCount === 0);
    }
  }

  function updateStatusFilterUI() {
    document.querySelectorAll('.status-filter-btn').forEach(btn => {
      const active = btn.dataset.status === currentStatusFilter;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    updateMobileFilterDrawerUI();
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
    updateMobileFilterDrawerUI();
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

  function resetAllFilters() {
    clearTimeout(searchDebounceTimer);
    currentFilter = 'all';
    currentEmotion = 'all';
    currentGradeFilter = 'all';
    currentStatusFilter = 'all';
    currentSort = 'recommended';
    showingFavorites = false;
    showingReflections = false;
    mobileFiltersOpen = false;
    searchQuery = '';
    displayLimit = 12;

    const searchEl = document.getElementById('search-input');
    if (searchEl) searchEl.value = '';
    document.getElementById('search-clear-btn')?.classList.add('hidden');

    const gradeEl = document.getElementById('grade-select');
    if (gradeEl) gradeEl.value = 'all';

    const sortEl = document.getElementById('sort-select');
    if (sortEl) sortEl.value = 'recommended';

    ctx.syncTabSelection('.filter-btn', b => b.dataset.category === 'all');
    ctx.syncTabSelection('.emotion-filter-btn', b => b.dataset.emotion === 'all');
    updateStatusFilterUI();
    updateEmotionToggleUI();
    updateCollectionTabsUI();
    renderScenarioList('all');
  }

  function renderProgressInfo(filtered, label) {
    const el = document.getElementById('progress-info');
    if (!el) return;
    const completedSet = new Set(ctx.getCompleted());
    const openedSet = new Set(ctx.getOpened());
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
    const openedSet = new Set(ctx.getOpened());
    const completedSet = new Set(ctx.getCompleted());
    const reflectionSet = new Set(ctx.getAllReflectionIds());
    const taughtMap = (ctx.isTeacherMode && ctx.isTeacherMode() && ctx.getClassTaughtMap) ? ctx.getClassTaughtMap() : {};
    const metaMap = includeReflectionPreview ? ctx.getReflectionMetaMap() : {};
    const limited = items.slice(0, displayLimit);
    const memoryMode = ctx.isMemoryMode();

    const cardsHtml = limited.map(s => {
      const isCompleted = completedSet.has(s.id);
      const isOpened = openedSet.has(s.id);
      const hasRef = reflectionSet.has(s.id);
      const isTaught = Boolean(taughtMap[s.id]);
      const emotion = s.teaching?.emotion
        ? `<span class="emotion-badge">#${escapeHtml(s.teaching.emotion)}</span>`
        : '';
      const customTag = s.isCustom ? '<span class="custom-badge">✨ 우리 반</span>' : '';
      const taughtTag = isTaught ? '<span class="taught-badge">🏫 수업함</span>' : '';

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
            ${taughtTag}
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
    if (!showingReflections || ctx.isMemoryMode() || items.length === 0) {
      bar.classList.add('hidden');
      return;
    }
    if (countEl) countEl.textContent = `총 ${items.length}개의 성찰 기록`;
    bar.classList.remove('hidden');
  }

  function buildPortfolioEntries() {
    if (ctx.isMemoryMode()) return [];
    const metaMap = ctx.getReflectionMetaMap();
    const refIds = new Set(ctx.getAllReflectionIds());
    return ctx.getScenarios()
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
      ctx.showToast('인쇄할 성찰 기록이 아직 없어요.');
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
    ctx.triggerPortfolioPrintHtml(html);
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
    const scenarios = ctx.getScenarios();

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
    const favs = new Set(ctx.getFavorites());
    let filtered = ctx.getScenarios().filter(s => favs.has(s.id));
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
    if (ctx.isMemoryMode()) {
      updatePortfolioBar([]);
      document.getElementById('progress-info').innerHTML = '';
      renderEmptyListState(container, '공용 기기(기록 안 함) 모드에서는 성찰이 저장되지 않습니다.', true);
      return;
    }
    const refIds = new Set(ctx.getAllReflectionIds());
    let items = ctx.getScenarios().filter(s => refIds.has(s.id));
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

  function refreshCurrentList() {
    if (showingFavorites) renderFavorites();
    else if (showingReflections) renderReflections();
    else renderScenarioList(currentFilter);
  }

  function resetTransient() {
    clearTimeout(searchDebounceTimer);
    activeMood = null;
    moodPickOffset = 0;
    mobileFiltersOpen = false;
    updateMobileFilterDrawerUI();
  }

  function bindEvents() {
    // 1탭 기분 추천기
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
        ctx.syncTabSelection('.emotion-filter-btn', b => b.dataset.emotion === 'all');
        ctx.syncTabSelection('.filter-btn', b => b.dataset.category === activeMood.value);
        updateEmotionToggleUI();
        renderScenarioList(activeMood.value);
      } else {
        currentEmotion = activeMood.value;
        emotionPanelOpen = true;
        ctx.syncTabSelection('.filter-btn', b => b.dataset.category === 'all');
        ctx.syncTabSelection('.emotion-filter-btn', b => b.dataset.emotion === activeMood.value);
        updateEmotionToggleUI();
        renderScenarioList('all');
      }
      document.getElementById('explore-section')?.scrollIntoView({ behavior: 'smooth' });
    });

    // 모바일 접이식 상세 필터 서랍 토글 (A2)
    document.getElementById('mobile-filter-toggle-btn')?.addEventListener('click', () => {
      mobileFiltersOpen = !mobileFiltersOpen;
      updateMobileFilterDrawerUI();
    });

    // 탐색 리스트 · 검색 · 필터 · 정렬 · 컬렉션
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
        ctx.openScenario(card.dataset.id);
      }
    });

    document.getElementById('grade-select')?.addEventListener('change', e => {
      currentGradeFilter = e.target.value || 'all';
      displayLimit = 12;
      updateMobileFilterDrawerUI();
      refreshCurrentList();
    });

    document.getElementById('sort-select')?.addEventListener('change', e => {
      currentSort = e.target.value || 'recommended';
      displayLimit = 12;
      updateMobileFilterDrawerUI();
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
        ctx.syncTabSelection('.filter-btn', b => b === btn);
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
      ctx.syncTabSelection('.emotion-filter-btn', b => b.dataset.emotion === 'all');
      updateEmotionToggleUI();
      displayLimit = 12;
      refreshCurrentList();
    });

    document.querySelectorAll('.emotion-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        ctx.syncTabSelection('.emotion-filter-btn', b => b === btn);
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
      ctx.syncTabSelection('.filter-btn', () => false);
      displayLimit = 12;
      renderFavorites();
    });

    document.getElementById('reflections-btn')?.addEventListener('click', () => {
      ctx.syncTabSelection('.filter-btn', () => false);
      displayLimit = 12;
      renderReflections();
    });

    document.getElementById('copy-all-reflections-btn')?.addEventListener('click', async () => {
      const text = buildPortfolioPlainText();
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        ctx.showToast('📋 모든 성찰 기록을 복사했어요.');
      } catch {
        ctx.showToast('복사에 실패했어요.');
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
      ctx.showToast('📥 성찰 모음 파일을 저장했어요.');
    });

    document.getElementById('print-portfolio-btn')?.addEventListener('click', printPortfolio);
  }

  function filterByEmotionFromGuide(emotion) {
    if (!emotion) return;
    currentFilter = 'all';
    currentEmotion = emotion;
    currentGradeFilter = 'all';
    currentStatusFilter = 'all';
    showingFavorites = false;
    showingReflections = false;
    emotionPanelOpen = true;
    searchQuery = '';
    displayLimit = 12;
    const searchEl = document.getElementById('search-input');
    if (searchEl) searchEl.value = '';
    document.getElementById('search-clear-btn')?.classList.add('hidden');
    ctx.syncTabSelection('.filter-btn', b => b.dataset.category === 'all');
    ctx.syncTabSelection('.emotion-filter-btn', b => b.dataset.emotion === emotion);
    updateStatusFilterUI();
    updateEmotionToggleUI();
    updateCollectionTabsUI();
    renderScenarioList('all');
    const exploreEl = document.getElementById('explore-section');
    if (exploreEl) exploreEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    ctx.showToast(`🔍 ‘#${emotion}’ 관련 상황을 모아서 보여드려요!`);
  }

  return {
    bindEvents,
    invalidateOrderCache,
    orderForAllView,
    getTodayRecommendedScenario,
    renderTodayRecommend,
    renderScenarioList,
    refreshCurrentList,
    resetAllFilters,
    filterByEmotionFromGuide,
    updateEmotionToggleUI,
    getCurrentFilter: () => currentFilter,
    isMobileFilterDrawerOpen: () => mobileFiltersOpen,
    closeMobileFilterDrawer: () => {
      if (!mobileFiltersOpen) return false;
      mobileFiltersOpen = false;
      updateMobileFilterDrawerUI();
      return true;
    },
    resetTransient,
  };
}
