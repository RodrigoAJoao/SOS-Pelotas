// mapa-base.js: põe o mapa real de Pelotas (ruas, nomes, lagoa, canal e arroios, do OpenStreetMap) por baixo dos
// mapas desenhados do app, sem mexer neles. Cores de risco, toques, gestos, histórico e pinos continuam no desenho (SVG);
// este módulo só acompanha a área visível de cada desenho (o viewBox) e desenha o mapa real alinhado por baixo.
//
// - Tudo vem do próprio app (funciona sem internet): mapa/pelotas.pmtiles (2,2 MB), lib/ (MapLibre, PMTiles, estilo) e
//   mapa/fonts/. O arquivo do mapa é lido inteiro de uma vez (o servidor não precisa atender pedidos parciais e a cópia
//   offline guarda o arquivo como qualquer outro).
// - Coordenadas do desenho: x = (lon + 52.477) * 4340, y = (-31.635 - lat) * 5100 (as mesmas de dados/gerar_ruas_locais.py).
// - Sem WebGL ou sem os arquivos, nada muda: o desenho continua como antes.
(function () {
  'use strict'
  const G = window
  const KX = 4340, KY = 5100, LON0 = -52.477, LAT0 = -31.635
  const ALVOS = 'svg#land, svg#pickMap, svg.locmap, svg[data-mapa="chamados"]'
  const raiz = new URL('./', location.href).href
  const pool = new Map()          // chave -> { svg, el, map, credito, obsVB, obsTam }
  const vistos = new WeakSet()
  let preparo = null, desligado = false

  const temWebGL = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false } }

  function carregarScript(src) {
    return new Promise((ok, falha) => {
      const s = document.createElement('script')
      s.src = raiz + src; s.async = false
      s.onload = ok; s.onerror = () => falha(new Error('não carregou ' + src))
      document.head.appendChild(s)
    })
  }

  function estilo() {
    const css = document.createElement('style')
    css.textContent = [
      '.mapaBase{position:absolute;z-index:-1;pointer-events:none;overflow:hidden}',
      '.mapaBase .maplibregl-canvas{outline:none}',
      '.temBase{isolation:isolate}',
      '.temBase>svg{background:transparent!important}',
      // as áreas do desenho tingem o mapa real em vez de cobri-lo: branco some, cor de risco vira tinta; textos e pinos ficam como estão
      // só as áreas preenchidas tingem (multiplicam); linhas de divisa e de risco ficam com a cor própria
      '.temBase>svg path:not([fill="none"],.edge,.highlight,.rkBorda,.chmBorda,.eloSeuBairro){mix-blend-mode:multiply;fill-opacity:.5}',
      // pinos e ícones (grupos com pino fixo, sinais, textos) continuam sólidos
      '.temBase>svg :is([data-fixo],#signs,#words,#spotMark) path{mix-blend-mode:normal;fill-opacity:1}',
      // divisas brancas somem sobre o mapa real: viram cinza; a área escolhida ganha contorno escuro
      '.temBase>svg path:is([stroke="white"],[stroke="#fff"],[stroke="#ffffff"]){stroke:#8da2b4}',
      '.temBase>svg path[fill="#d2dce5"]{stroke:#102b45;stroke-width:2.4px}',
      '.mapaCredito{position:absolute;left:4px;bottom:4px;z-index:2;pointer-events:none;font:10px/1.3 system-ui,sans-serif;color:#33475b;background:#ffffffcc;padding:1px 4px;border-radius:4px}'
    ].join('')
    document.head.appendChild(css)
  }

  function preparar() {
    if (preparo) return preparo
    preparo = (async () => {
      if (!temWebGL()) throw new Error('sem WebGL')
      const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = raiz + 'lib/maplibre-gl.css'; document.head.appendChild(link)
      if (!G.maplibregl) await carregarScript('lib/maplibre-gl.js')
      if (!G.pmtiles) await carregarScript('lib/pmtiles.js')
      if (!G.basemaps) await carregarScript('lib/basemaps.js')
      const resp = await fetch(raiz + 'mapa/pelotas.pmtiles')
      if (!resp.ok) throw new Error('mapa indisponível (' + resp.status + ')')
      const arquivo = new File([await resp.arrayBuffer()], 'pelotas.pmtiles')
      const protocolo = new G.pmtiles.Protocol()
      protocolo.add(new G.pmtiles.PMTiles(new G.pmtiles.FileSource(arquivo)))
      G.maplibregl.addProtocol('pmtiles', protocolo.tile)
      estilo()
      // estilo claro do Protomaps em português, sem pontos comerciais, nomes de bairro do OSM (o desenho já tem os do kit)
      // nem ícones; uma fonte só por camada (só baixamos Regular e Medium)
      // chão bem claro e ruas em cinza (mais escuras que o chão): continuam visíveis quando o desenho tinge a área de risco
      const cinza = { minor_a: '#d3d7dd', minor_b: '#d3d7dd', minor_service: '#dfe2e6', other: '#dfe2e6', link: '#c4cad2', major: '#bcc3cc', highway: '#aeb6c1',
        minor_casing: '#c4c9d0', minor_service_casing: '#d3d7dd', link_casing: '#b3bac4', major_casing_early: '#a9b1bb', major_casing_late: '#a9b1bb',
        highway_casing_early: '#9aa3ae', highway_casing_late: '#9aa3ae' }
      const sabor = Object.assign({}, G.basemaps.namedFlavor('light'), cinza, {
        background: '#f7f6f3', earth: '#f7f6f3', water: '#a9d4ea', buildings: '#e7e4df', park_a: '#dcebd5', park_b: '#d4e6cc', wood_a: '#dbe8d3', wood_b: '#d1e3c8',
        bridges_minor: cinza.minor_a, bridges_major: cinza.major, bridges_highway: cinza.highway, bridges_link: cinza.link, bridges_other: cinza.other })
      const camadas = G.basemaps.layers('protomaps', sabor, { lang: 'pt' })
        .filter(l => !/^(pois|places_(subplace|locality|region|country)|address|roads_shields)/.test(l.id))
        .map(l => {
          const c = JSON.parse(JSON.stringify(l))
          if (c.layout) {
            delete c.layout['icon-image']
            if (c.layout['text-font']) c.layout['text-font'] = [/Medium|Bold/.test(JSON.stringify(c.layout['text-font'])) ? 'Noto Sans Medium' : 'Noto Sans Regular']
          }
          return c
        })
      return {
        version: 8,
        glyphs: raiz + 'mapa/fonts/{fontstack}/{range}.pbf',
        sources: { protomaps: { type: 'vector', url: 'pmtiles://pelotas.pmtiles', attribution: '© colaboradores do OpenStreetMap' } },
        layers: camadas
      }
    })()
    preparo.catch(e => { desligado = true; console.info('mapa-base: mapa real desligado:', e.message) })
    return preparo
  }

  function chave(svg) {
    const d = svg.closest('dialog')
    return (d ? d.id || 'dialogo' : 'pagina') + ':' + (svg.id || svg.getAttribute('data-mapa') || 'mapa')
  }

  // Câmera do mapa real a partir do desenho: centro e escala vêm da matriz que o navegador usa para desenhar o SVG.
  function sincronizar(m) {
    const { svg, el, map } = m
    if (!svg.isConnected || !el.isConnected) return
    const vb = svg.viewBox && svg.viewBox.baseVal
    const ctm = svg.getScreenCTM()
    if (!vb || !vb.width || !ctm || !ctm.a) return
    const pai = svg.parentElement, r = svg.getBoundingClientRect(), pr = pai.getBoundingClientRect()
    if (!r.width || !r.height) return
    const cs = getComputedStyle(svg)
    const bl = parseFloat(cs.borderLeftWidth) || 0, bt = parseFloat(cs.borderTopWidth) || 0
    const br = parseFloat(cs.borderRightWidth) || 0, bb = parseFloat(cs.borderBottomWidth) || 0
    const L = r.left - pr.left - pai.clientLeft + bl, T = r.top - pr.top - pai.clientTop + bt
    const W = r.width - bl - br, H = r.height - bt - bb
    const tam = `${L},${T},${W},${H}`
    if (m.tam !== tam) {
      Object.assign(el.style, { left: L + 'px', top: T + 'px', width: W + 'px', height: H + 'px', borderRadius: cs.borderRadius })
      m.tam = tam
      map.resize()
    }
    const ux = (r.left + bl + W / 2 - ctm.e) / ctm.a, uy = (r.top + bt + H / 2 - ctm.f) / ctm.d
    const zoom = Math.log2(KX * ctm.a * 360 / 512)
    map.jumpTo({ center: [ux / KX + LON0, LAT0 - uy / KY], zoom })
    // desenha já, no mesmo quadro em que o desenho mudou: sem isso o mapa real só acompanhava um ou dois quadros
    // depois, e no zoom a água, as ruas e o azul do histórico piscavam desencontrados
    if (m.carregado && map.redraw) map.redraw()
  }

  function ligar(m) {
    if (m.obsVB) m.obsVB.disconnect()
    if (m.obsTam) m.obsTam.disconnect()
    let pedido = 0
    const agenda = () => { if (!pedido) pedido = requestAnimationFrame(() => { pedido = 0; sincronizar(m) }) }
    // zoom e arrasto (viewBox): acompanha na hora, antes de o navegador pintar a tela; tamanho e carga: no próximo quadro
    m.obsVB = new MutationObserver(() => { if (pedido) { cancelAnimationFrame(pedido); pedido = 0 } sincronizar(m) })
    m.obsVB.observe(m.svg, { attributes: true, attributeFilter: ['viewBox'] })
    m.obsTam = new ResizeObserver(agenda)
    m.obsTam.observe(m.svg)
    m.agenda = agenda
    agenda()
  }

  function encaixar(m, svg) {
    m.svg = svg
    const pai = svg.parentElement
    if (getComputedStyle(pai).position === 'static') pai.style.position = 'relative'
    pai.insertBefore(m.el, svg)
    pai.appendChild(m.credito)
    if (m.carregado) pai.classList.add('temBase')
    m.tam = ''
    ligar(m)
  }

  async function registrar(svg) {
    vistos.add(svg)
    let st
    try { st = await preparar() } catch { return }
    if (!svg.isConnected) return
    let k = chave(svg), m = pool.get(k)
    if (m && m.svg !== svg && m.svg.isConnected) { k += ':' + pool.size; m = pool.get(k) }
    if (m) { encaixar(m, svg); return }
    const el = document.createElement('div')
    el.className = 'mapaBase'
    el.setAttribute('aria-hidden', 'true')
    const credito = document.createElement('small')
    credito.className = 'mapaCredito'
    credito.textContent = '© OpenStreetMap'
    m = { svg, el, credito, carregado: false }
    pool.set(k, m)
    const pai = svg.parentElement
    if (getComputedStyle(pai).position === 'static') pai.style.position = 'relative'
    pai.insertBefore(el, svg)
    pai.appendChild(credito)
    m.map = new G.maplibregl.Map({
      container: el, style: st, interactive: false, attributionControl: false,
      fadeDuration: 0, renderWorldCopies: false, maxZoom: 19, minZoom: 6
    })
    m.map.on('load', () => { m.carregado = true; if (m.svg.isConnected) m.svg.parentElement.classList.add('temBase'); m.agenda && m.agenda() })
    m.map.on('error', e => console.info('mapa-base:', e && e.error && e.error.message))
    ligar(m)
  }

  function procurar() {
    if (desligado) return
    document.querySelectorAll(ALVOS).forEach(svg => { if (!vistos.has(svg)) registrar(svg) })
  }

  let pendente = 0
  new MutationObserver(() => { if (!pendente) pendente = requestAnimationFrame(() => { pendente = 0; procurar() }) })
    .observe(document.documentElement, { childList: true, subtree: true })
  addEventListener('resize', () => pool.forEach(m => m.agenda && m.agenda()))
  procurar()
  // estilo: o mesmo mapa real para quem precisa de um mapa próprio e interativo (guia até o local, acompanhamento do gestor)
  G.eloMapaBase = { pool, sincronizar: () => pool.forEach(m => m.agenda && m.agenda()), estilo: preparar }
})()
