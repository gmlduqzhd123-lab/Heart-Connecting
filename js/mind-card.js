// 마음잇기 AI — 무서버 HTML5 Canvas 1080x1080 '오늘의 마음 카드' PNG 이미지 생성기
import { formatDateYmd } from './constants.js';

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapTextLines(ctx, text, maxWidth, maxLines = 6) {
  const paragraphs = String(text || '').replace(/\r/g, '').split('\n');
  const lines = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    let current = '';
    for (const ch of trimmed) {
      const test = current + ch;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = ch;
        if (lines.length >= maxLines) break;
      } else {
        current = test;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    if (lines.length >= maxLines) break;
  }
  if (lines.length === maxLines) {
    const last = lines[maxLines - 1];
    if (ctx.measureText(`${last}…`).width <= maxWidth) {
      lines[maxLines - 1] = last;
    }
  }
  return lines;
}

export function renderMindCardCanvas(payload = {}) {
  const {
    category = '친구 관계',
    title = '마음잇기 연습',
    date = formatDateYmd(),
    iMessage = '',
    reflection = '',
    moodBefore = '',
    moodAfter = '',
  } = payload;

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const fontStack = '"Pretendard", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

  // 배경 그라데이션
  const bg = ctx.createLinearGradient(0, 0, 1080, 1080);
  bg.addColorStop(0, '#fff1f5');
  bg.addColorStop(0.55, '#fff9fb');
  bg.addColorStop(1, '#eef7ff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1080);

  // 메인 화이트 카드
  ctx.save();
  ctx.shadowColor = 'rgba(217, 67, 120, 0.14)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  drawRoundedRect(ctx, 64, 64, 952, 952, 42);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffd5e3';
  drawRoundedRect(ctx, 64, 64, 952, 952, 42);
  ctx.stroke();

  // 상단 헤더 배너
  ctx.save();
  drawRoundedRect(ctx, 64, 64, 952, 168, 42);
  ctx.clip();
  const hdr = ctx.createLinearGradient(64, 64, 1016, 232);
  hdr.addColorStop(0, '#ff7aa2');
  hdr.addColorStop(1, '#d94378');
  ctx.fillStyle = hdr;
  ctx.fillRect(64, 64, 952, 168);
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 38px ${fontStack}`;
  ctx.fillText('💖 마음잇기 AI · 오늘의 마음 카드', 112, 144);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = `600 24px ${fontStack}`;
  ctx.fillText(`연습 날짜: ${date}`, 112, 192);

  // 카테고리 배지 + 제목
  drawRoundedRect(ctx, 112, 266, 210, 44, 22);
  ctx.fillStyle = '#ffeaf1';
  ctx.fill();
  ctx.fillStyle = '#c92a61';
  ctx.font = `800 22px ${fontStack}`;
  ctx.fillText(category.slice(0, 12), 134, 296);

  ctx.fillStyle = '#1f2430';
  ctx.font = `800 36px ${fontStack}`;
  const titleLines = wrapTextLines(ctx, title, 856, 2);
  let y = 362;
  for (const line of titleLines) {
    ctx.fillText(line, 112, y);
    y += 48;
  }

  // 박스 1: 내가 만든 나-전달법
  y += 12;
  const msgBoxH = 200;
  drawRoundedRect(ctx, 112, y, 856, msgBoxH, 26);
  ctx.fillStyle = '#f2fbf6';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#bce6ce';
  ctx.stroke();

  ctx.fillStyle = '#1a7545';
  ctx.font = `800 24px ${fontStack}`;
  ctx.fillText('🗣️ 내가 만든 마음을 전하는 말', 144, y + 46);

  ctx.fillStyle = '#1f2430';
  ctx.font = `600 27px ${fontStack}`;
  const msgText = iMessage.trim() || '내 마음을 차분히 전하고 친구의 이야기도 함께 들어 볼래요.';
  const msgLines = wrapTextLines(ctx, msgText, 792, 3);
  let my = y + 92;
  for (const line of msgLines) {
    ctx.fillText(line, 144, my);
    my += 40;
  }

  // 박스 2: 한 줄 성찰
  y += msgBoxH + 24;
  const refBoxH = 210;
  drawRoundedRect(ctx, 112, y, 856, refBoxH, 26);
  ctx.fillStyle = '#fffaf0';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#f4d68c';
  ctx.stroke();

  ctx.fillStyle = '#7a5200';
  ctx.font = `800 24px ${fontStack}`;
  ctx.fillText('✍️ 나의 한 줄 마무리 성찰', 144, y + 46);

  ctx.fillStyle = '#2a2f3a';
  ctx.font = `600 26px ${fontStack}`;
  const refText = reflection.trim() || '오늘 연습하며 상처 주지 않고 말하는 방법을 배웠어요.';
  const refLines = wrapTextLines(ctx, refText, 792, 4);
  let ry = y + 90;
  for (const line of refLines) {
    ctx.fillText(line, 144, ry);
    ry += 38;
  }

  // 하단 마음 변화 배지 (있을 때만)
  y += refBoxH + 24;
  if (moodAfter) {
    const moodText = moodBefore
      ? `🌈 마음 변화: ${moodBefore}  →  ${moodAfter}`
      : `🌈 연습 후 마음: ${moodAfter}`;
    drawRoundedRect(ctx, 112, y, 856, 56, 28);
    ctx.fillStyle = '#eef5ff';
    ctx.fill();
    ctx.fillStyle = '#1f4e8c';
    ctx.font = `700 23px ${fontStack}`;
    ctx.fillText(moodText.slice(0, 44), 144, y + 36);
  }

  // 푸터
  ctx.fillStyle = '#6b7280';
  ctx.font = `600 20px ${fontStack}`;
  ctx.fillText('개인정보 없이 내 마음만 담은 갈등 해결 연습 카드 · 마음잇기 AI', 112, 976);

  return canvas;
}

export async function downloadMindCardPng(payload) {
  const canvas = renderMindCardCanvas(payload);
  return exportCanvasAsPng(canvas, `마음잇기_마음카드_${String(payload?.date || formatDateYmd()).replace(/\./g, '')}.png`);
}

export function renderChallengeCardCanvas(payload = {}) {
  const {
    score = 0,
    total = 5,
    maxCombo = 0,
    badgeIcon = '🌟',
    title = '다정한 마음 지킴이',
    comment = '따뜻한 나-전달법 감각이 쑥쑥 자라고 있어요!',
    date = formatDateYmd(),
  } = payload;

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const fontStack = '"Pretendard", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const bg = ctx.createLinearGradient(0, 0, 1080, 1080);
  bg.addColorStop(0, '#fff7ed');
  bg.addColorStop(0.55, '#fff1f5');
  bg.addColorStop(1, '#eef2ff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1080);

  ctx.save();
  ctx.shadowColor = 'rgba(217, 67, 120, 0.16)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  drawRoundedRect(ctx, 72, 72, 936, 936, 44);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffd5e3';
  drawRoundedRect(ctx, 72, 72, 936, 936, 44);
  ctx.stroke();

  ctx.save();
  drawRoundedRect(ctx, 72, 72, 936, 174, 44);
  ctx.clip();
  const hdr = ctx.createLinearGradient(72, 72, 1008, 246);
  hdr.addColorStop(0, '#ff7aa2');
  hdr.addColorStop(1, '#f59e0b');
  ctx.fillStyle = hdr;
  ctx.fillRect(72, 72, 936, 174);
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 40px ${fontStack}`;
  ctx.fillText('🎯 마음잇기 AI · 3분 좋은 말 챌린지', 120, 152);
  ctx.font = `600 24px ${fontStack}`;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(`도전 날짜: ${date}`, 120, 202);

  // 중앙 배지 + 타이틀
  ctx.textAlign = 'center';
  ctx.font = `800 120px ${fontStack}`;
  ctx.fillText(badgeIcon, 540, 410);

  ctx.fillStyle = '#d94378';
  ctx.font = `800 28px ${fontStack}`;
  ctx.fillText('오늘의 공감 타이틀', 540, 480);

  ctx.fillStyle = '#1f2430';
  ctx.font = `800 50px ${fontStack}`;
  ctx.fillText(title, 540, 550);

  // 점수 & 콤보 박스
  drawRoundedRect(ctx, 150, 610, 360, 148, 28);
  ctx.fillStyle = '#fff5f8';
  ctx.fill();
  ctx.strokeStyle = '#fbcfe8';
  ctx.lineWidth = 2;
  ctx.stroke();

  drawRoundedRect(ctx, 570, 610, 360, 148, 28);
  ctx.fillStyle = '#fffbeb';
  ctx.fill();
  ctx.strokeStyle = '#fde68a';
  ctx.stroke();

  ctx.fillStyle = '#9d174d';
  ctx.font = `700 24px ${fontStack}`;
  ctx.fillText('정답 점수', 330, 662);
  ctx.font = `800 52px ${fontStack}`;
  ctx.fillText(`${score} / ${total}`, 330, 728);

  ctx.fillStyle = '#92400e';
  ctx.font = `700 24px ${fontStack}`;
  ctx.fillText('최고 연속 콤보', 750, 662);
  ctx.font = `800 52px ${fontStack}`;
  ctx.fillText(`🔥 ${maxCombo}콤보`, 750, 728);

  ctx.fillStyle = '#374151';
  ctx.font = `600 25px ${fontStack}`;
  const cLines = wrapTextLines(ctx, comment, 840, 2);
  let cy = 838;
  for (const line of cLines) {
    ctx.fillText(line, 540, cy);
    cy += 40;
  }

  ctx.fillStyle = '#6b7280';
  ctx.font = `600 21px ${fontStack}`;
  ctx.fillText('상처 주지 않고 내 마음을 말하는 연습 · 마음잇기 AI', 540, 964);
  ctx.textAlign = 'left';
  return canvas;
}

export async function downloadChallengeCardPng(payload) {
  const canvas = renderChallengeCardCanvas(payload);
  return exportCanvasAsPng(canvas, `마음잇기_챌린지결과_${String(payload?.date || formatDateYmd()).replace(/\./g, '')}.png`);
}

function exportCanvasAsPng(canvas, filename) {
  if (!canvas) return Promise.resolve({ ok: false });
  return new Promise(resolve => {
    try {
      if (typeof canvas.toBlob === 'function') {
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
      } else {
        const dataUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        resolve({ ok: true, filename, size: dataUrl.length });
      }
    } catch {
      resolve({ ok: false });
    }
  });
}
