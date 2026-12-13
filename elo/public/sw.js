// sw.js: deixa o Elo abrir sem internet depois de aberto uma vez.
// Regra: rede primeiro (para ninguém ficar com versão velha), cópia guardada quando a rede falha.
// As rotas /api não passam por aqui: o sync.js guarda o último estado por conta própria.
<<<<<<< Updated upstream
const CACHE = 'elo-v4'
const BASE = ['./', 'index.html', 'morador.html', 'gestor.html', 'js/sync.js', 'js/minha-rua.js', 'js/situacao.js', 'js/historico.js', 'js/chat.js', 'js/chamados.js', 'dados/exemplo/chamados.json', 'dados/ruas.json', 'dados/cenario.json', 'dados/historico_alagamentos.json']
=======
const CACHE = 'elo-v9'
const BASE = ['./', 'index.html', 'morador.html', 'gestor.html', 'js/sync.js', 'js/minha-rua.js', 'js/situacao.js', 'js/historico.js', 'js/chat.js', 'js/chamados.js', 'js/impacto.js', 'dados/exemplo/chamados.json', 'dados/ruas.json', 'dados/cenario.json', 'dados/historico_alagamentos.json']
>>>>>>> Stashed changes

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.allSettled(BASE.map(u => c.add(new Request(u, { cache: 'reload' })))))
    .then(() => self.skipWaiting()))
})
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()))
})
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url)
  if (req.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return
  e.respondWith((async () => {
    const cache = await caches.open(CACHE)
    const rede = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res })
    try {
      return await Promise.race([rede, new Promise((_, rej) => setTimeout(() => rej(new Error('tempo')), 4000))])
    } catch {
      const guardado = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await cache.match('index.html') : null)
      if (guardado) return guardado
      return rede.catch(() => new Response('Sem conexão e sem cópia guardada.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } }))
    }
  })())
})
