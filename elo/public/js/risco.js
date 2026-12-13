// risco.js: risco de alagamento agora, por bairro, para o mapa do cidadão.
// O código cruza três coisas, sem IA:
//  1. o nível do canal em vigor para o bairro: o previsto num alerta de inundação vigente que cobre o bairro;
//     sem nível no alerta, o pico provisório da FURG desde o início dele; sem alerta, o maior nível medido
//     pela FURG nas últimas 24 horas (ou a leitura de agora);
//  2. a altura do terreno das casas do bairro, fora e atrás do dique (dados/cenario.json);
//  3. o histórico: domicílios alagados em 2024 e os registros de alagamento por bairro (do Diogo).
// Escala: risco alto agora > risco se o dique falhar > já alagou antes > sem histórico de alagamento.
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
  function nivelPara(code, { alertas = [], picos = {}, aoVivo = null, agora = Date.now() } = {}) {
    let melhor = null
    for (const a of alertas) {
      if (!vigente(a, agora) || a.kind !== 0 || !cobre(a, code)) continue
      const v = ultima(a), lv = num(v.level_m)
      let n = null
      if (lv !== null) n = { valor_m: lv, origem: 'alerta', alerta_id: a.id, quando: v.time || '' }
      else {
        const p = picos && picos[String(a.id)]
        if (p && num(p.valor_cm) !== null) n = { valor_m: Math.round(p.valor_cm) / 100, origem: 'furg_pico', alerta_id: a.id, quando: p.medido_em || '' }
      }
      if (n && (!melhor || n.valor_m > melhor.valor_m)) melhor = n
    }
    if (melhor) return melhor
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

  G.eloRiscoCalc = { indice, nivelPara, registrosPorBairro, classe, ESCALA }
  if (!G.document) return

  // ---------- dados do aparelho ----------
  const S = { cen: null, porCode: new Map(), registros: new Map(), status: 'carregando', aplicados: '' }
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
    let alertas = []
    try { alertas = JSON.parse(ler(CHAVE_ALERTAS)) || [] } catch (e) { }
    const api = G.eloApi
    const est = api && typeof api.estado === 'function' ? api.estado() : null
    const aoVivo = api && typeof api.aoVivo === 'function' ? api.aoVivo() : null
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
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const metros = v => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(v) + ' m'
  const nf = v => new Intl.NumberFormat('pt-BR').format(v)
  const dataCurta = t => {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(t || ''))
    return m ? `${m[3]}/${m[2]} ${m[4]}:${m[5]}` : String(t || '').replace(/^(\d{2}\/\d{2})\/\d{4},?/, '$1')
  }
  const deEscala = id => ESCALA.find(x => x.id === id) || ESCALA[3]

  function linhaNivel(n) {
    if (!n) return 'Sem nível do canal disponível agora: o mapa mostra só o histórico.'
    const v = metros(n.valor_m), q = n.quando ? ' (' + esc(dataCurta(n.quando)) + ')' : ''
    if (n.origem === 'alerta') return `Nível considerado: ${v}, previsto no alerta da Defesa Civil${q}.`
    if (n.origem === 'furg_pico') return `Nível considerado: ${v}, o maior medido pela FURG desde o início do alerta${q}. O pico real pode ser maior.`
    if (n.origem === 'furg_24h') return `Nível considerado: ${v}, o maior medido pela FURG na estação Pelotas nas últimas 24 horas${q}.`
    return `Nível considerado: ${v}, medido agora pela FURG na estação Pelotas${q}.`
  }

  function explicacao(r) {
    const n = r.nivel, v = n ? metros(n.valor_m) : ''
    const regs = r.registros ? ` Há ${nf(r.registros)} registro${r.registros > 1 ? 's' : ''} de alagamento neste bairro desde 2024.` : ''
    const em2024 = (num(r.bairro.alagou_2024) || 0) > 0 ? ` Na cheia de 2024, ${nf(r.bairro.alagou_2024)} domicílios daqui alagaram.` : ''
    if (r.id === 'alto') return `Com ${v}, a água chega a terrenos com casas neste bairro, fora do dique. Siga as orientações da Defesa Civil.`
    if (r.id === 'dique') return `Com ${v}, só há casas abaixo desse nível atrás do dique. Se o dique falhar ou for ultrapassado, a água entra.${em2024}`
    if (r.id === 'hist') return `${n ? `O nível de agora (${v}) não chega às casas deste bairro, mas ele` : 'Este bairro'} já alagou antes.${em2024}${regs} Fique atento aos alertas.`
    return `Não há registro de alagamento neste bairro desde 2024${n ? ` e o nível de agora (${v}) não chega às casas` : ''}. Isso não garante que não vá alagar: acompanhe os alertas da Defesa Civil.`
  }

  /** Cartão "Seu local" acima do mapa. */
  function cartao(z, pointer, hist) {
    if (hist) return ''
    if (!z) return `<div class="box tightBox rk-cartao"><p class="rk-titulo">Defina seu local para ver o risco de alagamento onde você está.</p><button class="second" type="button" data-do="changeLoc">Definir local</button></div>`
    if (S.status === 'carregando') return '<div class="box tightBox rk-cartao"><p class="rk-pequeno">Carregando o risco de alagamento…</p></div>'
    const r = avaliar(z.code), k = deEscala(r.id)
    const nome = z.name === 'Vazio Urbano' ? 'Área sem nome · ' + (z.area || '') : z.name
    const ponto = pointer && Number.isFinite(pointer.x) ? '' : '<p class="rk-pequeno">Para marcar o ponto exato no mapa, use o GPS ou escolha sua rua.</p>'
    return `<div class="box tightBox rk-cartao rk-${r.id}" role="status">
<p class="rk-pequeno">Seu local · ${esc(nome)}</p>
<p class="rk-titulo"><i style="background:${k.cor}"></i>${esc(k.rotulo)}</p>
<p>${explicacao(r)}</p>
<p class="rk-pequeno">${linhaNivel(r.nivel)}</p>${ponto}</div>`
  }

  /** Itens da legenda (mesmo formato das chaves de tipo de local). */
  function legenda(temPonto) {
    return ESCALA.map(k => `<span class="kindKey rk-${k.id}Key" style="--k:${k.cor}">${esc(k.rotulo)}</span>`).join('') +
      (temPonto ? '<span class="kindKey rk-voce" style="--k:#2767cb">Você está aqui</span>' : '')
  }

  /** Classe CSS do bairro no mapa. */
  function css(code) {
    if (S.status !== 'ok') return ''
    const r = avaliar(code)
    return r ? 'rk rk-' + r.id : ''
  }

  function estilo() {
    if (document.getElementById('eloRiscoCss')) return
    const P = 'html body #elo#elo'
    const st = document.createElement('style')
    st.id = 'eloRiscoCss'
    st.textContent = ESCALA.map(k => `${P} .region.rk-${k.id}{fill:${k.cor}}`).join('') +
      `${P} .rk-cartao{display:grid;gap:4px;border-left:6px solid var(--rk,#c7bfce)}` +
      ESCALA.map(k => `${P} .rk-cartao.rk-${k.id}{--rk:${k.id === 'nada' ? '#c7bfce' : k.cor}}`).join('') +
      `${P} .rk-cartao p{margin:0}` +
      `${P} .rk-titulo{font-weight:750;font-size:1.12em;display:flex;align-items:center;gap:8px}` +
      `${P} .rk-titulo i{display:inline-block;width:16px;height:16px;border-radius:4px;border:1px solid rgba(0,0,0,.3);flex:none}` +
      `${P} .rk-pequeno{color:var(--muted);font-size:.9em}` +
      `${P} .legend .rk-voce::before{border-radius:50%!important;box-shadow:0 0 0 3px #2767cb33}` +
      `${P} .legend .rk-nadaKey::before{box-shadow:inset 0 0 0 1.5px #8a749c!important}`
    document.head.appendChild(st)
  }

  // redesenha o mapa quando os dados chegam ou o nível muda (só se a assinatura mudar, para não piscar)
  function atualizarMapa() {
    estilo()
    const app = G.eloApp
    if (!app || typeof app.state !== 'function') return
    const st = app.state()
    if (app.isManager || st.page !== 1) return
    const ctx = contexto()
    const assinatura = S.status + '|' + JSON.stringify(ctx.alertas.map(a => [a.id, a.closed, a.until, ultima(a).level_m])) + '|' +
      JSON.stringify(ctx.picos) + '|' + JSON.stringify(ctx.aoVivo && ctx.aoVivo.furg && [ctx.aoVivo.furg.maximo_24h, ctx.aoVivo.furg.status, ctx.aoVivo.furg.valor_cm])
    if (assinatura === S.aplicados) return
    S.aplicados = assinatura
    if (typeof app.refresh === 'function') app.refresh()
  }

  G.eloRisco = { css, cartao, legenda, avaliar, nivelPara: code => nivelPara(code, contexto()), status: () => S.status }
  const ext = G.eloExt = G.eloExt || { afterRender: [] }
  if (!Array.isArray(ext.afterRender)) ext.afterRender = []
  ext.afterRender.push(() => { estilo(); atualizarMapa() })
  try { if (G.eloApi && typeof G.eloApi.onChange === 'function') G.eloApi.onChange(atualizarMapa) } catch (e) { }
  carregar()
})()
