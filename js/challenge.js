// 마음잇기 AI — 🎯 3분 스피드 '좋은 말 챌린지' (5문제 연속 콤보 미니게임)
import { STORAGE_KEYS } from './constants.js';
import { getStorage, setStorage, isMemoryMode } from './storage.js';

export function createChallengeSession(scenarios, count = 5, category = 'all') {
  const validAll = (scenarios || []).filter(s => s?.compare?.harsh && s?.compare?.kind);
  const valid = category && category !== 'all'
    ? validAll.filter(s => s.category === category)
    : validAll;
  if (valid.length === 0) return null;

  // 서로 다른 영역이 골고루 섞이도록 셔플 후 선택
  const shuffled = valid.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const chosen = [];
  const usedCats = new Set();
  for (const sc of shuffled) {
    if (chosen.length >= count) break;
    if (!usedCats.has(sc.category)) {
      chosen.push(sc);
      usedCats.add(sc.category);
    }
  }
  for (const sc of shuffled) {
    if (chosen.length >= count) break;
    if (!chosen.includes(sc)) chosen.push(sc);
  }

  const questions = chosen.map(sc => {
    const kindFirst = Math.random() < 0.5;
    const choices = kindFirst
      ? [
        { type: 'kind', text: sc.compare.kind },
        { type: 'harsh', text: sc.compare.harsh },
      ]
      : [
        { type: 'harsh', text: sc.compare.harsh },
        { type: 'kind', text: sc.compare.kind },
      ];
    return {
      scenario: sc,
      choices,
      answered: false,
      isCorrect: false,
    };
  });

  return {
    questions,
    index: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    finished: false,
  };
}

export function getChallengeTitle(score, total = 5) {
  const ratio = total > 0 ? score / total : 0;
  if (ratio >= 1) {
    return {
      icon: '👑',
      title: '따뜻한 공감 마스터',
      comment: '모든 상황에서 상처 주지 않고 마음을 전하는 말을 정확히 골랐어요!',
    };
  }
  if (ratio >= 0.8) {
    return {
      icon: '🌟',
      title: '다정한 마음 지킴이',
      comment: '친구의 마음과 내 마음을 함께 챙기는 감각이 아주 뛰어나요!',
    };
  }
  if (ratio >= 0.6) {
    return {
      icon: '🌱',
      title: '성장하는 경청가',
      comment: '좋은 말의 핵심을 잘 알고 있어요! 한 번 더 도전하면 마스터가 될 거예요.',
    };
  }
  return {
    icon: '💛',
    title: '용감한 마음 도전자',
    comment: '괜찮아요! 비난 대신 내 기분과 바라는 점을 말하는 연습을 해 볼까요?',
  };
}

export function loadChallengeStats() {
  if (isMemoryMode()) return { plays: 0, bestScore: 0, bestCombo: 0 };
  const raw = getStorage(STORAGE_KEYS.challengeStats, null);
  return {
    plays: Math.max(0, Number(raw?.plays) || 0),
    bestScore: Math.max(0, Number(raw?.bestScore) || 0),
    bestCombo: Math.max(0, Number(raw?.bestCombo) || 0),
  };
}

export function recordChallengeResult(score, maxCombo) {
  const prev = loadChallengeStats();
  const next = {
    plays: prev.plays + 1,
    bestScore: Math.max(prev.bestScore, score),
    bestCombo: Math.max(prev.bestCombo, maxCombo),
  };
  if (!isMemoryMode()) {
    setStorage(STORAGE_KEYS.challengeStats, next);
  }
  return next;
}
