// 마음잇기 AI — 🎰 전자칠판 '오늘의 상황 뽑기 룰렛' 애니메이션 컨트롤러

export function spinScenarioRoulette(pool, { onTick, onDone } = {}) {
  const list = Array.isArray(pool) ? pool.filter(Boolean) : [];
  if (list.length === 0) {
    if (typeof onDone === 'function') onDone(null);
    return { cancel: () => {} };
  }

  const targetIdx = Math.floor(Math.random() * list.length);
  const target = list[targetIdx];

  const reducedMotion = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reducedMotion || list.length === 1) {
    if (typeof onTick === 'function') onTick(target, 1, 1);
    if (typeof onDone === 'function') onDone(target);
    return { cancel: () => {} };
  }

  let canceled = false;
  let timer = null;
  const totalSteps = 14;
  let step = 0;
  let lastIdx = -1;

  const nextTick = () => {
    if (canceled) return;
    step += 1;
    if (step >= totalSteps) {
      if (typeof onTick === 'function') onTick(target, totalSteps, totalSteps);
      if (typeof onDone === 'function') onDone(target);
      return;
    }

    let idx = Math.floor(Math.random() * list.length);
    if (idx === lastIdx) idx = (idx + 1) % list.length;
    lastIdx = idx;

    if (typeof onTick === 'function') onTick(list[idx], step, totalSteps);

    const progress = step / totalSteps;
    const delay = Math.round(45 + progress * progress * 175);
    timer = setTimeout(nextTick, delay);
  };

  timer = setTimeout(nextTick, 35);

  return {
    cancel: () => {
      canceled = true;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
