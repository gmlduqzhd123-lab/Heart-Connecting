// 마음잇기 AI — v9~v12 통합 기능 UI 컨트롤러 (사전 · 말 온도계 · 2턴 분기 · 3분/60초 챌린지 · 수업 꾸러미 · 룰렛 · QR 포스터 · 짝꿍 2인 · 꾸러미 공유 · 성장 리포트/수료증 · 학급 약속판 · 스튜디오 · 14일 스트릭 · 수업 진도 일지)
import { GLOSSARY_TERMS, POST_MOOD_OPTIONS, escapeHtml, formatDateYmd, formatPreview } from './constants.js';
import { saveCustomScenarios } from './storage.js';
import { buildBundleWorksheetsHtml } from './bundle-print.js';
import { downloadChallengeCardPng } from './mind-card.js';
import { createChallengeSession, getChallengeTitle, loadChallengeStats, recordChallengeResult } from './challenge.js';
import { buildBranchSimulation } from './branch-sim.js';
import { analyzeSpeechWarmth } from './speech-coach.js';
import { SCHOOL_COURSES, resolveCourseScenarios, buildCourseLessonPlanText } from './courses.js';
import { spinScenarioRoulette } from './roulette.js';
import { buildClassroomPosterHtml } from './poster-print.js';
import { buildPairRoleplayState } from './pair-roleplay.js';
import { buildCustomPackPayload, importCustomPackJson } from './custom-pack.js';
import { buildGrowthReportData, buildGrowthCertificateHtml } from './growth-report.js';
import {
  loadClassPledge,
  saveClassPledge,
  buildClassPledgePosterHtml,
  downloadClassPledgePng,
} from './class-pledge.js';
import { startBreathingCycle } from './breathing.js';
import { createBoardPollState, voteBoardPoll, resetBoardPoll, getBoardPollSummary } from './board-poll.js';
import { buildFamilyGuideHtml } from './family-guide.js';
import {
  STUDIO_FEELING_CHIPS,
  STUDIO_QUICK_EXAMPLES,
  analyzeStudioDraft,
  renderStudioCardCanvas,
  buildStudioPrintNoteHtml,
} from './imessage-studio.js';
import { loadActivityDates, computeStreakSummary } from './streak.js';
import {
  loadClassTaughtMap,
  toggleClassTaught,
  resolveTaughtEntries,
  buildClassTeachingLogText,
  buildClassTeachingLogPrintHtml,
} from './class-log.js';

