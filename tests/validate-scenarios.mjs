// 시나리오 데이터(scenarios.json) 무결성 및 한국어 문법 회귀 점검 스크립트
// 사용: node tests/validate-scenarios.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataPath = path.resolve(__dirname, '..', 'scenarios.json');

const EXPECTED_CATEGORIES = [
  '친구 관계',
  '모둠 활동',
  '수업 중',
  '놀이터',
  '급식시간',
  '쉬는 시간',
  '온라인·디지털',
];

const ALLOWED_EMOTIONS = new Set([
  '서운함',
  '억울함',
  '화남',
  '불편함',
  '답답함',
  '속상함',
  '외로움',
  '창피함',
  '불안·당황',
  '배려·사과',
]);

const GRAMMAR_CHECKS = [
  { name: '비문(~어해서)', re: /(?:었|았|했|였|졌|냈|줬|쳤|섰|렸|꼈|꿨|눴|봤|갔|왔|됐)어해서/ },
  { name: '비문(~기하려고)', re: /기하려고/ },
  { name: '어색한 표현(몰랐어서)', re: /몰랐어서/ },
  { name: '어색한 표현(화나했어)', re: /화나했어/ },
];

const TITLE_CHECKS = [
  { name: '부자연스러운 제목(~에서)', re: /^(수업 중|쉬는 시간|친구 관계|급식시간)에서/ },
];

const raw = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const scenarios = raw.scenarios;
const errors = [];

if (!Array.isArray(scenarios) || scenarios.length === 0) {
  errors.push('scenarios 배열이 비어 있습니다.');
} else {
  const ids = new Set();
  const titles = new Set();
  const catCounts = {};
  const recCounts = {};

  for (const s of scenarios) {
    if (!s.id) errors.push('id가 누락된 항목이 있습니다.');
    if (ids.has(s.id)) errors.push(`중복 id: ${s.id}`);
    ids.add(s.id);

    if (!s.title || !s.title.trim()) errors.push(`${s.id}: title 누락`);
    if (titles.has(s.title)) errors.push(`${s.id}: 중복 title (${s.title})`);
    titles.add(s.title);

    if (!EXPECTED_CATEGORIES.includes(s.category)) {
      errors.push(`${s.id}: 알 수 없는 category (${s.category})`);
    }
    catCounts[s.category] = (catCounts[s.category] || 0) + 1;
    if (s.teaching?.recommended) {
      recCounts[s.category] = (recCounts[s.category] || 0) + 1;
      if (!s.teaching.tip || !s.teaching.tip.trim()) {
        errors.push(`${s.id}: 추천 시나리오에 teaching.tip 누락`);
      }
    }

    if (!s.situation || s.situation.trim().length < 15) {
      errors.push(`${s.id}: situation이 너무 짧거나 누락됨`);
    }
    if (!Array.isArray(s.keywords) || s.keywords.length < 3) {
      errors.push(`${s.id}: keywords는 3개 이상 필요`);
    }
    if (!Array.isArray(s.scripts) || s.scripts.length < 2) {
      errors.push(`${s.id}: scripts는 2개 역할 이상 필요`);
    } else {
      for (const sc of s.scripts) {
        if (!sc.role || !Array.isArray(sc.lines) || sc.lines.length < 2) {
          errors.push(`${s.id}: ${sc.role || '?'} 역할 대사는 2줄 이상 필요`);
        }
      }
    }
    if (!Array.isArray(s.empathy_examples) || s.empathy_examples.length < 2) {
      errors.push(`${s.id}: empathy_examples 2개 이상 필요`);
    }
    if (!Array.isArray(s.questions) || s.questions.length < 2) {
      errors.push(`${s.id}: questions 2개 이상 필요`);
    }
    if (!s.compare?.harsh || !s.compare?.kind) {
      errors.push(`${s.id}: compare(harsh/kind) 누락`);
    }
    if (!ALLOWED_EMOTIONS.has(s.teaching?.emotion)) {
      errors.push(`${s.id}: 정규화되지 않은 감정 라벨 (${s.teaching?.emotion})`);
    }

    const blob = JSON.stringify(s);
    for (const rule of GRAMMAR_CHECKS) {
      if (rule.re.test(blob)) errors.push(`${s.id}: ${rule.name} 감지`);
    }
    for (const rule of TITLE_CHECKS) {
      if (rule.re.test(s.title)) errors.push(`${s.id}: ${rule.name} 감지 (${s.title})`);
    }
  }

  for (const cat of EXPECTED_CATEGORIES) {
    if ((catCounts[cat] || 0) < 10) errors.push(`${cat}: 시나리오 개수 부족 (${catCounts[cat] || 0})`);
    if ((recCounts[cat] || 0) < 4) errors.push(`${cat}: 추천 시나리오 개수 부족 (${recCounts[cat] || 0})`);
  }
}

if (errors.length) {
  console.error('시나리오 데이터 점검 실패:\n- ' + errors.slice(0, 20).join('\n- '));
  process.exit(1);
}

console.log(`시나리오 데이터 점검 통과: 총 ${scenarios.length}개 · ${EXPECTED_CATEGORIES.length}개 영역 · 문법/스키마 이상 없음`);
