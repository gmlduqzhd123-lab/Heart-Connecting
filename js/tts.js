// 마음잇기 AI — 오프라인 음성 읽어주기(TTS) · voiceschanged 안정화 · 말풍선 개별 재생 · 1인 번갈아 역할극 컨트롤러
import { TTS_RATES } from './constants.js';

let cachedKoVoice = null;
let voicesInitialized = false;
let activeTtsTarget = null;
let activeBubbleIndex = -1;
let onStateChangeCb = null;

// 1인 역할극 상태
let roleplayActive = false;
let roleplayTurns = []; // [{ index, role, text, isMine }]
let roleplayTurnIdx = 0;

export function isTtsSupported() {
  return typeof window !== 'undefined'
    && 'speechSynthesis' in window
    && typeof SpeechSynthesisUtterance !== 'undefined';
}

function refreshKoreanVoice() {
  if (!isTtsSupported()) return null;
  try {
    const voices = window.speechSynthesis.getVoices() || [];
    cachedKoVoice = voices.find(v => v.lang && v.lang.toLowerCase() === 'ko-kr')
      || voices.find(v => v.lang && v.lang.toLowerCase().startsWith('ko'))
      || null;
  } catch {
    cachedKoVoice = null;
  }
  return cachedKoVoice;
}

export function initTts(onStateChange) {
  onStateChangeCb = typeof onStateChange === 'function' ? onStateChange : null;
  if (!isTtsSupported() || voicesInitialized) return;
  voicesInitialized = true;
  refreshKoreanVoice();
  try {
    window.speechSynthesis.addEventListener('voiceschanged', refreshKoreanVoice);
  } catch {
    try { window.speechSynthesis.onvoiceschanged = refreshKoreanVoice; } catch {}
  }
}

function emitState() {
  if (onStateChangeCb) {
    onStateChangeCb({
      activeTarget: activeTtsTarget,
      activeBubbleIndex,
      roleplayActive,
      roleplayTurnIdx,
      roleplayTotal: roleplayTurns.length,
      currentTurn: roleplayActive ? (roleplayTurns[roleplayTurnIdx] || null) : null,
    });
  }
}

export function getTtsState() {
  return {
    activeTarget: activeTtsTarget,
    activeBubbleIndex,
    roleplayActive,
    roleplayTurnIdx,
    roleplayTotal: roleplayTurns.length,
    currentTurn: roleplayActive ? (roleplayTurns[roleplayTurnIdx] || null) : null,
  };
}

export function stopSpeaking(keepRoleplay = false) {
  if (isTtsSupported()) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
  activeTtsTarget = null;
  if (!keepRoleplay) {
    activeBubbleIndex = -1;
    roleplayActive = false;
    roleplayTurns = [];
    roleplayTurnIdx = 0;
  }
  emitState();
}

export function speakText(text, target, rateIndex = 1, options = {}) {
  if (!isTtsSupported()) {
    if (options.onUnsupported) options.onUnsupported();
    return false;
  }
  if (!options.force && activeTtsTarget === target && options.bubbleIndex === undefined) {
    stopSpeaking(false);
    return false;
  }
  if (!options.force && options.bubbleIndex !== undefined && activeTtsTarget === target && activeBubbleIndex === options.bubbleIndex) {
    stopSpeaking(false);
    return false;
  }

  stopSpeaking(Boolean(options.keepRoleplay));
  try {
    const utter = new SpeechSynthesisUtterance(String(text || ''));
    utter.lang = 'ko-KR';
    utter.rate = (TTS_RATES[rateIndex] || TTS_RATES[1]).rate;
    if (typeof options.pitch === 'number' && Number.isFinite(options.pitch)) {
      utter.pitch = Math.max(0.6, Math.min(1.5, options.pitch));
    }
    const voice = cachedKoVoice || refreshKoreanVoice();
    if (voice) utter.voice = voice;

    activeTtsTarget = target;
    activeBubbleIndex = options.bubbleIndex !== undefined ? options.bubbleIndex : -1;
    emitState();

    utter.onend = () => {
      if (activeTtsTarget === target) {
        activeTtsTarget = null;
        if (!roleplayActive) activeBubbleIndex = -1;
        emitState();
        if (typeof options.onEnd === 'function') options.onEnd();
      }
    };
    utter.onerror = () => {
      if (activeTtsTarget === target) {
        activeTtsTarget = null;
        if (!roleplayActive) activeBubbleIndex = -1;
        emitState();
        if (typeof options.onError === 'function') options.onError();
      }
    };
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    activeTtsTarget = null;
    if (!roleplayActive) activeBubbleIndex = -1;
    emitState();
    if (typeof options.onError === 'function') options.onError();
    return false;
  }
}

export function startRoleplayTurns(turns, rateIndex = 1) {
  stopSpeaking(false);
  if (!Array.isArray(turns) || turns.length === 0) return false;
  roleplayActive = true;
  roleplayTurns = turns;
  roleplayTurnIdx = 0;
  runCurrentRoleplayTurn(rateIndex);
  return true;
}

export function advanceRoleplayTurn(rateIndex = 1) {
  if (!roleplayActive) return { finished: false };
  if (roleplayTurnIdx + 1 >= roleplayTurns.length) {
    stopSpeaking(false);
    return { finished: true };
  }
  roleplayTurnIdx++;
  runCurrentRoleplayTurn(rateIndex);
  return { finished: false, turn: roleplayTurns[roleplayTurnIdx] };
}

function runCurrentRoleplayTurn(rateIndex) {
  const turn = roleplayTurns[roleplayTurnIdx];
  if (!turn) {
    stopSpeaking(false);
    return;
  }
  activeBubbleIndex = turn.index;
  if (turn.isMine) {
    // 내 차례: TTS 중지 후 학생이 직접 소리 내어 말하도록 대기
    if (isTtsSupported()) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    activeTtsTarget = null;
    emitState();
  } else {
    // 상대 역할 차례: 상대 대사를 차분한 톤(pitch 0.92)으로 재생해 화자 구분감 부여
    emitState();
    if (isTtsSupported()) {
      speakText(turn.text, `roleplay_${turn.index}`, rateIndex, {
        force: true,
        keepRoleplay: true,
        bubbleIndex: turn.index,
        pitch: 0.92,
      });
    }
  }
}
