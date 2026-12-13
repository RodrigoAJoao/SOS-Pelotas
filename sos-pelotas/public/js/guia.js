// guia.js: aba Guia do app do cidadão. Leva a pessoa pelas ruas até um abrigo ou ponto de apoio, como um
// navegador de trânsito: mapa com o caminho, a próxima curva no topo, distância e tempo que faltam.
// - O caminho é calculado no aparelho (rotas.js + dados/malha_ruas.json): funciona sem internet.
// - O GPS também funciona sem internet (só demora mais para achar a posição na primeira vez).
// - Chegou a até ~35 m do local: o guia avisa e conta a chegada nas métricas do gestor.
// - "Compartilhar minha localização com a Defesa Civil" começa DESLIGADO; ligado, manda a posição a cada 20 s
//   (só o gestor vê, aba Acompanhamento) e para quando a pessoa desliga, encerra o guia ou chega.
// Métricas: cliques nos telefones e no WhatsApp, rotas iniciadas, concluídas e encerradas. Anônimas: sem nome,
// telefone ou posição; só o bairro escolhido no app. Ficam numa fila no aparelho e saem quando houver internet.
(function () {
  'use strict'
  const G = window
  const R = () => G.eloRotas
  const app = () => G.eloApp
  const PAGINA = 5
  const CH_DESTINO = 'elo-guia-destino', CH_DISP = 'elo-dispositivo', CH_FILA = 'elo-eventos-fila'
  const CHEGADA_M = 35, DESVIO_M = 45, ENVIO_MS = 20000
  const ler = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d } catch { return d } }
  const gravar = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)) } catch { } }
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('')
  const bairro = () => (app() && app().state().area) || ''

  // ---------------- métricas (fila no aparelho) ----------------
  function dispositivo() {
    let d = ''
    try { d = localStorage.getItem(CH_DISP) || '' } catch { }
    if (!/^[a-z0-9]{8,32}$/.test(d)) { d = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => (b % 36).toString(36)).join(''); try { localStorage.setItem(CH_DISP, d) } catch { } }
    return d
  }
  function registrar(tipo, detalhe, extra = {}) {
    const fila = ler(CH_FILA, [])
    fila.push({ tipo, detalhe: String(detalhe ?? '').slice(0, 120), bairro: bairro(), em: new Date().toISOString(), ...extra })
    gravar(CH_FILA, fila.slice(-300))
    clearTimeout(registrar.t); registrar.t = setTimeout(enviarFila, 1500)
  }
  let enviandoFila = false
  async function enviarFila() {
    if (enviandoFila || navigator.onLine === false || !G.eloApi || !G.eloApi.enviarCidadao) return
    const fila = ler(CH_FILA, [])
    if (!fila.length) return
    enviandoFila = true
    const lote = fila.slice(0, 50)
    try {
      await G.eloApi.enviarCidadao('/api/eventos', { dispositivo: dispositivo(), eventos: lote })
      gravar(CH_FILA, ler(CH_FILA, []).slice(lote.length))
    } catch (e) {
      if (e && e.status === 400) gravar(CH_FILA, ler(CH_FILA, []).slice(lote.length)) // lote recusado não volta a ser enviado
    } finally { enviandoFila = false }
  }
  setInterval(enviarFila, 30000)
  addEventListener('online', () => { enviarFila(); if (estado.compartilhar) enviarTrajeto(true) })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') enviarFila() })
  // cliques nos contatos: telefones (tel:) e WhatsApp da Defesa Civil
  document.addEventListener('click', ev => {
    const a = ev.target.closest && ev.target.closest('a[href]')
    if (!a) return
    const h = a.getAttribute('href') || ''
    if (/^tel:/i.test(h)) registrar('contato', h.slice(4).replace(/\D/g, ''))
    else if (/wa\.me|whatsapp/i.test(h)) registrar('contato', 'whatsapp')
  }, true)

  // ---------------- estado do guia ----------------
  const estado = {
    destino: ler(CH_DESTINO, null), // { ref, nome, sub, tipo, x, y, viagem, inicio, modo }
    rota: null, prog: null, pos: null, origemManual: false, erro: '', aviso: '', seguir: true,
    chegou: false, compartilhar: false, ultimoEnvio: 0, desvios: 0, ultimoCalculo: 0, gpsId: null, gpsTimer: null, passoAnunciado: ''
  }
  const modo = () => (estado.destino && estado.destino.modo) || 'pe'

  function ir(d) {
    if (!d || !Number.isFinite(d.x) || !Number.isFinite(d.y)) return
    if (estado.destino && estado.compartilhar) pararCompartilhar()
    estado.destino = { ref: d.ref, nome: d.nome, sub: d.sub || '', tipo: d.tipo || '', x: d.x, y: d.y, viagem: hex(10), inicio: Date.now(), modo: modo() }
    gravar(CH_DESTINO, estado.destino)
    Object.assign(estado, { rota: null, prog: null, chegou: false, erro: '', aviso: '', seguir: true, desvios: 0, passoAnunciado: '' })
    registrar('rota_inicio', d.nome, { modo: estado.destino.modo })
    iniciarGps()
    if (app()) app().go(PAGINA)
    pintar(); calcular()
  }

  function encerrar() {
    if (estado.destino && !estado.chegou) registrar('rota_encerrada', estado.destino.nome, { modo: modo() })
    if (estado.compartilhar) pararCompartilhar()
    pararGps()
    estado.destino = null; estado.rota = null; estado.prog = null; estado.chegou = false
    gravar(CH_DESTINO, null)
    if (mapaApi) { mapaApi.rota(null); mapaApi.destino(null); mapaApi.eu(null) }
    pintar()
  }

  // ---------------- GPS ----------------
  function iniciarGps() {
    if (estado.gpsId != null || estado.chegou) return
    if (!navigator.geolocation) { usarOrigemManual('Este aparelho não tem GPS.'); return }
    estado.aviso = 'Procurando sua posição pelo GPS. Sem internet, a primeira vez pode levar até 1 minuto.'
    estado.gpsId = navigator.geolocation.watchPosition(posicao, falhaGps, { enableHighAccuracy: true, maximumAge: 10000, timeout: 60000 })
    clearTimeout(estado.gpsTimer)
    estado.gpsTimer = setTimeout(() => { if (!estado.pos) usarOrigemManual('O GPS ainda não respondeu.') }, 15000)
  }
  function pararGps() {
    if (estado.gpsId != null && navigator.geolocation) navigator.geolocation.clearWatch(estado.gpsId)
    estado.gpsId = null; clearTimeout(estado.gpsTimer)
  }
  function falhaGps(e) {
    if (e && e.code === 1) { pararGps(); usarOrigemManual('O app não tem permissão para usar o GPS.') }
    else if (!estado.pos) usarOrigemManual('O GPS não encontrou sua posição.')
  }
  function usarOrigemManual(motivo) {
    const st = app() && app().state(), p = st && st.pointer
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      if (!estado.pos) { estado.origemManual = true; estado.aviso = motivo + ' Caminho a partir da localização escolhida no app; a chegada só é detectada com GPS.'; calcular() }
    } else if (!estado.pos) {
      estado.aviso = motivo + ' Ligue o GPS ou escolha sua localização no topo do app para ver o caminho.'
    }
    pintar()
  }
  function posicao(p) {
    if (!estado.destino || estado.chegou) return
    const { x, y } = R().deLonLat(p.coords.longitude, p.coords.latitude)
    estado.pos = { x, y, prec: Math.round(p.coords.accuracy || 0), em: Date.now() }
    estado.origemManual = false
    estado.aviso = ''
    clearTimeout(estado.gpsTimer)
    if (!estado.rota) { calcular(); return }
    estado.prog = R().progresso(estado.rota, estado.pos)
    // chegada: perto do local (ou quase no fim do caminho)
    const dist = R().metros(x, y, estado.destino.x, estado.destino.y)
    if (dist <= Math.max(CHEGADA_M, Math.min(estado.pos.prec, 60)) || estado.prog.restante < 20) { chegar(); return }
    // saiu do caminho em duas leituras seguidas: refaz a partir de onde está (no máximo a cada 10 s)
    if (estado.prog.fora_m > Math.max(DESVIO_M, estado.pos.prec)) estado.desvios++; else estado.desvios = 0
    if (estado.desvios >= 2 && Date.now() - estado.ultimoCalculo > 10000) { estado.desvios = 0; calcular(); return }
    if (estado.compartilhar && Date.now() - estado.ultimoEnvio > ENVIO_MS) enviarTrajeto()
    atualizarTela()
  }
  function chegar() {
    estado.chegou = true
    pararGps()
    registrar('rota_chegada', estado.destino.nome, { modo: modo(), duracao_s: Math.round((Date.now() - estado.destino.inicio) / 1000) })
    if (estado.compartilhar) enviarTrajeto(true)
    anunciar('Você chegou: ' + estado.destino.nome)
    pintar()
  }

  // ---------------- caminho ----------------
  async function calcular() {
    if (!estado.destino || !R()) return
    const origem = estado.pos || (estado.origemManual && app() && app().state().pointer)
    if (!origem || !Number.isFinite(origem.x)) { pintar(); return }
    estado.ultimoCalculo = Date.now()
    try {
      const r = await R().rota({ x: origem.x, y: origem.y }, estado.destino, modo())
      if (!estado.destino) return
      if (!r) { estado.erro = 'Não achamos um caminho pelas ruas até este local. Siga pelas vias principais e confira a direção no mapa.'; estado.rota = null }
      else {
        const primeira = !estado.rota
        estado.rota = r; estado.erro = ''
        estado.prog = R().progresso(r, origem)
        if (mapaApi) { mapaApi.rota(r.pontos); if (primeira || !estado.pos) mapaApi.enquadrar(r.pontos) }
      }
    } catch (e) {
      estado.erro = 'O mapa de ruas não carregou neste aparelho. Abra o app uma vez com internet para guardá-lo.'
    }
    if (estado.compartilhar) enviarTrajeto(true)
    pintar()
  }

  // ---------------- compartilhar a posição com a Defesa Civil ----------------
  function corpoTrajeto() {
    const d = estado.destino, p = estado.pos || (app() && app().state().pointer)
    if (!d || !p || !Number.isFinite(p.x)) return null
    return {
      id: d.viagem.padEnd(16, '0'), destino: { nome: d.nome, tipo: d.tipo, x: d.x, y: d.y }, modo: modo(),
      pos: { x: p.x, y: p.y, precisao_m: estado.pos ? estado.pos.prec : null },
      restante_m: estado.prog ? Math.round(estado.prog.restante) : null,
      eta_min: estado.rota && estado.prog ? Math.max(1, Math.round(estado.rota.tempo_s * (estado.prog.restante / Math.max(1, estado.rota.distancia_m)) / 60)) : null,
      situacao: estado.chegou ? 'chegou' : 'a_caminho', bairro: bairro(), iniciado_em: new Date(d.inicio).toISOString()
    }
  }
  async function enviarTrajeto(agora) {
    if (!estado.compartilhar || !G.eloApi || !G.eloApi.enviarCidadao) return
    if (!agora && Date.now() - estado.ultimoEnvio < ENVIO_MS) return
    const c = corpoTrajeto()
    if (!c) return
    estado.ultimoEnvio = Date.now()
    try {
      await G.eloApi.enviarCidadao('/api/trajeto', c)
      estado.envioErro = ''
      if (estado.chegou) estado.compartilhar = false // depois da chegada, o registro some sozinho em 2 h
    } catch {
      estado.envioErro = navigator.onLine === false ? 'Sem internet: a Defesa Civil vê a última posição enviada. O guia continua funcionando.' : 'A posição não foi enviada agora; o app tenta de novo.'
    }
    atualizarTela()
  }
  function pararCompartilhar() {
    const d = estado.destino
    estado.compartilhar = false
    if (d && G.eloApi && G.eloApi.enviarCidadao) G.eloApi.enviarCidadao('/api/trajeto/parar', { id: d.viagem.padEnd(16, '0') }).catch(() => { })
  }

  // ---------------- tela ----------------
  let raiz = null, mapaApi = null, mapaCriando = false, ultimoHtmlLista = ''
  const SETAS = {
    inicio: 'M12 20V5m-5 5l5-5 5 5', frente: 'M12 20V5m-5 5l5-5 5 5', direita: 'M6 20v-7a4 4 0 0 1 4-4h9m-4-4l4 4-4 4',
    esquerda: 'M18 20v-7a4 4 0 0 0-4-4H5m4-4L5 9l4 4', direitaLeve: 'M8 20v-6l8-8m-5 0h5v5', esquerdaLeve: 'M16 20v-6L8 6m5 0H8v5',
    retorno: 'M8 20V9a4 4 0 0 1 8 0v4m-3-3l3 3 3-3', chegada: 'M6 21V4m0 0h11l-2.5 4L17 12H6'
  }
  const seta = (t, n = 34) => `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${SETAS[t] || SETAS.frente}"/></svg>`

  function css() {
    const s = document.createElement('style')
    const P = 'html body #elo#elo #eloGuia'
    s.textContent = [
      `${P}{display:grid;gap:14px}`,
      `${P} [hidden]{display:none!important}`,
      `${P} .gNav{display:grid;gap:12px}`,
      `${P} .gTopo{display:flex;align-items:center;gap:14px;background:#102b45;color:#fff;border-radius:14px;padding:14px 16px;min-height:72px}`,
      `${P} .gTopo.gChegou{background:#106e3e}`,
      `${P} .gTopo b{display:block;font-size:1.35rem;line-height:1.2}`,
      `${P} .gTopo span{display:block;font-size:1.02rem;line-height:1.3;opacity:.95}`,
      `${P} .gMapaCaixa{position:relative;height:min(58vh,520px);min-height:300px}`,
      `${P} .gMapa{position:absolute;inset:0}`,
      `${P} .gBotoesMapa{position:absolute;right:10px;top:10px;z-index:3;display:grid;gap:8px}`,
      `${P} .gBotoesMapa button{min-height:44px;padding:0 12px;border-radius:12px;background:#fff;color:#102b45;border:1.5px solid #c3cfda;font-weight:600;box-shadow:0 1px 3px #0003}`,
      `${P} .gPainel{display:grid;gap:12px}`,
      `${P} .gDestino h2{margin:0;font-size:1.15rem}`,
      `${P} .gNums{display:flex;gap:18px;align-items:baseline;flex-wrap:wrap}`,
      `${P} .gNums b{font-size:1.5rem}`,
      `${P} .gModo{display:grid;grid-template-columns:1fr 1fr;gap:8px}`,
      `${P} .gModo button{min-height:46px;border-radius:12px;border:1.5px solid #c3cfda;background:#fff;color:#102b45;font-weight:600}`,
      `${P} .gModo button[aria-pressed="true"]{background:#102b45;color:#fff;border-color:#102b45}`,
      `${P} .gCompart{display:flex;gap:10px;align-items:flex-start;padding:12px;border-radius:12px;background:#f3f6f9}`,
      `${P} .gCompart input{width:22px;height:22px;margin-top:2px;flex:none}`,
      `${P} .gAviso{padding:10px 12px;border-radius:10px;background:#fff6e0;color:#5c4100}`,
      `${P} .gErro{padding:10px 12px;border-radius:10px;background:#fde8ec;color:#7a1230}`,
      `${P} .gPassos ol{margin:8px 0 0;padding-left:0;list-style:none;display:grid;gap:6px}`,
      `${P} .gPassos li{display:flex;gap:10px;align-items:center}`,
      `${P} .gPassos li small{margin-left:auto;white-space:nowrap}`,
      `${P} .gLocal{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}`,
      `${P} .gLocal>div{min-width:0;flex:1 1 220px}`,
      `${P} .gLocal strong{display:block}`,
      `${P} .gLista{display:grid;gap:10px}`,
      `${P} .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}`,
      `@media (min-width:1000px){${P} .gNav{grid-template-columns:minmax(0,1.6fr) minmax(320px,1fr);align-items:start}${P} .gNav>.gTopo{grid-column:1}${P} .gNav>.gMapaCaixa{grid-column:1;height:560px}${P} .gNav>.gPainel{grid-column:2;grid-row:1 / span 3}${P} .gNav>.gPassos{grid-column:1}${P} .gLista{grid-template-columns:repeat(auto-fill,minmax(360px,1fr))}}`
    ].join('')
    document.head.appendChild(s)
  }

  function criarRaiz() {
    css()
    raiz = document.createElement('div')
    raiz.id = 'eloGuia'
    raiz.innerHTML = `<p class="sr" role="status" aria-live="polite" id="gAnuncio"></p>
      <section class="panel box stack" id="gEscolher"></section>
      <div class="gNav" id="gNav" hidden>
        <div class="gTopo" id="gTopo"></div>
        <div class="gMapaCaixa"><div class="gMapa" id="gMapa"></div>
          <div class="gBotoesMapa"><button type="button" id="gCentro" hidden>Centralizar em mim</button><button type="button" id="gInteira">Ver rota inteira</button></div></div>
        <section class="panel box gPainel" id="gPainel"></section>
        <details class="panel box gPassos" id="gPassos"></details>
      </div>`
    raiz.addEventListener('click', ev => {
      const t = ev.target.closest('button,[data-guia]')
      if (!t || !raiz.contains(t)) return
      if (t.dataset.guia) { const d = (app().locaisGuia ? app().locaisGuia() : []).find(x => x.ref === t.dataset.guia); if (d) ir(d); return }
      if (t.id === 'gInteira') { estado.seguir = false; if (mapaApi && estado.rota) mapaApi.enquadrar(estado.rota.pontos); atualizarTela(); return }
      if (t.id === 'gCentro') { estado.seguir = true; if (mapaApi && estado.pos) mapaApi.centralizar(estado.pos.x, estado.pos.y, 17); atualizarTela(); return }
      if (t.dataset.modo) { if (estado.destino && t.dataset.modo !== modo()) { estado.destino.modo = t.dataset.modo; gravar(CH_DESTINO, estado.destino); estado.rota = null; calcular() } return }
      if (t.id === 'gEncerrar') { encerrar(); return }
      if (t.id === 'gDeNovo') { const d = estado.destino; encerrar(); if (d) ir(d); return }
    })
    raiz.addEventListener('change', ev => {
      if (ev.target.id !== 'gCompartilhar') return
      if (ev.target.checked) { estado.compartilhar = true; enviarTrajeto(true) } else pararCompartilhar()
      atualizarTela()
    })
  }

  function anunciar(t) { const el = raiz && raiz.querySelector('#gAnuncio'); if (el) el.textContent = t }

  async function garantirMapa() {
    if (mapaApi || mapaCriando || !raiz) return
    mapaCriando = true
    mapaApi = await R().mapa(raiz.querySelector('#gMapa'))
    mapaCriando = false
    if (!mapaApi) return
    mapaApi.map.on('dragstart', () => { estado.seguir = false; atualizarTela() })
    await mapaApi.pronto
    desenharMapa(true)
  }
  function desenharMapa(enquadrar) {
    if (!mapaApi || !estado.destino) return
    mapaApi.destino(estado.destino.x, estado.destino.y)
    const o = estado.pos || (estado.origemManual && app().state().pointer)
    mapaApi.eu(o && Number.isFinite(o.x) ? o.x : null, o && o.y)
    mapaApi.rota(estado.rota ? estado.rota.pontos : null)
    if (enquadrar) { if (estado.rota) mapaApi.enquadrar(estado.rota.pontos, false); else mapaApi.centralizar(estado.destino.x, estado.destino.y, 15) }
  }

  function textoLista() {
    const st = app() ? app().state() : {}
    let ref = estado.pos || (st.pointer && Number.isFinite(st.pointer.x) ? st.pointer : null)
    if (!ref && st.area && app().geo) { const z = app().geo.zones.find(q => q.code === st.area); if (z) ref = { x: z.x, y: z.y } }
    const todos = app() && app().locaisGuia ? app().locaisGuia() : []
    const lista = ref ? todos.map(d => ({ ...d, dist: R().metros(ref.x, ref.y, d.x, d.y) })).sort((a, b) => (b.abrigo - a.abrigo) || a.dist - b.dist).slice(0, 12)
      : todos.filter(d => d.abrigo).concat(todos.filter(d => !d.abrigo).slice(0, 6))
    return `<h2>Ir até um local</h2>
      <p class="muted tight">Escolha um abrigo ou ponto de apoio. O caminho é calculado no aparelho e funciona sem internet.${ref ? ' Mais próximos primeiro (distância em linha reta).' : ' Defina sua localização no topo do app para ver os mais próximos.'}</p>
      <div class="gLista">${lista.length ? lista.map(d => `<article class="panel box gLocal"><div><strong>${esc(d.nome)}</strong><small class="placeSub">${esc(d.sub)}</small><small>${esc(d.tipo)}${d.dist != null ? ' · ' + R().textoDist(d.dist) : ''}</small></div>
        <button type="button" class="primary" data-guia="${esc(d.ref)}">Ir até o local</button></article>`).join('') : '<p>Nenhum local disponível.</p>'}</div>`
  }

  function pintar() {
    if (!raiz) return
    const nav = raiz.querySelector('#gNav'), esc1 = raiz.querySelector('#gEscolher')
    if (!estado.destino) {
      nav.hidden = true; esc1.hidden = false
      const h = textoLista()
      if (h !== ultimoHtmlLista) { esc1.innerHTML = h; ultimoHtmlLista = h }
      return
    }
    esc1.hidden = true; nav.hidden = false; ultimoHtmlLista = ''
    garantirMapa()
    desenharMapa(false)
    atualizarTela()
  }

  function atualizarTela() {
    if (!raiz || !estado.destino) return
    const d = estado.destino, r = estado.rota, p = estado.prog, Rt = R()
    const topo = raiz.querySelector('#gTopo')
    topo.classList.toggle('gChegou', estado.chegou)
    if (estado.chegou) topo.innerHTML = `${seta('chegada')}<div><b>Você chegou</b><span>${esc(d.nome)}</span></div>`
    else if (r && p) {
      const s = p.proximo
      topo.innerHTML = `${seta(s.tipo)}<div><b>${s.tipo === 'chegada' ? 'Em ' + Rt.textoDist(p.restante) : 'Em ' + Rt.textoDist(p.ate_proximo)}</b><span>${esc(s.texto)}</span></div>`
      if (s.texto !== estado.passoAnunciado) { estado.passoAnunciado = s.texto; anunciar('Em ' + Rt.textoDist(p.ate_proximo) + ', ' + s.texto) }
    } else topo.innerHTML = `${seta('frente')}<div><b>${estado.erro ? 'Sem caminho pelas ruas' : 'Preparando o caminho'}</b><span>${esc(d.nome)}</span></div>`

    const restante = p ? p.restante : r ? r.distancia_m : null
    const tempo = r && restante != null ? r.tempo_s * (restante / Math.max(1, r.distancia_m)) : null
    const gps = estado.pos ? `GPS ±${estado.pos.prec} m` : estado.origemManual ? 'Sem GPS: a partir da localização escolhida' : 'Procurando GPS'
    const painel = raiz.querySelector('#gPainel')
    painel.innerHTML = `<div class="gDestino"><small>Destino</small><h2>${esc(d.nome)}</h2><small class="placeSub">${esc([d.sub, d.tipo].filter(Boolean).join(' · '))}</small></div>
      ${estado.chegou ? '<p>Você está no local. Procure a equipe responsável na entrada.</p>' : restante != null ? `<div class="gNums"><b>${Rt.textoDist(restante)}</b><b>${tempo != null ? Rt.textoTempo(tempo) : ''}</b><small>${modo() === 'carro' ? 'de carro' : 'a pé'}</small></div>` : ''}
      ${estado.chegou ? '' : `<div class="gModo" role="group" aria-label="Como você vai"><button type="button" data-modo="pe" aria-pressed="${modo() === 'pe'}">A pé</button><button type="button" data-modo="carro" aria-pressed="${modo() === 'carro'}">De carro</button></div>`}
      ${modo() === 'carro' && !estado.chegou ? '<small class="muted">Não atravesse ruas alagadas de carro: 30 cm de água já arrastam um carro.</small>' : ''}
      ${estado.erro ? `<p class="gErro">${esc(estado.erro)}</p>` : ''}${estado.aviso ? `<p class="gAviso">${esc(estado.aviso)}</p>` : ''}
      ${estado.chegou ? '' : `<label class="gCompart"><input type="checkbox" id="gCompartilhar" ${estado.compartilhar ? 'checked' : ''}><span><strong>Compartilhar minha localização com a Defesa Civil</strong><br><small>Só a equipe da Defesa Civil vê, até você chegar, desligar ou encerrar o guia.${estado.envioErro && estado.compartilhar ? ' ' + esc(estado.envioErro) : ''}</small></span></label>`}
      <small class="muted">${esc(gps)}${r ? ' · Caminho calculado no aparelho, funciona sem internet' : ''}</small>
      <div class="tools">${estado.chegou ? '<button type="button" class="primary" id="gEncerrar">Concluir</button>' : '<button type="button" class="second" id="gEncerrar">Encerrar guia</button>'}</div>`
    const passos = raiz.querySelector('#gPassos')
    const aberto = passos.open
    passos.innerHTML = r ? `<summary>Todas as instruções (${r.passos.length})</summary><ol>${r.passos.map(s => `<li>${seta(s.tipo, 20)}<span>${esc(s.texto)}</span><small>${Rt.textoDist(s.acum)}</small></li>`).join('')}</ol><small class="muted">${esc(r.fonte)}</small>` : '<summary>Instruções</summary><p>O caminho aparece aqui quando o app souber onde você está.</p>'
    passos.open = aberto
    raiz.querySelector('#gCentro').hidden = estado.seguir || !estado.pos
    if (mapaApi) {
      const o = estado.pos || (estado.origemManual && app().state().pointer)
      if (o && Number.isFinite(o.x)) mapaApi.eu(o.x, o.y)
      if (estado.seguir && estado.pos && !estado.chegou) mapaApi.centralizar(estado.pos.x, estado.pos.y)
    }
  }

  // a aba Guia é redesenhada pelo app a cada mudança: o conteúdo (e o mapa) é o mesmo elemento, só muda de lugar
  function encaixar(st) {
    if (st.isManager) return
    if (st.page !== PAGINA) return
    const vaga = document.getElementById('eloGuiaVaga')
    if (!vaga) return
    if (!raiz) criarRaiz()
    vaga.replaceWith(raiz)
    if (mapaApi) mapaApi.redimensionar()
    if (estado.destino && !estado.chegou && estado.gpsId == null && !estado.origemManual) iniciarGps()
    pintar()
  }
  G.eloExt = G.eloExt || { afterRender: [] }
  G.eloExt.afterRender.push(encaixar)

  // guia aberto antes de fechar o app: continua de onde estava
  if (estado.destino) { estado.destino.modo = estado.destino.modo || 'pe' }

  G.eloGuia = { ir, encerrar, estado: () => estado, registrar, enviarFila }
})()
