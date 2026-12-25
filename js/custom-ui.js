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

export const CUSTOM_SCENARIO_TEMPLATES = {
  sports: {
    label: '🏃 체육·놀이 규칙',
    category: '놀이터',
    emotion: '억울함',
    title: '체육 경기 규칙 판정 때문에 의견이 갈렸어',
    situation: '체육 시간 피구·축구 경기를 하다가 아웃 여부로 서로 의견이 달라 목소리가 커졌어.',
    harsh: '너 반칙했으면서 왜 우겨! 같이 안 해!',
    kind: '방금 판정이 애매해서 조금 억울했어. 잠깐 멈추고 다시 규칙을 확인해 보자.',
    questions: '경기가 과열됐을 때 서로 기분 상하지 않게 판정하는 약속은 무엇일까요?',
  },
  digital: {
    label: '📱 단톡방·사진 오해',
    category: '온라인·디지털',
    emotion: '불편함',
    title: '단톡방 말투나 사진 때문에 기분이 상했어',
    situation: '학급 단체방에서 내 사진이 허락 없이 올라오거나 짧은 답장 말투 때문에 오해가 생겼어.',
    harsh: '왜 허락도 없이 올려? 진짜 기분 나빠!',
    kind: '내 사진이 허락 없이 올라와서 당황스럽고 불편했어. 다음엔 미리 물어보고 올려 줬으면 좋겠어.',
    questions: '온라인에서 오해가 생겼을 때 문자로 싸우지 않고 푸는 방법은 무엇일까요?',
  },
  group: {
    label: '👥 모둠 역할 분담',
    category: '모둠 활동',
    emotion: '답답함',
    title: '모둠 활동 역할이 한쪽으로 쏠려 답답해',
    situation: '발표 자료를 함께 만들기로 했는데 맡은 역할을 미루는 친구가 있어 시간이 부족해졌어.',
    harsh: '너는 왜 맨날 아무것도 안 해? 다 나만 하잖아!',
    kind: '시간이 부족해서 마음이 급하고 답답했어. 남은 부분을 같이 나눠서 지금 마무리해 볼까?',
    questions: '모둠에서 모두가 공정하게 참여하도록 역할을 나누는 좋은 방법은 무엇일까요?',
  },
  item: {
    label: '🎒 물건·자리 갈등',
    category: '쉬는 시간',
    emotion: '서운함',
    title: '내 학용품이나 자리를 말없이 써서 서운해',
    situation: '쉬는 시간에 잠깐 자리를 비운 사이 친구가 내 필기도구나 책상을 허락 없이 써서 엉망이 됐어.',
    harsh: '왜 내 물건 마음대로 만져? 다시는 빌려주지 않을 거야!',
    kind: '내 물건을 말없이 써서 조금 서운했어. 필요할 땐 먼저 물어보고 제자리에 돌려놔 줬으면 좋겠어.',
    questions: '친한 친구 사이라도 꼭 지켜야 할 물건·자리 예절에는 어떤 것이 있을까요?',
  },
};

export function applyCustomTemplate(templateId) {
  const tpl = CUSTOM_SCENARIO_TEMPLATES[templateId];
  if (!tpl) return false;
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val ?? '';
  };
  setVal('custom-category', tpl.category);
  setVal('custom-emotion', tpl.emotion);
  setVal('custom-title', tpl.title);
  setVal('custom-situation', tpl.situation);
  setVal('custom-harsh', tpl.harsh);
  setVal('custom-kind', tpl.kind);
  setVal('custom-questions', tpl.questions);
  return true;
}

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
