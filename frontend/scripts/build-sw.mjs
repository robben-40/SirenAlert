import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

const directory = resolve('dist');
async function walk(path) {
  const files = [];
  for (const item of await readdir(path, { withFileTypes: true })) {
    const full = join(path, item.name);
    if (item.isDirectory()) files.push(...await walk(full));
    else if (item.name !== 'sw.js') files.push(full);
  }
  return files;
}
const files = (await walk(directory)).sort();
const digest = createHash('sha256');
for (const file of files) { digest.update(relative(directory, file)); digest.update(await readFile(file)); }
const version = digest.digest('hex').slice(0, 16);
const urls = files.map(file => '/' + relative(directory, file).replaceAll('\\', '/'));
const source = `const CACHE = 'sirenalert-shell-${version}';
const URLS = ${JSON.stringify(urls)};
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(URLS))));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('sirenalert-shell-') && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('message', event => { if (event.data?.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    // Keep HTML, JS, and WASM on one version until the user applies an update.
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match('/index.html')) || fetch(request)));
  } else if (URLS.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(url.pathname)) || fetch(request)));
  }
});
`;
await writeFile(join(directory, 'sw.js'), source);
console.log(`Built PWA shell ${version} (${urls.length} assets). API responses and audio are never cached.`);
