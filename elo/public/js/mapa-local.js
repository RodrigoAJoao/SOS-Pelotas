// mapa-local.js: mapa da janela "Minha localização" (morador).
// - Arrastar com um dedo (ou o mouse), zoom de pinça, roda do mouse e botões + e −.
//   Um toque rápido, sem arrastar, continua marcando o ponto (o clique original do app).
// - Ao marcar o ponto, mostra a rua mais próxima do cadastro (dados/ruas.json) e o bairro.
// A posição fica só no aparelho: nada daqui vai para o servidor.
(function () {
  'use strict'

  const PROPORCAO = 0.64            // altura = largura × 0,64 (a mesma do app)
  // maxW cobre a vista inicial da cidade inteira (1824), para o primeiro gesto não dar salto
  const LIMITES = Object.freeze({ minW: 12, maxW: 2000, x0: -50, y0: -55, x1: 1250, y1: 905 })
  const RAIO_RUA_M = 400            // acima disso, não diz que há rua por perto
  const TOQUE_PX = 10               // distância máxima do ponto inicial para contar como toque, não arrasto
  const ZOOM_BOTAO = 0.6            // fator de cada toque em + (e 1/0,6 em −)
  const ZOOM_RODA = 0.85
  const ESPERA_REDESENHO_MS = 150   // roda do mouse: redesenha o mapa uma vez, depois que a roda para
  const ESPERA_NOVA_TENTATIVA_MS = 15000 // ruas que não carregaram: espera antes de tentar de novo

  // ---------- lógica (sem DOM; testada em server/test/mapa-local.test.js) ----------
  function metrosEntre(lat1, lon1, lat2, lon2) {
    const k = Math.cos(((lat1 + lat2) / 2) * Math.PI / 180)
    const dx = (lon2 - lon1) * 111320 * k, dy = (lat2 - lat1) * 110540
    return Math.sqrt(dx * dx + dy * dy)
  }

  // Rua mais próxima de (lat, lon) numa lista [{nome, code, lat, lon}]; null se nenhuma a menos de 400 m.
  function maisProxima(ruas, lat, lon) {
    let melhor = null, menor = Infinity
    for (const r of ruas) {
      if (typeof r.lat !== 'number' || typeof r.lon !== 'number') continue
      const m = metrosEntre(lat, lon, r.lat, r.lon)
      if (m < menor) { menor = m; melhor = r }
    }
    if (!melhor || menor > RAIO_RUA_M) return null
    return { nome: melhor.nome, code: melhor.code, metros: Math.round(menor) }
  }

  const PEQUENAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e'])
  function titulo(nome) {
    return String(nome || '').toLowerCase().split(/\s+/).filter(Boolean)
      .map((p, i) => (i > 0 && PEQUENAS.has(p)) ? p : p.charAt(0).toUpperCase() + p.slice(1)).join(' ')
  }

  // Aproxima (fator < 1) ou afasta (fator > 1) mantendo fixo o ponto (ux, uy) do mapa.
  function zoomEm(v, fator, ux, uy) {
    return { x: ux - (ux - v.x) * fator, y: uy - (uy - v.y) * fator, w: v.w * fator, h: v.h * fator }
  }

  // Mantém o zoom dentro dos limites e o centro da vista dentro de Pelotas.
  function limitar(v) {
    const w = Math.min(LIMITES.maxW, Math.max(LIMITES.minW, v.w)), h = w * PROPORCAO
    const cx = Math.min(LIMITES.x1, Math.max(LIMITES.x0, v.x + v.w / 2))
    const cy = Math.min(LIMITES.y1, Math.max(LIMITES.y0, v.y + v.h / 2))
    return { x: cx - w / 2, y: cy - h / 2, w, h }
  }

  // Bairro do mapa mais perto de (x, y) em unidades do mapa, contando a distância até a borda do contorno.
  // Serve para ponto na beira d'água ou numa faixa sem contorno: até FOLGA_ZONA (~300 m), vale o bairro vizinho.
  const FOLGA_ZONA = 14
  function distSegmento(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy
    const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
  }
  function dentro(px, py, v) {
    let d = false
    for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
      const [s, t] = v[i], [u, r] = v[j]
      if ((t > py) !== (r > py) && px < (u - s) * (py - t) / (r - t) + s) d = !d
    }
    return d
  }
  const pontosDe = shape => String(shape).replace(/^M/, '').replace(/Z$/i, '').trim().split(/\s+/).map(p => p.split(',').map(Number)).filter(p => p.length === 2 && p.every(Number.isFinite))
  function zonaMaisProxima(zonas, x, y, folga = FOLGA_ZONA) {
    let melhor = null, menor = Infinity
    for (const z of zonas) {
      const v = pontosDe(z.shape)
      if (v.length < 3) continue
      let d = dentro(x, y, v) ? 0 : Infinity
      for (let i = 0, j = v.length - 1; d > 0 && i < v.length; j = i++) d = Math.min(d, distSegmento(x, y, v[j][0], v[j][1], v[i][0], v[i][1]))
      if (d < menor) { menor = d; melhor = z }
    }
    return menor <= folga ? melhor : null
  }

  // Ponto (lat, lon) -> {x, y, zone}: primeiro pelo contorno do bairro (locate do app); se cair fora de
  // todos (beira d'água, faixa sem contorno), o bairro mais perto até ~300 m. Áreas sem nome também valem.
  // Projeção igual à de locate() no app: x=(lon+52.477)*4340, y=(-31.635-lat)*5100.
  function localizar(locate, zonas, lat, lon, local) {
    const hit = locate(lat, lon, local)
    if (hit && hit.zone) return hit
    const x = (lon + 52.477) * 4340, y = (-31.635 - lat) * 5100
    const perto = zonaMaisProxima(hit && hit.hits && hit.hits.length ? hit.hits : zonas, x, y)
    return perto ? { x, y, zone: perto, hits: [perto] } : null
  }

  const api = { LIMITES, maisProxima, titulo, zoomEm, limitar, metrosEntre, zonaMaisProxima, localizar }
  window.eloMapaLocal = api
  if (typeof document === 'undefined') return   // testes: só a lógica

  // ---------- cadastro de ruas (carregado uma vez) ----------
  let ruas = null, pedido = null, falhouEm = 0
  function carregarRuas() {
    if (ruas) return Promise.resolve(ruas)
    if (pedido) return pedido
    if (falhouEm && Date.now() - falhouEm < ESPERA_NOVA_TENTATIVA_MS) return Promise.resolve(null)
    pedido = fetch('dados/ruas.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() }).then(d => {
      const c = d.colunas || [], iN = c.indexOf('nome'), iC = c.indexOf('code'), iLa = c.indexOf('lat'), iLo = c.indexOf('lon')
      ruas = (d.ruas || []).map(l => ({ nome: l[iN], code: l[iC], lat: l[iLa], lon: l[iLo] }))
      return ruas
    }).catch(e => { console.warn('mapa-local: ruas indisponíveis', e); falhouEm = Date.now(); return null })
      .finally(() => { pedido = null })
    return pedido
  }

  // Texto do ponto marcado. Devolve já o que dá para dizer; quando as ruas chegam, completa o aviso.
  // Cada rua do cadastro tem um ponto só (o meio dos endereços dela): numa avenida longa, a mais
  // próxima pode ser outra rua. Por isso o texto diz "rua cadastrada mais próxima".
  const PROCURANDO = ' · procurando a rua…'
  function rotular(el, ponto, nomeBairro) {
    const base = 'Ponto marcado em ' + nomeBairro
    const texto = lista => {
      const r = lista && maisProxima(lista, ponto.lat, ponto.lon)
      return r ? base + ' · rua cadastrada mais próxima: ' + titulo(r.nome) + ' (cerca de ' + r.metros + ' m)' : base + ' · sem rua cadastrada por perto'
    }
    if (ruas) return texto(ruas)
    const esperado = base + PROCURANDO
    carregarRuas().then(lista => {
      // só completa se o aviso ainda é o deste ponto (outro toque, GPS ou erro podem ter trocado o texto)
      if (el && el.isConnected && el.textContent === esperado) el.textContent = lista ? texto(lista) : base
    })
    return esperado
  }

  // ---------- gestos no mapa ----------
  // opcoes: vista() => {x,y,w,h} atual; mudar(v, fim) aplica a vista (fim = redesenhar o mapa)
  function ligar(svg, opcoes) {
    if (!svg || svg.dataset.gestos) return
    svg.dataset.gestos = '1'
    svg.style.touchAction = 'none'           // o navegador não rola nem dá zoom na página por cima do mapa
    carregarRuas()
    const toques = new Map()                 // pointerId -> {x, y}
    let andou = 0, ultimo = null, inicio = null, arrastando = false, espera = 0
    const escala = () => { const m = svg.getScreenCTM(); return m ? m.a : 1 }   // pixels por unidade do mapa
    const paraMapa = (cx, cy) => {
      const m = svg.getScreenCTM(); if (!m) return null
      const p = svg.createSVGPoint(); p.x = cx; p.y = cy
      return p.matrixTransform(m.inverse())
    }
    const aplicar = (v, fim) => opcoes.mudar(limitar(v), fim)
    const meio = () => { const ps = [...toques.values()]; return { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2, d: Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) } }

    svg.addEventListener('pointerdown', ev => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return
      if (toques.size >= 2) return             // terceiro dedo: ignorado
      toques.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
      try { svg.setPointerCapture(ev.pointerId) } catch (e) { }
      if (toques.size === 1) { andou = 0; arrastando = false; inicio = { x: ev.clientX, y: ev.clientY } }
      ultimo = toques.size === 2 ? meio() : null
    })
    svg.addEventListener('pointermove', ev => {
      const t = toques.get(ev.pointerId)
      if (!t) return
      const v = opcoes.vista(); if (!v) return
      if (toques.size === 1) {
        // toque x arrasto: distância do ponto onde o dedo encostou (não a soma dos tremidos)
        if (!arrastando) {
          andou = Math.max(andou, Math.hypot(ev.clientX - inicio.x, ev.clientY - inicio.y))
          if (andou < TOQUE_PX) return
          arrastando = true                      // a partir daqui move junto, contando desde o início
          t.x = inicio.x; t.y = inicio.y
        }
        const dx = ev.clientX - t.x, dy = ev.clientY - t.y
        t.x = ev.clientX; t.y = ev.clientY
        const s = escala()
        aplicar({ x: v.x - dx / s, y: v.y - dy / s, w: v.w, h: v.h }, false)
      } else if (toques.size === 2) {
        t.x = ev.clientX; t.y = ev.clientY
        const agora = meio()
        andou = TOQUE_PX; arrastando = true
        if (ultimo && ultimo.d > 0 && agora.d > 0) {
          const s = escala()
          const arrastada = { x: v.x - (agora.x - ultimo.x) / s, y: v.y - (agora.y - ultimo.y) / s, w: v.w, h: v.h }
          opcoes.mudar(limitar(arrastada), false)
          const p = paraMapa(agora.x, agora.y)
          if (p) aplicar(zoomEm(opcoes.vista(), ultimo.d / agora.d, p.x, p.y), false)
        }
        ultimo = agora
      }
    })
    const soltar = ev => {
      if (!toques.has(ev.pointerId)) return
      toques.delete(ev.pointerId)
      ultimo = toques.size === 2 ? meio() : null
      if (toques.size === 1) { const [r] = toques.values(); inicio = { x: r.x, y: r.y } } // segue arrastando com o dedo que ficou
      if (toques.size === 0 && andou >= TOQUE_PX) aplicar(opcoes.vista(), true)
    }
    svg.addEventListener('pointerup', soltar)
    svg.addEventListener('pointercancel', soltar)
    // Depois de arrastar, o "click" que o navegador manda não pode marcar ponto.
    svg.parentNode.addEventListener('click', ev => {
      if (ev.target === svg || svg.contains(ev.target)) { if (andou >= TOQUE_PX) { ev.stopPropagation(); ev.preventDefault() } }
    }, true)
    svg.addEventListener('wheel', ev => {
      if (!ev.deltaY) return                   // rolagem só para o lado: não é zoom
      ev.preventDefault()
      const v = opcoes.vista(), p = paraMapa(ev.clientX, ev.clientY)
      if (!v || !p) return
      aplicar(zoomEm(v, ev.deltaY < 0 ? ZOOM_RODA : 1 / ZOOM_RODA, p.x, p.y), false)
      clearTimeout(espera)
      espera = setTimeout(() => aplicar(opcoes.vista(), true), ESPERA_REDESENHO_MS)
    }, { passive: false })

    // Botões dentro do mapa, no canto (como nos outros mapas do app): +, − e "me encontrar pelo GPS"
    let icone = ''
    try { icone = window.eloApp && window.eloApp.ic ? window.eloApp.ic('gps', 20) : '' } catch (e) { }
    const botoes = document.createElement('div')
    botoes.className = 'zoom pickZoom'
    botoes.innerHTML = '<button type="button" data-pz="mais" aria-label="Aproximar o mapa">+</button>' +
      '<button type="button" data-pz="menos" aria-label="Afastar o mapa">−</button>' +
      (opcoes.encontrar ? '<button type="button" data-pz="gps" aria-label="Me encontrar pelo GPS" title="Me encontrar pelo GPS">' + (icone || '⌖') + '</button>' : '')
    botoes.addEventListener('click', ev => {
      const b = ev.target.closest('[data-pz]'); if (!b) return
      const tipo = b.getAttribute('data-pz')
      if (tipo === 'gps') { opcoes.encontrar(); return }
      const v = opcoes.vista(); if (!v) return
      aplicar(zoomEm(v, tipo === 'mais' ? ZOOM_BOTAO : 1 / ZOOM_BOTAO, v.x + v.w / 2, v.y + v.h / 2), true)
    })
    svg.parentNode.appendChild(botoes)
  }

  api.ligar = ligar
  api.rotular = rotular
  api.carregarRuas = carregarRuas
})()
