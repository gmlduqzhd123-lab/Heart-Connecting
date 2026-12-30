// 마음잇기 AI — 4단계 집중 위저드 · 기분 체크인 · 좋은 말 퀴즈 · 문장 조립기 · 3단계 말하기 UI 컨트롤러
import {
  MAX_REFLECTION_LEN,
  MAX_STEP_LEN,
  CATEGORY_REQUEST_CHIPS,
  APOLOGY_REQUEST_CHIPS,
  EMOTION_CHIPS,
  stepPrompts,
  escapeHtml,
} from './constants.js';
import { getStorage, setStorage, getStepsKey } from './storage.js';
import { analyzeSpeechWarmth } from './speech-coach.js';

export function createPracticeController(ctx) {
  let currentStep = 1;
  let stepInputs = { 1: '', 2: '', 3: '' };
  let wizardStep = 1;
  let quizSolved = false;
  let checkinMood = null;
  let asmFeeling = '';
  let asmPeer = '';
  let asmRequest = '';
  let kindHidden = false;
  let stepAutosaveTimer = null;

  function applyPracticeViewMode() {
    const isGuidedActive = ctx.isGuidedMode() && !ctx.isBoardMode();
    document.body.classList.toggle('guided-mode', isGuidedActive);

    const stepper = document.getElementById('wizard-stepper');
    const jumpNav = document.getElementById('practice-jump-nav');
    const toggleBtn = document.getElementById('view-mode-toggle-btn');

    if (stepper) stepper.classList.toggle('hidden', !isGuidedActive);
    if (jumpNav) jumpNav.classList.toggle('hidden', isGuidedActive || ctx.isBoardMode());
    if (toggleBtn) {
      toggleBtn.classList.toggle('hidden', ctx.isBoardMode());
      toggleBtn.textContent = ctx.isGuidedMode() ? '📄 한눈에' : '✨ 1단계씩';
    }

    const detailsEl = document.querySelector('.manual-steps-details');
    if (detailsEl && !isGuidedActive) {
      detailsEl.open = true;
    }
    const step4Guide = document.getElementById('step4-guide-details');
    if (step4Guide && ctx.isBoardMode()) {
      step4Guide.open = true;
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

    if (!isGuidedActive || wizardStep === 4) {
      ctx.onSyncBranchDraft();
    }
  }

  function setWizardStep(step, shouldScroll = true) {
    wizardStep = Math.max(1, Math.min(4, step));
    ctx.stopSpeaking();
    ctx.onCancelBreathing();
    ctx.onCancelSpeakRehearsal();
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
    ctx.onHighlightBreathing(false);
    ctx.onToggleBreathing(false);
  }

  // ===== Step 2: 2지선다 좋은 말 퀴즈 + 힌트 + 재도전 + 정적 비교 카드 =====
  function updateCompareDisplayMode() {
    const quizArea = document.getElementById('quiz-mode-area');
    const staticArea = document.getElementById('compare-static-area');
    const isGuidedActive = ctx.isGuidedMode() && !ctx.isBoardMode();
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

  function updateCompareCover() {
    const textEl = document.getElementById('compare-kind-text');
    const coverEl = document.getElementById('compare-kind-cover');
    const btn = document.getElementById('toggle-kind-btn');
    if (textEl) textEl.classList.toggle('hidden', kindHidden);
    if (coverEl) coverEl.classList.toggle('hidden', !kindHidden);
    if (btn) btn.textContent = kindHidden ? '💡 좋은 말 보기' : '👀 좋은 말 가리기';
  }

  function renderCompareCard() {
    const card = document.getElementById('compare-card');
    const currentScenario = ctx.getCurrentScenario();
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
            if (!wasAlreadySolved) ctx.celebrateSparkles();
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

  // ===== Step 3: 영역 맞춤 문장 조립 도우미 & 3단계 말하기 =====
  function renderAssemblerRequestChips(category, emotion = '') {
    const wrap = document.getElementById('asm-request-chips');
    const labelEl = document.getElementById('asm-request-label');
    if (!wrap) return;
    const isApology = emotion === '배려·사과';
    const chips = isApology
      ? APOLOGY_REQUEST_CHIPS
      : (CATEGORY_REQUEST_CHIPS[category] || CATEGORY_REQUEST_CHIPS['친구 관계']);
    if (labelEl) {
      labelEl.textContent = isApology
        ? '3) 사과·약속 고르기 (배려·사과 맞춤):'
        : `3) 바라는 점 고르기 (${category || '기본'} 맞춤):`;
    }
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
    if (detailsEl && ctx.isGuidedMode() && !ctx.isBoardMode()) {
      detailsEl.open = false;
    }
  }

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
    const sc = ctx.getCurrentScenario();
    if (!sc || ctx.isMemoryMode()) return false;
    return setStorage(getStepsKey(sc.id), stepInputs);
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

    const asmPreviewVisible = Boolean(
      ctx.isGuidedMode()
      && !ctx.isBoardMode()
      && !document.getElementById('assembler-preview')?.classList.contains('hidden'),
    );
    box.classList.toggle('is-compact-bar', asmPreviewVisible);
    body.innerHTML = rows
      .map(r => `<div class="summary-line"><span class="summary-label">${escapeHtml(r.label)}</span><p>${escapeHtml(r.text)}</p></div>`)
      .join('');
    box.classList.remove('hidden');
  }

  function applyAssembledSentence() {
    const prev = document.getElementById('assembler-preview');
    if (!asmFeeling && !asmPeer && !asmRequest) {
      if (prev) prev.classList.add('hidden');
      ctx.onSyncSpeechCoach();
      ctx.onSyncBranchDraft();
      return;
    }
    const isApology = asmFeeling === '미안했어';
    const sentence1 = asmFeeling
      ? (isApology ? '내가 먼저 배려하지 못해서 정말 미안했어.' : `나는 이 상황에서 정말 ${asmFeeling}.`)
      : '';
    const sentence2 = asmPeer || '';
    const hasLeadingCue = /^(다음에는|다음엔|앞으로는|이제는|네 마음을|내 실수를)/.test(asmRequest);
    const sentence3 = asmRequest ? (hasLeadingCue ? `${asmRequest}.` : `다음에는 ${asmRequest}.`) : '';
    const combined = [sentence1, sentence2, sentence3].filter(Boolean).join(' ');

    if (prev) {
      prev.innerHTML = `<span class="asm-done-tag">✨ 완성된 나의 말</span><p>“${escapeHtml(combined)}”</p>`;
      prev.classList.remove('hidden');
    }

    if (sentence1) stepInputs[1] = sentence1.slice(0, MAX_STEP_LEN);
    if (sentence2) stepInputs[2] = sentence2.slice(0, MAX_STEP_LEN);
    if (sentence3) stepInputs[3] = sentence3.slice(0, MAX_STEP_LEN);
    persistStepInputs();
    updateStepTabsState();
    renderDialogueSummary();
    syncPrintSteps();
    updateJumpNavCompletion();
    ctx.onSyncSpeechCoach();
    ctx.onSyncBranchDraft();
    ctx.renderDashboard(true);

    const inputEl = document.getElementById('step-input');
    if (inputEl && (currentStep === 1 || currentStep === 2 || currentStep === 3)) {
      inputEl.value = stepInputs[currentStep] || '';
      ctx.updateCharCounter('step-char-counter', inputEl.value.length, MAX_STEP_LEN);
    }
  }

  function saveCurrentStepInput() {
    clearTimeout(stepAutosaveTimer);
    const input = document.getElementById('step-input');
    if (input && ctx.getCurrentScenario()) {
      const clipped = input.value.slice(0, MAX_STEP_LEN);
      if (input.value !== clipped) input.value = clipped;
      stepInputs[currentStep] = clipped;
      persistStepInputs();
      updateStepTabsState();
      renderDialogueSummary();
      syncPrintSteps();
      updateJumpNavCompletion();
      ctx.onSyncSpeechCoach();
      ctx.onSyncBranchDraft();
    }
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
    ctx.updateCharCounter('step-char-counter', inputEl.value.length, MAX_STEP_LEN);

    inputEl.addEventListener('input', () => {
      const clipped = inputEl.value.slice(0, MAX_STEP_LEN);
      if (inputEl.value !== clipped) inputEl.value = clipped;
      stepInputs[currentStep] = clipped;
      ctx.updateCharCounter('step-char-counter', clipped.length, MAX_STEP_LEN);
      updateStepTabsState();
      renderDialogueSummary();
      syncPrintSteps();
      updateJumpNavCompletion();
      ctx.onSyncSpeechCoach();
      ctx.onSyncBranchDraft();
      clearTimeout(stepAutosaveTimer);
      stepAutosaveTimer = setTimeout(() => {
        persistStepInputs();
        ctx.renderDashboard(true);
      }, 300);
    });

    inputEl.addEventListener('blur', () => {
      saveCurrentStepInput();
      ctx.renderDashboard(true);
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
        ctx.updateCharCounter('step-char-counter', inputEl.value.length, MAX_STEP_LEN);
        clearTimeout(stepAutosaveTimer);
        persistStepInputs();
        updateStepTabsState();
        renderDialogueSummary();
        syncPrintSteps();
        updateJumpNavCompletion();
        ctx.onSyncSpeechCoach();
        ctx.onSyncBranchDraft();
        ctx.renderDashboard(true);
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
    const saved = ctx.isMemoryMode() ? null : getStorage(getStepsKey(id), null);
    stepInputs = {
      1: String(saved?.[1] || '').slice(0, MAX_STEP_LEN),
      2: String(saved?.[2] || '').slice(0, MAX_STEP_LEN),
      3: String(saved?.[3] || '').slice(0, MAX_STEP_LEN),
    };
    currentStep = 1;
    const sc = ctx.getCurrentScenario();
    renderAssemblerRequestChips(sc?.category, sc?.teaching?.emotion || '');
    resetSentenceAssembler();
    showStepContent(1);
    renderDialogueSummary();
    syncPrintSteps();
    updateJumpNavCompletion();
    ctx.onSyncSpeechCoach();

    document.querySelectorAll('.step').forEach(stepBtn => {
      stepBtn.onclick = () => {
        saveCurrentStepInput();
        showStepContent(parseInt(stepBtn.dataset.step, 10));
      };
    });
  }

  function applyCoachSuggestedFix(suggestedText) {
    const safeText = String(suggestedText || '').trim().slice(0, MAX_STEP_LEN);
    if (!safeText) return;
    [2, 3].forEach(k => {
      if (stepInputs[k] && analyzeSpeechWarmth(stepInputs[k]).harshHits.length > 0) {
        stepInputs[k] = '';
      }
    });
    stepInputs[1] = safeText;
    const inputEl = document.getElementById('step-input');
    if (inputEl && (currentStep === 1 || currentStep === 2 || currentStep === 3)) {
      inputEl.value = stepInputs[currentStep] || '';
      ctx.updateCharCounter('step-char-counter', inputEl.value.length, MAX_STEP_LEN);
    }
    const prev = document.getElementById('assembler-preview');
    if (prev && !prev.classList.contains('hidden')) {
      const combined = [stepInputs[1], stepInputs[2], stepInputs[3]].map(v => String(v || '').trim()).filter(Boolean).join(' ');
      prev.innerHTML = `<span class="asm-done-tag">✨ 다듬어진 나의 말</span><p>“${escapeHtml(combined)}”</p>`;
    }
    persistStepInputs();
    updateStepTabsState();
    renderDialogueSummary();
    syncPrintSteps();
    updateJumpNavCompletion();
    ctx.renderDashboard(true);
  }

  function clearAssemblerAndSteps() {
    clearTimeout(stepAutosaveTimer);
    asmFeeling = '';
    asmPeer = '';
    asmRequest = '';
    document.querySelectorAll('.asm-chip').forEach(c => c.classList.remove('active'));
    const prev = document.getElementById('assembler-preview');
    if (prev) {
      prev.innerHTML = '';
      prev.classList.add('hidden');
    }
    stepInputs = { 1: '', 2: '', 3: '' };
    const inputEl = document.getElementById('step-input');
    if (inputEl) {
      inputEl.value = '';
      ctx.updateCharCounter('step-char-counter', 0, MAX_STEP_LEN);
    }
    persistStepInputs();
    updateStepTabsState();
    renderDialogueSummary();
    syncPrintSteps();
    updateJumpNavCompletion();
    ctx.onSyncSpeechCoach();
    ctx.onSyncBranchDraft();
    ctx.renderDashboard(true);
    ctx.showToast('↺ 만든 문장 조각을 초기화했어요.');
  }

  function bindEvents() {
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

    document.querySelectorAll('.step4-jump-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const targetId = chip.dataset.s4Jump;
        const target = targetId && document.getElementById(targetId);
        document.querySelectorAll('.step4-jump-chip').forEach(c => c.classList.toggle('active', c === chip));
        if (target) {
          const y = target.getBoundingClientRect().top + window.scrollY - 78;
          window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
        }
      });
    });

    // Step 1 기분 체크인 (+ 화남·억울함 시 10초 호흡 추천)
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
        ctx.onHighlightBreathing(feeling === '화나' || feeling === '억울해');
        asmFeeling = phrase;
        document.querySelectorAll('[data-asm-feeling]').forEach(b => {
          b.classList.toggle('active', b.dataset.asmFeeling === phrase);
        });
        applyAssembledSentence();
        ctx.showToast(`💭 “${feeling}” 기분을 선택했어요.`);
      });
    });

    // Step 2 퀴즈 힌트 · 재도전 · 비교 커버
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

    // Step 3 문장 조립기 · 1클릭 초기화 · 대화 정리
    document.getElementById('asm-reset-btn')?.addEventListener('click', clearAssemblerAndSteps);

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
        ctx.showToast('💬 내가 만든 대화를 복사했어요.');
      } catch {
        ctx.showToast('복사에 실패했어요. 직접 선택해 복사해 주세요.');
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
        if (ctx.isGuidedMode() && !ctx.isBoardMode()) setWizardStep(4);
        refEl.focus();
        ctx.showToast('이미 마무리 성찰 칸에 옮겨져 있어요.');
        return;
      }
      const combined = existing ? `${existing}\n\n${summary}` : summary;
      refEl.value = combined.slice(0, MAX_REFLECTION_LEN);
      ctx.persistReflectionNow(true);
      if (ctx.isGuidedMode() && !ctx.isBoardMode()) setWizardStep(4);
      refEl.focus();
      ctx.showToast('📝 3단계 대화를 마무리 성찰 칸에 옮겨 적었어요.');
    });
  }

  function resetTransient() {
    clearTimeout(stepAutosaveTimer);
    stepInputs = { 1: '', 2: '', 3: '' };
    currentStep = 1;
    wizardStep = 1;
    checkinMood = null;
    asmFeeling = '';
    asmPeer = '';
    asmRequest = '';
    quizSolved = false;
    kindHidden = false;
    const stepInputEl = document.getElementById('step-input');
    if (stepInputEl) stepInputEl.value = '';
    const prevEl = document.getElementById('assembler-preview');
    if (prevEl) {
      prevEl.textContent = '';
      prevEl.classList.add('hidden');
    }
    const summaryEl = document.getElementById('dialogue-summary');
    if (summaryEl) {
      summaryEl.classList.add('hidden');
      summaryEl.classList.remove('is-compact-bar');
    }
    const summaryBody = document.getElementById('dialogue-summary-body');
    if (summaryBody) summaryBody.innerHTML = '';
    const printSteps = document.getElementById('print-steps-box');
    if (printSteps) printSteps.innerHTML = '';
    const manualDetails = document.querySelector('.manual-steps-details');
    if (manualDetails) manualDetails.open = false;
    const guideDetails = document.getElementById('step4-guide-details');
    if (guideDetails) guideDetails.open = false;
  }

  return {
    bindEvents,
    applyPracticeViewMode,
    setWizardStep,
    getWizardStep: () => wizardStep,
    setWizardStepSilent: (step) => { wizardStep = Math.max(1, Math.min(4, step)); },
    initStep1Checkin,
    renderCompareCard,
    syncPrintSteps,
    updateJumpNavCompletion,
    saveCurrentStepInput,
    clearAutosaveTimer: () => clearTimeout(stepAutosaveTimer),
    buildDialogueSummaryText,
    initPracticeSteps,
    getStepInputs: () => stepInputs,
    getCheckinMood: () => checkinMood,
    applyCoachSuggestedFix,
    resetTransient,
  };
}
