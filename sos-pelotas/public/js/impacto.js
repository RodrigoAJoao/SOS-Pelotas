// impacto.js: "Regiões que podem ser afetadas" por um alerta.
// Gestor: quando um alerta é publicado, pede ao servidor a análise (o servidor cruza o alerta com o nível
// da água, a altura do terreno e o histórico de alagamentos; a IA escreve; o código confere). O gestor
// revisa e aprova. Cidadão: vê a análise aprovada dentro do alerta, inclusive sem internet (vem guardada
// junto com o estado), e se o seu local está ou não entre as regiões da lista.
(function () {
  'use strict'

  const ext = window.eloExt = window.eloExt || { afterRender: [] }
  if (!Array.isArray(ext.afterRender)) ext.afterRender = []

  const isManager = document.body.dataset.role === 'gestor'
  const CHAVE_ALERTAS = 'seg-pelotas-boletins-6'
  const CHAVE_NOME = 'elo-aprovador'
  const MAX_ESPERA = 8 // tentativas enquanto o alerta ainda não chegou ao servidor (3 s cada)

  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const api = () => window.eloApi || null
  const estado = () => { const a = api(); return a && typeof a.estado === 'function' ? a.estado() : null }
  const ler = k => { try { return localStorage.getItem(k) } catch (e) { try { return parent.eloBridge.get(k) } catch (e2) { return null } } }
  const gravar = (k, v) => { try { localStorage.setItem(k, v) } catch (e) { } }
  const ultima = a => (a && Array.isArray(a.versions) && a.versions.length ? a.versions[a.versions.length - 1] : {})
  const versaoDe = a => String(ultima(a).time || '')
  const nf = v => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(v)
  const quando = iso => {
    const d = new Date(iso)
    if (isNaN(d)) return ''
    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
  }
  const publicada = (id, versao) => {
    const e = estado(), imp = e && e.impactos && e.impactos[String(id)]
    return imp && imp.versao === versao ? imp : null
  }

  // ---------- estilo (os dois perfis) ----------
  function estilo() {
    if (document.getElementById('eloImpactoCss')) return
    const st = document.createElement('style')
    st.id = 'eloImpactoCss'
    st.textContent = [
      '#elo .impBox{margin-top:10px;padding:12px 14px;border:1px solid var(--line);border-radius:10px;background:var(--card,#fff)}',
      '#elo .impTopo{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '#elo .impTopo h3{margin:0;font-size:1em}',
      '#elo .impTag{font-size:.75em;font-weight:700;padding:2px 8px;border-radius:999px;background:#e6eefb;color:#1f4fa8}',
      '#elo .impNivel{margin:6px 0 0;color:var(--muted);font-size:.9em}',
      '#elo .impLista{margin:8px 0;padding-left:22px;display:grid;gap:6px}',
      '#elo .impLista small{display:block;color:var(--muted);line-height:1.35}',
      '#elo .impTexto{margin:8px 0;line-height:1.45}',
      '#elo .impPe{margin:6px 0 0;color:var(--muted);font-size:.85em}',
      '#elo .impOk{color:#16723f;font-weight:600}',
      '#elo .impErro{color:var(--rose,#b3261e);font-weight:600}',
      '#elo .impAprovar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}',
      '#elo .impAprovar input{flex:1;min-width:170px}',
      '#elo .impSeu{margin:8px 0;padding:8px 10px;border-radius:8px;background:#f1f6ef;font-weight:600;line-height:1.4}',
      '#elo .impSeu.dentro{background:#fdeae2;color:#7a2608}',
      '#elo .impLinha{margin:4px 0 8px;font-size:.92em}'
    ].join('\n')
    document.head.appendChild(st)
  }

  // ---------- partes comuns ----------
  function lista(regioes) {
    if (!regioes || !regioes.length) return ''
    return '<ol class="impLista">' + regioes.map(r => `<li><b>${esc(r.nome)}</b>${r.tipo === 'bairro' && r.regiao ? ' · ' + esc(r.regiao) : ''}${r.motivo ? `<small>${esc(r.motivo)}</small>` : ''}</li>`).join('') + '</ol>'
  }
  function semRegioes(p) {
    const n = p && p.nivel
    if (p.criterio === 'nivel_abaixo_do_terreno') return `O nível usado${n ? ' (' + nf(n.valor_m) + ' m)' : ''} fica abaixo da altura do terreno dos bairros mapeados: a análise não aponta bairros pela altura do terreno.`
    if (p.criterio === 'sem_historico') return 'O histórico disponível não registra este tipo de evento por bairro. As orientações do alerta valem para toda a área.'
    return 'A análise não aponta regiões para este alerta.'
  }
  const cm = n => (typeof n.valor_cm === 'number' ? ` (${nf(n.valor_cm)} cm)` : '')
  function linhaNivel(p) {
    const n = p && p.nivel
    if (!n) return p && p.kind === 0 && p.criterio === 'historico' ? 'Sem nível: o alerta não traz nível previsto e a FURG não tem leitura válida desde o início do alerta.' : ''
    if (n.origem === 'alerta') return `Nível usado: ${nf(n.valor_m)} m, previsto no alerta.`
    if (n.origem === 'furg_pico') return `Nível usado: ${nf(n.valor_m)} m${cm(n)}, pico provisório: o maior nível medido pela FURG na estação Pelotas desde o início do alerta${n.medido_em ? ', em ' + n.medido_em : ''}. O pico real pode ser maior.`
    return `Nível usado: ${nf(n.valor_m)} m${cm(n)}, medido agora na estação Pelotas da FURG${n.medido_em ? ', em ' + n.medido_em : ''}.`
  }
  // a análise aprovada usou um nível menor que o pico provisório de agora, e a lista pode mudar
  function picoSubiu(ok, id) {
    const e = estado(), pico = e && e.picos_furg && e.picos_furg[String(id)]
    if (!ok || ok.kind !== 0 || !pico || typeof pico.valor_cm !== 'number') return null
    if (ok.nivel && ok.nivel.origem === 'alerta') return null // o nível previsto da Defesa Civil sempre ganha
    const novo = Math.round(pico.valor_cm) / 100
    if (ok.nivel && novo <= ok.nivel.valor_m + 1e-9) return null
    const faixaAntes = ok.nivel && ok.nivel.nivel_cenario_m != null ? ok.nivel.nivel_cenario_m : null
    const faixaAgora = pico.nivel_cenario_m != null ? pico.nivel_cenario_m : null
    return faixaAntes === faixaAgora ? null : { valor_m: pico.valor_cm / 100, medido_em: pico.medido_em }
  }
  const dataHora = local => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(local || '')); return m ? `${m[3]}/${m[2]} ${m[4]}:${m[5]}` : '' }

  // =============== GESTOR ===============
  const S = { porAlerta: new Map(), nome: ler(CHAVE_NOME) || '' }

  function alertasLocais() {
    try { const v = JSON.parse(ler(CHAVE_ALERTAS) || '[]'); return Array.isArray(v) ? v : [] } catch (e) { return [] }
  }
  function entrada(id) {
    let x = S.porAlerta.get(String(id))
    if (!x) { x = { versao: '', fase: 'novo', item: null, erro: '', tentativas: 0, enviando: false, msg: '', aprovada: null }; S.porAlerta.set(String(id), x) }
    return x
  }

  const noServidor = (id, versao) => {
    const e = estado()
    return Boolean(e && Array.isArray(e.alertas) && e.alertas.some(a => a && String(a.id) === String(id) && versaoDe(a) === versao))
  }

  function gerar(id, versao, forcar, repetir) {
    const x = entrada(id)
    if (x.fase === 'gerando' && !forcar && !repetir) return
    const a = api()
    if (!a) { x.fase = 'erro'; x.erro = 'Sem servidor nesta página.'; pintarGestor(); return }
    x.versao = versao; x.fase = 'gerando'; x.erro = ''; x.msg = ''; x.aprovada = null
    if (forcar) x.tentativas = 0
    pintarGestor()
    a.send('POST', '/api/impacto', { alerta_id: id }).then(r => {
      if (!r || r.versao !== versao) {
        // o servidor ainda tem a versão anterior do alerta: espera a sincronização e tenta de novo
        if (x.tentativas++ < MAX_ESPERA) { setTimeout(() => gerar(id, versao, false, true), 3000); return }
        throw new Error('O alerta no servidor está diferente do publicado aqui.')
      }
      x.item = r; x.fase = 'pronto'; pintarGestor()
    }).catch(e => {
      if (e && e.status === 404 && x.tentativas++ < MAX_ESPERA) { setTimeout(() => gerar(id, versao, false, true), 3000); return }
      // o servidor gera uma análise por vez: com dois alertas novos, o segundo espera a vez
      if (e && e.status === 409 && /sendo gerada/i.test(String(e.message || '')) && x.tentativas++ < MAX_ESPERA) { setTimeout(() => gerar(id, versao, false, true), 4000); return }
      x.fase = 'erro'; x.erro = (e && e.message) || 'A análise não foi gerada.'; pintarGestor()
    })
  }

  function aprovar(id) {
    const x = entrada(id), r = x.item, a = api()
    if (!r || x.enviando || !a) return
    const nome = S.nome.trim()
    if (!nome) { x.msg = 'Escreva o nome de quem aprova.'; pintarGestor(); const c = document.querySelector(`[data-imp-nome="${CSS.escape(String(id))}"]`); if (c) c.focus(); return }
    gravar(CHAVE_NOME, nome)
    x.enviando = true; x.msg = ''
    pintarGestor()
    a.send('POST', '/api/impacto/aprovar', { id: r.id, aprovado_por: nome }).then(resp => {
      x.aprovada = resp && resp.impacto ? resp.impacto : null
      x.item = null; x.fase = 'novo'
      try { a.sincronizar() } catch (e) { }
    }).catch(e => { x.msg = (e && e.message) || 'A análise não foi aprovada.' })
      .then(() => { x.enviando = false; pintarGestor() })
  }

  function htmlGestor(id, versao, kind) {
    const x = entrada(id)
    const ok = publicada(id, versao) || (x.aprovada && x.aprovada.versao === versao ? x.aprovada : null)
    const topo = t => `<div class="impTopo"><h3>${kind === 1 ? 'Onde há mais casas na área do aviso' : 'Regiões que podem ser afetadas'}</h3><span class="impTag">IA</span>${t || ''}</div>`
    if (ok && x.fase !== 'gerando' && x.fase !== 'pronto') {
      const subiu = picoSubiu(ok, id)
      return topo('<span class="impOk">Enviada ao cidadão</span>') +
        (subiu ? `<p class="impErro" role="status">O pico provisório subiu para ${esc(nf(subiu.valor_m))} m (medido ${esc(dataHora(subiu.medido_em))}) depois desta análise, e a lista de bairros pode mudar. Gere a análise de novo: o cidadão continua vendo esta versão até você aprovar a nova.</p>` : '') +
        (linhaNivel(ok) ? `<p class="impNivel">${esc(linhaNivel(ok))}</p>` : '') +
        (ok.regioes && ok.regioes.length ? lista(ok.regioes) : `<p class="impTexto">${esc(semRegioes(ok))}</p>`) +
        `<p class="impTexto">${esc(ok.texto)}</p>` +
        `<p class="impPe">Aprovada por ${esc(ok.aprovado_por)} em ${esc(quando(ok.aprovado_em))}. <button type="button" class="link" data-imp="gerar" data-id="${esc(id)}">Gerar de novo</button></p>`
    }
    if (x.fase === 'aguardando') return topo() + '<p class="impNivel">Enviando o alerta ao servidor…</p>'
    if (x.fase === 'gerando') return topo() + `<p class="impNivel">${kind === 1 ? 'Cruzando o aviso com os domicílios de cada bairro e o vendaval de 06/08/2026…' : 'Cruzando o alerta com o nível da água, a altura do terreno e o histórico de alagamentos…'}</p>`
    if (x.fase === 'erro') return topo('<span class="impErro">Falhou</span>') + `<p class="impTexto">${esc(x.erro)}</p><button type="button" class="second" data-imp="gerar" data-id="${esc(id)}">Tentar de novo</button>`
    const r = x.item
    if (!r) return topo() + `<button type="button" class="second" data-imp="gerar" data-id="${esc(id)}">Analisar regiões com IA</button>`
    const p = r.previa || {}
    const furg = (r.fatos || []).find(f => f.chave === 'furg_nivel')
    const inmet = (r.fatos || []).find(f => f.chave === 'inmet_avisos_qtd')
    const extras = [furg ? `FURG agora: ${nf(furg.valor)} cm` : '', inmet ? `${inmet.valor} ${inmet.valor === 1 ? 'aviso' : 'avisos'} do INMET para Pelotas` : ''].filter(Boolean).join(' · ')
    const conf = r.conferencia || {}
    const confTxt = conf.ok ? '<span class="impOk">Números conferidos</span>' : `<span class="impErro">Não passou na conferência${conf.numeros_fora && conf.numeros_fora.length ? ': ' + esc(conf.numeros_fora.join(', ')) : ''}</span>`
    const origem = r.origem === 'ia' ? 'Texto escrito pela IA' + (r.modelo ? ' (' + esc(r.modelo) + ')' : '') : 'Texto montado pelo sistema, sem IA' + (r.aviso ? ' · ' + esc(r.aviso) : '')
    return topo('<span class="impNivel" style="margin:0">Aguardando aprovação</span>') +
      `<p class="impNivel">${esc([linhaNivel(p), extras].filter(Boolean).join(' · '))}</p>` +
      (p.regioes && p.regioes.length ? lista(p.regioes) + (p.total_regioes > p.regioes.length ? `<p class="impPe">Mostrando ${p.regioes.length} de ${p.total_regioes} bairros da lista.</p>` : '') : `<p class="impTexto">${esc(semRegioes(p))}</p>`) +
      `<p class="impTexto">${esc(r.texto)}</p>` +
      (r.sugestoes && r.sugestoes.length ? `<details><summary>Sugestões para a Defesa Civil · ${r.sugestoes.length}</summary><ul>${r.sugestoes.map(s => `<li>${esc(s)}</li>`).join('')}</ul></details>` : '') +
      `<p class="impPe">${origem} · ${confTxt}</p>` +
      (conf.ok ? `<div class="impAprovar"><input type="text" maxlength="80" placeholder="Nome de quem aprova" aria-label="Nome de quem aprova" data-imp-nome="${esc(id)}" value="${esc(S.nome)}"><button type="button" class="primary" data-imp="aprovar" data-id="${esc(id)}" ${x.enviando ? 'disabled' : ''}>${x.enviando ? 'Enviando…' : 'Aprovar e enviar ao cidadão'}</button><button type="button" class="link" data-imp="gerar" data-id="${esc(id)}">Gerar de novo</button></div>`
        : `<button type="button" class="second" data-imp="gerar" data-id="${esc(id)}">Gerar de novo</button>`) +
      (x.msg ? `<p class="impErro" role="status">${esc(x.msg)}</p>` : '')
  }

  function pintarGestor() {
    const caixas = document.querySelectorAll('.eloImpacto[data-alerta]')
    if (!caixas.length) return
    estilo()
    const alertas = alertasLocais()
    caixas.forEach(c => {
      const id = c.getAttribute('data-alerta')
      const a = alertas.find(v => String(v.id) === id)
      if (!a) { c.innerHTML = ''; return }
      const versao = versaoDe(a), x = entrada(id)
      // alerta novo ou atualizado, sem análise aprovada para esta versão: o app pede a análise sozinho
      const st = api() && api().status ? api().status() : null
      if (st && st.online && x.versao !== versao && !publicada(id, versao)) {
        // alerta novo ou atualizado: espera ele chegar ao servidor (o envio leva poucos segundos) e pede a análise
        if (noServidor(id, versao)) { x.versao = versao; x.item = null; x.fase = 'novo'; x.tentativas = 0; gerar(id, versao, false) }
        else if (x.esperando !== versao) { x.esperando = versao; x.fase = 'aguardando'; setTimeout(() => { try { api().sincronizar() } catch (e) { } }, 3000) }
        else if (x.fase === 'aguardando') setTimeout(() => { try { api().sincronizar() } catch (e) { } }, 3000)
      }
      const focado = document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-imp-nome') === id
      if (focado) return // não redesenha embaixo de quem está digitando
      c.className = 'eloImpacto impBox'
      c.innerHTML = htmlGestor(id, versao, a.kind)
    })
  }

  if (isManager) {
    document.addEventListener('click', ev => {
      const b = ev.target && ev.target.closest && ev.target.closest('[data-imp]')
      if (!b) return
      const id = b.getAttribute('data-id'), a = alertasLocais().find(v => String(v.id) === id)
      if (b.getAttribute('data-imp') === 'gerar' && a) gerar(id, versaoDe(a), true)
      if (b.getAttribute('data-imp') === 'aprovar') aprovar(id)
    })
    document.addEventListener('input', ev => {
      if (ev.target && ev.target.hasAttribute && ev.target.hasAttribute('data-imp-nome')) S.nome = ev.target.value
    })
    document.addEventListener('keydown', ev => {
      if (ev.key === 'Enter' && ev.target && ev.target.hasAttribute && ev.target.hasAttribute('data-imp-nome')) { ev.preventDefault(); aprovar(ev.target.getAttribute('data-imp-nome')) }
    })
  }

  // =============== CIDADÃO ===============
  function seuLocal(p, z) {
    if (!z || !z.code) return ''
    const codigos = Array.isArray(p.codigos) ? p.codigos : (p.regioes || []).map(r => r.code)
    const dentro = codigos.some(c => z.code === c || z.code.startsWith(c + '.'))
    const nome = esc(z.name || z.code)
    if (p.kind === 1) return dentro
      ? `<p class="impSeu dentro">O aviso vale para o seu local (${nome}). Não dá para saber antes por onde o vento mais forte vai passar: siga as orientações deste alerta.</p>` : ''
    if (dentro) return `<p class="impSeu dentro">Seu local (${nome}) está entre as regiões da lista. Siga as orientações deste alerta.</p>`
    if (!codigos.length && p.criterio === 'sem_historico') return ''
    const entre = p.kind === 2 ? 'as regiões com alagamento por chuva registrado desde 2024'
      : p.kind === 0 && p.criterio === 'historico' ? 'os bairros que alagaram em cheia desde 2024'
      : 'os bairros com casas em terreno até o nível deste alerta nem entre os que alagaram na cheia de 2024'
    return `<p class="impSeu">Seu local (${nome}) não aparece entre ${entre}. Continue acompanhando as orientações da Defesa Civil.</p>`
  }

  window.eloImpacto = function (b, z) {
    const p = b && publicada(b.id, versaoDe(b))
    if (!p) return ''
    estilo()
    const vend = p.kind === 1
    return `<section class="impBox" aria-label="${vend ? 'Onde há mais casas na área do aviso' : 'Regiões que podem ser afetadas'}"><div class="impTopo"><h3>${vend ? 'Onde há mais casas na área do aviso' : 'Regiões que podem ser mais afetadas'}</h3></div>` +
      seuLocal(p, z) +
      (p.nivel ? `<p class="impNivel">${esc(linhaNivel(p))}</p>` : '') +
      (p.regioes && p.regioes.length ? lista(p.regioes.slice(0, 5)) : `<p class="impTexto">${esc(semRegioes(p))}</p>`) +
      `<p class="impTexto">${esc(p.texto)}</p>` +
      `<p class="impPe">Análise feita com IA a partir ${vend ? 'dos domicílios de cada bairro (IBGE) e do vendaval de 06/08/2026' : 'do histórico de alagamentos e da altura do terreno'}, conferida pelo sistema e aprovada pela Defesa Civil em ${esc(quando(p.aprovado_em))}. ${vend ? 'Não diz por onde o vento vai passar.' : 'Não é uma previsão exata.'}</p></section>`
  }

  window.eloImpactoLinha = function (b) {
    const p = b && publicada(b.id, versaoDe(b))
    if (!p || !p.regioes || !p.regioes.length || p.kind === 1) return ''
    estilo()
    return `<p class="impLinha"><b>Regiões mais afetadas:</b> ${p.regioes.slice(0, 3).map(r => esc(r.nome.replace(/ \(região, sem bairro exato\)$/, ''))).join(', ')}${p.total_regioes > 3 ? ' e outras' : ''}</p>`
  }

  // cidadão: uma análise nova aprovada redesenha a tela (sem mexer em alerta aberto)
  let assinatura = null
  function aoMudar() {
    const e = estado()
    const s = JSON.stringify((e && e.impactos) || {})
    if (assinatura !== null && s !== assinatura && window.eloApp && typeof window.eloApp.refresh === 'function') {
      try { window.eloApp.refresh() } catch (err) { }
    }
    assinatura = s
  }
  const ligar = () => { const a = api(); if (a && typeof a.onChange === 'function') { a.onChange(aoMudar); aoMudar() } else setTimeout(ligar, 300) }
  ligar()

  ext.afterRender.push(function (st) {
    if (!st || !st.isManager || st.page !== 0) return
    pintarGestor()
  })
  if (isManager) { const a = () => { const x = api(); if (x && x.onChange) x.onChange(pintarGestor); else setTimeout(a, 300) }; a() }
})()
