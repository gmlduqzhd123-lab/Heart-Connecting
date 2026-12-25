// 마음잇기 AI — 🕊️ 우리 반 '좋은 말 약속판' 저장 · A4 약속 포스터 인쇄 · 1080x1080 PNG 생성기
import { STORAGE_KEYS, escapeHtml, formatDateYmd } from './constants.js';
import { getStorage, setStorage, isMemoryMode } from './storage.js';

export const DEFAULT_CLASS_PLEDGES = [
  '친구가 말할 때 끝까지 귀 기울여 들어요.',
  '화가 나도 비난 대신 “나는 ~해서 속상했어”로 말해요.',
  '단톡방·게임에서도 화면 너머 친구 마음을 생각해요.',
  '실수했을 땐 숨기지 않고 먼저 미안하다고 말해요.',
];

export function sanitizeClassPledge(input) {
  const className = String(input?.className || '').trim().slice(0, 40) || '우리 반';
  const rawList = Array.isArray(input?.pledges) ? input.pledges : DEFAULT_CLASS_PLEDGES;
  const pledges = rawList
    .map(line => String(line || '').trim().slice(0, 90))
    .filter(Boolean)
    .slice(0, 5);
  return {
    className,
    pledges: pledges.length > 0 ? pledges : DEFAULT_CLASS_PLEDGES.slice(0, 4),
    updatedAt: String(input?.updatedAt || formatDateYmd()).slice(0, 20),
  };
}

export function loadClassPledge() {
  if (isMemoryMode()) return sanitizeClassPledge(null);
  const saved = getStorage(STORAGE_KEYS.classPledge, null);
  return sanitizeClassPledge(saved);
}

export function saveClassPledge(data) {
  const clean = sanitizeClassPledge({ ...data, updatedAt: formatDateYmd() });
  if (!isMemoryMode()) {
    setStorage(STORAGE_KEYS.classPledge, clean);
  }
  return clean;
}

export function buildClassPledgePosterHtml(data) {
  const clean = sanitizeClassPledge(data);
  const rows = clean.pledges.map((line, i) => `
    <li class="pledge-print-item">
      <span class="pledge-print-num">${i + 1}</span>
      <span class="pledge-print-text">${escapeHtml(line)}</span>
    </li>
  `).join('');

  return `
    <article class="pledge-print-page">
      <div class="pledge-print-frame">
        <div class="poster-badge">🕊️ ${escapeHtml(clean.className)} 공동 약속</div>
        <h1 class="poster-headline">${escapeHtml(clean.className)} 좋은 말 약속판 💖</h1>
        <p class="poster-subtitle">우리 반 친구들 모두 서로의 마음을 존중하며 아래 약속을 함께 실천해요.</p>
        <ol class="pledge-print-list">${rows}</ol>
        <div class="pledge-sign-box">
          <strong>✍️ 약속에 동의하는 우리 반 친구들 서명</strong>
          <div class="pledge-sign-grid"></div>
        </div>
        <footer class="poster-footer">
          <span>작성일: ${escapeHtml(clean.updatedAt)}</span>
          <span>💖 마음잇기 AI · 학급 갈등 해결 프로젝트</span>
        </footer>
      </div>
    </article>
  `;
}

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function renderClassPledgeCanvas(data) {
  const clean = sanitizeClassPledge(data);
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const fontStack = '"Pretendard", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const bg = ctx.createLinearGradient(0, 0, 1080, 1080);
  bg.addColorStop(0, '#ecfdf5');
  bg.addColorStop(0.55, '#fffdf5');
  bg.addColorStop(1, '#fff1f5');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1080);

  ctx.save();
  ctx.shadowColor = 'rgba(20, 83, 67, 0.14)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  drawRoundRect(ctx, 64, 64, 952, 952, 42);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  ctx.lineWidth = 3;
  ctx.strokeStyle = '#a7f3d0';
  drawRoundRect(ctx, 64, 64, 952, 952, 42);
  ctx.stroke();

  ctx.save();
  drawRoundRect(ctx, 64, 64, 952, 174, 42);
  ctx.clip();
  const hdr = ctx.createLinearGradient(64, 64, 1016, 238);
  hdr.addColorStop(0, '#1f7a68');
  hdr.addColorStop(1, '#39a98b');
  ctx.fillStyle = hdr;
  ctx.fillRect(64, 64, 952, 174);
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 42px ${fontStack}`;
  ctx.fillText(`🕊️ ${clean.className} 좋은 말 약속판`, 112, 152);
  ctx.font = `600 24px ${fontStack}`;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(`함께 정한 날짜: ${clean.updatedAt} · 마음잇기 AI`, 112, 200);

  const count = clean.pledges.length;
  const startY = 282;
  const rowGap = count <= 4 ? 156 : 128;
  const boxH = count <= 4 ? 132 : 108;

  clean.pledges.forEach((line, idx) => {
    const y = startY + idx * rowGap;
    drawRoundRect(ctx, 112, y, 856, boxH, 24);
    ctx.fillStyle = idx % 2 === 0 ? '#f4fbf8' : '#fff8fa';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = idx % 2 === 0 ? '#bce4d8' : '#f6cad9';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(164, y + boxH / 2, 26, 0, Math.PI * 2);
    ctx.fillStyle = idx % 2 === 0 ? '#1f7a68' : '#d94378';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 26px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(idx + 1), 164, y + boxH / 2 + 9);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#1f2430';
    ctx.font = `700 27px ${fontStack}`;
    const trimmed = line.length > 36 ? `${line.slice(0, 35)}…` : line;
    ctx.fillText(trimmed, 212, y + boxH / 2 + 10);
  });

  ctx.fillStyle = '#6b7280';
  ctx.font = `600 21px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.fillText('상처 주지 않고 내 마음을 말하는 우리 반 공동 약속 · 마음잇기 AI', 540, 974);
  ctx.textAlign = 'left';
  return canvas;
}

export async function downloadClassPledgePng(data) {
  const canvas = renderClassPledgeCanvas(data);
  if (!canvas) return { ok: false };
  const datePart = formatDateYmd().replace(/\./g, '');
  const filename = `마음잇기_우리반약속판_${datePart}.png`;
  return new Promise(resolve => {
    try {
      canvas.toBlob(blob => {
        if (!blob) {
          resolve({ ok: false });
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        resolve({ ok: true, filename, size: blob.size });
      }, 'image/png');
    } catch {
      resolve({ ok: false });
    }
  });
}
