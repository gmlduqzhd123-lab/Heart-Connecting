// 마음잇기 AI — 접근성(WCAG AA 대비) · 반응형 툴바 클리핑 · SW 자산 200 · 레이아웃 균형 상시 CI 게이트
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE_URL = process.env.SMOKE_URL || 'http://localhost:8080/Heart-Connecting/';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const failures = [];
function check(ok, msg) {
  if (!ok) failures.push(msg);
}

// 1. Service Worker CORE 전 자산 HTTP 200 점검
const swText = fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8');
const coreMatch = swText.match(/const\s+CORE\s*=\s*\[([^\]]+)\]/);
const coreAssets = coreMatch
  ? [...coreMatch[1].matchAll(/'([^']+)'/g)].map(m => m[1])
  : [];
check(coreAssets.length >= 54, `sw.js CORE 자산 수 확인 (${coreAssets.length}개)`);

const failedAssets = [];
for (const asset of coreAssets) {
  const targetUrl = new URL(asset, BASE_URL).href;
  const res = await fetch(targetUrl, { method: 'HEAD' });
  if (res.status !== 200) failedAssets.push(`${asset}(${res.status})`);
}
check(failedAssets.length === 0, `sw.js CORE 전 자산(${coreAssets.length}개) HTTP 200 응답 실패: ${failedAssets.join(', ')}`);

// 1-B. 모듈형 CSS 7개 파일 중괄호 균형(미닫힘 블록 방지) 점검
for (const cssFile of ['css/tokens.css', 'css/layout.css', 'css/components.css', 'css/practice.css', 'css/modals.css', 'css/themes.css', 'css/print.css']) {
  const txt = fs.readFileSync(path.join(rootDir, cssFile), 'utf8');
  let depth = 0;
  let minDepth = 0;
  for (const ch of txt) {
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth < minDepth) minDepth = depth;
    }
  }
  check(depth === 0 && minDepth === 0, `CSS 중괄호 균형 오류 (${cssFile}: depth=${depth}, min=${minDepth})`);
}

// 1-C. PWA manifest.webmanifest shortcuts 검증
const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest.webmanifest'), 'utf8'));
const validShortcuts = Array.isArray(manifest.shortcuts)
  && manifest.shortcuts.length >= 3
  && manifest.shortcuts.every(s => typeof s.name === 'string' && s.name.length > 0 && typeof s.url === 'string' && s.url.startsWith('./'));
check(validShortcuts, `manifest.webmanifest PWA shortcuts 3종 이상 유효 (${manifest.shortcuts?.length || 0}개)`);

const browser = await chromium.launch();

