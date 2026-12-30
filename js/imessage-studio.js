// 마음잇기 AI — ✍️ 자유 입력 '내 고민 나-전달법 변환기(말 바꾸기 스튜디오)' 모듈
import { escapeHtml, formatDateYmd } from './constants.js';
import { analyzeSpeechWarmth } from './speech-coach.js';

export const STUDIO_FEELING_CHIPS = [
  { id: 'sad', label: '😢 서운했어', phrase: '서운했어' },
  { id: 'upset', label: '😞 속상했어', phrase: '속상했어' },
  { id: 'unfair', label: '😤 억울했어', phrase: '억울했어' },
  { id: 'angry', label: '😠 화가 났어', phrase: '화가 났어' },
  { id: 'uneasy', label: '😣 불편했어', phrase: '불편했어' },
  { id: 'sorry', label: '🙏 미안했어', phrase: '미안했어' },
];

export const STUDIO_QUICK_EXAMPLES = [
  {
    id: 'friend_tease',
    label: '친구 장난이 지나칠 때',
    recipient: '친구에게',
    rawDraft: '너 왜 맨날 나만 놀려? 진짜 짜증 나니까 그만해!',
    fact: '내가 싫다고 했는데도 계속 별명을 부를 때',
    feeling: '속상했어',
    request: '내가 싫어하는 장난은 멈춰 줬으면 좋겠어',
  },
  {
    id: 'home_sibling',
    label: '동생·형제가 물건 건드렸을 때',
    recipient: '동생에게',
    rawDraft: '야, 누가 내 방에 들어와서 내 거 만지래! 진짜 민폐야!',
    fact: '내가 아끼는 물건을 허락 없이 가져갔을 때',
    feeling: '화가 났어',
    request: '다음에는 꼭 먼저 물어보고 만져 줬으면 좋겠어',
  },
  {
    id: 'chat_misunderstand',
    label: '단톡방에서 오해가 생겼을 때',
    recipient: '친구에게',
    rawDraft: '너 왜 내 말 씹고 다른 애들이랑만 얘기해? 너무해!',
    fact: '단톡방에서 내 질문만 넘어가고 답장이 없었을 때',
    feeling: '서운했어',
    request: '바빴다면 나중에라도 짧게 답장해 줬으면 좋겠어',
  },
  {
    id: 'home_study',
    label: '숙제·게임 시간 의논할 때',
    recipient: '부모님께',
    rawDraft: '아, 안 그래도 할 거라고요! 자꾸 잔소리 좀 하지 마세요!',
    fact: '학원 다녀와서 잠깐 쉬려는데 계속 재촉받을 때',
    feeling: '불편했어',
    request: '20분만 쉬었다가 정각에 시작할 테니 믿고 기다려 주세요',
  },
];

export function composeStudioMessage({ fact = '', feeling = '', request = '' } = {}) {
  const f = String(fact || '').trim().replace(/[.!?]+$/, '');
  const emo = String(feeling || '').trim().replace(/[.!?]+$/, '');
  const req = String(request || '').trim().replace(/[.!?]+$/, '');
  const parts = [];
  if (f && emo) {
    parts.push(`${f} 나는 정말 ${emo}.`);
  } else if (f) {
    parts.push(`${f} 마음이 조금 흔들렸어.`);
  } else if (emo) {
    parts.push(`나는 방금 일 때문에 정말 ${emo}.`);
  }
  if (req) {
    const hasLeadingCue = /^(다음에는|다음엔|다음부터|앞으로는|앞으론|이제는|이번에는|바빴다면|\d+)/.test(req);
    parts.push(hasLeadingCue ? `${req}.` : `다음에는 ${req}.`);
  }
  return parts.join(' ').trim();
}

export function analyzeStudioDraft({ rawDraft = '', fact = '', feeling = '', request = '' } = {}) {
  const composed = composeStudioMessage({ fact, feeling, request });
  const targetText = composed || String(rawDraft || '').trim();
  const coach = analyzeSpeechWarmth(targetText, feeling || '속상함');
  const rawCoach = rawDraft ? analyzeSpeechWarmth(rawDraft, feeling || '속상함') : null;
  const recommendedText = composed
    || (coach.suggestedFix ? coach.suggestedFix : targetText);
  return {
    composed,
    targetText,
    coach,
    rawCoach,
    recommendedText,
  };
}

