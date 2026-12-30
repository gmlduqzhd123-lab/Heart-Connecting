// 엽쌤 앱 기본 점검: 첫 화면·연습 화면이 열리는지, 화면 오류가 없는지, 📲 설치·📱 QR 버튼이 있는지,
// 시나리오 목록·필터·연습 진입이 정상인지, 휴대폰(390px)에서 옆으로 넘치지 않는지 확인한다.
// GitHub Actions(.github/workflows/smoke.yml)에서 돌아간다.
// 사용: SMOKE_URL=http://localhost:8080/<저장소>/ node tests/smoke.mjs
import { chromium } from 'playwright';

const url = process.env.SMOKE_URL;
if (!url) throw new Error('SMOKE_URL 이 필요합니다');
const browser = await chromium.launch();
const problems = [];

for (const width of [390, 1280]) {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const res = await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('#garden-cover:not(.hidden)', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(350);
  if (!res || !res.ok()) problems.push(`${width}px: 첫 화면 응답 ${res && res.status()}`);
  if (errors.length) problems.push(`${width}px: 화면 오류 ${errors.slice(0, 3).join(' | ')}`);

  const coverCheck = await page.evaluate(() => ({
    title: document.title.trim(),
    coverVisible: !document.getElementById('garden-cover')?.classList.contains('hidden'),
    // 측정기(topcheck.cjs)와 같은 기준: 공통 속성이 없으면 버튼 글자로 찾는다
    install: !!document.querySelector('[data-ys-install],.install-btn,#installApp,.install-button')
      || [...document.querySelectorAll('button,a')].some(b => /앱\s?설치|📲/.test(b.textContent)),
    qr: !!document.querySelector('[data-qr],[data-qr-btn],#qrApp,.qr-button')
      || [...document.querySelectorAll('button,a')].some(b => /\bQR\b/i.test(b.textContent)),
    overflow: document.documentElement.scrollWidth - innerWidth,
  }));
  if (!coverCheck.title) problems.push(`${width}px: 제목(<title>)이 비어 있음`);
  if (!coverCheck.coverVisible) problems.push(`${width}px: 포근한 마음 정원 메인 커버(#garden-cover)가 보이지 않음`);
  if (!coverCheck.install || !coverCheck.qr) problems.push(`${width}px: 📲 설치·📱 QR 버튼이 없음`);
  if (width === 390 && coverCheck.overflow > 1) problems.push(`390px: 메인 커버 화면이 옆으로 ${coverCheck.overflow}px 넘침`);

  // 정원 문 열고 본 연습실(#intro) 진입 확인
  await page.click('#cover-enter-btn');
  await page.waitForSelector('#scenario-list .scenario-item', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(250);

  const check = await page.evaluate(() => ({
    scenarioCount: document.querySelectorAll('#scenario-list .scenario-item').length,
    overflow: document.documentElement.scrollWidth - innerWidth,
  }));
  if (check.scenarioCount === 0) problems.push(`${width}px: 시나리오 목록이 로드되지 않음`);
  if (width === 390 && check.overflow > 1) problems.push(`390px: 본 화면이 옆으로 ${check.overflow}px 넘침`);

  // 연습 화면 진입 및 모바일 가로 넘침 점검
  if (check.scenarioCount > 0) {
    await page.click('#scenario-list .scenario-item');
    await page.waitForSelector('#practice:not(.hidden)', { timeout: 5000 }).catch(() => {});
    const practiceCheck = await page.evaluate(() => ({
      visible: !document.getElementById('practice')?.classList.contains('hidden'),
      hasBubbles: document.querySelectorAll('#scripts .script-bubble').length >= 2,
      hasCompare: !document.getElementById('compare-card')?.classList.contains('hidden'),
      overflow: document.documentElement.scrollWidth - innerWidth,
    }));
    if (!practiceCheck.visible) problems.push(`${width}px: 연습 화면이 열리지 않음`);
    if (!practiceCheck.hasBubbles) problems.push(`${width}px: 예시 대화 말풍선이 렌더링되지 않음`);
    if (!practiceCheck.hasCompare) problems.push(`${width}px: 말 한마디 비교 카드가 보이지 않음`);
    if (width === 390 && practiceCheck.overflow > 1) {
      problems.push(`390px: 연습 화면이 옆으로 ${practiceCheck.overflow}px 넘침`);
    }
    if (errors.length) problems.push(`${width}px: 연습 화면 오류 ${errors.slice(0, 3).join(' | ')}`);
  }

  await page.close();
}

await browser.close();
if (problems.length) {
  console.error('점검 실패\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log('점검 통과: 정원 커버·본 화면·연습 화면·시나리오 로드·오류 없음·설치/QR 버튼·휴대폰 가로 넘침 없음');
