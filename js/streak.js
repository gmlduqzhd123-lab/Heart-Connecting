// 마음잇기 AI — 🔥 연속 마음 습관 '스트릭 & 최근 14일 스티커 달력' 모듈
import { STORAGE_KEYS } from './constants.js';
import { getStorage, setStorage, isMemoryMode } from './storage.js';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const KO_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export function toLocalIsoDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sanitizeActivityDates(raw) {
  if (!Array.isArray(raw)) return [];
  const valid = Array.from(new Set(
    raw.filter(s => typeof s === 'string' && ISO_DATE_RE.test(s)),
  )).sort();
  return valid.slice(-365);
}

export function loadActivityDates() {
  if (isMemoryMode()) return [];
  return sanitizeActivityDates(getStorage(STORAGE_KEYS.activityDates, []));
}

export function recordTodayActivity(date = new Date()) {
  const iso = toLocalIsoDate(date);
  if (isMemoryMode()) return { added: false, dates: [iso] };
  const current = loadActivityDates();
  if (current.includes(iso)) return { added: false, dates: current };
  const next = sanitizeActivityDates([...current, iso]);
  setStorage(STORAGE_KEYS.activityDates, next);
  return { added: true, dates: next };
}

function addDays(date, delta) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + delta);
  return d;
}

export function computeStreakSummary(datesInput, today = new Date()) {
  const dates = sanitizeActivityDates(datesInput);
  const dateSet = new Set(dates);
  const todayIso = toLocalIsoDate(today);
  const practicedToday = dateSet.has(todayIso);

  // 현재 연속일: 오늘 기록했으면 오늘부터 역산, 아직 오늘 전이면 어제부터 역산
  let current = 0;
  let cursor = practicedToday ? addDays(today, 0) : addDays(today, -1);
  while (dateSet.has(toLocalIsoDate(cursor))) {
    current += 1;
    cursor = addDays(cursor, -1);
  }

  // 최고 연속일 계산
  let best = 0;
  let run = 0;
  let prevTime = null;
  for (const iso of dates) {
    const [y, m, d] = iso.split('-').map(Number);
    const curTime = Date.UTC(y, m - 1, d);
    if (prevTime !== null && curTime - prevTime === 86400000) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > best) best = run;
    prevTime = curTime;
  }

  // 최근 14일 스티커 달력 (13일 전 ~ 오늘)
  const last14Days = [];
  for (let offset = -13; offset <= 0; offset++) {
    const dt = addDays(today, offset);
    const iso = toLocalIsoDate(dt);
    last14Days.push({
      iso,
      dayNum: dt.getDate(),
      weekday: KO_WEEKDAYS[dt.getDay()],
      done: dateSet.has(iso),
      isToday: offset === 0,
    });
  }

  let caption = '오늘 첫 연습을 마치면 마음 스티커가 붙어요 🌱';
  if (practicedToday && current >= 3) {
    caption = `🔥 ${current}일 연속 마음 연습 중! 꾸준한 습관이 정말 멋져요!`;
  } else if (practicedToday) {
    caption = `✨ 오늘 마음 연습 스티커 완료! 내일도 1분만 이어 가 볼까요?`;
  } else if (current >= 1) {
    caption = `🌱 어제까지 ${current}일 연속 기록 중! 오늘 1분 연습으로 이어 가요.`;
  } else if (dates.length > 0) {
    caption = `💛 지금까지 총 ${dates.length}일 연습했어요. 오늘 다시 가볍게 시작해 봐요!`;
  }

  return {
    current,
    best,
    totalDays: dates.length,
    practicedToday,
    last14Days,
    caption,
  };
}
