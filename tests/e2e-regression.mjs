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
  await page.waitForSelector('#scenario-list .scenario-item', { timeout: 8000 });

  // 초기 웰컴 카드 노출 (첫 방문자)
  check(await page.isVisible('#welcome-card'), '첫 방문 시 웰컴 카드가 보여야 함');
  check(await page.isHidden('#returning-overview'), '첫 방문 시 재방문 대시보드는 숨겨져야 함');

  // 스크롤 후 진입 → 뒤로 가기 시 스크롤 복원 확인
  await page.evaluate(() => window.scrollTo(0, 620));
  await page.waitForTimeout(100);
  const beforeScroll = await page.evaluate(() => window.scrollY);
  check(beforeScroll >= 400, `스크롤 이동 확인 (${beforeScroll})`);

  await page.click('#scenario-list .scenario-item');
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

  check(pageErrors.length === 0, `메인 시나리오 JS 오류 없음 (${pageErrors.join(' | ')})`);
  await ctx.close();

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

  // 3. 반응형 (320/390/768/1440px) + 태블릿 화면 회전(세로↔가로) 입력/단계 유지 검증
  for (const width of [320, 390, 768, 1440]) {
    const rCtx = await browser.newContext({ viewport: { width, height: 800 } });
    const rPage = await rCtx.newPage();
    const errs = [];
    rPage.on('pageerror', e => errs.push(e.message));
    await rPage.goto(url, { waitUntil: 'load' });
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

    await rPage.click('#scenario-list .scenario-item');
    await rPage.waitForSelector('#practice:not(.hidden)');
    const pracOv = await rPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(pracOv <= 1, `${width}px 연습 화면 가로 넘침 없음 (${pracOv}px)`);
    check(errs.length === 0, `${width}px 콘솔 오류 없음`);
    await rCtx.close();
  }

  // 태블릿 회전 (768x1024 → 1024x768 → 768x1024) 중 입력값·위저드 단계 보존
  const rotCtx = await browser.newContext({ viewport: { width: 768, height: 1024 } });
  const rotPage = await rotCtx.newPage();
  await rotPage.goto(url, { waitUntil: 'load' });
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
console.log('E2E 회귀 테스트 전체 통과 (핵심 5작업 · 경계값 · Undo · 학생전환 · JSON 백업/복원 · 오프라인/재시도 · 320~1440px · 태블릿 회전)');
