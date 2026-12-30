// 마음잇기 AI — 교사·학급 운영 도구 UI 컨트롤러 (수업 꾸러미 · 룰렛 · QR 포스터 · 꾸러미 공유 · 학급 약속판 · 전자칠판 투표/판서 메모 · 가정 연계 · 수업 진도 일지/CSV)
import { escapeHtml, formatDateYmd, formatPreview } from './constants.js';
import { saveCustomScenarios } from './storage.js';
import { buildBundleWorksheetsHtml } from './bundle-print.js';
import { SCHOOL_COURSES, resolveCourseScenarios, buildCourseLessonPlanText } from './courses.js';
import { spinScenarioRoulette } from './roulette.js';
import { buildClassroomPosterHtml } from './poster-print.js';
import { buildCustomPackPayload, importCustomPackJson } from './custom-pack.js';
import {
  loadClassPledge,
  saveClassPledge,
  buildClassPledgePosterHtml,
  downloadClassPledgePng,
} from './class-pledge.js';
import { createBoardPollState, voteBoardPoll, resetBoardPoll, getBoardPollSummary } from './board-poll.js';
import { buildFamilyGuideHtml } from './family-guide.js';
import {
  loadClassTaughtMap,
  toggleClassTaught,
  updateClassTaughtNote,
  resolveTaughtEntries,
  buildClassTeachingLogText,
  buildClassTeachingLogCsv,
  buildClassTeachingLogPrintHtml,
} from './class-log.js';

