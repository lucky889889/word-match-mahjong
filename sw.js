const CACHE_NAME = 'word-match-mahjong-v4';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css?v=4',
  './js/words-bank.js?v=4',
  './js/sound.js?v=4',
  './js/game.js?v=4',
  './icons/icon.svg',
  './data/meta.json',
  './data/a1.json',
  './data/a2.json',
  './data/b1.json',
  './data/b2.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // 绝不拦截跨域请求（如外部 MP3 真人发音流）
  if (url.origin !== self.location.origin) return;

  const isDataOrIcon = url.pathname.includes('/data/') || url.pathname.includes('/icons/');

  if (isDataOrIcon) {
    // 词库 JSON 与图标：缓存优先 + 后台更新
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const net = fetch(event.request)
          .then((res) => {
            if (res && res.status === 200) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || net;
      })
    );
    return;
  }

  // HTML / JS / CSS：网络优先，确保手机 PWA 立即拿到最新修复，离线时回退缓存
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
