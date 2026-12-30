// 마음잇기 AI — 상수, 영역별 맞춤 조립 칩, 공통 포맷 유틸리티
export const STORAGE_PREFIX = 'hc_';
export const STORAGE_KEYS = {
  opened: `${STORAGE_PREFIX}opened`,
  favorites: `${STORAGE_PREFIX}favorites`,
  settings: `${STORAGE_PREFIX}settings`,
  swappedCount: `${STORAGE_PREFIX}swapped_count`,
  reflectionMeta: `${STORAGE_PREFIX}ref_meta`,
  unlockedBadges: `${STORAGE_PREFIX}unlocked_badges`,
  completed: `${STORAGE_PREFIX}completed`,
  customScenarios: `${STORAGE_PREFIX}custom_scenarios`,
  lastScenario: `${STORAGE_PREFIX}last_scenario`,
  moodShift: `${STORAGE_PREFIX}mood_shift`,
  challengeStats: `${STORAGE_PREFIX}challenge_stats`,
  weeklyMissions: `${STORAGE_PREFIX}weekly_missions`,
  classPledge: `${STORAGE_PREFIX}class_pledge`,
  activityDates: `${STORAGE_PREFIX}activity_dates`,
  classTaught: `${STORAGE_PREFIX}class_taught`,
  migrated: `${STORAGE_PREFIX}migrated_v2`,
};

// 교사·학급 공용 자산 키: 공용 기기 '다음 학생 시작'이나 학생 연습 기록 초기화 시에도 보존한다.
export const TEACHER_CLASSROOM_KEYS = new Set([
  STORAGE_KEYS.customScenarios,
  STORAGE_KEYS.classTaught,
  STORAGE_KEYS.classPledge,
]);

export const GLOSSARY_TERMS = {
  '너-전달법': {
    title: '⚡ 너-전달법 (비난하는 말)',
    desc: '“네가 맨날 ~하잖아!”, “너 때문이야!”처럼 상대를 탓하며 말하는 방식이에요. 듣는 친구가 속상하거나 화가 나서 다툼이 커지기 쉬워요.',
  },
  '나-전달법': {
    title: '💖 나-전달법 (마음을 전하는 말)',
    desc: '“나는 ~할 때 서운했어. 다음에는 ~해 줬으면 좋겠어.”처럼 내 감정과 바라는 점을 부드럽게 전하는 말하기 방법이에요.',
  },
  '공감': {
    title: '🤝 공감하기',
    desc: '친구의 입장에 서서 “그랬구나, 많이 속상했겠다” 하고 상대의 마음을 먼저 알아주는 거예요.',
  },
  '입장 바꾸기': {
    title: '🔄 입장 바꾸기 (역할극)',
    desc: '내 생각만 고집하지 않고 친구 역할을 직접 말해 보며 “친구도 이런 사정이 있었구나” 하고 이해하는 연습이에요.',
  },
};

export const POST_MOOD_OPTIONS = [
  { id: 'lighter', icon: '😌', label: '한결 가벼워졌어요' },
  { id: 'courage', icon: '💪', label: '말할 용기가 생겼어요' },
  { id: 'thinking', icon: '🤔', label: '조금 더 생각해 볼래요' },
];

export const MAX_REFLECTION_LEN = 2000;
export const MAX_STEP_LEN = 500;
export const MAX_SEARCH_LEN = 100;
export const MAX_CUSTOM_SCENARIOS = 30;
export const BACKUP_SCHEMA_VERSION = 1;

export const ALLOWED_BADGE_IDS = new Set([
  'first_step',
  'voice_builder',
  'role_swap',
  'reflector',
  'completed_3',
  'completed_10',
  'explorer',
  'all_cats',
]);