export function createTeacherToolsController(ctx) {
  let activeCourseId = null;
  let rouletteController = null;
  let rouletteSelectedScenario = null;
  let boardPollState = createBoardPollState('compare');
  let boardPollOpen = false;
  let boardMemoOpen = false;

  // ===== 5. 📚 학사 일정별 수업 꾸러미(커리큘럼 코스) =====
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
    const { course, items } = resolveCourseScenarios(courseId, ctx.getScenarios());
    if (!course) return;
    activeCourseId = course.id;

    const setTxt = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
    setTxt('course-modal-season', `${course.icon} ${course.season}`);
    setTxt('course-modal-duration', `⏱ ${course.duration}`);
    setTxt('course-modal-title', course.title);
    setTxt('course-modal-summary', course.summary);
    setTxt('course-modal-goal', `🎯 수업 목표: ${course.lessonGoal}`);

    const listEl = document.getElementById('course-modal-scenarios');
    if (listEl) {
      listEl.innerHTML = items.map((s, idx) => `
        <button type="button" class="course-item-btn" data-course-scenario="${escapeHtml(s.id)}">
          ${idx + 1}. [${escapeHtml(s.category)}] ${escapeHtml(s.title)}
        </button>
      `).join('');
    }
    const flowEl = document.getElementById('course-modal-flow');
    if (flowEl) {
      flowEl.innerHTML = course.flow.map(step => `<li>${escapeHtml(step)}</li>`).join('');
    }
    ctx.openModal('course-modal');
  }

  function launchCourseBoard() {
    const { course, items } = resolveCourseScenarios(activeCourseId, ctx.getScenarios());
    if (!course || items.length === 0) return;
    ctx.closeModal('course-modal');
    ctx.startLesson(40);
    ctx.enableTeacherBoardForScenario(items[0].id);
    ctx.showToast(`📚 ‘${course.season}’ 1번 상황으로 칠판 수업을 시작했어요!`);
  }

  function printCourseBundle() {
    const { items } = resolveCourseScenarios(activeCourseId, ctx.getScenarios());
    if (items.length === 0) return;
    ctx.closeModal('course-modal');
    ctx.triggerPortfolioPrintHtml(buildBundleWorksheetsHtml(items));
  }

  async function copyCourseLessonPlan() {
    const { course, items } = resolveCourseScenarios(activeCourseId, ctx.getScenarios());
    const text = buildCourseLessonPlanText(course, items);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      ctx.showToast('📋 40분 수업 지도안을 클립보드에 복사했어요!');
    } catch {
      ctx.showToast('복사에 실패했어요. 브라우저 권한을 확인해 주세요.');
    }
  }

  // ===== 6. 🎰 전자칠판 오늘의 상황 뽑기 룰렛 =====
  function cancelRoulette() {
    if (rouletteController) {
      rouletteController.cancel();
      rouletteController = null;
    }
  }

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
    ctx.openModal('roulette-modal');
  }

  function getRoulettePool() {
    const all = ctx.getScenarios();
    const val = document.getElementById('roulette-pool-select')?.value || 'all';
    if (val === 'all') return all;
    if (val === 'recommended') return all.filter(s => s.teaching?.recommended);
    return all.filter(s => s.category === val);
  }

  function runRouletteSpin() {
    const pool = getRoulettePool();
    if (pool.length === 0) {
      ctx.showToast('선택한 범위에 상황이 없어요.');
      return;
    }
    cancelRoulette();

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
        ctx.celebrateSparkles();
      },
    });
  }

  // ===== 7. 🖼️ 교실·위클래스 A4 QR 포스터 인쇄 =====
  function getAppPosterUrl() {
    const base = location.protocol === 'https:'
      ? `${location.origin}${location.pathname}`
      : (document.documentElement.dataset.qrUrl || `${location.origin}${location.pathname}`);
    const includeShared = Boolean(document.getElementById('poster-shared-toggle')?.checked);
    if (!includeShared) return base;
    try {
      const u = new URL(base);
      u.searchParams.set('shared', '1');
      return u.toString();
    } catch {
      return `${base}${base.includes('?') ? '&' : '?'}shared=1`;
    }
  }

  function buildCurrentPosterHtml() {
    const placeLabel = (document.getElementById('poster-place-input')?.value || '').trim() || '우리 반 · 위클래스 마음 쉼터';
    const headline = (document.getElementById('poster-headline-input')?.value || '').trim() || '친구와 마음이 꼬였을 때, 잠깐 여기서 연습해 봐요 💖';
    const subtitle = (document.getElementById('poster-subtitle-input')?.value || '').trim() || '스마트폰·태블릿 카메라로 QR을 비추면 로그인 없이 바로 나-전달법을 연습할 수 있어요.';
    return buildClassroomPosterHtml({ appUrl: getAppPosterUrl(), placeLabel, headline, subtitle });
  }

  function renderPosterPreview() {
    const preview = document.getElementById('poster-preview-box');
    if (preview) preview.innerHTML = buildCurrentPosterHtml();
  }

  function openPosterModal() {
    renderPosterPreview();
    ctx.openModal('poster-modal');
  }

  function printClassroomPoster() {
    const html = buildCurrentPosterHtml();
    ctx.closeModal('poster-modal');
    ctx.triggerPortfolioPrintHtml(html);
  }


  // ===== 9. 📦 우리 학교 상황 꾸러미 공유 =====
  function renderPackSummary() {
    const box = document.getElementById('pack-summary-box');
    if (!box) return;
    const count = ctx.getCustomScenarios().length;
    box.textContent = count > 0
      ? `✨ 현재 이 기기에 저장된 ‘우리 반 상황’은 ${count}개예요.`
      : 'ℹ️ 아직 직접 만든 ‘우리 반 상황’이 없어요. 먼저 [➕ 우리 반 상황]으로 만들거나, 다른 선생님 꾸러미를 불러와 보세요!';
  }

  function openCustomPackModal() {
    renderPackSummary();
    const note = document.getElementById('pack-status-note');
    if (note) {
      note.textContent = '';
      note.className = 'pack-status-note hidden';
    }
    ctx.openModal('custom-pack-modal');
  }

  function exportCustomPackFile() {
    const list = ctx.getCustomScenarios();
    if (list.length === 0) {
      ctx.showToast('내보낼 ‘우리 반 상황’이 아직 없어요. 먼저 1개 이상 만들어 주세요!');
      return;
    }
    const packName = (document.getElementById('pack-name-input')?.value || '').trim() || '우리 학교 상황 꾸러미';
    const payload = buildCustomPackPayload(list, packName);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `마음잇기_상황꾸러미_${formatDateYmd().replace(/\./g, '')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    ctx.showToast(`📤 ‘${payload.packName}’ (${payload.scenarios.length}개 상황) 파일을 저장했어요!`);
  }

  function handleImportCustomPack(rawText) {
    const res = importCustomPackJson(rawText, ctx.getCustomScenarios());
    const note = document.getElementById('pack-status-note');
    if (!res.ok) {
      if (note) {
        note.textContent = res.message;
        note.className = 'pack-status-note is-error';
      }
      ctx.showToast(res.message, { duration: 4200 });
      return res;
    }

    if (res.addedCount > 0) {
      if (!ctx.isMemoryMode()) {
        saveCustomScenarios(res.merged);
        ctx.rebuildScenarios(true);
      } else {
        ctx.setCustomScenarios(res.merged);
        ctx.rebuildScenarios(false);
      }
      ctx.renderDashboard(false);
      ctx.refreshCurrentList();
    }
    renderPackSummary();
    if (note) {
      note.textContent = res.message;
      note.className = 'pack-status-note';
    }
    ctx.showToast(res.message, { duration: 4000 });
    return res;
  }


  // ===== 11. 🕊️ 우리 반 '좋은 말 약속판' 모달 · A4 인쇄 · PNG 저장 =====
  function readPledgeForm() {
    const className = (document.getElementById('pledge-class-input')?.value || '').trim() || '우리 반';
    const raw = (document.getElementById('pledge-lines-input')?.value || '')
      .split(/\n+/)
      .map(s => s.trim())
      .filter(Boolean)
      .slice(0, 5);
    return { className, pledges: raw };
  }

  function renderPledgePreview() {
    const box = document.getElementById('pledge-preview-box');
    if (!box) return;
    box.innerHTML = buildClassPledgePosterHtml(readPledgeForm());
  }

  function openClassPledgeModal() {
    const saved = loadClassPledge();
    const clsEl = document.getElementById('pledge-class-input');
    const linesEl = document.getElementById('pledge-lines-input');
    if (clsEl) clsEl.value = saved.className;
    if (linesEl) linesEl.value = saved.pledges.join('\n');
    renderPledgePreview();
    ctx.openModal('pledge-modal');
  }

  function handleSaveClassPledge() {
    const saved = saveClassPledge(readPledgeForm());
    renderPledgePreview();
    ctx.showToast(`🕊️ ‘${saved.className}’ 좋은 말 약속 ${saved.pledges.length}가지를 저장했어요!`);
    return saved;
  }

  function handlePrintClassPledge() {
    const saved = saveClassPledge(readPledgeForm());
    ctx.closeModal('pledge-modal');
    ctx.triggerPortfolioPrintHtml(buildClassPledgePosterHtml(saved));
  }

  async function handleDownloadClassPledgePng() {
    const saved = saveClassPledge(readPledgeForm());
    const res = await downloadClassPledgePng(saved);
    ctx.showToast(res.ok ? '🖼️ 우리 반 약속판 PNG 이미지를 저장했어요!' : '⚠️ 이미지 저장에 실패했어요.');
  }


  // ===== 13. 📊 16:9 전자칠판 '우리 반 생각 모으기(손들기 투표 바)' =====
  function renderBoardPoll() {
    const panel = document.getElementById('board-poll-panel');
    const titleEl = document.getElementById('board-poll-title');
    const totalEl = document.getElementById('board-poll-total');
    const listEl = document.getElementById('board-poll-rows');
    const toggleBtn = document.getElementById('board-poll-toggle-btn');
    if (toggleBtn) {
      toggleBtn.classList.toggle('active', boardPollOpen);
      toggleBtn.setAttribute('aria-pressed', boardPollOpen ? 'true' : 'false');
    }
    if (!panel) return;
    panel.classList.toggle('hidden', !boardPollOpen);
    if (!boardPollOpen) return;

    const { mode, total, rows } = getBoardPollSummary(boardPollState);
    if (titleEl) titleEl.textContent = mode.title;
    if (totalEl) totalEl.textContent = `총 ${total}명 참여`;
    document.querySelectorAll('[data-poll-mode]').forEach(btn => {
      const active = btn.dataset.pollMode === mode.id;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (listEl) {
      listEl.innerHTML = rows.map(row => `
        <div class="board-poll-row is-${escapeHtml(row.tone)}">
          <div class="board-poll-row-head">
            <span class="board-poll-label">${escapeHtml(row.label)}</span>
            <span class="board-poll-stat">${row.count}명 (${row.pct}%)</span>
          </div>
          <div class="board-poll-bar-wrap">
            <div class="board-poll-track"><div class="board-poll-fill" style="width:${row.pct}%"></div></div>
            <div class="board-poll-btns">
              <button type="button" class="mini-btn" data-poll-vote="${escapeHtml(row.id)}" data-poll-delta="1">+1</button>
              <button type="button" class="mini-btn" data-poll-vote="${escapeHtml(row.id)}" data-poll-delta="5">+5</button>
            </div>
          </div>
        </div>
      `).join('');
    }
  }

  function toggleBoardPollPanel(forceState = null) {
    boardPollOpen = forceState === null ? !boardPollOpen : Boolean(forceState);
    renderBoardPoll();
  }

  function closeBoardPollPanel() {
    boardPollOpen = false;
    renderBoardPoll();
  }

  // ===== 14. 👨‍👩‍👧 교사용 '가정 연계 나-전달법 대화 가이드' A4 1장 인쇄 =====
  function buildCurrentFamilyGuideHtml() {
    const schoolLabel = (document.getElementById('family-school-input')?.value || '').trim() || '우리 반 가정통신문';
    const teacherNote = (document.getElementById('family-note-input')?.value || '').trim();
    return buildFamilyGuideHtml({ appUrl: getAppPosterUrl(), schoolLabel, teacherNote });
  }

  function renderFamilyGuidePreview() {
    const box = document.getElementById('family-guide-preview-box');
    if (box) box.innerHTML = buildCurrentFamilyGuideHtml();
  }

  function openFamilyGuideModal() {
    renderFamilyGuidePreview();
    ctx.openModal('family-guide-modal');
  }

  function printFamilyGuide() {
    const html = buildCurrentFamilyGuideHtml();
    ctx.closeModal('family-guide-modal');
    ctx.triggerPortfolioPrintHtml(html);
  }


  // ===== 18. 🏫 교사용 '우리 반 수업 진도 체크 & 창체·인성 일지' (B3) =====
  function updateClassTaughtBadge() {
    const badge = document.getElementById('class-taught-badge');
    if (!badge) return;
    const count = Object.keys(loadClassTaughtMap()).length;
    badge.textContent = String(count);
  }

  function updateClassTaughtButton() {
    const btn = document.getElementById('class-taught-btn');
    const boardBtn = document.getElementById('board-taught-btn');
    const sc = ctx.getCurrentScenario();
    const isTeacher = Boolean(document.getElementById('teacher-mode')?.checked);
    if (btn) btn.classList.toggle('hidden', !isTeacher || !sc);
    if (!sc) return;
    const taughtMap = loadClassTaughtMap();
    const isTaught = Boolean(taughtMap[sc.id]);
    const label = isTaught ? '🏫 수업 완료 ✓' : '🏫 수업 체크';
    [btn, boardBtn].forEach(el => {
      if (!el) return;
      el.classList.toggle('active', isTaught);
      el.setAttribute('aria-pressed', isTaught ? 'true' : 'false');
      el.textContent = label;
    });
  }

  function toggleCurrentClassTaught() {
    const sc = ctx.getCurrentScenario();
    if (!sc) return;
    if (ctx.isMemoryMode()) {
      ctx.showToast('🔒 공용 기기(기록 안 함) 모드에서는 수업 진도가 저장되지 않아요.');
      return;
    }
    const res = toggleClassTaught(sc.id);
    updateClassTaughtButton();
    updateClassTaughtBadge();
    ctx.refreshCurrentList();
    ctx.showToast(res.taught ? '🏫 이 상황을 우리 반 수업 완료로 체크했어요!' : '🏫 수업 완료 체크를 해제했어요.');
  }

  function renderClassLogModal() {
    const summaryEl = document.getElementById('class-log-summary');
    const listEl = document.getElementById('class-log-list');
    const copyBtn = document.getElementById('copy-class-log-btn');
    const csvBtn = document.getElementById('csv-class-log-btn');
    const printBtn = document.getElementById('print-class-log-btn');
    const entries = resolveTaughtEntries(ctx.getScenarios(), loadClassTaughtMap());
    const hasEntries = entries.length > 0;
    const readOnly = ctx.isMemoryMode();
    if (copyBtn) copyBtn.disabled = !hasEntries;
    if (csvBtn) csvBtn.disabled = !hasEntries;
    if (printBtn) printBtn.disabled = !hasEntries;
    if (summaryEl) {
      summaryEl.textContent = hasEntries
        ? `🏫 지금까지 우리 반과 함께 수업한 상황은 총 ${entries.length}개예요.${readOnly ? ' (공용 기기 모드: 읽기 전용)' : ''}`
        : 'ℹ️ 아직 수업 완료로 체크한 상황이 없어요. 교사용 모드에서 상황을 열고 상단 [🏫 수업 체크]를 눌러 기록해 보세요!';
    }
    if (listEl) {
      if (!hasEntries) {
        listEl.innerHTML = '';
      } else {
        listEl.innerHTML = entries.map(e => `
          <div class="class-log-item">
            <div class="class-log-item-main">
              <div class="class-log-item-meta">
                <span class="cat-badge" data-cat="${escapeHtml(e.category)}">${escapeHtml(e.category)}</span>
                <span class="emotion-badge">#${escapeHtml(e.emotion)}</span>
                <span class="class-log-date">${escapeHtml(e.date)}</span>
              </div>
              <strong class="class-log-item-title">${escapeHtml(e.title)}</strong>
              <input type="text" class="class-log-note-input" data-log-note="${escapeHtml(e.id)}" maxlength="120" value="${escapeHtml(e.note)}" placeholder="${readOnly ? '공용 기기 모드에서는 메모를 수정할 수 없어요' : '1줄 학급 관찰 메모 (선택 · 입력 후 자동 저장)'}" aria-label="${escapeHtml(e.title)} 학급 관찰 메모"${readOnly ? ' disabled' : ''}>
            </div>
            <div class="class-log-item-actions">
              <button type="button" class="mini-btn" data-log-open="${escapeHtml(e.id)}">열기</button>
              <button type="button" class="mini-btn" data-log-uncheck="${escapeHtml(e.id)}">해제</button>
            </div>
          </div>
        `).join('');
      }
    }
  }

  function openClassLogModal() {
    renderClassLogModal();
    ctx.openModal('class-log-modal');
  }

  async function copyClassLog() {
    const taughtMap = loadClassTaughtMap();
    if (resolveTaughtEntries(ctx.getScenarios(), taughtMap).length === 0) {
      ctx.showToast('아직 수업 완료로 체크한 상황이 없어 복사할 일지가 없어요.');
      return;
    }
    const className = (document.getElementById('class-log-name-input')?.value || '').trim() || '우리 반';
    const text = buildClassTeachingLogText(ctx.getScenarios(), taughtMap, className);
    try {
      await navigator.clipboard.writeText(text);
      ctx.showToast('📋 창체·인성 수업 일지 초안을 클립보드에 복사했어요!');
    } catch {
      ctx.showToast('복사에 실패했어요. 브라우저 권한을 확인해 주세요.');
    }
  }

  function printClassLog() {
    const taughtMap = loadClassTaughtMap();
    if (resolveTaughtEntries(ctx.getScenarios(), taughtMap).length === 0) {
      ctx.showToast('아직 수업 완료로 체크한 상황이 없어 인쇄할 일지가 없어요.');
      return;
    }
    const className = (document.getElementById('class-log-name-input')?.value || '').trim() || '우리 반';
    const html = buildClassTeachingLogPrintHtml(ctx.getScenarios(), taughtMap, className);
    ctx.closeModal('class-log-modal');
    ctx.triggerPortfolioPrintHtml(html);
  }


  // ===== 20. 📝 전자칠판 3줄 판서 메모 & 수업 일지 직결 (v14) =====
  function renderBoardMemoPanel() {
    const panel = document.getElementById('board-memo-panel');
    const toggleBtn = document.getElementById('board-memo-toggle-btn');
    if (panel) panel.classList.toggle('hidden', !boardMemoOpen);
    if (toggleBtn) {
      toggleBtn.classList.toggle('active', boardMemoOpen);
      toggleBtn.setAttribute('aria-expanded', boardMemoOpen ? 'true' : 'false');
    }
  }

  function toggleBoardMemoPanel(forceOpen = null) {
    boardMemoOpen = forceOpen === null ? !boardMemoOpen : Boolean(forceOpen);
    if (boardMemoOpen) {
      const input = document.getElementById('board-memo-input');
      const sc = ctx.getCurrentScenario();
      if (input && !input.value.trim() && sc) {
        const saved = loadClassTaughtMap()[sc.id]?.note || '';
        if (saved) input.value = saved;
      }
    }
    renderBoardMemoPanel();
    if (boardMemoOpen) {
      document.getElementById('board-memo-input')?.focus();
    }
  }

  function closeBoardMemoPanel() {
    boardMemoOpen = false;
    renderBoardMemoPanel();
  }

  function clearBoardMemoInput() {
    const input = document.getElementById('board-memo-input');
    if (input) input.value = '';
  }

  function saveBoardMemoToClassLog() {
    const sc = ctx.getCurrentScenario();
    if (!sc) return;
    if (ctx.isMemoryMode()) {
      ctx.showToast('🔒 공용 기기(기록 안 함) 모드에서는 수업 일지 메모가 저장되지 않아요.');
      return;
    }
    const raw = (document.getElementById('board-memo-input')?.value || '').trim();
    const res = updateClassTaughtNote(sc.id, raw);
    if (!res.ok) {
      ctx.showToast('⚠️ 메모 저장에 실패했어요.');
      return;
    }
    updateClassTaughtButton();
    updateClassTaughtBadge();
    ctx.refreshCurrentList();
    ctx.showToast(raw ? '💾 판서 메모를 우리 반 수업 일지에 저장했어요!' : '🏫 수업 일지 메모를 비우고 완료 상태를 반영했어요.');
  }

  function downloadClassLogCsv() {
    const taughtMap = loadClassTaughtMap();
    if (resolveTaughtEntries(ctx.getScenarios(), taughtMap).length === 0) {
      ctx.showToast('아직 수업 완료로 체크한 상황이 없어 내보낼 CSV 파일이 없어요.');
      return;
    }
    const className = (document.getElementById('class-log-name-input')?.value || '').trim() || '우리 반';
    const csv = buildClassTeachingLogCsv(ctx.getScenarios(), taughtMap, className);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `마음잇기_수업일지_${formatDateYmd().replace(/\./g, '')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    ctx.showToast('📊 우리 반 수업 일지를 엑셀용 CSV 파일로 저장했어요!');
  }

  function bindEvents() {
    document.getElementById('dash-roulette-btn')?.addEventListener('click', openRouletteModal);

    // 전자칠판 손들기 투표 바
    document.getElementById('board-poll-toggle-btn')?.addEventListener('click', () => toggleBoardPollPanel());
    document.getElementById('board-poll-close-btn')?.addEventListener('click', closeBoardPollPanel);
    document.getElementById('board-poll-reset-btn')?.addEventListener('click', () => {
      boardPollState = resetBoardPoll(boardPollState);
      renderBoardPoll();
    });
    document.querySelectorAll('[data-poll-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        boardPollState = createBoardPollState(btn.dataset.pollMode);
        renderBoardPoll();
      });
    });
    document.getElementById('board-poll-rows')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-poll-vote]');
      if (!btn) return;
      boardPollState = voteBoardPoll(boardPollState, btn.dataset.pollVote, parseInt(btn.dataset.pollDelta || '1', 10));
      renderBoardPoll();
    });

    // 전자칠판 수업 체크 & 판서 메모 (v14)
    document.getElementById('board-taught-btn')?.addEventListener('click', toggleCurrentClassTaught);
    document.getElementById('board-memo-toggle-btn')?.addEventListener('click', () => toggleBoardMemoPanel());
    document.getElementById('board-memo-save-btn')?.addEventListener('click', saveBoardMemoToClassLog);
    document.getElementById('board-memo-clear-btn')?.addEventListener('click', () => {
      clearBoardMemoInput();
      ctx.showToast('🧹 판서 메모 입력칸을 비웠어요.');
    });
    document.getElementById('board-memo-close-btn')?.addEventListener('click', closeBoardMemoPanel);

    // 학사 일정별 수업 꾸러미
    document.getElementById('course-grid')?.addEventListener('click', e => {
      const card = e.target.closest('[data-course-id]');
      if (card) openCourseModal(card.dataset.courseId);
    });
    document.getElementById('course-modal-scenarios')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-course-scenario]');
      if (btn) {
        ctx.closeModal('course-modal');
        ctx.openScenario(btn.dataset.courseScenario);
      }
    });
    document.getElementById('course-launch-board-btn')?.addEventListener('click', launchCourseBoard);
    document.getElementById('course-print-bundle-btn')?.addEventListener('click', printCourseBundle);
    document.getElementById('course-copy-plan-btn')?.addEventListener('click', copyCourseLessonPlan);
    document.getElementById('close-course-modal-btn')?.addEventListener('click', () => ctx.closeModal('course-modal'));

    // 룰렛 모달
    document.getElementById('teacher-roulette-btn')?.addEventListener('click', openRouletteModal);
    document.getElementById('board-roulette-btn')?.addEventListener('click', openRouletteModal);
    document.getElementById('roulette-spin-btn')?.addEventListener('click', runRouletteSpin);
    document.getElementById('roulette-open-practice-btn')?.addEventListener('click', () => {
      if (!rouletteSelectedScenario) return;
      const targetId = rouletteSelectedScenario.id;
      ctx.closeModal('roulette-modal');
      ctx.openScenario(targetId);
    });
    document.getElementById('roulette-open-board-btn')?.addEventListener('click', () => {
      if (!rouletteSelectedScenario) return;
      const targetId = rouletteSelectedScenario.id;
      ctx.closeModal('roulette-modal');
      ctx.enableTeacherBoardForScenario(targetId);
    });
    document.getElementById('close-roulette-modal-btn')?.addEventListener('click', () => ctx.closeModal('roulette-modal'));

    // 교실 A4 QR 포스터 (+ 공용 태블릿 ?shared=1 토글)
    document.getElementById('open-poster-modal-btn')?.addEventListener('click', openPosterModal);
    ['poster-place-input', 'poster-headline-input', 'poster-subtitle-input'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', renderPosterPreview);
    });
    document.getElementById('poster-shared-toggle')?.addEventListener('change', renderPosterPreview);
    document.getElementById('print-poster-btn')?.addEventListener('click', printClassroomPoster);
    document.getElementById('close-poster-modal-btn')?.addEventListener('click', () => ctx.closeModal('poster-modal'));

    // 가정 연계 A4 대화 가이드 모달
    document.getElementById('open-family-guide-btn')?.addEventListener('click', openFamilyGuideModal);
    ['family-school-input', 'family-note-input'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', renderFamilyGuidePreview);
    });
    document.getElementById('print-family-guide-btn')?.addEventListener('click', printFamilyGuide);
    document.getElementById('close-family-guide-btn')?.addEventListener('click', () => ctx.closeModal('family-guide-modal'));

    // 우리 학교 상황 꾸러미 공유 모달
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
        ctx.showToast('⚠️ 꾸러미 파일 크기가 너무 커요(최대 2MB).');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => handleImportCustomPack(String(reader.result || ''));
      reader.onerror = () => ctx.showToast('⚠️ 파일을 읽지 못했어요.');
      reader.readAsText(file, 'utf-8');
    });
    document.getElementById('close-pack-modal-btn')?.addEventListener('click', () => ctx.closeModal('custom-pack-modal'));

    // 우리 반 좋은 말 약속판 모달
    document.getElementById('open-pledge-modal-btn')?.addEventListener('click', openClassPledgeModal);
    document.getElementById('pledge-class-input')?.addEventListener('input', renderPledgePreview);
    document.getElementById('pledge-lines-input')?.addEventListener('input', renderPledgePreview);
    document.getElementById('save-pledge-btn')?.addEventListener('click', handleSaveClassPledge);
    document.getElementById('print-pledge-btn')?.addEventListener('click', handlePrintClassPledge);
    document.getElementById('download-pledge-png-btn')?.addEventListener('click', handleDownloadClassPledgePng);
    document.getElementById('close-pledge-modal-btn')?.addEventListener('click', () => ctx.closeModal('pledge-modal'));

    // 교사용 우리 반 수업 진도 체크 & 일지 모달 (1줄 메모 편집 + CSV 내보내기)
    document.getElementById('class-taught-btn')?.addEventListener('click', toggleCurrentClassTaught);
    document.getElementById('open-class-log-btn')?.addEventListener('click', openClassLogModal);
    const classLogList = document.getElementById('class-log-list');
    classLogList?.addEventListener('click', e => {
      const openBtn = e.target.closest('[data-log-open]');
      if (openBtn) {
        ctx.closeModal('class-log-modal');
        ctx.openScenario(openBtn.dataset.logOpen);
        return;
      }
      const uncheckBtn = e.target.closest('[data-log-uncheck]');
      if (uncheckBtn) {
        if (ctx.isMemoryMode()) {
          ctx.showToast('🔒 공용 기기(기록 안 함) 모드에서는 수업 진도를 변경할 수 없어요.');
          return;
        }
        toggleClassTaught(uncheckBtn.dataset.logUncheck);
        renderClassLogModal();
        updateClassTaughtBadge();
        updateClassTaughtButton();
        ctx.refreshCurrentList();
      }
    });
    classLogList?.addEventListener('change', e => {
      const noteInput = e.target.closest('[data-log-note]');
      if (!noteInput) return;
      if (ctx.isMemoryMode()) {
        ctx.showToast('🔒 공용 기기(기록 안 함) 모드에서는 수업 메모를 수정할 수 없어요.');
        renderClassLogModal();
        return;
      }
      const id = noteInput.dataset.logNote;
      const res = updateClassTaughtNote(id, noteInput.value);
      if (res.ok) {
        ctx.showToast('📝 학급 1줄 관찰 메모를 저장했어요!');
      }
    });
    document.getElementById('copy-class-log-btn')?.addEventListener('click', copyClassLog);
    document.getElementById('csv-class-log-btn')?.addEventListener('click', downloadClassLogCsv);
    document.getElementById('print-class-log-btn')?.addEventListener('click', printClassLog);
    document.getElementById('close-class-log-btn')?.addEventListener('click', () => ctx.closeModal('class-log-modal'));
  }

  function resetTransient() {
    cancelRoulette();
    closeBoardPollPanel();
    closeBoardMemoPanel();
    clearBoardMemoInput();
    rouletteSelectedScenario = null;
    activeCourseId = null;
  }

  return {
    bindEvents,
    renderCourseGrid,
    cancelRoulette,
    toggleBoardPollPanel,
    closeBoardPollPanel,
    toggleBoardMemoPanel,
    closeBoardMemoPanel,
    clearBoardMemoInput,
    updateClassTaughtBadge,
    updateClassTaughtButton,
    handleImportCustomPack,
    buildCustomPackPayload: (name) => buildCustomPackPayload(ctx.getCustomScenarios(), name),
    resetTransient,
  };
}
