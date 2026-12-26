// 마음잇기 AI — 🏆 '나의 성장 리포트' 집계 및 A4 '마음잇기 성장 수료증' 인쇄 빌더
import {
  CATEGORY_ORDER,
  POST_MOOD_OPTIONS,
  BADGE_GUIDE_META,
  escapeHtml,
  formatDateYmd,
} from './constants.js';

export function buildGrowthReportData({
  scenarios = [],
  opened = [],
  completed = [],
  reflectionIds = [],
  moodShiftMap = {},
  challengeStats = { plays: 0, bestScore: 0, bestCombo: 0 },
  unlockedBadges = [],
  streak = null,
} = {}) {
  const openedSet = new Set(opened);
  const completedSet = new Set(completed);
  const badgeSet = new Set(unlockedBadges);

  const categories = CATEGORY_ORDER.map(cat => {
    const inCat = scenarios.filter(s => s.category === cat);
    const done = inCat.filter(s => completedSet.has(s.id)).length;
    const seen = inCat.filter(s => openedSet.has(s.id)).length;
    const total = inCat.length;
    const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
    return { cat, total, done, seen, pct };
  });

  const moodCounts = {};
  for (const opt of POST_MOOD_OPTIONS) moodCounts[opt.id] = 0;
  const recentShifts = [];
  for (const [id, entry] of Object.entries(moodShiftMap || {})) {
    if (!entry || typeof entry !== 'object') continue;
    if (entry.after && Object.prototype.hasOwnProperty.call(moodCounts, entry.after)) {
      moodCounts[entry.after] += 1;
    }
    const sc = scenarios.find(s => s.id === id);
    if (entry.label) {
      recentShifts.push({
        title: sc?.title || '갈등 해결 연습',
        before: entry.before || '',
        after: entry.label,
        date: entry.date || '',
      });
    }
  }

  const seenCatsCount = categories.filter(c => c.seen >= 1).length;
  const remainingTextFor = (id) => {
    if (id === 'completed_3') {
      const left = Math.max(0, 3 - completedSet.size);
      return left > 0 ? `현재 ${completedSet.size}/3 완료 · ${left}개만 더!` : '달성 완료!';
    }
    if (id === 'completed_10') {
      const left = Math.max(0, 10 - completedSet.size);
      return left > 0 ? `현재 ${completedSet.size}/10 완료 · ${left}개만 더!` : '달성 완료!';
    }
    if (id === 'explorer') {
      const left = Math.max(0, 5 - openedSet.size);
      return left > 0 ? `현재 ${openedSet.size}/5 살펴봄 · ${left}개만 더!` : '달성 완료!';
    }
    if (id === 'all_cats') {
      const left = Math.max(0, categories.length - seenCatsCount);
      return left > 0 ? `현재 ${seenCatsCount}/${categories.length}개 영역 · ${left}개 영역 남음!` : '달성 완료!';
    }
    return '';
  };

  const badges = BADGE_GUIDE_META.map(b => ({
    ...b,
    unlocked: badgeSet.has(b.id),
    progressText: badgeSet.has(b.id) ? '획득 완료 ✨' : remainingTextFor(b.id),
  }));

  const bloomedCategories = categories.filter(c => c.done >= 1).length;
  return {
    totalScenarios: scenarios.length,
    totalCategories: categories.length,
    openedCount: openedSet.size,
    completedCount: completedSet.size,
    reflectionCount: new Set(reflectionIds).size,
    bloomedCategories,
    categories,
    moodCounts,
    moodTotal: Object.values(moodCounts).reduce((a, b) => a + b, 0),
    recentShifts: recentShifts.slice(0, 5),
    challengeStats: {
      plays: Number(challengeStats?.plays) || 0,
      bestScore: Number(challengeStats?.bestScore) || 0,
      bestCombo: Number(challengeStats?.bestCombo) || 0,
    },
    streak: streak || { current: 0, best: 0, totalDays: 0 },
    badges,
    unlockedCount: badges.filter(b => b.unlocked).length,
    date: formatDateYmd(),
  };
}

export function buildGrowthCertificateHtml(report, studentName = '') {
  const safeName = String(studentName || '').trim();
  const displayName = safeName || '___________________';
  const totalCats = (report.categories || []).length || CATEGORY_ORDER.length;
  const catRows = (report.categories || []).map(c => `
    <div class="cert-cat-row">
      <span class="cert-cat-name">${escapeHtml(c.cat)}</span>
      <div class="cert-cat-bar-track"><div class="cert-cat-bar-fill" style="width:${Math.max(c.done > 0 ? 12 : 0, c.pct)}%"></div></div>
      <span class="cert-cat-num">${c.done}/${c.total}</span>
    </div>
  `).join('');

  const earnedBadges = (report.badges || []).filter(b => b.unlocked);
  const badgeHtml = earnedBadges.length > 0
    ? earnedBadges.map(b => `<span class="cert-badge-pill">${b.icon} ${escapeHtml(b.label)}</span>`).join('')
    : '<span class="cert-badge-pill">🌱 따뜻한 첫 걸음 시작!</span>';

  return `
    <article class="cert-print-page">
      <div class="cert-print-frame">
        <div class="cert-eyebrow">💖 마음잇기 AI · 사회정서학습 성장 리포트</div>
        <h1 class="cert-title">마음잇기 성장 수료증</h1>
        <p class="cert-recipient">이름(또는 학급·번호): <strong>${escapeHtml(displayName)}</strong></p>
        <p class="cert-body">
          위 학생은 상처 주지 않고 내 마음을 전하는 ‘나-전달법’과 친구·가족 입장에서 생각하는 공감 대화를 성실히 연습하였기에 이 성장 기록을 수여합니다.
        </p>

        <div class="cert-stats-grid">
          <div class="cert-stat-box"><span>연습 완료</span><strong>${report.completedCount}개</strong></div>
          <div class="cert-stat-box"><span>성찰 기록</span><strong>${report.reflectionCount}개</strong></div>
          <div class="cert-stat-box"><span>꽃 피운 영역</span><strong>${report.bloomedCategories} / ${totalCats}</strong></div>
          <div class="cert-stat-box"><span>3분 챌린지 최고</span><strong>${report.challengeStats.bestScore} / 5</strong></div>
        </div>

        <div class="cert-section">
          <strong>🌸 ${totalCats}개 영역별 갈등 해결 연습 현황</strong>
          <div class="cert-cat-list">${catRows}</div>
        </div>

        <div class="cert-section">
          <strong>🏅 획득한 공감 배지 (${report.unlockedCount} / ${report.badges.length})</strong>
          <div class="cert-badge-row">${badgeHtml}</div>
        </div>

        <footer class="cert-footer">
          <span>발급일: ${escapeHtml(report.date)}</span>
          <span>확인(선생님·상담교사): ________________ (인)</span>
        </footer>
      </div>
    </article>
  `;
}
