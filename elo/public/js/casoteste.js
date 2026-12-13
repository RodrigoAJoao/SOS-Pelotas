// casoteste.js: caso de teste na aba Info do gestor, para conferir a olho se o cruzamento funciona.
// "Hoje" usa o maior nível medido pela FURG nas últimas 24 horas; "Cheia de 2024" usa o nível publicado num
// dia da cheia. Nos dois, o servidor cruza o nível só com a altura do terreno e o dique (a mesma análise dos
// alertas) e devolve a área de risco. Em 2024, ela é comparada com a lista oficial de áreas alagadas.
(function () {
  'use strict'

  const ID = 'eloCasoTeste'
  const DIAS = [
    { data: '2024-05-07', rotulo: '07/05/2024 · 2,34 m' },
    { data: '2024-05-12', rotulo: '12/05/2024 · 2,88 m' },
    { data: '2024-05-16', rotulo: '16/05/2024 · 3,0 m' },
    { data: '2024-05-27', rotulo: '27/05/2024 · 3,12 m (pico)' },
  ]
  const CATS = [
    { id: 'acerto', rotulo: 'Área de risco e alagou', cor: '#c0392b', conta: 'acertos' },
    { id: 'sobra', rotulo: 'Área de risco, não alagou', cor: '#f3c58f', conta: 'sobras' },
    { id: 'falta', rotulo: 'Alagou fora da área de risco', cor: '#2f7fb8', conta: 'faltas' },
  ]
  const COR_RISCO = '#c0392b'
  const VALIDADE_HOJE_MS = 5 * 60 * 1000
  const S = { modo: 'hoje', dia: '2024-05-27', aberto: false, cache: new Map(), carregando: null, erro: '' }

  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const nf = (v, d = 0) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v)
  const metros = v => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(v) + ' m'
  const chave = () => (S.modo === 'hoje' ? 'hoje' : S.dia)
  const geo = () => { try { return window.eloApp && window.eloApp.geo } catch (e) { return null } }

  function estilo() {
    if (document.getElementById('eloCasoTesteCss')) return
    const P = '#elo #' + ID
    const st = document.createElement('style')
    st.id = 'eloCasoTesteCss'
    st.textContent = `
${P}{display:grid;gap:12px;min-width:0}
${P} summary{cursor:pointer;list-style:none}
${P} summary::-webkit-details-marker{display:none}
${P} summary h2{display:inline;margin:0}
${P} summary::after{content:' ▸';color:var(--muted)}
${P}[open] summary::after{content:' ▾'}
${P} .ct-tag{font-size:.72em;font-weight:700;padding:2px 8px;border-radius:999px;background:#e6eefb;color:#1f4fa8;margin-left:8px;vertical-align:middle}
${P} .ct-ctl{display:flex;gap:12px 20px;flex-wrap:wrap;align-items:flex-end}
${P} .ct-ctl label{display:grid;gap:4px;font-weight:600}
${P} .ct-ctl label[hidden]{display:none}
${P} .ct-modo{display:inline-flex;border:1px solid var(--line);border-radius:10px;overflow:hidden}
${P} .ct-modo button{border:0;border-radius:0;background:transparent;padding:8px 14px;font-weight:600;cursor:pointer;color:inherit}
${P} .ct-modo button[aria-pressed="true"]{background:var(--p,#663482);color:#fff}
${P} .ct-nota{margin:0}
${P} .ct-res{display:grid;gap:16px;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);align-items:start}
@media (max-width:820px){${P} .ct-res{grid-template-columns:minmax(0,1fr)}}
${P} .ct-mapa svg{width:100%;height:auto;display:block;background:#f7f5fa;border:1px solid var(--line);border-radius:10px}
${P} .ct-mapa path.z{stroke:#c7bfce;stroke-width:.85;fill:#fffeff}
${P} .ct-mapa path.b{fill:none;stroke:#8a749c;stroke-width:1.4;pointer-events:none}
${P} .ct-leg{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:4px}
${P} .ct-leg li{display:flex;gap:8px;align-items:center}
${P} .ct-leg i{display:inline-block;width:16px;height:16px;border-radius:4px;border:1px solid rgba(0,0,0,.25);flex:none}
${P} .ct-cards{display:grid;gap:10px}
${P} .ct-card{border:1px solid var(--line);border-radius:10px;padding:10px 12px;display:grid;gap:2px}
${P} .ct-card b{font-size:1.45em;line-height:1.15;color:var(--p,#663482);font-variant-numeric:tabular-nums}
${P} .ct-card.ok b{color:#16723f}
${P} .ct-card p{margin:0}
${P} .ct-tab{width:100%;border-collapse:collapse;font-size:.92em}
${P} .ct-tab th,${P} .ct-tab td{padding:5px 6px;border-bottom:1px solid var(--line);text-align:left}
${P} .ct-tab td.n,${P} .ct-tab th.n{text-align:right;font-variant-numeric:tabular-nums}
${P} .ct-tab i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:middle}
${P} .ct-muted{color:var(--muted);font-size:.9em;margin:0}`
    document.head.appendChild(st)
  }

  function pedir(forcar) {
    const k = chave()
    const guardado = S.cache.get(k)
    const velho = guardado && k === 'hoje' && Date.now() - guardado.em > VALIDADE_HOJE_MS
    if ((guardado && !velho && !forcar) || S.carregando === k) return
    S.carregando = k; S.erro = ''
    const u = new URL('api/caso-teste?data=' + encodeURIComponent(k), location.href)
    fetch(u, { cache: 'no-store' })
      .then(r => r.json().then(j => { if (!r.ok) throw new Error((j && j.erro) || 'HTTP ' + r.status); return j }))
      .then(j => { S.cache.set(k, { em: Date.now(), r: j }) })
      .catch(e => { S.erro = (e && e.message) || 'Não foi possível rodar o caso de teste.' })
      .then(() => { if (S.carregando === k) S.carregando = null; pintar() })
  }

  // categorias por bairro: hoje só "área de risco"; em 2024, a comparação com o que alagou
  function categorias(r) {
    if (r.comparacao) return { por: r.comparacao.por_bairro || {}, lista: CATS.map(c => ({ ...c, n: r.comparacao.bairros[c.conta] })) }
    const por = {}
    for (const c of r.analise.codigos || []) por[c] = 'risco'
    return { por, lista: [{ id: 'risco', rotulo: 'Área de risco com o nível de hoje', cor: COR_RISCO, n: (r.analise.codigos || []).length }] }
  }

  function mapa(r) {
    const g = geo()
    if (!g || !Array.isArray(g.zones)) return '<p class="ct-muted">Mapa indisponível nesta página.</p>'
    const { por, lista } = categorias(r)
    const de = id => lista.find(c => c.id === id)
    const zonas = g.zones.slice().sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])
    const paths = zonas.map(z => {
      const c = de(por[z.code])
      return `<path class="z" d="${esc(z.shape)}"${c ? ` style="fill:${c.cor}"` : ''}><title>${esc(z.name)}: ${esc(c ? c.rotulo : 'fora da área de risco')}</title></path>`
    }).join('')
    const resumo = 'Mapa de Pelotas: ' + lista.map(c => `${c.n} bairros, ${c.rotulo.toLowerCase()}`).join('; ') + '.'
    return `<svg viewBox="-50 -55 1300 960" role="img" aria-label="${esc(resumo)}">${paths}${g.borders ? `<path class="b" d="${esc(g.borders)}"/>` : ''}</svg>
<ul class="ct-leg">${lista.map(c => `<li><i style="background:${c.cor}"></i>${esc(c.rotulo)} · ${nf(c.n)}</li>`).join('')}<li><i style="background:#fffeff"></i>Fora da área de risco</li></ul>`
  }

  const ateDoNivel = r => {
    const n = r.analise.nivel || {}
    return n.nivel_cenario_m != null ? metros(n.nivel_cenario_m) : (r.caso.nivel_m != null ? metros(r.caso.nivel_m) : '')
  }

  function numerosHoje(r) {
    const c = r.caso, a = r.analise, n = (a.codigos || []).length
    if (c.nivel_m == null) return '<div class="ct-cards"><div class="ct-card"><span>Área de risco</span><b>Sem nível</b><p class="ct-muted">A FURG não tem leitura válida nas últimas 24 horas.</p></div></div>'
    const minimo = a.minimo_cenario_m != null ? metros(a.minimo_cenario_m) : '1 m'
    return `<div class="ct-cards">
<div class="ct-card"><span>Nível do canal hoje</span><b>${esc(metros(c.nivel_m))}</b><p class="ct-muted">${nf(c.nivel_cm, 1)} cm, ${esc(c.nota)}${c.medido_em ? ' (' + esc(c.medido_em) + ')' : ''}</p></div>
<div class="ct-card${n ? '' : ' ok'}"><span>Área de risco</span><b>${n ? nf(n) + ' bairros' : 'Nenhum bairro'}</b><p class="ct-muted">${n ? nf(a.domicilios_ate_nivel) + ' domicílios com terreno até ' + esc(ateDoNivel(r)) : 'Nenhum domicílio tem terreno tão baixo: a tabela de terreno começa em ' + esc(minimo) + '.'}</p></div>
</div>${c.parada_desde ? `<p class="ct-muted">O sensor está parado desde ${esc(c.parada_desde)}: a leitura repetida não conta.</p>` : ''}`
  }

  function numeros2024(r) {
    const c = r.comparacao, b = c.bairros, d = c.domicilios, ate = ateDoNivel(r)
    const cards = [
      `<div class="ct-card"><span>Área de risco apontada</span><b>${nf(b.na_lista)} bairros</b><p class="ct-muted">${nf(r.analise.domicilios_ate_nivel)} domicílios com terreno até ${esc(ate)}</p></div>`,
      `<div class="ct-card"><span>O que alagou de verdade</span><b>${nf(b.alagaram)} bairros</b><p class="ct-muted">${nf(d.alagados)} domicílios na lista oficial de áreas alagadas</p></div>`,
      `<div class="ct-card ok"><span>Acertos</span><b>${nf(b.acertos)} de ${nf(b.alagaram)} bairros</b><p class="ct-muted">${nf(d.pct_alagados_na_lista, 1)}% dos domicílios alagados estavam na área de risco</p></div>`,
    ]
    const ap = c.alerta_prefeitura
    const linhas = []
    if (r.caso.data === '2024-05-07') linhas.push(`<p>Alerta da prefeitura neste dia: ${nf(ap.localidades)} localidades. Das ${nf(ap.no_mapa)} que existem no mapa, <b>${nf(ap.na_lista)}</b> estão na área de risco.</p>`)
    if (b.sobras) linhas.push(`<p>Na área de risco, mas não alagaram: ${nf(b.sobras)} bairros. ${nf(c.sobras_dique.atras)} dos ${nf(c.sobras_dique.atras + c.sobras_dique.fora)} domicílios deles com terreno até ${esc(ate)} ficam atrás do dique, que segurou a água ali.</p>`)
    if (b.faltas) {
      const outro = c.faltas.some(f => /^Vila (Peres|Jacob Brod)$/.test(f.nome)) ? " Em Vila Peres e Vila Jacob Brod a água veio de outro curso d'água, com o terreno entre 18 e 20 m." : ''
      linhas.push(`<p>Alagaram fora da área de risco: ${c.faltas.map(f => esc(f.nome) + (f.regiao ? ' (' + esc(f.regiao) + ')' : '')).join(', ')}. Nenhum tem domicílio com terreno até ${esc(ate)}.${outro}</p>`)
    } else linhas.push('<p>Nenhum bairro alagou fora da área de risco.</p>')
    if (r.caso.data !== '2024-05-27') linhas.push('<p class="ct-muted">A lista oficial reúne tudo o que alagou na cheia inteira, até o pico de 27/05. Num dia antes do pico, parte do que ficou fora da área alagou depois, com o canal mais alto.</p>')
    return `<div class="ct-cards">${cards.join('')}</div>${linhas.join('')}`
  }

  function tabela(r) {
    const t = r.comparacao.tabela || []
    const de = id => CATS.find(c => c.id === id) || {}
    return `<details><summary>Conferir bairro a bairro (${nf(t.length)} bairros)</summary>
<div class="tablewrap"><table class="ct-tab"><caption class="ct-muted" style="text-align:left">Domicílios com terreno até ${esc(ateDoNivel(r))} e domicílios na lista oficial de áreas alagadas em 2024</caption>
<thead><tr><th scope="col">Bairro</th><th scope="col">Resultado</th><th scope="col" class="n">Fora do dique</th><th scope="col" class="n">Atrás do dique</th><th scope="col" class="n">Alagaram em 2024</th></tr></thead>
<tbody>${t.map(x => `<tr><th scope="row">${esc(x.nome)}${x.regiao ? ` <span class="ct-muted">· ${esc(x.regiao)}</span>` : ''}</th><td><i style="background:${de(x.categoria).cor}"></i>${esc(de(x.categoria).rotulo)}</td><td class="n">${nf(x.fora_dique)}</td><td class="n">${nf(x.atras_dique)}</td><td class="n">${nf(x.alagou_2024)}</td></tr>`).join('')}</tbody></table></div></details>`
  }

  function corpo() {
    const g = S.cache.get(chave()), r = g && g.r
    if (S.erro && !r) return `<p class="alert" role="status">${esc(S.erro)}</p><button type="button" class="second" data-ct="tentar">Tentar de novo</button>`
    if (!r) return '<p class="ct-muted" role="status">Cruzando o nível do canal com a altura do terreno…</p>'
    const c = r.caso
    const topo = r.comparacao
      ? `<p class="ct-nota">${esc(c.nota.charAt(0).toUpperCase() + c.nota.slice(1))}. Fonte: ${esc(c.fonte)}.</p>
<p class="ct-muted">O sistema recebe só o nível do canal daquele dia e cruza com a altura do terreno e o dique: não sabe o que alagou. As cores comparam a área de risco com a lista oficial de áreas alagadas em 2024.</p>`
      : '<p class="ct-nota">Nível medido hoje na estação Pelotas da FURG/CIEX (referência Imbituba), cruzado com a altura do terreno e o dique.</p>'
    return `${topo}
<div class="ct-res"><div class="ct-mapa">${mapa(r)}</div><div>${r.comparacao ? numeros2024(r) : numerosHoje(r)}</div></div>
${r.comparacao ? tabela(r) : ''}
<details><summary>Dados usados neste cálculo</summary><ul>${(r.bases_usadas || []).map(b => `<li>${esc(b)}</li>`).join('')}</ul></details>
<p class="ct-muted">Contagem por altura do terreno, por bairro; não é mancha de inundação. A referência de altura do terreno não foi confirmada${r.comparacao ? ', e os níveis de 2024 vêm da imprensa' : ''}. Detalhes em AUDITORIA-CHEIA-2024.md.</p>`
  }

  function html() {
    return `<summary><h2>Caso de teste: hoje e a cheia de 2024</h2><span class="ct-tag">Para conferir</span></summary>
<p class="ct-muted">O mesmo cálculo dos alertas, com dois níveis do canal: o medido hoje pela FURG e o de um dia da cheia de maio de 2024.</p>
<div class="ct-ctl">
 <div><span id="ctModoRot" style="display:block;font-weight:600;margin-bottom:4px">Nível do canal</span>
 <div class="ct-modo" role="group" aria-labelledby="ctModoRot">
  <button type="button" data-ct="modo" data-v="hoje" aria-pressed="${S.modo === 'hoje'}">Hoje (FURG ao vivo)</button>
  <button type="button" data-ct="modo" data-v="2024" aria-pressed="${S.modo === '2024'}">Cheia de 2024</button>
 </div></div>
 <label for="ctDia"${S.modo === 'hoje' ? ' hidden' : ''}>Dia da cheia<select id="ctDia">${DIAS.map(d => `<option value="${d.data}"${d.data === S.dia ? ' selected' : ''}>${esc(d.rotulo)}</option>`).join('')}</select></label>
</div>
<div id="ctCorpo" aria-live="polite">${corpo()}</div>`
  }

  function pintar() {
    const info = document.getElementById('eloSituacao')
    if (!info) return
    estilo()
    let el = document.getElementById(ID)
    if (!el) {
      el = document.createElement('details')
      el.id = ID
      el.className = 'panel box'
      el.open = S.aberto
      info.parentNode.insertBefore(el, info)
      el.addEventListener('toggle', () => { S.aberto = el.open; if (el.open) { pedir(); pintar() } })
      el.addEventListener('change', ev => { if (ev.target && ev.target.id === 'ctDia') { S.dia = ev.target.value; pedir(); pintar() } })
      el.addEventListener('click', ev => {
        const b = ev.target && ev.target.closest && ev.target.closest('[data-ct]')
        if (!b) return
        if (b.getAttribute('data-ct') === 'modo') { S.modo = b.getAttribute('data-v'); pedir(); pintar() }
        if (b.getAttribute('data-ct') === 'tentar') { S.erro = ''; pedir(true); pintar() }
      })
      el.innerHTML = html()
    } else {
      // só o que muda: botões, seletor do dia e o corpo (o seletor fica, para não perder o foco)
      el.querySelectorAll('[data-ct="modo"]').forEach(b => b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === S.modo)))
      const rot = el.querySelector('label[for="ctDia"]'); if (rot) rot.hidden = S.modo === 'hoje'
      const sel = el.querySelector('#ctDia'); if (sel && sel.value !== S.dia) sel.value = S.dia
      const c = el.querySelector('#ctCorpo'); if (c) c.innerHTML = corpo()
    }
    if (S.aberto) pedir()
  }

  window.eloExt = window.eloExt || { afterRender: [] }
  if (!Array.isArray(window.eloExt.afterRender)) window.eloExt.afterRender = []
  window.eloExt.afterRender.push(function () { pintar() })
})()
