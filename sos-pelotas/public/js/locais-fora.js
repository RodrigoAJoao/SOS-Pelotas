// locais-fora.js: locais padrão (escolas, saúde, postos, igrejas, mercados) que o gestor retira da lista do cidadão,
// por exemplo uma escola alagada ou um posto fechado. A lista fica no servidor (estado.locais_fora) e o cidadão a
// recebe com os alertas, inclusive para usar sem internet. Cada local é identificado por "nome|bairro|x|y".
// O gestor também define a situação de um local padrão como ponto de apoio (aberto, lotado ou fechado), quantas
// pessoas estão lá e o que tem no local: vira um abrigo na mesma lista do cadastro (seg-abrigos-v1, que a
// sincronização envia ao servidor), ligado ao local por "origem". Aberto ou lotado, o cidadão vê o abrigo (com a
// situação e a descrição) no lugar do local padrão; fechado, o local volta à lista padrão.
// Expõe window.eloLocaisFora = { chave, fora, painel, abrir, abrigoDe, situacao }.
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
  // abrigos da lista do cadastro (a mesma do gestor e a que o cidadão recebe do servidor)
  const chaveAbrigos = () => (window.eloApp && window.eloApp.keys && window.eloApp.keys.houseKey) || 'seg-abrigos-v1'
  let cacheAb = { txt: null, porOrigem: new Map() }
  function abrigos() {
    let txt = '[]'
    try { txt = localStorage.getItem(chaveAbrigos()) || '[]' } catch (e) { }
    if (txt !== cacheAb.txt) {
      let l = []
      try { l = JSON.parse(txt) } catch (e) { }
      cacheAb = { txt, lista: Array.isArray(l) ? l : [], porOrigem: new Map((Array.isArray(l) ? l : []).filter(r => r && r.origem).map(r => [r.origem, r])) }
    }
    return cacheAb
  }
  const abrigoDe = p => (p ? abrigos().porOrigem.get(chave(p)) || null : null)
  const vale = r => !!r && r.open && !r.blocked && Date.parse(String(r.until || '') + ':00-03:00') > Date.now()
  const SITUACOES = { aberto: 'Abrigo aberto', lotado: 'Abrigo lotado', fechado: 'Abrigo fechado' }
  const situacaoDe = r => !r ? '' : r.situacao && SITUACOES[r.situacao] ? r.situacao : r.open ? 'aberto' : 'fechado'
  /** Texto curto da situação do ponto de apoio ('' se o local não é abrigo). */
  const situacao = r => {
    if (!r) return ''
    const t = SITUACOES[situacaoDe(r)] || ''
    return t + (r.used > 0 ? ` · ${r.used} ${r.used === 1 ? 'pessoa' : 'pessoas'}` : '')
  }
  // fora da lista padrão: retirado pelo gestor, ou trocado por um abrigo válido feito a partir dele
  const fora = p => !!p && (conjunto().has(chave(p)) || vale(abrigoDe(p)))

  // ---- painel do gestor (aba Apoio) ----
  const F = { bairro: '', busca: '', msg: '', erro: false, enviando: false }
  const pontos = () => (window.eloPontos && Array.isArray(window.eloPontos.todos) ? window.eloPontos.todos : [])
  const bairroDe = code => (window.eloPontos && typeof window.eloPontos.bairroDe === 'function' ? window.eloPontos.bairroDe(code) : '')
  const sub = p => [p.rua, bairroDe(p.code)].filter(Boolean).join(' · ')
  const online = () => { const s = api() && typeof api().status === 'function' ? api().status() : null; return !!(s && s.online) }

  function linha(p, retirado) {
    const k = esc(chave(p))
    const ab = retirado ? null : abrigoDe(p)
    return `<li class="foraItem${retirado ? ' foraRetirado' : ''}${vale(ab) ? ' foraAbrigo' : ''}"><span><strong>${esc(p.name)}</strong><small>${esc(sub(p))}</small><small>${esc(p.kind)}</small>` +
      `${ab ? `<small class="foraAbrigoTxt">${esc(situacao(ab))}${ab.descricao ? ' · ' + esc(ab.descricao) : ''}</small>` : ''}</span><span class="foraBotoes">` +
      `${retirado ? '' : `<button type="button" class="second" data-abrigo="${k}" aria-haspopup="dialog">Situação</button>`}` +
      `<button type="button" class="${retirado ? 'second' : 'link'}" data-fora="${k}" ${F.enviando || !online() ? 'disabled' : ''}>${retirado ? 'Devolver à lista' : 'Retirar da lista'}</button></span></li>`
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
    const marcados = pontos().filter(p => !set.has(chave(p)) && abrigoDe(p)).sort((a, c) => a.name.localeCompare(c.name, 'pt-BR'))
    const bairros = [...new Map(pontos().map(p => [p.code, bairroDe(p.code) || p.code])).entries()].sort((a, c) => a[1].localeCompare(c[1], 'pt-BR'))
    return `<section class="panel box stack eloFora" aria-labelledby="eloForaTit"><h2 id="eloForaTit">Locais na lista do cidadão</h2>
<p class="muted">Escolas, saúde, postos, igrejas e mercados que o cidadão vê na aba Abrigo e no mapa. Retire o que não deve ser procurado agora, como uma escola alagada ou um posto fechado. Vale para todos os aparelhos, inclusive sem internet depois que receberem a lista.</p>
${online() ? '' : '<p class="alert">Sem conexão com o servidor: não dá para mudar a lista agora.</p>'}
<h3>Pontos de apoio com situação · ${marcados.length}</h3>${marcados.length ? `<ul class="foraLista">${marcados.map(p => linha(p, false)).join('')}</ul>` : '<p class="muted">Nenhum. Procure o local abaixo e toque em "Situação".</p>'}
<h3>Retirados · ${retirados.length}</h3>${retirados.length ? `<ul class="foraLista">${retirados.map(p => linha(p, true)).join('')}</ul>` : '<p class="muted">Nenhum local retirado.</p>'}
<h3>Procurar um local</h3><div class="foraFiltro"><label>Bairro<select id="eloForaBairro"><option value="">Todos</option>${bairros.map(([c, n]) => `<option value="${esc(c)}" ${c === F.bairro ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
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
  // ---- pop-up: situação do ponto de apoio, pessoas no local e o que tem lá ----
  const DIAS = 7
  const ateLocal = t => new Date(t - 3 * 3600000).toISOString().slice(0, 16) // hora de Pelotas, formato do cadastro
  const quando = s => { const t = Date.parse(s + ':00-03:00'); return Number.isFinite(t) ? new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '' }
  let dlg = null, alvo = null
  function abrirAbrigo(k) {
    const p = pontos().find(q => chave(q) === k)
    if (!p) return
    alvo = k
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.id = 'eloAbrigoDlg'; dlg.setAttribute('aria-labelledby', 'eloAbrigoTit')
      ;(document.getElementById('elo') || document.body).appendChild(dlg) // dentro de #elo, como a janela do alerta: herda fonte e botões
      dlg.addEventListener('close', () => { const k2 = alvo; setTimeout(() => { const b = document.querySelector(`[data-abrigo="${CSS.escape(k2 || '')}"]`); if (b) b.focus() }, 60) })
    }
    const ab = abrigoDe(p), sit = ab ? situacaoDe(ab) : '', ate = ateLocal(Date.now() + DIAS * 86400000)
    const op = (v, t) => `<option value="${v}" ${v === sit ? 'selected' : ''}>${t}</option>`
    dlg.innerHTML = `<div class="stack abrigoForm"><h2 id="eloAbrigoTit">${esc(p.name)}</h2><p class="muted">${esc([sub(p), p.kind].filter(Boolean).join(' · '))}</p>` +
      `<label>Situação<select id="eloAbrigoSit" aria-describedby="eloAbrigoAjuda">${op('', 'Não é ponto de apoio')}${op('aberto', 'Abrigo aberto')}${op('lotado', 'Abrigo lotado')}${op('fechado', 'Abrigo fechado')}</select></label>` +
      `<small id="eloAbrigoAjuda" class="muted">Aberto ou lotado: o cidadão vê este local como abrigo, com a situação e o que tem lá, até ${esc(quando(ate))}. Fechado ou "não é ponto de apoio": volta a ser só ${esc(p.kind || 'local de referência')}.</small>` +
      `<label>Pessoas no local<input id="eloAbrigoPessoas" type="number" inputmode="numeric" min="0" max="99999" step="1" value="${ab && ab.used > 0 ? ab.used : ''}" placeholder="0"></label>` +
      `<label>Itens e situação no local<textarea id="eloAbrigoDesc" maxlength="300" rows="3" placeholder="Ex.: água potável, 40 camas, refeições, banheiro, aceita animais; falta cobertor">${esc(ab && ab.descricao || '')}</textarea></label>` +
      `<div class="tools"><button type="button" class="link" data-abrigo-cancelar>Cancelar</button><button type="button" class="primary" data-abrigo-salvar>Salvar</button></div></div>`
    dlg.showModal()
    const sel = document.getElementById('eloAbrigoSit'); if (sel) sel.focus()
  }
  function salvarAbrigo() {
    const k = alvo, p = pontos().find(q => chave(q) === k)
    if (!p || !dlg) return
    const sit = document.getElementById('eloAbrigoSit').value
    const on = !!sit
    const pessoas = Math.max(0, Math.min(99999, Math.round(Number(document.getElementById('eloAbrigoPessoas').value) || 0)))
    const desc = document.getElementById('eloAbrigoDesc').value.trim().slice(0, 300)
    const antigo = abrigoDe(p)
    let rows = abrigos().lista.filter(r => !(r && r.origem === k))
    if (on) {
      rows = [{
        ...(antigo || {}), id: antigo && antigo.id || Date.now(), origem: k, name: p.name, address: p.rua || '', phone: antigo && antigo.phone || '',
        code: p.code, x: p.x, y: p.y, lat: +(-31.635 - p.y / 5100).toFixed(6), lon: +(p.x / 4340 - 52.477).toFixed(6),
        beds: 0, used: pessoas, food: 0, water: 0, access: !!(antigo && antigo.access), open: sit !== 'fechado', blocked: false, at: Date.now(),
        until: ateLocal(Date.now() + DIAS * 86400000), type: 'bed', support: false, services: [], descricao: desc, situacao: sit
      }, ...rows]
    }
    try { localStorage.setItem(chaveAbrigos(), JSON.stringify(rows)) } catch (e) { F.erro = true; F.msg = 'Não deu para guardar neste navegador.'; dlg.close(); refazer(); return }
    F.erro = false
    F.msg = !on ? `${p.name} deixou de ser ponto de apoio e voltou à lista padrão.`
      : sit === 'fechado' ? `${p.name}: abrigo fechado. O cidadão volta a ver o local padrão.`
      : `${p.name}: ${SITUACOES[sit].toLowerCase()}. O cidadão vê a situação${desc ? ' e o que tem no local' : ''}.`
    dlg.close(); refazer()
  }

  function refazer() { if (window.eloApp && typeof window.eloApp.refresh === 'function') window.eloApp.refresh() }

  function estilo() {
    if (document.getElementById('eloForaCss')) return
    const P = 'html body #elo#elo'
    const st = document.createElement('style'); st.id = 'eloForaCss'
    st.textContent = `${P} .eloFora h3{margin:6px 0 0;font-size:1em}${P} .foraLista{list-style:none;margin:0;padding:0;display:grid;gap:6px}` +
      `${P} .foraItem{display:flex;justify-content:space-between;align-items:center;gap:10px;border:1px solid var(--line);border-radius:8px;padding:8px 10px}` +
      `${P} .foraItem span{display:grid;gap:1px}${P} .foraItem small{color:var(--muted)}${P} .foraRetirado{background:#fdeef3;border-color:#e7a9bc}` +
      `${P} .foraFiltro{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px}${P} #eloForaMsg:empty{display:none}` +
      `${P} .foraBotoes{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end}${P} .foraAbrigo{background:#e8f5ee;border-color:#8cc5a6}${P} .foraAbrigoTxt{color:#0b5c34!important;font-weight:600}` +
      `#eloAbrigoDlg{max-width:min(460px,92vw);border:1px solid var(--line);border-radius:12px;padding:18px}#eloAbrigoDlg::backdrop{background:#0008}` +
      `#eloAbrigoDlg .abrigoForm{display:grid;gap:10px}#eloAbrigoDlg h2{margin:0;font-size:1.15em}#eloAbrigoDlg p{margin:0}#eloAbrigoDlg textarea{width:100%;font:inherit}` +
      `#eloAbrigoDlg .abrigoToggle{display:flex;align-items:center;gap:10px;font-weight:700}#eloAbrigoDlg .abrigoToggle input{appearance:none;-webkit-appearance:none;margin:0;width:46px;height:26px;border-radius:13px;background:#9aa3ae;position:relative;cursor:pointer;flex:none;transition:background .15s}#eloAbrigoDlg .abrigoToggle input::before{content:'';position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:transform .15s}#eloAbrigoDlg .abrigoToggle input:checked{background:#0b6b3a}#eloAbrigoDlg .abrigoToggle input:checked::before{transform:translateX(20px)}#eloAbrigoDlg .abrigoToggle input:focus-visible{outline:2.4px solid #185cbe;outline-offset:2px}@media (prefers-reduced-motion:reduce){#eloAbrigoDlg .abrigoToggle input,#eloAbrigoDlg .abrigoToggle input::before{transition:none}}` +
      `#eloAbrigoDlg .tools{display:flex;justify-content:flex-end;gap:8px}`
    document.head.appendChild(st)
  }

  if (isManager) {
    document.addEventListener('click', ev => {
      const t = ev.target && ev.target.closest ? ev.target : null
      if (!t) return
      const b = t.closest('[data-fora]')
      if (b && !b.disabled) return alternar(b.dataset.fora)
      const a = t.closest('[data-abrigo]')
      if (a) return abrirAbrigo(a.dataset.abrigo)
      if (t.closest('[data-abrigo-salvar]')) return salvarAbrigo()
      if (t.closest('[data-abrigo-cancelar]') && dlg) dlg.close()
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
      const a = JSON.stringify([...conjunto()].sort()) + abrigos().txt
      if (assinatura !== null && a !== assinatura) refazer()
      assinatura = a
    }
    try { if (api() && typeof api().onChange === 'function') api().onChange(ver) } catch (e) { }
    ver()
  }

  // abrir pela "origem" de um abrigo (a chave do local padrão) ou pelo próprio local
  const abrir = k => abrirAbrigo(typeof k === 'string' ? k : chave(k))
  // vindo do cartão do mapa: a lista da aba Apoio já abre filtrada no local
  const procurar = p => { if (p) { F.bairro = p.code || ''; F.busca = p.name || '' } }
  window.eloLocaisFora = { chave, fora, painel, abrir, abrigoDe, situacao, procurar }
})()
