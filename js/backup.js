// 마음잇기 AI — JSON 기록 백업 내보내기 & 검증·원자적 롤백 복원 모듈
import {
  STORAGE_PREFIX,
  STORAGE_KEYS,
  MAX_REFLECTION_LEN,
  MAX_STEP_LEN,
  MAX_CUSTOM_SCENARIOS,
  BACKUP_SCHEMA_VERSION,
  ALLOWED_BADGE_IDS,
} from './constants.js';
import {
  isMemoryMode,
  getStorage,
  getReflectionKey,
  getStepsKey,
  snapshotProgressStorage,
  wipeProgressStorage,
  sanitizeCustomScenario,
  loadCustomScenarios,
  notifyStorageError,
} from './storage.js';

export function buildBackupPayload({ validIds, opened, favorites, reflectionMeta }) {
  const rawCompleted = getStorage(STORAGE_KEYS.completed, []);
  const completed = Array.isArray(rawCompleted)
    ? Array.from(new Set(rawCompleted.filter(id => validIds.size === 0 || validIds.has(id))))
    : [];
  const swappedCount = Math.max(0, Math.floor(Number(getStorage(STORAGE_KEYS.swappedCount, 0)) || 0));
  const rawBadges = getStorage(STORAGE_KEYS.unlockedBadges, []);
  const unlockedBadges = Array.isArray(rawBadges)
    ? Array.from(new Set(rawBadges.filter(id => ALLOWED_BADGE_IDS.has(id))))
    : [];
  const customScenarios = loadCustomScenarios();
  const rawMoodShift = getStorage(STORAGE_KEYS.moodShift, {});
  const moodShift = {};
  if (rawMoodShift && typeof rawMoodShift === 'object' && !Array.isArray(rawMoodShift)) {
    for (const [id, entry] of Object.entries(rawMoodShift)) {
      if ((validIds.size === 0 || validIds.has(id) || id.startsWith('custom_s_')) && entry && typeof entry === 'object') {
        moodShift[id] = {
          before: String(entry.before || '').slice(0, 30),
          after: String(entry.after || '').slice(0, 20),
          label: String(entry.label || '').slice(0, 40),
          date: String(entry.date || '').slice(0, 20),
        };
      }
    }
  }

  const reflections = {};
  const steps = {};
  try {
    const refPrefix = `${STORAGE_PREFIX}reflection_`;
    const stepPrefix = `${STORAGE_PREFIX}steps_`;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k.startsWith(refPrefix)) {
        const id = k.slice(refPrefix.length);
        const val = (localStorage.getItem(k) || '').trim().slice(0, MAX_REFLECTION_LEN);
        if (val && (validIds.size === 0 || validIds.has(id) || id.startsWith('custom_s_'))) reflections[id] = val;
      } else if (k.startsWith(stepPrefix)) {
        const id = k.slice(stepPrefix.length);
        if (validIds.size > 0 && !validIds.has(id) && !id.startsWith('custom_s_')) continue;
        const parsed = JSON.parse(localStorage.getItem(k) || '{}');
        const cleaned = {
          1: String(parsed?.[1] || '').slice(0, MAX_STEP_LEN),
          2: String(parsed?.[2] || '').slice(0, MAX_STEP_LEN),
          3: String(parsed?.[3] || '').slice(0, MAX_STEP_LEN),
        };
        if (cleaned[1].trim() || cleaned[2].trim() || cleaned[3].trim()) steps[id] = cleaned;
      }
    }
  } catch {}

  const rawChallengeStats = getStorage(STORAGE_KEYS.challengeStats, null);
  const challengeStats = rawChallengeStats && typeof rawChallengeStats === 'object'
    ? {
      plays: Math.max(0, Math.floor(Number(rawChallengeStats.plays) || 0)),
      bestScore: Math.max(0, Math.min(20, Math.floor(Number(rawChallengeStats.bestScore) || 0))),
      bestCombo: Math.max(0, Math.min(20, Math.floor(Number(rawChallengeStats.bestCombo) || 0))),
    }
    : null;
  const rawWeekly = getStorage(STORAGE_KEYS.weeklyMissions, null);
  const weeklyMissions = rawWeekly && typeof rawWeekly === 'object' && typeof rawWeekly.weekKey === 'string' && Array.isArray(rawWeekly.done)
    ? {
      weekKey: rawWeekly.weekKey.slice(0, 16),
      done: Array.from(new Set(rawWeekly.done.filter(id => typeof id === 'string').map(id => id.slice(0, 32)))),
    }
    : null;

  const rawClassPledge = getStorage(STORAGE_KEYS.classPledge, null);
  const classPledge = rawClassPledge && typeof rawClassPledge === 'object' && Array.isArray(rawClassPledge.pledges)
    ? {
      className: String(rawClassPledge.className || '우리 반').slice(0, 40),
      pledges: rawClassPledge.pledges.map(l => String(l || '').trim().slice(0, 90)).filter(Boolean).slice(0, 5),
      updatedAt: String(rawClassPledge.updatedAt || '').slice(0, 20),
    }
    : null;

  const rawActivityDates = getStorage(STORAGE_KEYS.activityDates, []);
  const activityDates = Array.isArray(rawActivityDates)
    ? Array.from(new Set(rawActivityDates.filter(s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)))).sort().slice(-365)
    : [];

  const rawClassTaught = getStorage(STORAGE_KEYS.classTaught, {});
  const classTaught = {};
  if (rawClassTaught && typeof rawClassTaught === 'object' && !Array.isArray(rawClassTaught)) {
    for (const [id, entry] of Object.entries(rawClassTaught)) {
      if ((validIds.size === 0 || validIds.has(id) || id.startsWith('custom_s_')) && entry && typeof entry === 'object') {
        classTaught[id] = {
          date: String(entry.date || '').slice(0, 20),
          note: String(entry.note || '').slice(0, 120),
        };
      }
    }
  }

  return {
    app: 'heart-connecting',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      opened: Array.from(new Set(opened)),
      favorites: Array.from(new Set(favorites)),
      completed,
      swappedCount,
      unlockedBadges,
      reflectionMeta,
      moodShift,
      challengeStats,
      weeklyMissions,
      classPledge,
      activityDates,
      classTaught,
      reflections,
      steps,
      customScenarios,
    },
  };
}