export function buildStudioReactionComparison({ recipient = '친구에게', rawDraft = '', composed = '', feeling = '' } = {}) {
  const raw = String(rawDraft || '').trim();
  const warm = String(composed || '').trim();
  if (!raw || !warm) return null;

  const target = String(recipient || '친구에게').replace(/(에게|께)$/, '').trim() || '상대방';
  const rawCoach = analyzeSpeechWarmth(raw, feeling || '속상함');
  const warmCoach = analyzeSpeechWarmth(warm, feeling || '속상함');
  const isApology = String(feeling || '').includes('미안');

  const harshReaction = rawCoach.harshHits.length > 0
    ? {
        badge: '⚡ 방어·다툼 가능성 높음',
        feeling: `${target}의 예상 마음: 억울함 · 화남`,
        reply: `“왜 나만 탓해? 너도 그렇잖아!”처럼 말이 거칠어지거나 대화가 끊기기 쉬워요.`,
      }
    : {
        badge: '🌥️ 오해가 남을 수 있어요',
        feeling: `${target}의 예상 마음: 당황함 · 어색함`,
        reply: `내 진짜 감정이나 바라는 점이 또렷하지 않아 ${target}가 어떻게 해야 할지 헷갈릴 수 있어요.`,
      };

  const warmReaction = warmCoach.harshHits.length === 0 && warmCoach.temp >= 72
    ? {
        badge: '💖 이해·화해 가능성 높음',
        feeling: `${target}의 예상 마음: 공감 · 안심`,
        reply: isApology
          ? `“진심으로 말해 줘서 고마워. 다음에는 서로 조심하자!”처럼 마음이 풀리기 쉬워요.`
          : `“네가 그렇게 느꼈구나, 몰랐어. 다음엔 내가 더 신경 쓸게!”처럼 귀 기울여 줄 가능성이 커져요.`,
      }
    : {
        badge: '🌤️ 조금만 더 다듬어 봐요',
        feeling: `${target}의 예상 마음: 조심스러움`,
        reply: `비난하는 표현을 빼고 내 마음과 바라는 점을 한 줄 더하면 훨씬 따뜻하게 전해져요.`,
      };

  return {
    rawQuote: raw,
    warmQuote: warm,
    harshCard: harshReaction,
    warmCard: warmReaction,
  };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapLines(ctx, text, maxW, maxLines = 7) {
  const chars = Array.from(String(text || '').trim());
  const lines = [];
  let cur = '';
  for (const ch of chars) {
    if (ch === '\n') {
      lines.push(cur);
      cur = '';
      if (lines.length >= maxLines) break;
      continue;
    }
    const test = cur + ch;
    if (ctx.measureText(test).width > maxW && cur.length > 0) {
      lines.push(cur);
      cur = ch;
      if (lines.length >= maxLines) break;
    } else {
      cur = test;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

export function renderStudioCardCanvas({ recipient = '소중한 너에게', message = '', feeling = '', date = formatDateYmd() } = {}) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const bg = ctx.createLinearGradient(0, 0, 1080, 1080);
  bg.addColorStop(0, '#ebf6f1');
  bg.addColorStop(0.5, '#fafbf9');
  bg.addColorStop(1, '#fdf2e9');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1080);

  drawRoundedRect(ctx, 72, 72, 936, 936, 48);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#9fd0bf';
  ctx.stroke();

  ctx.fillStyle = '#1d5b4e';
  ctx.font = '700 32px sans-serif';
  ctx.fillText('🌱 마음잇기 AI · 따뜻한 마음 쪽지', 124, 160);

  ctx.fillStyle = '#163029';
  ctx.font = '800 48px sans-serif';
  ctx.fillText(`To. ${String(recipient || '소중한 너에게').slice(0, 20)}`, 124, 245);

  if (feeling) {
    drawRoundedRect(ctx, 124, 282, 260, 56, 28);
    ctx.fillStyle = '#fdf1f5';
    ctx.fill();
    ctx.fillStyle = '#a8345c';
    ctx.font = '700 26px sans-serif';
    ctx.fillText(`💭 내 마음: ${String(feeling).slice(0, 10)}`, 148, 319);
  }

  drawRoundedRect(ctx, 124, 376, 832, 460, 32);
  ctx.fillStyle = '#f5faf7';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#d6e6de';
  ctx.stroke();

  ctx.fillStyle = '#1b312b';
  ctx.font = '700 40px sans-serif';
  const lines = wrapLines(ctx, `“${String(message || '서로 상처 주지 않고 마음을 전해 봐요.').trim()}”`, 740, 7);
  let y = 468;
  for (const line of lines) {
    ctx.fillText(line, 168, y);
    y += 58;
  }

  ctx.fillStyle = '#64748b';
  ctx.font = '600 26px sans-serif';
  ctx.fillText(`작성일: ${date}`, 124, 926);
  ctx.textAlign = 'right';
  ctx.fillText('상처 주지 않고 내 마음을 전하는 나-전달법 💖', 956, 926);
  ctx.textAlign = 'left';

  return canvas;
}

export function buildStudioPrintNoteHtml({ recipient = '소중한 너에게', message = '', feeling = '', date = formatDateYmd() } = {}) {
  const safeRecipient = String(recipient || '').trim() || '소중한 너에게';
  const safeMsg = String(message || '').trim() || '내 마음을 차분하게 전해 보고 싶어요.';
  const safeFeeling = String(feeling || '').trim();
  return `
    <article class="studio-print-page">
      <div class="studio-print-frame">
        <div class="studio-print-eyebrow">💌 마음잇기 AI · 따뜻한 화해·대화 쪽지</div>
        <h1 class="studio-print-to">To. ${escapeHtml(safeRecipient)}</h1>
        ${safeFeeling ? `<p class="studio-print-feeling">💭 지금 내 마음: <strong>${escapeHtml(safeFeeling)}</strong></p>` : ''}
        <div class="studio-print-quote">“${escapeHtml(safeMsg)}”</div>
        <div class="studio-print-reply">
          <strong>💬 답장이나 함께 정하고 싶은 약속</strong>
          <p>________________________________________________________________________</p>
          <p>________________________________________________________________________</p>
        </div>
        <footer class="poster-footer">
          <span>작성일: ${escapeHtml(date)}</span>
          <span>From. ___________________ · 💖 마음잇기 AI</span>
        </footer>
      </div>
    </article>
  `;
}