export function createFeaturesController(ctx) {
  let activeGlossaryTerm = '';
  let challengeSession = null;
  let challengeCategory = 'all';
  let challengeSpeedMode = false;
  let challengeSecondsLeft = 60;
  let challengeTimerId = null;
  let lastChallengeResult = null;
  let branchState = null;
  let activeCourseId = null;
  let rouletteController = null;
  let rouletteSelectedScenario = null;
  let pairRoleplayState = null;
  let lastSpeechCoach = null;
  let lastGrowthReport = null;
  let breathingController = null;
  let speakRehearsalTimer = null;
  let boardPollState = createBoardPollState('compare');
  let boardPollOpen = false;
  let studioFeeling = '';
  let studioControlsReady = false;

  // ===== 1. 1탭 어려운 말 사전 (Step 2) =====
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

  // ===== 2. 🌡️ Step 3 실시간 따뜻한 말 온도계 (나-전달법 코치) =====
  function getCombinedUserSpeech() {
    const inputs = ctx.getStepInputs();
    return [inputs[1], inputs[2], inputs[3]].map(v => String(v || '').trim()).filter(Boolean).join(' ');
  }

  function updateSpeechCoachUI() {
    const box = document.getElementById('speech-coach-box');
    const labelEl = document.getElementById('speech-coach-label');
    const fillEl = document.getElementById('speech-coach-fill');
    const fbEl = document.getElementById('speech-coach-feedback');
    const fixBtn = document.getElementById('speech-coach-fix-btn');
    const ttsBtn = document.getElementById('speech-coach-tts-btn');
    const speakBtn = document.getElementById('speech-coach-speak-btn');
    if (!box) return;

    const sc = ctx.getCurrentScenario();
    const combined = getCombinedUserSpeech();
    const res = analyzeSpeechWarmth(combined, sc?.teaching?.emotion || '서운함');
    lastSpeechCoach = res;

    box.className = `speech-coach-box is-${res.level}`;
    if (labelEl) labelEl.textContent = res.label;
    if (fillEl) fillEl.style.width = `${Math.max(8, Math.min(100, Math.round(res.temp)))}%`;
    if (fbEl) fbEl.textContent = res.feedback;
    if (fixBtn) fixBtn.classList.toggle('hidden', !res.suggestedFix);
    if (ttsBtn) {
      ttsBtn.disabled = !combined;
      ttsBtn.classList.toggle('hidden', !ctx.isTtsSupported());
    }
    if (speakBtn) speakBtn.disabled = !combined;
  }

  function cancelSpeakRehearsal() {
    if (speakRehearsalTimer) {
      clearInterval(speakRehearsalTimer);
      speakRehearsalTimer = null;
    }
    const statusEl = document.getElementById('speech-coach-rehearsal-status');
    if (statusEl) {
      statusEl.textContent = '';
      statusEl.classList.add('hidden');
    }
  }

  function speakUserDraft() {
    const combined = getCombinedUserSpeech();
    if (!combined) {
      ctx.showToast('먼저 내 마음을 한 문장만 만들어 보세요!');
      return;
    }
    ctx.speakText(combined, 'user_speech', { pitch: 1.04 });
  }

  function runSpeakRehearsal() {
    const combined = getCombinedUserSpeech();
    if (!combined) {
      ctx.showToast('먼저 내 마음을 한 문장만 만들어 보세요!');
      return;
    }
    cancelSpeakRehearsal();
    const statusEl = document.getElementById('speech-coach-rehearsal-status');
    if (!statusEl) return;
    let left = 3;
    statusEl.className = 'speech-coach-rehearsal-status';
    statusEl.textContent = `🎤 지금 큰 소리로 한 번 말해 보세요! (${left}초) — “${formatPreview(combined, 46)}”`;
    speakRehearsalTimer = setInterval(() => {
      left -= 1;
      if (left > 0) {
        statusEl.textContent = `🎤 또박또박 내 마음을 말해 보고 있어요… (${left}초)`;
      } else {
        clearInterval(speakRehearsalTimer);
        speakRehearsalTimer = null;
        statusEl.className = 'speech-coach-rehearsal-status is-done';
        statusEl.textContent = '🎉 멋져요! 입 밖으로 한 번 말해 보니 훨씬 자연스럽고 자신감이 생기죠?';
        ctx.celebrateSparkles();
      }
    }, 1000);
  }

  function applySuggestedWarmSpeech() {
    if (!lastSpeechCoach?.suggestedFix) return;
    ctx.applyCoachSuggestedFix(lastSpeechCoach.suggestedFix);
    updateSpeechCoachUI();
    syncBranchWithUserDraft();
    ctx.showToast('✨ 비난하는 말을 따뜻한 나-전달법으로 다듬었어요!');
  }

  // ===== 3. 🔀 2턴 분기 대화 체험 (Step 3 내 말 연동!) =====
  function initBranchSimulation(scenario) {
    const userDraft = getCombinedUserSpeech();
    const data = buildBranchSimulation(scenario, userDraft);
    branchState = data ? { data, stage: 1, log: [], coach: null } : null;
    renderBranchSimulation();
  }

  function syncBranchWithUserDraft() {
    const sc = ctx.getCurrentScenario();
    if (!sc) return;
    // 아직 대화를 시작하지 않은 1턴 대기 상태일 때만 Step 3 최신 문장을 자동 반영
    if (!branchState || (branchState.stage === 1 && branchState.log.length === 0)) {
      initBranchSimulation(sc);
    }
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
        ? (data.hasUserDraft ? '1턴 · 내 말로 바로 실험!' : '1턴 · 첫 마디 선택')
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
          <button type="button" class="branch-choice-btn ${opt.id === 'user_custom' ? 'is-user-draft' : ''}" data-branch-choice="${escapeHtml(opt.id)}">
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
      const tone = opt.tone || (opt.id === 'harsh' ? 'harsh' : (opt.advances ? 'warm' : ''));
      branchState.log.push({ side: 'me', role: '나', text: opt.text });
      branchState.log.push({ side: 'peer', role: data.peerRole, text: opt.peerReply, tone });
      branchState.coach = {
        text: opt.advances ? `💖 ${opt.coaching}` : `💡 ${opt.coaching}`,
        positive: Boolean(opt.advances),
      };
      if (opt.advances) branchState.stage = 2;
      renderBranchSimulation();
    } else if (stage === 2) {
      const opt = data.turn2Options.find(o => o.id === choiceId);
      if (!opt) return;
      branchState.log.push({ side: 'me', role: '나', text: opt.text });
      branchState.log.push({ side: 'peer', role: data.peerRole, text: opt.peerReply, tone: 'warm' });
      branchState.coach = { text: `🎉 ${opt.coaching}`, positive: true };
      branchState.stage = 'done';
      renderBranchSimulation();
      ctx.celebrateSparkles();
      ctx.showToast('🎉 2턴 분기 대화를 따뜻하게 해결했어요!');
      ctx.completeWeeklyMission('branch_solve');
    }
  }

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
    if (location.protocol === 'https:') return `${location.origin}${location.pathname}`;
    return document.documentElement.dataset.qrUrl || `${location.origin}${location.pathname}`;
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

  // ===== 8. 👥 짝꿍 2인 1태블릿 역할극 카드 모드 =====
  function openPairRoleplayModal() {
    const sc = ctx.getCurrentScenario();
    if (!sc) return;
    const swapped = ctx.isRoleSwapped();
    const data = buildPairRoleplayState(sc, swapped);
    if (!data || data.turns.length === 0) return;
    pairRoleplayState = { data, turnIdx: 0, flipped: false, swapped };
    renderPairRoleplayModal();
    ctx.openModal('pair-roleplay-modal');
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
    const sc = ctx.getCurrentScenario();
    if (!pairRoleplayState || !sc) return;
    pairRoleplayState.swapped = !pairRoleplayState.swapped;
    pairRoleplayState.data = buildPairRoleplayState(sc, pairRoleplayState.swapped);
    pairRoleplayState.turnIdx = 0;
    renderPairRoleplayModal();
    ctx.showToast('⇄ 짝꿍 A와 짝꿍 B의 역할을 서로 맞바꿨어요!');
  }

  function stepPairTurn(delta) {
    if (!pairRoleplayState) return;
    const total = pairRoleplayState.data.turns.length;
    const next = pairRoleplayState.turnIdx + delta;
    if (next >= total) {
      ctx.celebrateSparkles();
      ctx.showToast('🎉 짝꿍과 2인 역할극을 끝까지 마쳤어요!');
      ctx.completeWeeklyMission('pair_or_turn');
      ctx.closeModal('pair-roleplay-modal');
      return;
    }
    pairRoleplayState.turnIdx = Math.max(0, next);
    renderPairRoleplayModal();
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

  // ===== 12. 🌬️ 마음 진정 10초 호흡 가이드 (Step 1 감정 조절 브리지) =====
  function cancelBreathing() {
    if (breathingController) {
      breathingController.cancel();
      breathingController = null;
    }
    const orb = document.getElementById('breathing-orb');
    if (orb) orb.style.transform = 'scale(1)';
    const startBtn = document.getElementById('breathing-start-btn');
    if (startBtn) startBtn.disabled = false;
  }

  function highlightBreathingOffer(shouldHighlight) {
    const btn = document.getElementById('open-breathing-btn');
    if (!btn) return;
    btn.classList.toggle('is-suggested', Boolean(shouldHighlight));
    btn.textContent = shouldHighlight
      ? '🌬️ 화·억울함 잠깐 식히기 (10초 호흡 추천!)'
      : '🌬️ 10초 숨 고르기';
  }

  function toggleBreathingBox(forceOpen = null) {
    const box = document.getElementById('breathing-box');
    const btn = document.getElementById('open-breathing-btn');
    if (!box) return;
    const open = forceOpen === null ? box.classList.contains('hidden') : Boolean(forceOpen);
    box.classList.toggle('hidden', !open);
    btn?.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) {
      cancelBreathing();
    } else {
      const labelEl = document.getElementById('breathing-phase-label');
      const countEl = document.getElementById('breathing-count');
      if (labelEl) labelEl.textContent = '시작 버튼을 누르고 원의 움직임에 맞춰 10초만 숨을 골라 볼까요?';
      if (countEl) countEl.textContent = '10초';
    }
  }

  function startBreathing() {
    cancelBreathing();
    const box = document.getElementById('breathing-box');
    if (box) box.classList.remove('hidden');
    const orb = document.getElementById('breathing-orb');
    const labelEl = document.getElementById('breathing-phase-label');
    const countEl = document.getElementById('breathing-count');
    const startBtn = document.getElementById('breathing-start-btn');
    if (startBtn) startBtn.disabled = true;

    breathingController = startBreathingCycle({
      onTick: (snap) => {
        if (labelEl) labelEl.textContent = snap.label;
        if (countEl) countEl.textContent = snap.done ? '완료!' : `${snap.remainingInPhase}초`;
        if (orb) {
          orb.dataset.phase = snap.phaseId;
          orb.style.transform = `scale(${snap.scale})`;
        }
      },
      onDone: () => {
        breathingController = null;
        if (startBtn) {
          startBtn.disabled = false;
          startBtn.textContent = '🔄 한 번 더 호흡하기';
        }
        ctx.celebrateSparkles();
        ctx.showToast('🌿 10초 호흡 완료! 이제 차분해진 마음으로 이야기해 봐요.');
      },
    });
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

  // ===== 18. 🏫 교사용 '우리 반 수업 진도 체크 & 창체·인성 일지' (B3) =====
  function updateClassTaughtBadge() {
    const badge = document.getElementById('class-taught-badge');
    if (!badge) return;
    const count = Object.keys(loadClassTaughtMap()).length;
    badge.textContent = String(count);
  }

  function updateClassTaughtButton() {
    const btn = document.getElementById('class-taught-btn');
    if (!btn) return;
    const sc = ctx.getCurrentScenario();
    const isTeacher = Boolean(document.getElementById('teacher-mode')?.checked);
    btn.classList.toggle('hidden', !isTeacher || !sc);
    if (!sc) return;
    const taughtMap = loadClassTaughtMap();
    const isTaught = Boolean(taughtMap[sc.id]);
    btn.classList.toggle('active', isTaught);
    btn.setAttribute('aria-pressed', isTaught ? 'true' : 'false');
    btn.textContent = isTaught ? '🏫 수업 완료 ✓' : '🏫 수업 체크';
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
    const printBtn = document.getElementById('print-class-log-btn');
    const entries = resolveTaughtEntries(ctx.getScenarios(), loadClassTaughtMap());
    const hasEntries = entries.length > 0;
    if (copyBtn) copyBtn.disabled = !hasEntries;
    if (printBtn) printBtn.disabled = !hasEntries;
    if (summaryEl) {
      summaryEl.textContent = hasEntries
        ? `🏫 지금까지 우리 반과 함께 수업한 상황은 총 ${entries.length}개예요.`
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

  // ===== 통합 이벤트 바인딩 =====
  function bindEvents() {
    document.getElementById('welcome-challenge-btn')?.addEventListener('click', openChallengeModal);
    document.getElementById('dash-challenge-btn')?.addEventListener('click', openChallengeModal);
    document.getElementById('welcome-studio-btn')?.addEventListener('click', openStudioModal);
    document.getElementById('dash-studio-btn')?.addEventListener('click', openStudioModal);
    document.getElementById('dash-roulette-btn')?.addEventListener('click', openRouletteModal);
    document.getElementById('open-growth-report-btn')?.addEventListener('click', openGrowthReportModal);

    // 이번 주 마음 미션 1탭 바로 실행
    document.getElementById('weekly-mission-list')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-mission-id]');
      if (btn) handleWeeklyMissionClick(btn.dataset.missionId);
    });

    // Step 1: 10초 숨 고르기
    document.getElementById('open-breathing-btn')?.addEventListener('click', () => toggleBreathingBox());
    document.getElementById('breathing-start-btn')?.addEventListener('click', startBreathing);
    document.getElementById('breathing-close-btn')?.addEventListener('click', () => toggleBreathingBox(false));

    // Step 2: 1탭 사전
    document.querySelectorAll('.glossary-term-btn').forEach(btn => {
      btn.addEventListener('click', () => toggleGlossaryTerm(btn.dataset.term));
    });

    // Step 3: 말 온도계 1탭 다듬기 · 내 말 들어보기 · 3초 말하기 연습
    document.getElementById('speech-coach-fix-btn')?.addEventListener('click', applySuggestedWarmSpeech);
    document.getElementById('speech-coach-tts-btn')?.addEventListener('click', speakUserDraft);
    document.getElementById('speech-coach-speak-btn')?.addEventListener('click', runSpeakRehearsal);

    // Step 4: 짝꿍 2인 모드 & 2턴 분기 대화
    document.getElementById('pair-roleplay-btn')?.addEventListener('click', openPairRoleplayModal);
    document.getElementById('branch-sim-choices')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-branch-choice]');
      if (btn) handleBranchChoice(btn.dataset.branchChoice);
    });
    document.getElementById('branch-sim-reset-btn')?.addEventListener('click', () => {
      const sc = ctx.getCurrentScenario();
      if (sc) initBranchSimulation(sc);
    });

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

    // 룰렛 모달 (교사 패널 + 전자칠판 바 연동)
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

    // 교실 A4 QR 포스터
    document.getElementById('open-poster-modal-btn')?.addEventListener('click', openPosterModal);
    ['poster-place-input', 'poster-headline-input', 'poster-subtitle-input'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', renderPosterPreview);
    });
    document.getElementById('print-poster-btn')?.addEventListener('click', printClassroomPoster);
    document.getElementById('close-poster-modal-btn')?.addEventListener('click', () => ctx.closeModal('poster-modal'));

    // 가정 연계 A4 대화 가이드 모달
    document.getElementById('open-family-guide-btn')?.addEventListener('click', openFamilyGuideModal);
    ['family-school-input', 'family-note-input'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', renderFamilyGuidePreview);
    });
    document.getElementById('print-family-guide-btn')?.addEventListener('click', printFamilyGuide);
    document.getElementById('close-family-guide-btn')?.addEventListener('click', () => ctx.closeModal('family-guide-modal'));

    // 짝꿍 2인 역할극 모달
    document.getElementById('pair-flip-btn')?.addEventListener('click', togglePairFlip);
    document.getElementById('pair-swap-btn')?.addEventListener('click', swapPairRoles);
    document.getElementById('pair-prev-btn')?.addEventListener('click', () => stepPairTurn(-1));
    document.getElementById('pair-next-btn')?.addEventListener('click', () => stepPairTurn(1));
    document.getElementById('close-pair-modal-btn')?.addEventListener('click', () => ctx.closeModal('pair-roleplay-modal'));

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

    // 성장 리포트 & 수료증 모달 (A6: 클릭 이동 · 배지 힌트)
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

    // 우리 반 좋은 말 약속판 모달
    document.getElementById('open-pledge-modal-btn')?.addEventListener('click', openClassPledgeModal);
    document.getElementById('pledge-class-input')?.addEventListener('input', renderPledgePreview);
    document.getElementById('pledge-lines-input')?.addEventListener('input', renderPledgePreview);
    document.getElementById('save-pledge-btn')?.addEventListener('click', handleSaveClassPledge);
    document.getElementById('print-pledge-btn')?.addEventListener('click', handlePrintClassPledge);
    document.getElementById('download-pledge-png-btn')?.addEventListener('click', handleDownloadClassPledgePng);
    document.getElementById('close-pledge-modal-btn')?.addEventListener('click', () => ctx.closeModal('pledge-modal'));

    // B1: 자유 입력 나-전달법 스튜디오 모달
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
    document.getElementById('studio-auto-fix-btn')?.addEventListener('click', applyStudioAutoFix);
    document.getElementById('studio-tts-btn')?.addEventListener('click', speakStudioMessage);
    document.getElementById('studio-copy-btn')?.addEventListener('click', copyStudioMessage);
    document.getElementById('studio-png-btn')?.addEventListener('click', downloadStudioPng);
    document.getElementById('studio-print-btn')?.addEventListener('click', printStudioNote);
    document.getElementById('close-studio-modal-btn')?.addEventListener('click', () => ctx.closeModal('studio-modal'));

    // B3: 교사용 우리 반 수업 진도 체크 & 일지 모달
    document.getElementById('class-taught-btn')?.addEventListener('click', toggleCurrentClassTaught);
    document.getElementById('open-class-log-btn')?.addEventListener('click', openClassLogModal);
    document.getElementById('class-log-list')?.addEventListener('click', e => {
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
    document.getElementById('copy-class-log-btn')?.addEventListener('click', copyClassLog);
    document.getElementById('print-class-log-btn')?.addEventListener('click', printClassLog);
    document.getElementById('close-class-log-btn')?.addEventListener('click', () => ctx.closeModal('class-log-modal'));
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

  function resetAllTransient() {
    cancelRoulette();
    cancelBreathing();
    cancelSpeakRehearsal();
    stopChallengeTimer();
    closeBoardPollPanel();
    toggleBreathingBox(false);
    highlightBreathingOffer(false);
    rouletteSelectedScenario = null;
    challengeSession = null;
    challengeCategory = 'all';
    challengeSpeedMode = false;
    challengeSecondsLeft = 60;
    lastChallengeResult = null;
    branchState = null;
    activeCourseId = null;
    pairRoleplayState = null;
    lastSpeechCoach = null;
    lastGrowthReport = null;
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
    const branchLog = document.getElementById('branch-sim-log');
    if (branchLog) branchLog.innerHTML = '';
    const branchChoices = document.getElementById('branch-sim-choices');
    if (branchChoices) branchChoices.innerHTML = '';
    const branchStage = document.getElementById('branch-sim-stage-badge');
    if (branchStage) branchStage.textContent = '1턴 · 첫 마디 선택';
    document.getElementById('branch-sim-reset-btn')?.classList.add('hidden');
    const branchCoach = document.getElementById('branch-sim-coach');
    if (branchCoach) {
      branchCoach.textContent = '';
      branchCoach.classList.add('hidden');
    }
    updateSpeechCoachUI('');
    closeGlossaryTip();
  }

  return {
    bindEvents,
    closeGlossaryTip,
    updateSpeechCoachUI,
    cancelSpeakRehearsal,
    initBranchSimulation,
    syncBranchWithUserDraft,
    renderCourseGrid,
    cancelRoulette,
    cancelBreathing,
    toggleBreathingBox,
    highlightBreathingOffer,
    toggleBoardPollPanel,
    closeBoardPollPanel,
    stopChallengeTimer,
    handleChallengeKeydown,
    renderStreakWidget,
    updateClassTaughtBadge,
    updateClassTaughtButton,
    renderStudioCardCanvas,
    resetStudioForm,
    handleImportCustomPack,
    buildCustomPackPayload: (name) => buildCustomPackPayload(ctx.getCustomScenarios(), name),
    resetAllTransient,
  };
}
