// chamados.js: aba "Mapa" do painel do gestor (Elo) e dados de chamados para a aba Info.
// Mostra os pedidos de ajuda abertos por bairro: cada bairro fica na cor da maior prioridade
// entre os seus chamados, com um círculo e o número de chamados em branco.
// Por enquanto os chamados são de exemplo (dados/exemplo/chamados.json); na integração com a
// triagem por WhatsApp, basta trocar a origem em carregar().
(function () {
  'use strict'

  const ext = window.eloExt = window.eloExt || { afterRender: [] }
  if (!Array.isArray(ext.afterRender)) ext.afterRender = []

  const ID = 'eloChamados'
  const ORDEM = ['critica', 'alta', 'media', 'baixa']
  const NOME = { critica: 'Crítica', alta: 'Alta', media: 'Média', baixa: 'Baixa' }
  const COR = { critica: '#c0262d', alta: '#d9480f', media: '#a86b00', baixa: '#2f6fb3' }
  const STATUS = { aberto: 'Aberto', em_atendimento: 'Em atendimento', concluido: 'Concluído' }
  const S = { dados: null, erro: null, pedido: null, bairro: '' }

  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const geo = () => { try { return parent.eloBridge.geo } catch (e) { return null } }
  const hora = iso => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })

  function carregar() {
    if (S.dados) return Promise.resolve(S.dados)
    if (!S.pedido) {
      S.pedido = fetch(new URL('dados/exemplo/chamados.json', location.href), { cache: 'no-cache' })
        .then(r => { if (!r.ok) throw new Error('Erro ' + r.status); return r.json() })
        .then(j => {
          if (!j || !Array.isArray(j.chamados)) throw new Error('formato de chamados não reconhecido')
          S.dados = j; S.erro = null; return j
        })
        .catch(e => { S.erro = String(e.message || e); S.pedido = null; throw e })
    }
    return S.pedido
  }

  const abertos = () => (S.dados ? S.dados.chamados.filter(c => c.status !== 'concluido') : [])
  const maior = lista => ORDEM.find(p => lista.some(c => c.prioridade === p)) || 'baixa'

  function porBairro(lista) {
    const m = new Map()
    for (const c of lista) { if (!m.has(c.bairro)) m.set(c.bairro, []); m.get(c.bairro).push(c) }
    return m
  }

  function estilo() {
    if (document.getElementById('eloChamadosCss')) return
    const st = document.createElement('style')
    st.id = 'eloChamadosCss'
    const p = '#' + ID
    st.textContent = [
      p + ' .chm{display:grid;gap:14px}',
      p + ' .chmMapa{background:var(--sea);border-radius:12px;overflow:hidden;border:1px solid var(--line)}',
      p + ' .chmZona{fill:var(--land);stroke:var(--edge);stroke-width:1;vector-effect:non-scaling-stroke;cursor:pointer}',
      p + ' .chmZona.tem{fill-opacity:.45}',
      p + ' .chmZona.sel{stroke:var(--text);stroke-width:2.5}',
      p + ' .chmBorda{fill:none;stroke:var(--edge);stroke-width:1.5;vector-effect:non-scaling-stroke;pointer-events:none}',
      p + ' .chmPino{cursor:pointer}',
      p + ' .chmPino text{fill:#fff;font-weight:700;text-anchor:middle;dominant-baseline:central;pointer-events:none;font-family:inherit}',
      p + ' .chmLeg{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:.9em}',
      p + ' .chmLeg span{display:inline-flex;align-items:center;gap:6px}',
      p + ' .chmLeg i{width:14px;height:14px;border-radius:50%;display:inline-block}',
      p + ' .chmResumo{display:flex;flex-wrap:wrap;gap:8px}',
      p + ' .chmResumo b{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;color:#fff;font-weight:600}',
      p + ' .chmLista{display:grid;gap:8px}',
      p + ' .chmItem{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:4px 10px;align-items:center;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--card)}',
      p + ' .chmItem small{color:var(--muted)}',
      p + ' .chmMais{display:none}',
      // Computador: os chamados em grade (mais registros por tela, com origem e data). Celular: continua em lista.
      '@media (min-width:720px){' +
        p + ' .chmLista{grid-template-columns:repeat(auto-fill,minmax(250px,1fr))}' +
        p + ' .chmItem{grid-template-columns:auto 1fr;align-items:start;align-content:start}' +
        p + ' .chmItem .chmTag{justify-self:start}' +
        p + ' .chmItem .chmSt{grid-row:1;grid-column:2;text-align:right}' +
        p + ' .chmItem .chmTxt{grid-column:1/-1;grid-row:2}' +
        p + ' .chmMais{display:block;margin-top:4px}' +
      '}',
      p + ' .chmTag{padding:2px 8px;border-radius:999px;color:#fff;font-size:.82em;font-weight:600}',
      p + ' .chmTopo{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}',
      p + ' .chmFiltro{display:grid;gap:4px;font-weight:600}',
      p + ' .chmFiltro small{font-weight:400}'
    ].join('\n')
    document.head.appendChild(st)
  }

  // Enquadra os bairros com chamados, com folga, sem cortar a cidade demais.
  function enquadrar(g, codigos) {
    const zs = g.zones.filter(z => codigos.has(z.code))
    if (!zs.length) return '-50 -55 1300 960'
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const z of zs) { x0 = Math.min(x0, z.box[0]); y0 = Math.min(y0, z.box[1]); x1 = Math.max(x1, z.box[0] + z.box[2]); y1 = Math.max(y1, z.box[1] + z.box[3]) }
    let w = x1 - x0 + 160, h = y1 - y0 + 160
    const r = 1300 / 960
    if (w / h < r) w = h * r; else h = w / r
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
    return [cx - w / 2, cy - h / 2, w, h].map(v => Math.round(v)).join(' ')
  }

  function mapa(g, grupos) {
    const vb = enquadrar(g, new Set(grupos.keys()))
    const vbw = Number(vb.split(' ')[2]), k = vbw / 1300 // tamanho do pino acompanha o enquadramento; com zoom, mapa-gestos.js mantém o tamanho na tela
    const zonas = g.zones.slice().sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3]).map(z => {
      const lista = grupos.get(z.code)
      const cor = lista ? COR[maior(lista)] : ''
      return `<path d="${z.shape}" class="chmZona${lista ? ' tem' : ''}${S.bairro === z.code ? ' sel' : ''}" data-chm="${z.code}"${cor ? ` style="fill:${cor}"` : ''}><title>${esc(z.name)}${lista ? ' · ' + lista.length + (lista.length === 1 ? ' chamado' : ' chamados') : ''}</title></path>`
    }).join('')
    const pinos = [...grupos.entries()].map(([code, lista]) => {
      const z = g.zones.find(q => q.code === code)
      if (!z) return ''
      const n = lista.length, r = (n > 9 ? 25 : 21) * k
      return `<g class="chmPino" data-chm="${code}" data-fixo="${z.x} ${z.y}" data-fixo-w="${vbw}"><title>${esc(z.name)}: ${n} ${n === 1 ? 'chamado' : 'chamados'} · maior prioridade ${NOME[maior(lista)].toLowerCase()}</title>` +
        `<circle cx="${z.x}" cy="${z.y}" r="${r.toFixed(1)}" fill="${COR[maior(lista)]}" stroke="#fff" stroke-width="${(3 * k).toFixed(1)}"/>` +
        `<text x="${z.x}" y="${z.y}" font-size="${(r * 1.05).toFixed(1)}">${n}</text></g>`
    }).join('')
    const total = [...grupos.values()].reduce((a, l) => a + l.length, 0)
    return `<div class="chmMapa atlas eloAtlas"><svg data-mapa="chamados" viewBox="${vb}" role="img" aria-label="Mapa de Pelotas com ${total} chamados abertos em ${grupos.size} bairros. A lista abaixo traz os mesmos dados.">` +
      zonas + `<path d="${g.borders}" class="chmBorda"/>` + pinos + '</svg></div>'
  }

  function tag(p) { return `<span class="chmTag" style="background:${COR[p]}">${NOME[p]}</span>` }

  function html() {
    const g = geo()
    if (S.erro) return `<section class="panel box"><p class="alert">Não foi possível carregar os chamados: ${esc(S.erro)}</p></section>`
    if (!S.dados || !g) return '<section class="panel box"><p class="muted">Carregando chamados…</p></section>'
    const lista = abertos(), grupos = porBairro(lista)
    const cont = p => lista.filter(c => c.prioridade === p).length
    const sel = S.bairro && grupos.has(S.bairro) ? S.bairro : ''
    const mostrar = (sel ? grupos.get(sel) : lista).slice().sort((a, b) => ORDEM.indexOf(a.prioridade) - ORDEM.indexOf(b.prioridade) || a.aberto_em.localeCompare(b.aberto_em))
    const nomeSel = sel ? g.zones.find(z => z.code === sel)?.name : ''
    return '<div class="chm">' +
      `<section class="panel box stack"><div class="chmTopo"><h2>${lista.length} chamados abertos em ${grupos.size} bairros</h2>${S.dados.exemplo ? '<small class="muted">Dados de exemplo</small>' : ''}</div>` +
      `<div class="chmResumo">${ORDEM.map(p => `<b style="background:${COR[p]}">${NOME[p]} · ${cont(p)}</b>`).join('')}</div>` +
      mapa(g, grupos) +
      `<div class="chmLeg" aria-hidden="true">${ORDEM.map(p => `<span><i style="background:${COR[p]}"></i>${NOME[p]}</span>`).join('')}<span class="muted">O bairro fica na cor da maior prioridade; o número é a quantidade de chamados.</span></div></section>` +
      `<section class="panel box stack"><div class="chmTopo"><h2>${sel ? esc(nomeSel) : 'Todos os bairros'}</h2>${sel ? '<button type="button" class="second" data-chm="">Ver todos</button>' : ''}</div>` +
      `<label class="chmFiltro">Filtrar por bairro <small class="muted">(ou toque num bairro do mapa)</small><select data-chm-filtro><option value="">Todos os bairros (${lista.length})</option>${[...grupos.entries()].map(([code, l]) => [code, g.zones.find(z => z.code === code)?.name || code, l.length]).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')).map(([code, nome, n]) => `<option value="${esc(code)}"${code === sel ? ' selected' : ''}>${esc(nome)} (${n})</option>`).join('')}</select></label>` +
      `<div class="chmLista">${mostrar.map(c => `<div class="chmItem">${tag(c.prioridade)}<span class="chmTxt"><strong>${esc(c.tipo)}</strong><br><small>${esc(c.bairro_nome)} · ${c.pessoas} ${c.pessoas === 1 ? 'pessoa' : 'pessoas'} · ${esc(c.protocolo)}</small>${c.origem ? `<small class="chmMais">Origem: ${esc(c.origem)}</small>` : ''}</span><small class="chmSt">${STATUS[c.status] || esc(c.status)}<br>${hora(c.aberto_em)}</small></div>`).join('') || '<p class="muted">Nenhum chamado aberto.</p>'}</div></section>` +
      '</div>'
  }

  function pintar() {
    const c = document.getElementById(ID)
    if (!c) return
    estilo()
    c.innerHTML = html()
    if (!c._chmLigado) {
      c._chmLigado = true
      // o novo HTML troca os controles: devolve o foco ao filtro quando a ação veio do teclado/botão
      const refocar = () => { const f = c.querySelector('[data-chm-filtro]'); if (f) f.focus() }
      c.addEventListener('click', ev => {
        const t = ev.target && ev.target.closest && ev.target.closest('[data-chm]')
        if (!t) return
        const code = t.getAttribute('data-chm')
        S.bairro = code && S.bairro !== code ? code : ''
        pintar()
        if (t.tagName === 'BUTTON') refocar()
      })
      c.addEventListener('change', ev => {
        const f = ev.target && ev.target.closest && ev.target.closest('[data-chm-filtro]')
        if (!f) return
        S.bairro = f.value
        pintar()
        refocar()
      })
    }
    if (!S.dados && !S.erro) carregar().then(pintar, pintar)
  }

  ext.afterRender.push(function (st) {
    if (!st || !st.isManager) return
    pintar()
  })
  window.eloChamados = { carregar, dadosAgora: () => S.dados, ORDEM, NOME, COR, STATUS }
})()
