// 마음잇기 AI — 📦 '우리 학교 상황 꾸러미' 커스텀 시나리오 전용 팩 내보내기 / 안전 병합 불러오기
import { MAX_CUSTOM_SCENARIOS } from './constants.js';
import { sanitizeCustomScenario } from './storage.js';

export const CUSTOM_PACK_APP = 'heart-connecting-pack';
export const CUSTOM_PACK_SCHEMA_VERSION = 1;

export function buildCustomPackPayload(customScenarios, packName = '우리 학교 상황 꾸러미') {
  const cleanList = (Array.isArray(customScenarios) ? customScenarios : [])
    .map(item => sanitizeCustomScenario(item, item?.id))
    .filter(Boolean)
    .slice(0, MAX_CUSTOM_SCENARIOS);

  return {
    app: CUSTOM_PACK_APP,
    schemaVersion: CUSTOM_PACK_SCHEMA_VERSION,
    packName: String(packName || '우리 학교 상황 꾸러미').trim().slice(0, 60) || '우리 학교 상황 꾸러미',
    exportedAt: new Date().toISOString(),
    scenarios: cleanList.map(s => ({
      id: s.id,
      category: s.category,
      emotion: s.teaching?.emotion || '서운함',
      title: s.title,
      situation: s.situation,
      harsh: s.compare?.harsh || '',
      kind: s.compare?.kind || '',
      questions: Array.isArray(s.questions) ? s.questions : [],
      tip: s.teaching?.tip || '',
    })),
  };
}

export function importCustomPackJson(rawText, existingCustom = []) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      reason: 'invalid_json',
      message: '⚠️ 올바른 JSON 형식의 상황 꾸러미 파일이 아니에요.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || parsed.app !== CUSTOM_PACK_APP || !Array.isArray(parsed.scenarios)) {
    return {
      ok: false,
      reason: 'wrong_format',
      message: '⚠️ 마음잇기 AI ‘우리 학교 상황 꾸러미’ 파일(.json)이 아니에요. 전체 학생 기록 백업은 [기록 백업]에서 불러와 주세요.',
    };
  }

  const ver = Number(parsed.schemaVersion);
  if (!Number.isInteger(ver) || ver < 1 || ver > CUSTOM_PACK_SCHEMA_VERSION) {
    return {
      ok: false,
      reason: 'unsupported_version',
      message: '⚠️ 지원하지 않는 꾸러미 파일 버전이에요. 앱을 새로고침한 뒤 다시 시도해 주세요.',
    };
  }

  const current = (Array.isArray(existingCustom) ? existingCustom : [])
    .map(item => sanitizeCustomScenario(item, item?.id))
    .filter(Boolean);

  const seenIds = new Set(current.map(s => s.id));
  const seenKeys = new Set(current.map(s => `${s.category}|${s.title.trim().toLowerCase()}`));

  const merged = current.slice();
  let addedCount = 0;
  let skippedCount = 0;
  let cappedCount = 0;

  for (const rawItem of parsed.scenarios) {
    const clean = sanitizeCustomScenario(rawItem, rawItem?.id);
    if (!clean) {
      skippedCount += 1;
      continue;
    }
    const dedupeKey = `${clean.category}|${clean.title.trim().toLowerCase()}`;
    if (seenIds.has(clean.id) || seenKeys.has(dedupeKey)) {
      skippedCount += 1;
      continue;
    }
    if (merged.length >= MAX_CUSTOM_SCENARIOS) {
      cappedCount += 1;
      continue;
    }
    seenIds.add(clean.id);
    seenKeys.add(dedupeKey);
    merged.push(clean);
    addedCount += 1;
  }

  const packName = String(parsed.packName || '우리 학교 상황 꾸러미').trim().slice(0, 60);
  return {
    ok: true,
    packName,
    merged,
    addedCount,
    skippedCount,
    cappedCount,
    message: addedCount > 0
      ? `📦 ‘${packName}’에서 새 상황 ${addedCount}개를 추가했어요!${skippedCount ? ` (중복 ${skippedCount}개 건너뜀)` : ''}${cappedCount ? ` (최대 ${MAX_CUSTOM_SCENARIOS}개 제한으로 ${cappedCount}개 보류)` : ''}`
      : `ℹ️ 추가할 새 상황이 없어요.${skippedCount ? ` (이미 있는 상황 ${skippedCount}개)` : ''}`,
  };
}
