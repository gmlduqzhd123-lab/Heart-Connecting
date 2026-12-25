// 마음잇기 AI — 👨‍👩‍👧 교사용 '가정 연계 나-전달법 대화 가이드' A4 1페이지 인쇄 빌더
import { escapeHtml, formatDateYmd } from './constants.js';
import { renderQrSvg } from './qr.js';

const HOME_EXAMPLES = [
  {
    scene: '📱 스마트폰 · 게임 시간 약속',
    harsh: '“너는 왜 맨날 약속을 안 지켜? 당장 휴대폰 이리 내!”',
    kind: '“약속한 시간이 지나서 엄마(아빠)가 걱정됐어. 지금 하던 판만 끝내고 같이 내려놓아 줄래?”',
  },
  {
    scene: '📚 숙제 · 방 정리 미룰 때',
    harsh: '“맨날 말해야 해? 게을러서 나중에 어쩌려고 그래!”',
    kind: '“늦은 시간까지 숙제가 남아 있어서 마음이 급하고 속상했어. 10분 뒤에 같이 시작해 볼까?”',
  },
  {
    scene: '🗣️ 형제·자매와 다퉜을 때',
    harsh: '“네가 언니(형)면서 왜 동생한테 양보도 못 해?”',
    kind: '“서로 속상해서 목소리가 커졌구나. 두 사람 이야기를 한 명씩 끝까지 들어 볼게.”',
  },
];

export function buildFamilyGuideHtml({ appUrl, schoolLabel, teacherNote }) {
  const safeSchool = String(schoolLabel || '').trim() || '우리 반 가정통신문';
  const safeNote = String(teacherNote || '').trim()
    || '학교에서 배운 ‘나-전달법’을 집에서도 하루 한 문장씩 함께 연습해 보시면 아이의 감정 표현력과 공감 능력이 쑥쑥 자랍니다.';
  const safeUrl = String(appUrl || 'https://gmlduqzhd123-lab.github.io/Heart-Connecting/').trim();
  const qrSvg = renderQrSvg(safeUrl, '마음잇기 AI 가정 연계 QR 코드');

  const exampleRows = HOME_EXAMPLES.map(ex => `
    <div class="family-ex-row">
      <div class="family-ex-scene">${escapeHtml(ex.scene)}</div>
      <div class="family-ex-grid">
        <div class="family-ex-box is-harsh"><span>⚡ 탓하는 말</span><p>${escapeHtml(ex.harsh)}</p></div>
        <div class="family-ex-box is-kind"><span>💖 나-전달법</span><p>${escapeHtml(ex.kind)}</p></div>
      </div>
    </div>
  `).join('');

  return `
    <article class="family-print-page">
      <div class="family-print-frame">
        <header class="family-print-header">
          <div class="family-header-copy">
            <span class="poster-badge">👨‍👩‍👧 ${escapeHtml(safeSchool)} · 가정 연계 SEL 가이드</span>
            <h1 class="family-headline">집에서도 함께해요! 따뜻한 ‘나-전달법’ 대화법 💖</h1>
            <p class="family-note">${escapeHtml(safeNote)}</p>
          </div>
          <div class="family-qr-box">
            <div class="family-qr-svg-wrap">${qrSvg}</div>
            <span>📱 카메라로 스캔<br/>무료·로그인 없음</span>
          </div>
        </header>

        <section class="family-formula-box">
          <strong>✨ 3단계 나-전달법 공식 (아이와 함께 읽어 보세요)</strong>
          <div class="family-formula-grid">
            <div><em>STEP 1 · 상황</em><span>“~한 일이 있었을 때” (비난 없이 사실만)</span></div>
            <div><em>STEP 2 · 내 마음</em><span>“나는 ~해서 속상/걱정됐어” (감정 먼저)</span></div>
            <div><em>STEP 3 · 부탁</em><span>“다음에는 ~해 줬으면 좋겠어” (구체적 요청)</span></div>
          </div>
        </section>

        <section class="family-examples-sec">
          <strong>🏠 집에서 바로 바꿔 쓰는 대화 예시 3가지</strong>
          ${exampleRows}
        </section>

        <section class="family-promise-box">
          <strong>✍️ 이번 주 우리 가족 ‘좋은 말 약속’ 한 줄 적어 보기</strong>
          <div class="family-promise-lines">
            <p>1. ________________________________________________________________________</p>
            <p>2. ________________________________________________________________________</p>
          </div>
        </section>

        <footer class="poster-footer">
          <span>발행일: ${escapeHtml(formatDateYmd())}</span>
          <span>💖 마음잇기 AI · 개인정보 수집 없음 · ${escapeHtml(safeUrl)}</span>
        </footer>
      </div>
    </article>
  `;
}
