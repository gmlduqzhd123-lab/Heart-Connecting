// 마음잇기 AI — 교사용 묶음 활동지(2~4개 상황 A4 일괄 인쇄) 생성 모듈
import { escapeHtml, formatDateYmd } from './constants.js';

export function buildBundleWorksheetsHtml(selectedScenarios) {
  const dateStr = formatDateYmd();
  return selectedScenarios.map((s, idx) => `
    <article class="bundle-sheet-page ${idx < selectedScenarios.length - 1 ? 'has-page-break' : ''}">
      <div class="print-header">
        <div class="print-header-title">마음잇기 AI · 학급 모둠 갈등 해결 활동지 (${idx + 1} / ${selectedScenarios.length})</div>
        <div class="print-header-meta">
          <span>학년: ____</span>
          <span>반: ____</span>
          <span>모둠/이름: ____________</span>
          <span>날짜: ${escapeHtml(dateStr)}</span>
        </div>
      </div>

      <div class="bundle-sheet-meta">
        <span>[${escapeHtml(s.category)}]</span>
        ${s.teaching?.emotion ? `<span>감정: #${escapeHtml(s.teaching.emotion)}</span>` : ''}
      </div>
      <h2 class="bundle-sheet-title">${escapeHtml(s.title)}</h2>
      <p class="bundle-sheet-sit">${escapeHtml(s.situation)}</p>

      ${s.compare?.harsh && s.compare?.kind ? `
        <div class="bundle-compare-grid">
          <div class="bundle-compare-box">
            <strong>⚡ 상처를 주는 말</strong>
            <p>${escapeHtml(s.compare.harsh)}</p>
          </div>
          <div class="bundle-compare-box">
            <strong>💖 마음을 전하는 말</strong>
            <p>${escapeHtml(s.compare.kind)}</p>
          </div>
        </div>
      ` : ''}

      <div class="print-steps-box" style="display:block;">
        <div class="print-steps-title">3단계 말하기 연습 (나-전달법)</div>
        <div class="print-step-row">
          <div class="print-step-label">1. 내 마음 말하기 (나는 ~해서 ~했어)</div>
          <div class="print-step-answer is-blank"></div>
        </div>
        <div class="print-step-row">
          <div class="print-step-label">2. 친구 입장 생각하기 (친구는 혹시 ~했을까?)</div>
          <div class="print-step-answer is-blank"></div>
        </div>
        <div class="print-step-row">
          <div class="print-step-label">3. 좋은 말 찾기 (다음에는 ~해 줬으면 좋겠어)</div>
          <div class="print-step-answer is-blank"></div>
        </div>
      </div>

      <div class="bundle-questions-box">
        <strong>💬 모둠에서 함께 생각해 볼 질문</strong>
        <ul>
          ${(s.questions || []).map(q => `<li>${escapeHtml(q)}</li>`).join('')}
        </ul>
      </div>

      <div class="bundle-reflection-box">
        <strong>✍️ 활동 후 나의 한 줄 다짐</strong>
        <div class="print-reflection-text is-blank" style="display:block;"></div>
      </div>
    </article>
  `).join('');
}
