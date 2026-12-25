// 마음잇기 AI — 🔀 선택에 따라 친구 반응이 달라지는 '2턴 분기 대화 체험' 엔진 (140종 + 커스텀 + Step 3 내 말 연동)
import { analyzeSpeechWarmth } from './speech-coach.js';

const HARSH_REACTIONS = {
  '서운함': '왜 그렇게 화부터 내? 나도 일부러 너 서운하게 하려던 거 아니란 말이야!',
  '억울함': '나한테 왜 소리 질러? 너도 잘 모르고 그러는 거잖아!',
  '화남': '너야말로 왜 그렇게 세게 말해? 나도 기분 나빠졌어!',
  '불편함': '그렇게 짜증 내면서 말하면 나도 듣기 싫어져.',
  '답답함': '나도 할 말이 있는데 왜 내 탓만 해? 같이 안 하면 되잖아!',
  '속상함': '그 정도 일로 왜 그렇게 심하게 말해? 나도 상처받았어.',
  '외로움': '나도 일부러 뺀 게 아닌데 그렇게 따지면 할 말이 없어.',
  '창피함': '별일도 아닌데 왜 그렇게 예민하게 굴어?',
  '불안·당황': '그렇게 몰아붙이면 나도 더 당황스럽고 말하기 싫어져.',
  '배려·사과': '그렇게 말하니까 미안한 마음보다 화가 먼저 나네.',
};

const AVOID_SPEECH = {
  '서운함': '아무것도 아니야… 그냥 됐어. (입을 꾹 닫고 고개를 돌린다)',
  '억울함': '됐어, 그냥 네 마음대로 해… (속으로 꾹 참고 말하지 않는다)',
  '화남': '됐어, 말 안 할래. (아무 말 없이 자리를 피한다)',
  '불편함': '괜찮아… 신경 쓰지 마. (불편하지만 억지로 웃어넘긴다)',
  '답답함': '그냥 내가 다 하지 뭐… (혼자 끙끙 앓는다)',
  '속상함': '아니야, 아무 일도 없어… (속상한 마음을 숨긴다)',
  '외로움': '그냥 혼자 있을게… (아무 말도 꺼내지 못한다)',
  '창피함': '몰라, 그냥 신경 쓰지 마… (얼굴을 숙이고 피한다)',
  '불안·당황': '어… 그냥 넘어갈게… (하고 싶은 말을 삼킨다)',
  '배려·사과': '음… 나중에 말할게… (타이밍을 놓치고 피한다)',
};

export function buildBranchSimulation(scenario, userDraftText = '') {
  if (!scenario) return null;
  const emotion = scenario.teaching?.emotion || '서운함';
  const peerRole = scenario.scripts?.[1]?.role || '친구';
  const peerLine1 = scenario.scripts?.[1]?.lines?.[0]
    || '네가 그렇게 속상했을 줄 몰랐어. 말해 줘서 고마워.';
  const peerLine2 = scenario.scripts?.[1]?.lines?.[1]
    || '앞으로는 네 마음도 먼저 생각하고 조심할게!';

  const harshText = scenario.compare?.harsh || '너 때문에 기분 다 망쳤어! 왜 맨날 그렇게 해?';
  const kindText = scenario.compare?.kind || '나는 이 상황에서 속상했어. 다음에는 서로 배려해 줬으면 좋겠어.';
  const avoidText = AVOID_SPEECH[emotion] || AVOID_SPEECH['서운함'];

  const turn1Options = [
    {
      id: 'harsh',
      badge: '⚡ 거칠게 말하기',
      text: harshText,
      peerReply: HARSH_REACTIONS[emotion] || HARSH_REACTIONS['서운함'],
      coaching: '상대를 탓하는 말(너-전달법)로 시작하면 친구도 방어하게 되어 갈등이 커져요. 다시 부드럽게 말해 볼까요?',
      advances: false,
      tone: 'harsh',
    },
    {
      id: 'kind',
      badge: '💖 마음 전하기 (예시)',
      text: kindText,
      peerReply: peerLine1,
      coaching: '멋져요! 비난 없이 내 마음을 솔직하게 전했더니 친구가 방어하지 않고 귀 기울여 줬어요.',
      advances: true,
      tone: 'warm',
    },
    {
      id: 'avoid',
      badge: '😶 속으로 참기',
      text: avoidText,
      peerReply: '어? 표정이 안 좋은데 괜찮은 거 맞아? 무슨 일인지 말해 주면 좋을 텐데…',
      coaching: '속으로만 참으면 친구가 내 마음을 몰라서 오해가 남아요. 내 기분을 한 문장만 솔직하게 전해 볼까요?',
      advances: false,
      tone: '',
    },
  ];

  const cleanDraft = String(userDraftText || '').trim().slice(0, 220);
  if (cleanDraft.length >= 4) {
    const coach = analyzeSpeechWarmth(cleanDraft, emotion);
    if (coach.level === 'cold') {
      turn1Options.unshift({
        id: 'user_custom',
        badge: '✨ 내가 만든 말로 말해 보기 (3단계 연동)',
        text: cleanDraft,
        peerReply: HARSH_REACTIONS[emotion] || HARSH_REACTIONS['서운함'],
        coaching: `내가 만든 말에 ‘${coach.harshHits[0]}’ 같은 비난 표현이 있어 친구가 속상해했어요. 3단계에서 말 온도를 높여 보거나 부드러운 말을 골라 볼까요?`,
        advances: false,
        tone: 'harsh',
      });
    } else if (coach.hasFeeling || coach.hasRequest) {
      turn1Options.unshift({
        id: 'user_custom',
        badge: `✨ 내가 만든 말로 말해 보기 (${Math.round(coach.temp)}°C)`,
        text: cleanDraft,
        peerReply: peerLine1,
        coaching: '대단해요! 내가 3단계에서 직접 만든 따뜻한 나-전달법으로 말했더니 친구가 방어하지 않고 마음을 열어 줬어요!',
        advances: true,
        tone: 'warm',
      });
    } else {
      turn1Options.unshift({
        id: 'user_custom',
        badge: '✨ 내가 만든 말로 말해 보기 (3단계 연동)',
        text: cleanDraft,
        peerReply: '응? 어떤 기분인지 조금만 더 자세히 말해 줄래? 내가 잘 이해하고 싶어.',
        coaching: '내 기분(예: 서운했어)이나 바라는 점(예: ~해 줬으면 좋겠어)을 한 마디만 더 넣으면 친구가 바로 알아들을 수 있어요!',
        advances: false,
        tone: '',
      });
    }
  }

  const turn2Options = [
    {
      id: 'empathy_close',
      badge: '🤝 친구 입장 물어보기',
      text: '들어 줘서 고마워! 혹시 네 입장에서는 어떤 생각이었는지도 말해 줄래?',
      peerReply: peerLine2,
      coaching: '내 마음을 전한 뒤 친구 생각까지 물어봐 주면 관계가 훨씬 더 단단해져요!',
    },
    {
      id: 'promise_close',
      badge: '🌱 함께 약속 정하기',
      text: '이해해 줘서 고마워! 앞으로 비슷한 일이 생기면 서로 미리 이야기하기로 약속하자.',
      peerReply: `응, 정말 좋은 생각이야! ${peerLine2}`,
      coaching: '다음 행동을 함께 약속하면 같은 갈등이 반복되는 걸 막을 수 있어요!',
    },
  ];

  return {
    peerRole,
    hasUserDraft: cleanDraft.length >= 4,
    turn1Options,
    turn2Options,
  };
}
