// 마음잇기 AI 오프라인 캐시 — 같은 주소의 다른 엽쌤 앱과 캐시 저장소를 같이 쓰므로 내 접두어 캐시만 지운다
const CACHE = 'heart-connecting-v15';
const CACHE_PREFIX = 'heart-connecting-v';
const CORE = ['./', './index.html', './styles.css', './css/tokens.css', './css/layout.css', './css/components.css', './css/practice.css', './css/modals.css', './css/themes.css', './css/print.css', './script.js', './js/constants.js', './js/storage.js', './js/qr.js', './js/backup.js', './js/bundle-print.js', './js/tts.js', './js/mind-card.js', './js/custom-ui.js', './js/garden.js', './js/challenge.js', './js/branch-sim.js', './js/courses.js', './js/roulette.js', './js/poster-print.js', './js/pair-roleplay.js', './js/custom-pack.js', './js/speech-coach.js', './js/growth-report.js', './js/class-pledge.js', './js/breathing.js', './js/board-poll.js', './js/family-guide.js', './js/imessage-studio.js', './js/streak.js', './js/class-log.js', './js/emotion-guide.js', './js/app-shell.js', './js/explore-ui.js', './js/practice-ui.js', './js/practice-extras-ui.js', './js/student-tools-ui.js', './js/teacher-ui.js', './js/teacher-tools-ui.js', './scenarios.json', './manifest.webmanifest', './ys-install.js', './ys-qr.js', './qr.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(req).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(req, c)); } return res; })
    .catch(() => caches.match(req).then(hit => hit || (req.mode === 'navigate' ? caches.match('./index.html') : undefined))));
});
