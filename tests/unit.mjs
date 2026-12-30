// 마음잇기 AI — 무의존 순수 단위 테스트 (Node 22 + assert/strict, <1초 실행)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 브라우저 localStorage 경량 모킹 (Node 순수 실행용)
const memStore = new Map();
globalThis.localStorage = {
  get length() { return memStore.size; },
  key(i) { return Array.from(memStore.keys())[i] ?? null; },
  getItem(k) { return memStore.has(String(k)) ? memStore.get(String(k)) : null; },
  setItem(k, v) { memStore.set(String(k), String(v)); },
  removeItem(k) { memStore.delete(String(k)); },
  clear() { memStore.clear(); },
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const scenariosData = JSON.parse(fs.readFileSync(path.join(rootDir, 'scenarios.json'), 'utf8'));
const scenarios = scenariosData.scenarios;

import { analyzeSpeechWarmth } from '../js/speech-coach.js';
import { buildBranchSimulation } from '../js/branch-sim.js';
import { createChallengeSession, getChallengeTitle, loadChallengeStats, recordChallengeResult } from '../js/challenge.js';
import { renderMindGarden, loadWeeklyMissionState, markWeeklyMissionDone } from '../js/garden.js';
import { SCHOOL_COURSES, resolveCourseScenarios, buildCourseLessonPlanText } from '../js/courses.js';
import { buildCustomPackPayload, importCustomPackJson } from '../js/custom-pack.js';
import { buildPairRoleplayState } from '../js/pair-roleplay.js';
import { renderQrSvg } from '../js/qr.js';
import { buildGrowthReportData, buildGrowthCertificateHtml } from '../js/growth-report.js';
import {
  DEFAULT_CLASS_PLEDGES,
  sanitizeClassPledge,
  loadClassPledge,
  saveClassPledge,
  buildClassPledgePosterHtml,
} from '../js/class-pledge.js';
import { buildBackupPayload, validateAndApplyBackup } from '../js/backup.js';
import {
  BREATHING_PHASES,
  getTotalBreathingSeconds,
  getBreathingSnapshot,
  startBreathingCycle,
} from '../js/breathing.js';
import {
  BOARD_POLL_MODES,
  createBoardPollState,
  voteBoardPoll,
  resetBoardPoll,
  getBoardPollSummary,
} from '../js/board-poll.js';
import { buildFamilyGuideHtml } from '../js/family-guide.js';
import {
  STUDIO_FEELING_CHIPS,
  STUDIO_QUICK_EXAMPLES,
  composeStudioMessage,
  analyzeStudioDraft,
  buildStudioReactionComparison,
  buildStudioPrintNoteHtml,
} from '../js/imessage-studio.js';
import {
  toLocalIsoDate,
  loadActivityDates,
  recordTodayActivity,
  computeStreakSummary,
} from '../js/streak.js';
import {
  loadClassTaughtMap,
  toggleClassTaught,
  updateClassTaughtNote,
  resolveTaughtEntries,
  buildClassTeachingLogText,
  buildClassTeachingLogCsv,
  buildClassTeachingLogPrintHtml,
} from '../js/class-log.js';
import { STORAGE_KEYS, TEACHER_CLASSROOM_KEYS, APOLOGY_REQUEST_CHIPS } from '../js/constants.js';
import { EMOTION_GUIDE_LIST, getEmotionGuide, getAllEmotionGuides } from '../js/emotion-guide.js';
import {
  setMemoryModeFlag,
  getStorage,
  setStorage,
  saveCustomScenarios,
  loadCustomScenarios,
  snapshotStudentProgressStorage,
  wipeStudentProgressStorage,
  hasAnyStudentProgressStorage,
} from '../js/storage.js';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
}

// 1. speech-coach.js
await test('speech-coach: 빈 문장은 36.5°C idle 상태', () => {
  const res = analyzeSpeechWarmth('');
  assert.equal(res.empty, true);
  assert.equal(res.temp, 36.5);
  assert.equal(res.level, 'idle');
  assert.equal(res.suggestedFix, '');
});