export const BADGE_GUIDE_META = [
  { id: 'first_step', icon: '🌱', label: '첫 발걸음', hint: '아무 상황이나 1개 열어 살펴보기' },
  { id: 'voice_builder', icon: '💬', label: '마음 표현가', hint: 'Step 3 내 말 만들기를 1개 이상 작성하기' },
  { id: 'role_swap', icon: '🔄', label: '입장 바꾸기', hint: '역할 바꾸기 버튼으로 친구 입장 체험하기' },
  { id: 'reflector', icon: '✍️', label: '성찰 기록가', hint: 'Step 4 마무리 성찰을 1개 이상 저장하기' },
  { id: 'completed_3', icon: '🏅', label: '3개 완주', hint: '상황 연습 완료 3개 달성하기' },
  { id: 'completed_10', icon: '👑', label: '10개 완주', hint: '상황 연습 완료 10개 달성하기' },
  { id: 'explorer', icon: '🌟', label: '공감 탐험가', hint: '서로 다른 상황 5개 이상 살펴보기' },
  { id: 'all_cats', icon: '🏆', label: '8개 영역 정복', hint: '8개 영역을 모두 1개 이상 연습하기' },
];

export const FONT_SIZE_LABELS = ['가 보통', '가 크게', '가 아주 크게'];

export const THEME_MODES = [
  { id: 'default', label: '☀️ 기본' },
  { id: 'dark', label: '🌙 어두운 교실' },
  { id: 'contrast', label: '◐ 고대비' },
];

export const TTS_RATES = [
  { rate: 0.8, label: '🐢 천천히' },
  { rate: 0.96, label: '🙂 보통' },
  { rate: 1.15, label: '🐇 빠르게' },
];

export const CATEGORY_ORDER = [
  '친구 관계',
  '모둠 활동',
  '수업 중',
  '놀이터',
  '급식시간',
  '쉬는 시간',
  '온라인·디지털',
  '가정·방과 후',
];

export const ALLOWED_EMOTIONS = [
  '서운함',
  '억울함',
  '화남',
  '불편함',
  '답답함',
  '속상함',
  '외로움',
  '창피함',
  '불안·당황',
  '배려·사과',
];

export const encourageMessages = [
  '잘했어! 친구 마음을 생각해보는 게 정말 어려웠을 텐데 용감했어.',
  '멋진 성찰이야. 이렇게 마음을 돌아보는 습관이 중요해.',
  '오늘도 한 걸음 더 나아갔어. 정말 잘하고 있어!',
  '서로의 마음을 이해하려고 노력하는 모습이 보기 좋아.',
  '연습한 만큼 진짜 상황에서도 더 잘 말할 수 있을 거야.',
  '역할까지 바꿔서 생각해보다니 정말 대단해!',
];

export const teacherTips = {
  '친구 관계': '쉬는 시간이나 점심시간에 간단히 함께 연습해 보세요. 학생이 직접 역할을 바꿔 해보게 하면 공감 효과가 커집니다.',
  '모둠 활동': '모둠 활동 시작 전에 2분 정도 관련 상황을 다뤄보면 갈등을 예방할 수 있습니다.',
  '수업 중': '수업 중 생긴 갈등을 바로 다루기보다 쉬는 시간에 성찰로 연결해 보세요.',
  '놀이터': '체육 시간이나 쉬는 시간 후 간단한 대화 자료로 활용하기 좋습니다.',
  '급식시간': '급식 후 짧은 성찰 활동으로 연결하면 효과가 있습니다.',
  '쉬는 시간': '갈등 상황 직후 바로 연습하기 좋은 주제입니다.',
  '온라인·디지털': '디지털 시민성·사이버 폭력 예방 수업에 활용해 보세요. “화면 너머에도 친구가 있다”는 점을 함께 짚어 주면 좋습니다.',
  '가정·방과 후': '가정 연계 A4 대화 가이드와 함께 활용해 보세요. 가족과 형제 사이의 갈등을 나-전달법으로 푸는 습관이 가정까지 이어집니다.',
};

