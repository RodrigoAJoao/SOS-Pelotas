// sw.js: deixa o SOS Pelotas abrir sem internet depois de aberto uma vez.
// Regra: rede primeiro (para ninguém ficar com versão velha), cópia guardada quando a rede falha.
// As rotas /api não passam por aqui: o sync.js guarda o último estado por conta própria.
const CACHE = 'elo-v54'
const BASE = ['./', 'sos.css', 'sos.svg', 'index.html', 'morador.html', 'gestor.html', 'manifest.webmanifest',
  'icones/icone-180.png', 'icones/icone-192.png', 'icones/icone-512.png', 'icones/icone.svg', 'js/config.js', 'js/instalar.js',
  'js/sync.js', 'js/ligacoes.js', 'js/locais-fora.js', 'js/mapa-gestos.js', 'js/mapa-base.js', 'js/rua-local.js', 'js/seletor.js', 'js/rotas.js', 'js/guia.js', 'js/acompanhamento.js', 'js/caso2024.js', 'dados/malha_ruas.json', 'js/minha-rua.js', 'js/situacao.js', 'js/historico.js', 'js/chat.js', 'js/chamados.js',
  'js/impacto.js', 'js/vendaval.js', 'js/risco.js', 'dados/exemplo/chamados.json', 'dados/ruas.json', 'dados/cenario.json',
  'dados/historico_alagamentos.json', 'dados/ruas_grade.json',
  // mapa real de fundo (mapa-base.js): funciona sem internet
  'lib/maplibre-gl.js', 'lib/maplibre-gl.css', 'lib/pmtiles.js', 'lib/basemaps.js', 'mapa/pelotas.pmtiles',
  'mapa/fonts/Noto%20Sans%20Regular/0-255.pbf', 'mapa/fonts/Noto%20Sans%20Medium/0-255.pbf']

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