await test('speech-coach: 너-전달법(비난) 감지 → 22°C cold 및 1탭 다듬기 제안이 100°C perfect로 변환', () => {
  const harsh = analyzeSpeechWarmth('너 때문이야! 네가 맨날 내 말 끊잖아!', '서운함');
  assert.equal(harsh.level, 'cold');
  assert.equal(harsh.temp, 22.0);
  assert.ok(harsh.harshHits.length >= 1);
  assert.ok(harsh.suggestedFix.length > 10);

  const fixed = analyzeSpeechWarmth(harsh.suggestedFix, '서운함');
  assert.equal(fixed.level, 'perfect');
  assert.equal(fixed.temp, 100.0);
  assert.equal(fixed.harshHits.length, 0);
});

await test('speech-coach: 감정만(74°C) / 요청만(72°C) / 기본(50°C) / 감정+요청(100°C)', () => {
  assert.equal(analyzeSpeechWarmth('나는 정말 서운했어.').temp, 74.0);
  assert.equal(analyzeSpeechWarmth('다음에는 미리 물어봐 줬으면 좋겠어.').temp, 72.0);
  assert.equal(analyzeSpeechWarmth('방금 일이 있었어.').temp, 50.0);
  const perfect = analyzeSpeechWarmth('나는 정말 속상했어. 다음에는 끝까지 들어 줬으면 좋겠어.');
  assert.equal(perfect.level, 'perfect');
  assert.equal(perfect.temp, 100.0);
});

// 2. branch-sim.js
await test('branch-sim: 내 말 초안 없을 때 기본 3개 옵션, 있을 때 1번 옵션으로 동적 반응 삽입', () => {
  const sc = scenarios[0];
  const base = buildBranchSimulation(sc);
  assert.equal(base.hasUserDraft, false);
  assert.equal(base.turn1Options.length, 3);
  assert.equal(base.turn2Options.length, 2);

  const warmDraft = buildBranchSimulation(sc, '나는 서운했어. 다음엔 끝까지 들어 줬으면 좋겠어.');
  assert.equal(warmDraft.hasUserDraft, true);
  assert.equal(warmDraft.turn1Options.length, 4);
  assert.equal(warmDraft.turn1Options[0].id, 'user_custom');
  assert.equal(warmDraft.turn1Options[0].advances, true);
  assert.equal(warmDraft.turn1Options[0].tone, 'warm');

  const harshDraft = buildBranchSimulation(sc, '너 때문이야! 진짜 짜증 나!');
  assert.equal(harshDraft.hasUserDraft, true);
  assert.equal(harshDraft.turn1Options[0].id, 'user_custom');
  assert.equal(harshDraft.turn1Options[0].advances, false);
  assert.equal(harshDraft.turn1Options[0].tone, 'harsh');
});

// 3. challenge.js
await test('challenge: 전체 및 특정 영역 필터(온라인·디지털 / 가정·방과 후) 5문제 생성 및 기록 저장', () => {
  localStorage.clear();
  const allSess = createChallengeSession(scenarios, 5, 'all');
  assert.equal(allSess.questions.length, 5);
  assert.equal(allSess.index, 0);

  const digSess = createChallengeSession(scenarios, 5, '온라인·디지털');
  assert.equal(digSess.questions.length, 5);
  assert.ok(digSess.questions.every(q => q.scenario.category === '온라인·디지털'));

  const homeSess = createChallengeSession(scenarios, 5, '가정·방과 후');
  assert.equal(homeSess.questions.length, 5);
  assert.ok(homeSess.questions.every(q => q.scenario.category === '가정·방과 후'));

  assert.equal(getChallengeTitle(5, 5).icon, '👑');
  assert.equal(getChallengeTitle(3, 5).icon, '🌱');

  const s1 = recordChallengeResult(4, 3);
  assert.equal(s1.plays, 1);
  assert.equal(s1.bestScore, 4);
  assert.equal(s1.bestCombo, 3);
  const s2 = recordChallengeResult(5, 5);
  assert.equal(s2.plays, 2);
  assert.equal(s2.bestScore, 5);
  assert.equal(loadChallengeStats().bestCombo, 5);
});

