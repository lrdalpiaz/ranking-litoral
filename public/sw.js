// Service worker do Ranking Top: deixa o site instalável e abre as páginas já visitadas com sinal ruim.
//
// Estratégias:
// - Páginas públicas (agenda, classificação, simulador, playoffs, atleta) e o JSON de filtros da agenda:
//   rede primeiro; se a rede falhar ou demorar mais que NETWORK_TIMEOUT_MS, usa a última cópia salva.
// - Arquivos estáticos (CSS, JS, fontes, imagens): usa a cópia salva e atualiza em segundo plano.
// - Todo o resto (login, admin, perfil, formulários, POST): sempre direto na rede, nunca salvo.
//
// Ao mudar este arquivo, aumente VERSION para descartar os caches antigos.
const VERSION = 'v2';
const STATIC_CACHE = `rt-static-${VERSION}`;
const PAGE_CACHE = 'rt-pages'; // limpo no logout/login (ver pwa.js)
const NETWORK_TIMEOUT_MS = 4000;

const PRECACHE = [
  '/offline.html',
  '/images/icons/icon-192.png',
  '/stylesheets/bootstrap.min.css',
  '/stylesheets/theme.css',
  '/stylesheets/aos.css',
  '/javascripts/bootstrap.bundle.min.js',
  '/javascripts/aos.js',
  '/javascripts/escape.js',
  '/javascripts/ui.js',
  '/javascripts/pwa.js',
  '/javascripts/layout.js',
  '/javascripts/theme-init.js',
  '/javascripts/scoreRules.js',
  '/javascripts/scoreInput.js',
  '/javascripts/rankingLogic.js',
  '/javascripts/agenda.js',
  '/javascripts/simulator.js',
  '/vendor/bootstrap-icons/bootstrap-icons.min.css',
  '/vendor/inter/index.css',
  '/vendor/playfair/900.css',
  '/images/logo-nav.png',
  '/images/favicon-32x32.png',
];

const CACHEABLE_PAGES = [/^\/matches\/pending$/, /^\/matches\/ranking$/, /^\/matches\/filter$/, /^\/simulator$/, /^\/playoffs\/matches$/, /^\/atleta\/[\w-]+$/];
const STATIC_PREFIXES = ['/stylesheets/', '/javascripts/', '/vendor/', '/images/'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('rt-static-') && k !== STATIC_CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (STATIC_PREFIXES.some((p) => url.pathname.startsWith(p))) {
    event.respondWith(staleWhileRevalidate(req));
  } else if (CACHEABLE_PAGES.some((re) => re.test(url.pathname))) {
    event.respondWith(networkFirst(req));
  } else if (req.mode === 'navigate') {
    // Páginas que não ficam salvas: sem rede, mostra a página "sem conexão"
    event.respondWith(fetch(req).catch(() => caches.match('/offline.html')));
  }
});

async function staleWhileRevalidate(req) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(req, { ignoreSearch: true });
  const update = fetch(req).then((res) => {
    if (res.ok) cache.put(req, res.clone());
    return res;
  }).catch(() => null);
  return cached || (await update) || Response.error();
}

async function networkFirst(req) {
  const cache = await caches.open(PAGE_CACHE);
  const network = fetch(req).then((res) => {
    // Só guarda respostas completas e não redirecionadas (ex.: não guardar a tela de login)
    if (res.ok && !res.redirected) cache.put(req, res.clone());
    return res;
  });
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS, null));

  try {
    const fast = await Promise.race([network, timeout]);
    if (fast) return fast;
  } catch (_) { /* rede falhou: tenta o cache */ }

  // Cópia exata; se não houver, a mesma página com outros filtros (a página mostra os filtros dela)
  const cached = (await cache.match(req)) || (req.mode === 'navigate' && (await cache.match(req, { ignoreSearch: true })));
  if (cached) return cached;
  try {
    return await network; // sem cópia salva: espera a rede mesmo que demore
  } catch (_) {
    return req.mode === 'navigate' ? caches.match('/offline.html') : Response.error();
  }
}