export function validateAndApplyBackup(rawText, baseValidIds) {
  if (isMemoryMode()) {
    return { ok: false, reason: 'memory_mode', message: '🔒 공용 기기 모드를 먼저 끈 뒤 백업 파일을 복원해 주세요.' };
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, reason: 'invalid_json', message: '⚠️ 손상되었거나 올바른 JSON 형식이 아닌 파일이에요. 기존 기록은 안전하게 유지됐어요.' };
  }

  if (!parsed || typeof parsed !== 'object' || parsed.app !== 'heart-connecting' || !parsed.data || typeof parsed.data !== 'object') {
    return { ok: false, reason: 'wrong_app', message: '⚠️ 마음잇기 AI 백업 파일이 아니에요. 기존 기록은 그대로 유지됐어요.' };
  }

  const ver = Number(parsed.schemaVersion);
  if (!Number.isInteger(ver) || ver < 1) {
    return { ok: false, reason: 'invalid_version', message: '⚠️ 백업 파일의 버전 정보가 올바르지 않아요. 기존 기록은 유지됐어요.' };
  }
  if (ver > BACKUP_SCHEMA_VERSION) {
    return { ok: false, reason: 'unsupported_version', message: '⚠️ 더 최신 버전에서 만든 백업 파일이에요. 앱을 새로고침한 뒤 다시 시도해 주세요.' };
  }

  const d = parsed.data;
  const customScenarios = Array.isArray(d.customScenarios)
    ? d.customScenarios.map(item => sanitizeCustomScenario(item, item?.id)).filter(Boolean).slice(0, MAX_CUSTOM_SCENARIOS)
    : [];

  const validIds = new Set(baseValidIds);
  for (const cs of customScenarios) validIds.add(cs.id);
  const isValidId = id => typeof id === 'string' && (validIds.size === 0 || validIds.has(id) || /^custom_s_[a-z0-9]{4,16}$/.test(id));

  const opened = Array.isArray(d.opened) ? Array.from(new Set(d.opened.filter(isValidId))) : [];
  const favorites = Array.isArray(d.favorites) ? Array.from(new Set(d.favorites.filter(isValidId))) : [];
  const completed = Array.isArray(d.completed) ? Array.from(new Set(d.completed.filter(isValidId))) : [];
  const unlockedBadges = Array.isArray(d.unlockedBadges)
    ? Array.from(new Set(d.unlockedBadges.filter(b => typeof b === 'string' && ALLOWED_BADGE_IDS.has(b))))
    : [];
  const swappedCount = Math.max(0, Math.min(99999, Math.floor(Number(d.swappedCount) || 0)));

  const reflections = {};
  if (d.reflections && typeof d.reflections === 'object' && !Array.isArray(d.reflections)) {
    for (const [id, val] of Object.entries(d.reflections)) {
      if (isValidId(id) && typeof val === 'string') {
        const clean = val.trim().slice(0, MAX_REFLECTION_LEN);
        if (clean) reflections[id] = clean;
      }
    }
  }

  const reflectionMeta = {};
  if (d.reflectionMeta && typeof d.reflectionMeta === 'object' && !Array.isArray(d.reflectionMeta)) {
    for (const [id, val] of Object.entries(d.reflectionMeta)) {
      if (isValidId(id) && typeof val === 'string') {
        reflectionMeta[id] = val.trim().slice(0, 20);
      }
    }
  }

  const moodShift = {};
  if (d.moodShift && typeof d.moodShift === 'object' && !Array.isArray(d.moodShift)) {
    for (const [id, entry] of Object.entries(d.moodShift)) {
      if (isValidId(id) && entry && typeof entry === 'object') {
        moodShift[id] = {
          before: String(entry.before || '').slice(0, 30),
          after: String(entry.after || '').slice(0, 20),
          label: String(entry.label || '').slice(0, 40),
          date: String(entry.date || '').slice(0, 20),
        };
      }
    }
  }

  const steps = {};
  if (d.steps && typeof d.steps === 'object' && !Array.isArray(d.steps)) {
    for (const [id, val] of Object.entries(d.steps)) {
      if (isValidId(id) && val && typeof val === 'object') {
        const cleaned = {
          1: typeof val[1] === 'string' ? val[1].slice(0, MAX_STEP_LEN) : '',
          2: typeof val[2] === 'string' ? val[2].slice(0, MAX_STEP_LEN) : '',
          3: typeof val[3] === 'string' ? val[3].slice(0, MAX_STEP_LEN) : '',
        };
        if (cleaned[1].trim() || cleaned[2].trim() || cleaned[3].trim()) steps[id] = cleaned;
      }
    }
  }

  const challengeStats = d.challengeStats && typeof d.challengeStats === 'object' && !Array.isArray(d.challengeStats)
    ? {
      plays: Math.max(0, Math.min(99999, Math.floor(Number(d.challengeStats.plays) || 0))),
      bestScore: Math.max(0, Math.min(20, Math.floor(Number(d.challengeStats.bestScore) || 0))),
      bestCombo: Math.max(0, Math.min(20, Math.floor(Number(d.challengeStats.bestCombo) || 0))),
    }
    : null;

  const weeklyMissions = d.weeklyMissions
    && typeof d.weeklyMissions === 'object'
    && !Array.isArray(d.weeklyMissions)
    && typeof d.weeklyMissions.weekKey === 'string'
    && /^\d{4}-W\d{2}$/.test(d.weeklyMissions.weekKey)
    && Array.isArray(d.weeklyMissions.done)
    ? {
      weekKey: d.weeklyMissions.weekKey,
      done: Array.from(new Set(d.weeklyMissions.done.filter(id => typeof id === 'string').map(id => id.slice(0, 32)))),
    }
    : null;

  const classPledge = d.classPledge
    && typeof d.classPledge === 'object'
    && !Array.isArray(d.classPledge)
    && Array.isArray(d.classPledge.pledges)
    ? {
      className: String(d.classPledge.className || '우리 반').trim().slice(0, 40) || '우리 반',
      pledges: d.classPledge.pledges.map(l => String(l || '').trim().slice(0, 90)).filter(Boolean).slice(0, 5),
      updatedAt: String(d.classPledge.updatedAt || '').slice(0, 20),
    }
    : null;

  const activityDates = Array.isArray(d.activityDates)
    ? Array.from(new Set(d.activityDates.filter(s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)))).sort().slice(-365)
    : [];

  const classTaught = {};
  if (d.classTaught && typeof d.classTaught === 'object' && !Array.isArray(d.classTaught)) {
    for (const [id, entry] of Object.entries(d.classTaught)) {
      if (isValidId(id) && entry && typeof entry === 'object') {
        classTaught[id] = {
          date: String(entry.date || '').slice(0, 20),
          note: String(entry.note || '').slice(0, 120),
        };
      }
    }
  }

  // 원자적 적용: 실패 시 기존 기록 100% 롤백
  const prevSnapshot = snapshotProgressStorage();
  try {
    wipeProgressStorage(false);
    localStorage.setItem(STORAGE_KEYS.opened, JSON.stringify(opened));
    localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favorites));
    localStorage.setItem(STORAGE_KEYS.completed, JSON.stringify(completed));
    localStorage.setItem(STORAGE_KEYS.swappedCount, JSON.stringify(swappedCount));
    if (unlockedBadges.length > 0) {
      localStorage.setItem(STORAGE_KEYS.unlockedBadges, JSON.stringify(unlockedBadges));
    }
    localStorage.setItem(STORAGE_KEYS.reflectionMeta, JSON.stringify(reflectionMeta));
    if (Object.keys(moodShift).length > 0) {
      localStorage.setItem(STORAGE_KEYS.moodShift, JSON.stringify(moodShift));
    }
    if (challengeStats && challengeStats.plays > 0) {
      localStorage.setItem(STORAGE_KEYS.challengeStats, JSON.stringify(challengeStats));
    }
    if (weeklyMissions && weeklyMissions.done.length > 0) {
      localStorage.setItem(STORAGE_KEYS.weeklyMissions, JSON.stringify(weeklyMissions));
    }
    if (classPledge && classPledge.pledges.length > 0) {
      localStorage.setItem(STORAGE_KEYS.classPledge, JSON.stringify(classPledge));
    }
    if (activityDates.length > 0) {
      localStorage.setItem(STORAGE_KEYS.activityDates, JSON.stringify(activityDates));
    }
    if (Object.keys(classTaught).length > 0) {
      localStorage.setItem(STORAGE_KEYS.classTaught, JSON.stringify(classTaught));
    }
    if (customScenarios.length > 0) {
      localStorage.setItem(STORAGE_KEYS.customScenarios, JSON.stringify(customScenarios));
    }
    for (const [id, text] of Object.entries(reflections)) {
      localStorage.setItem(getReflectionKey(id), text);
    }
    for (const [id, obj] of Object.entries(steps)) {
      localStorage.setItem(getStepsKey(id), JSON.stringify(obj));
    }
  } catch (err) {
    wipeProgressStorage(false);
    try {
      for (const [k, v] of Object.entries(prevSnapshot)) {
        if (v !== null) localStorage.setItem(k, v);
      }
    } catch {}
    notifyStorageError(err);
    return { ok: false, reason: 'storage_error', message: '⚠️ 복원 중 저장 공간 오류가 발생해 기존 기록으로 안전하게 되돌렸어요.' };
  }

  return {
    ok: true,
    opened: opened.length,
    completed: completed.length,
    reflections: Object.keys(reflections).length,
    favorites: favorites.length,
    customScenarios: customScenarios.length,
  };
}
