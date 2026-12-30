// 마음잇기 AI — 앱 공통 셸 유틸리티 (토스트 · 모달 접근성/포커스 트랩 · 반짝이 축하 · 탭 선택 · 포트폴리오 인쇄)

export function updateCharCounter(elId, currentLen, maxLen) {
  const counter = document.getElementById(elId);
  if (!counter) return;
  counter.textContent = `${currentLen.toLocaleString('ko-KR')} / ${maxLen.toLocaleString('ko-KR')}자`;
  counter.classList.toggle('near-limit', currentLen >= Math.floor(maxLen * 0.9));
}

export function syncTabSelection(selector, isMatchFn) {
  document.querySelectorAll(selector).forEach(btn => {
    const active = Boolean(isMatchFn(btn));
    btn.classList.toggle('active', active);
    if (btn.getAttribute('role') === 'tab') {
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }
  });
}

export function triggerPortfolioPrintHtml(html) {
  const container = document.getElementById('print-portfolio');
  if (!container) return;
  container.innerHTML = html;
  document.body.classList.add('printing-portfolio');
  const cleanup = () => {
    document.body.classList.remove('printing-portfolio');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  setTimeout(cleanup, 1500);
}

export function getFocusableElements(container) {
  return [...container.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter(el => el.offsetParent !== null);
}

export function createAppShell(options = {}) {
  const onBeforeModalOpen = options.onBeforeModalOpen || (() => {});
  const onBeforeModalClose = options.onBeforeModalClose || (() => {});

  let toastTimer = null;
  let toastActionHandler = null;
  let lastCelebrationAt = 0;
  let lastFocusedBeforeModal = null;
  let openModalId = null;

  function showToast(message, opts = {}) {
    const el = document.getElementById('toast');
    if (!el) return;
    const textEl = document.getElementById('toast-text');
    const actionBtn = document.getElementById('toast-action-btn');

    if (textEl) textEl.textContent = message;
    else el.textContent = message;

    toastActionHandler = null;
    if (actionBtn) {
      if (opts.actionLabel && typeof opts.onAction === 'function') {
        actionBtn.textContent = opts.actionLabel;
        actionBtn.classList.remove('hidden');
        toastActionHandler = opts.onAction;
      } else {
        actionBtn.textContent = '';
        actionBtn.classList.add('hidden');
      }
    }

    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    const duration = Number(opts.duration) > 0 ? Number(opts.duration) : 2600;
    toastTimer = setTimeout(() => {
      el.classList.add('hidden');
      toastActionHandler = null;
    }, duration);
  }

  function dismissToast() {
    toastActionHandler = null;
    clearTimeout(toastTimer);
    document.getElementById('toast')?.classList.add('hidden');
  }

  function bindToastEvents() {
    document.getElementById('toast-action-btn')?.addEventListener('click', () => {
      const fn = toastActionHandler;
      toastActionHandler = null;
      clearTimeout(toastTimer);
      document.getElementById('toast')?.classList.add('hidden');
      if (typeof fn === 'function') fn();
    });
    document.getElementById('toast-close-btn')?.addEventListener('click', dismissToast);
  }

  function celebrateSparkles() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const now = Date.now();
    if (now - lastCelebrationAt < 900) return;
    lastCelebrationAt = now;
    document.querySelectorAll('.sparkle-layer').forEach(el => el.remove());
    const layer = document.createElement('div');
    layer.className = 'sparkle-layer';
    layer.setAttribute('aria-hidden', 'true');
    const icons = ['💖', '✨', '🌟', '🎉', '💛', '💫'];
    for (let i = 0; i < 10; i++) {
      const p = document.createElement('span');
      p.className = 'sparkle-dot';
      p.textContent = icons[i % icons.length];
      p.style.left = `${18 + Math.random() * 64}%`;
      p.style.animationDelay = `${(i * 0.045).toFixed(2)}s`;
      p.style.setProperty('--drift', `${Math.round((Math.random() - 0.5) * 90)}px`);
      layer.appendChild(p);
    }
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 1250);
  }

  function openModal(id) {
    onBeforeModalOpen(id);
    const modal = document.getElementById(id);
    if (!modal) return;
    if (openModalId && openModalId !== id) {
      const prev = document.getElementById(openModalId);
      if (prev) prev.classList.add('hidden');
    } else {
      lastFocusedBeforeModal = document.activeElement;
    }
    openModalId = id;
    modal.classList.remove('hidden');
    const focusables = getFocusableElements(modal);
    if (focusables.length > 0) focusables[0].focus();
  }

  function closeModal(id) {
    onBeforeModalClose(id);
    const modal = document.getElementById(id);
    if (!modal || modal.classList.contains('hidden')) return;
    modal.classList.add('hidden');
    if (openModalId === id) {
      openModalId = null;
      if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
        lastFocusedBeforeModal.focus();
      }
      lastFocusedBeforeModal = null;
    }
  }

  function bindModalBackdropClose(modalIds = []) {
    modalIds.forEach(modalId => {
      document.getElementById(modalId)?.addEventListener('click', e => {
        if (e.target.id === modalId) closeModal(modalId);
      });
    });
  }

  function handleModalTabTrap(e) {
    if (!openModalId || e.key !== 'Tab') return false;
    const modal = document.getElementById(openModalId);
    const focusables = modal ? getFocusableElements(modal) : [];
    if (focusables.length > 0) {
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    return true;
  }

  return {
    showToast,
    dismissToast,
    bindToastEvents,
    celebrateSparkles,
    openModal,
    closeModal,
    getOpenModalId: () => openModalId,
    bindModalBackdropClose,
    handleModalTabTrap,
  };
}
