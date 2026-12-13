// historico.js: camada "Histórico de alagamentos" da aba Mapa do morador (Elo).
// Lê dados/historico_alagamentos.json (eventos com data, bairros e fonte) e pinta no mapa os
// bairros que alagaram no período escolhido. As fontes de cada evento ficam no arquivo de dados.
// Quanto mais eventos no período, mais forte o azul. Região citada sem bairro exato fica listrada.
// O app nunca diz que um lugar está seguro: bairro sem cor só quer dizer "sem registro aqui".
(function () {
  'use strict'

  const DESDE = '2024-01-01'
  const ARQUIVO = 'dados/historico_alagamentos.json'
  const CHAVE = 'elo-hist-periodo'
  const PERIODO_PADRAO = 'tudo'
  const NIVEL_MAX = 3          // 3 ou mais eventos no período: azul mais forte
  const ESPERA_MS = 30000      // intervalo mínimo entre tentativas automáticas depois de uma falha
  const PERIODOS = Object.freeze([
    { id: '1m', meses: 1, rotulo: 'Último mês' },
    { id: '6m', meses: 6, rotulo: 'Últimos 6 meses' },
    { id: '1a', meses: 12, rotulo: 'Último ano' },
    { id: '2a', meses: 24, rotulo: 'Últimos 2 anos' },
    { id: 'tudo', meses: null, rotulo: 'Desde 2024' },
  ])
  const REGIOES = { AR: 'Areal', BA: 'Barragem', CE: 'Centro', FR: 'Fragata', LA: 'Laranjal', SG: 'São Gonçalo', TV: 'Três Vendas' }
  const DATA_RE = /^(\d{4})-(\d{2})-(\d{2})$/
  const URL_RE = /^https:\/\/[^\s"'<>]+$/

  // ---------- lógica (sem DOM; testada em server/test/historico.test.js) ----------
  const doisDig = n => String(n).padStart(2, '0')
  const paraTexto = (a, m, d) => a + '-' + doisDig(m) + '-' + doisDig(d)

  function dataValida(s) {
    const m = typeof s === 'string' ? DATA_RE.exec(s) : null
    if (!m) return false
    const a = +m[1], mes = +m[2], d = +m[3]
    const dt = new Date(Date.UTC(a, mes - 1, d))
    return dt.getUTCFullYear() === a && dt.getUTCMonth() === mes - 1 && dt.getUTCDate() === d
  }

  function hojeEmPelotas(ms = Date.now()) {
    // en-CA formata como AAAA-MM-DD
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms))
  }

  function inicioPeriodo(hoje, id, desde = DESDE) {
    const p = PERIODOS.find(x => x.id === id)
    if (!p) throw new Error('período desconhecido: ' + id)
    if (p.meses === null) return desde
    if (!dataValida(hoje)) throw new Error('data inválida: ' + hoje)
    const [a, m, d] = hoje.split('-').map(Number)
    const total = a * 12 + (m - 1) - p.meses
    const na = Math.floor(total / 12), nm = total % 12
    const fimDoMes = new Date(Date.UTC(na, nm + 1, 0)).getUTCDate()
    const r = paraTexto(na, nm + 1, Math.min(d, fimDoMes))
    return r < desde ? desde : r
  }

  // Eventos que tocam o intervalo [de, ate], do mais novo para o mais velho. Não muda a lista recebida.
  function noPeriodo(eventos, de, ate) {
    return eventos.filter(e => e.fim >= de && e.inicio <= ate)
      .sort((x, y) => y.inicio.localeCompare(x.inicio) || y.fim.localeCompare(x.fim))
  }

  function contar(eventos) {
    const zonas = {}, regioes = {}
    for (const e of eventos) {
      for (const c of new Set(e.zonas)) zonas[c] = (zonas[c] || 0) + 1
      for (const r of new Set(e.regioes)) regioes[r] = (regioes[r] || 0) + 1
    }
    return { zonas, regioes }
  }

  const regiaoDe = code => String(code).split('.')[0]
  const tocaZona = (e, code) => e.zonas.includes(code) || e.regioes.includes(regiaoDe(code))

  // Lista de problemas da base; vazia quando está tudo certo. Cada mensagem começa com "<id>:".
  function validar(base, codigos, macros) {
    const erros = []
    if (!base || !Array.isArray(base.eventos)) return ['base: falta a lista "eventos"']
    if (!dataValida(base.atualizado_em)) erros.push('base: data de atualização ("atualizado_em") ausente ou inválida')
    const vistos = new Set()
    base.eventos.forEach((e, i) => {
      const id = e && typeof e.id === 'string' && e.id ? e.id : '#' + i
      const erro = msg => erros.push(id + ': ' + msg)
      if (!e || typeof e !== 'object') { erro('evento inválido'); return }
      if (vistos.has(id)) erro('id repetido')
      vistos.add(id)
      if (!dataValida(e.inicio) || !dataValida(e.fim)) erro('data inválida (use AAAA-MM-DD)')
      else {
        if (e.inicio > e.fim) erro('início depois do fim')
        if (e.inicio < DESDE) erro('antes de ' + DESDE)
      }
      if (typeof e.titulo !== 'string' || !e.titulo.trim()) erro('falta título')
      for (const campo of ['zonas', 'regioes', 'citados_sem_mapa', 'ruas']) {
        if (!Array.isArray(e[campo])) erro('"' + campo + '" tem que ser uma lista')
      }
      if (Array.isArray(e.zonas)) for (const c of e.zonas) if (!codigos.has(c)) erro('bairro fora do mapa: ' + c)
      if (Array.isArray(e.regioes)) for (const r of e.regioes) if (!macros.has(r)) erro('região desconhecida: ' + r)
      if (!Array.isArray(e.fontes) || !e.fontes.length) erro('sem fonte')
      else for (const f of e.fontes) {
        if (!f || typeof f.nome !== 'string' || !f.nome.trim()) erro('fonte sem nome')
        if (f && f.url !== null && f.url !== undefined && !URL_RE.test(f.url)) erro('link de fonte inválido')
      }
    })
    return erros
  }

  const api = { PERIODOS, DESDE, dataValida, hojeEmPelotas, inicioPeriodo, noPeriodo, contar, tocaZona, validar }
  window.eloHistorico = api
  if (typeof document === 'undefined') return   // testes: só a lógica

  // ---------- tela ----------
  const ext = window.eloExt = window.eloExt || { afterRender: [] }
  if (!Array.isArray(ext.afterRender)) ext.afterRender = []

  const ler = k => { try { return localStorage.getItem(k) } catch (e) { return null } }
  const gravar = (k, v) => { try { localStorage.setItem(k, v) } catch (e) { } }
  const MAPA_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => MAPA_ESC[c])
  const dataBr = s => { const [a, m, d] = s.split('-'); return d + '/' + m + '/' + a }
  const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios)

  const S = {
    status: 'nada',          // nada | carregando | ok | falhou
    base: null,
    eventos: [],
    periodo: PERIODOS.some(p => p.id === ler(CHAVE)) ? ler(CHAVE) : PERIODO_PADRAO,
    st: null,
    ignorados: 0,            // eventos da base recusados pela validação (mostrado na tela)
    tentouEm: 0,             // hora da última tentativa de carregar (para não repetir a cada render)
    ativo: null,             // opção destacada no seletor aberto (teclado)
  }

  function geo() {
    try { if (window.eloApp && window.eloApp.geo) return window.eloApp.geo } catch (e) { }
    try { return window.parent.eloBridge.geo } catch (e) { return null }
  }
  function zonasDoMapa() {
    const g = geo()
    return g && Array.isArray(g.zones) ? g.zones : []
  }

  async function carregar() {
    S.status = 'carregando'
    S.tentouEm = Date.now()
    try {
      // Sem os bairros do mapa, todo evento seria recusado e a tela diria "nenhum alagamento": é falha, não ausência.
      const zs = zonasDoMapa()
      if (!zs.length) throw new Error('o mapa não informou os bairros')
      const r = await fetch(ARQUIVO, { cache: 'no-cache' })
      if (!r.ok) throw new Error('HTTP ' + r.status)
      const base = await r.json()
      const codigos = new Set(zs.map(z => z.code)), macros = new Set(zs.map(z => regiaoDe(z.code)))
      const erros = validar(base, codigos, macros)
      if (erros.length) console.warn('histórico de alagamentos: problemas na base', erros)
      if (!Array.isArray(base.eventos)) throw new Error('base sem lista de eventos')
      const ruins = new Set(erros.filter(m => !m.startsWith('base:')).map(m => m.split(':')[0]))
      const recusado = (e, i) => !e || typeof e !== 'object' || ruins.has(e.id) || ruins.has('#' + i)
      S.base = base
      S.eventos = base.eventos.filter((e, i) => !recusado(e, i))
      S.ignorados = base.eventos.length - S.eventos.length
      S.status = 'ok'
    } catch (e) {
      console.error('histórico de alagamentos:', e)
      S.status = 'falhou'
    }
    pintar()
  }

  function camadaSvg(c) {
    const solidas = [], listradas = []
    for (const z of zonasDoMapa()) {
      const n = c.zonas[z.code] || 0
      if (n) solidas.push('<path class="histZona n' + Math.min(n, NIVEL_MAX) + '" d="' + esc(z.shape) + '"/>')
      else if (c.regioes[regiaoDe(z.code)]) listradas.push('<path class="histRegiao" d="' + esc(z.shape) + '"/>')
    }
    return listradas.join('') + solidas.join('')
  }

  // Seletor de período: botão + lista própria (o <select> nativo fica sem graça no computador).
  // Padrão "listbox" do WAI-ARIA: setas, Home/End, Enter/Espaço escolhem, Esc fecha.
  const SETA = '<svg class="histSelSeta" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  const CERTO = '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  const qtd = n => plural(n, 'registro', 'registros')

  function seletorHtml(contagens) {
    const atual = PERIODOS.find(p => p.id === S.periodo)
    const opcao = p => '<li role="option" id="eloHistOp-' + p.id + '" data-hp="' + p.id + '" aria-selected="' + (p.id === S.periodo) + '">' +
      '<span class="histSelMarca">' + (p.id === S.periodo ? CERTO : '') + '</span>' +
      '<span class="histSelTexto">' + p.rotulo + '</span><small>' + qtd(contagens[p.id]) + '</small></li>'
    return '<div class="histSel">' +
      '<span class="histSelRotulo" id="eloHistRot">Período do histórico</span>' +
      '<button type="button" id="eloHistBotao" class="histSelBotao" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="eloHistRot eloHistBotao">' +
      '<span class="histSelTexto">' + atual.rotulo + '</span><small>' + qtd(contagens[atual.id]) + '</small>' + SETA + '</button>' +
      '<ul id="eloHistLista" class="histSelLista" role="listbox" tabindex="-1" aria-labelledby="eloHistRot" hidden>' +
      PERIODOS.map(opcao).join('') + '</ul></div>'
  }

  function painelHtml(st) {
    if (S.status === 'falhou') {
      return '<p class="tight" role="status">Não foi possível carregar o histórico de alagamentos. Isso não quer dizer que não houve alagamento.</p>' +
        '<button type="button" class="second" data-hr="1">Tentar de novo</button>'
    }
    if (S.status !== 'ok') return '<p class="tight muted">Carregando o histórico de alagamentos…</p>'
    const hoje = hojeEmPelotas()
    const de = inicioPeriodo(hoje, S.periodo, desdeDaBase())
    const lista = noPeriodo(S.eventos, de, hoje)
    const nomes = new Map(zonasDoMapa().map(z => [z.code, z.name]))
    const desdeTxt = S.periodo === 'tudo' ? 'desde ' + dataBr(de) : 'de ' + dataBr(de) + ' até hoje'
    const contagens = {}
    for (const p of PERIODOS) contagens[p.id] = noPeriodo(S.eventos, inicioPeriodo(hoje, p.id, desdeDaBase()), hoje).length
    let foco = ''
    const z = st.focus ? nomes.get(st.focus) : null
    if (z) {
      const doBairro = lista.filter(e => tocaZona(e, st.focus))
      const soRegiao = doBairro.filter(e => !e.zonas.includes(st.focus)).length
      foco = '<p class="histTexto"><strong>' + esc(z) + '</strong>: ' + qtd(doBairro.length) + ' no período' +
        (soRegiao ? ' (' + soRegiao + ' só pela região ' + esc(REGIOES[regiaoDe(st.focus)] || '') + ', sem citar o bairro).' : '.') + '</p>'
    }
    const resumo = lista.length
      ? plural(lista.length, 'alagamento registrado', 'alagamentos registrados') + ' ' + desdeTxt + '.'
      : 'Nenhum alagamento registrado nas fontes consultadas ' + desdeTxt + '.'
    const pintado = lista.some(e => e.zonas.length || e.regioes.length)
    const ignorados = S.ignorados
      ? '<p class="histTexto"><strong>Atenção:</strong> ' + (S.ignorados === 1 ? '1 registro da base não pôde ser mostrado' : S.ignorados + ' registros da base não puderam ser mostrados') +
        ' por erro nos dados. O mapa pode estar incompleto.</p>'
      : ''
    const atualizado = dataValida(S.base.atualizado_em) ? ' Atualizado em ' + dataBr(S.base.atualizado_em) + '.' : ' Data de atualização indisponível.'
    return seletorHtml(contagens) +
      '<p class="histTexto" role="status">' + resumo + '</p>' + ignorados + foco +
      (pintado ? '<div class="histLegenda"><span class="n1">1 registro</span><span class="n2">2</span><span class="n3">3 ou mais</span><span class="reg">Região citada, sem bairro exato</span></div>' : '') +
      '<p class="tight muted">' + esc(S.base.aviso || '') + atualizado + '</p>'
  }

  // Início do histórico: o "desde" da base, se for uma data válida; senão 2024-01-01. Mesmo valor para mapa e lista.
  const desdeDaBase = () => (S.base && dataValida(S.base.desde) ? S.base.desde : DESDE)

  function pintar(focarPeriodo) {
    const st = S.st
    if (!st || st.isManager || st.page !== 1) return
    const painel = document.getElementById('eloHist')
    if (!painel) return
    painel.innerHTML = painelHtml(st)
    const camada = document.getElementById('eloHistLayer')
    if (camada) {
      if (S.status !== 'ok') { camada.innerHTML = ''; return }
      const hoje = hojeEmPelotas()
      camada.innerHTML = camadaSvg(contar(noPeriodo(S.eventos, inicioPeriodo(hoje, S.periodo, desdeDaBase()), hoje)))
    }
    // o painel é redesenhado: devolve o foco ao seletor para quem usa teclado
    if (focarPeriodo) { const b = el('eloHistBotao'); if (b) b.focus() }
  }

  const el = id => document.getElementById(id)
  const aberto = () => { const l = el('eloHistLista'); return !!l && !l.hidden }

  function marcarAtivo(id) {
    S.ativo = id
    const lista = el('eloHistLista')
    if (!lista) return
    for (const li of lista.querySelectorAll('[role="option"]')) li.classList.toggle('ativo', li.getAttribute('data-hp') === id)
    lista.setAttribute('aria-activedescendant', 'eloHistOp-' + id)
  }
  function abrir() {
    const lista = el('eloHistLista'), botao = el('eloHistBotao')
    if (!lista || !botao) return
    lista.hidden = false
    botao.setAttribute('aria-expanded', 'true')
    marcarAtivo(S.periodo)
    lista.focus()
  }
  function fechar(focarBotao) {
    const lista = el('eloHistLista'), botao = el('eloHistBotao')
    if (!lista || !botao) return
    lista.hidden = true
    botao.setAttribute('aria-expanded', 'false')
    if (focarBotao) botao.focus()
  }
  function escolher(id) {
    if (!PERIODOS.some(p => p.id === id)) return
    if (id === S.periodo) { fechar(true); return }
    S.periodo = id
    gravar(CHAVE, id)
    pintar(true)
  }

  document.addEventListener('click', ev => {
    const alvo = ev.target && ev.target.closest ? ev.target : null
    if (!alvo) return
    if (alvo.closest('[data-hr]')) { if (S.status !== 'carregando') carregar(); return }
    if (alvo.closest('#eloHistBotao')) { if (aberto()) fechar(true); else abrir(); return }
    const op = alvo.closest('#eloHistLista [data-hp]')
    if (op) { escolher(op.getAttribute('data-hp')); return }
    if (aberto() && !alvo.closest('.histSel')) fechar(false)   // toque fora fecha
  })
  document.addEventListener('keydown', ev => {
    const t = ev.target
    if (!t || !t.id) return
    if (t.id === 'eloHistBotao' && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) { ev.preventDefault(); abrir(); return }
    if (t.id !== 'eloHistLista') return
    const ids = PERIODOS.map(p => p.id), i = Math.max(ids.indexOf(S.ativo), 0)
    const mover = j => { ev.preventDefault(); marcarAtivo(ids[j]) }
    if (ev.key === 'ArrowDown') mover(Math.min(i + 1, ids.length - 1))
    else if (ev.key === 'ArrowUp') mover(Math.max(i - 1, 0))
    else if (ev.key === 'Home') mover(0)
    else if (ev.key === 'End') mover(ids.length - 1)
    else if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); escolher(S.ativo) }
    else if (ev.key === 'Escape') { ev.preventDefault(); fechar(true) }
    else if (ev.key === 'Tab') fechar(false)
  })

  ext.afterRender.push(function (st) {
    S.st = st || null
    if (!st || st.isManager || st.page !== 1) return
    // O app re-renderiza a cada poucos segundos: depois de uma falha, só tenta sozinho de novo após ESPERA_MS.
    if (S.status === 'nada' || (S.status === 'falhou' && Date.now() - S.tentouEm >= ESPERA_MS)) carregar()
    pintar()
  })

  api.info = () => ({ status: S.status, periodo: S.periodo, eventos: S.eventos.length, ignorados: S.ignorados })
})()
