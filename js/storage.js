// 마음잇기 AI — localStorage 격리 저장, 레거시 이관, 우리 반 커스텀 시나리오 CRUD 및 공유 링크 인코딩
import {
  STORAGE_PREFIX,
  STORAGE_KEYS,
  TEACHER_CLASSROOM_KEYS,
  MAX_CUSTOM_SCENARIOS,
  CATEGORY_ORDER,
  ALLOWED_EMOTIONS,
} from './constants.js';

let memoryModeFlag = false;
let onStorageErrorCallback = null;

export function setMemoryModeFlag(enabled) {
  memoryModeFlag = Boolean(enabled);
}

export function isMemoryMode() {
  return memoryModeFlag;
}

export function setStorageErrorHandler(fn) {
  onStorageErrorCallback = typeof fn === 'function' ? fn : null;
}

export function isQuotaError(err) {
  if (!err) return false;
  return err.name === 'QuotaExceededError'
    || err.name === 'NS_ERROR_DOM_QUOTA_REACHED'
    || err.code === 22
    || err.code === 1014;
}

export function notifyStorageError(err) {
  if (onStorageErrorCallback) onStorageErrorCallback(err);
}

export function migrateLegacyStorage() {
  try {
    if (localStorage.getItem(STORAGE_KEYS.migrated)) return;

    const legacyOpened = localStorage.getItem('opened');
    if (legacyOpened && !localStorage.getItem(STORAGE_KEYS.opened)) {
      const parsed = JSON.parse(legacyOpened);
      if (Array.isArray(parsed)) {
        const mine = parsed.filter(id => typeof id === 'string' && id.startsWith('conflict_'));
        if (mine.length) localStorage.setItem(STORAGE_KEYS.opened, JSON.stringify(mine));
      }
    }

    const legacyFavs = localStorage.getItem('favorites');
    if (legacyFavs && !localStorage.getItem(STORAGE_KEYS.favorites)) {
      const parsed = JSON.parse(legacyFavs);
      if (Array.isArray(parsed)) {
        const mine = parsed.filter(id => typeof id === 'string' && id.startsWith('conflict_'));
        if (mine.length) localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(mine));
      }
    }

    const keys = Object.keys(localStorage);
    for (const k of keys) {
      if (k.startsWith('reflection_conflict_')) {
        const targetKey = `${STORAGE_PREFIX}${k}`;
        if (!localStorage.getItem(targetKey)) {
          localStorage.setItem(targetKey, localStorage.getItem(k) || '');
        }
      }
    }
    localStorage.setItem(STORAGE_KEYS.migrated, '1');
  } catch {}
}

export function getStorage(key, fallback) {
  if (memoryModeFlag && key !== STORAGE_KEYS.settings && !TEACHER_CLASSROOM_KEYS.has(key)) return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function setStorage(key, value) {
  if (memoryModeFlag && key !== STORAGE_KEYS.settings) return false;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    notifyStorageError(err);
    return false;
  }
}

export function setRawStorage(key, rawString) {
  if (memoryModeFlag && key !== STORAGE_KEYS.settings) return false;
  try {
    localStorage.setItem(key, rawString);
    return true;
  } catch (err) {
    notifyStorageError(err);
    return false;
  }
}

export function getReflectionKey(id) {
  return `${STORAGE_PREFIX}reflection_${id}`;
}

export function getStepsKey(id) {
  return `${STORAGE_PREFIX}steps_${id}`;
}

function isStudentProgressKey(k) {
  return Boolean(
    k
      && k.startsWith(STORAGE_PREFIX)
      && k !== STORAGE_KEYS.settings
      && k !== STORAGE_KEYS.migrated
      && !TEACHER_CLASSROOM_KEYS.has(k)
  );
}

export function snapshotProgressStorage(includeClassroom = true) {
  const snap = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      const keep = includeClassroom
        ? (k && k.startsWith(STORAGE_PREFIX) && k !== STORAGE_KEYS.settings && k !== STORAGE_KEYS.migrated)
        : isStudentProgressKey(k);
      if (keep) {
        snap[k] = localStorage.getItem(k);
      }
    }
  } catch {}
  return snap;
}

export function snapshotStudentProgressStorage() {
  return snapshotProgressStorage(false);
}

export function hasAnyStudentProgressStorage() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (isStudentProgressKey(k)) return true;
    }
  } catch {}
  return false;
}

export function wipeProgressStorage(preserveClassroom = false) {
  try {
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (
        k
        && k.startsWith(STORAGE_PREFIX)
        && k !== STORAGE_KEYS.settings
        && k !== STORAGE_KEYS.migrated
        && (!preserveClassroom || !TEACHER_CLASSROOM_KEYS.has(k))
      ) {
        toRemove.push(k);
      }
    }
    toRemove.forEach(k => localStorage.removeItem(k));
  } catch {}
}

export function wipeStudentProgressStorage() {
  wipeProgressStorage(true);
}

