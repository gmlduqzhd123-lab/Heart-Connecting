// 마음잇기 AI — 교사용 모드 · 16:9 전자칠판 · 수업 타이머 · 묶음 활동지 · 우리 반 상황 CRUD 컨트롤러
import { lessonPresets, teacherTips, escapeHtml } from './constants.js';
import { getReflectionKey, getStepsKey, saveCustomScenarios } from './storage.js';
import { buildBundleWorksheetsHtml } from './bundle-print.js';
import {
  applyCustomTemplate,
  populateCustomScenarioForm,
  readCustomScenarioForm,
  snapshotSingleCustomScenario,
  restoreDeletedCustomScenario,
} from './custom-ui.js';

export function createTeacherController(ctx) {
  let boardMode = false;
  let boardStep = '1';

  let editingCustomId = null;
  let lastDeletedCustom = null;
  let undoCustomDeleteTimer = null;
  let bundleSelectedIds = new Set();

  let lessonTimer = null;
  let lessonTotalSeconds = 0;
  let lessonRemaining = 0;
  let lessonPaused = false;
  let lessonPresetMinutes = 0;

  // ===== 교사용 팁 · 전자칠판 모드 · 전체 화면 =====
  function updateTeacherTip() {
    const tipCard = document.getElementById('teacher-tip-card');
    const isTeacher = document.getElementById('teacher-mode')?.checked;
    const sc = ctx.getCurrentScenario();
    if (isTeacher && sc) {
      if (tipCard) tipCard.style.display = 'block';
      const customTip = sc.teaching?.tip;
      const tipTextEl = document.getElementById('teacher-tip-text');
      if (tipTextEl) {
        tipTextEl.textContent = customTip || teacherTips[sc.category] || '상황에 맞게 자유롭게 활용해 보세요.';
      }
    } else if (tipCard) {
      tipCard.style.display = 'none';
    }
  }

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
          ctx.showToast('이 브라우저에서는 전체 화면 전환을 지원하지 않아요.');
        }
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      ctx.showToast('전체 화면 전환이 차단되었어요. 키보드 F11을 눌러 보세요.');
    } finally {
      updateFullscreenBtnUI();
    }
  }

  function setBoardStep(step) {
    boardStep = step;
    ctx.syncTabSelection('.board-step-btn[data-board-step]', btn => btn.dataset.boardStep === step);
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
    ctx.applyPracticeViewMode();
    if (boardMode) {
      setBoardStep('1');
      ctx.updateClassTaughtButton?.();
    } else {
      ctx.closeBoardPollPanel();
      ctx.closeBoardMemoPanel?.();
      document.querySelectorAll('.board-section').forEach(sec => sec.classList.remove('board-hidden'));
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
    updateFullscreenBtnUI();
  }

  function updateModeUI(shouldRefreshList = false) {
    const isTeacher = Boolean(document.getElementById('teacher-mode')?.checked);
    document.body.classList.toggle('teacher-mode', isTeacher);
    updateTeacherTip();
    const presetCard = document.getElementById('lesson-preset-card');
    if (presetCard) presetCard.style.display = isTeacher ? 'block' : 'none';
    const boardBtn = document.getElementById('board-mode-btn');
    if (boardBtn) boardBtn.classList.toggle('hidden', !isTeacher);
    const untaughtBtn = document.getElementById('status-untaught-btn');
    if (untaughtBtn) {
      untaughtBtn.classList.toggle('hidden', !isTeacher);
      if (!isTeacher && untaughtBtn.classList.contains('active')) {
        document.querySelector('.status-filter-btn[data-status="all"]')?.click();
      }
    }
    ctx.updateClassTaughtButton();
    ctx.updateClassTaughtBadge();
    if (!isTeacher && boardMode) toggleBoardMode(false);
    if (shouldRefreshList) ctx.refreshCurrentList();
  }

  function enableTeacherBoardForScenario(scenarioId) {
    const teacherEl = document.getElementById('teacher-mode');
    if (teacherEl && !teacherEl.checked) {
      teacherEl.checked = true;
      updateModeUI(false);
      ctx.saveSettings();
    }
    ctx.openScenario(scenarioId);
    toggleBoardMode(true);
  }

  function launchTeacherQuickstart(minutes) {
    ctx.closeModal('teacher-quickstart-modal');
    const teacherEl = document.getElementById('teacher-mode');
    if (teacherEl && !teacherEl.checked) {
      teacherEl.checked = true;
      updateModeUI(false);
      ctx.saveSettings();
    }
    startLesson(minutes);

    const scenarios = ctx.getScenarios();
    let target = null;
    if (minutes === 40) {
      target = scenarios.find(s => s.category === '모둠 활동' && s.teaching?.recommended);
    }
    if (!target) {
      target = ctx.getTodayRecommendedScenario() || scenarios[0];
    }
    if (target) {
      ctx.openScenario(target.id);
      toggleBoardMode(true);
      ctx.showToast(`👩‍🏫 ${minutes}분 수업 칠판 모드를 바로 열었어요!`);
    }
  }

  // ===== 교사용 묶음 활동지 인쇄 모달 =====
  function renderBundleChecklist(query = '') {
    const listEl = document.getElementById('bundle-checklist');
    const countEl = document.getElementById('bundle-selected-count');
    if (countEl) countEl.textContent = `선택 ${bundleSelectedIds.size}개`;
    if (!listEl) return;

    const scenarios = ctx.getScenarios();
    const q = query.trim().toLowerCase();
    let pool = q
      ? scenarios.filter(s => (s._searchBlob || ctx.buildSearchBlob(s)).includes(q))
      : ctx.orderForAllView(scenarios);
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
      const defaultPicks = ctx.getScenarios().filter(s => s.teaching?.recommended).slice(0, 3);
      defaultPicks.forEach(s => bundleSelectedIds.add(s.id));
    }
    const searchEl = document.getElementById('bundle-search-input');
    if (searchEl) searchEl.value = '';
    renderBundleChecklist('');
    ctx.openModal('bundle-print-modal');
  }

  function applyBundlePreset(type) {
    bundleSelectedIds.clear();
    const catMap = {
      group: '모둠 활동',
      digital: '온라인·디지털',
      friends: '친구 관계',
      home: '가정·방과 후',
    };
    const targetCat = catMap[type];
    const picks = ctx.getScenarios().filter(s => s.category === targetCat && s.teaching?.recommended).slice(0, 3);
    picks.forEach(s => bundleSelectedIds.add(s.id));
    renderBundleChecklist(document.getElementById('bundle-search-input')?.value || '');
  }

  function executeBundlePrint() {
    const selected = ctx.getScenarios().filter(s => bundleSelectedIds.has(s.id));
    if (selected.length === 0) {
      ctx.showToast('인쇄할 상황을 1개 이상 선택해 주세요.');
      return;
    }
    ctx.closeModal('bundle-print-modal');
    const html = buildBundleWorksheetsHtml(selected);
    ctx.triggerPortfolioPrintHtml(html);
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
    if (!ctx.isSoundEnabled()) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const audio = new AudioCtx();
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.001, audio.currentTime + i * 0.16);
        gain.gain.exponentialRampToValueAtTime(0.12, audio.currentTime + i * 0.16 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + i * 0.16 + 0.35);
        osc.connect(gain);
        gain.connect(audio.destination);
        osc.start(audio.currentTime + i * 0.16);
        osc.stop(audio.currentTime + i * 0.16 + 0.38);
      });
    } catch {}
  }

  function updateTimerDisplay() {
    const safe = Math.max(0, lessonRemaining);
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    const formatted = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    const timeEl = document.getElementById('floating-timer-time');
    if (timeEl) timeEl.textContent = formatted;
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
        ctx.showToast('⏰ 수업 시간이 종료되었어요!');
      }
    }, 1000);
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
    ctx.showToast(`⏱ ${minutes}분 수업 타이머를 시작했어요.`);
  }

  // ===== 우리 반 커스텀 시나리오 생성 · 수정 · 공유 담기 · 삭제(10초 Undo) =====
  function updateCustomToolbarButtons() {
    const sc = ctx.getCurrentScenario();
    const id = sc?.id;
    const customList = ctx.getCustomScenarios();
    const inMyCustomList = Boolean(id && customList.some(s => s.id === id));
    const canSaveShared = Boolean(sc?.isShared && !inMyCustomList);
    document.getElementById('save-shared-custom-btn')?.classList.toggle('hidden', !canSaveShared);
    document.getElementById('edit-custom-btn')?.classList.toggle('hidden', !inMyCustomList);
    document.getElementById('delete-custom-btn')?.classList.toggle('hidden', !inMyCustomList);
  }

  function openCreateCustomModal() {
    editingCustomId = populateCustomScenarioForm(null);
    ctx.openModal('custom-scenario-modal');
  }

  function openEditCurrentCustomModal() {
    const sc = ctx.getCurrentScenario();
    if (!sc || !ctx.getCustomScenarios().some(s => s.id === sc.id)) return;
    editingCustomId = populateCustomScenarioForm(sc);
    ctx.openModal('custom-scenario-modal');
  }

  function saveSharedCustomScenarioToLocal() {
    const sc = ctx.getCurrentScenario();
    const customList = ctx.getCustomScenarios();
    if (!sc || !sc.isShared) return;
    if (customList.some(s => s.id === sc.id)) {
      updateCustomToolbarButtons();
      ctx.showToast('이미 우리 반 목록에 담겨 있어요.');
      return;
    }
    const { isShared: _drop, ...cleanObj } = sc;
    const nextList = [cleanObj, ...customList];
    if (!ctx.isMemoryMode()) {
      saveCustomScenarios(nextList);
      ctx.rebuildScenarios(true);
    } else {
      ctx.setCustomScenarios(nextList);
      ctx.rebuildScenarios(false);
    }
    const fresh = ctx.getScenarios().find(s => s.id === cleanObj.id) || cleanObj;
    ctx.setCurrentScenario(fresh);
    updateCustomToolbarButtons();
    ctx.renderDashboard(false);
    ctx.showToast('📥 내 기기의 ✨ 우리 반 목록에 담았어요!');
  }

  let lastCustomSubmitAt = 0;

  function handleCustomScenarioSubmit(e) {
    e.preventDefault();
    if (document.getElementById('custom-scenario-modal')?.classList.contains('hidden')) return;
    const now = Date.now();
    if (now - lastCustomSubmitAt < 450) return;
    const isEditing = Boolean(editingCustomId);
    const built = readCustomScenarioForm(editingCustomId);
    if (!built) {
      ctx.showToast('제목과 상황 설명(5자 이상)을 입력해 주세요.');
      const titleEl = document.getElementById('custom-title');
      const sitEl = document.getElementById('custom-situation');
      if (titleEl && !titleEl.value.trim()) titleEl.focus();
      else sitEl?.focus();
      return;
    }
    lastCustomSubmitAt = now;

    const customList = ctx.getCustomScenarios();
    const nextList = isEditing
      ? customList.map(s => (s.id === editingCustomId ? built : s))
      : [built, ...customList];

    if (!ctx.isMemoryMode()) {
      saveCustomScenarios(nextList);
      ctx.rebuildScenarios(true);
    } else {
      ctx.setCustomScenarios(nextList);
      ctx.rebuildScenarios(false);
    }

    editingCustomId = null;
    populateCustomScenarioForm(null);
    ctx.closeModal('custom-scenario-modal');
    ctx.renderDashboard(false);
    ctx.refreshCurrentList();
    if (isEditing) {
      ctx.showScenario(built.id);
      ctx.showToast('💾 우리 반 상황을 수정했어요!');
    } else {
      ctx.openScenario(built.id);
      ctx.showToast('✨ 우리 반 상황을 만들었어요! 바로 연습하거나 QR로 공유해 보세요.');
    }
  }

  function undoDeleteCustomScenario() {
    if (!lastDeletedCustom) return;
    clearTimeout(undoCustomDeleteTimer);
    const snap = lastDeletedCustom;
    lastDeletedCustom = null;
    const restored = restoreDeletedCustomScenario(snap, ctx.getCustomScenarios(), ctx.isMemoryMode());
    ctx.setCustomScenarios(restored);
    ctx.rebuildScenarios(!ctx.isMemoryMode());
    ctx.renderDashboard(false);
    ctx.refreshCurrentList();
    ctx.showToast('↩️ 삭제했던 우리 반 상황을 복구했어요!');
  }

  function deleteCurrentCustomScenario() {
    const sc = ctx.getCurrentScenario();
    const customList = ctx.getCustomScenarios();
    if (!sc || !customList.some(s => s.id === sc.id)) return;
    clearTimeout(undoCustomDeleteTimer);
    const targetId = sc.id;
    const mem = ctx.isMemoryMode();
    lastDeletedCustom = snapshotSingleCustomScenario(sc, mem);
    const nextList = customList.filter(s => s.id !== targetId);
    ctx.setCustomScenarios(nextList);
    if (!mem) {
      saveCustomScenarios(nextList);
      try {
        localStorage.removeItem(getReflectionKey(targetId));
        localStorage.removeItem(getStepsKey(targetId));
      } catch {}
    }
    ctx.rebuildScenarios(!mem);
    if (ctx.getCurrentFilter() === 'custom' && nextList.length === 0) {
      ctx.syncTabSelection('.filter-btn', b => b.dataset.category === 'all');
      ctx.renderScenarioList('all');
    }
    ctx.showIntro(false, { skipSave: true });
    ctx.renderDashboard(false);
    undoCustomDeleteTimer = setTimeout(() => {
      lastDeletedCustom = null;
    }, 10000);
    ctx.showToast('🗑️ 우리 반 상황을 삭제했어요.', {
      actionLabel: '↩️ 되돌리기',
      duration: 10000,
      onAction: undoDeleteCustomScenario,
    });
  }

  function bindEvents() {
    document.getElementById('teacher-mode')?.addEventListener('change', () => {
      updateModeUI(true);
      ctx.saveSettings();
    });

    document.getElementById('teacher-quickstart-btn')?.addEventListener('click', () => ctx.openModal('teacher-quickstart-modal'));
    document.getElementById('open-teacher-quickstart-btn')?.addEventListener('click', () => ctx.openModal('teacher-quickstart-modal'));
    document.getElementById('close-tqs-modal')?.addEventListener('click', () => ctx.closeModal('teacher-quickstart-modal'));
    document.querySelectorAll('.tqs-card').forEach(btn => {
      btn.addEventListener('click', () => launchTeacherQuickstart(parseInt(btn.dataset.tqsMin, 10)));
    });

    document.getElementById('open-custom-modal-btn')?.addEventListener('click', openCreateCustomModal);
    document.getElementById('teacher-custom-btn')?.addEventListener('click', openCreateCustomModal);
    document.getElementById('save-shared-custom-btn')?.addEventListener('click', saveSharedCustomScenarioToLocal);
    document.getElementById('edit-custom-btn')?.addEventListener('click', openEditCurrentCustomModal);
    document.getElementById('delete-custom-btn')?.addEventListener('click', deleteCurrentCustomScenario);
    document.getElementById('cancel-custom-btn')?.addEventListener('click', () => {
      editingCustomId = null;
      ctx.closeModal('custom-scenario-modal');
    });
    document.querySelectorAll('[data-custom-template]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (applyCustomTemplate(btn.dataset.customTemplate)) {
          ctx.showToast('⚡ 빠른 템플릿을 채웠어요! 우리 반에 맞게 조금만 다듬어 보세요.');
        }
      });
    });
    document.getElementById('custom-scenario-form')?.addEventListener('submit', handleCustomScenarioSubmit);

    document.getElementById('open-bundle-print-btn')?.addEventListener('click', openBundlePrintModal);
    document.getElementById('cancel-bundle-btn')?.addEventListener('click', () => ctx.closeModal('bundle-print-modal'));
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
            ctx.showToast('묶음 활동지는 한 번에 최대 6개까지 고를 수 있어요.');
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
      const sc = ctx.getCurrentScenario();
      if (!sc) return;
      ctx.speakText(`${sc.title}. ${sc.situation}`, 'situation');
    });
    document.getElementById('board-timer5-btn')?.addEventListener('click', () => startLesson(5));
    document.getElementById('board-timer10-btn')?.addEventListener('click', () => startLesson(10));
    document.getElementById('board-fullscreen-btn')?.addEventListener('click', toggleBoardFullscreen);
    document.getElementById('board-exit-btn')?.addEventListener('click', () => toggleBoardMode(false));

    document.getElementById('teacher-tips-btn')?.addEventListener('click', () => ctx.openModal('teacher-modal'));
    document.getElementById('close-modal')?.addEventListener('click', () => ctx.closeModal('teacher-modal'));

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

    document.addEventListener('fullscreenchange', updateFullscreenBtnUI);
  }

  function resetTransient() {
    clearTimeout(undoCustomDeleteTimer);
    lastDeletedCustom = null;
    editingCustomId = null;
    ['custom-title', 'custom-situation', 'custom-harsh', 'custom-kind', 'custom-questions', 'bundle-search-input'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    if (boardMode) toggleBoardMode(false);
  }

  return {
    bindEvents,
    isBoardMode: () => boardMode,
    getBoardStep: () => boardStep,
    setBoardStep,
    toggleBoardMode,
    updateTeacherTip,
    updateModeUI,
    enableTeacherBoardForScenario,
    renderLessonPresets,
    startLesson,
    updateCustomToolbarButtons,
    clearEditingCustom: () => { editingCustomId = null; },
    resetTransient,
  };
}
