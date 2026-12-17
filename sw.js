/* 麻雀成績管理 サービスワーカー
 * 目的：ホーム画面に追加したときのアプリ化と、電波が無いときの起動。
 * - index.html：ネット優先（新しい版をすぐ届ける）。つながらない時だけ保存済みの版を出す
 * - アイコン等と CDN のライブラリ：保存済みを先に出し、裏で更新
 * - Firestore / 認証の通信には触らない（データの同期は Firebase 側のオフライン機能に任せる）
 * 版を上げるときは CACHE の番号を変える（古い保存分は activate で消える）
 */
const CACHE = 'majan-v2.8';
const CORE = ['./', './index.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'];
const CDN_HOSTS = ['cdn.jsdelivr.net', 'www.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    return (await cache.match(req, { ignoreSearch: true })) || (await cache.match('./index.html')) || Response.error();
  }
}
async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  const net = fetch(req).then(res => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; }).catch(() => null);
  return hit || (await net) || Response.error();
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('.html')) { e.respondWith(networkFirst(req)); return; }
    e.respondWith(staleWhileRevalidate(req)); return;
  }
  if (CDN_HOSTS.includes(url.hostname) && /\.js$/.test(url.pathname)) { e.respondWith(staleWhileRevalidate(req)); return; }
  /* それ以外（Firestore・認証など）は素通し */
});
