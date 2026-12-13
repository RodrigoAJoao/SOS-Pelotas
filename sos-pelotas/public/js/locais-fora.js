// locais-fora.js: locais padrão (escolas, saúde, postos, igrejas, mercados) que o gestor retira da lista do cidadão,
// por exemplo uma escola alagada ou um posto fechado. A lista fica no servidor (estado.locais_fora) e o cidadão a
// recebe com os alertas, inclusive para usar sem internet. Cada local é identificado por "nome|bairro|x|y".
// Expõe window.eloLocaisFora = { chave, fora, painel }.
(function () {
  'use strict'
  const isManager = document.body && document.body.dataset.role === 'gestor'
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  // nome e bairro não bastam: há postos e mercados com o mesmo nome no mesmo bairro; a posição no mapa desempata
  const chave = p => `${p.name}|${p.code}|${Math.round(p.x)}|${Math.round(p.y)}`
  const api = () => window.eloApi
  const lista = () => {
    const e = api() && typeof api().estado === 'function' ? api().estado() : null
    return e && Array.isArray(e.locais_fora) ? e.locais_fora.filter(x => x && typeof x.chave === 'string') : []
  }
  let cache = { ref: null, set: new Set() }
  function conjunto() {
    const l = lista()
    if (cache.ref !== l) cache = { ref: l, set: new Set(l.map(x => x.chave)) }
    return cache.set
  }
  const fora = p => !!p && conjunto().has(chave(p))

  // ---- painel do gestor (aba Apoio) ----
  const F = { bairro: '', busca: '', msg: '', erro: false, enviando: false }
  const pontos = () => (window.eloPontos && Array.isArray(window.eloPontos.todos) ? window.eloPontos.todos : [])
  const bairroDe = code => (window.eloPontos && typeof window.eloPontos.bairroDe === 'function' ? window.eloPontos.bairroDe(code) : '')
  const sub = p => [p.rua, bairroDe(p.code)].filter(Boolean).join(' · ')
  const online = () => { const s = api() && typeof api().status === 'function' ? api().status() : null; return !!(s && s.online) }

  function linha(p, retirado) {
    const k = esc(chave(p))
    return `<li class="foraItem${retirado ? ' foraRetirado' : ''}"><span><strong>${esc(p.name)}</strong><small>${esc(sub(p))}</small><small>${esc(p.kind)}</small></span>` +
      `<button type="button" class="${retirado ? 'second' : 'link'}" data-fora="${k}" ${F.enviando || !online() ? 'disabled' : ''}>${retirado ? 'Devolver à lista' : 'Retirar da lista'}</button></li>`
  }
  function listaFiltrada() {
    const b = F.bairro, q = F.busca.trim().toLowerCase(), set = conjunto()
    const todos = pontos().filter(p => !set.has(chave(p)) && (!b || p.code === b) && (!q || p.name.toLowerCase().includes(q)))
      .sort((a, c) => a.name.localeCompare(c.name, 'pt-BR'))
    return { todos, mostrados: todos.slice(0, 40) }
  }
  function corpoLista() {
    if (!F.bairro && !F.busca.trim()) return '<p class="muted">Escolha um bairro ou busque pelo nome para ver os locais.</p>'
    const { todos, mostrados } = listaFiltrada()
    if (!todos.length) return '<p class="muted">Nenhum local encontrado.</p>'
    return `<ul class="foraLista">${mostrados.map(p => linha(p, false)).join('')}</ul>` +
      (todos.length > mostrados.length ? `<p class="muted">Mostrando ${mostrados.length} de ${todos.length}. Refine a busca.</p>` : '')
  }
  function painel() {
    if (!isManager) return ''
    estilo()
    const set = conjunto(), retirados = pontos().filter(p => set.has(chave(p))).sort((a, c) => a.name.localeCompare(c.name, 'pt-BR'))
    const bairros = [...new Map(pontos().map(p => [p.code, bairroDe(p.code) || p.code])).entries()].sort((a, c) => a[1].localeCompare(c[1], 'pt-BR'))
    return `<section class="panel box stack eloFora" aria-labelledby="eloForaTit"><h2 id="eloForaTit">Locais na lista do cidadão</h2>
<p class="muted">Escolas, saúde, postos, igrejas e mercados que o cidadão vê na aba Abrigo e no mapa. Retire o que não deve ser procurado agora, como uma escola alagada ou um posto fechado. Vale para todos os aparelhos, inclusive sem internet depois que receberem a lista.</p>
${online() ? '' : '<p class="alert">Sem conexão com o servidor: não dá para mudar a lista agora.</p>'}
<h3>Retirados · ${retirados.length}</h3>${retirados.length ? `<ul class="foraLista">${retirados.map(p => linha(p, true)).join('')}</ul>` : '<p class="muted">Nenhum local retirado.</p>'}
<h3>Retirar um local</h3><div class="foraFiltro"><label>Bairro<select id="eloForaBairro"><option value="">Todos</option>${bairros.map(([c, n]) => `<option value="${esc(c)}" ${c === F.bairro ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
<label>Nome<input id="eloForaBusca" type="search" value="${esc(F.busca)}" placeholder="Ex.: escola, UBS, posto"></label></div>
<div id="eloForaLista">${corpoLista()}</div><p id="eloForaMsg" role="status" class="${F.erro ? 'alert' : 'muted'}">${esc(F.msg)}</p></section>`
  }

  async function alternar(k) {
    if (F.enviando) return
    const atual = lista(), retirar = !atual.some(x => x.chave === k)
    const p = pontos().find(q => chave(q) === k)
    const nova = retirar ? atual.concat([{ chave: k, nome: p ? p.name : '', em: new Date().toISOString() }]) : atual.filter(x => x.chave !== k)
    F.enviando = true; F.msg = 'Enviando…'; F.erro = false; refazer()
    try {
      await api().send('PUT', '/api/locais-fora', nova)
      await api().sincronizar()
      F.msg = (p ? p.name : 'Local') + (retirar ? ' saiu da lista do cidadão.' : ' voltou para a lista do cidadão.')
    } catch (e) {
      F.erro = true; F.msg = 'Não deu para enviar: ' + String(e && e.message || e)
    } finally { F.enviando = false; refazer() }
  }
  function refazer() { if (window.eloApp && typeof window.eloApp.refresh === 'function') window.eloApp.refresh() }

  function estilo() {
    if (document.getElementById('eloForaCss')) return
    const P = 'html body #elo#elo'
    const st = document.createElement('style'); st.id = 'eloForaCss'
    st.textContent = `${P} .eloFora h3{margin:6px 0 0;font-size:1em}${P} .foraLista{list-style:none;margin:0;padding:0;display:grid;gap:6px}` +
      `${P} .foraItem{display:flex;justify-content:space-between;align-items:center;gap:10px;border:1px solid var(--line);border-radius:8px;padding:8px 10px}` +
      `${P} .foraItem span{display:grid;gap:1px}${P} .foraItem small{color:var(--muted)}${P} .foraRetirado{background:#fdeef3;border-color:#e7a9bc}` +
      `${P} .foraFiltro{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px}${P} #eloForaMsg:empty{display:none}`
    document.head.appendChild(st)
  }

  if (isManager) {
    document.addEventListener('click', ev => {
      const b = ev.target && ev.target.closest ? ev.target.closest('[data-fora]') : null
      if (b && !b.disabled) alternar(b.dataset.fora)
    })
    // filtro: troca só a lista, sem redesenhar a página (o foco fica no campo)
    const filtrar = ev => {
      const t = ev.target
      if (!t || (t.id !== 'eloForaBairro' && t.id !== 'eloForaBusca')) return
      if (t.id === 'eloForaBairro') F.bairro = t.value; else F.busca = t.value
      const c = document.getElementById('eloForaLista'); if (c) c.innerHTML = corpoLista()
    }
    document.addEventListener('input', filtrar)
    document.addEventListener('change', filtrar)
  } else {
    // cidadão: quando a lista muda no servidor, redesenha (o app só redesenha sozinho quando mudam alertas ou abrigos)
    let assinatura = null
    const ver = () => {
      const a = JSON.stringify([...conjunto()].sort())
      if (assinatura !== null && a !== assinatura) refazer()
      assinatura = a
    }
    try { if (api() && typeof api().onChange === 'function') api().onChange(ver) } catch (e) { }
    ver()
  }

  window.eloLocaisFora = { chave, fora, painel }
})()
