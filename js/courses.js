// 마음잇기 AI — 📚 학사 일정별 '수업 꾸러미(커리큘럼 코스)' 모듈
export const SCHOOL_COURSES = [
  {
    id: 'spring_start',
    icon: '🌸',
    season: '3월 새 학기',
    title: '새 학기 첫 주 · 친해지기 & 약속 지키기',
    summary: '처음 만난 친구와 말 끊지 않기, 물건 빌릴 때 허락 구하기, 약속 지키기 등 교실 기본 예절 4종을 다뤄요.',
    duration: '40분 1차시 (또는 아침 10분 × 4일)',
    lessonGoal: '친구의 말과 물건, 약속을 존중하는 ‘나-전달법’ 기본 익히기',
    scenarioIds: ['conflict_0001', 'conflict_0002', 'conflict_0004', 'conflict_0504'],
    flow: [
      '도입 (5분): “새 학기에 친구에게 서운했던 순간” 짧게 나누기',
      '전개 1 (12분): 전자칠판으로 1~2번 상황 함께 읽고 거친 말 vs 좋은 말 비교',
      '전개 2 (15분): 모둠·짝꿍끼리 3단계 나-전달법 조립 & 역할 바꾸기',
      '정리 (8분): 우리 반 ‘기분 좋아지는 말 약속’ 1가지 정하고 활동지 마무리',
    ],
  },
  {
    id: 'group_project',
    icon: '👥',
    season: '수시 · 프로젝트 전날',
    title: '모둠 프로젝트 전날 · 협동과 역할 나누기',
    summary: '아이디어 존중, 무임승차 갈등, 소외 예방, 의견 경청 등 모둠 수업 전 10~40분 예방 교육에 딱 맞아요.',
    duration: '40분 1차시 (프로젝트 전 15분 단축 가능)',
    lessonGoal: '모둠 활동 중 탓하기 대신 공정한 역할 조정과 의견 조율 연습하기',
    scenarioIds: ['conflict_0105', 'conflict_0107', 'conflict_0109', 'conflict_0111'],
    flow: [
      '도입 (5분): 모둠 활동에서 가장 힘들었던 경험 손들기·공감하기',
      '전개 1 (15분): 4개 상황 중 우리 모둠이 조심할 2가지 선택해 말 비교 퀴즈',
      '전개 2 (12분): 짝꿍 2인 모드 또는 턴제 역할극으로 직접 말해 보기',
      '정리 (8분): 모둠 규칙 카드에 ‘서로 도와주는 말’ 한 문장 적어 붙이기',
    ],
  },
  {
    id: 'digital_citizenship',
    icon: '📱',
    season: '디지털 시민성 · 정보통신윤리',
    title: '단톡방·게임 · 디지털 시민성 마음 지키기',
    summary: '단톡방 소외, 무단 사진 업로드, 게임 채팅 욕설, 문자 말투 오해까지 화면 너머 친구의 마음을 배워요.',
    duration: '40분 1차시 (창체·도덕·실과 연계)',
    lessonGoal: '온라인에서도 화면 너머 친구의 감정을 존중하고 오해를 대화로 풀기',
    scenarioIds: ['conflict_0601', 'conflict_0602', 'conflict_0603', 'conflict_0604'],
    flow: [
      '도입 (5분): “같은 말도 문자로 보면 왜 다르게 느껴질까?” 짧게 토의',
      '전개 1 (15분): 4가지 온라인 갈등 상황 전자칠판으로 살펴보고 핵심 감정 찾기',
      '전개 2 (12분): 2턴 분기 대화로 거친 답장 vs 따뜻한 답장 결과 비교 체험',
      '정리 (8분): ‘우리 반 단톡방·게임 배려 수칙 3가지’ 함께 완성하기',
    ],
  },
  {
    id: 'sports_play',
    icon: '🏃',
    season: '체육대회 · 야외 놀이',
    title: '체육대회·놀이터 · 규칙과 배려의 스포츠맨십',
    summary: '놀이 규칙 어김, 놀림, 소외, 거친 몸싸움 등 쉬는 시간과 체육 시간에 자주 생기는 갈등을 미리 연습해요.',
    duration: '40분 1차시 (체육 전 10분 활용 가능)',
    lessonGoal: '승부보다 안전과 공정함, 서로를 배려하는 놀이 태도 기르기',
    scenarioIds: ['conflict_0304', 'conflict_0306', 'conflict_0309', 'conflict_0318'],
    flow: [
      '도입 (5분): 즐겁게 놀다가 갑자기 기분이 상했던 경험 떠올리기',
      '전개 1 (12분): 룰렛으로 오늘의 놀이 갈등 상황 뽑아 함께 말 비교하기',
      '전개 2 (15분): 짝꿍과 역할 바꿔 말해 보며 ‘안전하고 공정한 요청’ 연습',
      '정리 (8분): 오늘 체육·쉬는 시간에 실천할 응원·배려 한 마디 다짐하기',
    ],
  },
  {
    id: 'semester_heal',
    icon: '🌷',
    season: '학기말 · 관계 회복',
    title: '학기말 관계 회복 · 오해 풀고 고마움 전하기',
    summary: '비밀 누설, 실수 지적, 급식실 말 끊김, 비웃음 등 학기 중 쌓였던 작은 서운함을 부드럽게 풀어내요.',
    duration: '40분 1차시 (학급 자치·상담 주간)',
    lessonGoal: '쌓인 오해를 상처 없이 표현하고 서로의 입장을 이해하며 관계 회복하기',
    scenarioIds: ['conflict_0008', 'conflict_0210', 'conflict_0401', 'conflict_0512'],
    flow: [
      '도입 (5분): “그동안 말 못 했지만 고마웠거나 아쉬웠던 순간” 조용히 떠올리기',
      '전개 1 (15분): 4개 상황 묶음 활동지로 모둠별 상황 배정 및 해결 말 만들기',
      '전개 2 (12분): 모둠 대표 발표 & 따뜻한 공감 댓글 나누기',
      '정리 (8분): ‘오늘의 마음 카드’ 이미지 저장 또는 손편지 한 줄 작성하기',
    ],
  },
  {
    id: 'emotion_cooldown',
    icon: '🌿',
    season: '수시 · 감정 조절 · 상담',
    title: '화가 날 때 멈추고 차분히 말하기 집중 코스',
    summary: '싫어하는 별명, 억울한 오해, 급식실 밀침, 물건 숨기기 등 화가 치밀 때 10초 숨 고르기와 나-전달법을 익혀요.',
    duration: '40분 1차시 (생활지도·위클래스 수시 활용)',
    lessonGoal: '화가 나는 순간 10초 호흡으로 감정을 가라앉히고 상처 없이 내 경계를 표현하기',
    scenarioIds: ['conflict_0006', 'conflict_0013', 'conflict_0418', 'conflict_0519'],
    flow: [
      '도입 (5분): “화가 확 올라왔던 순간” 떠올리며 함께 10초 숨 고르기 체험',
      '전개 1 (15분): 4가지 화남·억울함 상황을 전자칠판 손들기 투표와 말 비교로 탐색',
      '전개 2 (12분): Step 3 실시간 따뜻한 말 온도계로 내 문장을 100°C까지 다듬기',
      '정리 (8분): 화가 날 때 내가 쓸 ‘멈춤 신호 한 마디’를 성찰 칸에 기록하기',
    ],
  },
  {
    id: 'home_harmony',
    icon: '🏠',
    season: '가정 연계 · 가족의 달',
    title: '집에서도 따뜻한 대화 · 스마트폰·형제·숙제 갈등 풀기',
    summary: '스마트폰 시간 약속, 동생 물건 다툼, 숙제 잔소리, 형제 비교까지 집에서 자주 생기는 갈등 4종을 연습해요.',
    duration: '40분 1차시 (가정 연계 A4 가이드와 함께 배포 추천)',
    lessonGoal: '학교에서 배운 나-전달법을 가족·방과 후 생활 속 대화로 확장 실천하기',
    scenarioIds: ['conflict_0701', 'conflict_0702', 'conflict_0703', 'conflict_0704'],
    flow: [
      '도입 (5분): “집에서 가장 속상하거나 답답했던 순간” 공감 손들기',
      '전개 1 (15분): 스마트폰·형제·숙제 갈등 4종을 퀴즈와 역할극으로 연습하기',
      '전개 2 (12분): ‘내 고민 말 바꾸기’에서 가족에게 전하고 싶은 한 문장 만들기',
      '정리 (8분): 가정 연계 A4 대화 가이드를 챙겨 집에서 가족과 함께 실천하기',
    ],
  },
];

export function resolveCourseScenarios(courseId, scenarios) {
  const course = SCHOOL_COURSES.find(c => c.id === courseId);
  if (!course) return { course: null, items: [] };
  const byId = new Map((scenarios || []).map(s => [s.id, s]));
  const items = course.scenarioIds.map(id => byId.get(id)).filter(Boolean);
  return { course, items };
}

export function buildCourseLessonPlanText(course, items) {
  if (!course) return '';
  const scenarioLines = (items || [])
    .map((s, idx) => `  ${idx + 1}. [${s.category}] ${s.title} (#${s.teaching?.emotion || '공감'})`)
    .join('\n');
  const flowLines = (course.flow || []).map(step => `  - ${step}`).join('\n');
  return [
    `📚 [마음잇기 AI 수업 꾸러미] ${course.title}`,
    `• 추천 시기: ${course.season}`,
    `• 권장 시간: ${course.duration}`,
    `• 수업 목표: ${course.lessonGoal}`,
    '',
    '📋 포함 상황 4종:',
    scenarioLines,
    '',
    '⏱️ 40분 수업 진행안:',
    flowLines,
  ].join('\n');
}