export const EMOTION_CHIPS = [
  { label: '서운해', phrase: '서운했어' },
  { label: '속상해', phrase: '속상했어' },
  { label: '억울해', phrase: '억울했어' },
  { label: '화가 나', phrase: '화가 났어' },
  { label: '답답해', phrase: '답답했어' },
  { label: '창피해', phrase: '창피했어' },
  { label: '외로워', phrase: '외로웠어' },
  { label: '불편해', phrase: '불편했어' },
  { label: '당황스러워', phrase: '당황스러웠어' },
  { label: '미안해', phrase: '미안했어' },
];

// Step 3 문장 조립기 — 2단계(친구 입장 추측) 1탭 칩
export const PEER_PERSPECTIVE_CHIPS = [
  { label: '급해서 그랬니', text: '혹시 급해서 미처 내 생각을 못 했니?' },
  { label: '장난이라 생각했니', text: '혹시 그냥 가벼운 장난이라고 생각했니?' },
  { label: '내 마음을 몰랐니', text: '혹시 내가 이렇게 속상할 줄 몰랐니?' },
  { label: '할 말이 많았니', text: '혹시 네가 꼭 하고 싶은 말이 있었니?' },
  { label: '실수였던 거니', text: '혹시 일부러 그런 게 아니라 실수였니?' },
];

