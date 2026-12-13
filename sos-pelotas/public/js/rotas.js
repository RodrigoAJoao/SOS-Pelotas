// rotas.js: caminho pelas ruas de Pelotas até um local, calculado no próprio aparelho (funciona sem internet).
// Malha: dados/malha_ruas.json, feita por dados/gerar_malha_ruas.mjs a partir do OpenStreetMap (ODbL).
// Coordenadas do app: x = (lon + 52.477) * 4340, y = (-31.635 - lat) * 5100 (1 unidade ≈ 21,7 m).
// Usado pelo guia do cidadão (guia.js) e pelo acompanhamento do gestor (acompanhamento.js).
(function () {
  'use strict'
  const G = window
  const KX = 4340, KY = 5100, LON0 = -52.477, LAT0 = -31.635
  const MX = 111320 * Math.cos(31.72 * Math.PI / 180) / KX // metros por unidade em x
  const MY = 110574 / KY                                    // metros por unidade em y
  const VEL = [10, 15, 20, 30, 40, 50, 60, 80]              // km/h por classe de via (bits 3-5 das flags)
  const PE_KMH = 4.5
  const CARRO = 1, PE = 2, MAO_UNICA = 4

  const metros = (ax, ay, bx, by) => Math.hypot((bx - ax) * MX, (by - ay) * MY)
  const paraLonLat = (x, y) => [x / KX + LON0, LAT0 - y / KY]
  const deLonLat = (lon, lat) => ({ x: (lon - LON0) * KX, y: (LAT0 - lat) * KY })

  let malha = null, carregando = null

  function montar(j) {
    const esc = j.escala || 100
    const n = j.nos.length / 2, X = new Float64Array(n), Y = new Float64Array(n)
    let ax = 0, ay = 0
    for (let i = 0; i < n; i++) { ax += j.nos[2 * i]; ay += j.nos[2 * i + 1]; X[i] = ax / esc; Y[i] = ay / esc }
    // arestas (ida e volta) em formato compacto: grau, depois deslocamentos
    const pares = []
    for (let v = 0; v < j.vias.length; v++) {
      const via = j.vias[v], flags = via[1]
      let a = via[2]
      for (let k = 3; k < via.length; k++) { const b = a + via[k]; pares.push(a, b, v); a = b }
    }
    const grau = new Uint32Array(n + 1)
    for (let i = 0; i < pares.length; i += 3) { grau[pares[i]]++; grau[pares[i + 1]]++ }
    const ini = new Uint32Array(n + 1)
    for (let i = 0; i < n; i++) ini[i + 1] = ini[i] + grau[i]
    const m = ini[n], alvo = new Uint32Array(m), viaDe = new Uint32Array(m), comp = new Float32Array(m), sentido = new Uint8Array(m)
    const pos = ini.slice(0, n)
    for (let i = 0; i < pares.length; i += 3) {
      const a = pares[i], b = pares[i + 1], v = pares[i + 2], d = metros(X[a], Y[a], X[b], Y[b])
      let e = pos[a]++; alvo[e] = b; viaDe[e] = v; comp[e] = d; sentido[e] = 1
      e = pos[b]++; alvo[e] = a; viaDe[e] = v; comp[e] = d; sentido[e] = 0
    }
    const flags = j.vias.map(v => v[1]), nome = j.vias.map(v => j.nomes[v[0]] || '')
    // nós que cada modo alcança (para encaixar a origem e o destino só em rua permitida)
    const usa = [new Uint8Array(n), new Uint8Array(n)]
    for (let a = 0; a < n; a++) for (let e = ini[a]; e < ini[a + 1]; e++) {
      const f = flags[viaDe[e]]
      if (f & PE) usa[0][a] = 1
      if (f & CARRO) usa[1][a] = 1
    }
    return { n, X, Y, ini, alvo, viaDe, comp, sentido, flags, nome, usa, fonte: j.fonte || '© colaboradores do OpenStreetMap' }
  }

  function carregar() {
    if (malha) return Promise.resolve(malha)
    if (!carregando) {
      carregando = fetch(new URL('dados/malha_ruas.json', location.href)).then(r => {
        if (!r.ok) throw new Error('malha de ruas indisponível (' + r.status + ')')
        return r.json()
      }).then(j => (malha = montar(j))).catch(e => { carregando = null; throw e })
    }
    return carregando
  }

  function maisProximo(M, x, y, modo) {
    const ok = M.usa[modo === 'carro' ? 1 : 0]
    let melhor = -1, dm = Infinity
    for (let i = 0; i < M.n; i++) {
      if (!ok[i]) continue
      const dx = (M.X[i] - x) * MX, dy = (M.Y[i] - y) * MY, d = dx * dx + dy * dy
      if (d < dm) { dm = d; melhor = i }
    }
    return { no: melhor, dist: Math.sqrt(dm) }
  }

  // fila de prioridade (heap binário) para o A*
  function Heap() { this.k = []; this.v = [] }
  Heap.prototype.push = function (no, pri) {
    const k = this.k, v = this.v; let i = k.length; k.push(no); v.push(pri)
    while (i > 0) { const p = (i - 1) >> 1; if (v[p] <= pri) break; k[i] = k[p]; v[i] = v[p]; i = p }
    k[i] = no; v[i] = pri
  }
  Heap.prototype.pop = function () {
    const k = this.k, v = this.v, topo = k[0], ul = k.pop(), uv = v.pop()
    if (k.length) {
      let i = 0; const n = k.length
      for (;;) {
        let f = 2 * i + 1; if (f >= n) break
        if (f + 1 < n && v[f + 1] < v[f]) f++
        if (v[f] >= uv) break
        k[i] = k[f]; v[i] = v[f]; i = f
      }
      k[i] = ul; v[i] = uv
    }
    return topo
  }
  Object.defineProperty(Heap.prototype, 'vazio', { get() { return !this.k.length } })

  function caminho(M, de, ate, modo) {
    const carro = modo === 'carro', vmax = carro ? 80 / 3.6 : PE_KMH / 3.6
    const custo = new Float64Array(M.n).fill(Infinity), veio = new Int32Array(M.n).fill(-1), fechado = new Uint8Array(M.n)
    const h = i => metros(M.X[i], M.Y[i], M.X[ate], M.Y[ate]) / vmax
    const fila = new Heap()
    custo[de] = 0; fila.push(de, h(de))
    while (!fila.vazio) {
      const a = fila.pop()
      if (fechado[a]) continue
      if (a === ate) break
      fechado[a] = 1
      for (let e = M.ini[a]; e < M.ini[a + 1]; e++) {
        const f = M.flags[M.viaDe[e]]
        if (carro) { if (!(f & CARRO) || ((f & MAO_UNICA) && !M.sentido[e])) continue } else if (!(f & PE)) continue
        const b = M.alvo[e]
        if (fechado[b]) continue
        const v = carro ? VEL[(f >> 3) & 7] / 3.6 : PE_KMH / 3.6
        const c = custo[a] + M.comp[e] / v
        if (c < custo[b]) { custo[b] = c; veio[b] = e; fila.push(b, c + h(b)) }
      }
    }
    if (de !== ate && veio[ate] < 0) return null
    const arestas = []
    for (let i = ate; i !== de; ) { const e = veio[i]; arestas.push(e); i = origemDe(M, e) }
    arestas.reverse()
    return { arestas, tempo_s: custo[ate] }
  }
  // nó de onde sai a aresta e (procura no intervalo de cada nó; guardamos o inverso para não procurar)
  function origemDe(M, e) {
    if (!M.dono) {
      M.dono = new Uint32Array(M.alvo.length)
      for (let a = 0; a < M.n; a++) for (let k = M.ini[a]; k < M.ini[a + 1]; k++) M.dono[k] = a
    }
    return M.dono[e]
  }

  const rumo = (ax, ay, bx, by) => Math.atan2((bx - ax) * MX, -(by - ay) * MY) * 180 / Math.PI
  function virada(a) {
    let d = ((a + 540) % 360) - 180
    const ad = Math.abs(d)
    if (ad < 28) return ['frente', 'Siga em frente']
    if (ad > 155) return d > 0 ? ['direita', 'Faça a curva fechada à direita'] : ['esquerda', 'Faça a curva fechada à esquerda']
    if (ad < 60) return d > 0 ? ['direitaLeve', 'Mantenha-se à direita'] : ['esquerdaLeve', 'Mantenha-se à esquerda']
    return d > 0 ? ['direita', 'Vire à direita'] : ['esquerda', 'Vire à esquerda']
  }
  const naRua = nome => nome ? 'na ' + nome : 'na rua sem nome'
  const pelaRua = nome => nome ? 'pela ' + nome : 'pela rua sem nome'

  function passos(M, pontos, arestas, destinoNome) {
    // trechos com o mesmo nome de rua viram um passo; na troca de rua, a direção da curva
    const lista = []
    let acum = 0, i = 0
    const nomeDe = e => M.nome[M.viaDe[e]]
    while (i < arestas.length) {
      const nome = nomeDe(arestas[i]); let j = i, dist = 0
      while (j < arestas.length && nomeDe(arestas[j]) === nome) { dist += M.comp[arestas[j]]; j++ }
      lista.push({ nome, ini: i, fim: j, dist, acum })
      acum += dist; i = j
    }
    // trecho curto no meio (sem nome até 80 m; com nome até 30 m entre dois da mesma rua: acesso, ponte, canteiro) some dentro do anterior; depois, trechos vizinhos com o
    // mesmo nome viram um só (avenida de pista dupla, rua cortada por um acesso sem nome)
    for (let k = lista.length - 2; k > 0; k--) {
      const t = lista[k]
      if ((!t.nome && t.dist < 80) || (t.dist < 30 && lista[k - 1].nome === lista[k + 1].nome)) { lista[k - 1].fim = t.fim; lista[k - 1].dist += t.dist; lista.splice(k, 1) }
    }
    for (let k = lista.length - 1; k > 0; k--) {
      if (lista[k].nome === lista[k - 1].nome) { lista[k - 1].fim = lista[k].fim; lista[k - 1].dist += lista[k].dist; lista.splice(k, 1) }
    }
    const out = []
    lista.forEach((t, k) => {
      const p0 = pontos[t.ini + 1] // pontos[0] é a posição da pessoa; pontos[i+1] é o nó de saída da aresta i
      if (k === 0) { out.push({ tipo: 'inicio', texto: 'Siga ' + pelaRua(t.nome), rua: t.nome, acum: 0, x: p0[0], y: p0[1] }); return }
      const a1 = pontos[t.ini], a2 = pontos[t.ini + 1], b2 = pontos[Math.min(t.ini + 2, pontos.length - 1)]
      const [tipo, verbo] = virada(rumo(a2[0], a2[1], b2[0], b2[1]) - rumo(a1[0], a1[1], a2[0], a2[1]))
      out.push({ tipo, texto: tipo === 'frente' ? 'Continue ' + pelaRua(t.nome) : verbo + ' ' + naRua(t.nome), rua: t.nome, acum: t.acum, x: a2[0], y: a2[1] })
    })
    const fim = pontos[pontos.length - 1]
    out.push({ tipo: 'chegada', texto: 'Chegada: ' + (destinoNome || 'local de destino'), rua: '', acum, x: fim[0], y: fim[1] })
    return out
  }

  /** Rota de origem {x,y} até destino {x,y,nome}. modo: 'pe' | 'carro'. Devolve null se não houver caminho. */
  async function rota(origem, destino, modo = 'pe') {
    const M = await carregar()
    const o = maisProximo(M, origem.x, origem.y, modo), d = maisProximo(M, destino.x, destino.y, modo)
    if (o.no < 0 || d.no < 0) return null
    const r = caminho(M, o.no, d.no, modo)
    if (!r) return null
    const pontos = [[origem.x, origem.y], [M.X[o.no], M.Y[o.no]]]
    for (const e of r.arestas) { const b = M.alvo[e]; pontos.push([M.X[b], M.Y[b]]) }
    pontos.push([destino.x, destino.y])
    let ruas = 0
    for (const e of r.arestas) ruas += M.comp[e]
    const distancia_m = o.dist + ruas + d.dist
    const vPe = PE_KMH / 3.6
    const tempo_s = modo === 'carro' ? r.tempo_s + (o.dist + d.dist) / vPe : distancia_m / vPe
    // o nó de saída de cada aresta é pontos[i+1]; o passo usa isso
    const lista = passos(M, pontos.slice(0), r.arestas, destino.nome)
    lista.forEach(p => { p.acum += o.dist })
    lista[lista.length - 1].acum = distancia_m
    const acumulado = [0]
    for (let i = 1; i < pontos.length; i++) acumulado.push(acumulado[i - 1] + metros(pontos[i - 1][0], pontos[i - 1][1], pontos[i][0], pontos[i][1]))
    return { modo, pontos, acumulado, distancia_m, tempo_s, passos: lista, encaixe_m: Math.round(o.dist), fonte: M.fonte }
  }

  /** Onde a pessoa está na rota: quanto já andou, quanto falta, a que distância está da linha e qual o próximo passo. */
  function progresso(r, p) {
    let melhor = Infinity, andado = 0
    for (let i = 1; i < r.pontos.length; i++) {
      const [ax, ay] = r.pontos[i - 1], [bx, by] = r.pontos[i]
      const vx = (bx - ax) * MX, vy = (by - ay) * MY, wx = (p.x - ax) * MX, wy = (p.y - ay) * MY
      const l2 = vx * vx + vy * vy, t = l2 ? Math.max(0, Math.min(1, (wx * vx + wy * vy) / l2)) : 0
      const d = Math.hypot(wx - t * vx, wy - t * vy)
      if (d < melhor) { melhor = d; andado = r.acumulado[i - 1] + t * Math.sqrt(l2) }
    }
    const restante = Math.max(0, r.distancia_m - andado)
    const proximo = r.passos.find(s => s.acum > andado + 8) || r.passos[r.passos.length - 1]
    return { andado, restante, fora_m: melhor, proximo, ate_proximo: Math.max(0, proximo.acum - andado) }
  }

  const textoDist = m => m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 0 : 1).replace('.', ',') + ' km' : (m >= 100 ? Math.round(m / 10) * 10 : Math.round(m)) + ' m'
  const textoTempo = s => { const min = Math.max(1, Math.round(s / 60)); return min >= 60 ? Math.floor(min / 60) + ' h ' + (min % 60 ? (min % 60) + ' min' : '') : min + ' min' }

  // ---- mapa interativo com a rota (guia do cidadão e acompanhamento do gestor) ----
  // Usa o mesmo mapa real do app (mapa-base.js: arquivo do mapa, fontes e biblioteca guardados no aparelho).
  let cssMapa = false
  function estiloMapa() {
    if (cssMapa) return
    cssMapa = true
    const css = document.createElement('style')
    css.textContent = '.mapaNav{position:relative;width:100%;height:100%;min-height:260px;border-radius:12px;overflow:hidden;background:#e1eef4}' +
      '.mapaNav .maplibregl-canvas{outline:none}' +
      '.mapaNav>.mapaNavZoom{z-index:3}' +
      '.mapaNavZoom button svg{display:block;margin:auto}' +
      '.mapaEu{width:20px;height:20px;border-radius:50%;background:#1a5fb4;border:3px solid #fff;box-shadow:0 0 0 2px #1a5fb455,0 1px 4px #0006}' +
      '@media (prefers-reduced-motion:no-preference){.mapaEu{animation:mapaPulso 2s ease-out infinite}}' +
      '@keyframes mapaPulso{0%{box-shadow:0 0 0 0 #1a5fb488,0 1px 4px #0006}70%{box-shadow:0 0 0 14px #1a5fb400,0 1px 4px #0006}100%{box-shadow:0 0 0 0 #1a5fb400,0 1px 4px #0006}}' +
      '.mapaDestino{width:30px;height:40px;transform-origin:bottom center}' +
      '.mapaDestino svg{display:block;filter:drop-shadow(0 1px 2px #0007)}' +
      '.mapaNavCredito{position:absolute;left:6px;bottom:6px;z-index:2;font:11px/1.3 system-ui,sans-serif;color:#33475b;background:#ffffffd9;padding:1px 5px;border-radius:4px;pointer-events:none}' +
      '.mapaNavAviso{position:absolute;inset:0;display:grid;place-items:center;padding:16px;text-align:center;color:#33475b;font:14px/1.4 system-ui,sans-serif}'
    document.head.appendChild(css)
  }
  const PINO = '<svg width="30" height="40" viewBox="0 0 30 40" aria-hidden="true"><path d="M15 39C15 39 28 24 28 14A13 13 0 0 0 2 14C2 24 15 39 15 39Z" fill="#102b45" stroke="#fff" stroke-width="2"/><path d="M10 9v12M10 9h10l-2.5 3 2.5 3H10" fill="#e3b341" stroke="#e3b341" stroke-width="1.6" stroke-linejoin="round"/></svg>'

  // centralizar: o que o ◎ faz (cada mapa decide); rotuloCentro: o nome dele para leitor de tela.
  // api.botaoCentro(conteudo, rotulo) troca o ícone e o nome do botão (o guia alterna "em você" e "você e o destino").
  async function mapa(container, { interativo = true, centralizar = null, rotuloCentro = 'Centralizar' } = {}) {
    estiloMapa()
    container.classList.add('mapaNav')
    const credito = document.createElement('small'); credito.className = 'mapaNavCredito'; credito.textContent = '© OpenStreetMap'
    let estilo
    try {
      if (!G.eloMapaBase || !G.eloMapaBase.estilo) throw new Error('mapa real indisponível')
      estilo = await G.eloMapaBase.estilo()
    } catch (e) {
      container.innerHTML = '<p class="mapaNavAviso">Este aparelho não consegue desenhar o mapa. O caminho continua nas instruções abaixo.</p>'
      return null
    }
    const map = new G.maplibregl.Map({
      container, style: estilo, attributionControl: false, interactive: interativo, fadeDuration: 0,
      renderWorldCopies: false, maxZoom: 19, minZoom: 10, center: paraLonLat(600, 420), zoom: 12
    })
    container.appendChild(credito)
    // botões no canto, iguais aos dos outros mapas do app (mapa-gestos.js): + aproxima, − afasta, ◎ centraliza
    const botoes = document.createElement('div')
    botoes.className = 'zoom eloZoom mapaNavZoom'
    botoes.innerHTML = '<button type="button" data-mz="mais" aria-label="Aproximar">+</button>' +
      '<button type="button" data-mz="menos" aria-label="Afastar">−</button>' +
      `<button type="button" data-mz="centro" aria-label="${rotuloCentro}" title="${rotuloCentro}">◎</button>`
    botoes.addEventListener('click', ev => {
      const b = ev.target.closest('button[data-mz]')
      if (!b) return
      ev.preventDefault(); ev.stopPropagation()
      if (b.dataset.mz === 'mais') map.zoomIn({ duration: 250 }, { botao: true })
      else if (b.dataset.mz === 'menos') map.zoomOut({ duration: 250 }, { botao: true })
      else if (centralizar) centralizar()
      else api.enquadrar()
    })
    if (interativo) container.appendChild(botoes)
    const pronto = new Promise(ok => map.on('load', ok))
    const vazio = { type: 'FeatureCollection', features: [] }
    const linha = pts => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: pts.map(([x, y]) => paraLonLat(x, y)) }, properties: {} })
    pronto.then(() => {
      map.addSource('rastro', { type: 'geojson', data: vazio })
      map.addSource('rota', { type: 'geojson', data: vazio })
      map.addLayer({ id: 'rastro', type: 'line', source: 'rastro', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#5c6b7a', 'line-width': 4, 'line-dasharray': [1, 1.6], 'line-opacity': .8 } })
      map.addLayer({ id: 'rota-borda', type: 'line', source: 'rota', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 10 } })
      map.addLayer({ id: 'rota', type: 'line', source: 'rota', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1a5fb4', 'line-width': 6 } })
    })
    const elEu = document.createElement('div'); elEu.className = 'mapaEu'; elEu.setAttribute('aria-hidden', 'true')
    const elDest = document.createElement('div'); elDest.className = 'mapaDestino'; elDest.innerHTML = PINO; elDest.setAttribute('aria-hidden', 'true')
    const eu = new G.maplibregl.Marker({ element: elEu })
    const dest = new G.maplibregl.Marker({ element: elDest, anchor: 'bottom' })
    let temEu = false, temDest = false, ultimaRota = null
    const api = {
      map,
      pronto,
      async rota(pts) { await pronto; ultimaRota = pts; map.getSource('rota').setData(pts && pts.length > 1 ? linha(pts) : vazio) },
      async rastro(pts) { await pronto; map.getSource('rastro').setData(pts && pts.length > 1 ? linha(pts) : vazio) },
      eu(x, y) { if (x == null) { eu.remove(); temEu = false; return } eu.setLngLat(paraLonLat(x, y)); if (!temEu) { eu.addTo(map); temEu = true } },
      destino(x, y) { if (x == null) { dest.remove(); temDest = false; return } dest.setLngLat(paraLonLat(x, y)); if (!temDest) { dest.addTo(map); temDest = true } },
      enquadrar(pts, animar = true) {
        const lista = (pts && pts.length ? pts : ultimaRota) || []
        if (!lista.length) return
        let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity
        for (const [x, y] of lista) { const [lo, la] = paraLonLat(x, y); a = Math.min(a, lo); b = Math.min(b, la); c = Math.max(c, lo); d = Math.max(d, la) }
        const w = container.clientWidth || 300, pad = Math.max(24, Math.min(60, w / 8))
        // a coluna de botões + − ◎ fica no canto direito: o enquadramento deixa esse espaço livre
        const dir = interativo ? pad + (botoes.offsetWidth || 46) : pad
        map.fitBounds([[a, b], [c, d]], { padding: { top: pad, bottom: pad, left: pad, right: dir }, maxZoom: 17, duration: animar ? 500 : 0 })
      },
      centralizar(x, y, zoom) { map.easeTo({ center: paraLonLat(x, y), zoom: zoom || Math.max(map.getZoom(), 16), duration: 600 }) },
      botaoCentro(conteudo, rotulo) {
        const btCentro = interativo && botoes.querySelector ? botoes.querySelector('[data-mz="centro"]') : null
        if (!btCentro) return
        // compara com o último conteúdo pedido (o innerHTML lido de volta vem reescrito pelo navegador)
        if (btCentro._conteudo !== conteudo) { btCentro._conteudo = conteudo; btCentro.innerHTML = conteudo }
        if (rotulo && btCentro.getAttribute('aria-label') !== rotulo) { btCentro.setAttribute('aria-label', rotulo); btCentro.title = rotulo }
      },
      redimensionar() { map.resize() },
      remover() { map.remove() }
    }
    return api
  }

  G.eloRotas = { carregar, rota, progresso, metros, paraLonLat, deLonLat, textoDist, textoTempo, mapa, KX, KY }
})()
