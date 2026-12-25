// 마음잇기 AI — 🖼️ 교실·위클래스 부착용 A4 QR 포스터 1클릭 인쇄 빌더
import { escapeHtml } from './constants.js';
import { renderQrSvg } from './qr.js';

export function buildClassroomPosterHtml({
  appUrl,
  placeLabel = '우리 반 · 위클래스 마음 쉼터',
  headline = '친구와 마음이 꼬였을 때, 잠깐 여기서 연습해 봐요 💖',
  subtitle = '스마트폰·태블릿 카메라로 QR을 비추면 로그인 없이 바로 나-전달법을 연습할 수 있어요.',
} = {}) {
  const cleanUrl = String(appUrl || 'https://gmlduqzhd123-lab.github.io/Heart-Connecting/').trim();
  const qrSvg = renderQrSvg(cleanUrl, '마음잇기 AI 교실 포스터 QR 코드');
  const displayUrl = cleanUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '');

  return `
    <article class="poster-print-page">
      <div class="poster-print-frame">
        <div class="poster-badge">${escapeHtml(placeLabel)}</div>
        <h1 class="poster-headline">${escapeHtml(headline)}</h1>
        <p class="poster-subtitle">${escapeHtml(subtitle)}</p>

        <div class="poster-qr-card">
          <div class="poster-qr-svg-wrap">${qrSvg}</div>
          <div class="poster-qr-caption">
            <strong>📱 카메라로 QR을 비춰 바로 열기</strong>
            <span>${escapeHtml(displayUrl)}</span>
          </div>
        </div>

        <div class="poster-steps-grid">
          <div class="poster-step-item">
            <span class="poster-step-num">1단계</span>
            <strong>상황 고르기</strong>
            <p>내 기분과 비슷한 교실 갈등 140가지 중 골라요</p>
          </div>
          <div class="poster-step-item">
            <span class="poster-step-num">2단계</span>
            <strong>말 비교하기</strong>
            <p>상처 주는 말과 마음을 전하는 말을 비교해요</p>
          </div>
          <div class="poster-step-item">
            <span class="poster-step-num">3단계</span>
            <strong>내 말 만들기</strong>
            <p>감정·바라는 점 칩을 눌러 나-전달법을 조립해요</p>
          </div>
          <div class="poster-step-item">
            <span class="poster-step-num">4단계</span>
            <strong>역할극 &amp; 마무리</strong>
            <p>친구 입장까지 바꿔 말해 보고 마음 카드를 간직해요</p>
          </div>
        </div>

        <footer class="poster-footer">
          <span>🔒 회원가입 · 이름 입력 · 서버 저장 없음</span>
          <span>💖 마음잇기 AI · 초등 갈등 해결 연습 앱</span>
        </footer>
      </div>
    </article>
  `;
}