// Step 3 문장 조립기 — 8개 영역 맞춤형 바라는 점(3단계) 칩
export const CATEGORY_REQUEST_CHIPS = {
  '친구 관계': [
    { label: '끝까지 들어줘', text: '내 이야기를 끝까지 들어줬으면 좋겠어' },
    { label: '미리 물어봐 줘', text: '중요한 일은 미리 물어보고 정해 줬으면 좋겠어' },
    { label: '기분 나쁜 장난 멈춰 줘', text: '내가 싫다고 한 장난은 멈춰 줬으면 좋겠어' },
    { label: '비밀 지켜 줘', text: '둘이 나눈 비밀은 꼭 지켜 줬으면 좋겠어' },
    { label: '약속 지켜 줘', text: '약속을 못 지킬 땐 미리 알려 줬으면 좋겠어' },
    { label: '솔직히 사과해 줘', text: '실수했을 땐 솔직하게 미안하다고 말해 줬으면 좋겠어' },
  ],
  '모둠 활동': [
    { label: '역할 공평하게 나누자', text: '모둠 역할을 공평하게 나눠서 함께 했으면 좋겠어' },
    { label: '내 의견도 들어줘', text: '결정하기 전에 내 의견도 꼭 들어줬으면 좋겠어' },
    { label: '같이 상의하자', text: '혼자 정하지 말고 모둠 친구들과 함께 상의했으면 좋겠어' },
    { label: '허락받고 고쳐 줘', text: '내가 만든 부분을 고칠 땐 먼저 말해 줬으면 좋겠어' },
    { label: '실수해도 응원하자', text: '실수했을 때 탓하기보다 서로 응원해 줬으면 좋겠어' },
    { label: '시간 맞춰 같이 하자', text: '마감 시간에 맞춰 집중해서 함께 끝냈으면 좋겠어' },
  ],
  '수업 중': [
    { label: '쉬는 시간에 얘기하자', text: '수업 중엔 집중하고 쉬는 시간에 이야기했으면 좋겠어' },
    { label: '조금만 조용히 해 줘', text: '집중할 수 있게 수업 중엔 조금만 조용히 해 줬으면 좋겠어' },
    { label: '번갈아 쓰자', text: '실험 도구나 태블릿은 차례를 정해 번갈아 썼으면 좋겠어' },
    { label: '같이 풀어 보자', text: '답을 베끼기보다 모르는 부분을 같이 풀어 봤으면 좋겠어' },
    { label: '발표 기회 나누자', text: '아직 발표하지 못한 친구에게도 기회를 나눠 줬으면 좋겠어' },
    { label: '놀리지 말아 줘', text: '발표나 작품이 서툴러도 놀리지 않았으면 좋겠어' },
  ],
  '놀이터': [
    { label: '규칙 함께 정하자', text: '놀이 시작 전에 규칙을 함께 정하고 지켰으면 좋겠어' },
    { label: '차례 지켜 줘', text: '기다리는 친구를 위해 차례와 시간을 지켜 줬으면 좋겠어' },
    { label: '다 같이 어울리자', text: '실력이 달라도 소외되는 친구 없이 함께 놀았으면 좋겠어' },
    { label: '안전하게 놀자', text: '위험한 장난이나 세게 던지기는 하지 않았으면 좋겠어' },
    { label: '이겨도 배려해 줘', text: '이겼을 때도 상대 기분을 배려해 줬으면 좋겠어' },
    { label: '같이 정리하자', text: '놀이가 끝나면 쓴 도구를 다 같이 정리했으면 좋겠어' },
  ],
  '급식시간': [
    { label: '줄 지켜 줘', text: '급식 줄에서 새치기하거나 밀치지 않았으면 좋겠어' },
    { label: '천천히 먹게 해 줘', text: '내 속도에 맞춰 편하게 밥을 먹게 해 줬으면 좋겠어' },
    { label: '음식 강요 말아 줘', text: '못 먹거나 알레르기 있는 음식을 억지로 권하지 않았으면 좋겠어' },
    { label: '식사 예절 지켜 줘', text: '밥 먹는 중엔 기분 상하는 이야기 대신 즐겁게 얘기했으면 좋겠어' },
    { label: '각자 정리하자', text: '자기가 먹은 식판은 각자 스스로 정리했으면 좋겠어' },
    { label: '먼저 사과해 줘', text: '국을 흘리거나 부딪혔을 땐 먼저 괜찮냐고 물어봐 줬으면 좋겠어' },
  ],
  '쉬는 시간': [
    { label: '조금 쉬게 해 줘', text: '지금은 조용히 쉬고 싶으니 다음 쉬는 시간에 얘기했으면 좋겠어' },
    { label: '먼저 물어보고 써 줘', text: '내 자리나 물건을 쓸 땐 꼭 먼저 물어봐 줬으면 좋겠어' },
    { label: '안전하게 천천히', text: '복도나 사물함 주변에서는 다치지 않게 천천히 다녔으면 좋겠어' },
    { label: '순서 정해서 하자', text: '인기 있는 책이나 게임은 순서를 정해 공평하게 썼으면 좋겠어' },
    { label: '당번 일 함께 하자', text: '청소나 당번 일은 서로 미루지 않고 맡은 구역을 같이 했으면 좋겠어' },
    { label: '직접 확인해 보자', text: '오해하기 전에 직접 확인하고 차분히 이야기했으면 좋겠어' },
  ],
  '온라인·디지털': [
    { label: '허락 없이 올리지 마', text: '내 사진이나 대화 내용은 허락 없이 올리지 말아 줘' },
    { label: '단톡방 배려해 줘', text: '단체방에서도 한 친구를 몰아세우거나 소외시키지 않았으면 좋겠어' },
    { label: '오해는 직접 풀자', text: '문자 말투로 오해가 생길 땐 직접 만나서 이야기했으면 좋겠어' },
    { label: '늦은 밤엔 멈춰 줘', text: '밤늦은 시간엔 알림을 멈추고 내일 학교에서 얘기했으면 좋겠어' },
    { label: '존중하며 게임하자', text: '게임할 때도 비난이나 조롱 대신 서로 존중하며 했으면 좋겠어' },
    { label: '도배 줄여 줘', text: '중요한 공지가 묻히지 않게 스티커 도배는 줄여 줬으면 좋겠어' },
  ],
  '가정·방과 후': [
    { label: '끝까지 먼저 들어 주세요', text: '혼내시기 전에 제 이야기를 끝까지 먼저 들어 주셨으면 좋겠어요' },
    { label: '약속 시간 미리 정해요', text: '게임·숙제·휴식 시간을 함께 의논해서 정했으면 좋겠어요' },
    { label: '먼저 물어보고 써 줘', text: '내 방이나 아끼는 물건은 꼭 먼저 물어보고 만져 줬으면 좋겠어' },
    { label: '공평하게 나눠서 해요', text: '집안일이나 차례는 가족 모두 공평하게 나눠서 했으면 좋겠어요' },
    { label: '비교 대신 응원해 주세요', text: '다른 사람과 비교하기보다 제가 노력한 점을 응원해 주셨으면 좋겠어요' },
    { label: '미리 연락하고 상의할게요', text: '약속이 바뀔 땐 미리 연락드리고 차분히 상의할게요' },
  ],
};

