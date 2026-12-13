// guia.js: guia até o local, no topo da aba Abrigo do app do cidadão (o "Ir até o local" de cada local abre o guia).
// Leva a pessoa pelas ruas até um abrigo ou ponto de apoio, como um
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
  const PAGINA = 4 // aba Abrigo (o guia abre no topo dela)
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
    rota: null, prog: null, pos: null, origemManual: false, erro: '', aviso: '', seguir: true, zoomManual: null, vista: 'tudo',
    chegou: false, fim: null, compartilhar: false, ultimoEnvio: 0, desvios: 0, ultimoCalculo: 0, gpsId: null, gpsTimer: null, passoAnunciado: ''
  }
  const modo = () => (estado.destino && estado.destino.modo) || 'pe'

  // m: 'pe' ou 'carro' (botões "A pé" / "De carro" de cada local); sem m, o último modo usado
  function ir(d, m) {
    if (!d || !Number.isFinite(d.x) || !Number.isFinite(d.y)) return
    if (estado.destino && estado.compartilhar) pararCompartilhar()
    const modoNovo = m === 'pe' || m === 'carro' ? m : modo()
    estado.fim = null
    estado.destino = { ref: d.ref, nome: d.nome, sub: d.sub || '', tipo: d.tipo || '', x: d.x, y: d.y, viagem: hex(10), inicio: Date.now(), modo: modoNovo }
    gravar(CH_DESTINO, estado.destino)
    Object.assign(estado, { rota: null, prog: null, chegou: false, erro: '', aviso: '', seguir: true, zoomManual: null, vista: 'tudo', desvios: 0, passoAnunciado: '' })
    registrar('rota_inicio', d.nome, { modo: estado.destino.modo })
    iniciarGps()
    if (app()) app().go(PAGINA)
    pintar(); calcular()
  }

  // encerrar à mão: a Defesa Civil vê "Encerrado pelo cidadão" (se compartilhava) e o mapa fica esperando o próximo destino
  function encerrar() {
    const d = estado.destino
    if (d && !estado.chegou) { registrar('rota_encerrada', d.nome, { modo: modo() }); estado.fim = { tipo: 'encerrado', nome: d.nome }; anunciar('Guia encerrado. O mapa continua aqui para o próximo destino.') }
    if (estado.compartilhar) pararCompartilhar()
    pararGps()
    finalizar()
  }
  // tira o destino e o caminho; o mapa continua na tela (com a posição) para o próximo destino
  function finalizar() {
    // o GPS parou: a posição velha sai (o mapa e a lista passam a usar o ponto escolhido no app)
    estado.destino = null; estado.rota = null; estado.prog = null; estado.chegou = false; estado.pos = null
    gravar(CH_DESTINO, null)
    if (mapaApi) { mapaApi.rota(null); mapaApi.destino(null) }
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
  // chegou: o guia se encerra sozinho na hora e mostra o retorno; o aviso "Chegou" para a Defesa Civil (se
  // compartilhava) sai em segundo plano, sem travar a tela nem apagar um guia novo escolhido enquanto isso
  function chegar() {
    if (estado.chegou || !estado.destino) return
    const d = estado.destino
    estado.chegou = true
    pararGps()
    registrar('rota_chegada', d.nome, { modo: modo(), duracao_s: Math.round((Date.now() - d.inicio) / 1000) })
    anunciar('Você chegou a ' + d.nome + '. Guia concluído.')
    estado.fim = { tipo: 'chegou', nome: d.nome }
    const corpo = estado.compartilhar ? corpoTrajeto() : null // situacao: 'chegou'
    estado.compartilhar = false
    finalizar()
    if (corpo) avisarChegada(corpo)
  }
  // sem internet na hora (comum numa enchente): tenta de novo por alguns minutos enquanto o app estiver aberto
  const TENTATIVAS_CHEGADA = 12
  async function avisarChegada(corpo, tentativa = 0) {
    if (!G.eloApi || !G.eloApi.enviarCidadao) return
    try { await G.eloApi.enviarCidadao('/api/trajeto', corpo) }
    catch (e) {
      if (e && e.status >= 400 && e.status < 500) return // recusado pelo servidor: não adianta repetir
      if (tentativa + 1 < TENTATIVAS_CHEGADA) setTimeout(() => avisarChegada(corpo, tentativa + 1), navigator.onLine === false ? 30000 : 10000)
    }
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
      if (estado.chegou) estado.compartilhar = false // depois da chegada, o gestor mostra "Chegou" e o registro some em 1 min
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
  let raiz = null, mapaApi = null, mapaCriando = false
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
      `${P} .gBusca{position:relative}`,
      `${P} .gBusca input{width:100%;box-sizing:border-box;min-height:48px;padding:10px 14px;border:1.5px solid #c3cfda;border-radius:12px;font-size:1rem;background:#fff}`,
      `${P} .gBuscaRes{display:grid;gap:10px;margin-top:10px}`,
      `${P} .gFim{margin:0;padding:12px 14px;border-radius:12px;font-weight:600}`,
      `${P} .gFim.chegou{background:#dcf2e4;color:#0c5a32}`,
      `${P} .gFim.encerrado{background:#eceff3;color:#33475b}`,
      `${P} .gLista{display:grid;gap:10px}`,
      `${P} .gLocal{display:grid;gap:10px}`,
      `${P} .gLocal strong,${P} .gLocal small{display:block}`,
      `${P} .gIr{display:grid;grid-template-columns:1fr 1fr;gap:8px}`,
      `${P} .gIr button{min-height:46px;margin:0}`,
      `${P} .gLocalTopo{display:flex;gap:12px;align-items:flex-start}`,
      `${P} .gIcone{flex:none;display:block;width:28px;height:28px;margin-top:2px}`,
      `${P} .gOutrosTopo{margin-top:18px}`,
      `${P} .gOutros{list-style:none;margin:0;padding:0;display:grid}`,
      `${P} .gOutros li{display:flex;gap:12px;align-items:flex-start;padding:12px 2px;border-bottom:1px solid #d2dce5}`,
      `${P} .gOutros li:last-child{border-bottom:0}`,
      `${P} .gOutros strong,${P} .gOutros small{display:block}`,
      `${P} .gMais{width:100%;min-height:46px;margin:4px 0 0}`,
      `${P} .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}`,
      `@media (min-width:1000px){${P} .gNav{grid-template-columns:minmax(0,1.6fr) minmax(320px,1fr);align-items:start}${P} .gNav>.gTopo{grid-column:1}${P} .gNav>.gMapaCaixa{grid-column:1;height:560px}${P} .gNav>.gPainel{grid-column:2;grid-row:1 / span 3}${P} .gNav.gSemDestino{grid-template-columns:minmax(0,1fr)}${P} .gLista{grid-template-columns:repeat(auto-fill,minmax(360px,1fr))}}`
    ].join('')
    document.head.appendChild(s)
  }

  function criarRaiz() {
    css()
    raiz = document.createElement('div')
    raiz.id = 'eloGuia'
    raiz.innerHTML = `<p class="sr" role="status" aria-live="polite" id="gAnuncio"></p>
      <div class="gBusca" role="search">
        <label class="sr" for="gBuscaCampo">Buscar um local</label>
        <input type="search" id="gBuscaCampo" placeholder="Buscar outro local ou rua" autocomplete="off" enterkeyhint="search">
        <div class="gBuscaRes" id="gBuscaRes" aria-live="polite" hidden></div>
      </div>
      <p class="gFim" id="gFim" hidden></p>
      <div class="gNav gSemDestino" id="gNav">
        <div class="gTopo" id="gTopo" hidden></div>
        <div class="gMapaCaixa"><div class="gMapa" id="gMapa"></div></div>
        <section class="panel box gPainel" id="gPainel" hidden></section>
      </div>
      <section class="gPerto" id="gPerto"></section>`
    raiz.addEventListener('click', ev => {
      const t = ev.target.closest('button')
      if (!t || !raiz.contains(t)) return
      if (t.dataset.modo) { if (estado.destino && t.dataset.modo !== modo()) { estado.destino.modo = t.dataset.modo; gravar(CH_DESTINO, estado.destino); estado.rota = null; calcular() } return }
      if (t.dataset.ir) {
        const d = locais().find(x => x.ref === t.dataset.ir)
        if (d) { limparBusca(); ir(d, t.dataset.irModo) }
        return
      }
      if (t.id === 'gEncerrar') { encerrar(); return }
      if (t.id === 'gMais') { mostrarOutros += OUTROS_PASSO; pintarPerto(); return }
    })
    const campo = raiz.querySelector('#gBuscaCampo')
    campo.addEventListener('input', () => pintarBusca())
    campo.addEventListener('keydown', ev => { if (ev.key === 'Escape') { limparBusca(); campo.blur() } })
    raiz.addEventListener('change', ev => {
      if (ev.target.id !== 'gCompartilhar') return
      if (ev.target.checked) { estado.compartilhar = true; enviarTrajeto(true) } else pararCompartilhar()
      atualizarTela()
    })
  }

  const locais = () => (app() && app().locaisGuia ? app().locaisGuia() : [])
  const NA_BUSCA = 8
  const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  // de onde medir: GPS, ponto escolhido no app ou o centro do bairro escolhido
  function referencia() {
    if (estado.pos) return estado.pos
    const st = app() ? app().state() : {}
    if (st.pointer && Number.isFinite(st.pointer.x)) return st.pointer
    if (st.area && app().geo) { const z = app().geo.zones.find(q => q.code === st.area); if (z) return { x: z.x, y: z.y } }
    return null
  }
  // do mais perto para o mais longe (sem referência: abrigos primeiro, na ordem da lista)
  function ordenar(lista) {
    const ref = referencia()
    if (!ref) return lista.slice().sort((a, b) => b.abrigo - a.abrigo || String(a.nome).localeCompare(String(b.nome), 'pt-BR'))
    return lista.map(d => ({ ...d, dist: R().metros(ref.x, ref.y, d.x, d.y) })).sort((a, b) => a.dist - b.dist)
  }
  // o mesmo desenho dos pinos do mapa (aba Mapa): abrigos e pontos de apoio num círculo com casa, na cor do tipo;
  // escolas, saúde, postos, igrejas e mercados num quadrado com a letra (P, I, M), a cruz da saúde ou nada (escola)
  function iconeLocal(d) {
    const cor = /^#[0-9a-f]{3,8}$/i.test(d.cor || '') ? d.cor : '#40566b'
    if (d.sinal === 'casa') return `<svg class="gIcone" viewBox="-12 -12 24 24" aria-hidden="true"><circle r="9" fill="${cor}" stroke="#fff" stroke-width="2.3"/><path d="M-5 0L0 -5 5 0H4V4H1V1H-1V4H-4V0Z" fill="#fff"/></svg>`
    const marca = d.sinal === '+' ? '<path stroke="#fff" stroke-width="1.5" d="M-3 0H3M0 -3V3"/>'
      : d.sinal ? `<text x="0" y="0.4" fill="#fff" font-size="7.5" font-weight="700" font-family="Arial,sans-serif" text-anchor="middle" dominant-baseline="middle">${esc(String(d.sinal).slice(0, 2))}</text>` : ''
    return `<svg class="gIcone" viewBox="-7 -7 14 14" aria-hidden="true"><rect x="-5" y="-5" width="10" height="10" rx="2" fill="${cor}" stroke="#fff" stroke-width="1.5"/>${marca}</svg>`
  }
  function cartao(d) {
    const quanto = d.dist != null ? ' · ' + R().textoDist(d.dist) : ''
    return `<article class="panel box gLocal"><div class="gLocalTopo">${iconeLocal(d)}<div><strong>${esc(d.nome)}</strong><small class="placeSub">${esc(d.sub)}</small><small>${esc(d.tipo)}${quanto}</small></div></div>
      <div class="gIr" role="group" aria-label="Ir até ${esc(d.nome)}"><button type="button" class="primary" data-ir="${esc(d.ref)}" data-ir-modo="pe">A pé</button><button type="button" class="second" data-ir="${esc(d.ref)}" data-ir-modo="carro">De carro</button></div></article>`
  }
  // lista dos outros locais, abaixo do mais perto: só nome, endereço, tipo e distância (para ir, a busca acima do mapa)
  const OUTROS_PASSO = 10
  let mostrarOutros = OUTROS_PASSO
  function itemLista(d) {
    const quanto = d.dist != null ? ' · ' + R().textoDist(d.dist) : ''
    return `<li>${iconeLocal(d)}<div><strong>${esc(d.nome)}</strong><small class="placeSub">${esc(d.sub)}</small><small>${esc(d.tipo)}${quanto}</small></div></li>`
  }
  let ultimoPerto = ''
  function pintarPerto() {
    const el = raiz.querySelector('#gPerto')
    const ref = referencia()
    const todos = ordenar(locais())
    // o local de apoio mais perto, com "A pé" e "De carro"; os outros vêm na lista abaixo
    const perto = ref ? todos[0] : null
    const outros = ref ? todos.slice(1) : todos
    const vistos = outros.slice(0, mostrarOutros), faltam = outros.length - vistos.length
    const h = `<h2>Local de apoio mais perto</h2>
      ${perto ? `<div class="gLista">${cartao(perto)}</div>
      <p class="muted tight">Distância em linha reta. O caminho é calculado no aparelho e funciona sem internet. Para ir a outro local, use a busca acima do mapa.</p>`
      : `<p class="muted tight">${locais().length ? 'Defina sua localização no topo do app para ver o local de apoio mais perto de você, ou use a busca acima do mapa.' : 'Nenhum local disponível.'}</p>`}
      ${outros.length ? `<div class="line gOutrosTopo"><h2>${perto ? 'Outros locais de apoio' : 'Locais de apoio'}</h2><small>${outros.length} ${outros.length === 1 ? 'local' : 'locais'}${ref ? ' · Mais perto primeiro' : ''}</small></div>
      <ul class="gOutros" aria-label="${perto ? 'Outros locais de apoio' : 'Locais de apoio'}">${vistos.map(itemLista).join('')}</ul>
      ${faltam > 0 ? `<button type="button" class="second gMais" id="gMais">Mostrar mais ${Math.min(OUTROS_PASSO, faltam)} ${Math.min(OUTROS_PASSO, faltam) === 1 ? 'local' : 'locais'}</button>` : ''}` : ''}`
    if (h !== ultimoPerto) { el.innerHTML = h; ultimoPerto = h }
  }
  function pintarBusca() {
    const campo = raiz.querySelector('#gBuscaCampo'), res = raiz.querySelector('#gBuscaRes')
    const termo = semAcento(campo.value.trim())
    if (termo.length < 2) { res.hidden = true; res.innerHTML = ''; return }
    const achados = ordenar(locais().filter(d => semAcento([d.nome, d.sub, d.tipo].join(' ')).includes(termo))).slice(0, NA_BUSCA)
    res.hidden = false
    res.innerHTML = achados.length ? achados.map(cartao).join('') : '<p class="muted">Nenhum local com esse nome. Tente outra palavra.</p>'
  }
  function limparBusca() {
    const campo = raiz && raiz.querySelector('#gBuscaCampo')
    if (campo) { campo.value = ''; pintarBusca() }
  }

  function anunciar(t) { const el = raiz && raiz.querySelector('#gAnuncio'); if (el) el.textContent = t }

  async function garantirMapa() {
    if (mapaApi || mapaCriando || !raiz) return
    mapaCriando = true
    mapaApi = await R().mapa(raiz.querySelector('#gMapa'), { centralizar: centralizarGuia, rotuloCentro: 'Centralizar em mim ou ver a rota' })
    mapaCriando = false
    if (!mapaApi) return
    mapaApi.map.on('dragstart', () => { estado.seguir = false; estado.vista = 'livre'; iconeCentro(); atualizarTela() })
    // zoom pela pessoa (botões + −, pinça ou roda): seguir a posição mantém esse zoom
    mapaApi.map.on('zoomend', e => { if (e.originalEvent || e.botao) estado.zoomManual = mapaApi.map.getZoom() })
    await mapaApi.pronto
    desenharMapa(true)
  }
  // Botão de centralizar do guia, com destino escolhido, alterna entre duas vistas:
  // - 'eu': aproxima e centraliza na pessoa (com GPS, volta a seguir a posição);
  // - 'tudo': afasta até caber a pessoa, o destino e o caminho que falta.
  // O ícone mostra o que o próximo toque faz. Mover o mapa com o dedo deixa a vista 'livre' (o próximo toque centraliza).
  // Sem destino, centraliza na pessoa (ou no bairro escolhido, ou em Pelotas).
  const svgBotao = d => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
  const ICONE_EM_VOCE = svgBotao('<path d="M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0"/>') // o mesmo de "Usar meu GPS"
  // você (ponto), o caminho (tracejado) e o destino (pino): o que a vista afastada mostra
  const ICONE_VOCE_E_DESTINO = svgBotao('<circle cx="5.5" cy="18.5" r="2.5" fill="currentColor" stroke="none"/><path d="M8 16l6-6" stroke-dasharray="1.5 3"/><path d="M17.5 2.5a4 4 0 0 0-4 4c0 3 4 7 4 7s4-4 4-7a4 4 0 0 0-4-4z"/><circle cx="17.5" cy="6.5" r="1.3" fill="currentColor" stroke="none"/>')
  // onde a pessoa está para o guia: GPS ou, sem ele, o ponto escolhido no app
  function origemGuia() {
    if (estado.pos) return estado.pos
    const pt = app() && app().state().pointer
    if (!pt || !Number.isFinite(pt.x)) return null
    return !estado.destino || estado.origemManual ? pt : null
  }
  const vistaAgora = () => (estado.destino && estado.seguir && estado.pos && !estado.chegou) ? 'eu' : estado.vista
  function iconeCentro() {
    if (!mapaApi || !mapaApi.botaoCentro) return
    const o = origemGuia()
    if (!estado.destino) { mapaApi.botaoCentro(o ? ICONE_EM_VOCE : '◎', o ? 'Centralizar em você' : 'Ver o mapa'); return }
    if (!o) { mapaApi.botaoCentro(ICONE_VOCE_E_DESTINO, 'Ver o destino'); return }
    if (vistaAgora() === 'eu') mapaApi.botaoCentro(ICONE_VOCE_E_DESTINO, 'Afastar e ver você e o destino')
    else mapaApi.botaoCentro(ICONE_EM_VOCE, 'Aproximar e centralizar em você')
  }
  // pessoa, destino e o trecho do caminho que falta (o trecho já andado fica fora do enquadramento)
  function pontosVistaTudo(o) {
    const d = estado.destino, pts = [[d.x, d.y]]
    if (o) pts.push([o.x, o.y])
    const r = estado.rota
    if (r && r.pontos && r.pontos.length) {
      let i0 = 0
      if (o) { let melhor = Infinity; r.pontos.forEach(([x, y], i) => { const m = R().metros(o.x, o.y, x, y); if (m < melhor) { melhor = m; i0 = i } }) }
      pts.push(...r.pontos.slice(i0))
    }
    return pts
  }
  function centralizarGuia() {
    if (!mapaApi) return
    const o = origemGuia()
    if (!estado.destino) { const r = o || referencia(); mapaApi.centralizar(r ? r.x : 600, r ? r.y : 420, r ? 15 : 12) }
    else if (o && vistaAgora() !== 'eu') {
      estado.vista = 'eu'; estado.seguir = Boolean(estado.pos); estado.zoomManual = null
      mapaApi.centralizar(o.x, o.y, 17)
    } else {
      estado.vista = 'tudo'; estado.seguir = false
      const pts = pontosVistaTudo(o)
      if (pts.length > 1) mapaApi.enquadrar(pts); else mapaApi.centralizar(estado.destino.x, estado.destino.y, 15)
    }
    iconeCentro()
    atualizarTela()
  }
  function desenharMapa(enquadrar) {
    if (!mapaApi) return
    if (!estado.destino) {
      // esperando o próximo destino: só a posição da pessoa (GPS ou ponto escolhido no app)
      const o = referencia(), pt = app() && app().state().pointer
      const eu = estado.pos || (pt && Number.isFinite(pt.x) ? pt : null) // o centro do bairro não é a posição da pessoa
      mapaApi.destino(null); mapaApi.rota(null)
      mapaApi.eu(eu ? eu.x : null, eu && eu.y)
      if (enquadrar) mapaApi.centralizar(o ? o.x : 600, o ? o.y : 420, o ? 15 : 12)
      iconeCentro()
      return
    }
    mapaApi.destino(estado.destino.x, estado.destino.y)
    const o = estado.pos || (estado.origemManual && app().state().pointer)
    mapaApi.eu(o && Number.isFinite(o.x) ? o.x : null, o && o.y)
    mapaApi.rota(estado.rota ? estado.rota.pontos : null)
    if (enquadrar) { if (estado.rota) mapaApi.enquadrar(estado.rota.pontos, false); else mapaApi.centralizar(estado.destino.x, estado.destino.y, 15) }
    iconeCentro()
  }

  function pintar() {
    if (!raiz) return
    const tem = Boolean(estado.destino)
    raiz.querySelector('#gNav').classList.toggle('gSemDestino', !tem)
    raiz.querySelector('#gTopo').hidden = !tem
    raiz.querySelector('#gPainel').hidden = !tem
    // retorno do fim do guia (chegou ou encerrou), até a pessoa escolher o próximo destino
    const fim = raiz.querySelector('#gFim')
    if (!tem && estado.fim) {
      fim.hidden = false
      fim.className = 'gFim ' + estado.fim.tipo
      fim.textContent = estado.fim.tipo === 'chegou'
        ? `Você chegou a ${estado.fim.nome}. Guia concluído. O mapa continua aqui para o próximo destino.`
        : 'Guia encerrado. O mapa continua aqui para o próximo destino.'
    } else fim.hidden = true
    pintarPerto()
    garantirMapa()
    desenharMapa(false)
    if (tem) atualizarTela()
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
      <div class="tools">${estado.chegou ? '' : '<button type="button" class="second" id="gEncerrar">Encerrar guia</button>'}</div>`
    if (mapaApi) {
      const o = estado.pos || (estado.origemManual && app().state().pointer)
      if (o && Number.isFinite(o.x)) mapaApi.eu(o.x, o.y)
      if (estado.seguir && estado.pos && !estado.chegou) mapaApi.centralizar(estado.pos.x, estado.pos.y, estado.zoomManual || undefined)
      iconeCentro()
    }
  }

  // a aba Abrigo é redesenhada pelo app a cada mudança: o guia (e o mapa) é o mesmo elemento, só muda de lugar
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