try {
  // 2. 3종 테마(기본 · 어두운 교실 · 고대비) WCAG AA 텍스트 대비(>= 4.5:1) 점검 (커버 + 본 화면 + 연습 화면)
  const themeCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await themeCtx.newPage();
  await page.goto(BASE_URL, { waitUntil: 'load' });
  await page.waitForSelector('#garden-cover:not(.hidden)', { timeout: 8000 });

  // 2-0. 3종 테마 대비 측정 함수 (페이지 내부 실행)
  const auditContrastInPage = async (themeLabel, selectors) => {
    return page.evaluate(({ label, sels }) => {
      const parseRgba = (str) => {
        if (!str || str === 'transparent') return [0, 0, 0, 0];
        const m = str.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/);
        if (!m) return [0, 0, 0, 0];
        return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
      };
      const blendOver = (fg, bg) => {
        const a = fg[3];
        return [
          fg[0] * a + bg[0] * (1 - a),
          fg[1] * a + bg[1] * (1 - a),
          fg[2] * a + bg[2] * (1 - a),
          1,
        ];
      };
      const getEffectiveBg = (el) => {
        const layers = [];
        let cur = el;
        while (cur && cur.nodeType === 1) {
          const cs = getComputedStyle(cur);
          const bg = parseRgba(cs.backgroundColor);
          if (bg[3] > 0.01) layers.push(bg);
          if (bg[3] >= 0.999) break;
          cur = cur.parentElement;
        }
        let base = [250, 251, 249, 1];
        if (document.body.classList.contains('theme-dark')) base = [15, 26, 24, 1];
        else if (document.body.classList.contains('theme-contrast')) base = [0, 0, 0, 1];
        for (let i = layers.length - 1; i >= 0; i--) {
          base = blendOver(layers[i], base);
        }
        return base;
      };
      const relLum = ([r, g, b]) => {
        const ch = [r, g, b].map(v => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
      };
      const ratio = (c1, c2) => {
        const l1 = relLum(c1);
        const l2 = relLum(c2);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      };

      const issues = [];
      let checked = 0;
      for (const sel of sels) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (rect.width === 0 || rect.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
        if (cs.backgroundImage && cs.backgroundImage.includes('gradient')) continue;
        const fg = parseRgba(cs.color);
        const bg = getEffectiveBg(el);
        const fgComp = fg[3] < 0.99 ? blendOver(fg, bg) : fg;
        const cr = ratio(fgComp, bg);
        const fontSize = parseFloat(cs.fontSize) || 14;
        const fontWeight = parseInt(cs.fontWeight, 10) || 400;
        const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
        const threshold = isLarge ? 3.0 : 4.5;
        checked++;
        if (cr < threshold) {
          issues.push(`${label} ${sel}: ${cr.toFixed(2)}:1 < ${threshold}:1`);
        }
      }
      return { checked, issues };
    }, { label: themeLabel, sels: selectors });
  };

  const themes = [
    { cls: null, label: '기본 테마' },
    { cls: 'theme-dark', label: '어두운 교실' },
    { cls: 'theme-contrast', label: '고대비' },
  ];

  // 2-1. v15 포근한 마음 정원 메인 커버 3종 테마 WCAG AA 대비 점검
  const coverSelectors = [
    '#welcome-reopen-btn',
    '#settings-btn',
    '.ys-chip',
    '.cover-brand-pill',
    '.cover-title',
    '.cover-sub',
    '#cover-whisper',
    '.cover-pebble[data-cover-pebble="sad"] .cover-pebble-title',
    '.cover-pebble[data-cover-pebble="angry"] .cover-pebble-title',
    '.cover-pebble[data-cover-pebble="sorry"] .cover-pebble-title',
    '.cover-pebble-sub',
    '#cover-challenge-btn',
    '.cover-skip-toggle',
    '.cover-trust-row span',
  ];
  for (const t of themes) {
    await page.evaluate((cls) => {
      document.body.classList.remove('theme-dark', 'theme-contrast');
      if (cls) document.body.classList.add(cls);
    }, t.cls);
    await page.waitForTimeout(250);
    const res = await auditContrastInPage(`${t.label}(커버)`, coverSelectors);
    check(res.checked >= 10 && res.issues.length === 0, `${t.label} 메인 커버 WCAG AA 대비 점검 (${res.checked}개 검사): ${res.issues.join(' | ')}`);
  }

  // 기본 테마 복귀 + 재방문 대시보드 + 교사용 모드 활성화로 본 화면 주요 UI 노출
  await page.evaluate(() => {
    document.body.classList.remove('theme-dark', 'theme-contrast');
    localStorage.setItem('hc_opened', JSON.stringify(['conflict_0001']));
    localStorage.setItem('hc_completed', JSON.stringify(['conflict_0001']));
    localStorage.setItem('hc_settings', JSON.stringify({ skipCover: true }));
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#scenario-list .scenario-item', { timeout: 8000 });
  if (!(await page.isChecked('#teacher-mode'))) await page.click('.switch-pill');
  await page.waitForSelector('#course-grid .course-card', { state: 'visible' });

  // 2-A. 교사용 패널 3그룹 + 7개 커리큘럼 코스 + A1 데스크톱 카테고리 탭 1줄 + 스트릭 14일 위젯 점검
  const layoutBalance = await page.evaluate(() => {
    const courses = document.querySelectorAll('#course-grid .course-card').length;
    const toolGroups = document.querySelectorAll('.teacher-tool-groups .teacher-tool-group').length;
    const streakDays = document.querySelectorAll('#streak-calendar-row .streak-day').length;
    const rail = document.getElementById('category-filter');
    const visibleTabs = [...document.querySelectorAll('#category-filter .filter-btn')]
      .filter(b => getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().width > 0);
    const tabRows = new Set(visibleTabs.map(b => Math.round(b.getBoundingClientRect().top))).size;
    const railOverflow = rail ? rail.scrollWidth - rail.clientWidth : 999;
    return { courses, toolGroups, streakDays, tabCount: visibleTabs.length, tabRows, railOverflow };
  });
  check(layoutBalance.courses === 7, `교사용 학사 일정별 코스 7개(가정·방과 후 포함) 확인 (${layoutBalance.courses}개)`);
  check(layoutBalance.toolGroups === 3, `교사용 패널 3개 도구 그룹 확인 (${layoutBalance.toolGroups}개)`);
  check(layoutBalance.streakDays === 14, `대시보드 최근 14일 스티커 달력 셀 14개 확인 (${layoutBalance.streakDays}개)`);
  check(layoutBalance.tabCount === 10 && layoutBalance.tabRows === 1 && layoutBalance.railOverflow <= 4, `A1 데스크톱 10개 영역 탭 1줄 정렬 (${layoutBalance.tabCount}개 · ${layoutBalance.tabRows}줄 · overflow=${layoutBalance.railOverflow}px)`);

  const introSelectors = [
    '#welcome-reopen-btn',
    '#settings-btn',
    '#stats',
    '#mind-garden-caption',
    '#garden-next-cat-btn',
    '#streak-caption',
    '.weekly-mission-chip',
    '#open-growth-report-btn',
    '#open-emotion-guide-btn',
    '#dash-studio-btn',
    '.today-title',
    '.today-preview',
    '.today-meta-strip span',
    '#open-family-guide-btn',
    '#open-class-log-btn',
    '.course-card-title',
    '#search-input',
    '.filter-btn.active',
    '.scenario-item .cat-badge',
    '.scenario-item .emotion-badge',
    '.scenario-item .item-title',
    '.scenario-item .item-preview',
    '.ys-credit',
  ];

  for (const t of themes) {
    await page.evaluate((cls) => {
      document.body.classList.remove('theme-dark', 'theme-contrast');
      if (cls) document.body.classList.add(cls);
    }, t.cls);
    await page.waitForTimeout(350);
    const res = await auditContrastInPage(t.label, introSelectors);
    check(res.checked >= 15 && res.issues.length === 0, `${t.label} WCAG AA 대비 점검 (${res.checked}개 검사): ${res.issues.join(' | ')}`);
  }

  // 기본 테마로 복귀 후 연습 화면 대비 점검
  await page.evaluate(() => document.body.classList.remove('theme-dark', 'theme-contrast'));
  await page.click('#scenario-list .scenario-item');
  await page.waitForSelector('#practice:not(.hidden)');

  const practiceSelectors = [
    '#back-btn',
    '#fav-btn',
    '#class-taught-btn',
    '#view-mode-toggle-btn',
    '#scenario-title',
    '#scenario-situation',
    '.checkin-chip',
    '#open-breathing-btn',
    '.wiz-step-btn.active',
  ];
  for (const t of themes) {
    await page.evaluate((cls) => {
      document.body.classList.remove('theme-dark', 'theme-contrast');
      if (cls) document.body.classList.add(cls);
    }, t.cls);
    await page.waitForTimeout(350);
    const res = await auditContrastInPage(`${t.label}(연습)`, practiceSelectors);
    check(res.checked >= 6 && res.issues.length === 0, `${t.label} 연습 화면 WCAG AA 대비 점검 (${res.checked}개 검사): ${res.issues.join(' | ')}`);
  }
  await themeCtx.close();

  // 3. 320 / 390 / 768 / 1280px 뷰포트 가로 넘침 0px (커버 + 본 화면 + 연습 화면) + 모바일 필터 서랍(A2) + 연습 툴바 우측 잘림 0건 검증
  for (const width of [320, 390, 768, 1280]) {
    const vpCtx = await browser.newContext({ viewport: { width, height: 844 } });
    const vpPage = await vpCtx.newPage();
    await vpPage.goto(BASE_URL, { waitUntil: 'load' });
    await vpPage.waitForSelector('#garden-cover:not(.hidden)', { timeout: 8000 });

    const coverOverflow = await vpPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(coverOverflow <= 1, `${width}px 메인 커버 가로 넘침 0px (${coverOverflow}px)`);
    if (width === 390) {
      const coverHeaderH = await vpPage.evaluate(() => Math.round(document.querySelector('.header-controls')?.getBoundingClientRect().height || 999));
      check(coverHeaderH <= 54, `390px 커버 화면 상단 헤더 1줄 유지 (height: ${coverHeaderH}px)`);
    }

    await vpPage.click('#cover-enter-btn');
    await vpPage.waitForSelector('#scenario-list .scenario-item', { timeout: 8000 });

    const introOverflow = await vpPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(introOverflow <= 1, `${width}px 홈 화면 가로 넘침 0px (${introOverflow}px)`);

    // 모바일 첫 방문 웰컴: PR #6 1줄 헤더 유지 + 기분 선택기 상단 근접성 + A2 모바일 탐색 필터 벽 축소 확인 (390px)
    if (width === 390) {
      const mobileTop = await vpPage.evaluate(() => {
        const expRect = document.getElementById('explore-section')?.getBoundingClientRect();
        const listRect = document.getElementById('scenario-list')?.getBoundingClientRect();
        const filterWallH = expRect && listRect ? Math.round(listRect.top - expRect.top) : 999;
        const drawerHidden = getComputedStyle(document.getElementById('explore-advanced-filters')).display === 'none';
        return {
          moodTop: Math.round(document.getElementById('mood-picker')?.getBoundingClientRect().top || 9999),
          headerCtrlH: Math.round(document.querySelector('.header-controls')?.getBoundingClientRect().height || 999),
          filterWallH,
          drawerHidden,
        };
      });
      check(mobileTop.headerCtrlH <= 54, `390px 모바일 상단 헤더 1줄 유지 (height: ${mobileTop.headerCtrlH}px)`);
      check(mobileTop.moodTop < 780, `390px 모바일 첫 방문 시 기분 추천기 첫 화면 근접 노출 (top: ${mobileTop.moodTop}px)`);
      check(mobileTop.drawerHidden && mobileTop.filterWallH <= 230, `A2 390px 모바일 탐색 필터 영역 압축 (drawerHidden=${mobileTop.drawerHidden}, height=${mobileTop.filterWallH}px <= 230px)`);
    }

    await vpPage.click('#scenario-list .scenario-item');
    await vpPage.waitForSelector('#practice:not(.hidden)');
    await vpPage.waitForTimeout(100);

    const practiceAudit = await vpPage.evaluate(() => {
      const overflow = document.documentElement.scrollWidth - window.innerWidth;
      const vw = window.innerWidth;
      const clipped = [];
      document.querySelectorAll('.practice-toolbar button').forEach(btn => {
        const cs = getComputedStyle(btn);
        const r = btn.getBoundingClientRect();
        if (cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0 || r.height === 0) return;
        if (r.left < -1 || r.right > vw + 1) {
          clipped.push(`${btn.id || btn.textContent.trim()}(${Math.round(r.left)}..${Math.round(r.right)}/${vw})`);
        }
      });
      const moreBtn = document.getElementById('practice-more-btn');
      const moreVisible = Boolean(moreBtn && getComputedStyle(moreBtn).display !== 'none' && moreBtn.getBoundingClientRect().width > 0);
      return { overflow, clipped, moreVisible };
    });

    check(practiceAudit.overflow <= 1, `${width}px 연습 화면 가로 넘침 0px (${practiceAudit.overflow}px)`);
    check(practiceAudit.clipped.length === 0, `${width}px 연습 툴바 버튼 화면 이탈 0건: ${practiceAudit.clipped.join(', ')}`);

    if (width <= 680) {
      check(practiceAudit.moreVisible, `${width}px 모바일 연습 툴바 ⋯ 도구 버튼 표시`);
      await vpPage.click('#practice-more-btn');
      const menuRect = await vpPage.evaluate(() => {
        const menu = document.getElementById('practice-more-menu');
        const r = menu?.getBoundingClientRect();
        return {
          open: menu?.classList.contains('is-open'),
          left: r ? Math.round(r.left) : -1,
          right: r ? Math.round(r.right) : 9999,
          vw: window.innerWidth,
        };
      });
      check(
        menuRect.open && menuRect.left >= 0 && menuRect.right <= menuRect.vw + 1,
        `${width}px ⋯ 도구 팝오버 화면 내부 정상 표시 (${menuRect.left}..${menuRect.right} / ${menuRect.vw})`,
      );
    } else {
      check(!practiceAudit.moreVisible, `${width}px 데스크톱·태블릿 연습 툴바 ⋯ 도구 버튼 숨김(인라인 유지)`);
    }

    await vpCtx.close();
  }
} finally {
  await browser.close();
}

if (failures.length > 0) {
  console.error('접근성·품질 상시 점검 실패:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log(`접근성·품질 상시 점검 통과: SW ${coreAssets.length}개 200 OK · 7 CSS 중괄호 0오류 · 3종 테마(다크 배지 포함) WCAG AA 대비 · 데스크톱 1줄 영역 탭 · 390px 필터 서랍 · 320~1280px 0px 넘침/0건 클리핑`);