// 4. garden.js
await test('garden: 8개 영역 마음 정원 SVG · 다음 미개화 영역 코칭 · 주간 미션 멱등 완료 처리', () => {
  localStorage.clear();
  assert.equal(scenarios.length, 160);
  const emptyGarden = renderMindGarden(scenarios, [], []);
  assert.equal(emptyGarden.bloomCount, 0);
  assert.equal(emptyGarden.allBloomed, false);
  assert.ok(emptyGarden.nextUnbloomedCat);
  assert.ok(emptyGarden.svg.includes('<svg'));

  const onePerCat = [];
  const seenCats = new Set();
  for (const s of scenarios) {
    if (!seenCats.has(s.category)) {
      seenCats.add(s.category);
      onePerCat.push(s.id);
    }
  }
  const fullGarden = renderMindGarden(scenarios, onePerCat, onePerCat);
  assert.equal(fullGarden.bloomCount, 8);
  assert.equal(fullGarden.allBloomed, true);
  assert.equal(fullGarden.nextUnbloomedCat, null);
  assert.ok(fullGarden.caption.includes('무지개'));

  const m0 = loadWeeklyMissionState();
  assert.equal(m0.missions.length, 3);
  assert.equal(m0.done.length, 0);
  const targetMissionId = m0.missions[0].id;
  const r1 = markWeeklyMissionDone(targetMissionId);
  assert.equal(r1.newlyCompleted, true);
  assert.equal(loadWeeklyMissionState().done.length, 1);
  const r2 = markWeeklyMissionDone(targetMissionId);
  assert.equal(r2.newlyCompleted, false);
  assert.equal(loadWeeklyMissionState().done.length, 1);
});

// 5. courses.js
await test('courses: 학사 일정별 7개 꾸러미(가정·방과 후 포함) 모두 4개 유효 시나리오 연결 및 지도안 생성', () => {
  assert.equal(SCHOOL_COURSES.length, 7);
  assert.ok(SCHOOL_COURSES.some(c => c.id === 'home_harmony'));
  for (const c of SCHOOL_COURSES) {
    const { course, items } = resolveCourseScenarios(c.id, scenarios);
    assert.equal(course.id, c.id);
    assert.equal(items.length, 4, `${c.id} 코스는 4개 시나리오를 포함해야 함`);
    const plan = buildCourseLessonPlanText(course, items);
    assert.ok(plan.includes(course.title));
    assert.ok(plan.includes(items[0].title));
  }
});

// 6. custom-pack.js
await test('custom-pack: JSON 꾸러미 내보내기 · 안전 병합 · 중복 스킵 · 오류 거부', () => {
  const sample = [{
    id: 'custom_101',
    isCustom: true,
    category: '놀이터',
    title: '피구 선 밟기 규칙 다툼',
    situation: '피구 경기에서 금을 밟았는지 의견이 달라 다툼이 생겼어.',
    compare: { harsh: '너 반칙했잖아!', kind: '판정이 애매해서 속상했어. 다시 정하자.' },
    teaching: { emotion: '억울함', grade: '4~6학년', recommended: false, tip: '' },
    scripts: [],
    empathy_examples: [],
    questions: ['서로 기분 상하지 않는 규칙은?'],
  }];
  const payload = buildCustomPackPayload(sample, '5학년 테스트 꾸러미');
  assert.equal(payload.app, 'heart-connecting-pack');
  assert.equal(payload.scenarios.length, 1);

  const imported = importCustomPackJson(JSON.stringify(payload), []);
  assert.equal(imported.ok, true);
  assert.equal(imported.addedCount, 1);

  const dup = importCustomPackJson(JSON.stringify(payload), imported.merged);
  assert.equal(dup.ok, true);
  assert.equal(dup.addedCount, 0);
  assert.equal(dup.skippedCount, 1);

  const bad = importCustomPackJson('{invalid json', []);
  assert.equal(bad.ok, false);
});

