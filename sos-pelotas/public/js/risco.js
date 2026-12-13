// risco.js: risco de alagamento agora, por bairro, para o mapa do cidadão.
// O código cruza três coisas, sem IA:
//  1. o nível do canal em vigor para o bairro: o previsto num alerta de inundação vigente que cobre o bairro;
//     sem nível no alerta, o pico provisório da FURG desde o início dele; sem alerta, o maior nível medido
//     pela FURG nas últimas 24 horas (ou a leitura de agora);
//  2. a altura do terreno das casas do bairro, fora e atrás do dique (dados/cenario.json);
//  3. o histórico: domicílios alagados em 2024 e os registros de alagamento por bairro (do Diogo).
// Escala: risco alto agora > risco se o dique falhar > já alagou antes > sem histórico de alagamento.
// Na tela, sem o toggle "Histórico de alagamentos", o mapa e o cartão mostram só o risco de agora (alto, dique ou
// "nível de agora não chega às casas"). O histórico (cheia de 2024 e registros) só aparece com o toggle ligado; aí o
// mapa pinta o histórico do Diogo e o risco de agora vira um contorno colorido por cima, para os dois aparecerem juntos.
// Vendaval: o terreno não diz por onde o vento passa (a faixa destruída pode ter 500 m de largura). Com alerta de
// vendaval vigente, o mapa pinta toda a área do aviso pela gravidade e não aponta bairro "seguro". Se houver alerta de
// inundação e de vendaval ao mesmo tempo, o mapa mostra o mais recente e o cartão deixa trocar.
(function () {
  'use strict'

  const G = typeof window !== 'undefined' ? window : globalThis
  const CHAVE_ALERTAS = 'seg-pelotas-boletins-6'
  const ESCALA = [
    { id: 'alto', rotulo: 'Risco alto agora', cor: '#c82b50' },
    { id: 'dique', rotulo: 'Risco se o dique falhar', cor: '#f59f50' },
    { id: 'hist', rotulo: 'Já alagou antes', cor: '#f7dc8a' },
    { id: 'nada', rotulo: 'Sem histórico de alagamento', cor: '#fffeff' },
  ]
  const ESCALA_V = [
    { id: 'v0', sev: 0, rotulo: 'Vendaval · gravidade não informada', cor: '#f2d64b' },
    { id: 'v1', sev: 1, rotulo: 'Vendaval · gravidade moderada', cor: '#f2d64b' },
    { id: 'v2', sev: 2, rotulo: 'Vendaval · gravidade severa', cor: '#f08a3c' },
    { id: 'v3', sev: 3, rotulo: 'Vendaval · gravidade extrema', cor: '#c82b50' },
    { id: 'vfora', sev: -1, rotulo: 'Fora da área do aviso', cor: '#fffeff' },
  ]

  // ---------- cálculo (sem DOM; testado em server/test/risco.test.js) ----------
  const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  const macro = code => String(code || '').split('.')[0]
  const validade = v => Date.parse(String(v || '') + '-03:00')
  const vigente = (a, agora) => a && !a.closed && validade(a.until) > agora
  const cobre = (a, code) => a.code === 'all' || (!!code && (a.code === macro(code) || a.code === code))
  const ultima = a => (Array.isArray(a && a.versions) ? a.versions[a.versions.length - 1] : null) || {}

  /** Mesmo critério do servidor (impacto.js): nível mais próximo da tabela; -1 abaixo do terreno mais baixo. */
  function indice(niveis, v) {
    if (!Array.isArray(niveis) || !niveis.length || v === null) return null
    if (v < niveis[0] - 0.05) return -1
    let i = 0
    for (let k = 1; k < niveis.length; k++) if (Math.abs(niveis[k] - v) < Math.abs(niveis[i] - v) - 1e-9) i = k
    return i
  }

  /**
   * Nível do canal em vigor para um bairro. Devolve { valor_m, origem, alerta_id?, quando? } ou null.
   * origem: 'alerta' (previsto pela Defesa Civil), 'furg_pico' (pico provisório desde o início do alerta),
   * 'furg_24h' (maior nível medido nas últimas 24 horas) ou 'furg' (leitura de agora).
   */
  // Leitura da FURG só vale como "agora" se o servidor a leu há pouco (lido_em). Com o celular semanas sem conexão,
  // a última leitura guardada é velha: o mapa não pode usá-la para dizer que a água não chega às casas.
  const RECENTE_MS = 6 * 3600000
  /** Instante (ms) em que o servidor leu a FURG, se a leitura guardada for velha demais; null se recente ou sem leitura. */
  function leituraAntiga(aoVivo, agora = Date.now()) {
    const f = aoVivo && aoVivo.furg
    if (!f) return null
    const t = Date.parse(f.lido_em || '')
    return Number.isFinite(t) && agora - t <= RECENTE_MS ? null : (Number.isFinite(t) ? t : 0)
  }

  function nivelPara(code, { alertas = [], picos = {}, aoVivo = null, agora = Date.now() } = {}) {
    let melhor = null
    for (const a of alertas) {
      if (!vigente(a, agora) || a.kind !== 0 || !cobre(a, code)) continue
      const v = ultima(a), lv = num(v.level_m)
      let n = null
      if (lv !== null) n = a.fonteNivel ? { valor_m: lv, origem: 'caso', texto: a.fonteNivel, alerta_id: a.id, quando: v.time || '' } : { valor_m: lv, origem: 'alerta', alerta_id: a.id, quando: v.time || '' }
      else {
        const p = picos && picos[String(a.id)]
        if (p && num(p.valor_cm) !== null) n = { valor_m: Math.round(p.valor_cm) / 100, origem: 'furg_pico', alerta_id: a.id, quando: p.medido_em || '' }
      }
      if (n && (!melhor || n.valor_m > melhor.valor_m)) melhor = n
    }
    if (melhor) return melhor
    if (leituraAntiga(aoVivo, agora) !== null) return null
    const f = aoVivo && aoVivo.furg
    if (f && f.maximo_24h && num(f.maximo_24h.valor_cm) !== null) return { valor_m: Math.round(f.maximo_24h.valor_cm) / 100, origem: 'furg_24h', quando: f.maximo_24h.medido_em || '' }
    if (f && f.status === 'ok' && num(f.valor_cm) !== null) return { valor_m: Math.round(f.valor_cm) / 100, origem: 'furg', quando: f.data_hora_local || '' }
    return null
  }

  /** Registros de alagamento por bairro (só os que citam o bairro; os que citam só a região não contam). */
  function registrosPorBairro(historico) {
    const m = new Map()
    for (const ev of (historico && Array.isArray(historico.eventos) ? historico.eventos : [])) {
      for (const z of new Set(Array.isArray(ev.zonas) ? ev.zonas : [])) m.set(z, (m.get(z) || 0) + 1)
    }
    return m
  }

  /** Bairro sem registro de alagamento: nem na cheia de 2024, nem nos registros desde 2024. */
  const semHistorico = (bairro, registros) => !((num(bairro && bairro.alagou_2024) || 0) > 0) && !(registros && bairro && bairro.code && (registros.get(bairro.code) || 0) > 0)

  /** Classe de risco de um bairro: 'alto' | 'dique' | 'hist' | 'nada'. */
  function classe(bairro, nivel_m, niveis, registros) {
    const i = nivel_m === null || nivel_m === undefined ? null : indice(niveis, nivel_m)
    if (bairro && i !== null && i >= 0) {
      if ((num(bairro.fora_dique && bairro.fora_dique[i]) || 0) > 0) return 'alto'
      if ((num(bairro.atras_dique && bairro.atras_dique[i]) || 0) > 0) return 'dique'
    }
    const code = bairro && bairro.code
    if ((bairro && (num(bairro.alagou_2024) || 0) > 0) || (registros && code && (registros.get(code) || 0) > 0)) return 'hist'
    return 'nada'
  }

  /** Alerta de vendaval mais grave que cobre o bairro (empate: o mais recente). Devolve { alerta, sev } ou null. */
  function vendavalPara(code, { alertas = [], agora = Date.now() } = {}) {
    let melhor = null
    for (const a of alertas) {
      if (!vigente(a, agora) || a.kind !== 1 || !cobre(a, code)) continue
      const sev = num(ultima(a).severity) || 0
      if (!melhor || sev > melhor.sev || (sev === melhor.sev && (Number(a.id) || 0) > (Number(melhor.alerta.id) || 0))) melhor = { alerta: a, sev }
    }
    return melhor
  }

  /** Perigo mostrado no mapa: 'vendaval' se só há alerta de vendaval vigente; com os dois, a escolha da pessoa ou o mais recente. */
  function modoMapa(alertas, agora, escolhido) {
    const tipo = k => (alertas || []).filter(a => vigente(a, agora) && a.kind === k)
    const c = tipo(0), v = tipo(1)
    if (!v.length) return 'cheia'
    if (!c.length) return 'vendaval'
    if (escolhido === 'cheia' || escolhido === 'vendaval') return escolhido
    const maior = l => Math.max(...l.map(a => Number(a.id) || 0))
    return maior(v) > maior(c) ? 'vendaval' : 'cheia'
  }

  // Vento, chuva e duração do aviso de vendaval, tirados do texto do alerta (o INMET escreve "ventos intensos (60-100
  // km/h)" e "Chuva entre 30 e 60 mm/h ou 50 e 100 mm/dia"). O que o texto não tiver fica de fora (null).
  function dadosVendaval(a) {
    const q = ultima(a), txt = String(q.action || '').split(/\bDepois:/)[0]
    let vento = null
    const v1 = txt.match(/(\d+)\s*(?:-|–|a|e)\s*(\d+)\s*km\s*\/\s*h/i)
    const v2 = txt.match(/(acima de|superior a|mais de|até)\s*(\d+)\s*km\s*\/\s*h/i)
    if (v1) vento = `${v1[1]} a ${v1[2]} km/h`
    else if (v2) vento = `${v2[1].toLowerCase()} ${v2[2]} km/h`
    const chuvas = []
    const re = /(?:entre\s+)?(\d+)\s*(?:e|a|-|–)\s*(\d+)\s*mm\s*\/\s*(h|dia)|(até|acima de|mais de|superior a)\s*(\d+)\s*mm\s*\/\s*(h|dia)/gi
    let m
    while ((m = re.exec(txt)) && chuvas.length < 2) chuvas.push(m[1] ? `${m[1]} a ${m[2]} mm/${m[3].toLowerCase()}` : `${m[4].toLowerCase()} ${m[5]} mm/${m[6].toLowerCase()}`)
    const ini = String(q.time || '').match(/(\d{2})\/(\d{2})\/(\d{4}),?\s*(\d{2}):(\d{2})/)
    const inicio = ini ? `${ini[3]}-${ini[2]}-${ini[1]}T${ini[4]}:${ini[5]}` : null
    let fim = a && a.until ? String(a.until).replace(' ', 'T').slice(0, 16) : null
    if (fim && fim.length === 10) fim += 'T23:59' // só a data: vale até o fim do dia (e fica na hora local, como o início)
    const horas = inicio && fim ? Math.round((Date.parse(fim) - Date.parse(inicio)) / 3600000) : null
    return { vento, chuva: chuvas.length ? chuvas.join(' ou ') : null, inicio, fim, horas: horas > 0 ? horas : null, fonte: q.source || '' }
  }

  G.eloRiscoCalc = { indice, nivelPara, leituraAntiga, semHistorico, registrosPorBairro, classe, vendavalPara, modoMapa, dadosVendaval, ESCALA, ESCALA_V, RECENTE_MS }
  if (!G.document) return

  // ---------- dados do aparelho ----------
  const S = { cen: null, porCode: new Map(), registros: new Map(), status: 'carregando', aplicados: '', modo: null }
  const ler = k => { try { return localStorage.getItem(k) } catch (e) { return null } }
  const pasta = () => (ler('elo-dados') === 'exemplo' ? 'exemplo/' : '')
  const obter = nome => fetch(new URL('dados/' + pasta() + nome, location.href), { cache: 'no-cache' })
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() })

  function carregar() {
    Promise.allSettled([obter('cenario.json'), obter('historico_alagamentos.json')]).then(([c, h]) => {
      const cen = c.status === 'fulfilled' && c.value && Array.isArray(c.value.niveis_m) && Array.isArray(c.value.bairros) ? c.value : null
      S.cen = cen
      S.porCode = new Map(cen ? cen.bairros.map(b => [b.code, b]) : [])
      S.registros = registrosPorBairro(h.status === 'fulfilled' ? h.value : null)
      S.status = cen ? 'ok' : 'sem_cenario'
      atualizarMapa()
    })
  }

  function contexto() {
    // caso de apresentação (js/caso2024.js, aba Análise do gestor): alerta e nível do dia escolhido, só nesta tela
    const caso = G.eloCaso && typeof G.eloCaso.contexto === 'function' ? G.eloCaso.contexto() : null
    if (caso) return caso
    let alertas = []
    try { alertas = JSON.parse(ler(CHAVE_ALERTAS)) || [] } catch (e) { }
    const gestor = G.document && document.body && document.body.dataset.role === 'gestor'
    const api = G.eloApi
    // avisos do INMET para Pelotas: o cidadão os recebe como alertas automáticos (js/sync.js); o mapa usa os mesmos
    try { if (api && typeof api.inmetAlertas === 'function' && Array.isArray(alertas)) alertas = alertas.concat(api.inmetAlertas()) } catch (e) { }
    const est = api && typeof api.estado === 'function' ? api.estado() : null
    const aoVivo = api && typeof api.aoVivo === 'function' ? api.aoVivo() : null
    // aba Mapa do gestor: só o alerta escolhido na lista "Alerta no mapa" ('todos' = todos os vigentes)
    const so = gestor && G.eloApp && typeof G.eloApp.mapaAlerta === 'function' ? String(G.eloApp.mapaAlerta() || 'todos') : 'todos'
    if (so !== 'todos' && Array.isArray(alertas)) alertas = alertas.filter(a => a && String(a.id) === so)
    return { alertas: Array.isArray(alertas) ? alertas : [], picos: (est && est.picos_furg) || {}, aoVivo, agora: Date.now() }
  }

  function avaliar(code) {
    if (!code) return null
    const ctx = contexto()
    const nivel = nivelPara(code, ctx)
    const b = S.porCode.get(code) || { code }
    return { id: classe(b, nivel ? nivel.valor_m : null, S.cen ? S.cen.niveis_m : [], S.registros), nivel, bairro: b, registros: S.registros.get(code) || 0 }
  }

  // ---------- apresentação ----------
  // Sem histórico na tela: 'hist' (já alagou antes) conta como 'nada' (o nível de agora não chega às casas).
  // Sem nível recente (nem no alerta, nem da FURG), o bairro fica 'sem': o mapa não diz que a água não chega.
  const SEM = { id: 'sem', rotulo: 'Sem leitura recente do nível do canal', cor: '#e3e8ed' }
  const ESCALA_AGORA = [ESCALA[0], ESCALA[1], { id: 'nada', rotulo: 'Nível de agora não chega às casas', cor: '#fffeff' }, SEM]
  const exibir = r => (!r ? 'sem' : r.id === 'alto' || r.id === 'dique' ? r.id : r.nivel ? 'nada' : 'sem')
  // Para quem está fora das áreas de risco conhecidas: evita pânico e deixa as ruas livres para o resgate.
  // Texto a validar com a Defesa Civil antes de uso real.
  const TEXTO_BAIXO_RISCO = 'Sua área não tem registro de alagamento nas fontes deste app. Se a Defesa Civil não pedir para sair, fique em casa, acompanhe o rádio e os canais oficiais e deixe as ruas livres para o resgate.'
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const metros = v => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(v) + ' m'
  const nf = v => new Intl.NumberFormat('pt-BR').format(v)
  const dataCurta = t => {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(t || ''))
    return m ? `${m[3]}/${m[2]} ${m[4]}:${m[5]}` : String(t || '').replace(/^(\d{2}\/\d{2})\/\d{4},?/, '$1')
  }
  const deEscala = r => ESCALA_AGORA.find(x => x.id === exibir(r)) || SEM

  function linhaNivel(n) {
    if (!n) {
      const t = leituraAntiga(contexto().aoVivo)
      return t ? `Sem leitura recente do nível do canal: a última que este aparelho recebeu é de ${esc(dataCurta(new Date(t - 3 * 3600000).toISOString()))}.` : 'Sem nível do canal disponível agora.'
    }
    const v = metros(n.valor_m), q = n.quando ? ' (' + esc(dataCurta(n.quando)) + ')' : ''
    if (n.origem === 'caso') return `Nível considerado: ${v}, ${esc(n.texto)}.`
    if (n.origem === 'alerta') return `Nível considerado: ${v}, previsto no alerta da Defesa Civil${q}.`
    if (n.origem === 'furg_pico') return `Nível considerado: ${v}, o maior medido pela FURG desde o início do alerta${q}. O pico real pode ser maior.`
    if (n.origem === 'furg_24h') return `Nível considerado: ${v}, o maior medido pela FURG na estação Pelotas nas últimas 24 horas${q}.`
    return `Nível considerado: ${v}, medido agora pela FURG na estação Pelotas${q}.`
  }

  function explicacao(r, hist) {
    const n = r.nivel, v = n ? metros(n.valor_m) : ''
    const regs = r.registros ? ` Há ${nf(r.registros)} registro${r.registros > 1 ? 's' : ''} de alagamento neste bairro desde 2024.` : ''
    const casoAtivo = !!(G.eloCaso && G.eloCaso.ativo && G.eloCaso.ativo()) // no caso de 2024 o resultado da época não entra no texto
    const em2024 = !casoAtivo && (num(r.bairro.alagou_2024) || 0) > 0 ? ` Na cheia de 2024, ${nf(r.bairro.alagou_2024)} domicílios daqui alagaram.` : ''
    // histórico só com o toggle ligado
    const passado = hist ? (em2024 + regs || ' Não há registro de alagamento neste bairro desde 2024.') : ''
    if (r.id === 'alto') return `Com ${v}, a água chega a terrenos com casas neste bairro, fora do dique. Siga as orientações da Defesa Civil.${passado}`
    if (r.id === 'dique') return `Com ${v}, só há casas abaixo desse nível atrás do dique. Se o dique falhar ou for ultrapassado, a água entra.${passado}`
    const baixo = semHistorico(r.bairro, S.registros) ? ' ' + TEXTO_BAIXO_RISCO : ''
    if (!n) return `Sem leitura recente do nível, o mapa não mostra se a água chega às casas agora. Acompanhe os alertas da Defesa Civil.${baixo}${passado}`
    return `Com o nível de agora (${v}), a água não chega às casas deste bairro. Isso não garante que não vá alagar: acompanhe os alertas da Defesa Civil.${baixo}${passado}`
  }


  const deEscalaV = r => ESCALA_V.find(x => x.id === (r ? 'v' + r.sev : 'vfora')) || ESCALA_V[0]
  const modoAgora = ctx => modoMapa(ctx.alertas, ctx.agora, S.modo)

  /** Troca entre inundação e vendaval, só quando há alerta vigente dos dois. */
  function seletorModo(ctx) {
    const tem = k => ctx.alertas.some(a => vigente(a, ctx.agora) && a.kind === k)
    if (!tem(0) || !tem(1)) return ''
    const m = modoAgora(ctx)
    const b = (id, rot) => `<button type="button" class="${m === id ? 'primary' : 'second'}" data-rk-modo="${id}" aria-pressed="${m === id}">${rot}</button>`
    return `<div class="tools rk-modo" role="group" aria-label="Perigo mostrado no mapa">${b('cheia', 'Inundação')}${b('vendaval', 'Vendaval')}</div>`
  }

  function cartaoVendaval(z, pointer, ctx, hist) {
    if (!z) return `<div class="box tightBox rk-cartao"><p class="rk-titulo">Defina seu local para ver o aviso de vendaval onde você está.</p><button class="second" type="button" data-do="changeLoc">Definir local</button></div>`
    const r = vendavalPara(z.code, ctx), k = deEscalaV(r)
    const nome = z.name === 'Vazio Urbano' ? 'Área sem nome · ' + (z.area || '') : z.name
    if (!r) return `<div class="box tightBox rk-cartao rk-vfora" role="status"><p class="rk-pequeno">Seu local · ${esc(nome)}</p>
<p class="rk-titulo"><i style="background:${k.cor}"></i>${esc(k.rotulo)}</p>
<p>O aviso de vendaval vigente é para outra área de Pelotas. Acompanhe a Defesa Civil: o tempo pode mudar rápido.</p></div>`
    // só o essencial: vento, chuva e duração (as instruções ficam na aba Contatos; a fonte vai para o fim, na legenda)
    const dv = dadosVendaval(r.alerta)
    const duracao = dv.fim ? (dv.inicio ? dataCurta(dv.inicio) + ' até ' : 'até ') + dataCurta(dv.fim) + (dv.horas ? ` (${dv.horas} h)` : '') : null
    const linhas = [['Vento', dv.vento], ['Chuva', dv.chuva], ['Duração', duracao]].filter(l => l[1])
    return `<div class="box tightBox rk-cartao rk-${k.id}" role="status">
<p class="rk-pequeno">Seu local · ${esc(nome)}</p>
<p class="rk-titulo"><i style="background:${k.cor}"></i>Aviso de vendaval: ${esc(k.rotulo.replace(/^Vendaval · /, ''))}</p>
${linhas.length ? `<dl class="rk-dados">${linhas.map(([t, v]) => `<div><dt>${t}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}${pointer && Number.isFinite(pointer.x) ? '' : '<p class="rk-pequeno">Para marcar o ponto exato no mapa, use o GPS ou escolha sua rua.</p>'}</div>`
  }

  /** Cartão "Seu local" acima do mapa. */
  function cartao(z, pointer, hist) {
    const ctx = contexto()
    const sel = seletorModo(ctx)
    if (modoAgora(ctx) === 'vendaval') return sel + cartaoVendaval(z, pointer, ctx, hist)
    return sel + cartaoCheia(z, pointer, hist)
  }
  function cartaoCheia(z, pointer, hist) {
    if (!z) return `<div class="box tightBox rk-cartao"><p class="rk-titulo">Defina seu local para ver o risco de alagamento onde você está.</p><button class="second" type="button" data-do="changeLoc">Definir local</button></div>`
    if (S.status === 'carregando') return '<div class="box tightBox rk-cartao"><p class="rk-pequeno">Carregando o risco de alagamento…</p></div>'
    const r = avaliar(z.code), k = deEscala(r)
    const nome = z.name === 'Vazio Urbano' ? 'Área sem nome · ' + (z.area || '') : z.name
    const ponto = pointer && Number.isFinite(pointer.x) ? '' : '<p class="rk-pequeno">Para marcar o ponto exato no mapa, use o GPS ou escolha sua rua.</p>'
    return `<div class="box tightBox rk-cartao rk-${k.id}" role="status">
<p class="rk-pequeno">Seu local · ${esc(nome)}</p>
<p class="rk-titulo"><i style="background:${k.cor}"></i>${esc(k.rotulo)}</p>
<p>${explicacao(r, hist)}</p>
<p class="rk-pequeno">${linhaNivel(r.nivel)}</p>${ponto}</div>`
  }

  /** Itens da legenda (mesmo formato das chaves de tipo de local). Com o histórico ligado, o mapa pinta o histórico e
   *  o risco de agora aparece só como contorno: a legenda lista só os contornos que estão no mapa. */
  function legenda(temPonto, hist) {
    const ctx = contexto()
    const voce = temPonto ? '<span class="kindKey rk-voce" style="--k:#2767cb">Você está aqui</span>' : ''
    const lc = G.eloCaso && typeof G.eloCaso.legenda === 'function' ? G.eloCaso.legenda() : ''
    if (lc) return lc + voce
    const chave = (k, borda) => `<span class="kindKey rk-${k.id}Key${borda ? ' rkBordaKey' : ''}" style="--k:${k.cor}">${esc(k.rotulo)}${borda ? ' (contorno)' : ''}</span>`
    if (modoAgora(ctx) === 'vendaval') {
      const vs = ctx.alertas.filter(a => vigente(a, ctx.agora) && a.kind === 1)
      const sevs = new Set(vs.map(a => num(ultima(a).severity) || 0))
      const keys = ESCALA_V.filter(k => k.sev >= 0 && sevs.has(k.sev))
      if (!hist && !vs.some(a => a.code === 'all')) keys.push(ESCALA_V[4])
      const fontes = [...new Set(vs.map(a => ultima(a).source || 'Alerta da Defesa Civil'))]
      const fonte = fontes.length ? `<small class="rk-fonte">Fonte: ${fontes.map(esc).join(' · ')}</small>` : ''
      return keys.map(k => chave(k, hist)).join('') + voce + fonte
    }
    if (S.status !== 'ok') return hist ? voce : ESCALA_AGORA.slice(0, 3).map(k => chave(k, false)).join('') + voce
    const ids = new Set(S.cen.bairros.map(b => exibir(avaliar(b.code))))
    if (!hist) return (ids.has('sem') ? [SEM] : ESCALA_AGORA.slice(0, 3)).map(k => chave(k, false)).join('') + voce
    return ESCALA_AGORA.filter(k => k.id !== 'nada' && k.id !== 'sem' && ids.has(k.id)).map(k => chave(k, true)).join('') + voce
  }

  /** Classe CSS do bairro no mapa. */
  function css(code) {
    const cc = G.eloCaso && typeof G.eloCaso.css === 'function' ? G.eloCaso.css(code) : ''
    if (cc) return cc
    const ctx = contexto()
    if (modoAgora(ctx) === 'vendaval') return 'rk rk-' + deEscalaV(vendavalPara(code, ctx)).id
    if (S.status !== 'ok') return ''
    const r = avaliar(code)
    return r ? 'rk rk-' + exibir(r) : ''
  }

  /** Contorno do risco de agora, usado quando o histórico está ligado ('' se o bairro não tem risco agora). */
  function borda(code) {
    const ctx = contexto()
    if (modoAgora(ctx) === 'vendaval') { const r = vendavalPara(code, ctx); return r ? 'rkBorda rk-v' + r.sev : '' }
    if (S.status !== 'ok') return ''
    const r = avaliar(code), id = exibir(r)
    return id === 'nada' || id === 'sem' ? '' : 'rkBorda rk-' + id
  }

  function estilo() {
    if (document.getElementById('eloRiscoCss')) return
    const P = 'html body #elo#elo'
    const st = document.createElement('style')
    st.id = 'eloRiscoCss'
    st.textContent = ESCALA.concat(ESCALA_V, [SEM]).map(k => `${P} .region.rk-${k.id}{fill:${k.cor}}`).join('') +
      ESCALA_V.map(k => `${P} .rk-cartao.rk-${k.id}{--rk:${k.id === 'vfora' ? '#d2dce5' : k.cor}}`).join('') +
      `${P} .legend .rk-vforaKey::before{box-shadow:inset 0 0 0 1.5px #8da2b4!important}${P} .rk-modo{margin-bottom:8px}` +
      `${P} .rk-cartao{display:grid;gap:4px;border-left:6px solid var(--rk,#d2dce5)}` +
      ESCALA.concat([SEM]).map(k => `${P} .rk-cartao.rk-${k.id}{--rk:${k.id === 'nada' || k.id === 'sem' ? '#d2dce5' : k.cor}}`).join('') +
      `${P} .legend .rk-semKey::before{box-shadow:inset 0 0 0 1.5px #8da2b4!important}` +
      `${P} .rk-cartao p{margin:0}` +
      `${P} .rk-titulo{font-weight:750;font-size:1.12em;display:flex;align-items:center;gap:8px}` +
      `${P} .rk-titulo i{display:inline-block;width:16px;height:16px;border-radius:50%;border:1px solid rgba(0,0,0,.3);flex:none}` +
      `${P} .rk-pequeno{color:var(--muted);font-size:.9em}` +
      `${P} .rk-dados{display:grid;gap:0;margin:4px 0 0}${P} .rk-dados>div{display:flex;gap:12px;justify-content:space-between;align-items:baseline;padding:7px 0;border-top:1px solid var(--line)}` +
      `${P} .rk-dados dt{color:var(--muted);flex:none;white-space:nowrap}${P} .rk-dados dd{margin:0;font-weight:650;text-align:right}` +
      `${P} .legend .rk-fonte{flex-basis:100%;width:100%;display:block;color:var(--muted);font-size:.85em;margin-top:6px}` +
      `${P} .legend .rk-voce::before{border-radius:50%!important;box-shadow:0 0 0 3px #2767cb33}` +
      `${P} .legend .rk-nadaKey::before{box-shadow:inset 0 0 0 1.5px #8da2b4!important}` +
      `${P} .rkBorda{fill:none;stroke-width:3.2;stroke-linejoin:round;vector-effect:non-scaling-stroke;pointer-events:none}` +
      ESCALA.concat(ESCALA_V).map(k => `${P} .rkBorda.rk-${k.id}{stroke:${k.cor}}`).join('') +
      `${P} .legend .kindKey.rkBordaKey::before{background:transparent!important;box-shadow:inset 0 0 0 3px var(--k)!important}`
    document.head.appendChild(st)
  }

  // redesenha o mapa quando os dados chegam ou o nível muda (só se a assinatura mudar, para não piscar)
  function atualizarMapa() {
    estilo()
    const app = G.eloApp
    if (!app || typeof app.state !== 'function') return
    const st = app.state()
    // gestor: o mapa de risco fica nas abas Mapa (índice 2) e Análise (3); no cidadão, na aba Mapa (índice 1)
    if (app.isManager) {
      if (st.page !== 2 && st.page !== 3) return
    } else if (st.page === 0) {
      // aba Alertas: a orientação de baixo risco e o aviso de dados guardados dependem do cenário e da conexão;
      // redesenha só quando um dos dois muda (não a cada leitura do servidor)
      const a = G.eloApi && typeof G.eloApi.status === 'function' ? G.eloApi.status() : {}
      const s0 = S.status + '|' + !!a.online + '|' + !!a.erro
      const primeira = S.aplicados0 === undefined
      if (s0 === S.aplicados0) return
      S.aplicados0 = s0
      if (!primeira && typeof app.refresh === 'function') app.refresh()
      return
    } else if (st.page !== 1) return
    const ctx = contexto()
    const assinatura = S.status + '|' + S.modo + '|' + st.page + '|' + JSON.stringify(ctx.alertas.map(a => [a.id, a.kind, a.code, a.closed, a.until, ultima(a).level_m, ultima(a).severity])) + '|' +
      JSON.stringify(ctx.picos) + '|' + JSON.stringify(ctx.aoVivo && ctx.aoVivo.furg && [ctx.aoVivo.furg.maximo_24h, ctx.aoVivo.furg.status, ctx.aoVivo.furg.valor_cm])
    if (assinatura === S.aplicados) return
    S.aplicados = assinatura
    if (typeof app.refresh === 'function') app.refresh()
  }

  /** Orientação de baixo risco para a aba Alertas: só se a área não tem registro de alagamento e o nível em vigor
   *  não chega às casas dela (com alerta de vendaval vigente nenhum bairro é dado como de baixo risco). */
  function baixoRisco(code) {
    if (!code || S.status !== 'ok') return ''
    const ctx = contexto()
    if (modoAgora(ctx) === 'vendaval' && ctx.alertas.some(a => vigente(a, ctx.agora) && a.kind === 1)) return ''
    const r = avaliar(code)
    if (!r || r.id === 'alto' || r.id === 'dique' || !semHistorico(r.bairro, S.registros)) return ''
    return `<p class="rk-baixo">${esc(TEXTO_BAIXO_RISCO)}</p>`
  }

  /** Resumo do mapa de risco para o gestor: o mesmo cálculo que pinta o mapa do cidadão, contado por bairro. */
  function resumoGestor() {
    const ctx = contexto()
    const sel = seletorModo(ctx)
    const caixa = (titulo, corpo) => `${sel}<div class="box tightBox rk-cartao rk-gestor" role="status"><p class="rk-pequeno">Mapa de risco · o mesmo que o cidadão vê</p><p class="rk-titulo">${titulo}</p>${corpo}</div>`
    if (modoAgora(ctx) === 'vendaval') {
      const vs = ctx.alertas.filter(a => vigente(a, ctx.agora) && a.kind === 1)
      if (!vs.length) return ''
      const a = vs.slice().sort((x, y) => (num(ultima(y).severity) || 0) - (num(ultima(x).severity) || 0))[0], q = ultima(a)
      const k = ESCALA_V.find(e => e.sev === (num(q.severity) || 0)) || ESCALA_V[0]
      const area = a.code === 'all' ? 'toda Pelotas' : (S.porCode.get(a.code) || {}).nome || 'a área do aviso'
      return caixa(`<i style="background:${k.cor}"></i>Aviso de vendaval · ${esc(area)}`,
        '<p>O mapa pinta a área inteira do aviso: não dá para saber antes por qual rua o vento mais forte vai passar.</p>')
    }
    if (S.status === 'carregando') return caixa('Carregando…', '')
    if (S.status !== 'ok') return ''
    const n = { alto: 0, dique: 0, nada: 0, sem: 0 }
    let nivel = null
    for (const b of S.cen.bairros) {
      const r = avaliar(b.code)
      n[exibir(r)]++
      if (r && r.nivel && (!nivel || r.nivel.valor_m > nivel.valor_m)) nivel = r.nivel
    }
    const pl = (q, um, varios) => q + ' ' + (q === 1 ? um : varios)
    const titulo = n.alto + n.dique
      ? `<i style="background:${ESCALA[0].cor}"></i>${pl(n.alto, 'bairro', 'bairros')} com risco alto agora, ${pl(n.dique, 'bairro', 'bairros')} com risco se o dique falhar`
      : nivel ? `<i style="background:#fffeff"></i>O nível de agora não chega às casas` : `<i style="background:${SEM.cor}"></i>${esc(SEM.rotulo)}`
    return caixa(titulo, `<p class="rk-pequeno">${linhaNivel(nivel)}</p>`)
  }

  G.eloRisco = { css, borda, cartao, legenda, avaliar, baixoRisco, resumoGestor, nivelPara: code => nivelPara(code, contexto()), status: () => S.status }
  const ext = G.eloExt = G.eloExt || { afterRender: [] }
  if (!Array.isArray(ext.afterRender)) ext.afterRender = []
  ext.afterRender.push(() => { estilo(); atualizarMapa() })
  try { if (G.eloApi && typeof G.eloApi.onChange === 'function') G.eloApi.onChange(atualizarMapa) } catch (e) { }
  if (G.document && !G.__eloRkModo) {
    G.__eloRkModo = true
    document.addEventListener('click', ev => {
      const b = ev.target && ev.target.closest ? ev.target.closest('[data-rk-modo]') : null
      if (!b) return
      S.modo = b.dataset.rkModo === 'vendaval' ? 'vendaval' : 'cheia'
      S.aplicados = ''
      if (G.eloApp && typeof G.eloApp.refresh === 'function') G.eloApp.refresh()
    })
  }
  carregar()
})()
