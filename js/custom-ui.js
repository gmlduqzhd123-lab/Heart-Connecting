// 마음잇기 AI — 우리 반 커스텀 시나리오 생성·수정 모달 헬퍼 & 삭제 Undo 스냅샷 관리
import {
  STORAGE_KEYS,
  MAX_CUSTOM_SCENARIOS,
} from './constants.js';
import {
  getStorage,
  setStorage,
  getReflectionKey,
  getStepsKey,
  sanitizeCustomScenario,
  saveCustomScenarios,
} from './storage.js';

export function populateCustomScenarioForm(scenario = null) {
  const form = document.getElementById('custom-scenario-form');
  const titleEl = document.getElementById('custom-modal-title');
  const submitBtn = document.getElementById('submit-custom-btn');

  if (!scenario) {
    form?.reset();
    if (titleEl) titleEl.textContent = '➕ 우리 반 상황 직접 만들기';
    if (submitBtn) submitBtn.textContent = '✨ 상황 만들고 바로 연습';
    return null;
  }

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val ?? '';
  };
  setVal('custom-category', scenario.category || '친구 관계');
  setVal('custom-emotion', scenario.teaching?.emotion || '서운함');
  setVal('custom-title', scenario.title || '');
  setVal('custom-situation', scenario.situation || '');
  setVal('custom-harsh', scenario.compare?.harsh || '');
  setVal('custom-kind', scenario.compare?.kind || '');
  setVal('custom-questions', Array.isArray(scenario.questions) ? scenario.questions.join('\n') : '');

  if (titleEl) titleEl.textContent = '✏️ 우리 반 상황 수정하기';
  if (submitBtn) submitBtn.textContent = '💾 수정 내용 저장';
  return scenario.id;
}

export function readCustomScenarioForm(editingId = null) {
  return sanitizeCustomScenario({
    category: document.getElementById('custom-category')?.value,
    emotion: document.getElementById('custom-emotion')?.value,
    title: document.getElementById('custom-title')?.value,
    situation: document.getElementById('custom-situation')?.value,
    harsh: document.getElementById('custom-harsh')?.value,
    kind: document.getElementById('custom-kind')?.value,
    questions: document.getElementById('custom-questions')?.value,
  }, editingId);
}

export function snapshotSingleCustomScenario(scenario, memoryMode) {
  const id = scenario.id;
  let reflection = null;
  let steps = null;
  let metaDate = null;
  if (!memoryMode) {
    try {
      reflection = localStorage.getItem(getReflectionKey(id));
      steps = localStorage.getItem(getStepsKey(id));
      const meta = getStorage(STORAGE_KEYS.reflectionMeta, {});
      if (meta && typeof meta === 'object' && meta[id]) metaDate = meta[id];
    } catch {}
  }
  return { scenario: { ...scenario }, reflection, steps, metaDate };
}

export function restoreDeletedCustomScenario(snapshot, currentList, memoryMode) {
  if (!snapshot?.scenario) return currentList;
  const sc = snapshot.scenario;
  const exists = currentList.some(s => s.id === sc.id);
  const nextList = exists ? currentList : [sc, ...currentList].slice(0, MAX_CUSTOM_SCENARIOS);
  if (!memoryMode) {
    saveCustomScenarios(nextList);
    try {
      if (snapshot.reflection !== null) localStorage.setItem(getReflectionKey(sc.id), snapshot.reflection);
      if (snapshot.steps !== null) localStorage.setItem(getStepsKey(sc.id), snapshot.steps);
      if (snapshot.metaDate) {
        const meta = getStorage(STORAGE_KEYS.reflectionMeta, {});
        meta[sc.id] = snapshot.metaDate;
        setStorage(STORAGE_KEYS.reflectionMeta, meta);
      }
    } catch {}
  }
  return nextList;
}
