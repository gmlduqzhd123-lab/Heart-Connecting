// 마음잇기 AI — 🔍 오프라인 '10가지 감정 돋보기(감정 사전)' 데이터 & 유틸리티
import { ALLOWED_EMOTIONS } from './constants.js';

export const EMOTION_GUIDE_LIST = [
  {
    emotion: '서운함',
    icon: '😢',
    color: '#3b82f6',
    summary: '가까운 친구나 가족이 내 마음을 몰라주거나 기대와 다르게 행동했을 때 드는 쓸쓸한 마음이에요.',
    bodySignal: '가슴이 콕 찌르듯 묵직하고, 말수가 줄어들거나 눈물이 핑 돌 수 있어요.',
    calmTip: '속으로 3초 숨을 고르며 “친구가 일부러 그랬을까, 몰랐던 걸까?” 한 번만 떠올려 봐요.',
    starterPhrase: '“나는 ~했을 때 많이 서운했어. 다음에는 내 이야기도 들어 줬으면 좋겠어.”',
    sampleWords: ['말 끊김', '약속 취소', '비교'],
  },
  {
    emotion: '억울함',
    icon: '😤',
    color: '#f59e0b',
    summary: '내가 하지 않은 일로 오해받거나 불공평한 대우를 받았을 때 확 올라오는 답답하고 분한 마음이에요.',
    bodySignal: '얼굴이 뜨거워지고 목소리가 빨라지거나 커지기 쉬워요.',
    calmTip: '바로 따지기 전에 10초 호흡으로 목소리 속도를 절반으로 낮춰 사실을 차근차근 말해 봐요.',
    starterPhrase: '“나는 실제로 ~했는데 오해받아서 억울했어. 내 설명도 끝까지 들어 줄래?”',
    sampleWords: ['오해', '규칙 어김', '무임승차'],
  },
  {
    emotion: '화남',
    icon: '😠',
    color: '#ef4444',
    summary: '내 경계나 소중한 것이 침해되었을 때 나를 지키려고 보내는 강한 에너지 신호예요.',
    bodySignal: '심장이 빨리 뛰고 주먹이나 어깨에 힘이 들어가며 거친 말이 튀어나오려 해요.',
    calmTip: '화는 나쁜 감정이 아니에요! 다만 말하기 전 4-2-4 숨 고르기로 ‘비난’만 빼고 마음을 전해 봐요.',
    starterPhrase: '“내가 싫다고 했는데 계속 ~해서 화가 났어. 지금 멈춰 줬으면 좋겠어.”',
    sampleWords: ['물건 훼손', '놀림', '새치기'],
  },
  {
    emotion: '불편함',
    icon: '😣',
    color: '#8b5cf6',
    summary: '크게 화가 난 건 아니지만 지금 상황이나 상대의 행동이 계속 신경 쓰이고 꺼림칙한 마음이에요.',
    bodySignal: '미간이 찌푸려지거나 자리를 피하고 싶어지고 집중이 잘 안 돼요.',
    calmTip: '“별일 아니겠지” 하며 꾹 참기보다 작을 때 부드럽게 부탁하면 관계가 훨씬 편해져요.',
    starterPhrase: '“지금 ~해서 조금 불편해. 혹시 ~해 줄 수 있을까?”',
    sampleWords: ['지나친 장난', '자리 침범', '방해'],
  },
  {
    emotion: '답답함',
    icon: '😮‍💨',
    color: '#0ea5e9',
    summary: '내 생각이 잘 전해지지 않거나 문제가 제자리걸음일 때 속이 꽉 막힌 것처럼 느껴지는 마음이에요.',
    bodySignal: '한숨이 자주 나오고 가슴이 답답하며 포기하고 싶은 생각이 들 수 있어요.',
    calmTip: '길게 설명하려 하기보다 “내가 바라는 딱 한 가지”를 짧은 한 문장으로 정리해 봐요.',
    starterPhrase: '“이야기가 계속 엇갈려서 답답했어. 잠깐 멈추고 하나씩 정해 볼까?”',
    sampleWords: ['의견 충돌', '잔소리', '역할 미룸'],
  },
  {
    emotion: '속상함',
    icon: '💔',
    color: '#ec4899',
    summary: '마음에 상처를 입었거나 열심히 노력한 일이 뜻대로 되지 않아 기운이 푹 빠지는 마음이에요.',
    bodySignal: '어깨가 축 처지고 눈시울이 붉어지거나 혼자 있고 싶어져요.',
    calmTip: '내 감정을 숨기지 말고 “나 지금 속상해”라고 스스로 인정해 주는 것만으로도 마음이 가벼워져요.',
    starterPhrase: '“그 말을 들었을 때 내가 너무 속상했어. 다음에는 조금만 부드럽게 말해 줘.”',
    sampleWords: ['비웃음', '실수 지적', '단톡방 오해'],
  },
  {
    emotion: '외로움',
    icon: '🥺',
    color: '#6366f1',
    summary: '무리에서 혼자 떨어진 것 같거나 내 편이 없는 것처럼 느껴질 때 찾아오는 쓸쓸한 마음이에요.',
    bodySignal: '마음이 텅 빈 느낌이고 먼저 다가가기 망설여져요.',
    calmTip: '상대가 일부러 따돌린 게 아니라 몰랐을 때도 많아요. 용기 내어 짧은 한 마디를 건네 봐요.',
    starterPhrase: '“나도 같이 어울리고 싶은데 혼자 남겨진 것 같아 외로웠어. 같이 해도 될까?”',
    sampleWords: ['소외', '모둠 짝', '초대 누락'],
  },
  {
    emotion: '창피함',
    icon: '😳',
    color: '#f97316',
    summary: '다른 사람 앞에서 실수하거나 약점이 드러난 것 같아 숨고 싶어지는 민망한 마음이에요.',
    bodySignal: '귀와 얼굴이 빨개지고 시선을 피하게 돼요.',
    calmTip: '누구나 실수할 수 있어요! 웃음거리가 된 게 싫다면 장난은 그만해 달라고 당당하게 말해요.',
    starterPhrase: '“여러 사람 앞에서 그 이야기를 해서 많이 창피했어. 다음에는 따로 말해 줬으면 좋겠어.”',
    sampleWords: ['발표 실수', '비밀 누설', '놀림'],
  },
  {
    emotion: '불안·당황',
    icon: '😟',
    color: '#14b8a6',
    summary: '갑작스러운 일이 벌어지거나 앞으로 잘못될까 봐 마음이 조마조마하고 머릿속이 하얘지는 상태예요.',
    bodySignal: '손에 땀이 나거나 심장이 두근거리고 말이 갑자기 막힐 수 있어요.',
    calmTip: '“잠깐만 생각할 시간을 줘”라고 말해도 괜찮아요! 호흡을 내쉬고 필요한 도움을 요청해 봐요.',
    starterPhrase: '“갑자기 ~해서 많이 당황했어. 잠깐 멈추고 어떻게 할지 같이 의논해 줄래?”',
    sampleWords: ['갑작스러운 변화', '단톡방 실수', '발표 긴장'],
  },
  {
    emotion: '배려·사과',
    icon: '🤝',
    color: '#10b981',
    summary: '내 실수로 친구가 속상했을 때 변명보다 먼저 진심을 전하고 관계를 회복하려는 따뜻한 마음이에요.',
    bodySignal: '미안한 마음에 눈을 마주치기 어렵고 “내가 일부러 그런 건 아닌데…” 하고 변명이 떠오를 수 있어요.',
    calmTip: '좋은 사과는 ① 변명 빼기 ② 내 행동 인정 ③ 다음 약속 말하기, 이 3가지만 기억하면 완벽해요!',
    starterPhrase: '“내가 ~해서 네가 많이 속상했겠다. 정말 미안해. 다음에는 꼭 ~할게.”',
    sampleWords: ['실수 사과', '약속 지각', '먼저 배려'],
  },
];

export function getEmotionGuide(emotion) {
  return EMOTION_GUIDE_LIST.find(item => item.emotion === emotion) || EMOTION_GUIDE_LIST[0];
}

export function getAllEmotionGuides() {
  const order = new Map(ALLOWED_EMOTIONS.map((e, i) => [e, i]));
  return [...EMOTION_GUIDE_LIST].sort((a, b) => (order.get(a.emotion) ?? 99) - (order.get(b.emotion) ?? 99));
}
