// 마음잇기 AI — 🏫 교사용 '우리 반 수업 진도 체크 & 창체·인성교육 일지' 모듈
import { STORAGE_KEYS, escapeHtml, formatDateYmd } from './constants.js';
import { getStorage, setStorage, isMemoryMode } from './storage.js';

export function sanitizeClassTaughtMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, entry] of Object.entries(raw)) {
    if (typeof id !== 'string' || !id.trim()) continue;
    if (entry && typeof entry === 'object') {
      out[id.slice(0, 48)] = {
        date: String(entry.date || formatDateYmd()).slice(0, 20),
        note: String(entry.note || '').trim().slice(0, 120),
      };
    } else if (entry === true) {
      out[id.slice(0, 48)] = { date: formatDateYmd(), note: '' };
    }
  }
  return out;
}

export function loadClassTaughtMap() {
  return sanitizeClassTaughtMap(getStorage(STORAGE_KEYS.classTaught, {}));
}

export function saveClassTaughtMap(map) {
  const clean = sanitizeClassTaughtMap(map);
  if (!isMemoryMode()) setStorage(STORAGE_KEYS.classTaught, clean);
  return clean;
}

export function toggleClassTaught(scenarioId, note = '', date = new Date()) {
  if (!scenarioId) return { taught: false, map: loadClassTaughtMap() };
  const map = loadClassTaughtMap();
  let taught = false;
  if (Object.prototype.hasOwnProperty.call(map, scenarioId)) {
    delete map[scenarioId];
    taught = false;
  } else {
    map[scenarioId] = {
      date: formatDateYmd(date),
      note: String(note || '').trim().slice(0, 120),
    };
    taught = true;
  }
  const saved = saveClassTaughtMap(map);
  return { taught, map: saved };
}

export function resolveTaughtEntries(scenarios, taughtMap) {
  const byId = new Map((scenarios || []).map(s => [s.id, s]));
  const entries = [];
  for (const [id, meta] of Object.entries(sanitizeClassTaughtMap(taughtMap))) {
    const sc = byId.get(id);
    if (!sc) continue;
    entries.push({
      id,
      date: meta.date || '',
      note: meta.note || '',
      category: sc.category,
      title: sc.title,
      emotion: sc.teaching?.emotion || '공감',
      tip: sc.teaching?.tip || '',
    });
  }
  return entries.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

export function buildClassTeachingLogText(scenarios, taughtMap, className = '우리 반') {
  const safeClass = String(className || '').trim() || '우리 반';
  const entries = resolveTaughtEntries(scenarios, taughtMap);
  if (entries.length === 0) {
    return `[${safeClass} 마음잇기 사회정서·인성교육 수업 일지]\n아직 수업 완료로 표시한 상황이 없습니다.`;
  }
  const catSummary = {};
  for (const e of entries) catSummary[e.category] = (catSummary[e.category] || 0) + 1;
  const summaryLine = Object.entries(catSummary).map(([k, v]) => `${k} ${v}차시`).join(' · ');
  const lines = entries.map((e, i) => [
    `${i + 1}. [${e.date}] (${e.category} · #${e.emotion}) ${e.title}`,
    `   - 핵심 지도 내용: ‘나-전달법’ 기반 감정 인식 및 비폭력 갈등 해결 역할극 실습`,
    e.note ? `   - 학급 메모: ${e.note}` : '',
  ].filter(Boolean).join('\n'));

  return [
    `🏫 [${safeClass}] 마음잇기 AI 사회정서학습(SEL)·인성교육 수업 일지`,
    `• 작성일: ${formatDateYmd()} | 총 실시 차시: ${entries.length}개 상황 (${summaryLine})`,
    '========================================',
    ...lines,
    '',
    '※ 창의적 체험활동·도덕·인성교육 누가 기록 참고용 초안 (개인정보 미포함)',
  ].join('\n');
}

export function updateClassTaughtNote(scenarioId, note = '', date = new Date()) {
  if (!scenarioId) return { ok: false, map: loadClassTaughtMap() };
  if (isMemoryMode()) return { ok: false, reason: 'memory_mode', map: loadClassTaughtMap() };
  const map = loadClassTaughtMap();
  const formattedDate = typeof date === 'string' && date.trim() ? date.trim() : formatDateYmd(date);
  const prevDate = map[scenarioId]?.date || formattedDate;
  map[scenarioId] = {
    date: prevDate,
    note: String(note || '').trim().slice(0, 120),
  };
  const saved = saveClassTaughtMap(map);
  return { ok: true, map: saved };
}

function escapeCsvCell(value) {
  const raw = String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  // 엑셀 수식 인젝션 방어 (=, +, -, @ 시작 셀 앞 공백 부여)
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildClassTeachingLogCsv(scenarios, taughtMap, className = '우리 반') {
  const safeClass = String(className || '').trim() || '우리 반';
  const entries = resolveTaughtEntries(scenarios, taughtMap);
  const header = ['번호', '학급', '실시일', '영역', '감정', '수업 주제', '학급 메모'];
  const rows = entries.map((e, i) => [
    i + 1,
    safeClass,
    e.date,
    e.category,
    e.emotion,
    e.title,
    e.note || '완료',
  ]);
  const lines = [header, ...rows].map(cols => cols.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function buildClassTeachingLogPrintHtml(scenarios, taughtMap, className = '우리 반') {
  const safeClass = String(className || '').trim() || '우리 반';
  const entries = resolveTaughtEntries(scenarios, taughtMap);
  const rows = entries.length > 0
    ? entries.map((e, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(e.date)}</td>
        <td>${escapeHtml(e.category)}</td>
        <td><strong>${escapeHtml(e.title)}</strong><div class="log-sub">#${escapeHtml(e.emotion)} · 나-전달법 및 공감 역할극</div></td>
        <td>${escapeHtml(e.note || '완료 ✓')}</td>
      </tr>
    `).join('')
    : '<tr><td colspan="5" style="text-align:center;padding:18px;">아직 수업 완료로 체크한 상황이 없습니다.</td></tr>';

  return `
    <article class="class-log-print-page">
      <div class="class-log-frame">
        <div class="print-header">
          <div class="print-header-title">🏫 ${escapeHtml(safeClass)} · 사회정서학습(SEL) 수업 진도 일지</div>
          <div class="print-header-meta">
            <span>실시 현황: 총 ${entries.length}개 상황</span>
            <span>출력일: ${escapeHtml(formatDateYmd())}</span>
          </div>
        </div>
        <table class="class-log-table">
          <thead>
            <tr><th>No</th><th>실시일</th><th>영역</th><th>수업 주제 및 지도 내용</th><th>비고</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <footer class="poster-footer">
          <span>💖 마음잇기 AI · 학급 인성·창체 수업 기록</span>
          <span>담임·상담교사 확인: ______________ (인)</span>
        </footer>
      </div>
    </article>
  `;
}
