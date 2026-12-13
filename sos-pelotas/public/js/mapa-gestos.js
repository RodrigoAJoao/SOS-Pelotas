// mapa-gestos.js: os mesmos gestos em todos os mapas do Elo (cidadão e gestor).
// Adaptado de mapa-local.js, da branch do Diogo (janela "Minha localização"):
// - arrastar com um dedo ou com o mouse; zoom de pinça com dois dedos; roda do mouse;
// - um toque rápido, sem arrastar, continua sendo um clique (escolher bairro, marcar ponto);
// - botões no canto, iguais aos do mapa da aba Mapa do cidadão: + (aproximar), − (afastar) e ◎ (ver Pelotas inteira).
// Mapas desenhados pelos módulos (chamados, casos de teste, mapa do alerta, escolha do local) só precisam de
// <div class="atlas eloAtlas"><svg data-mapa="nome" viewBox="..."></svg></div>: este arquivo liga os gestos sozinho.
// Marcadores com data-fixo="x y" e data-fixo-w="largura da vista em que foram desenhados" mantêm o tamanho na tela.
(function () {
  'use strict'

  const CIDADE = Object.freeze({ x: -50, y: -55, w: 1300, h: 960 })
  const LIMITES = Object.freeze({ minW: 1300 / 28, maxW: 2600, x0: -50, y0: -55, x1: 1250, y1: 905 })
  const TOQUE_PX = 10        // até aqui é toque; depois disso é arrasto
  const ZOOM_BOTAO = 0.6     // + aproxima 0,6 (e − afasta 1/0,6)
  const ZOOM_RODA = 0.85

  // Aproxima (fator < 1) ou afasta (fator > 1) mantendo fixo o ponto (ux, uy) do mapa.
  function zoomEm(v, fator, ux, uy) {
    return { x: ux - (ux - v.x) * fator, y: uy - (uy - v.y) * fator, w: v.w * fator, h: v.h * fator }
  }
  // Zoom dentro dos limites e centro da vista dentro de Pelotas; mantém a proporção da vista.
  function limitar(v, lim = LIMITES) {
    const prop = v.w > 0 ? v.h / v.w : CIDADE.h / CIDADE.w
    const w = Math.min(lim.maxW, Math.max(lim.minW, v.w)), h = w * prop
    const cx = Math.min(lim.x1, Math.max(lim.x0, v.x + v.w / 2))
    const cy = Math.min(lim.y1, Math.max(lim.y0, v.y + v.h / 2))
    return { x: cx - w / 2, y: cy - h / 2, w, h }
  }
  // Vista que mostra a caixa inteira numa área de proporção alto/largo (como o "meet" do SVG).
  function encaixar(caixa, prop) {
    if (!(prop > 0)) return { ...caixa }
    const w = Math.max(caixa.w, caixa.h / prop), h = w * prop
    return { x: caixa.x + caixa.w / 2 - w / 2, y: caixa.y + caixa.h / 2 - h / 2, w, h }
  }

  const api = { CIDADE, LIMITES, zoomEm, limitar, encaixar }
  const G = typeof window !== 'undefined' ? window : globalThis
  G.eloMapa = api
  if (typeof document === 'undefined') return   // testes: só a lógica

  // ---------- gestos (opcoes: vista() => {x,y,w,h}; mudar(v, fim); completa(); botoes) ----------
  function ligar(svg, opcoes) {
    if (!svg || svg.dataset.gestos) return
    svg.dataset.gestos = '1'
    svg.style.touchAction = 'none'           // o navegador não rola nem dá zoom na página por cima do mapa
    const lim = opcoes.limites || LIMITES
    const toques = new Map()
    let andou = 0, ultimo = null, inicio = null, arrastando = false
    const escala = () => { const m = svg.getScreenCTM(); return m ? m.a : 1 }   // pixels por unidade do mapa
    const paraMapa = (cx, cy) => {
      const m = svg.getScreenCTM(); if (!m) return null
      const p = svg.createSVGPoint(); p.x = cx; p.y = cy
      return p.matrixTransform(m.inverse())
    }
    const aplicar = (v, fim) => opcoes.mudar(limitar(v, lim), fim)
    const meio = () => { const ps = [...toques.values()]; return { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2, d: Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) } }

    svg.addEventListener('pointerdown', ev => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return
      if (toques.size >= 2) return
      toques.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
      if (toques.size === 1) { andou = 0; arrastando = false; inicio = { x: ev.clientX, y: ev.clientY } }
      if (toques.size === 2) { try { svg.setPointerCapture(ev.pointerId) } catch (e) { } }
      ultimo = toques.size === 2 ? meio() : null
    })
    svg.addEventListener('pointermove', ev => {
      const t = toques.get(ev.pointerId)
      if (!t) return
      const v = opcoes.vista(); if (!v) return
      if (toques.size === 1) {
        if (!arrastando) {
          andou = Math.max(andou, Math.hypot(ev.clientX - inicio.x, ev.clientY - inicio.y))
          if (andou < TOQUE_PX) return
          arrastando = true
          try { svg.setPointerCapture(ev.pointerId) } catch (e) { }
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
          opcoes.mudar(limitar({ x: v.x - (agora.x - ultimo.x) / s, y: v.y - (agora.y - ultimo.y) / s, w: v.w, h: v.h }, lim), false)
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
    // depois de arrastar, o "click" que o navegador manda não escolhe bairro nem marca ponto
    svg.addEventListener('click', ev => { if (andou >= TOQUE_PX) { ev.stopImmediatePropagation(); ev.preventDefault(); andou = 0 } }, true)
    let espera = 0
    svg.addEventListener('wheel', ev => {
      if (!ev.deltaY) return
      ev.preventDefault()
      const v = opcoes.vista(), p = paraMapa(ev.clientX, ev.clientY)
      if (!v || !p) return
      aplicar(zoomEm(v, ev.deltaY < 0 ? ZOOM_RODA : 1 / ZOOM_RODA, p.x, p.y), false)
      clearTimeout(espera)
      espera = setTimeout(() => aplicar(opcoes.vista(), true), 150)
    }, { passive: false })

    if (opcoes.botoes === false || !svg.parentNode) return
    const botoes = document.createElement('div')
    botoes.className = 'zoom eloZoom'
    botoes.innerHTML = '<button type="button" data-mz="mais" aria-label="Aproximar">+</button>' +
      '<button type="button" data-mz="menos" aria-label="Afastar">−</button>' +
      '<button type="button" data-mz="tudo" aria-label="Ver Pelotas">◎</button>'
    botoes.addEventListener('click', ev => {
      const b = ev.target.closest('[data-mz]'); if (!b) return
      ev.stopPropagation()
      const tipo = b.getAttribute('data-mz')
      if (tipo === 'tudo') { opcoes.completa(); return }
      const v = opcoes.vista(); if (!v) return
      aplicar(zoomEm(v, tipo === 'mais' ? ZOOM_BOTAO : 1 / ZOOM_BOTAO, v.x + v.w / 2, v.y + v.h / 2), true)
    })
    svg.parentNode.appendChild(botoes)
  }

  // ---------- mapas desenhados pelos módulos: a vista é o próprio viewBox ----------
  const memoria = new Map()   // nome do mapa -> {base, vista}: o zoom continua depois de redesenhar
  const lerVB = svg => { const b = svg.viewBox && svg.viewBox.baseVal; return b && b.width ? { x: b.x, y: b.y, w: b.width, h: b.height } : null }
  const proporcao = svg => { const r = svg.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r.height / r.width : 0 }
  function fixar(svg, v) {
    svg.querySelectorAll('[data-fixo]').forEach(el => {
      const [x, y] = String(el.getAttribute('data-fixo')).split(/[\s,]+/).map(Number), w0 = +el.getAttribute('data-fixo-w') || v.w
      if (!Number.isFinite(x) || !Number.isFinite(y)) return
      const s = v.w / w0
      el.setAttribute('transform', `translate(${x} ${y}) scale(${s}) translate(${-x} ${-y})`)
    })
  }
  function porVista(svg, v) {
    svg.setAttribute('viewBox', [v.x, v.y, v.w, v.h].map(n => Math.round(n * 100) / 100).join(' '))
    fixar(svg, v)
    const nome = svg.getAttribute('data-mapa')
    if (nome) { const m = memoria.get(nome); if (m) m.vista = v }
  }
  function ligarVB(svg) {
    if (!svg || svg.dataset.gestos) return
    const base = svg.getAttribute('viewBox') || ''
    const nome = svg.getAttribute('data-mapa')
    const ajustar = () => { const v = lerVB(svg), p = proporcao(svg); if (v && p && Math.abs(v.h / v.w - p) > 0.01) porVista(svg, encaixar(v, p)) }
    const m = nome && memoria.get(nome)
    if (m && m.base === base && m.vista) porVista(svg, m.vista)
    else { if (nome) memoria.set(nome, { base, vista: null }); ajustar() }
    if (window.ResizeObserver) new ResizeObserver(ajustar).observe(svg)
    ligar(svg, {
      vista: () => { ajustar(); return lerVB(svg) },
      mudar: v => porVista(svg, v),
      completa: () => porVista(svg, encaixar(CIDADE, proporcao(svg) || CIDADE.h / CIDADE.w)),
    })
  }
  function varrer() {
    document.querySelectorAll('svg[data-mapa]:not([data-gestos])').forEach(svg => { if (svg.isConnected && svg.getBoundingClientRect().width > 0) ligarVB(svg) })
  }

  function estilo() {
    if (document.getElementById('eloMapaGestosCss')) return
    const st = document.createElement('style')
    st.id = 'eloMapaGestosCss'
    st.textContent = '#elo .atlas.eloAtlas{border:1px solid var(--line,#d7dce5);border-radius:10px}' +
      '#elo .atlas.eloAtlas>svg[data-mapa]{position:absolute;inset:0;display:block;width:100%!important;height:100%!important;max-height:none!important;margin:0;border:0!important;border-radius:0!important;user-select:none;cursor:grab;touch-action:none}' +
      '#elo .atlas.eloAtlas>svg#pickMap,#elo .atlas.eloAtlas>svg#houseMap{cursor:crosshair}' +
      '#elo .eloMapAlertas:empty{display:none}#elo .alertLocation .atlas.eloAtlas{margin-bottom:6px}'
    document.head.appendChild(st)
  }

  let pedido = 0
  const agendar = () => { if (pedido) return; pedido = requestAnimationFrame(() => { pedido = 0; estilo(); varrer() }) }
  new MutationObserver(agendar).observe(document.documentElement, { childList: true, subtree: true })
  document.addEventListener('toggle', agendar, true)  // mapa dentro de <details> que acabou de abrir
  agendar()

  api.ligar = ligar
  api.ligarVB = ligarVB
  api.varrer = varrer
})()
