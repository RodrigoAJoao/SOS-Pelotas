// acompanhamento.js: abas Acompanhamento (4) e Métricas (5) do painel do gestor.
// - Acompanhamento: quem usa o guia até um local E ligou "Compartilhar minha localização". Lista; tocar numa pessoa
//   abre o mapa com a posição, o caminho já feito (tracejado) e o que falta até o destino (azul, calculado aqui).
//   Precisa de internet dos dois lados: a posição chega a cada 20 s enquanto a pessoa tem sinal.
// - Métricas: cliques nos telefones e no WhatsApp e uso do guia (iniciadas, chegadas, tempo), anônimos.
// As duas leituras são privadas (GET com PIN quando o servidor tem GESTOR_PIN; ver server/acompanhamento.js).
(function () {
  'use strict'
  const G = window
  const R = () => G.eloRotas
  const ABA_ACOMP = 4, ABA_METRICAS = 5
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const NUMEROS = { 193: 'Bombeiros (193)', 192: 'SAMU (192)', 199: 'Defesa Civil (199)', 190: 'Brigada Militar (190)', whatsapp: 'WhatsApp da Defesa Civil', outro: 'Outros números' }
  const bairroNome = c => { try { return (G.eloPontos && G.eloPontos.bairroDe && G.eloPontos.bairroDe(c)) || c } catch { return c } }
  const haQuanto = iso => {
    const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000))
    return s < 60 ? 'agora mesmo' : s < 3600 ? 'há ' + Math.round(s / 60) + ' min' : 'há ' + Math.floor(s / 3600) + ' h ' + Math.round((s % 3600) / 60) + ' min'
  }
  const hora = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }

  let cssOk = false
  function css() {
    if (cssOk) return
    cssOk = true
    const P = 'html body #elo#elo'
    const s = document.createElement('style')
    s.textContent = [
      `${P} #eloAcompRaiz,${P} #eloMetricasRaiz{display:grid;gap:14px}`,
      `${P} .acLista{display:grid;gap:10px}`,
      `${P} .gErro{padding:10px 12px;border-radius:10px;background:#fde8ec;color:#7a1230}`,
      `${P} .acItem{border:1px solid var(--line,#d6dee6);border-radius:14px;background:#fff;overflow:hidden}`,
      `${P} .acItem>button{display:flex;width:100%;gap:12px;align-items:center;justify-content:space-between;padding:14px 16px;background:transparent;border:0;text-align:left;color:inherit;min-height:64px}`,
      `${P} .acItem>button:focus-visible{outline:3px solid #1a5fb4;outline-offset:-3px}`,
      `${P} .acItem strong,${P} .acItem>button small{display:block}`,
      `${P} .acChip{flex:none;padding:4px 10px;border-radius:999px;font-weight:600;font-size:.86rem;background:#e7eef7;color:#102b45}`,
      `${P} .acChip.chegou{background:#dcf2e4;color:#0c5a32}`,
      `${P} .acChip.parado{background:#fff1d6;color:#6b4a00}`,
      `${P} .acChip.encerrado{background:#eceff3;color:#33475b}`,
      `${P} .acDetalhe{padding:0 16px 16px;display:grid;gap:10px}`,
      `${P} .acMapa{height:360px}`,
      `${P} .acDados{display:flex;flex-wrap:wrap;gap:6px 18px}`,
      `${P} .mtCards{display:grid;gap:14px}`,
      `${P} .mtNum{font-size:2rem;font-weight:700;line-height:1.1}`,
      `${P} .mtLinha{display:grid;grid-template-columns:minmax(120px,1fr) 2fr auto;gap:10px;align-items:center}`,
      `${P} .mtBarra{height:12px;border-radius:6px;background:#e7eef7;overflow:hidden}`,
      `${P} .mtBarra i{display:block;height:100%;background:#1a5fb4;border-radius:6px}`,
      `${P} .mtHoras{display:grid;grid-template-columns:repeat(24,1fr);gap:2px;align-items:end;height:90px}`,
      `${P} .mtHoras i{display:block;background:#1a5fb4;border-radius:3px 3px 0 0;min-height:2px}`,
      `${P} .mtHorasEixo{display:flex;justify-content:space-between;font-size:.8rem;color:#5c6b7a}`,
      `${P} .mtResumo{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}`,
      `${P} .mtResumo>div{padding:12px;border-radius:12px;background:#f3f6f9}`,
      `@media (min-width:1000px){${P} .mtCards{grid-template-columns:repeat(2,minmax(0,1fr))}${P} .acMapa{height:440px}}`
    ].join('')
    document.head.appendChild(s)
  }

  // ---------------- leitura com PIN (o envio do sync.js pergunta o PIN se o servidor pedir) ----------------
  const ler = p => (G.eloApi && G.eloApi.send ? G.eloApi.send('GET', p) : Promise.reject(new Error('sem servidor')))

  // ---------------- Acompanhamento ----------------
  const ac = { lista: null, erro: '', aberto: null, raiz: null, mapa: null, mapaEl: null, timer: null, desenhado: '', vistoFim: new Map(), timerFim: null }
  // chegou ou encerrado: o item mostra o retorno e sai da lista 15 s depois de aparecer aqui (a lista é lida a cada
  // 15 s; contar a partir de quando o gestor vê garante os 15 s na tela; o servidor guarda o registro por 1 min)
  const MOSTRAR_FIM_MS = 15000
  const fimDe = t => t.situacao === 'chegou' ? t.chegou_em : t.situacao === 'encerrado' ? t.encerrado_em : null
  function visiveis() {
    clearTimeout(ac.timerFim); ac.timerFim = null
    let proximo = Infinity
    const agora = Date.now(), ids = new Set()
    const lista = (ac.lista || []).filter(t => {
      if (!fimDe(t)) return true
      const id = t.codigo + t.iniciado_em
      ids.add(id)
      if (!ac.vistoFim.has(id)) ac.vistoFim.set(id, agora)
      const resta = ac.vistoFim.get(id) + MOSTRAR_FIM_MS - agora
      if (resta > 0) proximo = Math.min(proximo, resta)
      return resta > 0
    })
    for (const id of ac.vistoFim.keys()) if (!ids.has(id)) ac.vistoFim.delete(id) // registro já saiu do servidor
    if (proximo < Infinity) ac.timerFim = setTimeout(pintarAcomp, proximo + 50)
    return lista
  }

  async function carregarTrajetos() {
    try {
      const j = await ler('/api/trajetos'); ac.lista = j.trajetos || []; ac.erro = ''
    }
    catch (e) { ac.erro = e && e.status === 401 ? 'Digite o PIN do gestor para ver os trajetos.' : navigator.onLine === false ? 'Sem internet: a lista volta quando a conexão voltar.' : 'Não foi possível ler os trajetos agora.' }
    pintarAcomp()
  }
  function situacao(t) {
    if (t.situacao === 'chegou') return ['chegou', 'Chegou ' + (t.chegou_em ? 'às ' + hora(t.chegou_em) : '')]
    if (t.situacao === 'encerrado') return ['encerrado', 'Encerrado pelo cidadão' + (t.encerrado_em ? ' às ' + hora(t.encerrado_em) : '')]
    const parado = Date.now() - Date.parse(t.atualizado_em) > 5 * 60000
    return parado ? ['parado', 'Sem atualização ' + haQuanto(t.atualizado_em)] : ['', 'A caminho']
  }
  function pintarAcomp() {
    const raiz = ac.raiz
    if (!raiz) return
    const lista = ac.lista ? visiveis() : null
    const cab = raiz.querySelector('#acCab')
    cab.innerHTML = `<div class="line"><h2>Pessoas a caminho de um local</h2><small>${lista ? lista.length + ' agora' : '…'}</small></div>
      <p class="muted tight">Aparece aqui quem usa o guia do app até um abrigo ou ponto de apoio e ligou "Compartilhar minha localização". Sem nome nem telefone: cada pessoa tem um código. A posição chega a cada 20 s enquanto ela tem internet Quando a pessoa chega ou encerra o guia, o item mostra o retorno e sai da lista em 15 s (sem notícias, em 6 h).</p>
      ${ac.erro ? `<p class="gErro" role="alert">${esc(ac.erro)}</p>` : ''}`
    const ul = raiz.querySelector('#acLista')
    if (!lista) { ul.innerHTML = '<p>Carregando…</p>'; return }
    if (!lista.length) { ul.innerHTML = '<p>Ninguém compartilhando a localização agora.</p>'; soltarMapa(); return }
    if (ac.aberto && !lista.some(t => t.codigo + t.iniciado_em === ac.aberto)) ac.aberto = null
    const sig = JSON.stringify([ac.aberto, lista.map(t => [t.codigo, t.atualizado_em, t.situacao])])
    if (sig === ac.desenhado && ul.childElementCount) { atualizarMapaAberto(); return }
    ac.desenhado = sig
    soltarMapa()
    ul.innerHTML = lista.map(t => {
      const id = t.codigo + t.iniciado_em, aberto = id === ac.aberto, [cls, txt] = situacao(t)
      const falta = fimDe(t) ? '' : [t.restante_m != null ? R().textoDist(t.restante_m) + ' até o local' : '', t.eta_min != null ? 'cerca de ' + t.eta_min + ' min' : ''].filter(Boolean).join(' · ')
      return `<li class="acItem" data-id="${esc(id)}"><button type="button" aria-expanded="${aberto}" aria-controls="ac-${esc(id)}">
          <span><strong>Pessoa ${esc(t.codigo)} · ${t.modo === 'carro' ? 'de carro' : 'a pé'}</strong><small>Para ${esc(t.destino.nome)}${falta ? ' · ' + esc(falta) : ''}</small><small>Atualizado ${esc(haQuanto(t.atualizado_em))}${t.bairro ? ' · saiu de ' + esc(bairroNome(t.bairro)) : ''}</small></span>
          <span class="acChip ${cls}">${esc(txt)}</span></button>
        ${aberto ? `<div class="acDetalhe" id="ac-${esc(id)}"><div class="acMapa" id="acMapaVaga"></div>
          <div class="acDados"><small>Saiu às ${esc(hora(t.iniciado_em))}</small><small>Destino: ${esc([t.destino.nome, t.destino.tipo].filter(Boolean).join(' · '))}</small><small>${t.pos.precisao_m != null ? 'Precisão do GPS: ±' + Math.round(t.pos.precisao_m) + ' m' : 'Sem GPS: posição escolhida no app'}</small></div>
          <small class="muted">Tracejado: caminho já feito. Azul: o que falta até o local, pelas ruas.</small></div>` : ''}</li>`
    }).join('')
    ul.querySelectorAll('.acItem>button').forEach(b => b.addEventListener('click', () => {
      const id = b.parentElement.dataset.id
      ac.aberto = ac.aberto === id ? null : id
      ac.desenhado = ''
      pintarAcomp()
      const nb = ac.raiz.querySelector(`.acItem[data-id="${CSS.escape(id)}"]>button`); if (nb) nb.focus({ preventScroll: true })
    }))
    atualizarMapaAberto()
  }
  function soltarMapa() { if (ac.mapaEl && ac.mapaEl.parentElement) ac.mapaEl.remove() }
  async function atualizarMapaAberto() {
    const vaga = ac.raiz && ac.raiz.querySelector('#acMapaVaga')
    const t = ac.lista && ac.lista.find(q => q.codigo + q.iniciado_em === ac.aberto)
    if (!vaga || !t) return
    if (!ac.mapaEl) { ac.mapaEl = document.createElement('div'); ac.mapaEl.style.height = '100%' }
    if (ac.mapaEl.parentElement !== vaga) vaga.appendChild(ac.mapaEl)
    // ◎ enquadra o trajeto da pessoa aberta (posição, caminho que falta e rastro)
    if (!ac.mapa) { ac.mapa = await R().mapa(ac.mapaEl, { centralizar: () => ac.mapa && ac.ptsAberto && ac.mapa.enquadrar(ac.ptsAberto), rotuloCentro: 'Ver o trajeto inteiro' }); if (!ac.mapa) return; await ac.mapa.pronto }
    ac.mapa.redimensionar()
    ac.mapa.destino(t.destino.x, t.destino.y)
    ac.mapa.eu(t.pos.x, t.pos.y)
    ac.mapa.rastro((t.rastro || []).map(p => [p.x, p.y]))
    let pts = [[t.pos.x, t.pos.y], [t.destino.x, t.destino.y]]
    if (!fimDe(t)) {
      try { const r = await R().rota(t.pos, t.destino, t.modo); if (r) pts = r.pontos } catch { }
      ac.mapa.rota(pts)
    } else ac.mapa.rota(null)
    const chave = t.codigo + t.iniciado_em
    ac.ptsAberto = pts.concat((t.rastro || []).map(p => [p.x, p.y]))
    if (ac.enquadrado !== chave) { ac.enquadrado = chave; ac.mapa.enquadrar(ac.ptsAberto, false) }
  }

  // ---------------- Métricas ----------------
  const mt = { dados: null, erro: '', dias: 7, raiz: null, timer: null }
  async function carregarMetricas() {
    try { mt.dados = await ler('/api/metricas?dias=' + mt.dias); mt.erro = '' }
    catch (e) { mt.erro = e && e.status === 401 ? 'Digite o PIN do gestor para ver as métricas.' : navigator.onLine === false ? 'Sem internet: as métricas voltam quando a conexão voltar.' : 'Não foi possível ler as métricas agora.' }
    pintarMetricas()
  }
  const barras = (pares, total) => pares.map(([rot, n]) => `<div class="mtLinha"><span>${esc(rot)}</span><span class="mtBarra" aria-hidden="true"><i style="width:${total ? Math.round(n / total * 100) : 0}%"></i></span><b>${n}</b></div>`).join('')
  function pintarMetricas() {
    const raiz = mt.raiz
    if (!raiz) return
    const d = mt.dados
    const periodo = { 1: 'últimas 24 horas', 7: 'últimos 7 dias', 30: 'últimos 30 dias' }[mt.dias]
    const corpo = raiz.querySelector('#mtCorpo')
    raiz.querySelector('#mtAviso').innerHTML = mt.erro ? `<p class="gErro" role="alert">${esc(mt.erro)}</p>` : ''
    if (!d) { corpo.innerHTML = '<p>Carregando…</p>'; return }
    const c = d.contatos, r = d.rotas
    const numeros = Object.entries(c.por_numero).filter(([k, n]) => k !== 'outro' || n).map(([k, n]) => [NUMEROS[k] || k, n])
    const maxNum = Math.max(1, ...numeros.map(x => x[1]))
    const bairros = c.por_bairro.map(b => [bairroNome(b.nome), b.total]), maxB = Math.max(1, ...bairros.map(x => x[1]))
    const destinos = r.destinos.map(b => [b.nome, b.total]), maxD = Math.max(1, ...destinos.map(x => x[1]))
    const maxH = Math.max(1, ...c.por_hora)
    const maxDia = Math.max(1, ...d.por_dia.map(x => x.contatos + x.rotas))
    corpo.innerHTML = `<section class="panel box stack"><h2>Resumo · ${esc(periodo)}</h2><div class="mtResumo">
        <div><small>Contatos acionados</small><div class="mtNum">${c.total}</div><small>${c.aparelhos} aparelho${c.aparelhos === 1 ? '' : 's'}</small></div>
        <div><small>Guias iniciados</small><div class="mtNum">${r.iniciadas}</div><small>${r.por_modo.carro || 0} de carro · ${r.por_modo.pe || 0} a pé</small></div>
        <div><small>Chegaram ao local</small><div class="mtNum">${r.chegadas}</div><small>${r.taxa_chegada != null ? r.taxa_chegada + '% dos guias' : 'sem guias no período'}</small></div>
        <div><small>Tempo médio até chegar</small><div class="mtNum">${r.tempo_medio_min != null ? r.tempo_medio_min + ' min' : '—'}</div><small>${r.encerradas} guia${r.encerradas === 1 ? '' : 's'} encerrado${r.encerradas === 1 ? '' : 's'} antes</small></div>
      </div></section>
      <div class="mtCards">
        <section class="panel box stack"><h2>Cliques nos contatos</h2>${c.total ? barras(numeros, maxNum) : '<p>Nenhum clique no período.</p>'}</section>
        <section class="panel box stack"><h2>Contatos por bairro</h2>${bairros.length ? barras(bairros, maxB) : '<p>Sem bairro informado no período.</p>'}<small class="muted">Bairro escolhido no app no momento do clique.</small></section>
        <section class="panel box stack"><h2>Contatos por hora do dia</h2>${c.total ? `<div class="mtHoras" role="img" aria-label="Contatos por hora: ${c.por_hora.map((n, h) => n ? h + 'h ' + n : '').filter(Boolean).join(', ')}">${c.por_hora.map(n => `<i style="height:${Math.round(n / maxH * 100)}%"></i>`).join('')}</div><div class="mtHorasEixo"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>23h</span></div>` : '<p>Nenhum clique no período.</p>'}</section>
        <section class="panel box stack"><h2>Destinos mais procurados no guia</h2>${destinos.length ? barras(destinos, maxD) : '<p>Nenhum guia iniciado no período.</p>'}</section>
        <section class="panel box stack"><h2>Por dia</h2>${barras(d.por_dia.map(x => [x.dia.split('-').reverse().slice(0, 2).join('/') + ' · contatos ' + x.contatos + ', guias ' + x.rotas, x.contatos + x.rotas]), maxDia)}</section>
      </div>
      <small class="muted">Dados anônimos: o app não envia nome, telefone nem posição nas métricas, só o bairro escolhido. Os cliques feitos sem internet chegam quando o aparelho volta a ter conexão. Atualizado às ${esc(hora(d.gerado_em))}.</small>`
  }

  // ---------------- encaixe nas abas (o painel redesenha o conteúdo a cada mudança) ----------------
  function encaixar(st) {
    if (!st.isManager) return
    clearInterval(ac.timer); clearInterval(mt.timer)
    if (st.page === ABA_ACOMP) {
      const vaga = document.getElementById('eloAcomp')
      if (!vaga) return
      css()
      if (!ac.raiz) {
        ac.raiz = document.createElement('div'); ac.raiz.id = 'eloAcompRaiz'
        ac.raiz.innerHTML = '<section class="panel box stack" id="acCab"></section><ul class="acLista" id="acLista" style="list-style:none;padding:0;margin:0"></ul>'
      }
      vaga.replaceWith(ac.raiz)
      ac.desenhado = ''
      pintarAcomp(); carregarTrajetos()
      ac.timer = setInterval(carregarTrajetos, 15000)
    }
    if (st.page === ABA_METRICAS) {
      const vaga = document.getElementById('eloMetricas')
      if (!vaga) return
      css()
      if (!mt.raiz) {
        mt.raiz = document.createElement('div'); mt.raiz.id = 'eloMetricasRaiz'
        mt.raiz.innerHTML = '<div class="panel box tightBox"><label>Período <select id="mtDias"><option value="1">Últimas 24 horas</option><option value="7" selected>Últimos 7 dias</option><option value="30">Últimos 30 dias</option></select></label></div><div id="mtAviso"></div><div id="mtCorpo" class="stack"></div>'
        mt.raiz.querySelector('#mtDias').addEventListener('change', ev => { mt.dias = Number(ev.target.value) || 7; mt.dados = null; pintarMetricas(); carregarMetricas() })
      }
      vaga.replaceWith(mt.raiz)
      pintarMetricas(); carregarMetricas()
      mt.timer = setInterval(carregarMetricas, 60000)
    }
  }
  G.eloExt = G.eloExt || { afterRender: [] }
  G.eloExt.afterRender.push(encaixar)
})()
