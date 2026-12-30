// 마음잇기 AI — 학생 자율·성장 도구 UI 컨트롤러 (3분/60초 챌린지 · 성장 리포트/수료증 · 주간 미션 · 스튜디오 · 14일 스트릭 · 10가지 감정 돋보기)
import { POST_MOOD_OPTIONS, escapeHtml, formatDateYmd } from './constants.js';
import { downloadChallengeCardPng } from './mind-card.js';
import { createChallengeSession, getChallengeTitle, loadChallengeStats, recordChallengeResult } from './challenge.js';
import { analyzeSpeechWarmth } from './speech-coach.js';
import { buildGrowthReportData, buildGrowthCertificateHtml } from './growth-report.js';
import {
  STUDIO_FEELING_CHIPS,
  STUDIO_QUICK_EXAMPLES,
  analyzeStudioDraft,
  buildStudioReactionComparison,
  renderStudioCardCanvas,
  buildStudioPrintNoteHtml,
} from './imessage-studio.js';
import { loadActivityDates, computeStreakSummary } from './streak.js';
import { EMOTION_GUIDE_LIST, getEmotionGuide } from './emotion-guide.js';

export function createStudentToolsController(ctx) {
  let challengeSession = null;
  let challengeCategory = 'all';
  let challengeSpeedMode = false;
  let challengeSecondsLeft = 60;
  let challengeTimerId = null;
  let lastChallengeResult = null;
  let lastGrowthReport = null;
  let studioFeeling = '';
  let studioControlsReady = false;
  let activeEmotionGuideKey = '속상함';

  // ===== 4. 🎯 3분/60초 스피드 좋은 말 챌린지 (영역별 도전 + 타임어택 + 문제 TTS + 단축키 + 오답 복습) =====
  function stopChallengeTimer() {
    if (challengeTimerId) {
      clearInterval(challengeTimerId);
      challengeTimerId = null;
    }
    document.getElementById('challenge-timer-pill')?.classList.remove('is-urgent');
  }

  function updateChallengeSpeedUI() {
    const speedBtn = document.getElementById('challenge-speed-btn');
    const timerPill = document.getElementById('challenge-timer-pill');
    if (speedBtn) {
      speedBtn.classList.toggle('active', challengeSpeedMode);
      speedBtn.setAttribute('aria-pressed', challengeSpeedMode ? 'true' : 'false');
      speedBtn.textContent = challengeSpeedMode ? '⏱ 60초 켜짐' : '⏱ 60초 모드';
    }
    if (timerPill) {
      timerPill.classList.toggle('hidden', !challengeSpeedMode);
      timerPill.textContent = `⏱ ${challengeSecondsLeft}초`;
      timerPill.classList.toggle('is-urgent', challengeSpeedMode && challengeSecondsLeft <= 10);
    }
  }

  function startChallengeTimer() {
    stopChallengeTimer();
    challengeSecondsLeft = 60;
    updateChallengeSpeedUI();
    if (!challengeSpeedMode) return;
    challengeTimerId = setInterval(() => {
      challengeSecondsLeft -= 1;
      updateChallengeSpeedUI();
      if (challengeSecondsLeft <= 0) {
        stopChallengeTimer();
        ctx.showToast('⏰ 60초 타임어택 종료! 지금까지 푼 결과를 확인해 봐요!');
        showChallengeResult();
      }
    }, 1000);
  }

  function toggleChallengeSpeedMode() {
    challengeSpeedMode = !challengeSpeedMode;
    if (challengeSession && !challengeSession.finished) {
      startChallengeRound(challengeCategory, false);
    } else {
      updateChallengeSpeedUI();
    }
    ctx.showToast(challengeSpeedMode ? '⏱ 60초 타임어택 모드를 시작했어요!' : '⏱ 시간 제한 없는 기본 모드로 바꿨어요.');
  }

  function speakChallengeQuestion() {
    if (!challengeSession) return;
    const q = challengeSession.questions[challengeSession.index];
    if (!q) return;
    const spoken = `${q.scenario.title}. ${q.scenario.situation}. 첫 번째. ${q.choices[0]?.text || ''}. 두 번째. ${q.choices[1]?.text || ''}.`;
    ctx.speakText(spoken, 'challenge_q', { pitch: 1.02 });
  }

  function handleChallengeKeydown(e) {
    if (!challengeSession || challengeSession.finished) return false;
    const inField = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (inField) return false;
    const q = challengeSession.questions[challengeSession.index];
    if (!q) return false;
    if (!q.answered && (e.key === '1' || e.key === '2')) {
      e.preventDefault();
      handleChallengePick(e.key === '1' ? 0 : 1);
      return true;
    }
    if (q.answered && e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('challenge-next-btn')?.click();
      return true;
    }
    return false;
  }

  function startChallengeRound(category = challengeCategory, shouldOpenModal = false) {
    challengeCategory = category || 'all';
    const session = createChallengeSession(ctx.getScenarios(), 5, challengeCategory);
    if (!session) {
      ctx.showToast('선택한 영역에 챌린지 문제가 아직 없어요.');
      return;
    }
    stopChallengeTimer();
    challengeSession = session;
    lastChallengeResult = null;
    const catSelect = document.getElementById('challenge-cat-select');
    if (catSelect) catSelect.value = challengeCategory;
    document.getElementById('challenge-play-view')?.classList.remove('hidden');
    document.getElementById('challenge-result-view')?.classList.add('hidden');
    renderChallengeQuestion();
    startChallengeTimer();
    if (shouldOpenModal) ctx.openModal('challenge-modal');
  }

  function openChallengeModal() {
    startChallengeRound('all', true);
  }

  function renderChallengeQuestion() {
    if (!challengeSession) return;
    const { questions, index, combo } = challengeSession;
    const q = questions[index];
    if (!q) return;

    const progEl = document.getElementById('challenge-progress-pill');
    const comboEl = document.getElementById('challenge-combo-pill');
    const catEl = document.getElementById('challenge-cat-badge');
    const ttsBtn = document.getElementById('challenge-tts-btn');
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
    if (ttsBtn) ttsBtn.classList.toggle('hidden', !ctx.isTtsSupported());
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
    if (!challengeSession || challengeSession.finished) return;
    stopChallengeTimer();
    ctx.stopSpeaking?.();
    challengeSession.finished = true;
    const total = challengeSession.questions.length;
    const { score, maxCombo, questions } = challengeSession;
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
    const wrongWrap = document.getElementById('challenge-wrong-wrap');
    const wrongList = document.getElementById('challenge-wrong-list');

    if (iconEl) iconEl.textContent = badge.icon;
    if (titleEl) titleEl.textContent = badge.title;
    if (commentEl) commentEl.textContent = badge.comment;
    if (scoreEl) scoreEl.textContent = `${score} / ${total}`;
    if (comboEl) comboEl.textContent = `🔥 ${maxCombo}콤보`;
    if (bestEl) {
      bestEl.textContent = ctx.isMemoryMode()
        ? '🔒 공용 기기 모드에서는 최고 기록이 저장되지 않아요.'
        : `🏆 누적 도전 ${stats.plays}회 · 최고 점수 ${stats.bestScore}/${total} · 최고 ${stats.bestCombo}콤보`;
    }

    const wrongItems = questions.filter(q => q.answered && !q.isCorrect).map(q => q.scenario);
    if (wrongWrap && wrongList) {
      if (wrongItems.length > 0) {
        wrongList.innerHTML = wrongItems.map(sc => `
          <button type="button" class="course-item-btn challenge-review-btn" data-review-scenario="${escapeHtml(sc.id)}">
            <span>[${escapeHtml(sc.category)}] ${escapeHtml(sc.title)}</span>
            <span class="review-go-tag">바로 연습 →</span>
          </button>
        `).join('');
        wrongWrap.classList.remove('hidden');
      } else {
        wrongList.innerHTML = '';
        wrongWrap.classList.add('hidden');
      }
    }

    ctx.recordTodayActivity?.();
    ctx.celebrateSparkles();
    ctx.completeWeeklyMission('challenge_play');
  }

  async function handleDownloadChallengeCard() {
    if (!lastChallengeResult) return;
    const res = await downloadChallengeCardPng(lastChallengeResult);
    ctx.showToast(res.ok ? '🖼️ 챌린지 결과 카드 PNG 이미지를 저장했어요!' : '⚠️ 이미지 저장에 실패했어요.');
  }


  // ===== 10. 🏆 나의 성장 리포트 & A4 마음잇기 수료증 (A6: 8영역 클릭 이동 · 스트릭 · 배지 도감 힌트) =====
  function openGrowthReportModal() {
    const streakSummary = computeStreakSummary(loadActivityDates());
    const report = buildGrowthReportData({
      scenarios: ctx.getScenarios(),
      opened: ctx.getOpened(),
      completed: ctx.getCompleted(),
      reflectionIds: ctx.getReflectionIds(),
      moodShiftMap: ctx.getMoodShiftMap(),
      challengeStats: loadChallengeStats(),
      unlockedBadges: ctx.getUnlockedBadges(),
      streak: streakSummary,
    });
    lastGrowthReport = report;

    const kpiEl = document.getElementById('report-kpi-grid');
    if (kpiEl) {
      kpiEl.innerHTML = `
        <div class="report-kpi-card"><span>연습 완료</span><strong>${report.completedCount}개</strong></div>
        <div class="report-kpi-card"><span>성찰 기록</span><strong>${report.reflectionCount}개</strong></div>
        <div class="report-kpi-card"><span>꽃 피운 영역</span><strong>${report.bloomedCategories} / ${report.totalCategories}</strong></div>
        <div class="report-kpi-card"><span>챌린지 최고</span><strong>${report.challengeStats.bestScore} / 5</strong></div>
      `;
    }

    const streakBox = document.getElementById('report-streak-box');
    if (streakBox) {
      if (ctx.isMemoryMode()) {
        streakBox.innerHTML = '<span>🔒 공용 기기 모드에서는 연속 습관 기록이 저장되지 않아요.</span>';
      } else {
        streakBox.innerHTML = `
          <div class="report-streak-stats">
            <span>🔥 현재 <strong>${streakSummary.current}일 연속</strong></span>
            <span>🏆 최고 <strong>${streakSummary.best}일</strong></span>
            <span>📅 누적 연습일 <strong>${streakSummary.totalDays}일</strong></span>
          </div>
          <p class="report-streak-cap">${escapeHtml(streakSummary.caption)}</p>
        `;
      }
    }

    const barsEl = document.getElementById('report-category-bars');
    if (barsEl) {
      barsEl.innerHTML = report.categories.map(c => `
        <button type="button" class="report-cat-row" data-report-cat="${escapeHtml(c.cat)}" title="${escapeHtml(c.cat)} 영역 바로 연습하기">
          <span class="report-cat-name">${escapeHtml(c.cat)}</span>
          <div class="report-cat-track"><div class="report-cat-fill" style="width:${c.pct}%"></div></div>
          <span class="report-cat-val">${c.done}/${c.total} →</span>
        </button>
      `).join('');
    }

    const moodEl = document.getElementById('report-mood-summary');
    if (moodEl) {
      if (report.moodTotal > 0) {
        moodEl.innerHTML = POST_MOOD_OPTIONS.map(o => `
          <span class="badge-pill">${o.icon} ${escapeHtml(o.label)} <strong>${report.moodCounts[o.id] || 0}회</strong></span>
        `).join('');
      } else {
        moodEl.innerHTML = '<span class="report-empty-note">상황을 완료하고 “연습 후 내 마음”을 누르면 변화가 이곳에 모여요.</span>';
      }
    }

    const badgeEl = document.getElementById('report-badge-grid');
    if (badgeEl) {
      badgeEl.innerHTML = report.badges.map(b => `
        <button type="button" class="report-badge-chip ${b.unlocked ? 'is-unlocked' : 'is-locked'}" data-badge-id="${escapeHtml(b.id)}" aria-pressed="false">
          ${b.icon} ${escapeHtml(b.label)}
        </button>
      `).join('');
    }
    const badgeHintEl = document.getElementById('report-badge-hint');
    if (badgeHintEl) {
      badgeHintEl.innerHTML = '';
      badgeHintEl.classList.add('hidden');
    }

    ctx.openModal('growth-report-modal');
  }

  function printGrowthCertificate() {
    if (!lastGrowthReport) return;
    const studentName = (document.getElementById('cert-student-name')?.value || '').trim();
    const html = buildGrowthCertificateHtml(lastGrowthReport, studentName);
    ctx.closeModal('growth-report-modal');
    ctx.triggerPortfolioPrintHtml(html);
  }


  // ===== 15. 🗓️ 이번 주 마음 미션 1탭 바로 실행 =====
  function handleWeeklyMissionClick(missionId) {
    if (!missionId) return;
    if (missionId === 'challenge_play') {
      openChallengeModal();
      return;
    }
    const targetId = ctx.pickMissionScenarioId();
    if (!targetId) return;
    ctx.openScenario(targetId);
    if (['branch_solve', 'pair_or_turn', 'role_swap', 'reflection_or_card'].includes(missionId)) {
      ctx.setWizardStep(4);
      const focusMap = {
        branch_solve: ['branch-sim-card', '🔀 2턴 분기 대화에서 첫 마디를 골라 보세요!'],
        pair_or_turn: ['sec-dialogue', '🎭 번갈아 말하기나 👥 짝꿍 2인 역할극을 눌러 보세요!'],
        role_swap: ['inline-swap-btn', '🔄 친구 입장으로 바꿔 보기 버튼을 눌러 보세요!'],
        reflection_or_card: ['sec-reflection', '✍️ 한 줄 성찰을 저장하거나 마음 카드를 만들어 보세요!'],
      };
      const [elId, msg] = focusMap[missionId];
      setTimeout(() => {
        document.getElementById(elId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
      ctx.showToast(msg);
    } else {
      ctx.showToast('✅ 이 상황을 4단계 끝까지 연습해 보세요!');
    }
  }

  // ===== 16. ✍️ 자유 입력 '내 고민 나-전달법 변환기(말 바꾸기 스튜디오)' (B1) =====
  function ensureStudioControls() {
    if (studioControlsReady) return;
    studioControlsReady = true;
    const presetBar = document.getElementById('studio-preset-bar');
    if (presetBar) {
      const labelHtml = '<span class="custom-template-label">⚡ 예시로 연습:</span>';
      const btnsHtml = STUDIO_QUICK_EXAMPLES.map(ex => `
        <button type="button" class="template-chip-btn" data-studio-preset="${escapeHtml(ex.id)}">${escapeHtml(ex.label)}</button>
      `).join('');
      presetBar.innerHTML = labelHtml + btnsHtml;
    }
    const chipsBox = document.getElementById('studio-feeling-chips');
    if (chipsBox) {
      chipsBox.innerHTML = STUDIO_FEELING_CHIPS.map(c => `
        <button type="button" class="asm-chip" data-studio-feeling="${escapeHtml(c.phrase)}" aria-pressed="false">${escapeHtml(c.label)}</button>
      `).join('');
    }
  }

  function readStudioInputs() {
    return {
      recipient: (document.getElementById('studio-recipient-input')?.value || '').trim() || '친구에게',
      rawDraft: (document.getElementById('studio-raw-input')?.value || '').trim(),
      fact: (document.getElementById('studio-fact-input')?.value || '').trim(),
      feeling: studioFeeling,
      request: (document.getElementById('studio-request-input')?.value || '').trim(),
    };
  }

  function syncStudioFeelingChipsUI() {
    document.querySelectorAll('#studio-feeling-chips [data-studio-feeling]').forEach(btn => {
      const active = btn.dataset.studioFeeling === studioFeeling;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function updateStudioPreview() {
    const inputs = readStudioInputs();
    const res = analyzeStudioDraft(inputs);
    const card = document.getElementById('studio-coach-card');
    const tempEl = document.getElementById('studio-coach-temp');
    const outEl = document.getElementById('studio-output-text');
    const tipEl = document.getElementById('studio-coach-tip');
    const fixBtn = document.getElementById('studio-auto-fix-btn');
    const ttsBtn = document.getElementById('studio-tts-btn');

    if (card) card.className = `studio-coach-card is-${res.coach.level}`;
    if (tempEl) tempEl.textContent = res.coach.label;
    if (outEl) {
      outEl.textContent = res.composed
        ? `“${res.composed}”`
        : (res.targetText ? `“${res.targetText}”` : '위 칸을 채우거나 예시를 누르면 나-전달법 문장이 완성돼요!');
    }
    if (tipEl) {
      if (inputs.rawDraft && res.rawCoach?.harshHits?.length > 0 && res.composed && res.coach.harshHits.length === 0) {
        tipEl.textContent = '✨ 처음 떠올린 속상한 말을 상처 주지 않는 따뜻한 나-전달법으로 멋지게 바꿨어요!';
      } else {
        tipEl.textContent = res.coach.feedback;
      }
    }
    const needsFix = Boolean(res.coach.suggestedFix || (res.rawCoach?.harshHits?.length > 0 && !res.composed));
    if (fixBtn) fixBtn.classList.toggle('hidden', !needsFix);
    if (ttsBtn) {
      ttsBtn.disabled = !res.recommendedText;
      ttsBtn.classList.toggle('hidden', !ctx.isTtsSupported());
    }
    const compareEl = document.getElementById('studio-reaction-compare');
    if (compareEl) {
      const cmp = buildStudioReactionComparison({
        recipient: inputs.recipient,
        rawDraft: inputs.rawDraft,
        composed: res.composed,
        feeling: inputs.feeling,
      });
      if (cmp) {
        compareEl.innerHTML = `
          <div class="reaction-col is-harsh">
            <span class="reaction-col-tag">${escapeHtml(cmp.harshCard.badge)}</span>
            <p class="reaction-col-quote">${escapeHtml(cmp.harshCard.reply)}</p>
            <small class="reaction-col-note">${escapeHtml(cmp.harshCard.feeling)}</small>
          </div>
          <div class="reaction-col is-warm">
            <span class="reaction-col-tag">${escapeHtml(cmp.warmCard.badge)}</span>
            <p class="reaction-col-quote">${escapeHtml(cmp.warmCard.reply)}</p>
            <small class="reaction-col-note">${escapeHtml(cmp.warmCard.feeling)}</small>
          </div>
        `;
        compareEl.classList.remove('hidden');
      } else {
        compareEl.innerHTML = '';
        compareEl.classList.add('hidden');
      }
    }
    return { inputs, res };
  }

  function openStudioModal() {
    ensureStudioControls();
    updateStudioPreview();
    ctx.openModal('studio-modal');
  }

  function applyStudioPreset(presetId) {
    const preset = STUDIO_QUICK_EXAMPLES.find(ex => ex.id === presetId);
    if (!preset) return;
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    setVal('studio-recipient-input', preset.recipient);
    setVal('studio-raw-input', preset.rawDraft);
    setVal('studio-fact-input', preset.fact);
    setVal('studio-request-input', preset.request);
    studioFeeling = preset.feeling;
    syncStudioFeelingChipsUI();
    updateStudioPreview();
    ctx.showToast(`⚡ ‘${preset.label}’ 예시를 채웠어요! 내 이야기로 바꿔 보세요.`);
  }

  function applyStudioAutoFix() {
    const factEl = document.getElementById('studio-fact-input');
    const reqEl = document.getElementById('studio-request-input');
    const inputs = readStudioInputs();
    if (!studioFeeling) {
      studioFeeling = '속상했어';
      syncStudioFeelingChipsUI();
    }
    if (factEl) {
      if (!inputs.fact) {
        factEl.value = '방금 있었던 일 때문에';
      } else if (analyzeSpeechWarmth(inputs.fact).harshHits.length > 0) {
        factEl.value = '방금 있었던 일 때문에';
      }
    }
    if (reqEl) {
      if (!inputs.request || analyzeSpeechWarmth(inputs.request).harshHits.length > 0) {
        reqEl.value = '서로 기분 상하지 않게 차분히 이야기해 줬으면 좋겠어';
      }
    }
    updateStudioPreview();
    ctx.celebrateSparkles();
    ctx.showToast('✨ 상처 주는 말을 따뜻한 나-전달법으로 다듬었어요!');
  }

  function speakStudioMessage() {
    const { res } = updateStudioPreview();
    if (!res.recommendedText) {
      ctx.showToast('먼저 전하고 싶은 마음을 적어 보세요!');
      return;
    }
    ctx.speakText(res.recommendedText, 'studio_msg', { pitch: 1.04 });
  }

  async function copyStudioMessage() {
    const { inputs, res } = updateStudioPreview();
    if (!res.recommendedText) {
      ctx.showToast('복사할 나-전달법 문장을 먼저 만들어 보세요!');
      return;
    }
    const text = `To. ${inputs.recipient}\n${res.recommendedText}`;
    try {
      await navigator.clipboard.writeText(text);
      ctx.recordTodayActivity?.();
      ctx.showToast('📋 나-전달법 마음 쪽지 문장을 복사했어요!');
    } catch {
      ctx.showToast('복사에 실패했어요. 직접 선택해 복사해 주세요.');
    }
  }

  function downloadStudioPng() {
    const { inputs, res } = updateStudioPreview();
    if (!res.recommendedText) {
      ctx.showToast('저장할 나-전달법 문장을 먼저 만들어 보세요!');
      return;
    }
    const canvas = renderStudioCardCanvas({
      recipient: inputs.recipient,
      message: res.recommendedText,
      feeling: inputs.feeling,
      date: formatDateYmd(),
    });
    if (!canvas) {
      ctx.showToast('⚠️ 이미지 저장에 실패했어요.');
      return;
    }
    try {
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `마음잇기_마음쪽지_${formatDateYmd().replace(/\./g, '')}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      ctx.recordTodayActivity?.();
      ctx.celebrateSparkles();
      ctx.showToast('🖼️ 따뜻한 마음 쪽지 PNG 이미지를 저장했어요!');
    } catch {
      ctx.showToast('⚠️ 이미지 저장에 실패했어요. A4 인쇄를 이용해 주세요.');
    }
  }

  function printStudioNote() {
    const { inputs, res } = updateStudioPreview();
    if (!res.recommendedText) {
      ctx.showToast('인쇄할 나-전달법 문장을 먼저 만들어 보세요!');
      return;
    }
    const html = buildStudioPrintNoteHtml({
      recipient: inputs.recipient,
      message: res.recommendedText,
      feeling: inputs.feeling,
      date: formatDateYmd(),
    });
    ctx.closeModal('studio-modal');
    ctx.recordTodayActivity?.();
    ctx.triggerPortfolioPrintHtml(html);
  }

  // ===== 17. 🔥 최근 14일 스티커 달력 & 연속 마음 습관 위젯 (B2) =====
  function renderStreakWidget() {
    const widget = document.getElementById('streak-widget');
    const badgeEl = document.getElementById('streak-badge');
    const rowEl = document.getElementById('streak-calendar-row');
    const capEl = document.getElementById('streak-caption');
    if (!widget) return;
    if (ctx.isMemoryMode()) {
      widget.classList.add('hidden');
      return;
    }
    widget.classList.remove('hidden');
    const summary = computeStreakSummary(loadActivityDates());
    if (badgeEl) {
      badgeEl.textContent = summary.current > 0 ? `🔥 ${summary.current}일 연속` : '🌱 오늘 시작';
    }
    if (rowEl) {
      rowEl.innerHTML = summary.last14Days.map(d => `
        <div class="streak-day ${d.done ? 'is-done' : ''} ${d.isToday ? 'is-today' : ''}" title="${escapeHtml(d.iso)} (${escapeHtml(d.weekday)}) ${d.done ? '연습 완료' : '미실시'}">
          <span class="streak-day-w">${escapeHtml(d.weekday)}</span>
          <span class="streak-day-dot" aria-hidden="true">${d.done ? '💖' : d.dayNum}</span>
        </div>
      `).join('');
    }
    if (capEl) capEl.textContent = summary.caption;
  }


  // ===== 19. 🔍 오프라인 10가지 감정 돋보기 사전 (v14) =====
  let emotionGuideTabsReady = false;

  function renderEmotionGuideModal(selectedKey = activeEmotionGuideKey) {
    const item = getEmotionGuide(selectedKey);
    activeEmotionGuideKey = item.emotion;

    const tabsEl = document.getElementById('emotion-guide-tabs');
    if (tabsEl) {
      if (!emotionGuideTabsReady || tabsEl.children.length !== EMOTION_GUIDE_LIST.length) {
        emotionGuideTabsReady = true;
        tabsEl.innerHTML = EMOTION_GUIDE_LIST.map(g => {
          const active = g.emotion === item.emotion;
          return `<button type="button" class="emotion-guide-tab${active ? ' active' : ''}" role="tab" aria-selected="${active ? 'true' : 'false'}" tabindex="${active ? '0' : '-1'}" data-guide-tab="${escapeHtml(g.emotion)}">${g.icon} ${escapeHtml(g.emotion)}</button>`;
        }).join('');
      } else {
        tabsEl.querySelectorAll('[data-guide-tab]').forEach(btn => {
          const active = btn.dataset.guideTab === item.emotion;
          btn.classList.toggle('active', active);
          btn.setAttribute('aria-selected', active ? 'true' : 'false');
          btn.tabIndex = active ? 0 : -1;
        });
      }
    }

    const cardEl = document.getElementById('emotion-guide-card');
    if (cardEl) {
      const matchCount = ctx.getScenarios().filter(s => s.teaching?.emotion === item.emotion).length;
      const wordsHtml = item.sampleWords
        .map(w => `<span class="emotion-guide-word">#${escapeHtml(w)}</span>`)
        .join('');
      cardEl.innerHTML = `
        <div class="emotion-guide-head">
          <div class="emotion-guide-title-wrap">
            <span class="emotion-guide-icon" aria-hidden="true">${item.icon}</span>
            <div>
              <h4 class="emotion-guide-name">${escapeHtml(item.emotion)}</h4>
              <p class="emotion-guide-summary">${escapeHtml(item.summary)}</p>
            </div>
          </div>
          <span class="emotion-guide-count">관련 상황 ${matchCount}개</span>
        </div>
        <div class="emotion-guide-grid">
          <div class="emotion-guide-block">
            <strong>💓 몸과 마음 신호</strong>
            <p>${escapeHtml(item.bodySignal)}</p>
          </div>
          <div class="emotion-guide-block">
            <strong>🌿 10초 마음 진정 팁</strong>
            <p>${escapeHtml(item.calmTip)}</p>
          </div>
        </div>
        <div class="emotion-guide-starter">
          <strong>💬 이렇게 말해 볼 수 있어요 (나-전달법 첫 마디)</strong>
          <p>${escapeHtml(item.starterPhrase)}</p>
        </div>
        <div class="emotion-guide-words" aria-label="비슷한 감정 낱말">${wordsHtml}</div>
        <div class="emotion-guide-foot">
          <button type="button" id="emotion-guide-jump-btn" class="modal-primary-btn" data-guide-emotion="${escapeHtml(item.emotion)}">
            ${item.icon} ‘#${escapeHtml(item.emotion)}’ 상황 ${matchCount}개 바로 보기 →
          </button>
        </div>
      `;
    }
  }

  function openEmotionGuideModal(initialEmotion = null) {
    renderEmotionGuideModal(initialEmotion || activeEmotionGuideKey);
    ctx.openModal('emotion-guide-modal');
  }

  function resetStudioForm() {
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.value = v;
    };
    setVal('studio-recipient-input', '친구에게');
    setVal('studio-raw-input', '');
    setVal('studio-fact-input', '');
    setVal('studio-request-input', '');
    studioFeeling = '';
    syncStudioFeelingChipsUI();
    updateStudioPreview();
  }

  function bindEvents() {
    document.getElementById('welcome-challenge-btn')?.addEventListener('click', openChallengeModal);
    document.getElementById('dash-challenge-btn')?.addEventListener('click', openChallengeModal);
    document.getElementById('welcome-studio-btn')?.addEventListener('click', openStudioModal);
    document.getElementById('dash-studio-btn')?.addEventListener('click', openStudioModal);
    document.getElementById('open-growth-report-btn')?.addEventListener('click', openGrowthReportModal);
    document.getElementById('open-emotion-guide-btn')?.addEventListener('click', () => openEmotionGuideModal());
    document.getElementById('welcome-emotion-guide-btn')?.addEventListener('click', () => openEmotionGuideModal());

    // 이번 주 마음 미션 1탭 바로 실행
    document.getElementById('weekly-mission-list')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-mission-id]');
      if (btn) handleWeeklyMissionClick(btn.dataset.missionId);
    });

    // 챌린지 모달 (영역별 선택 + 60초 타임어택 + TTS + 오답 복습)
    document.getElementById('challenge-cat-select')?.addEventListener('change', e => {
      startChallengeRound(e.target.value || 'all', false);
    });
    document.getElementById('challenge-speed-btn')?.addEventListener('click', toggleChallengeSpeedMode);
    document.getElementById('challenge-tts-btn')?.addEventListener('click', speakChallengeQuestion);
    document.getElementById('challenge-choices')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-challenge-idx]');
      if (btn) handleChallengePick(parseInt(btn.dataset.challengeIdx, 10));
    });
    document.getElementById('challenge-next-btn')?.addEventListener('click', () => {
      if (!challengeSession) return;
      if (challengeSession.index + 1 >= challengeSession.questions.length) showChallengeResult();
      else {
        challengeSession.index += 1;
        renderChallengeQuestion();
      }
    });
    document.getElementById('challenge-wrong-list')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-review-scenario]');
      if (btn) {
        ctx.closeModal('challenge-modal');
        ctx.openScenario(btn.dataset.reviewScenario);
      }
    });
    document.getElementById('challenge-retry-btn')?.addEventListener('click', () => startChallengeRound(challengeCategory, false));
    document.getElementById('challenge-download-png-btn')?.addEventListener('click', handleDownloadChallengeCard);
    document.getElementById('close-challenge-btn')?.addEventListener('click', () => ctx.closeModal('challenge-modal'));
    document.getElementById('close-challenge-result-btn')?.addEventListener('click', () => ctx.closeModal('challenge-modal'));

    // 성장 리포트 & 수료증 모달
    document.getElementById('report-category-bars')?.addEventListener('click', e => {
      const row = e.target.closest('[data-report-cat]');
      if (!row) return;
      const cat = row.dataset.reportCat;
      const targetId = ctx.pickMissionScenarioId(cat);
      ctx.closeModal('growth-report-modal');
      if (targetId) {
        ctx.openScenario(targetId);
        ctx.showToast(`🌸 [${cat}] 영역으로 바로 이동했어요!`);
      }
    });
    document.getElementById('report-badge-grid')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-badge-id]');
      if (!btn || !lastGrowthReport) return;
      const badge = lastGrowthReport.badges.find(b => b.id === btn.dataset.badgeId);
      if (!badge) return;
      document.querySelectorAll('#report-badge-grid .report-badge-chip').forEach(c => {
        const active = c === btn;
        c.classList.toggle('is-selected', active);
        c.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      const hintEl = document.getElementById('report-badge-hint');
      if (hintEl) {
        hintEl.innerHTML = `${badge.icon} <strong>${escapeHtml(badge.label)}</strong>: ${escapeHtml(badge.hint)}${badge.progressText ? ` · <span class="badge-hint-progress">${escapeHtml(badge.progressText)}</span>` : ''}`;
        hintEl.classList.remove('hidden');
      }
    });
    document.getElementById('print-certificate-btn')?.addEventListener('click', printGrowthCertificate);
    document.getElementById('close-growth-report-btn')?.addEventListener('click', () => ctx.closeModal('growth-report-modal'));

    // 자유 입력 나-전달법 스튜디오 모달
    document.getElementById('studio-preset-bar')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-studio-preset]');
      if (btn) applyStudioPreset(btn.dataset.studioPreset);
    });
    document.getElementById('studio-feeling-chips')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-studio-feeling]');
      if (!btn) return;
      const val = btn.dataset.studioFeeling;
      studioFeeling = studioFeeling === val ? '' : val;
      syncStudioFeelingChipsUI();
      updateStudioPreview();
    });
    ['studio-recipient-input', 'studio-raw-input', 'studio-fact-input', 'studio-request-input'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', updateStudioPreview);
    });
    document.getElementById('studio-clear-btn')?.addEventListener('click', () => {
      resetStudioForm();
      ctx.showToast('↺ 스튜디오 입력을 모두 비웠어요!');
    });
    document.getElementById('studio-auto-fix-btn')?.addEventListener('click', applyStudioAutoFix);
    document.getElementById('studio-tts-btn')?.addEventListener('click', speakStudioMessage);
    document.getElementById('studio-copy-btn')?.addEventListener('click', copyStudioMessage);
    document.getElementById('studio-png-btn')?.addEventListener('click', downloadStudioPng);
    document.getElementById('studio-print-btn')?.addEventListener('click', printStudioNote);
    document.getElementById('close-studio-modal-btn')?.addEventListener('click', () => ctx.closeModal('studio-modal'));

    // 10가지 감정 돋보기 모달 (전역 WAI-ARIA tablist 키보드 탐색 연동)
    document.getElementById('emotion-guide-tabs')?.addEventListener('click', e => {
      const tab = e.target.closest('[data-guide-tab]');
      if (tab) renderEmotionGuideModal(tab.dataset.guideTab);
    });
    document.getElementById('emotion-guide-card')?.addEventListener('click', e => {
      const jumpBtn = e.target.closest('[data-guide-emotion]');
      if (!jumpBtn) return;
      const emotion = jumpBtn.dataset.guideEmotion;
      ctx.closeModal('emotion-guide-modal');
      ctx.filterByEmotionFromGuide?.(emotion);
    });
    document.getElementById('close-emotion-guide-btn')?.addEventListener('click', () => ctx.closeModal('emotion-guide-modal'));
  }

  function resetTransient() {
    stopChallengeTimer();
    challengeSession = null;
    challengeCategory = 'all';
    challengeSpeedMode = false;
    challengeSecondsLeft = 60;
    lastChallengeResult = null;
    lastGrowthReport = null;
    activeEmotionGuideKey = '속상함';
    resetStudioForm();
    const certNameEl = document.getElementById('cert-student-name');
    if (certNameEl) certNameEl.value = '';
    const badgeHintEl = document.getElementById('report-badge-hint');
    if (badgeHintEl) {
      badgeHintEl.textContent = '';
      badgeHintEl.classList.add('hidden');
    }
    document.querySelectorAll('#report-badge-grid .report-badge-chip.is-selected').forEach(el => {
      el.classList.remove('is-selected');
    });
  }

  return {
    bindEvents,
    openChallengeModal,
    stopChallengeTimer,
    handleChallengeKeydown,
    openStudioModal,
    renderStudioCardCanvas,
    resetStudioForm,
    renderStreakWidget,
    openEmotionGuideModal,
    resetTransient,
  };
}
