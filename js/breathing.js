// 마음잇기 AI — 🌬️ '마음 진정 10초 호흡' 가이드 컨트롤러 (4초 들이쉬기 · 2초 멈추기 · 4초 내쉬기)

export const BREATHING_PHASES = [
  { id: 'inhale', label: '코로 천천히 숨을 들이쉬어요', seconds: 4, scale: 1.32 },
  { id: 'hold', label: '잠시 숨을 부드럽게 멈춰요', seconds: 2, scale: 1.32 },
  { id: 'exhale', label: '입으로 길게 후— 내쉬어요', seconds: 4, scale: 0.86 },
];

export function getTotalBreathingSeconds() {
  return BREATHING_PHASES.reduce((acc, p) => acc + p.seconds, 0);
}

export function getBreathingSnapshot(elapsedSec) {
  const total = getTotalBreathingSeconds();
  const safe = Math.max(0, Math.min(total, elapsedSec));
  if (safe >= total) {
    return {
      done: true,
      phaseId: 'done',
      label: '잘했어요! 이제 차분해진 마음으로 내 생각을 전해 볼까요? 🌿',
      remainingInPhase: 0,
      remainingTotal: 0,
      scale: 1,
    };
  }
  let cursor = 0;
  for (const phase of BREATHING_PHASES) {
    if (safe < cursor + phase.seconds) {
      return {
        done: false,
        phaseId: phase.id,
        label: phase.label,
        remainingInPhase: phase.seconds - (safe - cursor),
        remainingTotal: total - safe,
        scale: phase.scale,
      };
    }
    cursor += phase.seconds;
  }
  return {
    done: true,
    phaseId: 'done',
    label: '잘했어요! 이제 차분해진 마음으로 내 생각을 전해 볼까요? 🌿',
    remainingInPhase: 0,
    remainingTotal: 0,
    scale: 1,
  };
}

export function startBreathingCycle({ onTick, onDone, stepMs = 1000 } = {}) {
  const total = getTotalBreathingSeconds();
  let elapsed = 0;
  let cancelled = false;
  let timerId = null;

  const emit = () => {
    if (cancelled) return;
    const snap = getBreathingSnapshot(elapsed);
    if (typeof onTick === 'function') onTick(snap);
    if (snap.done) {
      if (timerId) clearInterval(timerId);
      timerId = null;
      if (typeof onDone === 'function') onDone(snap);
    }
  };

  emit();
  timerId = setInterval(() => {
    elapsed += 1;
    emit();
    if (elapsed >= total && timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }, Math.max(10, stepMs));

  return {
    cancel() {
      cancelled = true;
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    },
  };
}
