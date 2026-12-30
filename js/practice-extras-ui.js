// 마음잇기 AI — 연습실 보조 활동 UI 컨트롤러 (1탭 사전 · 말 온도계 · 2턴 분기 · 짝꿍 2인 역할극 · 10초 호흡)
import { GLOSSARY_TERMS, escapeHtml, formatPreview } from './constants.js';
import { buildBranchSimulation } from './branch-sim.js';
import { analyzeSpeechWarmth } from './speech-coach.js';
import { buildPairRoleplayState } from './pair-roleplay.js';
import { startBreathingCycle } from './breathing.js';

export function createPracticeExtrasController(ctx) {
  let activeGlossaryTerm = '';
  let branchState = null;
  let pairRoleplayState = null;
  let lastSpeechCoach = null;
  let breathingController = null;
  let speakRehearsalTimer = null;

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


  function bindEvents() {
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

    // 짝꿍 2인 역할극 모달
    document.getElementById('pair-flip-btn')?.addEventListener('click', togglePairFlip);
    document.getElementById('pair-swap-btn')?.addEventListener('click', swapPairRoles);
    document.getElementById('pair-prev-btn')?.addEventListener('click', () => stepPairTurn(-1));
    document.getElementById('pair-next-btn')?.addEventListener('click', () => stepPairTurn(1));
    document.getElementById('close-pair-modal-btn')?.addEventListener('click', () => ctx.closeModal('pair-roleplay-modal'));
  }

  function resetTransient() {
    cancelBreathing();
    cancelSpeakRehearsal();
    toggleBreathingBox(false);
    highlightBreathingOffer(false);
    branchState = null;
    pairRoleplayState = null;
    lastSpeechCoach = null;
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
    cancelBreathing,
    toggleBreathingBox,
    highlightBreathingOffer,
    resetTransient,
  };
}
