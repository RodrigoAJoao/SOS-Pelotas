// caso2024.js: caso real para a apresentação, na aba Análise do gestor (índice 3): a cheia de maio de 2024.
// Mostra o fluxo do app com os dados da época, sem gravar nada no servidor e sem enviar nada ao cidadão:
// 1. alerta  2. nível do canal  3. cruzamento (o mesmo cálculo de um alerta real: terreno do kit × nível)
// 4. conferência com o que alagou de verdade (lista oficial de 2024, contada por bairro)  5. o que o morador vê.
// "Hoje" usa só a leitura ao vivo da FURG, para mostrar a diferença.
// A previsão não usa o resultado de 2024: risco alto e risco se o dique falhar vêm só do terreno e do nível.
// risco.js pergunta a este módulo o contexto (alerta e nível do dia escolhido) e a cor do bairro no modo conferência.
(function () {
  'use strict'
  const G = window
  const ABA = 3
  const DIAS = [
    { id: 'hoje', rotulo: 'Hoje' },
    { id: '0705', data: '2024-05-07', rotulo: '07/05', nivel: 2.34, fato: 'A prefeitura emite alerta de alagamento para 13 localidades.',
      fonte: { nome: 'Jornal do Comércio, 07/05/2024', url: 'https://www.jornaldocomercio.com/jornal-cidades/2024/05/1153544-prefeitura-de-pelotas-emite-alerta-de-alagamento-para-13-bairros.html' } },
    { id: '1205', data: '2024-05-12', rotulo: '12/05', nivel: 2.88, fato: 'O canal chega à marca da cheia de 1941.',
      fonte: { nome: 'Brasil de Fato, 13/05/2024', url: 'https://www.brasildefato.com.br/2024/05/13/enchente-em-pelotas-atinge-nivel-de-1941-aguas-recuam-mas-ameaca-permanece/' } },
    { id: '1605', data: '2024-05-16', rotulo: '16/05', nivel: 3.02, fato: 'O canal passa de 3 m.',
      fonte: { nome: 'Metrópoles', url: 'https://www.metropoles.com/brasil/risco-de-alagamento-canal-em-pelotas-chega-a-marca-de-3-m' } },
    { id: '2705', data: '2024-05-27', rotulo: '27/05 · pico', nivel: 3.12, fato: 'Pico da cheia (outras fontes dão 3,06 m).',
      fonte: { nome: 'ICL Notícias', url: 'https://iclnoticias.com.br/pelotas-canal-sao-goncalo-atinge-312-metros/' } },
  ]
  // localidades do alerta da prefeitura de 07/05/2024 que existem no mapa do app (as outras 5 não têm bairro no mapa)
  const ALERTA_0705 = { 'LA.3.5': 'Pontal da Barra', 'LA.3.2': 'Santo Antônio', 'LA.3.4': 'Valverde', 'SG.1.1': 'Marina Ilha Verde',
    'SG.3.3': 'Fátima', 'SG.3.2': 'Navegantes', 'CE.4.4': 'Doquinhas', 'FR.6.2': 'Simões Lopes' }
  // exemplos para "o que o morador vê": fora do dique, atrás do dique, área alta
  const MORADORES = [['LA.3.4', 'Valverde'], ['FR.6.2', 'Simões Lopes'], ['TV.2.2', 'Leopoldo Brod']]
  const CORES = {
    acerto: { cor: '#8e1b3a', rotulo: 'Apontado e alagou' },
    falso: { cor: '#f6c08f', rotulo: 'Apontado e não alagou' },
    perdeu: { cor: '#2f7fb8', rotulo: 'Alagou fora da área apontada' },
    nada: { cor: '#fffeff', rotulo: 'Não apontado e não alagou' },
  }

  const S = { ativo: false, dia: '0705', gabarito: false, morador: 'LA.3.4', cen: null, porCode: new Map() }
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const nf = v => new Intl.NumberFormat('pt-BR').format(v)
  const metros = v => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v) + ' m'
  const pct = v => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(v) + '%'
  const dia = () => DIAS.find(d => d.id === S.dia) || DIAS[1]
  const naAba = () => { try { const st = G.eloApp && G.eloApp.state(); return !!st && st.page === ABA } catch { return false } }
  const ligado = () => S.ativo && naAba()

  fetch(new URL('dados/cenario.json', location.href)).then(r => r.ok ? r.json() : null).then(c => {
    if (!c || !Array.isArray(c.bairros) || !Array.isArray(c.niveis_m)) return
    S.cen = c; S.porCode = new Map(c.bairros.map(b => [b.code, b]))
    if (ligado() && G.eloApp) G.eloApp.refresh()
  }).catch(() => { })

  // ---------- cálculo (o mesmo critério de risco.js: nível mais próximo da tabela) ----------
  const indice = v => (G.eloRiscoCalc ? G.eloRiscoCalc.indice(S.cen.niveis_m, v) : null)
  function nivelDoDia() {
    const d = dia()
    if (d.id !== 'hoje') return { valor_m: d.nivel, texto: `medido no Canal São Gonçalo em ${d.rotulo.slice(0, 5)}/2024 (${d.fonte.nome})` }
    const n = G.eloRisco && G.eloRisco.nivelPara ? G.eloRisco.nivelPara('CE.1.1') : null
    return n ? { valor_m: n.valor_m, texto: 'leitura ao vivo da FURG, estação Pelotas' } : null
  }
  function classe(b, i) {
    if (i === null || i < 0) return 'nada'
    if ((b.fora_dique[i] || 0) > 0) return 'alto'
    if ((b.atras_dique[i] || 0) > 0) return 'dique'
    return 'nada'
  }
  function conta() {
    if (!S.cen) return null
    const n = nivelDoDia(), i = n ? indice(n.valor_m) : null
    const r = { nivel: n, i, alto: 0, dique: 0, alagaram: 0, naArea: 0, domTotal: 0, domNaArea: 0, linhas: [] }
    for (const b of S.cen.bairros) {
      const k = classe(b, i), a24 = b.alagou_2024 || 0, ap = k !== 'nada'
      if (k === 'alto') r.alto++
      if (k === 'dique') r.dique++
      if (a24 > 0) { r.alagaram++; r.domTotal += a24; if (ap) { r.naArea++; r.domNaArea += a24 } }
      if (ap || a24 > 0) r.linhas.push({ b, k, a24, fora: i >= 0 ? b.fora_dique[i] || 0 : 0, atras: i >= 0 ? b.atras_dique[i] || 0 : 0 })
    }
    r.linhas.sort((x, y) => y.a24 - x.a24 || (y.fora + y.atras) - (x.fora + x.atras))
    return r
  }

  // ---------- ganchos usados por risco.js ----------
  function contexto() {
    if (!ligado()) return null
    const d = dia()
    if (d.id === 'hoje') {
      const api = G.eloApi
      return { alertas: [], picos: {}, aoVivo: api && typeof api.aoVivo === 'function' ? api.aoVivo() : null, agora: Date.now() }
    }
    const alerta = { id: 'caso-2024', kind: 0, code: 'all', closed: false, until: '2024-06-30T23:59',
      fonteNivel: nivelDoDia().texto, versions: [{ level_m: d.nivel, severity: 3, time: d.data + 'T12:00' }] }
    return { alertas: [alerta], picos: {}, aoVivo: null, agora: Date.parse(d.data + 'T12:00:00-03:00') }
  }
  function css(code) {
    if (!ligado() || !S.gabarito || S.dia === 'hoje' || !S.cen) return ''
    const b = S.porCode.get(code)
    if (!b) return ''
    const ap = classe(b, indice(dia().nivel)) !== 'nada', a24 = (b.alagou_2024 || 0) > 0
    return 'rk rk-caso-' + (ap && a24 ? 'acerto' : ap ? 'falso' : a24 ? 'perdeu' : 'nada')
  }
  function legenda() {
    if (!ligado() || !S.gabarito || S.dia === 'hoje') return ''
    return Object.entries(CORES).map(([id, k]) => `<span class="kindKey rk-caso-${id}Key" style="--k:${k.cor}">${esc(k.rotulo)}</span>`).join('')
  }

  // ---------- tela ----------
  let cssOk = false
  function estilo() {
    if (cssOk) return
    cssOk = true
    const P = 'html body #elo#elo'
    const st = document.createElement('style')
    st.id = 'eloCasoCss'
    st.textContent = Object.entries(CORES).map(([id, k]) => `${P} .region.rk-caso-${id}{fill:${k.cor}}`).join('') +
      `${P} .legend .rk-caso-nadaKey::before{box-shadow:inset 0 0 0 1.5px #8da2b4!important}` +
      `${P} .casoBox{border:2px solid #1f3c5a;border-radius:14px}${P} .casoBox h2{margin:0}` +
      `${P} .casoSelo{display:inline-block;padding:2px 10px;border-radius:999px;background:#fff1d6;color:#6b4a00;font-weight:700;font-size:.85rem}` +
      `${P} .casoDias{display:flex;flex-wrap:wrap;gap:6px}${P} .casoDias button{flex:1 1 auto;min-width:64px}` +
      `${P} .casoBox button[aria-pressed="false"]{background:#fff!important;color:#1f3c5a!important;border:1.5px solid #1f3c5a!important}` +
      `${P} .casoBox button[aria-pressed="true"]{background:#1f3c5a!important;color:#fff!important;border:1.5px solid #1f3c5a!important}` +
      `${P} .casoPassos{margin:0;padding-left:1.3em;display:grid;gap:10px}${P} .casoPassos li>b{display:block}` +
      `${P} .casoPassos p{margin:2px 0 0}${P} .casoNum{font-size:1.05rem}` +
      `${P} .casoTabela{width:100%;border-collapse:collapse;font-size:.92rem}${P} .casoTabela th,${P} .casoTabela td{padding:6px 8px;border-bottom:1px solid var(--line,#d6dee6);text-align:left}` +
      `${P} .casoTabela td.n,${P} .casoTabela th.n{text-align:right;font-variant-numeric:tabular-nums}` +
      `${P} .casoTabelaRola{overflow-x:auto}`+
      // computador: o mapa fica com altura fixa e acompanha a rolagem pelos passos do caso (a coluna da direita fica alta)
      `@media (min-width:1000px){${P} #content[data-page="3"] .dashboard>section.panel:has(.casoBox)>.atlas{align-self:start;position:sticky;top:12px;height:min(80vh,760px);min-height:520px}}`
    document.head.appendChild(st)
  }
  const botao = (rot, attr, ativo, extra = '') => `<button type="button" class="${ativo ? 'primary' : 'second'}" ${attr} aria-pressed="${ativo}" ${extra}>${rot}</button>`
  const ROTULO = { alto: 'Risco alto', dique: 'Se o dique falhar', nada: 'Não' }

  function caixa() {
    if (!S.ativo) {
      return `<section class="box tightBox stack casoBox" aria-labelledby="casoTit"><h2 id="casoTit">Caso real · cheia de maio de 2024</h2>
<p>Mostra o fluxo completo do app com os dados da época: alerta, nível do canal, cruzamento com o terreno e conferência com o que alagou de verdade. Nada é enviado ao cidadão.</p>
<div class="tools"><button type="button" class="primary" data-caso="ligar">Abrir o caso</button></div></section>`
    }
    const d = dia(), r = conta()
    const dias = `<div class="casoDias" role="group" aria-label="Dia da cheia">${DIAS.map(x => botao(esc(x.rotulo), `data-caso-dia="${x.id}"`, x.id === d.id)).join('')}</div>`
    if (!r) return `<section class="box tightBox stack casoBox" aria-labelledby="casoTit"><h2 id="casoTit">Caso real · cheia de maio de 2024</h2>${dias}<p>Carregando os dados…</p></section>`
    const n = r.nivel
    const passo1 = d.id === 'hoje'
      ? '<li><b>Alerta</b><p>Nenhum: o app usa só a leitura ao vivo da FURG.</p></li>'
      : `<li><b>Alerta · ${esc(d.rotulo.slice(0, 5))}/2024</b><p>${esc(d.fato)} <a href="${esc(d.fonte.url)}" target="_blank" rel="noopener">Fonte: ${esc(d.fonte.nome)}</a></p></li>`
    const passo2 = `<li><b>Nível do Canal São Gonçalo</b><p class="casoNum">${n ? `<strong>${metros(n.valor_m)}</strong> · ${d.id === 'hoje' ? esc(n.texto) : 'medido em ' + esc(d.rotulo.slice(0, 5)) + '/2024, imprensa da época'}` : 'Sem leitura recente da FURG agora.'}</p></li>`
    const area = r.alto + r.dique
    const passo3 = `<li><b>Cruzamento com o terreno</b><p>O mesmo cálculo de um alerta real: casas com terreno até esse nível, fora e atrás do dique (modelo de terreno do kit).</p>
<p class="casoNum">${area ? `<strong>${r.alto} bairros com risco alto</strong> e <strong>${r.dique} com risco se o dique falhar</strong>.` : '<strong>A água não chega às casas</strong>: nenhum bairro com risco.'} O mapa mostra.</p></li>`
    let passo4 = ''
    if (d.id !== 'hoje') {
      const loc = Object.keys(ALERTA_0705), locNa = loc.filter(c => { const b = S.porCode.get(c); return b && classe(b, r.i) !== 'nada' })
      passo4 = `<li><b>Conferência com o que alagou</b><p>Gabarito: lista oficial de endereços alagados em 2024 (kit do HackaPel), contada por bairro. A previsão acima não usa essa lista.</p>
<p class="casoNum">Dos <strong>${r.alagaram} bairros que alagaram</strong>, <strong>${r.naArea} estavam na área apontada</strong>, com <strong>${pct(r.domTotal ? r.domNaArea / r.domTotal * 100 : 0)} dos ${nf(r.domTotal)} domicílios alagados</strong>.</p>
${d.id === '0705' ? `<p>As ${loc.length} localidades do alerta da prefeitura que existem no mapa: <strong>${locNa.length} de ${loc.length} na área apontada</strong>.</p>` : ''}
<div class="tools">${botao(S.gabarito ? 'Mostrando no mapa o que alagou' : 'Mostrar no mapa o que alagou', 'data-caso="gabarito"', S.gabarito)}</div></li>`
    }
    const z = S.porCode.get(S.morador)
    const cartao = z && G.eloRisco && G.eloRisco.cartao ? G.eloRisco.cartao({ code: z.code, name: z.nome, area: z.macro }, null, false) : ''
    const passo5 = `<li><b>O que o morador vê</b><div class="casoDias" role="group" aria-label="Bairro do morador">${MORADORES.map(([c, nome]) => botao(esc(nome), `data-caso-morador="${c}"`, c === S.morador)).join('')}</div>${cartao}</li>`
    return `<section class="box tightBox stack casoBox" aria-labelledby="casoTit"><h2 id="casoTit">Caso real · cheia de maio de 2024</h2>
<p><span class="casoSelo">Caso de apresentação · nada é enviado ao cidadão</span></p>${dias}
<ol class="casoPassos">${passo1}${passo2}${passo3}${passo4}${passo5}</ol>
<div class="tools"><button type="button" class="link" data-caso="sair">Sair do caso</button></div></section>`
  }

  function tabela() {
    if (!S.ativo || S.dia === 'hoje') return ''
    const r = conta()
    if (!r) return ''
    const lin = r.linhas.map(x => `<tr><td>${esc(x.b.nome)}</td><td>${ROTULO[x.k]}</td><td class="n">${nf(x.fora)}</td><td class="n">${nf(x.atras)}</td><td class="n">${x.a24 ? nf(x.a24) : '—'}</td></tr>`).join('')
    return `<section class="panel box stack" id="casoConf" aria-labelledby="casoConfTit"><details><summary><h2 id="casoConfTit" style="display:inline">Conferir bairro a bairro · ${r.linhas.length} bairros</h2></summary>
<p class="muted">Nível de ${metros(r.nivel.valor_m)} (linha de ${metros(S.cen.niveis_m[r.i] ?? r.nivel.valor_m)} da tabela de terreno). Bairros apontados pelo app ou que alagaram em 2024, do que mais alagou para o que menos.</p>
<div class="casoTabelaRola"><table class="casoTabela"><thead><tr><th>Bairro</th><th>Apontado pelo app</th><th class="n">Domicílios até o nível, fora do dique</th><th class="n">Atrás do dique</th><th class="n">Alagados em 2024 (lista oficial)</th></tr></thead><tbody>${lin}</tbody></table></div>
<p class="muted">Fontes: terreno e endereços do kit do HackaPel (modelo de terreno de 2015 e Censo 2022, contados por bairro); nível do canal pela imprensa da época. Refazer: <code>dados/auditar_cheia_2024.py</code> e <code>AUDITORIA-CHEIA-2024.md</code>.</p></details></section>`
  }

  function encaixar(st) {
    if (!st || !st.isManager || st.page !== ABA) return
    estilo()
    const painel = document.querySelector('#content .dashboard>section.panel')
    if (!painel) return
    document.querySelectorAll('#content .casoBox, #content #casoConf').forEach(n => n.remove()) // o gancho pode rodar mais de uma vez por desenho
    const atlas = painel.querySelector(':scope>.atlas')
    const div = document.createElement('div')
    div.innerHTML = caixa()
    const box = div.firstElementChild
    if (atlas) atlas.after(box); else painel.prepend(box)
    const t = tabela()
    if (t) { const d2 = document.createElement('div'); d2.innerHTML = t; painel.closest('.dashboard').after(d2.firstElementChild) }
    if (S.foco) { const b = document.querySelector(S.foco); if (b) b.focus({ preventScroll: true }); S.foco = null }
  }

  function mudar(fn, foco) {
    fn()
    S.foco = foco
    if (G.eloApp) G.eloApp.refresh()
  }
  document.addEventListener('click', ev => {
    const t = ev.target.closest && ev.target.closest('[data-caso],[data-caso-dia],[data-caso-morador]')
    if (!t || !document.getElementById('elo') || !document.getElementById('elo').contains(t)) return
    ev.preventDefault()
    if (t.dataset.casoDia) return mudar(() => { S.dia = t.dataset.casoDia }, `[data-caso-dia="${t.dataset.casoDia}"]`)
    if (t.dataset.casoMorador) return mudar(() => { S.morador = t.dataset.casoMorador }, `[data-caso-morador="${t.dataset.casoMorador}"]`)
    const a = t.dataset.caso
    if (a === 'ligar') {
      // o histórico no mapa mostraria o resultado de 2024: desliga para ver só a previsão
      const h = document.getElementById('historyLayer')
      if (h && h.checked) h.click()
      return mudar(() => { S.ativo = true; S.dia = '0705'; S.gabarito = false }, '[data-caso-dia="0705"]')
    }
    if (a === 'sair') return mudar(() => { S.ativo = false; S.gabarito = false }, '[data-caso="ligar"]')
    if (a === 'gabarito') return mudar(() => { S.gabarito = !S.gabarito }, '[data-caso="gabarito"]')
  })

  G.eloCaso = { ativo: ligado, contexto, css, legenda }
  G.eloExt = G.eloExt || { afterRender: [] }
  G.eloExt.afterRender.push(encaixar)
})()
