// 마음잇기 AI — SVG '마음 정원' 시각 보상 & '이번 주 마음 미션 3칸' 스탬프 보드
import { CATEGORY_ORDER, STORAGE_KEYS, escapeHtml } from './constants.js';
import { getStorage, setStorage, isMemoryMode } from './storage.js';

const GARDEN_PALETTE = [
  { cat: '친구 관계', petal: '#ff7aa2', center: '#fde047' },
  { cat: '모둠 활동', petal: '#34d399', center: '#fef08a' },
  { cat: '수업 중', petal: '#60a5fa', center: '#fde68a' },
  { cat: '놀이터', petal: '#fbbf24', center: '#fb7185' },
  { cat: '급식시간', petal: '#fb923c', center: '#fef08a' },
  { cat: '쉬는 시간', petal: '#c084fc', center: '#fde68a' },
  { cat: '온라인·디지털', petal: '#38bdf8', center: '#fda4af' },
  { cat: '가정·방과 후', petal: '#f472b6', center: '#a7f3d0' },
];

export function renderMindGarden(scenarios, openedIds, completedIds) {
  const openedSet = new Set(openedIds || []);
  const completedSet = new Set(completedIds || []);
  const totalCats = CATEGORY_ORDER.length;

  const catStates = GARDEN_PALETTE.map((entry, idx) => {
    const inCat = scenarios.filter(s => s.category === entry.cat);
    const doneCount = inCat.filter(s => completedSet.has(s.id)).length;
    const seenCount = inCat.filter(s => openedSet.has(s.id)).length;
    // 0: 씨앗, 1: 새싹(방문), 2: 꽃봉오리(1개 완료), 3: 만개(2개 이상 완료)
    const stage = doneCount >= 2 ? 3 : (doneCount >= 1 ? 2 : (seenCount >= 1 ? 1 : 0));
    return { ...entry, idx, stage, doneCount, seenCount };
  });

  const bloomCount = catStates.filter(c => c.stage >= 2).length;
  const allBloomed = bloomCount >= totalCats;

  const rainbowSvg = allBloomed
    ? `<path d="M32,96 A160,86 0 0,1 352,96" fill="none" stroke="#ff7aa2" stroke-width="5" opacity="0.45"/>
       <path d="M40,96 A152,80 0 0,1 344,96" fill="none" stroke="#fbbf24" stroke-width="5" opacity="0.45"/>
       <path d="M48,96 A144,74 0 0,1 336,96" fill="none" stroke="#34d399" stroke-width="5" opacity="0.45"/>
       <path d="M56,96 A136,68 0 0,1 328,96" fill="none" stroke="#60a5fa" stroke-width="5" opacity="0.45"/>`
    : '';

  const butterflySvg = bloomCount >= 3
    ? `<g transform="translate(316,24)" opacity="0.92">
         <ellipse cx="-6" cy="-3" rx="6" ry="4" fill="#f472b6" transform="rotate(-22 -6 -3)"/>
         <ellipse cx="6" cy="-3" rx="6" ry="4" fill="#fb7185" transform="rotate(22 6 -3)"/>
         <ellipse cx="-4" cy="3" rx="4" ry="3" fill="#fde047"/>
         <ellipse cx="4" cy="3" rx="4" ry="3" fill="#fde047"/>
         <rect x="-1" y="-5" width="2" height="10" rx="1" fill="#4b5563"/>
       </g>`
    : '';

  const flowersSvg = catStates.map((c, i) => {
    const x = 31 + i * 46;
    const groundY = 96;
    if (c.stage === 0) {
      // 흙 위 작은 씨앗
      return `<g aria-label="${escapeHtml(c.cat)} 씨앗">
        <ellipse cx="${x}" cy="${groundY - 2}" rx="6" ry="3.5" fill="#b47b48" opacity="0.78"/>
      </g>`;
    }
    if (c.stage === 1) {
      // 파릇한 새싹
      return `<g aria-label="${escapeHtml(c.cat)} 새싹">
        <line x1="${x}" y1="${groundY}" x2="${x}" y2="${groundY - 18}" stroke="#22c55e" stroke-width="3" stroke-linecap="round"/>
        <ellipse cx="${x - 7}" cy="${groundY - 17}" rx="7" ry="4" fill="#4ade80" transform="rotate(-28 ${x - 7} ${groundY - 17})"/>
        <ellipse cx="${x + 7}" cy="${groundY - 17}" rx="7" ry="4" fill="#22c55e" transform="rotate(28 ${x + 7} ${groundY - 17})"/>
      </g>`;
    }
    const stemH = c.stage === 3 ? 42 : 30;
    const topY = groundY - stemH;
    const petalR = c.stage === 3 ? 8.2 : 6.0;
    const offset = c.stage === 3 ? 9.2 : 6.6;
    const petals = [0, 60, 120, 180, 240, 300].map(deg => {
      const rad = (deg * Math.PI) / 180;
      const px = (x + Math.cos(rad) * offset).toFixed(1);
      const py = (topY + Math.sin(rad) * offset).toFixed(1);
      return `<circle cx="${px}" cy="${py}" r="${petalR}" fill="${c.petal}"/>`;
    }).join('');
    return `<g aria-label="${escapeHtml(c.cat)} 꽃">
      <line x1="${x}" y1="${groundY}" x2="${x}" y2="${topY}" stroke="#16a34a" stroke-width="3.2" stroke-linecap="round"/>
      <ellipse cx="${x - 8}" cy="${groundY - 14}" rx="7" ry="3.6" fill="#4ade80" transform="rotate(-25 ${x - 8} ${groundY - 14})"/>
      <ellipse cx="${x + 8}" cy="${groundY - 11}" rx="7" ry="3.6" fill="#22c55e" transform="rotate(25 ${x + 8} ${groundY - 11})"/>
      ${petals}
      <circle cx="${x}" cy="${topY}" r="${c.stage === 3 ? 6.2 : 4.8}" fill="${c.center}"/>
    </g>`;
  }).join('');

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 116" class="mind-garden-svg" role="img" aria-label="마음 정원: ${totalCats}개 영역 중 ${bloomCount}개 영역에 꽃이 피었어요">
      <defs>
        <linearGradient id="hcGardenSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#e0f2fe" stop-opacity="0.55"/>
          <stop offset="100%" stop-color="#fef9c3" stop-opacity="0.25"/>
        </linearGradient>
      </defs>
      <rect width="384" height="116" rx="14" fill="url(#hcGardenSky)"/>
      <circle cx="38" cy="24" r="11" fill="#fde047" opacity="0.85"/>
      ${rainbowSvg}
      ${butterflySvg}
      <path d="M0,96 Q192,86 384,96 L384,116 L0,116 Z" fill="#86efac" opacity="0.55"/>
      <rect x="0" y="96" width="384" height="20" fill="#4ade80" opacity="0.35"/>
      ${flowersSvg}
    </svg>
  `;

  const caption = allBloomed
    ? `🌈 ${totalCats}개 영역 무지개 마음 정원 완성! (총 ${completedSet.size}개 완료)`
    : bloomCount > 0
      ? `🌸 ${totalCats}개 영역 중 ${bloomCount}개 영역에 꽃이 피었어요! (완료 ${completedSet.size}개)`
      : `🌱 상황을 완료할 때마다 내 마음 정원에 색색의 꽃이 피어나요!`;

  const nextUnbloomed = catStates.find(c => c.stage < 2);
  const nextUnbloomedCat = nextUnbloomed ? nextUnbloomed.cat : null;

  return { svg, caption, bloomCount, allBloomed, nextUnbloomedCat };
}

// ===== 이번 주 마음 미션 3칸 스탬프 보드 =====
export function getIsoWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

const WEEKLY_MISSION_POOL = [
  { id: 'complete_any', icon: '✅', label: '상황 1개 끝까지 완료하기' },
  { id: 'challenge_play', icon: '🎯', label: '3분 좋은 말 챌린지 도전하기' },
  { id: 'role_swap', icon: '🔄', label: '친구 입장으로 역할 바꾸기' },
  { id: 'branch_solve', icon: '🔀', label: '2턴 분기 대화 끝까지 해결하기' },
  { id: 'reflection_or_card', icon: '🖼️', label: '성찰 쓰기 또는 마음 카드 저장' },
  { id: 'pair_or_turn', icon: '🎭', label: '번갈아 말하기·짝꿍 역할극 해보기' },
];

export function getWeeklyMissions(date = new Date()) {
  const weekKey = getIsoWeekKey(date);
  let seed = 0;
  for (let i = 0; i < weekKey.length; i++) seed = (seed * 31 + weekKey.charCodeAt(i)) >>> 0;
  const picks = [];
  const pool = WEEKLY_MISSION_POOL.slice();
  // 첫 번째 미션은 항상 핵심 활동 중 하나, 총 3개 결정론적 선택
  for (let i = 0; i < 3 && pool.length > 0; i++) {
    const idx = (seed + i * 7) % pool.length;
    picks.push(pool.splice(idx, 1)[0]);
  }
  return { weekKey, missions: picks };
}

export function loadWeeklyMissionState(date = new Date()) {
  const { weekKey, missions } = getWeeklyMissions(date);
  if (isMemoryMode()) return { weekKey, missions, done: [] };
  const saved = getStorage(STORAGE_KEYS.weeklyMissions, null);
  const done = saved && saved.weekKey === weekKey && Array.isArray(saved.done)
    ? saved.done.filter(id => missions.some(m => m.id === id))
    : [];
  return { weekKey, missions, done };
}

export function markWeeklyMissionDone(missionId, date = new Date()) {
  if (isMemoryMode()) return { newlyCompleted: false, allCleared: false };
  const state = loadWeeklyMissionState(date);
  if (!state.missions.some(m => m.id === missionId) || state.done.includes(missionId)) {
    return { newlyCompleted: false, allCleared: state.done.length >= state.missions.length };
  }
  const nextDone = [...state.done, missionId];
  setStorage(STORAGE_KEYS.weeklyMissions, { weekKey: state.weekKey, done: nextDone });
  return {
    newlyCompleted: true,
    allCleared: nextDone.length >= state.missions.length,
    mission: state.missions.find(m => m.id === missionId),
  };
}
