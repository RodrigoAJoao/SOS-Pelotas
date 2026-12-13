// minha-rua.js: cartão "Minha rua" da tela do morador (Elo).
// Mostra a situação da rua escolhida: altura da parte mais baixa, nível publicado pela
// Defesa Civil, o que fazer e para onde ir. Funciona com o que já está no aparelho.
// A rua e a posição ficam só neste aparelho: nada daqui é enviado ao servidor.
// Teste com dados fictícios: localStorage['elo-dados']='exemplo' (lê dados/exemplo/).
(function () {
  'use strict'

  const ext = window.eloExt = window.eloExt || { afterRender: [] }
  if (!Array.isArray(ext.afterRender)) ext.afterRender = []

  const CHAVE = 'elo-minha-rua-v1'
  const CHAVE_DADOS = 'elo-dados'
  const LIMITE = 8          // resultados mostrados na busca
  const LIMITE_MAX = 48     // teto depois de "Mostrar mais ruas"
  const RAIO_GPS = 200      // metros: distância máxima para sugerir a rua pelo GPS
  const ALTURA_APOIO = 4    // metros: altura mínima do terreno do ponto de apoio sugerido

  // ---------- armazenamento (pode estar bloqueado) ----------
  const ler = k => { try { return localStorage.getItem(k) } catch (e) { return null } }
  const gravar = (k, v) => { try { localStorage.setItem(k, v); return true } catch (e) { return false } }
  const apagar = k => { try { localStorage.removeItem(k) } catch (e) { } }

  let pasta = ''
  { const v = ler(CHAVE_DADOS) || ''; if (/^[a-z0-9_-]{1,24}$/.test(v)) pasta = v }
  const base = 'dados/' + (pasta ? pasta + '/' : '')

  // ---------- utilitários ----------
  const MAPA_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => MAPA_ESC[c])
  const num = v => { if (v === null || v === undefined || typeof v === 'boolean') return null; if (typeof v === 'string') { v = v.trim().replace(',', '.'); if (v === '') return null } const n = Number(v); return Number.isFinite(n) ? n : null }
  const arred1 = n => Math.round(n * 10) / 10
  const f1 = n => arred1(n).toFixed(1).replace('.', ',')
  const metros = n => f1(n) + ' m'
  const pct = n => { const r = Math.max(arred1(n), 0.1); return (Number.isInteger(r) ? String(r) : f1(r)) + '%' }
  const agora = () => (window.performance && performance.now ? performance.now() : Date.now())
  const norm = s => String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()
  const ic = (n, t) => { try { return window.eloApp.ic(n, t) } catch (e) { return '' } }

  const PEQUENAS = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'E'])
  // "RUA MARCILIO DIAS" -> "Rua Marcilio Dias" (mantém números, "BR" e algarismos romanos).
  function titulo(s) {
    const ws = String(s === null || s === undefined ? '' : s).trim().split(/\s+/).filter(Boolean)
    return ws.map((w, i) => {
      const W = w.toUpperCase()
      if (/\d/.test(W) || W === 'BR' || W === 'RS') return W
      if (W.length > 1 && /^X{0,3}(IX|IV|V?I{0,3})$/.test(W)) return W
      if (i > 0 && i < ws.length - 1 && PEQUENAS.has(W)) return w.toLowerCase()
      return w.toLowerCase().replace(/(^|[^a-zà-ÿ])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase())
    }).join(' ')
  }
  const MASCULINOS = new Set(['BECO', 'PASSEIO', 'CORREDOR', 'ACESSO', 'LOTEAMENTO', 'LARGO', 'PARQUE', 'PROLONGAMENTO', 'TRAVESSAO', 'LEITO', 'DESVIO', 'AGLOMERADO', 'CAMINHO'])
  const artigo = nome => MASCULINOS.has(norm(nome).split(' ')[0]) ? 'no' : 'na'
  const nomeEscola = n => (/^(ESC|COL|INST|CENT|NUCLEO|E\s|EMEF|EMEI)/.test(norm(n)) ? '' : 'Escola ') + titulo(n)

  function distancia(lat1, lon1, lat2, lon2) {
    const R = 6371000, k = Math.PI / 180
    const a = Math.sin((lat2 - lat1) * k / 2) ** 2 + Math.cos(lat1 * k) * Math.cos(lat2 * k) * Math.sin((lon2 - lon1) * k / 2) ** 2
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)))
  }
  function textoDistancia(m) {
    const r = Math.max(50, Math.round(m / 50) * 50)
    return r < 1000 ? 'cerca de ' + r + ' m' : 'cerca de ' + (m / 1000).toFixed(1).replace('.', ',') + ' km'
  }
  function dataCurta(v) {
    const d = new Date(v)
    if (v === null || v === undefined || v === '' || isNaN(d)) return ''
    try {
      const p = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d)
      const g = t => (p.find(x => x.type === t) || {}).value
      return g('day') + '/' + g('month') + ' ' + g('hour') + ':' + g('minute')
    } catch (e) {
      const z = n => String(n).padStart(2, '0')
      return z(d.getDate()) + '/' + z(d.getMonth() + 1) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes())
    }
  }

  let zonasMapa = null
  function zonas() {
    if (zonasMapa) return zonasMapa
    const m = new Map()
    try { for (const z of parent.eloBridge.geo.zones) m.set(z.code, z) } catch (e) { return m }
    zonasMapa = m
    return m
  }
  // Nome do bairro (zona) como o app mostra: "Porto · Centro".
  function bairro(code) {
    const z = code ? zonas().get(code) : null
    if (!z) return ''
    const n = z.name && z.name !== 'Vazio Urbano' ? z.name : ''
    return n && z.area && n !== z.area ? n + ' · ' + z.area : (n || z.area || '')
  }

  // ---------- estado do módulo ----------
  const S = {
    dados: { status: 'carregando', ruas: [], ms: 0 },   // carregando | ok | falhou
    cen: { status: 'carregando', escolas: [] },
    rua: null, apoio: null,
    modo: 'busca',            // busca | confirma | rua
    q: '', sel: null, res: [], total: 0, limite: LIMITE,
    candidato: null, avisoGps: '',
    app: null,
    foco: null, focoAnt: null, saiuEm: -1e9, focarDepois: null,
    assin: '', naoGravou: false, buscandoGps: false
  }

  // ---------- rua guardada ----------
  const CAMPOS = ['id', 'nome', 'code', 'n', 'p10', 'vari', 'dique', 'pctDique', 'alagou', 'lat', 'lon']
  function guardar() {
    if (!S.rua) { apagar(CHAVE); return }
    const rua = {}
    for (const c of CAMPOS) rua[c] = S.rua[c]
    S.naoGravou = !gravar(CHAVE, JSON.stringify({ v: 1, dados: pasta, rua, apoio: S.apoio }))
  }
  function restaurar() {
    try {
      const g = JSON.parse(ler(CHAVE) || 'null')
      if (!g || g.v !== 1 || (g.dados || '') !== pasta || !g.rua || typeof g.rua.nome !== 'string' || !g.rua.nome) return
      const r = g.rua
      S.rua = {
        id: r.id, nome: r.nome, code: typeof r.code === 'string' ? r.code : '', n: num(r.n) || 0,
        p10: num(r.p10), vari: num(r.vari), dique: r.dique === true, pctDique: num(r.pctDique),
        alagou: num(r.alagou), lat: num(r.lat), lon: num(r.lon)
      }
      const a = g.apoio
      if (a && typeof a === 'object') {
        S.apoio = {
          sug: a.sug && typeof a.sug.nome === 'string' && num(a.sug.d) !== null ? { nome: a.sug.nome, d: num(a.sug.d) } : null,
          baixa: typeof a.baixa === 'string' ? a.baixa : null
        }
      }
      S.modo = 'rua'
    } catch (e) { }
  }
  restaurar()

  // ---------- carga dos arquivos ----------
  const TIPOS = new Set(['RUA', 'AVENIDA', 'TRAVESSA', 'ESTRADA', 'PASSEIO', 'CORREDOR', 'RODOVIA', 'ENTRADA', 'PRACA', 'PASSAGEM', 'ALAMEDA', 'BECO', 'TRAVESSAO', 'LARGO', 'ACESSO'])
  function prepararRuas(j) {
    if (!j || !Array.isArray(j.colunas) || !Array.isArray(j.ruas)) throw new Error('formato de ruas.json não reconhecido')
    const ix = {}
    j.colunas.forEach((c, i) => { ix[c] = i })
    if (ix.nome === undefined) throw new Error('ruas.json sem a coluna "nome"')
    const g = (r, c) => Array.isArray(r) ? (ix[c] === undefined ? null : r[ix[c]]) : (r ? r[c] : null)
    const out = []
    for (const r of j.ruas) {
      const nome = String(g(r, 'nome') || '').trim()
      if (!nome) continue
      const chave = norm(nome), p = chave.split(' ')
      const d = g(r, 'atras_dique')
      out.push({
        id: g(r, 'id'), nome, code: String(g(r, 'code') || ''), n: num(g(r, 'n_domicilios')) || 0,
        p10: num(g(r, 'terreno_p10_m')), vari: num(g(r, 'variacao_m')),
        dique: d === 1 || d === true || d === '1', pctDique: num(g(r, 'pct_atras_dique')),
        alagou: num(g(r, 'alagou_2024_pct')), lat: num(g(r, 'lat')), lon: num(g(r, 'lon')),
        k: ' ' + chave, kb: ' ' + norm(bairro(String(g(r, 'code') || ''))), tipo: p[0], nucleo: TIPOS.has(p[0]) && p.length > 1 ? p.slice(1).join(' ') : chave
      })
    }
    return out
  }
  async function baixar(arquivo) {
    const r = await fetch(base + arquivo)
    if (!r.ok) throw new Error(arquivo + ': resposta ' + r.status)
    return r.json()
  }
  let carregando = false
  function carregar() {
    if (carregando) return
    carregando = true
    const t0 = agora()
    if (S.dados.status !== 'ok') S.dados.status = 'carregando'
    const a = baixar('ruas.json').then(j => {
      S.dados = { status: 'ok', ruas: prepararRuas(j), ms: Math.round(agora() - t0) }
      if (S.rua) {
        // Atualiza a rua guardada com os números mais novos do arquivo.
        const guardada = S.rua
        const nova = (guardada.id !== undefined && guardada.id !== null && S.dados.ruas.find(r => r.id === guardada.id && r.nome === guardada.nome)) ||
          S.dados.ruas.find(r => r.nome === guardada.nome && r.code === guardada.code)
        if (nova) S.rua = nova
      }
    }).catch(() => { if (S.dados.status !== 'ok') S.dados.status = 'falhou' }).then(pintar)
    const b = baixar('cenario.json').then(j => {
      const eq = j && Array.isArray(j.equipamentos) ? j.equipamentos : []
      S.cen = { status: 'ok', escolas: eq.filter(e => e && e.tipo === 'escola' && num(e.lat) !== null && num(e.lon) !== null),
        bairros: new Map((j && Array.isArray(j.bairros) ? j.bairros : []).map(b => [b.code, b])) }
    }).catch(() => { if (S.cen.status !== 'ok') S.cen.status = 'falhou' })
    Promise.all([a, b]).then(() => {
      carregando = false
      if (S.rua) { const ap = calcularApoio(S.rua); if (ap) S.apoio = ap; guardar() }
      pintar()
    })
  }

  // ---------- busca ----------
  const TIPO_DIGITADO = { RUA: 'RUA', R: 'RUA', AV: 'AVENIDA', AVENIDA: 'AVENIDA' }
  const UNIDADES = ['', 'UM', 'DOIS', 'TRES', 'QUATRO', 'CINCO', 'SEIS', 'SETE', 'OITO', 'NOVE', 'DEZ', 'ONZE', 'DOZE', 'TREZE', 'QUATORZE', 'QUINZE', 'DEZESSEIS', 'DEZESSETE', 'DEZOITO', 'DEZENOVE', 'VINTE']
  function porExtenso(t) {
    if (!/^\d{1,2}$/.test(t)) return null
    const n = Number(t)
    if (n >= 1 && n <= 20) return [UNIDADES[n]]
    if (n < 30) return ['VINTE', 'E', UNIDADES[n - 20]]
    if (n === 30) return ['TRINTA']
    if (n === 31) return ['TRINTA', 'E', 'UM']
    return null
  }
  // 1 = todas as palavras começam uma palavra do nome; 2 = alguma só aparece no meio;
  // 3 = alguma palavra é do nome do bairro (serve para separar ruas de mesmo nome); 0 = não casa.
  function casa(r, toks) {
    let nota = 1, noNome = 0
    for (const t of toks) {
      if (r.k.includes(' ' + t)) { noNome++; continue }
      if (t.length >= 3 && r.k.includes(t)) { noNome++; if (nota < 2) nota = 2; continue }
      if (t.length >= 2 && r.kb.includes(' ' + t)) { nota = 3; continue }
      return 0
    }
    return noNome ? nota : 0
  }
  function buscar(q, area) {
    let toks = norm(q).split(' ').filter(Boolean)
    let tipo = ''
    if (toks.length > 1 && TIPO_DIGITADO[toks[0]]) { tipo = TIPO_DIGITADO[toks[0]]; toks = toks.slice(1) }
    const frase = toks.join(' ')
    if (frase.length < 2 && !/\d/.test(frase)) return { curto: true, itens: [], total: 0 }
    let alt = null
    if (toks.some(t => porExtenso(t))) { alt = []; for (const t of toks) { const e = porExtenso(t); if (e) alt.push(...e); else alt.push(t) } }
    const achados = []
    for (const r of S.dados.ruas) {
      let nota = casa(r, toks)
      if (alt) { const n2 = casa(r, alt); if (n2 && (!nota || n2 < nota)) nota = n2 }
      if (!nota) continue
      if (nota === 1 && (r.nucleo.startsWith(frase) || (alt && r.nucleo.startsWith(alt.join(' '))))) nota = 0
      achados.push({ r, nota, zona: area && r.code === area ? 0 : 1, tp: tipo && r.tipo !== tipo ? 1 : 0 })
    }
    achados.sort((a, b) => a.zona - b.zona || a.nota - b.nota || a.tp - b.tp || (a.r.nome < b.r.nome ? -1 : a.r.nome > b.r.nome ? 1 : 0) || b.r.n - a.r.n)
    return { curto: false, itens: achados.slice(0, S.limite).map(x => x.r), total: achados.length }
  }
  function maisPerto(p) {
    const lat = num(p && p.lat), lon = num(p && p.lon)
    if (lat === null || lon === null) return null
    let m = null, md = Infinity
    for (const r of S.dados.ruas) {
      if (r.lat === null || r.lon === null) continue
      const d = distancia(lat, lon, r.lat, r.lon)
      if (d < md) { md = d; m = r }
    }
    return m && md <= RAIO_GPS ? { rua: m, d: md } : null
  }

  // ---------- ponto de apoio sugerido ----------
  const escolaAlta = e => e.cota === 'fora' && e.atras_dique !== true && num(e.terreno_m) !== null && num(e.terreno_m) >= ALTURA_APOIO
  const escolaBaixa = e => e.cota === '0-2' || e.cota === '2-4' || e.atras_dique === true || (num(e.terreno_m) !== null && num(e.terreno_m) < ALTURA_APOIO)
  function calcularApoio(rua) {
    if (S.cen.status !== 'ok' || !rua || rua.lat === null || rua.lon === null) return null
    let perto = null, sug = null
    for (const e of S.cen.escolas) {
      const d = distancia(rua.lat, rua.lon, num(e.lat), num(e.lon))
      if (!perto || d < perto.d) perto = { e, d }
      if (escolaAlta(e) && (!sug || d < sug.d)) sug = { e, d }
    }
    // Só avisa da escola baixa se ela estiver de fato mais perto que a sugerida.
    const baixa = perto && escolaBaixa(perto.e) && (!sug || perto.d < sug.d - 1) ? String(perto.e.nome || '') : null
    return { sug: sug ? { nome: String(sug.e.nome || ''), d: Math.round(sug.d) } : null, baixa: baixa || null }
  }

  // ---------- nível e conexão (só leitura de window.eloApi) ----------
  function lerNivel() {
    try {
      const api = window.eloApi
      if (!api || typeof api.estado !== 'function') return { chegou: false, nivel: null }
      const e = api.estado()
      if (!e) return { chegou: false, nivel: null }
      const n = e.nivel, v = n && typeof n === 'object' ? num(n.valor_m) : null
      if (v === null) return { chegou: true, nivel: null }
      return { chegou: true, nivel: { v, tipo: n.tipo === 'previsto' ? 'previsto' : n.tipo === 'observado' ? 'observado' : '', ref: typeof n.referencia === 'string' ? n.referencia : '', em: n.informado_em } }
    } catch (e) { return { chegou: false, nivel: null } }
  }
  function semConexao() {
    const fora = typeof navigator !== 'undefined' && navigator.onLine === false
    try {
      const api = window.eloApi
      if (api && typeof api.status === 'function') {
        const s = api.status() || {}
        if (s.online) return false
        return !!s.erro || fora   // antes da primeira tentativa (sem erro ainda) não afirma nada
      }
    } catch (e) { }
    return fora
  }
  const assinatura = () => JSON.stringify([lerNivel(), semConexao(), S.dados.status, S.cen.status, S.modo])

  // ---------- textos da situação ----------
  function situacao(r) {
    const { chegou, nivel } = lerNivel()
    const linhas = []
    let alerta = false
    const tipoTxt = nivel ? (nivel.tipo === 'previsto' ? 'Este nível é previsto: ainda não foi medido e pode mudar.' : nivel.tipo === 'observado' ? 'Este nível é observado: já foi medido.' : '') : ''
    const semNivel = chegou ? 'A Defesa Civil ainda não publicou o nível.' : 'O nível da Defesa Civil ainda não chegou a este aparelho.'
    const N = nivel ? metros(nivel.v) : ''
    // Nível informado há muito tempo não pode parecer atual.
    const tNivel = nivel ? Date.parse(nivel.em) : NaN
    const velho = Number.isFinite(tNivel) && Date.now() - tNivel > 6 * 3600e3 ? '<p><strong>Este nível foi informado há mais de 6 horas (' + esc(dataCurta(nivel.em)) + '). Pode estar desatualizado.</strong></p>' : ''

    if (r.p10 === null) {
      linhas.push('<p><strong>Não há medida de altura para esta rua.</strong></p>')
      if (r.dique) linhas.push('<p>Esta rua fica atrás do dique. Ela depende do dique: se ele falhar ou for ultrapassado, a água entra.</p>')
      linhas.push(nivel ? '<p>O nível informado pela Defesa Civil é ' + N + '. ' + tipoTxt + '</p>' : '<p>' + semNivel + '</p>')
      if (velho) linhas.push(velho)
    } else {
      const X = metros(r.p10)
      const alcanca = nivel ? arred1(nivel.v) >= arred1(r.p10) : false
      if (r.dique) {
        linhas.push('<p><strong>Esta rua fica atrás do dique.</strong> Os trechos mais baixos ficam a cerca de ' + X + '. Ela depende do dique: se ele falhar ou for ultrapassado, a água entra.</p>')
        if (nivel && alcanca) {
          alerta = true
          linhas.push('<p><strong class="mrForte">' + ic('warn', 18) + 'Atenção:</strong> o nível informado pela Defesa Civil (' + N + ') já alcança a altura dos trechos mais baixos desta rua. ' + tipoTxt + '</p>')
        } else if (nivel) linhas.push('<p>O nível informado pela Defesa Civil é ' + N + '. ' + tipoTxt + '</p>')
        else linhas.push('<p>' + semNivel + '</p>')
      } else if (nivel && alcanca) {
        alerta = true
        linhas.push('<p><strong class="mrForte">' + ic('warn', 18) + 'Atenção:</strong> <strong>O nível informado pela Defesa Civil (' + N + ') já alcança a altura dos trechos mais baixos desta rua (cerca de ' + X + ').</strong></p>')
        if (tipoTxt) linhas.push('<p>' + tipoTxt + '</p>')
      } else if (nivel) {
        linhas.push('<p>O nível informado pela Defesa Civil (' + N + ') está abaixo da altura dos trechos mais baixos desta rua (cerca de ' + X + '). Pode haver pontos ainda mais baixos, e isso pode mudar: acompanhe os alertas.</p>')
        if (tipoTxt) linhas.push('<p>' + tipoTxt + '</p>')
      } else {
        linhas.push('<p>Os trechos mais baixos desta rua ficam a cerca de ' + X + '. ' + semNivel + '</p>')
      }
      if (velho) linhas.push(velho)
      if (r.vari !== null && r.vari > 1) linhas.push('<p>A altura muda bastante ao longo desta rua; o seu trecho pode ser mais alto ou mais baixo.</p>')
    }
    if (!r.dique && r.pctDique !== null && r.pctDique > 0) linhas.push('<p>Parte dos endereços desta rua fica atrás do dique.</p>')
    if (r.alagou !== null && r.alagou > 0) linhas.push('<p>Em 2024, ' + pct(r.alagou) + ' dos endereços desta rua alagaram.</p>')
    return { alerta, linhas, nivel }
  }

  // ---------- HTML ----------
  function faixaExemplo() {
    return pasta ? '<p class="mrExemplo" role="note">DADOS DE EXEMPLO<small>' + (pasta === 'exemplo' ? 'Ruas e números inventados, só para teste.' : 'Pasta de teste: ' + esc(pasta) + '.') + '</small></p>' : ''
  }
  function htmlResultados() {
    if (S.dados.status !== 'ok') return ''
    if (!S.q.trim()) { S.res = []; S.total = 0; return '<p class="muted tight" role="status"></p>' }
    const area = S.app && S.app.area ? S.app.area : ''
    const b = buscar(S.q, area)
    S.res = b.itens; S.total = b.total
    if (b.curto) return '<p class="muted tight" role="status">Continue digitando o nome da rua.</p>'
    if (!b.total) return '<p class="tight" role="status">Nenhuma rua encontrada com esse nome. Confira a escrita ou digite só uma parte do nome.</p>'
    const conta = b.total > b.itens.length ? 'Mostrando ' + b.itens.length + ' de ' + b.total + ' ruas. Digite mais letras ou o nome do bairro.' : b.total === 1 ? '1 rua encontrada. Toque nela para escolher.' : b.total + ' ruas encontradas. Toque na sua.'
    return '<p class="muted tight" role="status">' + conta + '</p><ul class="mrLista" id="mrLista" aria-label="Ruas encontradas">' +
      b.itens.map((r, i) => '<li><button type="button" data-a="escolher" data-i="' + i + '" data-k="res-' + i + '"><strong>' + esc(titulo(r.nome)) + '</strong><small>' + esc(bairro(r.code) || 'Bairro não identificado') + '</small></button></li>').join('') + '</ul>' +
      (b.total > b.itens.length && S.limite < LIMITE_MAX ? '<div class="mrBotoes"><button type="button" class="second" data-a="mais" data-k="mais">Mostrar mais ruas</button></div>' : '')
  }
  function htmlFalha() {
    return '<p role="status"><strong>A lista de ruas ainda não foi baixada.</strong> Abra o app uma vez com internet.</p>' +
      '<div class="mrBotoes"><button type="button" class="second" data-a="tentar" data-k="tentar">Tentar de novo</button></div>'
  }
  function htmlBusca() {
    let h = ''
    if (S.dados.status === 'carregando') h += '<p class="muted" role="status">Carregando a lista de ruas…</p>'
    else if (S.dados.status === 'falhou') h += htmlFalha()
    else {
      const temGps = typeof navigator !== 'undefined' && !!navigator.geolocation
      h += '<div><label for="mrBusca">Digite o nome da sua rua</label>' +
        '<input id="mrBusca" data-k="busca" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" maxlength="80" aria-describedby="mrDica" aria-controls="mrRes" value="' + esc(S.q) + '">' +
        '<p id="mrDica" class="muted tight">Digite uma parte do nome. A rua e a sua posição ficam guardadas só neste aparelho.</p></div>' +
        (temGps ? '<div class="mrBotoes"><button type="button" class="second" data-a="gps" data-k="gps"' + (S.buscandoGps ? ' disabled' : '') + '>' + ic('gps', 18) + (S.buscandoGps ? 'Procurando a sua posição…' : 'Usar o GPS do aparelho') + '</button></div>' : '') +
        (S.avisoGps ? '<p id="mrAviso" class="tight" role="status">' + esc(S.avisoGps) + '</p>' : '') +
        '<div id="mrRes" class="mrRes">' + htmlResultados() + '</div>'
    }
    if (S.rua) h += '<div class="mrBotoes"><button type="button" class="second" data-a="voltar" data-k="voltar">Continuar com ' + esc(titulo(S.rua.nome)) + '</button></div>'
    return h
  }
  function htmlConfirma() {
    const c = S.candidato, r = c.rua, b = bairro(r.code)
    return '<p class="mrPergunta" id="mrPergunta" data-k="pergunta" tabindex="-1"><strong>Você está ' + artigo(r.nome) + ' ' + esc(titulo(r.nome)) + '?</strong></p>' +
      '<p class="muted tight">' + (b ? esc(b) + '. ' : '') + 'O meio desta rua fica a ' + textoDistancia(c.d) + ' da posição do aparelho.</p>' +
      '<div class="mrBotoes"><button type="button" class="primary" data-a="sim" data-k="sim">Sim, é esta rua</button>' +
      '<button type="button" class="second" data-a="nao" data-k="nao">Não, procurar pelo nome</button></div>'
  }
  function htmlRua() {
    const r = S.rua, s = situacao(r), b = bairro(r.code)
    const ap = S.apoio
    let apoio = ''
    if (ap && ap.sug) apoio += '<p><strong>Ponto de apoio sugerido (não é abrigo oficial):</strong> ' + esc(nomeEscola(ap.sug.nome)) + ', a ' + textoDistancia(ap.sug.d) + ' em linha reta do meio da rua.</p>'
    if (ap && ap.baixa) apoio += '<p>A escola mais próxima (' + esc(nomeEscola(ap.baixa)) + ') fica em área baixa.</p>'
    const rod = ['Alturas do terreno: levantamento de 2015. A comparação com o nível é aproximada (as referências de altura podem ser diferentes).']
    if (s.nivel) {
      const d = dataCurta(s.nivel.em)
      if (d) rod.push('Nível atualizado em ' + d + '.')
      if (s.nivel.ref) rod.push('Referência do nível: ' + esc(s.nivel.ref) + '.')
    }
    if (semConexao()) rod.push('<strong>Sem conexão: mostrando os últimos dados guardados.</strong>')
    if (S.naoGravou) rod.push('Este aparelho não deixou guardar a rua. Ela pode ser pedida de novo ao reabrir o app.')
    return '<div class="mrTopo"><div><p class="mrNome" id="mrNome" data-k="nome" tabindex="-1">' + esc(titulo(r.nome)) + '</p>' +
      '<p class="muted tight">' + esc(b || 'Pelotas') + '</p></div>' +
      '<button type="button" class="second" data-a="trocar" data-k="trocar">Trocar rua</button></div>' +
      '<div class="mrSit' + (s.alerta ? ' mrAlerta' : '') + '">' + s.linhas.join('') + '</div>' +
      '<div class="mrBloco"><h3>Para onde ir</h3>' +
      '<button type="button" class="primary" data-a="apoio" data-k="apoio">Ver locais de apoio' + ic('right', 16) + '</button>' + apoio + '</div>' +
      '<div class="mrBloco"><h3>Quem chamar</h3>' +
      '<button type="button" class="second" data-a="fones" data-k="fones">' + ic('call', 18) + 'Telefones de emergência</button></div>' +
      '<p class="muted mrRodape">' + rod.join('<br>') + '</p>'
  }
  function html() {
    if (S.modo === 'rua' && !S.rua) S.modo = 'busca'
    if (S.modo === 'confirma' && !S.candidato) S.modo = 'busca'
    const corpo = S.modo === 'rua' ? htmlRua() : S.modo === 'confirma' ? htmlConfirma() : htmlBusca()
    return '<section class="panel box stack mr" aria-labelledby="mrTitulo">' + faixaExemplo() +
      '<h2 id="mrTitulo">' + ic(S.modo === 'rua' ? 'home' : 'geo', 20) + (S.modo === 'rua' ? 'Minha rua' : 'Onde você está?') + '</h2>' + corpo + '</section>'
  }

  // ---------- estilo (uma vez, só dentro de #eloMinhaRua) ----------
  let comEstilo = false
  function estilo() {
    if (comEstilo || document.getElementById('eloMinhaRuaCss')) { comEstilo = true; return }
    const st = document.createElement('style')
    st.id = 'eloMinhaRuaCss'
    const p = '#eloMinhaRua'
    st.textContent = [
      p + '{margin-top:14px;min-width:0}',
      p + ':empty{display:none}',
      p + ' .mr{gap:14px;overflow-wrap:anywhere}',
      p + ' h2{display:flex;align-items:center;gap:8px}',
      p + ' h2 svg,' + p + ' button svg{flex:none}',
      p + ' label{margin-bottom:6px}',
      p + ' #mrDica{margin-top:6px}',
      p + ' .mrTopo{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-start;justify-content:space-between}',
      p + ' .mrTopo>div{min-width:0;flex:1 1 170px}',
      p + ' .mrNome{font-size:1.28em;font-weight:700;line-height:1.25;color:var(--ink)}',
      p + ' .mrNome:focus,' + p + ' .mrPergunta:focus{outline:none}',
      p + ' .mrPergunta{font-size:1.15em;line-height:1.3}',
      p + ' .mrSit{display:grid;gap:9px;padding:12px 14px;border-left:4px solid var(--p);background:var(--lilac);color:var(--ink);border-radius:6px;min-width:0}',
      p + ' .mrSit.mrAlerta{border-left-color:var(--rose);box-shadow:inset 0 0 0 1px var(--rose)}',
      p + ' .mrForte{color:var(--rose)}',
      p + ' .mrForte svg{vertical-align:-3px;margin-right:5px}',
      p + ' .mrBloco{display:grid;gap:9px;border-top:1px solid var(--line);padding-top:13px;min-width:0}',
      p + ' .mrBloco>button,' + p + ' .mrBotoes>button{width:100%}',
      p + ' .mrBotoes{display:grid;gap:8px;min-width:0}',
      p + ' .mrRes{display:grid;gap:8px;min-width:0}',
      p + ' .mrRes:empty{display:none}',
      p + ' .mrRes p:empty{display:none}',
      p + ' .mrLista{list-style:none;margin:0;padding:0;display:grid;gap:6px}',
      p + ' .mrLista button{display:block;width:100%;text-align:left;padding:10px 12px;border:1px solid var(--line);border-radius:8px;min-height:50px;background:transparent;color:var(--ink)}',
      p + ' .mrLista button:hover,' + p + ' .mrLista button:focus-visible{background:var(--lilac);border-color:var(--p)}',
      p + ' .mrLista strong{display:block;color:var(--p);font-weight:650}',
      p + ' .mrLista small{display:block;color:var(--muted)}',
      p + ' .mrExemplo{border:2px dashed var(--rose);color:var(--rose);font-weight:800;text-align:center;padding:8px 10px;border-radius:6px;letter-spacing:.05em}',
      p + ' .mrExemplo small{display:block;font-weight:500;letter-spacing:0;color:var(--rose)}',
      p + ' .mrRodape{border-top:1px solid var(--line);padding-top:11px;font-size:.8em;line-height:1.45}'
    ].join('\n')
    document.head.appendChild(st)
    comEstilo = true
  }

  // ---------- pintura ----------
  function pintar() {
    const c = document.getElementById('eloMinhaRua')
    if (!c) { S.foco = null; S.focarDepois = null; return }
    estilo()
    const novo = !c.firstChild
    if (!c._mrLigado) { c._mrLigado = true; ligar(c) }
    // Decide para onde o foco volta depois de redesenhar.
    let alvo = S.focarDepois
    S.focarDepois = null
    if (!alvo) {
      const a = document.activeElement
      if (a && c.contains(a)) alvo = a.getAttribute('data-k')
      else if (novo && (!a || a === document.body)) alvo = S.foco || (agora() - S.saiuEm < 150 ? S.focoAnt : null)
    }
    c.innerHTML = html()
    S.assin = assinatura()
    if (alvo) {
      const el = c.querySelector('[data-k="' + alvo + '"]')
      if (el) {
        try { el.focus({ preventScroll: true }) } catch (e) { el.focus() }
        if (el.id === 'mrBusca' && S.sel) { try { el.setSelectionRange(S.sel[0], S.sel[1]) } catch (e) { } }
        S.foco = alvo
      }
    }
  }
  // Chamado quando a sincronização avisa: não mexe no que o morador está digitando.
  function aoSincronizar() {
    let online = false
    try { online = !!(window.eloApi.status() || {}).online } catch (e) { }
    if (online && (S.dados.status === 'falhou' || S.cen.status === 'falhou')) carregar()
    const c = document.getElementById('eloMinhaRua')
    if (!c || !c.firstChild) return
    if (S.modo !== 'rua') return
    if (assinatura() === S.assin) return
    pintar()
  }

  function atualizarResultados() {
    const c = document.getElementById('eloMinhaRua'), box = c && c.querySelector('#mrRes')
    if (box) box.innerHTML = htmlResultados()
  }
  function escolher(r) {
    S.rua = r
    S.apoio = calcularApoio(r)
    S.modo = 'rua'; S.q = ''; S.sel = null; S.res = []; S.limite = LIMITE; S.candidato = null; S.avisoGps = ''
    guardar()
    S.focarDepois = 'nome'
    try {
      if (r.code && r.lat !== null && r.lon !== null && window.eloApp && typeof window.eloApp.setLoc === 'function') {
        window.eloApp.setLoc(r.code, { manual: true, street: true, lat: +r.lat.toFixed(6), lon: +r.lon.toFixed(6),
          x: (r.lon + 52.477) * 4340, y: (-31.635 - r.lat) * 5100, at: Date.now(), accuracy: 0 })
      }
    } catch (e) { }
    pintar()
  }
  function acao(a, b) {
    if (a === 'escolher') { const r = S.res[Number(b.getAttribute('data-i'))]; if (r) escolher(r); return }
    if (a === 'mais') {
      const antes = S.res.length
      S.limite = Math.min(LIMITE_MAX, S.limite + LIMITE)
      atualizarResultados()
      const c = document.getElementById('eloMinhaRua'), prox = c && c.querySelector('[data-k="res-' + antes + '"]')
      if (prox) prox.focus()
      return
    }
    if (a === 'trocar') { S.modo = 'busca'; S.q = ''; S.sel = null; S.limite = LIMITE; S.avisoGps = ''; S.focarDepois = 'busca'; pintar(); return }
    if (a === 'voltar') { S.modo = 'rua'; S.q = ''; S.focarDepois = 'trocar'; pintar(); return }
    if (a === 'tentar') { S.dados.status = 'carregando'; pintar(); carregar(); return }
    if (a === 'gps') {
      if (S.buscandoGps || S.dados.status !== 'ok' || !navigator.geolocation) return
      S.buscandoGps = true; S.avisoGps = ''; pintar()
      const fim = (aviso, m) => {
        S.buscandoGps = false
        if (m) { S.candidato = m; S.modo = 'confirma'; S.avisoGps = ''; S.focarDepois = 'pergunta' }
        else { S.avisoGps = aviso; S.focarDepois = 'busca' }
        pintar()
      }
      navigator.geolocation.getCurrentPosition(
        pos => {
          const m = maisPerto({ lat: pos.coords.latitude, lon: pos.coords.longitude })
          fim('Não achamos uma rua a menos de ' + RAIO_GPS + ' m da posição do aparelho. Digite o nome da rua.', m)
        },
        () => fim('Não foi possível obter a posição do aparelho. Digite o nome da rua.', null),
        { timeout: 12000, maximumAge: 60000, enableHighAccuracy: true })
      return
    }
    if (a === 'sim') { if (S.candidato) escolher(S.candidato.rua); return }
    if (a === 'nao') { S.candidato = null; S.modo = 'busca'; S.focarDepois = 'busca'; pintar(); return }
    if (a === 'apoio' || a === 'fones') {
      S.foco = null; S.focoAnt = null
      try { window.eloApp.go(a === 'apoio' ? 4 : 3) } catch (e) { }
    }
  }
  function ligar(c) {
    c.addEventListener('click', ev => {
      const b = ev.target && ev.target.closest ? ev.target.closest('[data-a]') : null
      if (b && c.contains(b)) acao(b.getAttribute('data-a'), b)
    })
    c.addEventListener('input', ev => {
      const t = ev.target
      if (!t || t.id !== 'mrBusca') return
      S.q = t.value; S.sel = [t.selectionStart, t.selectionEnd]; S.limite = LIMITE
      if (S.avisoGps) { S.avisoGps = ''; const av = c.querySelector('#mrAviso'); if (av) av.remove() }
      atualizarResultados()   // a lista inteira é varrida em menos de 1 ms; não precisa esperar
    })
    c.addEventListener('keyup', ev => { const t = ev.target; if (t && t.id === 'mrBusca') S.sel = [t.selectionStart, t.selectionEnd] })
    c.addEventListener('keydown', ev => {
      const t = ev.target
      if (!t) return
      const itens = () => Array.from(c.querySelectorAll('.mrLista button'))
      if (t.id === 'mrBusca') {
        if (ev.key === 'ArrowDown' || ev.key === 'Enter') {
          const l = itens()
          if (l.length) { ev.preventDefault(); l[0].focus() }
        }
        return
      }
      if (t.closest && t.closest('.mrLista')) {
        const l = itens(), i = l.indexOf(t.closest('button'))
        const busca = c.querySelector('#mrBusca')
        if (ev.key === 'ArrowDown' && i < l.length - 1) { ev.preventDefault(); l[i + 1].focus() }
        else if (ev.key === 'ArrowUp') { ev.preventDefault(); if (i > 0) l[i - 1].focus(); else if (busca) busca.focus() }
        else if (ev.key === 'Escape' && busca) { ev.preventDefault(); busca.focus() }
      }
    })
    c.addEventListener('focusin', ev => { const k = ev.target && ev.target.getAttribute ? ev.target.getAttribute('data-k') : null; S.foco = k || null })
    c.addEventListener('focusout', ev => {
      if (ev.relatedTarget && c.contains(ev.relatedTarget)) return
      S.focoAnt = ev.relatedTarget ? null : S.foco
      S.saiuEm = agora(); S.foco = null
    })
  }

  // ---------- ligação com o app ----------
  function numerosDoMapa(st) {
    const alvo = document.getElementById('eloHist')
    if (!alvo) return
    const z = st.focus ? zonas().get(st.focus) : null
    const b = st.focus && S.cen.bairros ? S.cen.bairros.get(st.focus) : null
    if (!z) { alvo.textContent = 'Toque num bairro para ver quantos domicílios alagaram em 2024.'; return }
    const nome = bairro(st.focus) || 'Este bairro'
    if (!b || !num(b.domicilios_total)) { alvo.textContent = nome + ': sem dados de domicílios.'; return }
    const n = num(b.alagou_2024) || 0, t = num(b.domicilios_total)
    alvo.textContent = n ? nome + ': ' + n.toLocaleString('pt-BR') + ' de ' + t.toLocaleString('pt-BR') + ' domicílios alagaram em 2024 (' + pct(100 * n / t) + ').'
      : nome + ': nenhum domicílio da lista oficial de alagados de 2024.'
  }
  ext.afterRender.push(function (st) {
    S.app = st || null
    if (!st || st.isManager) return
    if (st.page === 1) numerosDoMapa(st)
    pintar()
  })
  try { if (window.eloApi && typeof window.eloApi.onChange === 'function') window.eloApi.onChange(aoSincronizar) } catch (e) { }
  window.addEventListener('online', () => { if (S.dados.status === 'falhou' || S.cen.status === 'falhou') carregar() })

  // Para testes e para outros módulos: só leitura.
  window.eloMinhaRua = {
    info: () => ({ pasta, dados: S.dados.status, ruas: S.dados.ruas.length, cargaMs: S.dados.ms, cenario: S.cen.status, escolas: S.cen.escolas.length, modo: S.modo, rua: S.rua ? S.rua.nome : null, code: S.rua ? S.rua.code : null, apoio: S.apoio }),
    repintar: pintar
  }

  carregar()
})()