// Step 3 문장 조립기 — '배려·사과' 영역 맞춤형 사과·약속 칩
export const APOLOGY_REQUEST_CHIPS = [
  { label: '다음엔 꼭 먼저 물어볼게', text: '다음에는 꼭 먼저 물어보고 조심할게' },
  { label: '약속 시간 잘 지킬게', text: '앞으로는 약속 시간을 꼭 지키고 미리 연락할게' },
  { label: '네 입장 먼저 생각할게', text: '앞으로는 내 생각만 하지 않고 네 입장도 먼저 생각할게' },
  { label: '장난 멈추고 배려할게', text: '네가 싫어하는 장난은 바로 멈추고 더 배려할게' },
  { label: '함께 해결해 볼게', text: '내 실수를 숨기지 않고 같이 고치고 해결할게' },
  { label: '속상하게 해서 미안해', text: '네 마음을 속상하게 해서 정말 미안하고 다시는 안 그럴게' },
];

export const stepPrompts = {
  1: {
    title: '1. 내 마음 말하기',
    guide: '이 상황에서 내가 느낀 감정을 솔직하게 말해 보세요. 아래 감정 칩을 눌러 문장을 시작할 수도 있어요.',
    placeholder: '예: 나는 이야기를 다 끝내지 못해서 서운했어.',
  },
  2: {
    title: '2. 친구 입장 생각하기',
    guide: '친구는 어떤 마음이었을까요? 단정 짓기보다 "혹시 ~했니?"라고 물어볼 수도 있어요.',
    placeholder: '예: 혹시 급해서 그랬니? 아니면 장난이라고 생각했을 수도 있어.',
  },
  3: {
    title: '3. 좋은 말 찾기',
    guide: '내가 바라는 점이나 요청을 구체적으로 말해 보세요. "다음에는 ~해 줬으면 좋겠어."',
    placeholder: '예: 다음에는 이야기를 끝까지 들어줬으면 좋겠어.',
  },
};

export const lessonPresets = {
  5: '5분 수업: 상황 1개 선택 → 1단계 내 마음 말하기 → 느낌 나누기',
  10: '10분 수업: 상황 1개 → 말 비교 & 3단계 연습 → 역할 바꾸기 → 짧은 성찰',
  40: '40분 수업: 추천 상황 2~3개 → 모둠 역할극 → 전체 나눔 → 활동지 성찰',
};

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatDateYmd(date = new Date()) {
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
}

export function formatPreview(text, maxLen) {
  const clean = String(text || '').trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}...` : clean;
}

export function highlightMatchHtml(text, query) {
  const src = String(text ?? '');
  const q = String(query || '').trim();
  if (!q) return escapeHtml(src);
  const lowerSrc = src.toLowerCase();
  const lowerQ = q.toLowerCase();
  let out = '';
  let pos = 0;
  while (pos < src.length) {
    const idx = lowerSrc.indexOf(lowerQ, pos);
    if (idx === -1) {
      out += escapeHtml(src.slice(pos));
      break;
    }
    out += escapeHtml(src.slice(pos, idx));
    out += `<mark class="search-hl">${escapeHtml(src.slice(idx, idx + q.length))}</mark>`;
    pos = idx + q.length;
  }
  return out;
}