// ===== 우리 반 커스텀 시나리오 정규화 · 저장 · URL 공유 인코딩 =====
export function sanitizeCustomScenario(input, idOverride = null) {
  if (!input || typeof input !== 'object') return null;
  const title = String(input.title || '').trim().slice(0, 60);
  const situation = String(input.situation || '').trim().slice(0, 300);
  if (!title || situation.length < 5) return null;

  const category = CATEGORY_ORDER.includes(input.category) ? input.category : '친구 관계';
  const emotion = ALLOWED_EMOTIONS.includes(input.emotion || input.teaching?.emotion)
    ? (input.emotion || input.teaching?.emotion)
    : '서운함';

  const harsh = String(input.harsh || input.compare?.harsh || '').trim().slice(0, 140)
    || '너 때문에 기분 다 망쳤어! 왜 맨날 그렇게 해?';
  const kind = String(input.kind || input.compare?.kind || '').trim().slice(0, 140)
    || `나는 이런 상황에서 정말 ${emotion} 마음이 들었어. 다음에는 서로 배려해 줬으면 좋겠어.`;

  let questions = [];
  if (Array.isArray(input.questions)) {
    questions = input.questions.map(q => String(q || '').trim().slice(0, 120)).filter(Boolean).slice(0, 3);
  } else if (typeof input.questions === 'string') {
    questions = input.questions.split(/\n+/).map(q => q.trim().slice(0, 120)).filter(Boolean).slice(0, 3);
  }
  if (questions.length === 0) {
    questions = [
      '이 상황에서 나와 친구는 각각 어떤 기분이었을까요?',
      '서로 상처 주지 않고 해결하려면 어떤 말을 먼저 꺼내면 좋을까요?',
    ];
  } else if (questions.length === 1) {
    questions.push('비슷한 일이 다시 생긴다면 서로 어떤 약속을 정하면 좋을까요?');
  }

  const rawId = idOverride || input.id;
  const id = typeof rawId === 'string' && /^custom_[a-zA-Z0-9_-]{3,40}$/.test(rawId)
    ? rawId
    : `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const tip = String(input.tip || input.teaching?.tip || '').trim().slice(0, 200)
    || '우리 반에서 실제로 일어난 상황입니다. 누구를 탓하기보다 “앞으로 우리 반이 어떻게 말하면 좋을까?”에 초점을 맞춰 함께 이야기해 보세요.';

  return {
    id,
    isCustom: true,
    category,
    title,
    situation,
    keywords: [category, emotion, '우리 반', ...title.split(/\s+/).filter(w => w.length >= 2).slice(0, 3)],
    compare: { harsh, kind },
    scripts: [
      {
        role: '나',
        lines: [
          kind,
          '네 생각도 궁금해. 혹시 어떤 마음이었는지 말해 줄래?',
        ],
      },
      {
        role: '친구',
        lines: [
          '네가 그렇게 속상했을 줄 몰랐어. 말해 줘서 고마워.',
          '앞으로는 네 마음도 먼저 생각하고 조심할게.',
        ],
      },
    ],
    empathy_examples: [
      `이런 일을 겪으면 ${emotion} 마음이 드는 게 당연해.`,
      '네가 솔직하게 마음을 말해 줘서 나도 잘 이해할 수 있었어.',
    ],
    questions,
    teaching: {
      recommended: false,
      emotion,
      grade: '우리 반',
      tip,
    },
  };
}

export function loadCustomScenarios() {
  const raw = getStorage(STORAGE_KEYS.customScenarios, []);
  if (!Array.isArray(raw)) return [];
  return raw.map(item => sanitizeCustomScenario(item, item?.id)).filter(Boolean).slice(0, MAX_CUSTOM_SCENARIOS);
}

export function saveCustomScenarios(list) {
  const clean = (Array.isArray(list) ? list : [])
    .map(item => sanitizeCustomScenario(item, item?.id))
    .filter(Boolean)
    .slice(0, MAX_CUSTOM_SCENARIOS);
  return setStorage(STORAGE_KEYS.customScenarios, clean);
}

export function encodeCustomScenarioShare(scenario) {
  const compact = {
    c: scenario.category,
    e: scenario.teaching?.emotion || '서운함',
    t: scenario.title,
    s: scenario.situation,
    h: scenario.compare?.harsh || '',
    k: scenario.compare?.kind || '',
    q: (scenario.questions || []).slice(0, 2),
  };
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function hashPayloadBase36(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36).padStart(6, '0');
}

export function decodeCustomScenarioShare(encoded) {
  try {
    if (!encoded || encoded.length > 2400) return null;
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const bin = atob(base64 + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const jsonText = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object') return null;
    const stableId = `custom_s_${hashPayloadBase36(jsonText)}`;
    const sanitized = sanitizeCustomScenario({
      category: parsed.c,
      emotion: parsed.e,
      title: parsed.t,
      situation: parsed.s,
      harsh: parsed.h,
      kind: parsed.k,
      questions: parsed.q,
    }, stableId);
    if (!sanitized) return null;
    return { ...sanitized, isShared: true };
  } catch {
    return null;
  }
}
