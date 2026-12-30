// 마음잇기 AI 종합 E2E 회귀 테스트 (핵심 5개 작업 · 경계값 · 실패 복구 · 공용 태블릿 전환 · JSON 백업/복원 · 반응형/회전)
// 사용: SMOKE_URL=http://localhost:8080/Heart-Connecting/ node tests/e2e-regression.mjs
import { chromium } from 'playwright';

const url = process.env.SMOKE_URL;
if (!url) throw new Error('SMOKE_URL 이 필요합니다 (예: http://localhost:8080/Heart-Connecting/)');

const browser = await chromium.launch();
const failures = [];

function check(cond, label) {
  if (!cond) failures.push(label);
}

async function runSuite() {
  // 1. 핵심 작업 1~5 + 경계값 + 중복 클릭 + 실행취소 + JSON 백업/복원 + 학생 전환
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('dialog', async d => {
    failures.push(`예기치 않은 alert/dialog 발생: ${d.message()}`);
    await d.dismiss();
  });

  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('#garden-cover:not(.hidden)', { timeout: 8000 });

  // v15 포근한 마음 정원 메인 커버 E2E (조약돌 반응 → 감정 필터 진입 → 로고 복귀 → 다음부터 바로 열기 영속성)
  const coverInit = await page.evaluate(() => ({
    coverVisible: !document.getElementById('garden-cover')?.classList.contains('hidden'),
    introHidden: Boolean(document.getElementById('intro')?.classList.contains('hidden')),
    inCoverBody: document.body.classList.contains('in-cover'),
  }));
  check(coverInit.coverVisible && coverInit.introHidden && coverInit.inCoverBody, 'v15 첫 방문 시 포근한 마음 정원 메인 커버 노출 및 본 화면 대기');

  await page.click('.cover-pebble[data-cover-pebble="angry"]');
  const pebbleReact = await page.evaluate(() => ({
    whisper: document.getElementById('cover-whisper')?.textContent || '',
    heartFill: document.getElementById('cover-flower-heart')?.getAttribute('fill') || '',
    enterText: document.getElementById('cover-enter-btn')?.textContent || '',
    pressed: document.querySelector('.cover-pebble[data-cover-pebble="angry"]')?.getAttribute('aria-pressed'),
  }));
  check(
    pebbleReact.whisper.includes('10초') && pebbleReact.heartFill === '#F29568' && pebbleReact.enterText.includes('#화남') && pebbleReact.pressed === 'true',
    'v15 커버 감정 조약돌 클릭 시 도자기 캐릭터 표정·하트색·속삭임·진입 버튼 실시간 반응'
  );

  await page.click('#cover-enter-btn');
  await page.waitForSelector('#scenario-list .scenario-item', { timeout: 8000 });
  const afterCoverEnter = await page.evaluate(() => ({
    coverHidden: Boolean(document.getElementById('garden-cover')?.classList.contains('hidden')),
    introVisible: !document.getElementById('intro')?.classList.contains('hidden'),
    emotionPill: document.getElementById('active-emotion-pill')?.textContent || '',
  }));
  check(
    afterCoverEnter.coverHidden && afterCoverEnter.introVisible && afterCoverEnter.emotionPill.includes('화남'),
    'v15 커버 조약돌 선택 후 정원 문 열기 시 #화남 감정 필터 적용 본 화면 진입'
  );
  // 감정 필터 초기화 후 상단 로고 클릭 → 커버 복귀 → '다음부터 바로 연습실로 열기' 영속성 검증
  const resetBtn = page.locator('#progress-reset-btn');
  if (await resetBtn.isVisible().catch(() => false)) await resetBtn.click();
  await page.click('#header-home-title');
  await page.waitForSelector('#garden-cover:not(.hidden)');
  await page.check('#cover-skip-checkbox');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#scenario-list .scenario-item', { timeout: 8000 });
  const skipPersistOk = await page.evaluate(() => (
    Boolean(document.getElementById('garden-cover')?.classList.contains('hidden'))
    && !document.getElementById('intro')?.classList.contains('hidden')
    && JSON.parse(localStorage.getItem('hc_settings') || '{}').skipCover === true
  ));
  check(skipPersistOk, 'v15 상단 로고로 커버 복귀 및 다음부터 바로 연습실로 열기 체크 영속성 유지');

  // 초기 웰컴 카드 노출 (첫 방문자)
  check(await page.isVisible('#welcome-card'), '첫 방문 시 웰컴 카드가 보여야 함');
  check(await page.isHidden('#returning-overview'), '첫 방문 시 재방문 대시보드는 숨겨져야 함');

  // 스크롤 후 진입 → 뒤로 가기 시 스크롤 복원 확인 (뷰포트 안쪽 카드 클릭으로 클릭 전 자동 스크롤 간섭 차단)
  await page.evaluate(() => window.scrollTo({ top: 520, behavior: 'auto' }));
  await page.waitForTimeout(120);
  const inViewIdx = await page.evaluate(() => {
    const items = [...document.querySelectorAll('#scenario-list .scenario-item')];
    const idx = items.findIndex(el => {
      const r = el.getBoundingClientRect();
      return r.top >= 40 && r.bottom <= window.innerHeight - 40;
    });
    return idx >= 0 ? idx : 0;
  });
  const beforeScroll = await page.evaluate(() => window.scrollY);
  check(beforeScroll >= 400, `스크롤 이동 확인 (${beforeScroll})`);

  await page.locator('#scenario-list .scenario-item').nth(inViewIdx).click();
  await page.waitForSelector('#practice:not(.hidden)');
  await page.click('#back-btn');
  await page.waitForSelector('#intro:not(.hidden)');
  await page.waitForTimeout(150);
  const restoredScroll = await page.evaluate(() => window.scrollY);
  check(Math.abs(restoredScroll - beforeScroll) < 120, `목록 복귀 시 스크롤 위치 유지 (전:${beforeScroll}, 후:${restoredScroll})`);

  // 검색(디바운스) + 정렬 + 필터 없음 상태 초기화
  await page.fill('#search-input', '단톡방');
  await page.waitForTimeout(200);
  const searchCount = await page.locator('#scenario-list .scenario-item').count();
  check(searchCount >= 1, `단톡방 검색 결과 존재 (${searchCount})`);

  await page.fill('#search-input', '절대존재하지않는검색어XYZ999');
  await page.waitForTimeout(200);
  check(await page.isVisible('[data-action="reset-filters"]'), '빈 검색 결과 시 조건 초기화 버튼 노출');
  await page.click('[data-action="reset-filters"]');
  await page.waitForTimeout(120);
  const resetCount = await page.locator('#scenario-list .scenario-item').count();
  check(resetCount === 12, `필터 초기화 후 기본 12개 렌더링 (${resetCount})`);

  // 정렬: 가나다순 확인
  await page.selectOption('#sort-select', 'title');
  const titles = await page.locator('#scenario-list .item-title').allTextContents();
  const sortedCopy = [...titles].sort((a, b) => a.localeCompare(b, 'ko'));
  check(JSON.stringify(titles) === JSON.stringify(sortedCopy), '가나다순 정렬 일치');
  await page.selectOption('#sort-select', 'recommended');

  // 4단계 위저드: Step 1 기분 체크인 → Step 2 힌트·오답·재도전·정답 → Step 3 조립+직접입력+중복방지 → Step 4 역할교대+성찰+완료
  await page.click('#scenario-list .scenario-item');
  await page.waitForSelector('#practice:not(.hidden)');
  await page.click('.checkin-chip');
  check(await page.isVisible('#checkin-feedback'), 'Step 1 기분 체크인 피드백 노출');

  await page.click('[data-wiz-go="2"]');
  await page.click('#quiz-hint-btn');
  check(await page.isVisible('#quiz-hint-box'), 'Step 2 퀴즈 힌트 토글 표시');
  await page.click('.quiz-choice-btn[data-choice="harsh"]');
  check(await page.isVisible('#quiz-retry-btn'), '오답 선택 시 다시 풀어 보기 버튼 노출');
  await page.click('#quiz-retry-btn');
  check(await page.isHidden('#quiz-feedback'), '다시 풀어 보기 클릭 시 피드백 초기화');
  await page.click('.quiz-choice-btn[data-choice="kind"]');
  check(await page.isVisible('#compare-static-area'), '정답 선택 시 말 한마디 비교 카드 공개');

  await page.click('[data-wiz-go="3"]');
  await page.click('[data-asm-request]');
  check(await page.isVisible('#assembler-preview'), 'Step 3 문장 조립 미리보기 노출');

  // 중복 옮기기 방지 테스트
  await page.click('#apply-to-reflection-btn');
  await page.waitForTimeout(100);
  const refAfterFirst = await page.inputValue('#reflection');
  await page.click('.wiz-step-btn[data-wiz-target="3"]');
  await page.click('#apply-to-reflection-btn');
  await page.waitForTimeout(100);
  const refAfterSecond = await page.inputValue('#reflection');
  check(refAfterFirst === refAfterSecond && refAfterFirst.length > 0, '성찰에 옮기기 연속 클릭 시 중복 추가 방지');

  // 역할 교대 연속 클릭 시 swappedCount 1회만 증가 검증
  await page.click('#swap-role-btn');
  await page.click('#swap-role-btn');
  await page.click('#swap-role-btn');
  const swappedCount = await page.evaluate(() => JSON.parse(localStorage.getItem('hc_swapped_count') || '0'));
  check(swappedCount === 1, `동일 시나리오 역할 교대 중복 카운트 방지 (실제:${swappedCount})`);

  // XSS 경계값 + 공백만 입력 + 최대 길이(2000자) 초과 검증
  const xssText = '<script>window.__xss=1</script><img src=x onerror="window.__xss=2"> 테스트 성찰';
  await page.fill('#reflection', xssText);
  await page.click('#save-reflection');
  await page.waitForTimeout(150);
  const xssRan = await page.evaluate(() => Boolean(window.__xss));
  check(!xssRan, 'XSS 특수문자 입력 시 스크립트 미실행');

  const overText = '가'.repeat(2300);
  await page.evaluate(t => {
    const el = document.getElementById('reflection');
    el.value = t;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, overText);
  await page.waitForTimeout(500);
  const clampedLen = await page.evaluate(() => document.getElementById('reflection').value.length);
  check(clampedLen === 2000, `성찰 입력 2000자 상한 적용 (실제:${clampedLen})`);

  // 정상 성찰 저장 + 즐겨찾기 + 완료 카드
  await page.fill('#reflection', '친구 입장을 먼저 물어보고 내 마음을 차분히 말할래요.');
  await page.click('#fav-btn');
  await page.click('#finish-practice-btn');
  check(await page.isVisible('#practice-complete-card'), '연습 완료 카드 노출');

  // 새로고침 후 복원 검증
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#practice:not(.hidden)');
  const restoredRef = await page.inputValue('#reflection');
  check(restoredRef.includes('친구 입장을 먼저'), '새로고침 후 성찰 자동 복원');

  // JSON 백업 생성 & 손상/타앱/미래버전 거부 + 기존 데이터 보존 + 정상 복원 검증
  const backupResult = await page.evaluate(() => {
    const validBackup = JSON.stringify(buildBackupPayload());
    const beforeOpened = localStorage.getItem('hc_opened');

    const r1 = importBackupJson('{깨진 JSON');
    const r2 = importBackupJson(JSON.stringify({ app: 'other-app', schemaVersion: 1, data: {} }));
    const r3 = importBackupJson(JSON.stringify({ app: 'heart-connecting', schemaVersion: 99, data: {} }));
    const afterBadOpened = localStorage.getItem('hc_opened');

    // 유효 백업에 중복/알 수 없는 ID 섞어서 복원 테스트
    const parsed = JSON.parse(validBackup);
    parsed.data.opened = [...parsed.data.opened, ...parsed.data.opened, 'unknown_9999'];
    const r4 = importBackupJson(JSON.stringify(parsed));
    const afterGoodOpened = JSON.parse(localStorage.getItem('hc_opened') || '[]');

    return {
      r1: r1.ok, r2: r2.ok, r3: r3.ok, r4: r4.ok,
      preserved: beforeOpened === afterBadOpened,
      noUnknown: !afterGoodOpened.includes('unknown_9999'),
      deduped: new Set(afterGoodOpened).size === afterGoodOpened.length,
    };
  });
  check(!backupResult.r1 && !backupResult.r2 && !backupResult.r3, '손상/타앱/미래버전 JSON 백업 거부');
  check(backupResult.preserved, '복원 실패 시 기존 기록 100% 보존');
  check(backupResult.r4 && backupResult.noUnknown && backupResult.deduped, '유효 백업 복원 시 중복 제거 및 알 수 없는 ID 필터링');

  // 기록 지우기 + 10초 실행 취소(Undo) 복구 검증
  await page.click('#back-btn');
  await page.waitForSelector('#intro:not(.hidden)');
  await page.click('#settings-btn');
  await page.click('#settings-reset-btn');
  await page.click('#confirm-reset-btn');
  await page.waitForTimeout(150);
  const openedAfterClear = await page.evaluate(() => JSON.parse(localStorage.getItem('hc_opened') || '[]').length);
  check(openedAfterClear === 0, '기록 지우기 직후 저장소 비움');
  check(await page.isVisible('#toast-action-btn'), '기록 지우기 후 되돌리기 토스트 버튼 표시');
  await page.click('#toast-action-btn');
  await page.waitForTimeout(150);
  const openedAfterUndo = await page.evaluate(() => JSON.parse(localStorage.getItem('hc_opened') || '[]').length);
  check(openedAfterUndo >= 1, `되돌리기 클릭 후 기록 복구 (${openedAfterUndo})`);

  // 공용 태블릿 다음 학생 전환 + 뒤로 가기 + 새로고침 격리 검증
  await page.click('#scenario-list .scenario-item');
  await page.waitForSelector('#practice:not(.hidden)');
  await page.click('.wiz-step-btn[data-wiz-target="4"]');
  await page.fill('#reflection', '이전 학생 A의 비밀 성찰');
  await page.click('#settings-btn');
  await page.click('#next-student-btn');
  await page.waitForSelector('#intro:not(.hidden)');
  const afterSwitch = await page.evaluate(() => ({
    hash: location.hash,
    refDom: document.getElementById('reflection').value,
    welcomeVisible: !document.getElementById('welcome-card').classList.contains('hidden'),
    hcProgressKeys: Object.keys(localStorage).filter(k => k.startsWith('hc_') && k !== 'hc_settings' && k !== 'hc_migrated_v2'),
  }));
  check(afterSwitch.hash === '', `학생 전환 후 해시 초기화 (${afterSwitch.hash})`);
  check(afterSwitch.refDom === '', '학생 전환 후 성찰 DOM 입력값 비움');
  check(afterSwitch.welcomeVisible, '학생 전환 후 다음 학생용 웰컴 카드 노출');
  check(afterSwitch.hcProgressKeys.length === 0, `학생 전환 후 진행 기록 완전 삭제 (${afterSwitch.hcProgressKeys.join(',')})`);

  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#welcome-card:not(.hidden)');
  const afterReloadRef = await page.evaluate(() => document.getElementById('reflection').value);
  check(afterReloadRef === '', '학생 전환 후 새로고침 시 이전 학생 입력 미복원');

  // 교사용 3초 수업 시작 → 16:9 칠판 모드(헤더 접힘 + 전체화면 버튼 + 닫기 버튼)
  await page.click('#teacher-quickstart-btn');
  await page.click('.tqs-card[data-tqs-min="5"]');
  await page.waitForSelector('#board-step-bar:not(.hidden)');
  const boardCheck = await page.evaluate(() => ({
    bodyBoard: document.body.classList.contains('board-mode'),
    headerHidden: getComputedStyle(document.querySelector('header')).display === 'none',
    fsBtnVisible: !document.getElementById('board-fullscreen-btn').classList.contains('hidden'),
    timerVisible: !document.getElementById('floating-timer').classList.contains('hidden'),
  }));
  check(boardCheck.bodyBoard && boardCheck.headerHidden && boardCheck.fsBtnVisible && boardCheck.timerVisible, '16:9 전자칠판 모드(헤더 접기·전체화면 버튼·타이머)');
  // 칠판 바에서 오프라인 상황 QR 모달 열기 검증 (v7)
  await page.click('#board-qr-btn');
  await page.waitForSelector('#scenario-qr-modal:not(.hidden)');
  const boardQrValid = await page.evaluate(() => {
    const svg = document.querySelector('#scenario-qr-box svg.scenario-qr-svg');
    return Boolean(svg && svg.querySelector('path') && svg.getAttribute('viewBox'));
  });
  check(boardQrValid, '칠판 모드에서 오프라인 상황 QR SVG 정상 생성');
  await page.click('#close-scenario-qr-btn');

  await page.click('#board-exit-btn');
  check(await page.evaluate(() => !document.body.classList.contains('board-mode')), '칠판 닫기 버튼으로 일반 모드 복귀');

  // QuotaExceededError 모킹 시 저장 실패 경고 표시 검증
  const quotaResult = await page.evaluate(() => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function () {
      const err = new Error('quota');
      err.name = 'QuotaExceededError';
      throw err;
    };
    try {
      const refEl = document.getElementById('reflection');
      refEl.value = '저장 공간 부족 테스트 문장';
      const saved = persistReflectionNow(false);
      const statusText = document.getElementById('autosave-status').textContent;
      const toastText = document.getElementById('toast-text').textContent;
      return { saved, statusText, toastText };
    } finally {
      Storage.prototype.setItem = orig;
    }
  });
  check(!quotaResult.saved && quotaResult.statusText.includes('저장 실패') && quotaResult.toastText.includes('저장 공간'), 'QuotaExceededError 발생 시 실패 상태 및 경고 표시');

  // ===== v7 신규 기능 종합 검증 =====
  // (A) 완료 상태 연동 + 3단 아직 안 한 순 정렬 + 영역 맞춤 조립 칩 + 친구 입장 칩 + Alt+화살표 단축키
  await page.click('#back-btn');
  await page.waitForSelector('#intro:not(.hidden)');
  await page.click('.filter-btn[data-category="온라인·디지털"]');
  await page.waitForTimeout(80);
  const firstDigitalId = await page.locator('#scenario-list .scenario-item').nth(0).getAttribute('data-id');
  const secondDigitalId = await page.locator('#scenario-list .scenario-item').nth(1).getAttribute('data-id');

  // 첫 번째 온라인·디지털 상황: 조립기(내 마음 + 친구 입장 + 영역 맞춤) + Alt+화살표 + 완료
  await page.locator('#scenario-list .scenario-item').nth(0).click();
  await page.waitForSelector('#practice:not(.hidden)');

  // Alt+ArrowRight / Alt+ArrowLeft 위저드 키보드 단축키
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Alt+ArrowRight');
  const step2Active = await page.evaluate(() => document.querySelector('.wiz-step-btn[data-wiz-target="2"]')?.classList.contains('active'));
  await page.keyboard.press('Alt+ArrowLeft');
  const step1Active = await page.evaluate(() => document.querySelector('.wiz-step-btn[data-wiz-target="1"]')?.classList.contains('active'));
  check(step2Active && step1Active, '위저드 Alt+화살표 키보드 단계 이동');

  // Step 3 영역 맞춤 칩 + 친구 입장 칩 검증
  await page.click('.wiz-step-btn[data-wiz-target="3"]');
  const asmCheck = await page.evaluate(() => {
    const label = document.getElementById('asm-request-label')?.textContent || '';
    const reqChips = [...document.querySelectorAll('#asm-request-chips [data-asm-request]')].map(b => b.textContent);
    const peerChips = document.querySelectorAll('#asm-peer-chips [data-asm-peer]').length;
    return { label, reqChips, peerChips };
  });
  check(asmCheck.label.includes('온라인·디지털') && asmCheck.reqChips.length >= 4 && asmCheck.peerChips >= 4, `영역 맞춤 조립 칩 및 친구 입장 칩 렌더링 (${asmCheck.label})`);
  await page.click('#asm-feeling-chips [data-asm-feeling]');
  await page.click('#asm-peer-chips [data-asm-peer]');
  await page.click('#asm-request-chips [data-asm-request]');
  const stepsSaved = await page.evaluate(id => JSON.parse(localStorage.getItem(`hc_steps_${id}`) || '{}'), firstDigitalId);
  check(Boolean(stepsSaved['1'] && stepsSaved['2'] && stepsSaved['3']), '3단계 조립(감정·친구 입장·영역 요청) 자동 저장');

  // 연습 완료 클릭 → hc_completed 저장 및 대시보드/배지 반영
  await page.click('.wiz-step-btn[data-wiz-target="4"]');
  await page.click('#finish-practice-btn');
  await page.click('#back-btn');
  await page.waitForSelector('#intro:not(.hidden)');

  // 두 번째 온라인·디지털 상황은 방문(연습함)만 하고 뒤로 가기
  await page.click(`.scenario-item[data-id="${secondDigitalId}"]`);
  await page.waitForSelector('#practice:not(.hidden)');
  await page.click('#back-btn');
  await page.waitForSelector('#intro:not(.hidden)');

  const completedUi = await page.evaluate(({ doneId }) => {
    const statsText = document.getElementById('stats')?.textContent || '';
    const completedList = JSON.parse(localStorage.getItem('hc_completed') || '[]');
    const doneCard = document.querySelector(`.scenario-item[data-id="${doneId}"]`);
    const badgeText = doneCard?.querySelector('.done-badge, .completed-badge')?.textContent || '';
    return { statsText, hasDoneId: completedList.includes(doneId), badgeText };
  }, { doneId: firstDigitalId });
  check(completedUi.hasDoneId && completedUi.statsText.includes('완료 1/') && completedUi.badgeText.includes('완료'), `완료 상태 대시보드·배지 연동 (${completedUi.statsText} | ${completedUi.badgeText})`);

  // 3단 '아직 안 한 순' 정렬 확인 (미방문 → 연습함 → 완료)
  await page.selectOption('#sort-select', 'unpracticed');
  await page.waitForTimeout(80);
  // 온라인·디지털 20개 모두 보이도록 더 보기 클릭
  if (await page.isVisible('#load-more')) await page.click('#load-more');
  const unpracticedOrder = await page.evaluate(({ doneId, seenId }) => {
    const ids = [...document.querySelectorAll('#scenario-list .scenario-item')].map(el => el.dataset.id);
    return {
      firstIsUnvisited: ids[0] !== doneId && ids[0] !== seenId,
      seenIdx: ids.indexOf(seenId),
      doneIdx: ids.indexOf(doneId),
    };
  }, { doneId: firstDigitalId, seenId: secondDigitalId });
  check(unpracticedOrder.firstIsUnvisited && unpracticedOrder.seenIdx < unpracticedOrder.doneIdx && unpracticedOrder.doneIdx > 0, `3단 아직 안 한 순 정렬 (미방문→연습함(${unpracticedOrder.seenIdx})→완료(${unpracticedOrder.doneIdx}))`);
  await page.selectOption('#sort-select', 'recommended');

  // (B) 우리 반 상황 만들기 + ✨ 우리 반 탭 + 오프라인 QR + #custom= 링크 공유 + JSON 백업 포함 + 삭제
  await page.click('#open-custom-modal-btn');
  await page.waitForSelector('#custom-scenario-modal:not(.hidden)');
  await page.selectOption('#custom-category', '놀이터');
  await page.selectOption('#custom-emotion', '억울함');
  await page.fill('#custom-title', '피구 경기 선 밟기 규칙 다툼');
  await page.fill('#custom-situation', '체육 시간 피구 경기에서 금을 밟았는지 의견이 달라 서로 큰 소리가 났어요.');
  await page.fill('#custom-harsh', '너 반칙했으면서 왜 우겨!');
  await page.fill('#custom-kind', '헷갈려서 억울했는데 잠깐 멈추고 다시 정하자.');
  await page.fill('#custom-questions', '경기가 과열될 때 규칙을 공정하게 정하는 방법은?');
  await page.click('#submit-custom-btn');
  await page.waitForSelector('#practice:not(.hidden)');

  const customOpenState = await page.evaluate(() => ({
    title: document.getElementById('scenario-title')?.textContent || '',
    canDelete: !document.getElementById('delete-custom-btn')?.classList.contains('hidden'),
    hasBackupCustom: (buildBackupPayload().data.customScenarios || []).length === 1,
  }));
  check(customOpenState.title === '피구 경기 선 밟기 규칙 다툼' && customOpenState.canDelete && customOpenState.hasBackupCustom, '우리 반 상황 생성·삭제 버튼 노출·JSON 백업 포함');

  // 커스텀 상황 QR 생성 및 공유 URL 추출
  await page.click('#scenario-qr-btn');
  await page.waitForSelector('#scenario-qr-modal:not(.hidden)');
  const customQrCheck = await page.evaluate(async () => {
    const svg = document.querySelector('#scenario-qr-box svg.scenario-qr-svg');
    let copied = '';
    const origClip = navigator.clipboard?.writeText?.bind(navigator.clipboard);
    try {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async t => { copied = t; } },
      });
    } catch {}
    document.getElementById('scenario-qr-copy-btn')?.click();
    await new Promise(r => setTimeout(r, 30));
    if (origClip) {
      try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: origClip } }); } catch {}
    }
    return { hasSvg: Boolean(svg && svg.querySelector('path')), copied };
  });
  check(customQrCheck.hasSvg && customQrCheck.copied.includes('#custom='), `커스텀 상황 오프라인 QR 및 #custom 공유 URL 생성`);
  await page.click('#close-scenario-qr-btn');

  // 새 브라우저 컨텍스트에서 #custom= 링크만으로 공유 상황 열기 + 성찰 저장·새로고침 복원 + 목록에 담기 검증 (v8)
  if (customQrCheck.copied.includes('#custom=')) {
    const shareCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const sharePage = await shareCtx.newPage();
    await sharePage.goto(customQrCheck.copied, { waitUntil: 'load' });
    await sharePage.waitForSelector('#practice:not(.hidden)', { timeout: 8000 });
    const sharedState = await sharePage.evaluate(() => ({
      title: document.getElementById('scenario-title')?.textContent || '',
      deleteHidden: document.getElementById('delete-custom-btn')?.classList.contains('hidden'),
      saveSharedVisible: !document.getElementById('save-shared-custom-btn')?.classList.contains('hidden'),
    }));
    check(sharedState.title === '피구 경기 선 밟기 규칙 다툼' && sharedState.deleteHidden && sharedState.saveSharedVisible, '서버 없이 #custom= 공유 링크 열기 및 목록에 담기 버튼 노출');

    // 공유받은 상황에서 성찰 저장 → 새로고침 후 복원 확인
    await sharePage.click('.wiz-step-btn[data-wiz-target="4"]');
    await sharePage.fill('#reflection', '공유받은 우리 반 상황에서도 내 성찰이 안전하게 남아요!');
    await sharePage.click('#save-reflection');
    await sharePage.reload({ waitUntil: 'load' });
    await sharePage.waitForSelector('#practice:not(.hidden)', { timeout: 8000 });
    const sharedRefRestored = await sharePage.inputValue('#reflection');
    check(sharedRefRestored.includes('공유받은 우리 반 상황에서도'), '공유받은 #custom= 상황 성찰 새로고침 후 유지');

    // 📥 목록에 담기 클릭 → 내 목록에 영구 보관 및 수정/삭제 버튼 활성화
    await sharePage.click('#save-shared-custom-btn');
    const afterSaveShared = await sharePage.evaluate(() => ({
      saveBtnHidden: document.getElementById('save-shared-custom-btn')?.classList.contains('hidden'),
      editVisible: !document.getElementById('edit-custom-btn')?.classList.contains('hidden'),
    }));
    check(afterSaveShared.saveBtnHidden && afterSaveShared.editVisible, '공유받은 상황 📥 목록에 담기 후 내 목록 보관');
    await shareCtx.close();
  }

  // 커스텀 상황 수정(✏️ 수정) → 삭제 + 10초 되돌리기(Undo) 복구 → 최종 삭제 확인 (v8)
  await page.click('#edit-custom-btn');
  await page.waitForSelector('#custom-scenario-modal:not(.hidden)');
  await page.fill('#custom-title', '피구 선 밟기 규칙 다툼 (수정)');
  await page.click('#submit-custom-btn');
  await page.waitForTimeout(80);
  const editedTitle = await page.textContent('#scenario-title');
  check(editedTitle === '피구 선 밟기 규칙 다툼 (수정)', `우리 반 상황 수정 반영 (${editedTitle})`);

  await page.click('#back-btn');
  await page.waitForSelector('#intro:not(.hidden)');
  check(await page.isVisible('#custom-cat-btn'), '우리 반 상황 생성 후 ✨ 우리 반 필터 탭 노출');
  await page.click('#custom-cat-btn');
  await page.waitForTimeout(80);
  check((await page.locator('#scenario-list .scenario-item').count()) === 1, '✨ 우리 반 탭에 커스텀 상황 1개 필터링');
  await page.click('#scenario-list .scenario-item');
  await page.waitForSelector('#practice:not(.hidden)');
  await page.click('#delete-custom-btn');
  await page.waitForSelector('#intro:not(.hidden)');
  check(await page.isVisible('#toast-action-btn'), '우리 반 상황 삭제 시 10초 되돌리기(Undo) 버튼 표시');
  await page.click('#toast-action-btn');
  await page.waitForTimeout(100);
  check(await page.isVisible('#custom-cat-btn'), '우리 반 상황 삭제 되돌리기(Undo) 복구 성공');

  // 최종 삭제하여 목록 복귀 확인
  await page.click('#custom-cat-btn');
  await page.waitForTimeout(80);
  await page.click('#scenario-list .scenario-item');
  await page.waitForSelector('#practice:not(.hidden)');
  await page.click('#delete-custom-btn');
  await page.waitForSelector('#intro:not(.hidden)');
  const afterDeleteCustom = await page.evaluate(() => ({
    tabHidden: document.getElementById('custom-cat-btn')?.classList.contains('hidden'),
    allActive: document.querySelector('.filter-btn[data-category="all"]')?.classList.contains('active'),
  }));
  check(afterDeleteCustom.tabHidden && afterDeleteCustom.allActive, '우리 반 상황 삭제 후 탭 숨김 및 전체 목록 복귀');

  // ===== v8 신규 기능 종합 검증 (이어서 하기 · 상태 필터 · 검색 하이라이트 · 1인 역할극 · 마음 변화 · 마음 카드 PNG · WAI-ARIA) =====
  // 방금 방문했지만 미완료인 secondDigitalId 이어서 하기 배너 확인
  await page.click(`.scenario-item[data-id="${secondDigitalId}"]`).catch(async () => {
    await page.click('.filter-btn[data-category="온라인·디지털"]');
    await page.waitForTimeout(80);
    await page.click(`.scenario-item[data-id="${secondDigitalId}"]`);
  });
  await page.waitForSelector('#practice:not(.hidden)');
  await page.click('#back-btn');
  await page.waitForSelector('#intro:not(.hidden)');
  const resumeOk = await page.evaluate((id) => {
    const b = document.getElementById('resume-banner');
    return Boolean(b && !b.classList.contains('hidden') && b.dataset.scenarioId === id);
  }, secondDigitalId);
  check(resumeOk, '미완료 직전 상황 이어서 하기 배너 노출');

  // 완료 상태 필터 (✅ 완료만 / 🌱 미완료만) & 검색어 <mark> 하이라이트 & WAI-ARIA 검증
  await page.click('.filter-btn[data-category="all"]');
  await page.waitForTimeout(80);
  await page.click('.status-filter-btn[data-status="done"]');
  await page.waitForTimeout(80);
  const doneOnlyCount = await page.locator('#scenario-list .scenario-item').count();
  await page.click('.status-filter-btn[data-status="all"]');
  await page.waitForTimeout(80);
  await page.fill('#search-input', '단톡방');
  await page.waitForTimeout(180);
  const hasSearchMark = await page.evaluate(() => document.querySelectorAll('#scenario-list mark.search-hl').length > 0);
  await page.click('#search-clear-btn');
  await page.waitForTimeout(80);
  const ariaIntroCheck = await page.evaluate(() => {
    const catTabs = document.querySelectorAll('#category-filter [role="tab"][aria-selected]');
    const emoTabs = document.querySelectorAll('#emotion-filter [role="tab"][aria-selected]');
    const boardTabs = document.querySelectorAll('#board-step-bar [role="tab"][aria-selected]');
    return catTabs.length >= 9 && emoTabs.length >= 10 && boardTabs.length === 4;
  });
  check(doneOnlyCount >= 1 && hasSearchMark && ariaIntroCheck, `상태 필터(완료 ${doneOnlyCount}개) · 검색 <mark> 하이라이트 · WAI-ARIA role=tab 정합성`);

  // 이어서 하기 클릭 → Step 1 체크인 → Step 4 1인 번갈아 역할극 → 완료 + 마음 변화 체크 + 마음 카드 1080x1080 PNG 생성 검증
  await page.click('#resume-continue-btn');
  await page.waitForSelector('#practice:not(.hidden)');
  await page.click('.checkin-chip[data-feeling="서운해"]');
  await page.click('.wiz-step-btn[data-wiz-target="4"]');
  const wizAriaCurrent = await page.evaluate(() => document.querySelector('.wiz-step-btn[data-wiz-target="4"]')?.getAttribute('aria-current') === 'step');
  check(wizAriaCurrent, '위저드 활성 단계 aria-current=step 설정');

  // 1인 번갈아 역할극 시작 → 다음 대사 → 완료
  await page.click('#roleplay-turn-btn');
  const rpTurn1 = await page.evaluate(() => ({
    bannerVisible: !document.getElementById('roleplay-turn-banner')?.classList.contains('hidden'),
    bubble0Speaking: document.querySelector('#scripts .script-bubble[data-bubble-idx="0"]')?.classList.contains('is-speaking'),
  }));
  await page.click('#roleplay-next-btn');
  const rpTurn2 = await page.evaluate(() => document.querySelector('#scripts .script-bubble[data-bubble-idx="1"]')?.classList.contains('is-speaking'));
  await page.click('#roleplay-next-btn');
  const rpFinished = await page.evaluate(() => document.getElementById('roleplay-turn-banner')?.classList.contains('hidden'));
  check(rpTurn1.bannerVisible && rpTurn1.bubble0Speaking && rpTurn2 && rpFinished, '1인 번갈아 역할극(말풍선 강조·턴 진행·종료)');

  // 완료 + 연습 후 마음 변화 선택 + 마음 카드 PNG Canvas 생성 검증
  await page.fill('#reflection', '단톡방에서도 친구 마음을 한 번 더 생각해 볼래요.');
  await page.click('#finish-practice-btn');
  await page.click('.post-mood-btn[data-post-mood="courage"]');
  const moodAndCardCheck = await page.evaluate(() => {
    const summary = document.getElementById('post-mood-summary')?.textContent || '';
    const backupHasMood = Object.keys(buildBackupPayload().data.moodShift || {}).length >= 1;
    const payload = window.HeartConnecting.buildMindCardPayload();
    const canvas = window.HeartConnecting.renderMindCardCanvas(payload);
    const pngUrl = canvas ? canvas.toDataURL('image/png') : '';
    return {
      summary,
      backupHasMood,
      validPng: Boolean(canvas && canvas.width === 1080 && canvas.height === 1080 && pngUrl.startsWith('data:image/png;base64,') && pngUrl.length > 5000),
    };
  });
  check(moodAndCardCheck.summary.includes('서운해') && moodAndCardCheck.summary.includes('용기') && moodAndCardCheck.backupHasMood, `연습 전·후 마음 변화 기록 및 백업 연동 (${moodAndCardCheck.summary})`);
  check(moodAndCardCheck.validPng, '오늘의 마음 카드 1080x1080 Canvas PNG 정상 생성');

  await page.click('#back-btn');
  await page.waitForSelector('#intro:not(.hidden)');

  // (C) 교사용 묶음 활동지 인쇄 모달 (프리셋 3종 선택 및 A4 페이지 생성 검증)
  if (!(await page.isChecked('#teacher-mode'))) await page.click('.switch-pill');
  await page.waitForSelector('#open-bundle-print-btn', { state: 'visible' });
  await page.click('#open-bundle-print-btn');
  await page.waitForSelector('#bundle-print-modal:not(.hidden)');
  await page.click('[data-bundle-preset="digital"]');
  const bundleSelectedText = await page.textContent('#bundle-selected-count');
  const bundlePrintResult = await page.evaluate(() => {
    const origPrint = window.print;
    let called = false;
    window.print = () => { called = true; };
    try {
      document.getElementById('confirm-bundle-print-btn')?.click();
      return {
        called,
        sheetCount: document.querySelectorAll('#print-portfolio .bundle-sheet-page').length,
      };
    } finally {
      window.print = origPrint;
      document.body.classList.remove('printing-portfolio');
    }
  });
  check(bundleSelectedText?.includes('3개') && bundlePrintResult.called && bundlePrintResult.sheetCount === 3, `교사용 묶음 활동지 인쇄 3장 생성 (${bundleSelectedText}, ${bundlePrintResult.sheetCount}장)`);

  // (D) 화면 테마(어두운 교실 / 고대비) & TTS 속도 순환 + 새로고침 영속성 검증
  await page.click('#settings-btn');
  await page.click('#theme-mode-btn');
  await page.click('#tts-rate-btn');
  const themeBeforeReload = await page.evaluate(() => ({
    dark: document.body.classList.contains('theme-dark'),
    themeBtn: document.getElementById('theme-mode-btn')?.textContent || '',
    ttsBtn: document.getElementById('tts-rate-btn')?.textContent || '',
  }));
  check(themeBeforeReload.dark && themeBeforeReload.themeBtn.includes('어두운 교실') && themeBeforeReload.ttsBtn.includes('빠르게'), `어두운 교실 테마 & TTS 속도 전환 (${themeBeforeReload.themeBtn} / ${themeBeforeReload.ttsBtn})`);

  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#scenario-list .scenario-item', { timeout: 8000 });
  const themeAfterReload = await page.evaluate(() => ({
    dark: document.body.classList.contains('theme-dark'),
    ttsBtn: document.getElementById('tts-rate-btn')?.textContent || '',
  }));
  check(themeAfterReload.dark && themeAfterReload.ttsBtn.includes('빠르게'), '새로고침 후 테마 및 TTS 속도 설정 유지');

  await page.click('#settings-btn');
  await page.click('#theme-mode-btn');
  const contrastActive = await page.evaluate(() => document.body.classList.contains('theme-contrast'));
  await page.click('#theme-mode-btn');
  const defaultActive = await page.evaluate(() => !document.body.classList.contains('theme-dark') && !document.body.classList.contains('theme-contrast'));
  check(contrastActive && defaultActive, '고대비 테마 → 기본 테마 순환 전환');

  // ===== v9 신규 10종 기능 종합 E2E 검증 =====
  // 1) SVG 마음 정원 & 이번 주 마음 미션 3칸 스탬프 보드
  const gardenAndMission = await page.evaluate(() => ({
    hasSvg: Boolean(document.querySelector('#mind-garden-svg-wrap svg.mind-garden-svg')),
    caption: document.getElementById('mind-garden-caption')?.textContent || '',
    missionSlots: document.querySelectorAll('#weekly-mission-list .weekly-mission-chip').length,
  }));
  check(gardenAndMission.hasSvg && gardenAndMission.missionSlots === 3, `SVG 마음 정원 & 주간 미션 3칸 (${gardenAndMission.caption})`);

  // 2) 🎯 3분 스피드 좋은 말 챌린지 (5문제 완주 + 결과 타이틀 + 1080x1080 PNG + 백업 포함)
  await page.click('#dash-challenge-btn');
  await page.waitForSelector('#challenge-modal:not(.hidden)');
  for (let i = 0; i < 5; i++) {
    await page.locator('#challenge-choices .challenge-choice-btn').first().click();
    await page.waitForSelector('#challenge-next-btn:not(.hidden)');
    await page.click('#challenge-next-btn');
  }
  await page.waitForSelector('#challenge-result-view:not(.hidden)');
  const challengeResultCheck = await page.evaluate(() => {
    const title = document.getElementById('challenge-result-title')?.textContent || '';
    const score = document.getElementById('challenge-result-score')?.textContent || '';
    const backupHasChallenge = Boolean(buildBackupPayload().data.challengeStats?.plays >= 1);
    const canvas = window.HeartConnecting.renderChallengeCardCanvas({ score: 5, total: 5, maxCombo: 5, badgeIcon: '👑', title: '따뜻한 공감 마스터' });
    const pngUrl = canvas ? canvas.toDataURL('image/png') : '';
    return {
      title,
      score,
      backupHasChallenge,
      validPng: Boolean(canvas && canvas.width === 1080 && canvas.height === 1080 && pngUrl.startsWith('data:image/png;base64,') && pngUrl.length > 5000),
    };
  });
  check(Boolean(challengeResultCheck.title) && challengeResultCheck.backupHasChallenge && challengeResultCheck.validPng, `3분 좋은 말 챌린지 5문제 완주·백업·1080x1080 PNG (${challengeResultCheck.title} / ${challengeResultCheck.score})`);
  await page.click('#close-challenge-result-btn');

  // 3) 🎓 학년·난이도 필터 (5~6학년 필터링 → 초기화)
  await page.selectOption('#grade-select', '5~6학년');
  await page.waitForTimeout(80);
  const gradeFilterCheck = await page.evaluate(() => {
    const info = document.getElementById('progress-info')?.textContent || '';
    const count = document.querySelectorAll('#scenario-list .scenario-item').length;
    return { info, count };
  });
  check(gradeFilterCheck.info.includes('5~6학년') && gradeFilterCheck.info.includes('총 31개') && gradeFilterCheck.count > 0, `학년·난이도 필터(5~6학년 31개 필터링)`);
  await page.selectOption('#grade-select', 'all');
  await page.waitForTimeout(80);

  // 4) 📖 1탭 어려운 말 사전 (Step 2) & 5) 🔀 2턴 분기 대화 & 6) 👥 짝꿍 2인 1태블릿 역할극(180° 회전)
  await page.locator('#scenario-list .scenario-item').first().click();
  await page.waitForSelector('#practice:not(.hidden)');
  await page.click('.wiz-step-btn[data-wiz-target="2"]');
  await page.click('.glossary-term-btn[data-term="나-전달법"]');
  const glossaryOpenText = await page.textContent('#glossary-tip-box');
  await page.click('.glossary-term-btn[data-term="나-전달법"]');
  const glossaryClosed = await page.evaluate(() => document.getElementById('glossary-tip-box')?.classList.contains('hidden'));
  check((glossaryOpenText || '').includes('나-전달법') && glossaryClosed, 'Step 2 어려운 말 1탭 사전 열기·닫기');

  // Step 4: 2턴 분기 대화 (거칠게→재도전 팁→마음 전하기→2턴 진입→마무리 해결)
  await page.click('.wiz-step-btn[data-wiz-target="4"]');
  await page.click('[data-branch-choice="harsh"]');
  const branchAfterHarsh = await page.evaluate(() => ({
    badge: document.getElementById('branch-sim-stage-badge')?.textContent || '',
    hasHarshMsg: Boolean(document.querySelector('#branch-sim-log .branch-msg.is-harsh')),
    hasRetryCoach: Boolean(document.querySelector('#branch-sim-coach.is-retry')),
  }));
  await page.click('[data-branch-choice="kind"]');
  const branchStage2 = await page.textContent('#branch-sim-stage-badge');
  await page.click('[data-branch-choice="empathy_close"]');
  const branchDone = await page.textContent('#branch-sim-stage-badge');
  check(branchAfterHarsh.hasHarshMsg && branchAfterHarsh.hasRetryCoach && (branchStage2 || '').includes('2턴') && (branchDone || '').includes('해결 완료'), `2턴 분기 대화(거칠게→재도전→마음 전하기→2턴 해결)`);

  // Step 4: 짝꿍 2인 1태블릿 역할극 + 180° 마주보기 회전 토글 + 역할 맞바꾸기 + 끝까지 진행
  await page.click('#pair-roleplay-btn');
  await page.waitForSelector('#pair-roleplay-modal:not(.hidden)');
  await page.click('#pair-flip-btn');
  const pairFlipped = await page.evaluate(() => document.getElementById('pair-card-top')?.classList.contains('is-flipped'));
  await page.click('#pair-swap-btn');
  for (let step = 0; step < 6; step++) {
    const isHidden = await page.evaluate(() => document.getElementById('pair-roleplay-modal')?.classList.contains('hidden'));
    if (isHidden) break;
    await page.click('#pair-next-btn');
    await page.waitForTimeout(30);
  }
  const pairClosedAfterFinish = await page.evaluate(() => document.getElementById('pair-roleplay-modal')?.classList.contains('hidden'));
  check(pairFlipped && pairClosedAfterFinish, '짝꿍 2인 1태블릿 역할극(180° 회전·역할 맞바꾸기·완주)');

  await page.click('#back-btn');
  await page.waitForSelector('#intro:not(.hidden)');

  // 7) 📚 학사 일정별 수업 꾸러미(5개 코스) + 4장 묶음 활동지 인쇄
  if (!(await page.isChecked('#teacher-mode'))) await page.click('.switch-pill');
  const courseCardsCount = await page.locator('#course-grid .course-card').count();
  await page.click('.course-card[data-course-id="digital_citizenship"]');
  await page.waitForSelector('#course-modal:not(.hidden)');
  const courseBundleResult = await page.evaluate(() => {
    const itemsCount = document.querySelectorAll('#course-modal-scenarios .course-item-btn').length;
    const flowCount = document.querySelectorAll('#course-modal-flow li').length;
    const origPrint = window.print;
    let called = false;
    window.print = () => { called = true; };
    try {
      document.getElementById('course-print-bundle-btn')?.click();
      return {
        itemsCount,
        flowCount,
        called,
        sheets: document.querySelectorAll('#print-portfolio .bundle-sheet-page').length,
      };
    } finally {
      window.print = origPrint;
      document.body.classList.remove('printing-portfolio');
    }
  });
  check(courseCardsCount === 7 && courseBundleResult.itemsCount === 4 && courseBundleResult.flowCount === 4 && courseBundleResult.called && courseBundleResult.sheets === 4, `학사 일정별 수업 꾸러미 7종(가정·방과 후 포함)·4장 묶음 활동지 인쇄`);

  // 8) 🎰 전자칠판 오늘의 상황 뽑기 룰렛
  await page.click('#teacher-roulette-btn');
  await page.waitForSelector('#roulette-modal:not(.hidden)');
  await page.click('#roulette-spin-btn');
  await page.waitForSelector('#roulette-display.is-landed', { timeout: 6000 });
  const rouletteLanded = await page.evaluate(() => ({
    title: document.getElementById('roulette-title')?.textContent || '',
    boardBtnVisible: !document.getElementById('roulette-open-board-btn')?.classList.contains('hidden'),
  }));
  check(Boolean(rouletteLanded.title) && rouletteLanded.boardBtnVisible, `전자칠판 상황 룰렛 뽑기 완료 (${rouletteLanded.title})`);
  await page.click('#close-roulette-modal-btn');

  // 9) 🖼️ 교실·위클래스 A4 QR 포스터 인쇄
  await page.click('#open-poster-modal-btn');
  await page.waitForSelector('#poster-modal:not(.hidden)');
  await page.fill('#poster-place-input', '5학년 3반 마음 쉼터');
  const posterPrintCheck = await page.evaluate(() => {
    const previewHasQr = Boolean(document.querySelector('#poster-preview-box svg.scenario-qr-svg'));
    const origPrint = window.print;
    let called = false;
    window.print = () => { called = true; };
    try {
      document.getElementById('print-poster-btn')?.click();
      return {
        previewHasQr,
        called,
        badgeText: document.querySelector('#print-portfolio .poster-badge')?.textContent || '',
        printHasQr: Boolean(document.querySelector('#print-portfolio .poster-print-page svg.scenario-qr-svg')),
      };
    } finally {
      window.print = origPrint;
      document.body.classList.remove('printing-portfolio');
    }
  });
  check(posterPrintCheck.previewHasQr && posterPrintCheck.called && posterPrintCheck.badgeText === '5학년 3반 마음 쉼터' && posterPrintCheck.printHasQr, '교실·위클래스 A4 QR 포스터 실시간 미리보기 및 1페이지 인쇄');

  // 10) 📦 우리 학교 상황 꾸러미 안전 병합 불러오기 & 중복 방지 (기존 학생 진행률 유지)
  await page.click('#open-pack-modal-btn');
  await page.waitForSelector('#custom-pack-modal:not(.hidden)');
  const packTestResult = await page.evaluate(() => {
    const completedBefore = JSON.parse(localStorage.getItem('hc_completed') || '[]').length;
    const samplePack = JSON.stringify({
      app: 'heart-connecting-pack',
      schemaVersion: 1,
      packName: '5학년 동학년 공유 꾸러미',
      scenarios: [
        {
          id: 'custom_pack_a1',
          category: '놀이터',
          emotion: '억울함',
          title: '줄넘기 순서 새치기 갈등',
          situation: '단체 줄넘기 순서를 기다리는데 친구가 갑자기 앞으로 끼어들어서 억울했어요.',
          harsh: '너 왜 새치기해! 뒤로 가!',
          kind: '오래 기다렸는데 끼어들어서 억울했어. 순서대로 서 줄래?',
        },
        {
          id: 'custom_pack_a2',
          category: '수업 중',
          emotion: '불편함',
          title: '짝꿍이 자꾸 지우개 가루를 넘겨요',
          situation: '수업 시간에 짝꿍이 지우개 가루를 내 책상 쪽으로 밀어서 공부하기 불편했어요.',
        },
      ],
    });
    const first = window.HeartConnecting.importCustomPackJson(samplePack);
    const second = window.HeartConnecting.importCustomPackJson(samplePack);
    const exported = window.HeartConnecting.buildCustomPackPayload('재내보내기 테스트');
    const completedAfter = JSON.parse(localStorage.getItem('hc_completed') || '[]').length;
    return {
      firstAdded: first.addedCount,
      secondAdded: second.addedCount,
      secondSkipped: second.skippedCount,
      exportedCount: exported.scenarios.length,
      progressPreserved: completedBefore === completedAfter && completedAfter >= 1,
    };
  });
  check(
    packTestResult.firstAdded === 2
      && packTestResult.secondAdded === 0
      && packTestResult.secondSkipped === 2
      && packTestResult.exportedCount === 2
      && packTestResult.progressPreserved,
    '우리 학교 상황 꾸러미 내보내기·안전 병합 불러오기·중복 건너뛰기 및 기존 학생 기록 보존',
  );
  await page.click('#close-pack-modal-btn');

  // ===== v10 신규 기능 종합 검증 (성장 리포트/수료증 · 학급 약속판 · 영역별 챌린지/오답 복습 · 말 온도계 · Step 3→4 내 말 분기 · 칠판 원스톱 · 무음 토글 · 5초 템플릿) =====
  // 1) 🏆 나의 성장 리포트 & A4 수료증 인쇄
  await page.click('#open-growth-report-btn');
  await page.waitForSelector('#growth-report-modal:not(.hidden)');
  await page.fill('#cert-student-name', '5학년 2반 김마음');
  const growthReportCheck = await page.evaluate(() => {
    const kpiCount = document.querySelectorAll('#report-kpi-grid .report-kpi-card').length;
    const catBars = document.querySelectorAll('#report-category-bars .report-cat-row').length;
    const origPrint = window.print;
    let called = false;
    window.print = () => { called = true; };
    try {
      document.getElementById('print-certificate-btn')?.click();
      const certText = document.querySelector('#print-portfolio .cert-print-page')?.textContent || '';
      return { kpiCount, catBars, called, hasName: certText.includes('5학년 2반 김마음') };
    } finally {
      window.print = origPrint;
      document.body.classList.remove('printing-portfolio');
    }
  });
  check(
    growthReportCheck.kpiCount === 4 && growthReportCheck.catBars === 8 && growthReportCheck.called && growthReportCheck.hasName,
    '성장 리포트(KPI 4종 · 8개 영역 막대) 및 A4 마음잇기 수료증 인쇄',
  );

  // 2) 🕊️ 우리 반 '좋은 말 약속판' 저장 · 백업 연동 · A4 인쇄 · 1080x1080 PNG
  await page.click('#open-pledge-modal-btn');
  await page.waitForSelector('#pledge-modal:not(.hidden)');
  await page.fill('#pledge-class-input', '5학년 2반');
  await page.fill('#pledge-lines-input', '끝까지 귀 기울여 들어요.\n화가 나도 나-전달법으로 말해요.\n단톡방에서도 서로 배려해요.');
  await page.click('#save-pledge-btn');
  const pledgeCheck = await page.evaluate(() => {
    const backup = buildBackupPayload();
    const canvas = window.HeartConnecting.renderClassPledgeCanvas({
      className: '5학년 2반',
      pledges: ['끝까지 귀 기울여 들어요.', '화가 나도 나-전달법으로 말해요.'],
    });
    const pngUrl = canvas ? canvas.toDataURL('image/png') : '';
    const origPrint = window.print;
    let called = false;
    window.print = () => { called = true; };
    try {
      document.getElementById('print-pledge-btn')?.click();
      const printText = document.querySelector('#print-portfolio .pledge-print-page')?.textContent || '';
      return {
        inBackup: backup.data.classPledge?.className === '5학년 2반',
        validPng: Boolean(canvas && canvas.width === 1080 && canvas.height === 1080 && pngUrl.startsWith('data:image/png;base64,') && pngUrl.length > 5000),
        called,
        hasPledgeText: printText.includes('5학년 2반') && printText.includes('끝까지 귀 기울여 들어요'),
      };
    } finally {
      window.print = origPrint;
      document.body.classList.remove('printing-portfolio');
    }
  });
  check(
    pledgeCheck.inBackup && pledgeCheck.validPng && pledgeCheck.called && pledgeCheck.hasPledgeText,
    '우리 반 좋은 말 약속판 저장·백업 연동·A4 인쇄·1080x1080 PNG 생성',
  );

  // 3) 🔔 효과음 무음 토글 영속성 & ⚡ 우리 반 상황 5초 빠른 템플릿
  await page.click('#settings-btn');
  await page.click('#sound-toggle-btn');
  const soundOffState = await page.evaluate(() => ({
    label: document.getElementById('sound-toggle-btn')?.textContent || '',
    pressed: document.getElementById('sound-toggle-btn')?.getAttribute('aria-pressed'),
    saved: JSON.parse(localStorage.getItem('hc_settings') || '{}').soundEnabled,
  }));
  await page.click('#sound-toggle-btn');
  await page.click('#settings-btn');
  check(soundOffState.label.includes('꺼짐') && soundOffState.pressed === 'false' && soundOffState.saved === false, '설정 효과음 무음 토글 및 저장 영속성');

  await page.click('#open-custom-modal-btn');
  await page.waitForSelector('#custom-scenario-modal:not(.hidden)');
  await page.click('[data-custom-template="digital"]');
  const tplFilled = await page.evaluate(() => ({
    cat: document.getElementById('custom-category')?.value || '',
    title: document.getElementById('custom-title')?.value || '',
  }));
  await page.click('#cancel-custom-btn');
  check(tplFilled.cat === '온라인·디지털' && tplFilled.title.includes('단톡방'), '우리 반 상황 5초 빠른 템플릿 1탭 자동 입력');

  // 4) 🎯 3분 챌린지 영역별 도전 & 오답 즉시 복습 이동
  await page.click('#dash-challenge-btn');
  await page.waitForSelector('#challenge-modal:not(.hidden)');
  await page.selectOption('#challenge-cat-select', '온라인·디지털');
  await page.waitForTimeout(80);
  const chCatText = await page.textContent('#challenge-cat-badge');
  for (let i = 0; i < 5; i++) {
    const pickIdx = await page.evaluate((wantWrong) => {
      const title = document.getElementById('challenge-sc-title')?.textContent || '';
      const sc = window.HeartConnecting.getScenarios().find(s => s.title === title);
      const btns = [...document.querySelectorAll('#challenge-choices .challenge-choice-btn')];
      if (!sc || btns.length < 2) return 0;
      const harshIdx = btns.findIndex(b => (b.textContent || '').includes(sc.compare.harsh));
      const kindIdx = harshIdx === 0 ? 1 : 0;
      return wantWrong && harshIdx >= 0 ? harshIdx : kindIdx;
    }, i === 0);
    await page.locator('#challenge-choices .challenge-choice-btn').nth(pickIdx).click();
    await page.click('#challenge-next-btn');
  }
  await page.waitForSelector('#challenge-result-view:not(.hidden)');
  const wrongReviewCheck = await page.evaluate(() => ({
    catOk: document.getElementById('challenge-cat-select')?.value === '온라인·디지털',
    wrongVisible: !document.getElementById('challenge-wrong-wrap')?.classList.contains('hidden'),
    wrongBtnCount: document.querySelectorAll('#challenge-wrong-list .challenge-review-btn').length,
  }));
  check(chCatText === '온라인·디지털' && wrongReviewCheck.catOk && wrongReviewCheck.wrongVisible && wrongReviewCheck.wrongBtnCount === 1, '3분 챌린지 영역별 도전(온라인·디지털) 및 오답 복습 1클릭 이동 준비');
  await page.click('#challenge-wrong-list .challenge-review-btn');
  await page.waitForSelector('#practice:not(.hidden)');

  // 5) 🌡️ Step 3 실시간 따뜻한 말 온도계(너-전달법 → 1탭 다듬기 → 100℃) & 🔗 Step 3→4 내 말 분기 연동
  await page.click('.wiz-step-btn[data-wiz-target="3"]');
  await page.evaluate(() => {
    const det = document.querySelector('.manual-steps-details');
    if (det) det.open = true;
  });
  await page.fill('#step-input', '너 때문이야! 네가 맨날 내 말 끊잖아!');
  await page.waitForTimeout(80);
  const coachCold = await page.evaluate(() => ({
    isCold: document.getElementById('speech-coach-box')?.classList.contains('is-cold'),
    fixVisible: !document.getElementById('speech-coach-fix-btn')?.classList.contains('hidden'),
  }));
  await page.click('#speech-coach-fix-btn');
  await page.waitForTimeout(80);
  const coachPerfect = await page.evaluate(() => ({
    isPerfect: document.getElementById('speech-coach-box')?.classList.contains('is-perfect'),
    label: document.getElementById('speech-coach-label')?.textContent || '',
  }));
  check(coachCold.isCold && coachCold.fixVisible && coachPerfect.isPerfect && coachPerfect.label.includes('100°C'), 'Step 3 실시간 따뜻한 말 온도계(22℃ 감지 → 1탭 다듬기 → 100℃)');

  await page.click('.wiz-step-btn[data-wiz-target="4"]');
  await page.waitForTimeout(80);
  const hasUserDraftChoice = await page.isVisible('#branch-sim-choices [data-branch-choice="user_custom"]');
  if (hasUserDraftChoice) {
    await page.click('#branch-sim-choices [data-branch-choice="user_custom"]');
  }
  const branchUserTurn2 = await page.textContent('#branch-sim-stage-badge');
  check(hasUserDraftChoice && branchUserTurn2.includes('2턴'), 'Step 3 내 말 → Step 4 2턴 분기 대화 1번 선택지 직접 실험 및 2턴 진행');

  // 6) 🖥️ 16:9 전자칠판 바 원스톱 수업 컨트롤(듣기 · 룰렛 뽑기 · 5분 타이머) & v11 📊 손들기 투표 바
  await page.click('#board-mode-btn');
  await page.waitForSelector('#board-step-bar:not(.hidden)');
  await page.click('#board-timer5-btn');
  const boardTimerVisible = await page.isVisible('#floating-timer');
  await page.click('#board-roulette-btn');
  await page.waitForSelector('#roulette-modal:not(.hidden)');
  await page.click('#close-roulette-modal-btn');

  // v11: 전자칠판 손들기 투표 바 (+1/+5 집계 · 기분 공감 전환 · 초기화 · P 단축키 닫기)
  await page.click('#board-poll-toggle-btn');
  await page.waitForSelector('#board-poll-panel:not(.hidden)');
  await page.click('[data-poll-vote="kind"][data-poll-delta="5"]');
  await page.click('[data-poll-vote="harsh"][data-poll-delta="1"]');
  const pollCompareText = await page.textContent('#board-poll-panel');
  await page.click('[data-poll-mode="emotion"]');
  const pollEmotionCount = await page.locator('#board-poll-rows .board-poll-row').count();
  await page.click('#board-poll-reset-btn');
  const pollAfterReset = await page.textContent('#board-poll-total');
  await page.keyboard.press('p');
  const pollClosedByKey = await page.evaluate(() => document.getElementById('board-poll-panel')?.classList.contains('hidden'));
  check(
    (pollCompareText || '').includes('총 6명') && pollEmotionCount === 4 && (pollAfterReset || '').includes('총 0명') && pollClosedByKey,
    'v11 전자칠판 손들기 투표 바(+5/+1 집계·모드 전환·초기화·P 단축키)',
  );

  await page.click('#board-exit-btn');
  await page.click('#timer-close-btn');
  check(boardTimerVisible, '16:9 전자칠판 바 원스톱 컨트롤(타이머·룰렛) 정상 동작');

  // ===== v11 신규 기능 종합 검증 (10초 호흡 · 3초 말하기 · 가정 가이드 · 정원 코칭 · 주간 미션 · / 검색 단축키) =====
  // 1) 🌬️ Step 1 화나 체크인 → 10초 호흡 버튼 강조 → 시작
  await page.click('.wiz-step-btn[data-wiz-target="1"]');
  await page.click('.checkin-chip[data-feeling="화나"]');
  const breathingSuggested = await page.evaluate(() => document.getElementById('open-breathing-btn')?.classList.contains('is-suggested'));
  await page.click('#open-breathing-btn');
  await page.waitForSelector('#breathing-box:not(.hidden)');
  await page.click('#breathing-start-btn');
  await page.waitForTimeout(80);
  const breathingRunning = await page.evaluate(() => ({
    label: document.getElementById('breathing-phase-label')?.textContent || '',
    running: document.getElementById('breathing-orb')?.classList.contains('is-inhale') || document.getElementById('breathing-box')?.classList.contains('is-running'),
  }));
  check(breathingSuggested && breathingRunning.label.includes('들이쉬'), `v11 Step 1 10초 숨 고르기 추천 강조 및 호흡 시작 (${breathingRunning.label})`);

  // 2) 🔊 Step 3 내 말 들어보기 & 🎤 3초 소리 내어 말하기 연습
  await page.click('.wiz-step-btn[data-wiz-target="3"]');
  const coachBtnsEnabled = await page.evaluate(() => ({
    ttsDisabled: document.getElementById('speech-coach-tts-btn')?.disabled,
    speakDisabled: document.getElementById('speech-coach-speak-btn')?.disabled,
  }));
  await page.click('#speech-coach-speak-btn');
  await page.waitForTimeout(80);
  const rehearsalText = await page.textContent('#speech-coach-rehearsal-status');
  check(!coachBtnsEnabled.ttsDisabled && !coachBtnsEnabled.speakDisabled && (rehearsalText || '').includes('말해'), `v11 Step 3 내 말 듣기·3초 소리 내어 말하기 활성화 (${rehearsalText})`);

  // 홈 복귀 → '/' 키보드 검색 단축키 → 교사용 가정 연계 가이드 A4 → 정원 1클릭 코칭 → 클릭형 주간 미션
  await page.click('#back-btn');
  await page.waitForSelector('#intro:not(.hidden)');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('/');
  const searchFocusedBySlash = await page.evaluate(() => document.activeElement?.id === 'search-input');
  await page.evaluate(() => document.activeElement?.blur());
  check(searchFocusedBySlash, 'v11 홈 화면 / 단축키로 검색창 즉시 포커스');

  // 3) 👨‍👩‍👧 교사용 가정 연계 A4 대화 가이드 모달 & 1페이지 인쇄
  await page.click('#open-family-guide-btn');
  await page.waitForSelector('#family-guide-modal:not(.hidden)');
  await page.fill('#family-school-input', '행복초 5학년 2반');
  const familyPrintCheck = await page.evaluate(() => {
    const origPrint = window.print;
    let called = false;
    window.print = () => { called = true; };
    try {
      document.getElementById('print-family-guide-btn')?.click();
      return {
        called,
        hasPage: Boolean(document.querySelector('#print-portfolio .family-print-page')),
        hasQr: Boolean(document.querySelector('#print-portfolio .family-print-page svg.scenario-qr-svg')),
        hasSchool: (document.querySelector('#print-portfolio .family-print-page')?.textContent || '').includes('행복초 5학년 2반'),
      };
    } finally {
      window.print = origPrint;
      document.body.classList.remove('printing-portfolio');
    }
  });
  check(familyPrintCheck.called && familyPrintCheck.hasPage && familyPrintCheck.hasQr && familyPrintCheck.hasSchool, 'v11 교사용 가정 연계 A4 대화 가이드 모달 및 QR 포함 인쇄');

  // 4) 🌱 마음 정원 1클릭 코칭 CTA & 🗓️ 클릭형 주간 미션 칩
  const gardenCtaCat = await page.evaluate(() => {
    const btn = document.getElementById('garden-next-cat-btn');
    return btn && !btn.classList.contains('hidden') ? btn.dataset.cat : '';
  });
  check(Boolean(gardenCtaCat), `v11 마음 정원 다음 미개화 영역 코칭 CTA 표시 (${gardenCtaCat})`);
  if (gardenCtaCat) {
    await page.click('#garden-next-cat-btn');
    await page.waitForSelector('#practice:not(.hidden)');
    const openedCat = await page.textContent('#scenario-meta .cat-badge');
    check(openedCat === gardenCtaCat, `v11 마음 정원 코칭 CTA 클릭 → [${gardenCtaCat}] 영역 바로 진입`);
    await page.click('#back-btn');
    await page.waitForSelector('#intro:not(.hidden)');
  }

  await page.locator('#weekly-mission-list .weekly-mission-chip').first().click();
  await page.waitForTimeout(100);
  const missionActionOk = await page.evaluate(() => {
    const inPractice = !document.getElementById('practice')?.classList.contains('hidden');
    const inChallenge = !document.getElementById('challenge-modal')?.classList.contains('hidden');
    return inPractice || inChallenge;
  });
  check(missionActionOk, 'v11 이번 주 마음 미션 칩 1클릭 즉시 실행');

  // ===== v12 신규 기능 종합 검증 (8영역 가정·방과 후 · Step 3 초기화/컴팩트 온도계 · Step 4 퀵점프/아코디언 · 닫기 가능 토스트 · 교사 수업진도/일지 · 리포트 영역/배지 클릭 · 자유 나-전달법 스튜디오 · 14일 스트릭 · 챌린지 60초·키보드) =====
  // 미션 클릭으로 열린 화면을 첫 화면(#intro)으로 복귀
  if (await page.evaluate(() => !document.getElementById('challenge-modal')?.classList.contains('hidden'))) {
    await page.click('#close-challenge-btn');
    await page.waitForTimeout(50);
  }
  if (await page.evaluate(() => !document.getElementById('practice')?.classList.contains('hidden'))) {
    await page.click('#back-btn');
    await page.waitForSelector('#intro:not(.hidden)');
  }

  // v12-1) 🏠 8번째 영역 '가정·방과 후' 20종 필터 & 진입 (B5)
  await page.click('.filter-btn[data-category="가정·방과 후"]');
  await page.waitForTimeout(80);
  const homeCatInfo = await page.textContent('#progress-info');
  check((homeCatInfo || '').includes('총 20개'), `v12 가정·방과 후 20종 필터 확인 (${homeCatInfo})`);
  await page.locator('#scenario-list .scenario-item').first().click();
  await page.waitForSelector('#practice:not(.hidden)');

  // v12-2) Step 3 1클릭 초기화(#asm-reset-btn) & 컴팩트 말 온도계 중복 제거 (A3) + 닫기 가능 토스트 (A5)
  await page.click('.wiz-step-btn[data-wiz-target="3"]');
  await page.click('[data-asm-feeling="서운했어"]');
  await page.waitForTimeout(60);
  const step3CompactOk = await page.evaluate(() => {
    const previewVisible = !document.getElementById('assembler-preview')?.classList.contains('hidden');
    const summaryCompact = document.getElementById('dialogue-summary')?.classList.contains('is-compact-bar');
    return previewVisible && Boolean(summaryCompact);
  });
  await page.click('#asm-reset-btn');
  await page.waitForTimeout(60);
  const step3ResetOk = await page.evaluate(() => ({
    previewHidden: Boolean(document.getElementById('assembler-preview')?.classList.contains('hidden')),
    summaryHidden: Boolean(document.getElementById('dialogue-summary')?.classList.contains('hidden')),
    toastShown: !document.getElementById('toast')?.classList.contains('hidden'),
  }));
  await page.click('#toast-close-btn');
  await page.waitForTimeout(40);
  const toastDismissed = await page.evaluate(() => Boolean(document.getElementById('toast')?.classList.contains('hidden')));
  check(step3CompactOk && step3ResetOk.previewHidden && step3ResetOk.summaryHidden, 'v12 Step 3 컴팩트 말 온도계 전환 및 1클릭 초기화');
  check(step3ResetOk.toastShown && toastDismissed, 'v12 닫기 버튼(✕) 클릭 시 토스트 즉시 닫힘');

  // v12-3) Step 4 퀵 점프 3종 & 접이식 추가 안내 기본 접힘 (A4)
  await page.click('.wiz-step-btn[data-wiz-target="4"]');
  const step4V12Check = await page.evaluate(() => ({
    jumpChips: document.querySelectorAll('#step4-quick-jump .step4-jump-chip').length,
    guideClosedByDefault: !document.getElementById('step4-guide-details')?.open,
  }));
  check(step4V12Check.jumpChips === 3 && step4V12Check.guideClosedByDefault, 'v12 Step 4 퀵 점프 바(3칩) 및 추가 안내 기본 접힘');

  // v12-4) 🏫 교사용 수업 진도 체크 · 🏫 수업함 뱃지 · 수업 전만 필터 · A4 수업 일지 인쇄 (B3)
  if (!(await page.isChecked('#teacher-mode'))) {
    await page.click('.switch-pill');
    await page.waitForTimeout(50);
  }
  await page.click('#class-taught-btn');
  await page.waitForTimeout(60);
  const taughtBtnState = await page.evaluate(() => ({
    active: Boolean(document.getElementById('class-taught-btn')?.classList.contains('active')),
    text: document.getElementById('class-taught-btn')?.textContent || '',
  }));
  await page.click('#back-btn');
  await page.waitForSelector('#intro:not(.hidden)');
  const taughtCardBadge = await page.locator('#scenario-list .taught-badge').count();
  await page.click('#status-untaught-btn');
  await page.waitForTimeout(60);
  const untaughtInfo = await page.textContent('#progress-info');
  await page.click('.status-filter-btn[data-status="all"]');
  await page.click('.filter-btn[data-category="all"]');
  await page.waitForTimeout(60);
  await page.click('#open-class-log-btn');
  await page.waitForSelector('#class-log-modal:not(.hidden)');
  const classLogCheck = await page.evaluate(() => {
    const items = document.querySelectorAll('#class-log-list .class-log-item').length;
    const origPrint = window.print;
    let called = false;
    window.print = () => { called = true; };
    try {
      document.getElementById('print-class-log-btn')?.click();
      const hasPage = Boolean(document.querySelector('#print-portfolio .class-log-print-page'));
      const modalAutoClosed = Boolean(document.getElementById('class-log-modal')?.classList.contains('hidden'));
      return { items, called, hasPage, modalAutoClosed };
    } finally {
      window.print = origPrint;
      document.body.classList.remove('printing-portfolio');
    }
  });
  check(
    taughtBtnState.active && taughtBtnState.text.includes('수업 완료') && taughtCardBadge >= 1 && (untaughtInfo || '').includes('총 19개'),
    `v12 교사 수업 진도 체크·카드 🏫 수업함 뱃지·수업 전만 필터(${untaughtInfo})`,
  );
  check(classLogCheck.items >= 1 && classLogCheck.called && classLogCheck.hasPage && classLogCheck.modalAutoClosed, 'v12 우리 반 수업 진도 & 창체·인성 일지 모달 및 A4 인쇄');

  // v12-5) 📈 성장 리포트 스트릭 박스 · 클릭형 배지 힌트 · 클릭형 영역 막대 바로 연습 (A6)
  await page.click('#open-growth-report-btn');
  await page.waitForSelector('#growth-report-modal:not(.hidden)');
  const streakBoxText = await page.textContent('#report-streak-box');
  await page.locator('#report-badge-grid .report-badge-chip').first().click();
  const badgeHintState = await page.evaluate(() => ({
    visible: !document.getElementById('report-badge-hint')?.classList.contains('hidden'),
    text: document.getElementById('report-badge-hint')?.textContent || '',
  }));
  await page.click('.report-cat-row[data-report-cat="가정·방과 후"]');
  await page.waitForSelector('#practice:not(.hidden)');
  const jumpedCat = await page.textContent('#scenario-meta .cat-badge');
  await page.click('#back-btn');
  await page.waitForSelector('#intro:not(.hidden)');
  check(Boolean((streakBoxText || '').trim()) && badgeHintState.visible && badgeHintState.text.length > 5 && jumpedCat === '가정·방과 후', 'v12 성장 리포트 스트릭·배지 조건 힌트·8개 영역 클릭 바로 연습');

  // v12-6) ✍️ 자유 고민 나-전달법 스튜디오 프리셋 · 1080x1080 PNG · A4 화해 쪽지 인쇄 (B1)
  await page.click('#dash-studio-btn');
  await page.waitForSelector('#studio-modal:not(.hidden)');
  await page.click('[data-studio-preset="home_sibling"]');
  await page.waitForTimeout(80);
  const studioCheck = await page.evaluate(() => {
    const out = document.getElementById('studio-output-text')?.textContent || '';
    const canvas = window.HeartConnecting.renderStudioCardCanvas({
      recipient: '동생에게',
      message: out,
      tempLabel: '92°C · 따뜻한 말',
    });
    const pngUrl = canvas ? canvas.toDataURL('image/png') : '';
    const origPrint = window.print;
    let called = false;
    window.print = () => { called = true; };
    try {
      document.getElementById('studio-print-btn')?.click();
      const hasPrint = Boolean(document.querySelector('#print-portfolio .studio-print-page'));
      const modalAutoClosed = Boolean(document.getElementById('studio-modal')?.classList.contains('hidden'));
      return { out, pngOk: pngUrl.startsWith('data:image/png;base64,') && pngUrl.length > 5000, called, hasPrint, modalAutoClosed };
    } finally {
      window.print = origPrint;
      document.body.classList.remove('printing-portfolio');
    }
  });
  check(studioCheck.out.includes('화가 났어') && studioCheck.pngOk && studioCheck.called && studioCheck.hasPrint && studioCheck.modalAutoClosed, 'v12 자유 고민 나-전달법 스튜디오(프리셋·PNG 카드·A4 화해 쪽지 인쇄)');

  // v12-7) 🔥 14일 연속 연습 스트릭 캘린더 오늘 도장 확인 (B2)
  const streakWidgetCheck = await page.evaluate(() => ({
    cells: document.querySelectorAll('#streak-calendar-row .streak-day').length,
    todayDone: Boolean(document.querySelector('#streak-calendar-row .streak-day.is-today.is-done')),
  }));
  check(streakWidgetCheck.cells === 14 && streakWidgetCheck.todayDone, 'v12 14일 연속 연습 스트릭 캘린더 렌더링 및 오늘 활동 도장 자동 반영');

  // v12-8) 🎯 3분 챌린지 60초 타임어택 모드 + 키보드 1/2/Enter 풀이 (B4)
  await page.click('#dash-challenge-btn');
  await page.waitForSelector('#challenge-modal:not(.hidden)');
  await page.click('#challenge-speed-btn');
  await page.waitForTimeout(60);
  const speedTimerVisible = await page.evaluate(() => {
    const pill = document.getElementById('challenge-timer-pill');
    return Boolean(pill && !pill.classList.contains('hidden') && (pill.textContent || '').includes('⏱'));
  });
  await page.keyboard.press('1');
  await page.waitForTimeout(60);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(60);
  const nextProgressText = await page.textContent('#challenge-progress-pill');
  await page.click('#close-challenge-btn');
  check(speedTimerVisible && (nextProgressText || '').includes('2 / 5'), `v12 챌린지 60초 타임어택 타이머 및 키보드 1/Enter 빠른 풀이 (${nextProgressText})`);

  // v12-9) 🔒 공용 기기 핵심 안전성 회귀 검증:
  // '다음 학생 시작' 클릭 시 ① 이전 학생의 스튜디오 고민 입력·미리보기·수료증 이름·성찰·인쇄 DOM은 100% 비우고
  // ② 교사가 만든 우리 반 상황·수업 체크·학급 약속은 100% 보존되는지(일반 모드 + 공용 기기 모드 + 새로고침) 검증
  await page.click('#dash-studio-btn');
  await page.waitForSelector('#studio-modal:not(.hidden)');
  await page.fill('#studio-recipient-input', '민수에게');
  await page.fill('#studio-raw-input', '이전 학생 A의 민감한 실제 고민 초안');
  await page.fill('#studio-fact-input', '쉬는 시간에 내 비밀을 다른 친구들에게 말했을 때');
  await page.locator('#studio-feeling-chips [data-studio-feeling="속상했어"]').click();
  await page.fill('#studio-request-input', '비밀은 꼭 지켜 줬으면 좋겠어');
  await page.waitForTimeout(60);
  await page.click('#close-studio-modal-btn');

  // 일반 모드에서 '다음 학생 시작' 실행
  await page.click('#settings-btn');
  await page.click('#next-student-btn');
  await page.waitForSelector('#intro:not(.hidden)');
  await page.waitForTimeout(80);

  const afterStudentSwitch = await page.evaluate(() => {
    const teacherKeys = new Set(['hc_custom_scenarios', 'hc_class_taught', 'hc_class_pledge']);
    const remainingStudentKeys = Object.keys(localStorage).filter(
      k => k.startsWith('hc_') && k !== 'hc_settings' && k !== 'hc_migrated_v2' && !teacherKeys.has(k)
    );
    return {
      remainingStudentKeys,
      studioRecipient: document.getElementById('studio-recipient-input')?.value || '',
      studioRaw: document.getElementById('studio-raw-input')?.value || '',
      studioFact: document.getElementById('studio-fact-input')?.value || '',
      studioReq: document.getElementById('studio-request-input')?.value || '',
      studioOut: document.getElementById('studio-output-text')?.textContent || '',
      studioActiveChips: document.querySelectorAll('#studio-feeling-chips .active').length,
      certName: document.getElementById('cert-student-name')?.value || '',
      printPortHtml: (document.getElementById('print-portfolio')?.innerHTML || '').trim(),
      customCount: JSON.parse(localStorage.getItem('hc_custom_scenarios') || '[]').length,
      taughtCount: Object.keys(JSON.parse(localStorage.getItem('hc_class_taught') || '{}')).length,
      pledgeClass: JSON.parse(localStorage.getItem('hc_class_pledge') || '{}').className || '',
      taughtBadgeText: document.getElementById('class-taught-badge')?.textContent || '',
      customBadgeVisible: !document.getElementById('custom-cat-btn')?.classList.contains('hidden'),
    };
  });
  check(
    afterStudentSwitch.remainingStudentKeys.length === 0
      && afterStudentSwitch.studioRecipient === '친구에게'
      && afterStudentSwitch.studioRaw === ''
      && afterStudentSwitch.studioFact === ''
      && afterStudentSwitch.studioReq === ''
      && !afterStudentSwitch.studioOut.includes('비밀')
      && afterStudentSwitch.studioActiveChips === 0
      && afterStudentSwitch.certName === ''
      && afterStudentSwitch.printPortHtml === '',
    `공용 기기 '다음 학생 시작' 시 스튜디오 고민 입력·미리보기·수료증 이름·인쇄 DOM·학생 키 완전 삭제`,
  );
  check(
    afterStudentSwitch.customCount >= 2
      && afterStudentSwitch.taughtCount >= 1
      && afterStudentSwitch.pledgeClass === '5학년 2반'
      && Number(afterStudentSwitch.taughtBadgeText) >= 1
      && afterStudentSwitch.customBadgeVisible,
    `공용 기기 '다음 학생 시작' 후 교사 자료(우리 반 상황 ${afterStudentSwitch.customCount}개·수업 체크 ${afterStudentSwitch.taughtCount}개·학급 약속 '${afterStudentSwitch.pledgeClass}') 100% 보존`,
  );

  // 공용 기기(기록 안 함) 모드를 켠 뒤, 두 번째 학생이 스튜디오 입력 → 배너의 '👤 다음 학생 시작' 클릭 → 새로고침까지 교사 자료 유지 & 고민 삭제 재검증
  await page.click('#settings-btn');
  await page.click('label:has(#memory-mode)');
  await page.click('#settings-btn');
  await page.waitForSelector('#shared-device-banner:not(.hidden)');
  await page.click('#welcome-studio-btn');
  await page.waitForSelector('#studio-modal:not(.hidden)');
  await page.fill('#studio-raw-input', '학생 B의 공용 기기 모드 고민');
  await page.fill('#studio-fact-input', '단톡방에서 나만 빼고 얘기했을 때');
  await page.click('#close-studio-modal-btn');
  await page.click('#banner-next-student-btn');
  await page.waitForTimeout(80);
  await page.click('#welcome-studio-btn');
  await page.waitForSelector('#studio-modal:not(.hidden)');
  const reopenedStudioAfterBannerSwitch = await page.evaluate(() => ({
    raw: document.getElementById('studio-raw-input')?.value || '',
    fact: document.getElementById('studio-fact-input')?.value || '',
    out: document.getElementById('studio-output-text')?.textContent || '',
    customVisibleInMemoryMode: !document.getElementById('custom-cat-btn')?.classList.contains('hidden'),
  }));
  await page.click('#close-studio-modal-btn');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#scenario-list .scenario-item', { timeout: 8000 });
  const afterMemoryReload = await page.evaluate(() => ({
    customCount: JSON.parse(localStorage.getItem('hc_custom_scenarios') || '[]').length,
    taughtCount: Object.keys(JSON.parse(localStorage.getItem('hc_class_taught') || '{}')).length,
    pledgeClass: JSON.parse(localStorage.getItem('hc_class_pledge') || '{}').className || '',
    customTabVisible: !document.getElementById('custom-cat-btn')?.classList.contains('hidden'),
  }));
  check(
    reopenedStudioAfterBannerSwitch.raw === ''
      && reopenedStudioAfterBannerSwitch.fact === ''
      && !reopenedStudioAfterBannerSwitch.out.includes('단톡방')
      && reopenedStudioAfterBannerSwitch.customVisibleInMemoryMode
      && afterMemoryReload.customCount >= 2
      && afterMemoryReload.taughtCount >= 1
      && afterMemoryReload.pledgeClass === '5학년 2반'
      && afterMemoryReload.customTabVisible,
    '공용 기기(기록 안 함) 모드 배너 전환 후에도 고민 입력 재오픈 시 0건·새로고침 후 교사 자료 3종 100% 유지',
  );

  // v13-1) 🔒 학생 전환 후 브라우저 '뒤로 가기' 2회 연타해도 이전 학생 시나리오 미재오픈 + #branch-sim-choices 비움 검증
  await page.locator('#scenario-list .scenario-item').nth(0).click();
  await page.waitForSelector('#practice:not(.hidden)');
  await page.click('.wiz-step-btn[data-wiz-target="4"]');
  await page.click('#next-random-btn');
  await page.waitForTimeout(80);
  await page.click('#banner-next-student-btn');
  await page.waitForSelector('#intro:not(.hidden)');
  await page.goBack().catch(() => {});
  await page.waitForTimeout(100);
  await page.goBack().catch(() => {});
  await page.waitForTimeout(100);
  const backBlockedState = await page.evaluate(() => ({
    hash: location.hash,
    inPractice: !document.getElementById('practice')?.classList.contains('hidden'),
    branchChoicesEmpty: (document.getElementById('branch-sim-choices')?.innerHTML || '').trim() === '',
  }));
  check(
    backBlockedState.hash === '' && !backBlockedState.inPractice && backBlockedState.branchChoicesEmpty,
    '학생 전환 후 브라우저 뒤로 가기 연타 시 이전 학생 시나리오 차단 및 분기 선택지 DOM 완전 비움',
  );

  // v13-2) ⌨️ WAI-ARIA role="tablist" ArrowRight / Home 키보드 탐색 검증
  await page.locator('#category-filter .filter-btn[data-category="all"]').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(60);
  const tabAfterArrowRight = await page.evaluate(() => document.activeElement?.dataset?.category || '');
  await page.keyboard.press('Home');
  await page.waitForTimeout(60);
  const tabAfterHome = await page.evaluate(() => document.activeElement?.dataset?.category || '');
  check(tabAfterArrowRight === 'recommended' && tabAfterHome === 'all', `WAI-ARIA tablist ArrowRight/Home 키보드 탐색 (${tabAfterArrowRight} → ${tabAfterHome})`);

  // v13-3) 📋 수업 체크 0건 빈 상태에서 수업 일지 복사·CSV·인쇄 버튼 비활성화 검증
  await page.evaluate(() => localStorage.removeItem('hc_class_taught'));
  if (!(await page.isChecked('#teacher-mode'))) await page.click('.switch-pill');
  await page.click('#open-class-log-btn');
  await page.waitForSelector('#class-log-modal:not(.hidden)');
  const emptyLogDisabled = await page.evaluate(() => ({
    copyDisabled: Boolean(document.getElementById('copy-class-log-btn')?.disabled),
    csvDisabled: Boolean(document.getElementById('csv-class-log-btn')?.disabled),
    printDisabled: Boolean(document.getElementById('print-class-log-btn')?.disabled),
  }));
  await page.click('#close-class-log-btn');
  check(emptyLogDisabled.copyDisabled && emptyLogDisabled.csvDisabled && emptyLogDisabled.printDisabled, '수업 일지 0건 빈 상태에서 복사·CSV·인쇄 버튼 비활성화');

  // ===== v14 종합 E2E 회귀 검증 (v14-1 ~ v14-7) =====
  // 앞선 공용 기기 모드 검증에서 켜둔 memoryMode를 해제해 교사·일반 학생 기기 상태로 전환
  await page.click('#settings-btn');
  if (await page.isChecked('#memory-mode')) {
    await page.click('label:has(#memory-mode)');
  }
  await page.click('#settings-btn');

  // v14-2) 🖼️ 포스터 QR & 상황 QR '?shared=1' 공용 태블릿 안전 링크 토글
  await page.click('#open-poster-modal-btn');
  await page.waitForSelector('#poster-modal:not(.hidden)');
  const posterQrBefore = await page.evaluate(() => document.querySelector('#poster-preview-box svg')?.outerHTML || '');
  await page.check('#poster-shared-toggle');
  const posterQrAfter = await page.evaluate(() => document.querySelector('#poster-preview-box svg')?.outerHTML || '');
  await page.uncheck('#poster-shared-toggle');
  await page.click('#close-poster-modal-btn');
  check(Boolean(posterQrBefore) && Boolean(posterQrAfter) && posterQrBefore !== posterQrAfter, 'v14-2A 포스터 QR 공용 태블릿 안전 링크(?shared=1) 토글 시 SVG 실시간 갱신');

  // v14-3) 🖥️ 16:9 전자칠판 ↔ 수업 체크 + 3줄 판서 메모 → 수업 일지 1줄 메모 편집 & CSV 활성화
  await page.locator('#scenario-list .scenario-item').first().click();
  await page.waitForSelector('#practice:not(.hidden)');
  await page.click('#scenario-qr-btn');
  await page.waitForSelector('#scenario-qr-modal:not(.hidden)');
  const scQrBefore = await page.evaluate(() => document.querySelector('#scenario-qr-box svg')?.outerHTML || '');
  await page.check('#scenario-qr-shared-toggle');
  const scQrAfter = await page.evaluate(() => ({
    svg: document.querySelector('#scenario-qr-box svg')?.outerHTML || '',
    note: document.getElementById('scenario-qr-note')?.textContent || '',
  }));
  await page.click('#close-scenario-qr-btn');
  check(Boolean(scQrBefore) && scQrAfter.svg !== scQrBefore && scQrAfter.note.includes('?shared=1'), 'v14-2B 상황 QR 공용 태블릿 안전 링크(?shared=1) 토글 시 QR·안내 실시간 갱신');

  await page.click('#board-mode-btn');
  await page.waitForSelector('#board-step-bar:not(.hidden)');
  await page.click('#board-memo-toggle-btn');
  await page.waitForSelector('#board-memo-panel:not(.hidden)');
  await page.fill('#board-memo-input', '5학년 2반 판서: 상대 입장 먼저 듣기');
  await page.click('#board-memo-save-btn');
  const boardTaughtAfterMemo = await page.evaluate(() => ({
    text: document.getElementById('board-taught-btn')?.textContent || '',
    active: Boolean(document.getElementById('board-taught-btn')?.classList.contains('active')),
  }));
  await page.click('#board-exit-btn');
  await page.click('#back-btn');
  await page.waitForSelector('#intro:not(.hidden)');

  await page.click('#open-class-log-btn');
  await page.waitForSelector('#class-log-modal:not(.hidden)');
  const logMemoInit = await page.evaluate(() => ({
    noteVal: document.querySelector('#class-log-list .class-log-note-input')?.value || '',
    csvEnabled: !document.getElementById('csv-class-log-btn')?.disabled,
  }));
  await page.fill('#class-log-list .class-log-note-input', '수정된 1줄 관찰 메모 테스트');
  await page.dispatchEvent('#class-log-list .class-log-note-input', 'change');
  await page.click('#close-class-log-btn');
  await page.click('#open-class-log-btn');
  await page.waitForSelector('#class-log-modal:not(.hidden)');
  const logMemoPersisted = await page.evaluate(() => document.querySelector('#class-log-list .class-log-note-input')?.value || '');
  await page.click('#close-class-log-btn');
  check(
    boardTaughtAfterMemo.active && boardTaughtAfterMemo.text.includes('수업 완료')
      && logMemoInit.noteVal === '5학년 2반 판서: 상대 입장 먼저 듣기'
      && logMemoInit.csvEnabled
      && logMemoPersisted === '수정된 1줄 관찰 메모 테스트',
    'v14-3 전자칠판 3줄 판서 메모→수업 일지 반영·1줄 메모 편집 영속·CSV 활성화'
  );

  // v14-4) 💬 Step 3 🙏 미안했어 / 😟 당황했어 감정 칩 & 배려·사과 사과 문장 조립
  const apologyScenarioId = await page.evaluate(() => {
    const found = window.HeartConnecting.getScenarios().find(s => s.teaching?.emotion === '배려·사과');
    return found ? found.id : '';
  });
  check(Boolean(apologyScenarioId), `v14-4 배려·사과 시나리오 존재 (${apologyScenarioId})`);
  await page.evaluate((id) => { location.hash = `#scenario=${id}`; }, apologyScenarioId);
  await page.waitForSelector('#practice:not(.hidden)');
  await page.click('.wiz-step-btn[data-wiz-target="3"]');
  const step3ApologyCheck = await page.evaluate(() => ({
    feelingChipCount: document.querySelectorAll('#asm-feeling-chips .asm-chip').length,
    hasSorryChip: Boolean(document.querySelector('[data-asm-feeling="미안했어"]')),
    hasFlusteredChip: Boolean(document.querySelector('[data-asm-feeling="당황했어"]')),
    reqLabel: document.getElementById('asm-request-label')?.textContent || '',
  }));
  await page.click('[data-asm-feeling="미안했어"]');
  await page.locator('#asm-request-chips .asm-chip').first().click();
  const assembledApology = await page.textContent('#assembler-preview');
  check(
    step3ApologyCheck.feelingChipCount === 8
      && step3ApologyCheck.hasSorryChip
      && step3ApologyCheck.hasFlusteredChip
      && step3ApologyCheck.reqLabel.includes('사과')
      && (assembledApology || '').includes('미안했어')
      && !(assembledApology || '').includes('앞으로는 앞으로는'),
    `v14-4 Step 3 사과·당황 칩(8종) 및 배려·사과 자연 문장 조립`
  );
  await page.click('#back-btn');
  await page.waitForSelector('#intro:not(.hidden)');

  // v14-5) ✍️ 스튜디오 상대 예상 반응 비교 카드 & ↺ 입력 비우기
  await page.click('#dash-studio-btn');
  await page.waitForSelector('#studio-modal:not(.hidden)');
  await page.locator('#studio-preset-bar [data-studio-preset]').first().click();
  const studioCompareVisible = await page.evaluate(() => ({
    visible: !document.getElementById('studio-reaction-compare')?.classList.contains('hidden'),
    hasHarsh: Boolean(document.querySelector('#studio-reaction-compare .reaction-col.is-harsh')),
    hasWarm: Boolean(document.querySelector('#studio-reaction-compare .reaction-col.is-warm')),
  }));
  await page.click('#studio-clear-btn');
  const studioAfterClear = await page.evaluate(() => ({
    rawVal: document.getElementById('studio-raw-input')?.value || '',
    factVal: document.getElementById('studio-fact-input')?.value || '',
    compareHidden: Boolean(document.getElementById('studio-reaction-compare')?.classList.contains('hidden')),
  }));
  await page.click('#close-studio-modal-btn');
  check(
    studioCompareVisible.visible && studioCompareVisible.hasHarsh && studioCompareVisible.hasWarm
      && studioAfterClear.rawVal === '' && studioAfterClear.factVal === '' && studioAfterClear.compareHidden,
    'v14-5 스튜디오 상대 예상 반응 비교 카드 표시 및 ↺ 입력 비우기 완전 초기화'
  );

  // v14-6) 🔍 오프라인 10가지 감정 돋보기 모달 & 감정 필터 1클릭 이동
  await page.click('#open-emotion-guide-btn');
  await page.waitForSelector('#emotion-guide-modal:not(.hidden)');
  const guideTabCount = await page.locator('#emotion-guide-tabs .emotion-guide-tab').count();
  await page.click('#emotion-guide-tabs [data-guide-tab="억울함"]');
  const guideSelectedName = await page.textContent('#emotion-guide-card .emotion-guide-name');
  await page.click('#emotion-guide-jump-btn');
  await page.waitForSelector('#emotion-guide-modal', { state: 'hidden' });
  const jumpedEmotionPill = await page.textContent('#active-emotion-pill');
  check(
    guideTabCount === 10 && guideSelectedName?.trim() === '억울함' && jumpedEmotionPill?.trim() === '억울함',
    'v14-6 오프라인 10가지 감정 돋보기 10탭 전환 및 #억울함 상황 필터 바로 이동'
  );

  check(pageErrors.length === 0, `메인 시나리오 JS 오류 없음 (${pageErrors.join(' | ')})`);
  await ctx.close();

  // v14-1) 🔒 ?shared=1 공용 태블릿 자동 안전 링크 (세션 전용 기록 안 함 + 기존 hc_settings 미덮어쓰기)
  const sharedCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const sharedPage = await sharedCtx.newPage();
  await sharedPage.addInitScript(() => {
    if (!localStorage.getItem('hc_settings')) {
      localStorage.setItem('hc_settings', JSON.stringify({ memoryMode: false, skipCover: true, themeIndex: 0 }));
    }
  });
  await sharedPage.goto(`${url}?shared=1`, { waitUntil: 'load' });
  await sharedPage.waitForSelector('#garden-cover:not(.hidden)', { timeout: 8000 });
  const sharedCoverFresh = await sharedPage.isVisible('#garden-cover');
  await sharedPage.click('#cover-enter-btn');
  await sharedPage.waitForSelector('#scenario-list .scenario-item', { timeout: 8000 });
  const sharedInitState = await sharedPage.evaluate(() => ({
    bannerVisible: !document.getElementById('shared-device-banner')?.classList.contains('hidden'),
    bannerText: document.getElementById('shared-device-banner')?.textContent || '',
    memChecked: Boolean(document.getElementById('memory-mode')?.checked),
    savedSettingMem: JSON.parse(localStorage.getItem('hc_settings') || '{}').memoryMode,
    savedSkipCover: JSON.parse(localStorage.getItem('hc_settings') || '{}').skipCover,
  }));
  await sharedPage.click('#scenario-list .scenario-item');
  await sharedPage.waitForSelector('#practice:not(.hidden)');
  await sharedPage.click('.wiz-step-btn[data-wiz-target="4"]');
  await sharedPage.fill('#reflection', '공용 링크에서는 저장되지 않아야 합니다');
  await sharedPage.waitForTimeout(500);
  const sharedStorageClean = await sharedPage.evaluate(() => {
    const keys = Object.keys(localStorage).filter(k => k.startsWith('hc_reflection_') || k === 'hc_opened');
    const savedMemAfter = JSON.parse(localStorage.getItem('hc_settings') || '{}').memoryMode;
    return { leakedKeys: keys, savedMemAfter };
  });
  check(
    sharedCoverFresh && sharedInitState.bannerVisible && sharedInitState.bannerText.includes('?shared=1')
      && sharedInitState.memChecked && sharedInitState.savedSettingMem === false && sharedInitState.savedSkipCover === true
      && sharedStorageClean.leakedKeys.length === 0 && sharedStorageClean.savedMemAfter === false,
    'v14-1 ?shared=1 접속 시 정원 커버 신선 노출 + 세션 전용 공용 기기 안전 모드 자동 활성화 & 기존 설정 보존'
  );
  await sharedCtx.close();

  // v14-7) 📲 PWA shortcuts 딥링크 (#studio · #challenge · #emotions) — 커버 자동 우회
  const linkCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const linkPage = await linkCtx.newPage();
  await linkPage.goto(`${url}#studio`, { waitUntil: 'load' });
  await linkPage.waitForSelector('#studio-modal:not(.hidden)', { timeout: 8000 });
  const studioDeepOk = await linkPage.isVisible('#studio-modal') && await linkPage.isHidden('#garden-cover');
  await linkPage.click('#close-studio-modal-btn');

  await linkPage.evaluate(() => { location.hash = '#challenge'; });
  await linkPage.waitForSelector('#challenge-modal:not(.hidden)', { timeout: 5000 });
  const challengeDeepOk = await linkPage.isVisible('#challenge-modal');
  await linkPage.click('#close-challenge-btn');

  await linkPage.evaluate(() => { location.hash = '#emotions'; });
  await linkPage.waitForSelector('#emotion-guide-modal:not(.hidden)', { timeout: 5000 });
  const emotionsDeepOk = await linkPage.isVisible('#emotion-guide-modal');
  await linkPage.click('#close-emotion-guide-btn');
  check(studioDeepOk && challengeDeepOk && emotionsDeepOk, 'v14-7 PWA 딥링크 (#studio · #challenge · #emotions) 커버 우회 후 즉시 모달 실행');
  await linkCtx.close();

  // 2. 네트워크 실패 → 재시도 복구 & 오프라인/온라인 배너 검증
  const netCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const netPage = await netCtx.newPage();
  let failOnce = true;
  await netPage.route('**/scenarios.json', route => {
    if (failOnce) {
      failOnce = false;
      route.fulfill({ status: 500, body: 'Server Error' });
    } else {
      route.continue();
    }
  });
  await netPage.goto(url, { waitUntil: 'load' });
  await netPage.waitForSelector('#garden-cover:not(.hidden)', { timeout: 8000 });
  await netPage.click('#cover-enter-btn');
  await netPage.waitForSelector('#retry-scenarios-btn', { timeout: 5000 });
  await netPage.click('#retry-scenarios-btn');
  await netPage.waitForSelector('#scenario-list .scenario-item', { timeout: 8000 });
  check((await netPage.locator('#scenario-list .scenario-item').count()) > 0, '불러오기 실패 후 페이지 새로고침 없이 재시도 복구');

  await netPage.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    window.dispatchEvent(new Event('offline'));
  });
  check(await netPage.isVisible('#offline-banner'), '오프라인 전환 시 안내 배너 노출');
  await netPage.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    window.dispatchEvent(new Event('online'));
  });
  check(await netPage.isHidden('#offline-banner'), '온라인 복귀 시 안내 배너 숨김');
  await netPage.close();

  // 새 페이지에서 잘못된 직접 링크(#scenario=...) 복구 및 skip-link 첫 Tab 포커스
  const deepPage = await netCtx.newPage();
  await deepPage.goto(`${url}#scenario=not_found_9999`, { waitUntil: 'load' });
  await deepPage.waitForSelector('#scenario-list .scenario-item', { timeout: 8000 });
  const badHashState = await deepPage.evaluate(() => ({
    hash: location.hash,
    toast: document.getElementById('toast-text')?.textContent || '',
  }));
  check(badHashState.hash === '' && badHashState.toast.includes('찾지 못해'), '잘못된 #scenario 링크 복구 및 안내 토스트');
  await deepPage.keyboard.press('Tab');
  const skipFocused = await deepPage.evaluate(() => document.activeElement?.classList.contains('skip-link'));
  check(skipFocused, '키보드 첫 Tab 본문 바로가기(skip-link) 포커스');
  await netCtx.close();

  // 3. 반응형 (320/390/768/1440px) + 모바일 ⋯ 도구 팝오버 + 태블릿 화면 회전(세로↔가로) 입력/단계 유지 검증
  for (const width of [320, 390, 768, 1440]) {
    const rCtx = await browser.newContext({ viewport: { width, height: 800 } });
    const rPage = await rCtx.newPage();
    const errs = [];
    rPage.on('pageerror', e => errs.push(e.message));
    await rPage.goto(url, { waitUntil: 'load' });
    await rPage.waitForSelector('#garden-cover:not(.hidden)', { timeout: 8000 });
    const coverOv = await rPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(coverOv <= 1, `${width}px 정원 메인 커버 가로 넘침 없음 (${coverOv}px)`);
    await rPage.click('#cover-enter-btn');
    await rPage.waitForSelector('#scenario-list .scenario-item', { timeout: 8000 });
    const introOv = await rPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(introOv <= 1, `${width}px 첫 화면 가로 넘침 없음 (${introOv}px)`);

    // 설정 팝오버 화면 이탈 확인
    await rPage.click('#settings-btn');
    const popRect = await rPage.evaluate(() => {
      const r = document.getElementById('settings-popover').getBoundingClientRect();
      return { left: r.left, right: r.right, vw: window.innerWidth };
    });
    check(popRect.left >= 0 && popRect.right <= popRect.vw + 1, `${width}px 설정 팝오버 화면 내부 표시 (${Math.round(popRect.left)}..${Math.round(popRect.right)} / ${popRect.vw})`);
    await rPage.click('#settings-btn');

    if (width === 390) {
      const filterInitiallyClosed = await rPage.evaluate(() => !document.getElementById('explore-advanced-filters')?.classList.contains('is-open'));
      await rPage.click('#mobile-filter-toggle-btn');
      const filterOpened = await rPage.evaluate(() => Boolean(document.getElementById('explore-advanced-filters')?.classList.contains('is-open')));
      await rPage.click('#mobile-filter-toggle-btn');
      const filterClosedAgain = await rPage.evaluate(() => !document.getElementById('explore-advanced-filters')?.classList.contains('is-open'));
      check(filterInitiallyClosed && filterOpened && filterClosedAgain, '390px 모바일 접이식 상세 필터 서랍 열기/닫기 정상');
    }

    await rPage.click('#scenario-list .scenario-item');
    await rPage.waitForSelector('#practice:not(.hidden)');
    const pracOv = await rPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(pracOv <= 1, `${width}px 연습 화면 가로 넘침 없음 (${pracOv}px)`);
    if (width <= 680) {
      await rPage.click('#practice-more-btn');
      const moreOpenOk = await rPage.evaluate(() => {
        const menu = document.getElementById('practice-more-menu');
        const r = menu?.getBoundingClientRect();
        return Boolean(menu?.classList.contains('is-open') && r && r.left >= 0 && r.right <= window.innerWidth + 1);
      });
      check(moreOpenOk, `${width}px 모바일 연습 툴바 ⋯ 도구 팝오버 정상 표시`);
      await rPage.click('#practice-more-btn');
    }
    check(errs.length === 0, `${width}px 콘솔 오류 없음`);
    await rCtx.close();
  }

  // 태블릿 회전 (768x1024 → 1024x768 → 768x1024) 중 입력값·위저드 단계 보존
  const rotCtx = await browser.newContext({ viewport: { width: 768, height: 1024 } });
  const rotPage = await rotCtx.newPage();
  await rotPage.goto(url, { waitUntil: 'load' });
  await rotPage.waitForSelector('#garden-cover:not(.hidden)', { timeout: 8000 });
  await rotPage.click('#cover-enter-btn');
  await rotPage.waitForSelector('#scenario-list .scenario-item', { timeout: 8000 });
  await rotPage.click('#scenario-list .scenario-item');
  await rotPage.waitForSelector('#practice:not(.hidden)');
  await rotPage.click('.wiz-step-btn[data-wiz-target="4"]');
  await rotPage.fill('#reflection', '태블릿 회전 테스트 문장입니다');
  await rotPage.setViewportSize({ width: 1024, height: 768 });
  await rotPage.waitForTimeout(100);
  const landscapeState = await rotPage.evaluate(() => ({
    val: document.getElementById('reflection').value,
    step4Active: document.querySelector('.wiz-step-btn[data-wiz-target="4"]').classList.contains('active'),
    ov: document.documentElement.scrollWidth - window.innerWidth,
  }));
  await rotPage.setViewportSize({ width: 768, height: 1024 });
  await rotPage.waitForTimeout(100);
  const portraitState = await rotPage.evaluate(() => ({
    val: document.getElementById('reflection').value,
    step4Active: document.querySelector('.wiz-step-btn[data-wiz-target="4"]').classList.contains('active'),
    ov: document.documentElement.scrollWidth - window.innerWidth,
  }));
  check(landscapeState.val === '태블릿 회전 테스트 문장입니다' && landscapeState.step4Active && landscapeState.ov <= 1, '태블릿 가로 회전 시 입력·단계 유지 및 넘침 없음');
  check(portraitState.val === '태블릿 회전 테스트 문장입니다' && portraitState.step4Active && portraitState.ov <= 1, '태블릿 세로 복귀 시 입력·단계 유지 및 넘침 없음');
  await rotCtx.close();
}

try {
  await runSuite();
} finally {
  await browser.close();
}

if (failures.length > 0) {
  console.error('E2E 회귀 테스트 실패:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('E2E 회귀 테스트 전체 통과 (핵심 5작업 · 경계값 · Undo · 학생전환 · JSON 백업/복원 · 완료 연동 · 우리 반 상황/편집/공유저장/QR · 1인 역할극 · 마음 변화 · 마음 카드 PNG · 이어서하기/상태필터/하이라이트 · 묶음 인쇄 · 테마/TTS · WAI-ARIA · v9~v13 · v14 7종[?shared=1 자동 안전 링크·QR 안전 토글·전자칠판 판서 메모/수업 일지 1줄 메모/CSV·Step3 사과/당황 칩·스튜디오 반응 비교/비우기·10가지 감정 돋보기·PWA 딥링크] · 320~1440px · 태블릿 회전)');