// 7. pair-roleplay.js
await test('pair-roleplay: 2인 역할극 턴 구성 및 역할 맞바꾸기', () => {
  const sc = scenarios[0];
  const normal = buildPairRoleplayState(sc, false);
  const swapped = buildPairRoleplayState(sc, true);
  assert.ok(normal.turns.length >= 2);
  assert.equal(normal.roleA.role, swapped.roleB.role);
  assert.equal(normal.roleB.role, swapped.roleA.role);
});

// 8. qr.js
await test('qr: 짧은 URL 및 긴 #custom 공유 URL 오프라인 SVG 생성', () => {
  const svgShort = renderQrSvg('https://gmlduqzhd123-lab.github.io/Heart-Connecting/#scenario=conflict_0001');
  assert.ok(svgShort.startsWith('<svg') && svgShort.includes('<path'));
  const svgLong = renderQrSvg('https://gmlduqzhd123-lab.github.io/Heart-Connecting/#custom=' + 'A'.repeat(280));
  assert.ok(svgLong.startsWith('<svg') && svgLong.includes('<path'));
});

// 9. growth-report.js
await test('growth-report: 8개 영역 집계 · 배지 힌트 · A4 수료증 HTML 생성(XSS 이스케이프 포함)', () => {
  const report = buildGrowthReportData({
    scenarios,
    opened: [scenarios[0].id, scenarios[20].id],
    completed: [scenarios[0].id],
    reflectionIds: [scenarios[0].id],
    moodShiftMap: { [scenarios[0].id]: { before: '서운해', after: 'courage', label: '말할 용기가 생겼어요', date: '2026.12.25' } },
    challengeStats: { plays: 2, bestScore: 5, bestCombo: 5 },
    unlockedBadges: ['first_step', 'reflector'],
  });
  assert.equal(report.categories.length, 8);
  assert.equal(report.totalCategories, 8);
  assert.equal(report.completedCount, 1);
  assert.equal(report.bloomedCategories, 1);
  assert.equal(report.moodCounts.courage, 1);
  assert.equal(report.unlockedCount, 2);
  assert.ok(report.badges.every(b => typeof b.hint === 'string' && b.hint.length > 0));

  const html = buildGrowthCertificateHtml(report, '<script>alert(1)</script>김마음');
  assert.ok(html.includes('cert-print-page'));
  assert.ok(html.includes('8개 영역별'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;김마음'));
});

// 10. class-pledge.js & backup.js
await test('class-pledge & backup: 약속판 저장/정규화/XSS 방어 및 JSON 백업/복원 연동', () => {
  localStorage.clear();
  const def = sanitizeClassPledge(null);
  assert.equal(def.className, '우리 반');
  assert.equal(def.pledges.length, DEFAULT_CLASS_PLEDGES.length);

  const saved = saveClassPledge({
    className: '5학년 3반',
    pledges: ['약속 1', '약속 2', '약속 3', '약속 4', '약속 5', '초과 6'],
  });
  assert.equal(saved.pledges.length, 5);
  assert.equal(loadClassPledge().className, '5학년 3반');

  const posterHtml = buildClassPledgePosterHtml({ className: '<b>5-3</b>', pledges: ['서로 존중해요'] });
  assert.ok(posterHtml.includes('pledge-print-page'));
  assert.ok(!posterHtml.includes('<b>5-3</b>'));

  const backup = buildBackupPayload(new Set(scenarios.map(s => s.id)));
  assert.equal(backup.data.classPledge.className, '5학년 3반');

  localStorage.clear();
  const restore = validateAndApplyBackup(JSON.stringify(backup), new Set(scenarios.map(s => s.id)));
  assert.equal(restore.ok, true);
  assert.equal(loadClassPledge().className, '5학년 3반');
});

// 11. breathing.js
await test('breathing: 4-2-4 10초 호흡 스냅샷 전환 및 비동기 타이머 완주', async () => {
  assert.equal(BREATHING_PHASES.length, 3);
  assert.equal(getTotalBreathingSeconds(), 10);
  assert.equal(getBreathingSnapshot(0).phaseId, 'inhale');
  assert.equal(getBreathingSnapshot(4).phaseId, 'hold');
  assert.equal(getBreathingSnapshot(6).phaseId, 'exhale');
  assert.equal(getBreathingSnapshot(10).done, true);

  const ticks = [];
  await new Promise((resolve) => {
    startBreathingCycle({
      stepMs: 10,
      onTick: (snap) => ticks.push(snap.phaseId),
      onDone: () => resolve(),
    });
  });
  assert.ok(ticks.includes('inhale') && ticks.includes('hold') && ticks.includes('exhale'));
  assert.equal(ticks[ticks.length - 1], 'done');
});

// 12. board-poll.js
await test('board-poll: 비교/기분 모드 투표 집계, 경계값 클램핑, 초기화', () => {
  assert.ok(BOARD_POLL_MODES.compare && BOARD_POLL_MODES.emotion);
  let state = createBoardPollState('compare');
  state = voteBoardPoll(state, 'kind', 5);
  state = voteBoardPoll(state, 'harsh', 1);
  const sum = getBoardPollSummary(state);
  assert.equal(sum.total, 6);
  const kindRow = sum.rows.find(r => r.id === 'kind');
  assert.equal(kindRow.count, 5);
  assert.equal(kindRow.pct, 83);

  state = voteBoardPoll(state, 'kind', 9999);
  assert.equal(state.counts.kind, 999);

  const reset = resetBoardPoll(state);
  assert.equal(getBoardPollSummary(reset).total, 0);

  const emo = createBoardPollState('emotion');
  assert.equal(getBoardPollSummary(emo).rows.length, 4);
});

// 13. family-guide.js
await test('family-guide: A4 1페이지 가정 연계 대화 가이드 HTML · QR SVG · XSS 방어', () => {
  const html = buildFamilyGuideHtml({
    appUrl: 'https://gmlduqzhd123-lab.github.io/Heart-Connecting/',
    schoolLabel: '<img src=x onerror=alert(1)>5학년 1반',
    teacherNote: '집에서도 함께 대화해 보세요 <script>bad()</script>',
  });
  assert.ok(html.includes('family-print-page'));
  assert.ok(html.includes('scenario-qr-svg'));
  assert.ok(html.includes('마음잇기 AI 가정 연계 QR 코드'));
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('<script>bad()</script>'));
});

// 14. imessage-studio.js (v12 B1)
await test('imessage-studio: 4종 예시 · 나-전달법 조합 · 온도계 분석 · A4 화해 쪽지 XSS 방어', () => {
  assert.equal(STUDIO_FEELING_CHIPS.length, 6);
  assert.equal(STUDIO_QUICK_EXAMPLES.length, 4);

  const msg = composeStudioMessage({
    fact: '내가 아끼는 연필을 허락 없이 가져갔을 때',
    feeling: '속상했어',
    request: '다음에는 먼저 물어보고 써 줬으면 좋겠어',
  });
  assert.ok(msg.includes('속상했어') && msg.includes('물어보고') && !msg.includes('다음에는 다음에는'));

  const warm = analyzeStudioDraft({
    rawDraft: '야 너 왜 맨날 내 거 맘대로 가져가!',
    fact: '내 물건을 허락 없이 가져갔을 때',
    feeling: '속상했어',
    request: '먼저 물어보고 빌려 갔으면 좋겠어',
  });
  assert.equal(warm.coach.level, 'perfect');
  assert.ok(warm.rawCoach.harshHits.length >= 1);

  const printHtml = buildStudioPrintNoteHtml({
    recipient: '<script>x</script>동생에게',
    message: msg,
    feeling: '속상했어',
  });
  assert.ok(printHtml.includes('studio-print-page'));
  assert.ok(!printHtml.includes('<script>x</script>'));
  assert.ok(printHtml.includes('&lt;script&gt;x&lt;/script&gt;동생에게'));
});

// 15. streak.js (v12 B2)
await test('streak: 최근 14일 스티커 달력 · 연속일 계산 · 오늘 기록 멱등성', () => {
  localStorage.clear();
  const baseDate = new Date(2026, 11, 26); // 2026-12-26
  assert.equal(toLocalIsoDate(baseDate), '2026-12-26');

  const r1 = recordTodayActivity(baseDate);
  assert.equal(r1.added, true);
  const r2 = recordTodayActivity(baseDate);
  assert.equal(r2.added, false);
  assert.equal(loadActivityDates().length, 1);

  const summary3 = computeStreakSummary(['2026-12-24', '2026-12-25', '2026-12-26'], baseDate);
  assert.equal(summary3.current, 3);
  assert.equal(summary3.best, 3);
  assert.equal(summary3.practicedToday, true);
  assert.equal(summary3.last14Days.length, 14);
  assert.equal(summary3.last14Days[13].isToday, true);
  assert.equal(summary3.last14Days[13].done, true);

  const resumed = computeStreakSummary(['2026-12-20', '2026-12-21'], baseDate);
  assert.equal(resumed.current, 0);
  assert.equal(resumed.best, 2);
  assert.ok(resumed.caption.includes('총 2일'));
});

// 16. class-log.js & backup.js v12 round-trip (v12 B3)
await test('class-log & backup v12: 수업 체크 토글 · 창체 일지 텍스트/A4 HTML · activityDates/classTaught 백업 복원', () => {
  localStorage.clear();
  const t1 = toggleClassTaught('conflict_0701', '가정 대화 모둠 활동');
  assert.equal(t1.taught, true);
  assert.ok(loadClassTaughtMap().conflict_0701);

  const entries = resolveTaughtEntries(scenarios, loadClassTaughtMap());
  assert.equal(entries.length, 1);
  assert.equal(entries[0].category, '가정·방과 후');

  const logText = buildClassTeachingLogText(scenarios, loadClassTaughtMap(), '5학년 2반');
  assert.ok(logText.includes('5학년 2반') && logText.includes(entries[0].title));

  const logHtml = buildClassTeachingLogPrintHtml(scenarios, loadClassTaughtMap(), '<b>5-2</b>');
  assert.ok(logHtml.includes('class-log-print-page'));
  assert.ok(!logHtml.includes('<b>5-2</b>'));

  recordTodayActivity(new Date(2026, 11, 26));
  const validIds = new Set(scenarios.map(s => s.id));
  const backup = buildBackupPayload({ validIds });
  assert.ok(backup.data.activityDates.includes('2026-12-26'));
  assert.ok(backup.data.classTaught.conflict_0701);

  localStorage.clear();
  const restored = validateAndApplyBackup(JSON.stringify(backup), validIds);
  assert.equal(restored.ok, true);
  assert.ok(loadActivityDates().includes('2026-12-26'));
  assert.ok(loadClassTaughtMap().conflict_0701);

  const t2 = toggleClassTaught('conflict_0701');
  assert.equal(t2.taught, false);
  assert.equal(Object.keys(loadClassTaughtMap()).length, 0);
});

// 17. storage.js 공용 기기 학생 전환·교사 자료 보존 분리
await test('storage: 학생 기록만 삭제(교사 상황·수업 체크·학급 약속 보존) 및 공용 기기 읽기 전용 보호', () => {
  localStorage.clear();
  setMemoryModeFlag(false);

  // 기기 설정 + 교사·학급 공용 자산 + 학생 개인 기록 혼합 적재
  setStorage(STORAGE_KEYS.settings, { memoryMode: false, themeIndex: 0 });
  localStorage.setItem(STORAGE_KEYS.migrated, '1');
  saveCustomScenarios([{
    id: 'custom_keep_1',
    category: '친구 관계',
    emotion: '서운함',
    title: '우리 반 교사 제작 상황',
    situation: '선생님이 수업용으로 미리 만들어 둔 우리 반 갈등 상황입니다.',
  }]);
  toggleClassTaught('conflict_0001', '1교시 도덕 수업');
  saveClassPledge({ className: '5학년 3반', pledges: ['서로 끝까지 들어요.', '고운 말로 전해요.'] });

  setStorage(STORAGE_KEYS.opened, ['conflict_0001']);
  setStorage(STORAGE_KEYS.completed, ['conflict_0001']);
  setStorage(STORAGE_KEYS.favorites, ['conflict_0001']);
  localStorage.setItem('hc_reflection_conflict_0001', '학생 A의 비밀 성찰');
  localStorage.setItem('hc_steps_conflict_0001', JSON.stringify({ 1: '서운했어' }));
  recordTodayActivity(new Date(2026, 11, 26));

  assert.equal(hasAnyStudentProgressStorage(), true);
  const studentSnap = snapshotStudentProgressStorage();
  for (const teacherKey of TEACHER_CLASSROOM_KEYS) {
    assert.equal(Object.prototype.hasOwnProperty.call(studentSnap, teacherKey), false);
  }
  assert.ok(studentSnap[STORAGE_KEYS.opened]);
  assert.ok(studentSnap['hc_reflection_conflict_0001']);

  // 학생 기록만 삭제 시 교사 자료 3종과 기기 설정은 100% 유지되어야 함
  wipeStudentProgressStorage();
  assert.equal(hasAnyStudentProgressStorage(), false);
  assert.equal(localStorage.getItem(STORAGE_KEYS.opened), null);
  assert.equal(localStorage.getItem('hc_reflection_conflict_0001'), null);
  assert.equal(localStorage.getItem(STORAGE_KEYS.activityDates), null);
  assert.equal(loadCustomScenarios().length, 1);
  assert.equal(loadCustomScenarios()[0].title, '우리 반 교사 제작 상황');
  assert.ok(loadClassTaughtMap().conflict_0001);
  assert.equal(loadClassPledge().className, '5학년 3반');
  assert.ok(localStorage.getItem(STORAGE_KEYS.settings));

  // 공용 기기(기록 안 함) 모드: 학생 쓰기 차단, 교사 자료는 읽기 전용 유지·수정 차단
  setMemoryModeFlag(true);
  try {
    assert.equal(setStorage(STORAGE_KEYS.opened, ['conflict_0002']), false);
    assert.deepEqual(getStorage(STORAGE_KEYS.opened, []), []);
    assert.equal(loadCustomScenarios().length, 1);
    assert.ok(loadClassTaughtMap().conflict_0001);
    assert.equal(loadClassPledge().className, '5학년 3반');
    assert.equal(saveCustomScenarios([]), false);
    saveClassPledge({ className: '변조 시도', pledges: ['변조'] });
    assert.equal(loadClassPledge().className, '5학년 3반');
  } finally {
    setMemoryModeFlag(false);
  }
});

// 18. emotion-guide.js 오프라인 10가지 감정 돋보기 데이터 완결성
await test('emotion-guide: 10가지 핵심 감정 완결성 · 몸 신호 · 10초 팁 · 나-전달법 첫 마디', () => {
  const all = getAllEmotionGuides();
  assert.equal(all.length, 10);
  assert.equal(EMOTION_GUIDE_LIST.length, 10);
  const scenarioEmotions = [...new Set(scenarios.map(s => s.teaching?.emotion).filter(Boolean))].sort();
  const actual = all.map(g => g.emotion).slice().sort();
  assert.deepEqual(actual, scenarioEmotions);
  for (const g of all) {
    assert.ok(g.icon && g.summary.length >= 10);
    assert.ok(g.bodySignal.length >= 10 && g.calmTip.length >= 10 && g.starterPhrase.length >= 10);
    assert.ok(Array.isArray(g.sampleWords) && g.sampleWords.length >= 3);
    assert.equal(getEmotionGuide(g.emotion).emotion, g.emotion);
  }
  // 미등록 감정 키 폴백
  assert.equal(getEmotionGuide('알수없음').emotion, EMOTION_GUIDE_LIST[0].emotion);
});

// 19. class-log.js 1줄 관찰 메모 편집 · 공용 기기 읽기 전용 · UTF-8 BOM CSV & 수식 인젝션 방어
await test('class-log v14: 1줄 메모 저장/공용 기기 차단 · UTF-8 BOM CSV 수식 방어', () => {
  localStorage.clear();
  setMemoryModeFlag(false);

  const r1 = updateClassTaughtNote('conflict_0001', '  =CMD("evil"), "따뜻한" 발언 많음  ', '2026.12.30');
  assert.equal(r1.ok, true);
  const map = loadClassTaughtMap();
  assert.equal(map.conflict_0001.date, '2026.12.30');
  assert.equal(map.conflict_0001.note, '=CMD("evil"), "따뜻한" 발언 많음');

  const csv = buildClassTeachingLogCsv(scenarios, map, '+5학년 2반');
  assert.ok(csv.startsWith('\uFEFF'), 'UTF-8 BOM 포함');
  assert.ok(csv.includes('"번호","학급","실시일","영역","감정","수업 주제","학급 메모"'));
  assert.ok(csv.includes('"\'+5학년 2반"'), '선행 + 기호 엑셀 수식 인젝션 무력화');
  assert.ok(csv.includes('"\'=CMD(""evil""), ""따뜻한"" 발언 많음"'), '선행 = 기호 무력화 및 RFC-4180 따옴표 이스케이프');

  // 공용 기기 모드에서는 메모 수정 차단
  setMemoryModeFlag(true);
  try {
    const blocked = updateClassTaughtNote('conflict_0001', '덮어쓰기 시도');
    assert.equal(blocked.ok, false);
    assert.equal(loadClassTaughtMap().conflict_0001.note, '=CMD("evil"), "따뜻한" 발언 많음');
  } finally {
    setMemoryModeFlag(false);
  }
});

// 20. imessage-studio.js 상대 예상 반응 비교 & constants.js 사과 요청 칩
await test('imessage-studio & constants v14: 상대 예상 반응 비교 · 사과 요청 칩 6종', () => {
  assert.equal(buildStudioReactionComparison({ recipient: '친구에게', rawDraft: '', composed: '' }), null);
  assert.equal(buildStudioReactionComparison({ recipient: '친구에게', rawDraft: '짜증 나!', composed: '' }), null);

  const cmp = buildStudioReactionComparison({
    recipient: '동생에게',
    rawDraft: '너 왜 맨날 내 물건 허락 없이 써! 진짜 짜증 나!',
    composed: '허락 없이 내 필통을 가져갔을 때 속상했어. 앞으로는 먼저 물어보고 빌려주면 좋겠어.',
    feeling: '속상했어',
  });
  assert.ok(cmp);
  assert.ok(cmp.harshCard.feeling.includes('동생'));
  assert.ok(cmp.warmCard.feeling.includes('동생'));
  assert.ok(cmp.harshCard.reply.length >= 10 && cmp.warmCard.reply.length >= 10);
  assert.ok(cmp.harshCard.badge.length >= 4 && cmp.warmCard.badge.length >= 4);

  assert.equal(APOLOGY_REQUEST_CHIPS.length, 6);
  assert.ok(APOLOGY_REQUEST_CHIPS.every(c => c.label && c.text && c.text.length >= 8));
});

console.log(`순수 단위 테스트 통과: ${passed}/${passed}개 항목 정상`);
