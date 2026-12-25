// 마음잇기 AI — 🌡️ Step 3 실시간 '따뜻한 말 온도계 (나-전달법 코치)' 무서버 한국어 규칙 분석기

const HARSH_PATTERNS = [
  { pattern: /너\s*때문/g, label: '너 때문', soft: '이 일 때문에' },
  { pattern: /네가\s*맨날|니가\s*맨날/g, label: '네가 맨날', soft: '자주 이런 일이 있어서' },
  { pattern: /맨날\s*그래|항상\s*너/g, label: '맨날 그래/항상 너', soft: '요즘 이런 일이 반복돼서' },
  { pattern: /왜\s*맨날|왜\s*그래|왜\s*이래/g, label: '왜 맨날/왜 그래', soft: '혹시 무슨 이유가 있었니' },
  { pattern: /네\s*잘못|니\s*잘못/g, label: '네 잘못', soft: '서로 오해가 생긴 것 같아' },
  { pattern: /예의\s*없|버릇\s*없/g, label: '예의 없어', soft: '배려가 아쉬웠어' },
  { pattern: /짜증\s*나|재수\s*없|최악|이기적|한심/g, label: '공격적인 표현', soft: '기분이 많이 상했어' },
  { pattern: /바보|멍청|닥쳐|꺼져|미쳤|시끄러/g, label: '상처 주는 말', soft: '지금은 속상한 마음이야' },
  { pattern: /같이\s*안\s*해|절교|다시는\s*안/g, label: '관계를 끊는 말', soft: '잠깐 멈추고 다시 이야기하자' },
];

const FEELING_WORDS = [
  '서운', '속상', '억울', '화나', '화가', '불편', '답답', '창피', '외로',
  '당황', '걱정', '미안', '힘들', '아쉬', '불안', '슬프', '기분이', '마음이', '놀랐',
];

const REQUEST_WORDS = [
  '좋겠어', '해 줘', '해줘', '줄래', '부탁', '같이', '함께', '약속',
  '혹시', '어떨까', '미리', '물어봐', '들어줘', '들어 줘', '조심', '배려',
  '이야기', '얘기', '말해', '기다려', '지켜', '정하자', '나누자', '멈춰',
];

export function analyzeSpeechWarmth(rawText, fallbackEmotion = '서운함') {
  const text = String(rawText || '').trim();
  if (!text) {
    return {
      empty: true,
      temp: 36.5,
      level: 'idle',
      label: '🌡️ 36.5°C · 대기 중',
      feedback: '내 기분(감정)과 바라는 점을 넣으면 따뜻한 말 온도가 쑥 올라가요!',
      harshHits: [],
      hasFeeling: false,
      hasRequest: false,
      suggestedFix: '',
    };
  }

  const harshHits = [];
  let softened = text;
  for (const rule of HARSH_PATTERNS) {
    rule.pattern.lastIndex = 0;
    if (rule.pattern.test(text)) {
      harshHits.push(rule.label);
      rule.pattern.lastIndex = 0;
      softened = softened.replace(rule.pattern, rule.soft);
    }
  }

  const hasFeeling = FEELING_WORDS.some(w => text.includes(w));
  const hasRequest = REQUEST_WORDS.some(w => text.includes(w));

  if (harshHits.length > 0) {
    const emotionPhrase = fallbackEmotion === '화남'
      ? '화가 났어'
      : (fallbackEmotion === '불안·당황'
        ? '당황스러웠어'
        : (fallbackEmotion === '배려·사과' ? '미안하고 조심스러웠어' : `${fallbackEmotion.replace(/함$/, '했어')}`));
    const cleaned = softened.replace(/!+/g, '.').trim();
    const suggestedFix = hasFeeling && hasRequest
      ? cleaned
      : `나는 이 상황에서 ${emotionPhrase}. 다음에는 서로 배려하며 이야기해 줬으면 좋겠어.`;

    return {
      empty: false,
      temp: 22.0,
      level: 'cold',
      label: '🧊 22°C · 상처 주의 (너-전달법 감지)',
      feedback: `‘${harshHits[0]}’처럼 상대를 탓하는 말이 들어 있어요. 비난 대신 내 감정과 바라는 점으로 부드럽게 바꿔 볼까요?`,
      harshHits,
      hasFeeling,
      hasRequest,
      suggestedFix,
    };
  }

  if (hasFeeling && hasRequest) {
    return {
      empty: false,
      temp: 100.0,
      level: 'perfect',
      label: '💖 100°C · 완벽한 따뜻한 나-전달법!',
      feedback: '내 마음(감정)과 바라는 점(요청)이 모두 담겨 있어요! 친구가 방어하지 않고 귀 기울여 줄 멋진 말이에요.',
      harshHits: [],
      hasFeeling: true,
      hasRequest: true,
      suggestedFix: '',
    };
  }

  if (hasFeeling) {
    return {
      empty: false,
      temp: 74.0,
      level: 'warm',
      label: '🌤️ 74°C · 내 마음 표현 완료!',
      feedback: '내 감정을 솔직하게 잘 담았어요! 여기에 “다음에는 ~해 줬으면 좋겠어”처럼 바라는 점을 한 마디 더하면 100°C가 돼요.',
      harshHits: [],
      hasFeeling: true,
      hasRequest: false,
      suggestedFix: '',
    };
  }

  if (hasRequest) {
    return {
      empty: false,
      temp: 72.0,
      level: 'warm',
      label: '🌤️ 72°C · 부드러운 요청 완료!',
      feedback: '바라는 점을 친절하게 잘 적었어요! “나는 ~해서 서운했어”처럼 내 기분을 앞에 붙이면 친구가 훨씬 더 잘 공감해요.',
      harshHits: [],
      hasFeeling: false,
      hasRequest: true,
      suggestedFix: '',
    };
  }

  return {
    empty: false,
    temp: 50.0,
    level: 'mild',
    label: '🌱 50°C · 좋은 시작이에요',
    feedback: '조금 더 구체적으로 내 기분(예: 서운했어)과 바라는 점(예: ~해 줬으면 좋겠어)을 넣어 볼까요?',
    harshHits: [],
    hasFeeling: false,
    hasRequest: false,
    suggestedFix: '',
  };
}
