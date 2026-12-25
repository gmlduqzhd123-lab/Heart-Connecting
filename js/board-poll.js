// 마음잇기 AI — 📊 16:9 전자칠판 '우리 반 생각 모으기(손들기 투표 바)' 무서버 카운터 모듈

export const BOARD_POLL_MODES = {
  compare: {
    id: 'compare',
    title: '💬 말 비교 투표 · 친구 마음을 덜 다치게 하는 말은?',
    options: [
      { id: 'harsh', label: '⚡ A. 상처를 주는 말', tone: 'rose' },
      { id: 'kind', label: '💖 B. 마음을 전하는 말', tone: 'emerald' },
    ],
  },
  emotion: {
    id: 'emotion',
    title: '💭 기분 공감 투표 · 나라면 가장 크게 들 것 같은 마음은?',
    options: [
      { id: 'sad', label: '😢 서운해', tone: 'sky' },
      { id: 'angry', label: '😠 화나', tone: 'rose' },
      { id: 'unfair', label: '😤 억울해', tone: 'amber' },
      { id: 'uneasy', label: '😣 불편해', tone: 'violet' },
    ],
  },
};

export function createBoardPollState(modeId = 'compare') {
  const mode = BOARD_POLL_MODES[modeId] || BOARD_POLL_MODES.compare;
  const counts = {};
  for (const opt of mode.options) counts[opt.id] = 0;
  return { modeId: mode.id, counts };
}

export function voteBoardPoll(state, optionId, delta = 1) {
  if (!state || !state.counts || !Object.prototype.hasOwnProperty.call(state.counts, optionId)) {
    return state;
  }
  const nextCount = Math.max(0, Math.min(999, (Number(state.counts[optionId]) || 0) + Number(delta || 0)));
  return {
    ...state,
    counts: { ...state.counts, [optionId]: nextCount },
  };
}

export function resetBoardPoll(state) {
  return createBoardPollState(state?.modeId || 'compare');
}

export function getBoardPollSummary(state) {
  const mode = BOARD_POLL_MODES[state?.modeId] || BOARD_POLL_MODES.compare;
  const counts = state?.counts || {};
  const total = mode.options.reduce((sum, opt) => sum + (Number(counts[opt.id]) || 0), 0);
  const rows = mode.options.map(opt => {
    const count = Number(counts[opt.id]) || 0;
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    return { ...opt, count, pct };
  });
  return { mode, total, rows };
}
