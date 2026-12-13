// situacao.js: tela "Situação agora" do gestor (Elo).
// Três blocos, nesta ordem: Agora, Cenário por nível, Resumo da situação (IA).
// O app recria o contêiner #eloSituacao vazio a cada render; este módulo guarda o estado
// (nível escolhido, campos digitados, resumo gerado) e repinta a partir dele.
// Dados: dados/cenario.json (arquivo estático) e window.eloApi (js/sync.js). Sem um ou outro,
// a tela continua de pé e diz o que falta.
// Teste com dados de exemplo: localStorage['elo-dados']='exemplo' lê dados/exemplo/cenario.json
// e mostra a faixa "DADOS DE EXEMPLO". Este módulo nunca grava em dados/.
(function () {
  'use strict'

  const ID = 'eloSituacao'
  const REF_PADRAO = 'régua do Canal São Gonçalo'
  const FUSO = 'America/Sao_Paulo'
  const ANTIGO_MS = 45 * 60000 // mesma régua do servidor: leitura boa há mais que isso é "antiga"
  const N_MIN = 1, N_MAX = 4, N_PADRAO = 2
  const TIPOS_EQ = [['ubs', 'UBS'], ['escola', 'Escolas'], ['hospital', 'Hospitais']]

  // ---------- estado do módulo (sobrevive aos re-renders do app) ----------
  const S = {
    cenario: { status: 'nao-pedido', dados: null, pasta: '' },
    nivelUser: null,       // nível que o usuário escolheu no controle (null = segue o publicado)
    verTodos: false,
    abertos: {},           // <details> abertos, por chave
    ano: null,             // ano escolhido no resumo de chamados
    pub: { valor: '', tipo: 'observado', referencia: REF_PADRAO, por: '', enviando: false, msg: '', falhou: false, erros: {} },
    nivelLocal: null,      // nível recém-publicado, até o servidor devolver o mesmo no /api/estado
    resumo: { dados: null, nivel: null, gerando: false, erro: '', pedido: 0, recebidoEm: null },
    aprov: { nome: '', enviando: false, msg: '', falhou: false, feitoId: null },
    aprovadoLocal: null,
    foco: null
  }

  // ---------- utilidades ----------
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v)) ? v : null
  const arr = v => Array.isArray(v) ? v : []
  function num(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null
    if (typeof v === 'string' && v.trim() !== '') { const n = Number(v.trim().replace(',', '.')); return Number.isFinite(n) ? n : null }
    return null
  }
  function nf(v, min, max) {
    const n = num(v)
    if (n === null) return 'sem dado'
    min = min || 0
    return n.toLocaleString('pt-BR', { minimumFractionDigits: min, maximumFractionDigits: Math.max(min, max == null ? 2 : max) })
  }
  const metros = v => nf(v, 1, 1) + ' m'
  const lista = v => (Array.isArray(v) ? v : (typeof v === 'string' && v.trim() ? [v] : [])).map(x => String(x == null ? '' : x).trim()).filter(Boolean)

  // Datas: com fuso (ISO do servidor) viram hora de Pelotas; sem fuso já são hora local e só são recortadas.
  const temFuso = s => /(?:Z|[+-]\d\d:?\d\d)$/.test(s)
  function partes(x) {
    if (x == null || x === '') return null
    if (typeof x === 'number' || (typeof x === 'string' && temFuso(x.trim()))) {
      const d = new Date(x)
      if (isNaN(d)) return null
      let t
      try { t = d.toLocaleString('sv-SE', { timeZone: FUSO, hour12: false }) } catch (e) { t = d.toLocaleString('sv-SE', { hour12: false }) }
      const m = /^(\d{4}-\d{2}-\d{2})\D+(\d{2}:\d{2})/.exec(t)
      return m ? { dia: m[1], hora: m[2] } : null
    }
    const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(String(x))
    return m ? { dia: m[1], hora: m[2] } : null
  }
  const ddmm = dia => dia.slice(8, 10) + '/' + dia.slice(5, 7)
  // "às 14:32" se for hoje, "em 11/12 às 14:32" se for outro dia, '' se não houver hora.
  function quando(x) {
    const p = partes(x)
    if (!p) return ''
    const hoje = partes(Date.now())
    return (hoje && hoje.dia === p.dia) ? 'às ' + p.hora : 'em ' + ddmm(p.dia) + ' às ' + p.hora
  }
  function diaHora(x) { const p = partes(x); return p ? ddmm(p.dia) + ' ' + p.hora : 'sem dado' }
  function dataCompleta(x) { const p = partes(x); return p ? ddmm(p.dia) + '/' + p.dia.slice(0, 4) + ' às ' + p.hora : '' }

  // ---------- servidor (window.eloApi, de js/sync.js; pode não existir) ----------
  const api = () => obj(window.eloApi)
  function consulta(nome) {
    const a = api()
    try { return a && typeof a[nome] === 'function' ? a[nome]() : null } catch (e) { return null }
  }
  const estado = () => obj(consulta('estado'))
  const aoVivo = () => obj(consulta('aoVivo'))
  function enviar(caminho, corpo) {
    const a = api()
    if (!a || typeof a.send !== 'function') { const e = new Error('sem servidor'); e.semServidor = true; return Promise.reject(e) }
    try { return Promise.resolve(a.send('POST', caminho, corpo)) } catch (e) { return Promise.reject(e) }
  }
  function msgErro(e, oQue) {
    // Quando o servidor do Elo recusa, ele manda um texto próprio; sem texto, o erro veio de outro lugar.
    const dito = e && e.message && !/^Erro \d+$/.test(e.message) ? String(e.message).replace(/[.\s]+$/, '') : ''
    let m
    if (e && e.semServidor) m = 'Sem servidor nesta página.'
    else if (e && e.status && dito) m = 'O servidor recusou: ' + dito + '.'
    else if (e && [404, 405, 501].includes(e.status)) m = 'Este endereço não tem o servidor do Elo (erro ' + e.status + ').'
    else if (e && e.status) m = 'O servidor respondeu com erro ' + e.status + '.'
    else if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) m = 'O servidor demorou demais para responder.'
    else m = 'Sem conexão com o servidor.'
    return m + ' ' + oQue
  }
  // Nível do canal: vem dos alertas vigentes publicados (o maior nível previsto entre eles).
  function nivelPublicado() {
    const e = estado()
    const lista = e && Array.isArray(e.alertas) ? e.alertas : []
    let melhor = null
    for (const b of lista) {
      if (!b || b.closed || !(Date.parse(String(b.until) + '-03:00') > Date.now())) continue
      const v = Array.isArray(b.versions) && b.versions.length ? num(b.versions[b.versions.length - 1].level_m) : null
      if (v !== null && (!melhor || v > melhor.valor_m)) {
        const q = b.versions[b.versions.length - 1]
        melhor = { valor_m: v, tipo: 'previsto', referencia: 'alerta publicado', por: q.source || '', informado_em: null }
      }
    }
    return melhor
  }
  function resumoAprovado() {
    const e = estado()
    const r = e ? obj(e.resumo_aprovado) : null
    const l = S.aprovadoLocal
    if (l) {
      if (r && (r.aprovado_em || '') !== l._antes) S.aprovadoLocal = null
      else return l
    }
    return r
  }
  function nivelCenario() {
    if (S.nivelUser !== null) return S.nivelUser
    const p = nivelPublicado()
    const v = p ? num(p.valor_m != null ? p.valor_m : p.valor) : null
    // Nível publicado fora da faixa do cenário: usa a ponta mais próxima, não o padrão.
    if (v !== null) return Math.min(N_MAX, Math.max(N_MIN, Math.round(v * 10) / 10))
    return N_PADRAO
  }

  // ---------- cenário (arquivo estático) ----------
  function pastaTeste() {
    try { const v = localStorage.getItem('elo-dados'); return v && /^[a-z0-9_-]{1,40}$/i.test(v) ? v : '' } catch (e) { return '' }
  }
  function carregarCenario() {
    const pasta = pastaTeste()
    const c = S.cenario = { status: 'carregando', dados: null, pasta }
    let u
    try { u = new URL('dados/' + (pasta ? pasta + '/' : '') + 'cenario.json', location.href) } catch (e) { c.status = 'ausente'; return }
    fetch(u, { cache: 'no-cache' })
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() })
      .then(j => { const d = prepararCenario(j); c.dados = d; c.status = d ? 'ok' : 'invalido' })
      .catch(() => { c.status = 'ausente' })
      .then(() => { if (S.cenario === c) pintar() })
  }
  function prepararCenario(j) {
    j = obj(j)
    if (!j) return null
    const niveis = arr(j.niveis_m).map(num)
    if (!niveis.length || niveis.some(n => n === null) || !Array.isArray(j.bairros)) return null
    const vetor = v => niveis.map((_, i) => { const n = num(arr(v)[i]); return n === null ? 0 : n })
    const bairros = j.bairros.filter(obj).map(b => ({
      nome: String(b.nome || b.code || 'sem nome'),
      fora: vetor(b.fora_dique), atras: vetor(b.atras_dique),
      alagou: b.alagou_2024, total: num(b.domicilios_total) || 0, semAltura: num(b.sem_altura) || 0
    }))
    const equip = arr(j.equipamentos).filter(obj).map(e => ({
      tipo: String(e.tipo || '').toLowerCase(), nome: String(e.nome || 'sem nome'),
      terreno: num(e.terreno_m), atras: e.atras_dique === true
    }))
    return {
      niveis, bairros, equip, geradoEm: j.gerado_em,
      total: bairros.reduce((s, b) => s + b.total, 0),
      semAltura: bairros.reduce((s, b) => s + b.semAltura, 0)
    }
  }
  function indiceNivel(niveis, nivel) {
    let melhor = -1, dist = Infinity
    niveis.forEach((n, i) => { const d = Math.abs(n - nivel); if (d < dist) { dist = d; melhor = i } })
    return dist < 0.051 ? melhor : -1
  }

  // ---------- estilo (injetado uma vez) ----------
  // O seletor de id vem repetido de propósito: as regras do app usam "html #elo ...", e só assim
  // as regras daqui ganham delas sem !important.
  function estilo() {
    if (document.getElementById('eloSituacaoCss')) return
    const P = '#' + ID + '#' + ID
    const css = `
§ .es-sec{display:grid;gap:14px;min-width:0}
§ .es-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
§ .es-ia{font-size:.8em;font-weight:700;letter-spacing:.06em;padding:2px 10px;border-radius:999px;background:var(--p);color:var(--card,#fff);line-height:1.5}
§ .es-grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(270px,100%),1fr));align-items:start}
§ .es-card{border:1px solid var(--line);border-radius:10px;padding:14px 16px;min-width:0;display:grid;gap:8px;align-content:start;grid-template-columns:minmax(0,1fr)}
§ .es-duo{display:grid;gap:16px;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}
§ .es-pub{display:grid;gap:12px;min-width:0;grid-template-columns:minmax(0,1fr)}
§ .es-pub .fields{grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:12px}
§ .es-num{font-size:1.7em;font-weight:650;color:var(--p);line-height:1.15;font-variant-numeric:tabular-nums}
§ .es-big{font-size:2.3em}
§ .es-rot{font-weight:650}
§ .es-st{font-size:var(--subSize,.9em);color:var(--muted)}
§ .es-st-antigo,§ .es-st-indisponivel,§ .es-st-parada,§ .es-erro{color:var(--rose);font-weight:600}
§ .es-fatos{list-style:none;display:grid;grid-template-columns:minmax(0,1fr)}
§ .es-fatos li{display:flex;justify-content:space-between;gap:4px 14px;padding:7px 0;border-bottom:1px solid var(--line);flex-wrap:wrap}
§ .es-fatos li:last-child{border-bottom:0}
§ .es-fatos b{margin-left:auto;text-align:right;font-variant-numeric:tabular-nums}
§ .es-lista{padding-left:1.25em;display:grid;gap:4px;grid-template-columns:minmax(0,1fr)}
§ .es-aviso{border-left:4px solid var(--cor,var(--rose));padding-left:11px;display:grid;gap:4px;grid-template-columns:minmax(0,1fr)}
§ .es-aviso+.es-aviso{margin-top:8px}
§ .es-sl-top{display:flex;align-items:flex-end;justify-content:space-between;gap:8px 14px;flex-wrap:wrap}
§ #esNivel{display:block;width:100%;min-width:0;padding:0;border:0;background:transparent;min-height:44px;margin:0;accent-color:var(--p)}
§ #esNivelOut{white-space:nowrap}
§ .es-escala{display:flex;justify-content:space-between;font-size:var(--subSize,.9em);color:var(--muted)}
§ .es-tot{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));align-items:stretch}
§ .es-eq{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));align-items:start}
§ .es-bloco{display:grid;gap:14px;min-width:0;grid-template-columns:minmax(0,1fr)}
§ .es-exemplo{background:#ffd500;color:#1c1500;border:3px solid #1c1500;border-radius:8px;padding:10px 14px;font-weight:800;display:flex;gap:8px 14px;align-items:center;flex-wrap:wrap;justify-content:space-between}
§ .es-exemplo button{font-weight:700;text-decoration:underline;color:inherit;min-height:44px;padding:0 6px}
§ .es-acoes{display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap}
§ .es-acoes label{flex:1 1 220px;min-width:0}
§ .es-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
§ .es-tab{width:100%}
§ .es-tab th,§ .es-tab td{padding:9px 10px;white-space:normal}
§ .es-tab thead th{background:var(--lilac);color:var(--ink)}
§ .es-tab tbody th{background:transparent;color:var(--ink);font-weight:600;text-align:left;font-size:inherit}
§ .es-tab .numeric{text-align:right}
§ .es-mais>summary{cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:10px;list-style:none;min-height:44px}
§ .es-mais>summary::-webkit-details-marker{display:none}
§ .es-mais>summary::after{content:'+';font-size:1.4em;color:var(--p);line-height:1}
§ .es-mais[open]>summary::after{content:'−'}
§ .es-mais>summary h2{margin:0}
§ .es-anoTopo{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
§ .es-anoTopo select{width:auto;min-width:120px}
§ .es-kpi{border:1px solid var(--line);border-radius:10px;padding:12px 14px;display:grid;gap:2px}
§ .es-chips{display:flex;flex-wrap:wrap;gap:8px}
§ .es-chips b{padding:4px 10px;border-radius:999px;color:#fff;font-weight:600}
@media(max-width:760px){§ .es-duo{grid-template-columns:minmax(0,1fr)}}
@media(max-width:680px){
 § .es-tab,§ .es-tab tbody{display:block}
 § .es-tab tbody tr{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px 8px;padding:10px 0;border-bottom:1px solid var(--line)}
 § .es-tab tbody th{grid-column:1/-1;display:block;padding:0;border:0}
 § .es-tab tbody td{grid-column:auto;justify-self:stretch;text-align:left;padding:0;border:0;font-size:inherit}
 § .es-tab tbody td[data-l]::before{content:attr(data-l);display:block;color:var(--muted);font-size:.8em;font-weight:400}
 § .es-card{padding:12px}
 § .es-big{font-size:2em}
}`
    const st = document.createElement('style')
    st.id = 'eloSituacaoCss'
    st.textContent = css.replace(/§/g, P)
    document.head.appendChild(st)
  }

  // ---------- pintura ----------
  // Só troca o HTML se ele mudou (não derruba foco nem rolagem à toa). O estado aberto/fechado dos
  // <details> fica fora do HTML comparado e é reaplicado depois de cada troca.
  function trocar(el, html) {
    if (!el || el._es === html) return
    el.innerHTML = html; el._es = html
    el.querySelectorAll('details[data-k]').forEach(d => { d.open = !!S.abertos[d.dataset.k] })
  }

  function esqueleto() {
    const n = nivelCenario()
    return `
<div id="esExemplo" class="es-exemplo" role="note" hidden></div>
<section id="esAno" class="panel box es-sec" aria-labelledby="esTA">
 <div class="es-anoTopo"><h2 id="esTA">Chamados de ajuda no ano</h2><label>Ano <select id="esAnoSel"></select></label></div>
 <div id="esAnoOut" class="es-bloco"></div>
</section>
<section id="esAgora" class="panel box es-sec" aria-labelledby="esT1">
 <h2 id="esT1">Agora</h2>
 <p class="muted">Cada estação mede com uma referência diferente. Os valores não se somam nem se comparam.</p>
 <div id="esConexao"></div>
 <div class="es-grid">
  <div class="es-card" id="esFurg"></div>
  <div class="es-card" id="esDcrs"></div>
  <div class="es-card" id="esInmet"></div>
 </div>
 <p class="muted" id="esDcrsOff" hidden>Rede da Defesa Civil RS: leitura desligada</p>
</section>
<details id="esCenario" class="panel box es-sec es-mais" data-k="cenario">
 <summary><h2 id="esT2">Cenário por nível</h2></summary>
 <div>
  <div class="es-sl-top"><label for="esNivel">Nível da água para simular</label><output id="esNivelOut" for="esNivel" class="es-num">${esc(metros(n))}</output></div>
  <input id="esNivel" type="range" min="${N_MIN}" max="${N_MAX}" step="0.1" value="${n}" aria-valuetext="${esc(nf(n, 1, 1))} metros">
  <div class="es-escala" aria-hidden="true"><span>${esc(metros(N_MIN))}</span><span>${esc(metros(N_MAX))}</span></div>
 </div>
 <div id="esCenOut" class="es-bloco"></div>
 <p class="muted" id="esCenNota"></p>
</details>
<details id="esResumo" class="panel box es-sec es-mais" data-k="resumo">
 <summary><div class="es-head"><h2 id="esT3">Resumo da situação</h2><span class="es-ia" title="Texto escrito por inteligência artificial">IA</span></div></summary>
 <p class="advice">A IA só escreve. Os números vêm do código e são conferidos; uma pessoa aprova.</p>
 <div id="esResOut" class="es-bloco"></div>
 <div id="esResMsg" role="status"></div>
 <div class="es-acoes">
  <label for="esAprovNome" id="esAprovRot" hidden>Nome de quem aprova<input id="esAprovNome" type="text" autocomplete="name" maxlength="80" aria-describedby="esAprovMsg" value="${esc(S.aprov.nome)}"></label>
  <button type="button" class="primary" id="esAprovBtn" data-es="aprovar" hidden>Aprovar</button>
  <button type="button" class="primary" id="esGerar" data-es="gerar">Gerar resumo</button>
 </div>
 <div id="esAprovMsg" role="status"></div>
 <div id="esAprovado" class="es-bloco"></div>
</details>`
  }

  function montar(c) {
    c.innerHTML = esqueleto()
    c.querySelectorAll('details[data-k]').forEach(d => { d.open = !!S.abertos[d.dataset.k] })
    c.addEventListener('click', aoClicar)
    c.addEventListener('input', aoDigitar)
    c.addEventListener('change', aoDigitar)
    c.addEventListener('keydown', aoTeclar)
    c.addEventListener('toggle', aoAbrir, true)
    c.addEventListener('focusin', guardarFoco)
    c.addEventListener('keyup', guardarFoco)
    // Saiu do campo por vontade própria: esquece o foco. Se o campo sumiu porque o app recriou a tela
    // (o navegador também avisa "focusout" nesse caso), o foco fica guardado para ser devolvido.
    c.addEventListener('focusout', ev => {
      const el = ev.target
      if (ev.relatedTarget) { S.foco = null; return }
      setTimeout(() => { if (el.isConnected && document.activeElement !== el && S.foco && S.foco.id === el.id) S.foco = null }, 0)
    })
    // O app recriou o contêiner enquanto alguém digitava aqui: devolve o cursor ao mesmo campo.
    const f = S.foco
    if (f && (!document.activeElement || document.activeElement === document.body)) {
      const el = document.getElementById(f.id)
      if (el && c.contains(el)) {
        try { el.focus({ preventScroll: true }); if (f.ini != null && el.setSelectionRange) el.setSelectionRange(f.ini, f.fim) } catch (e) { }
      }
    }
  }

  function pintar() {
    const c = document.getElementById(ID)
    if (!c) return
    estilo()
    if (S.cenario.status === 'nao-pedido') carregarCenario()
    if (!c.querySelector('#esAgora')) montar(c)
    pintarExemplo(c)
    pintarAno(c)
    pintarAgora(c)
    pintarCenario(c)
    pintarResumo(c)
  }
  const q = (c, id) => c.querySelector('#' + id)

  function pintarExemplo(c) {
    const el = q(c, 'esExemplo'), pasta = S.cenario.pasta
    if (!el) return
    el.hidden = !pasta
    trocar(el, pasta ? `<span>DADOS DE EXEMPLO. O cenário abaixo vem de dados/${esc(pasta)}/ e não vale para decisão.</span><button type="button" data-es="reais">Voltar aos dados reais</button>` : '')
  }

  // ----- bloco 0: chamados de ajuda no ano (dados de chamados.js) -----
  function pintarAno(c) {
    const out = q(c, 'esAnoOut'), sel = q(c, 'esAnoSel'), CH = window.eloChamados
    if (!out || !sel) return
    if (!CH) { trocar(out, '<p class="muted">Chamados indisponíveis.</p>'); return }
    CH.carregar().then(() => { const c2 = document.getElementById(ID); if (c2 && !c2._anoOk) { c2._anoOk = true; pintarAno(c2) } }, () => {
      trocar(out, '<p class="es-erro">Não foi possível carregar os chamados.</p>')
    })
    let dados = null
    try { dados = CH.dadosAgora ? CH.dadosAgora() : null } catch (e) { }
    if (!dados) { trocar(out, '<p class="muted">Carregando chamados…</p>'); return }
    const lista = dados.chamados
    const anos = [...new Set(lista.map(x => anoDe(x.aberto_em)))].filter(Boolean).sort((a, b) => b - a)
    if (!anos.length) { trocar(out, '<p class="muted">Nenhum chamado registrado.</p>'); return }
    if (S.ano === null || !anos.includes(S.ano)) S.ano = anos[0]
    if (sel.options.length !== anos.length) sel.innerHTML = anos.map(a => `<option value="${a}">${a}</option>`).join('')
    sel.value = String(S.ano)
    const doAno = lista.filter(x => anoDe(x.aberto_em) === S.ano)
    const n = doAno.length
    const conta = f => { const m = new Map(); for (const x of doAno) { const k = f(x); m.set(k, (m.get(k) || 0) + 1) } return [...m.entries()].sort((a, b) => b[1] - a[1]) }
    const graves = doAno.filter(x => x.prioridade === 'critica' || x.prioridade === 'alta').length
    const concl = doAno.filter(x => x.status === 'concluido').length
    const pessoas = doAno.reduce((a, x) => a + (Number(x.pessoas) || 0), 0)
    const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
    const pico = conta(x => mesDe(x.aberto_em))[0]
    const pct = v => n ? Math.round(v * 100 / n) + '%' : '0%'
    const kpi = (rot, val, det) => `<div class="es-kpi"><span class="es-st">${rot}</span><span class="es-num">${esc(val)}</span>${det ? `<span class="es-st">${esc(det)}</span>` : ''}</div>`
    const lst = (pares, max) => `<ul class="es-fatos">${pares.slice(0, max).map(([k, v]) => `<li><span>${esc(k)}</span><b>${esc(nf(v))}</b></li>`).join('')}</ul>`
    trocar(out, `${dados.exemplo ? '<p class="muted">Dados de exemplo: chamados fictícios para a demonstração.</p>' : ''}
<div class="es-tot">${kpi('Chamados', nf(n), pico ? 'Pico em ' + MES[pico[0]] + ' (' + nf(pico[1]) + ')' : '')}${kpi('Prioridade crítica ou alta', nf(graves), pct(graves) + ' do total')}${kpi('Concluídos', nf(concl), nf(n - concl) + ' em aberto')}${kpi('Pessoas envolvidas', nf(pessoas), '')}</div>
<div class="es-chips">${CH.ORDEM.map(p => `<b style="background:${CH.COR[p]}">${CH.NOME[p]} · ${nf(doAno.filter(x => x.prioridade === p).length)}</b>`).join('')}</div>
<div class="es-grid"><div class="es-card"><h3>Tipos mais frequentes</h3>${lst(conta(x => x.tipo), 4)}</div><div class="es-card"><h3>Bairros com mais chamados</h3>${lst(conta(x => x.bairro_nome), 5)}</div></div>`)
  }
  function anoDe(iso) { const p = partes(iso); return p ? Number(p.dia.slice(0, 4)) : null }
  function mesDe(iso) { const p = partes(iso); return p ? Number(p.dia.slice(5, 7)) - 1 : 0 }

  // ----- bloco 1: Agora -----
  function statusDe(f) {
    if (!obj(f)) return 'sem'
    let st = String(f.status || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    if (!['ok', 'antigo', 'indisponivel', 'desligado', 'parada'].includes(st)) st = f.lido_em ? 'ok' : 'sem'
    if (st === 'ok' && f.lido_em) { const t = Date.parse(f.lido_em); if (!isNaN(t) && Date.now() - t > ANTIGO_MS) st = 'antigo' }
    return st
  }
  function linhaLeitura(f) {
    const st = statusDe(f), qd = quando(f && f.lido_em)
    const txt = st === 'ok' ? (qd ? 'lido ' + qd : 'lido, hora não informada')
      : st === 'parada' ? 'sensor parado: o mesmo valor desde ' + (quando(f.parada_desde) || 'horário não informado').replace(/^às /, '').replace(/^em /, '') + (f.repeticoes ? ` (${f.repeticoes} leituras iguais)` : '') + '; leitura não usada na análise'
      : st === 'antigo' ? (qd ? 'última leitura ' + qd : 'última leitura sem hora informada')
        : st === 'indisponivel' ? 'indisponível' : st === 'desligado' ? 'desligado' : 'sem dado'
    return `<p class="es-st es-st-${st}">${esc(txt)}</p>`
  }
  const temValor = st => st === 'ok' || st === 'antigo' || st === 'parada'

  function pintarAgora(c) {
    const a = api(), v = aoVivo(), st = obj(consulta('status')) || {}
    // conexão
    let con = ''
    if (!a) con = '<p class="alert">Sem servidor nesta página. As leituras ao vivo não aparecem e nada é publicado daqui.</p>'
    else if (!st.online && st.erro) con = `<p class="alert">Sem conexão com o servidor.${st.sincronizadoEm ? ' O que aparece abaixo foi guardado ' + esc(quando(st.sincronizadoEm)) + '.' : ''}</p>`
    else if (!st.online) con = '<p class="muted">Conectando ao servidor…</p>'
    trocar(q(c, 'esConexao'), con)

    // nível publicado
    const p = nivelPublicado()
    let h
    if (p) {
      const valor = num(p.valor_m != null ? p.valor_m : p.valor)
      const tipo = String(p.tipo || '').toLowerCase()
      const quem = p.por || p.informado_por
      h = `<p class="es-num es-big">${valor === null ? 'sem dado' : esc(nf(valor, 2, 2)) + ' m'}</p>
<ul class="es-fatos">
<li><span>Tipo</span><b>${tipo === 'observado' ? 'observado' : tipo === 'previsto' ? 'previsto' : 'sem dado'}</b></li>
<li><span>Referência</span><b>${p.referencia ? esc(p.referencia) : 'sem dado'}</b></li>
<li><span>Informado por</span><b>${quem ? esc(quem) : 'sem dado'}</b></li>
<li><span>Quando</span><b>${esc(quando(p.informado_em) || 'sem dado')}</b></li>
</ul>`
    } else if (estado()) h = '<p class="es-num">Nenhum nível publicado</p>'
    else h = '<p class="es-num">sem dado</p>'
    trocar(q(c, 'esNivelPub'), h + '<p class="muted">É este nível que o morador vê no aplicativo.</p>')

    // campos de publicação (ficam no esqueleto; aqui só estado e mensagens)
    const er = S.pub.erros
    marcar(q(c, 'esPubValor'), er.valor); marcar(q(c, 'esPubRef'), er.referencia); marcar(q(c, 'esPubPor'), er.por)
    const bp = q(c, 'esPubBtn')
    if (bp) { bp.disabled = S.pub.enviando; bp.textContent = S.pub.enviando ? 'Publicando…' : 'Publicar nível' }
    const errosTxt = Object.keys(er).map(k => er[k]).filter(Boolean)
    trocar(q(c, 'esPubMsg'), errosTxt.length ? `<p class="es-erro">${errosTxt.map(esc).join(' ')}</p>`
      : S.pub.msg ? `<p class="${S.pub.falhou ? 'alert' : 'ok'}">${esc(S.pub.msg)}</p>` : '')

    // Estação Pelotas (CIEX/FURG)
    const f = v ? obj(v.furg) : null, sf = statusDe(f)
    const cm = f ? num(f.valor_cm) : null
    // sensor parado: o valor é o da primeira leitura repetida, então a medição é a daquele horário
    const med = f ? quando(sf === 'parada' && f.parada_desde ? f.parada_desde : f.data_hora_local) : ''
    trocar(q(c, 'esFurg'), `<h3>Estação Pelotas (CIEX/FURG)</h3>
<p class="es-num">${temValor(sf) && cm !== null ? esc(nf(cm, 0, 1)) + ' cm' : 'sem dado'}</p>
<p class="muted">referência Imbituba${temValor(sf) && med ? ' · medição ' + esc(med.replace(/^às /, 'das ').replace(/^em /, 'de ')) : ''}</p>
${linhaLeitura(f)}`)

    // Rede da Defesa Civil RS
    const d = v ? obj(v.dcrs) : null, sd = statusDe(d), elD = q(c, 'esDcrs')
    if (elD) {
      const off = q(c, 'esDcrsOff')
      elD.hidden = sd === 'desligado'
      if (off) off.hidden = sd !== 'desligado'
      if (sd === 'desligado') trocar(elD, '')
      else {
        let corpo = ''
        if (temValor(sd)) {
          const ests = arr(d.estacoes).filter(obj)
          corpo = ests.length ? ests.map(e => {
            const sens = arr(e.sensores).filter(obj)
            const m = quando(e.data_hora_local)
            return `<div class="es-bloco" style="gap:4px"><p class="es-rot">${esc(e.nome || e.id || 'Estação sem nome')}</p>
${sens.length ? '<ul class="es-fatos">' + sens.map(s => `<li><span>${esc(s.rotulo || s.tipo || 'Sensor')}</span><b>${esc(nf(s.valor, 0, 2))}${s.unidade ? ' ' + esc(s.unidade) : ''}</b></li>`).join('') + '</ul>' : '<p class="muted">Sem sensor com dado válido.</p>'}
${m ? `<p class="muted">medição ${esc(m.replace(/^às /, 'das ').replace(/^em /, 'de '))}</p>` : ''}</div>`
          }).join('') : '<p class="muted">Nenhuma estação de Pelotas com dado.</p>'
        } else corpo = '<p class="es-num">sem dado</p>'
        trocar(elD, `<h3>Estações da Defesa Civil RS</h3>${corpo}${linhaLeitura(d)}`)
      }
    }

    // Avisos do INMET
    const i = v ? obj(v.inmet) : null, si = statusDe(i)
    let corpoI
    if (temValor(si)) {
      const avs = arr(i.avisos).filter(obj)
      corpoI = avs.length ? avs.map((av, k) => {
        const cor = /^#[0-9a-f]{3,8}$/i.test(String(av.cor || '')) ? ` style="--cor:${av.cor}"` : ''
        const riscos = lista(av.riscos), instr = lista(av.instrucoes)
        const chave = 'inmet:' + (av.id != null ? av.id : k)
        return `<div class="es-aviso"${cor}>
<p class="es-rot">${esc(av.evento || 'Aviso sem nome')}</p>
<p>Severidade: ${av.severidade ? esc(av.severidade) : 'sem dado'}</p>
<p class="muted">Início: ${esc(diaHora(av.inicio))} · Fim: ${esc(diaHora(av.fim))}</p>
${riscos.length || instr.length ? `<details data-k="${esc(chave)}"><summary>Riscos e instruções</summary>
${riscos.length ? '<p class="es-rot">Riscos</p><ul class="es-lista">' + riscos.map(r => `<li>${esc(r)}</li>`).join('') + '</ul>' : ''}
${instr.length ? '<p class="es-rot">Instruções</p><ul class="es-lista">' + instr.map(r => `<li>${esc(r)}</li>`).join('') + '</ul>' : ''}
</details>` : ''}</div>`
      }).join('') : '<p>Nenhum aviso em vigor para Pelotas nesta leitura.</p>'
    } else corpoI = '<p class="es-num">sem dado</p>'
    trocar(q(c, 'esInmet'), `<h3>Avisos do INMET para Pelotas</h3>${corpoI}${linhaLeitura(i)}`)
  }
  function marcar(el, erro) {
    if (!el) return
    if (erro) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid')
  }

  // ----- bloco 2: Cenário por nível -----
  function pintarCenario(c) {
    const n = nivelCenario(), sl = q(c, 'esNivel'), out = q(c, 'esNivelOut')
    if (sl) {
      if (Math.abs(Number(sl.value) - n) > 0.001) sl.value = String(n)
      sl.setAttribute('aria-valuetext', nf(n, 1, 1) + ' metros')
    }
    if (out) out.textContent = metros(n)
    const cen = S.cenario, alvo = q(c, 'esCenOut'), nota = q(c, 'esCenNota')
    const fixa = 'Contagem por altura do terreno (MDT 2015), não é mancha de inundação. Referência de altura não confirmada.'
    if (cen.status !== 'ok') {
      trocar(alvo, cen.status === 'carregando' || cen.status === 'nao-pedido' ? '<p class="muted">Carregando a tabela de cenário…</p>'
        : cen.status === 'invalido' ? '<p class="alert">Tabela de cenário em formato inesperado. Sem dado para mostrar.</p>'
          : '<p class="advice">Tabela de cenário ainda não gerada.</p>')
      trocar(nota, esc(fixa))
      return
    }
    const d = cen.dados, i = indiceNivel(d.niveis, n)
    if (i < 0) {
      trocar(alvo, `<p class="advice">A tabela de cenário não tem o nível ${esc(metros(n))}. Sem dado.</p>`)
    } else {
      const fora = d.bairros.reduce((s, b) => s + b.fora[i], 0), atras = d.bairros.reduce((s, b) => s + b.atras[i], 0)
      const ate = 'com terreno até ' + metros(n)
      const eqs = TIPOS_EQ.map(([tipo, rot]) => {
        const todos = d.equip.filter(e => e.tipo === tipo)
        const dentro = todos.filter(e => e.terreno !== null && e.terreno <= n + 1e-9).sort((x, y) => x.terreno - y.terreno || x.nome.localeCompare(y.nome, 'pt-BR'))
        const nAtras = dentro.filter(e => e.atras).length, semAlt = todos.filter(e => e.terreno === null).length
        const chave = 'eq:' + tipo
        return `<div class="es-card"><p class="es-rot">${rot}</p>
<p class="es-num">${esc(nf(dentro.length))}</p>
<p class="muted">${esc(ate)}, de ${esc(nf(todos.length))} na base${nAtras ? '. ' + esc(nf(nAtras)) + ' atrás do dique' : ''}${semAlt ? '. ' + esc(nf(semAlt)) + ' sem altura do terreno' : ''}.</p>
${dentro.length ? `<details data-k="${chave}"><summary>Ver nomes</summary><ul class="es-lista">${dentro.map(e => `<li>${esc(e.nome)} <span class="muted">(terreno ${esc(nf(e.terreno, 1, 2))} m${e.atras ? ', atrás do dique' : ''})</span></li>`).join('')}</ul></details>` : ''}</div>`
      }).join('')
      const ordem = d.bairros.slice().sort((x, y) => y.fora[i] - x.fora[i] || y.atras[i] - x.atras[i] || x.nome.localeCompare(y.nome, 'pt-BR'))
      const linhas = S.verTodos ? ordem : ordem.slice(0, 10)
      const alagou = b => typeof b.alagou === 'boolean' ? (b.alagou ? 'sim' : 'não') : (num(b.alagou) === null ? 'sem dado' : nf(b.alagou))
      trocar(alvo, `<p class="es-sr" role="status">Com ${esc(metros(n))}: ${esc(nf(fora))} domicílios fora do dique e ${esc(nf(atras))} atrás do dique.</p>
<div class="es-tot">
<div class="es-card"><p class="es-rot">Fora do dique</p><p class="es-num es-big">${esc(nf(fora))}</p><p class="muted">domicílios ${esc(ate)}.</p></div>
<div class="es-card"><p class="es-rot">Atrás do dique</p><p class="es-num es-big">${esc(nf(atras))}</p><p class="muted">domicílios ${esc(ate)}. Atrás do dique: a água entra se o dique falhar ou for ultrapassado.</p></div>
</div>
<div class="es-eq">${eqs}</div>
<h3 id="esTabT">Por bairro</h3>
<div class="tablewrap"><table class="es-tab" aria-labelledby="esTabT">
<thead><tr><th scope="col">Bairro</th><th scope="col" class="numeric">Fora do dique</th><th scope="col" class="numeric">Atrás do dique</th><th scope="col" class="numeric">Alagou em 2024</th></tr></thead>
<tbody>${linhas.map(b => `<tr><th scope="row">${esc(b.nome)}</th><td class="numeric" data-l="Fora do dique">${esc(nf(b.fora[i]))}</td><td class="numeric" data-l="Atrás do dique">${esc(nf(b.atras[i]))}</td><td class="numeric" data-l="Alagou em 2024">${esc(alagou(b))}</td></tr>`).join('')}</tbody>
</table></div>
<p class="muted">Números da tabela: domicílios ${esc(ate)}. "Alagou em 2024": domicílios do bairro na lista de áreas alagadas em 2024.</p>
${ordem.length > 10 ? `<div class="tools"><button type="button" class="link" data-es="todos" aria-expanded="${S.verTodos}">${S.verTodos ? 'Ver só os 10 primeiros' : 'Ver todos os ' + esc(nf(ordem.length)) + ' bairros'}</button></div>` : ''}`)
    }
    const ger = dataCompleta(d.geradoEm)
    trocar(nota, esc(fixa) + (ger ? ' Tabela gerada em ' + esc(ger) + '.' : ' Data da tabela: sem dado.') +
      (d.total ? ' Base: ' + esc(nf(d.total)) + ' domicílios' + (d.semAltura ? '; ' + esc(nf(d.semAltura)) + ' sem altura do terreno ficaram fora da conta.' : '.') : ''))
  }

  // ----- bloco 3: Resumo da situação (IA) -----
  function textoEListas(texto, sugestoes) {
    const sug = lista(sugestoes)
    return `<p class="noteText">${texto ? esc(texto) : 'sem dado'}</p>` +
      (sug.length ? `<p class="es-rot">Sugestões</p><ul class="es-lista">${sug.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : '')
  }
  function conferenciaOk(r) { const cf = obj(r && r.conferencia); return !!(cf && cf.ok === true) }

  function pintarResumo(c) {
    const R = S.resumo, r = obj(R.dados), n = nivelCenario()
    let h = ''
    if (r) {
      const fatos = arr(r.fatos).filter(obj)
      const cf = obj(r.conferencia), fora = cf ? lista(arr(cf.numeros_fora).map(String)) : []
      const proib = cf ? lista(arr(cf.palavras_proibidas).map(String)) : []
      const motivos = [fora.length ? 'números fora dos fatos: ' + fora.join(', ') : '', proib.length ? 'palavras proibidas: ' + proib.join(', ') : ''].filter(Boolean)
      const selo = cf && cf.ok === true ? '<p class="ok">Números conferidos</p>'
        : cf ? `<p class="alert">Conferência falhou: ${motivos.length ? esc(motivos.join('; ')) : 'motivo não informado'}</p>`
          : '<p class="alert">Conferência falhou: o servidor não informou o resultado</p>'
      const orig = String(r.origem || '').toLowerCase()
      const origem = orig === 'ia' ? 'Escrito por IA' + (r.modelo ? ' (modelo ' + esc(r.modelo) + ')' : ', modelo não informado')
        : orig === 'modelo' ? 'Texto-modelo, sem IA' : 'Origem do texto: sem dado'
      const tent = num(r.tentativas)
      const ger = quando(r.gerado_em || R.recebidoEm)
      h = `<div class="es-duo">
<div class="es-card"><h3>Fatos calculados pelo código</h3>${fatos.length ? '<ul class="es-fatos">' + fatos.map(f => {
        const v = typeof f.valor === 'number' ? nf(f.valor, 0, 2) : (f.valor == null || f.valor === '' ? 'sem dado' : String(f.valor))
        return `<li><span>${esc(f.rotulo || f.chave || 'Fato')}</span><b>${esc(v)}${f.unidade && v !== 'sem dado' ? ' ' + esc(f.unidade) : ''}</b></li>`
      }).join('') + '</ul>' : '<p class="muted">O servidor não enviou fatos.</p>'}</div>
<div class="es-card"><h3>Texto</h3>${textoEListas(r.texto, r.sugestoes)}</div>
</div>
${selo}
<p class="muted">${origem}${tent !== null && tent > 1 ? ' · ' + esc(nf(tent)) + ' tentativas' : ''}${ger ? ' · gerado ' + esc(ger) : ''}${R.nivel !== null ? ' · para o nível ' + esc(metros(R.nivel)) : ''}.</p>
${r.aviso ? `<p class="muted">${esc(r.aviso)}</p>` : ''}
${R.nivel !== null && Math.abs(R.nivel - n) > 0.001 ? `<p class="advice">O cenário agora está em ${esc(metros(n))}. Este resumo é de ${esc(metros(R.nivel))}. Gere de novo para atualizar.</p>` : ''}`
    }
    trocar(q(c, 'esResOut'), h)
    trocar(q(c, 'esResMsg'), R.gerando ? `<p class="advice">Gerando… pode levar até 35 segundos. Nível usado: ${esc(metros(R.pedidoNivel != null ? R.pedidoNivel : n))}.</p>`
      : R.erro ? `<p class="alert">${esc(R.erro)}</p>`
        : r ? '' : `<p class="muted">Nenhum resumo gerado nesta sessão. O resumo usa o nível do cenário: ${esc(metros(n))}.</p>`)

    const bg = q(c, 'esGerar')
    if (bg) {
      bg.disabled = R.gerando
      bg.textContent = R.gerando ? 'Gerando…' : r ? 'Gerar de novo' : 'Gerar resumo'
      bg.className = r ? 'second' : 'primary'
    }
    const A = S.aprov, rot = q(c, 'esAprovRot'), ba = q(c, 'esAprovBtn'), campo = q(c, 'esAprovNome')
    const jaAprovado = !!(r && A.feitoId !== null && A.feitoId === r.id)
    const podeAprovar = !!r && conferenciaOk(r)
    if (rot) rot.hidden = !podeAprovar || jaAprovado
    if (ba) {
      ba.hidden = !podeAprovar || jaAprovado
      ba.disabled = A.enviando || R.gerando
      ba.textContent = A.enviando ? 'Aprovando…' : 'Aprovar'
    }
    marcar(campo, A.falhou && A.campo)
    trocar(q(c, 'esAprovMsg'), A.msg ? `<p class="${A.falhou ? (A.campo ? 'es-erro' : 'alert') : 'ok'}">${esc(A.msg)}</p>`
      : (r && !podeAprovar) ? '<p class="muted">Este texto não pode ser aprovado porque a conferência falhou. Gere de novo.</p>' : '')

    const ap = resumoAprovado()
    let ha
    if (ap) {
      const qa = quando(ap.aprovado_em), qg = quando(ap.gerado_em)
      ha = `<div class="es-card"><h3>Último resumo aprovado</h3>${textoEListas(ap.texto, ap.sugestoes)}
<p class="muted">Aprovado por ${ap.aprovado_por ? esc(ap.aprovado_por) : 'sem dado'}${qa ? ' ' + esc(qa) : ', hora não informada'}${qg ? ' · gerado ' + esc(qg) : ''}${num(ap.nivel_m) !== null ? ' · escrito para o cenário de ' + esc(metros(num(ap.nivel_m))) : ''}.</p></div>`
    } else ha = `<p class="muted">${estado() ? 'Nenhum resumo aprovado ainda.' : 'Último resumo aprovado: sem dado.'}</p>`
    trocar(q(c, 'esAprovado'), ha)
  }

  // ---------- ações ----------
  function publicar() {
    const P = S.pub
    if (P.enviando) return
    const v = num(P.valor), ref = P.referencia.trim(), por = P.por.trim()
    P.erros = {}; P.msg = ''; P.falhou = false
    if (v === null || v < 0 || v > 6) P.erros.valor = 'Digite um valor entre 0 e 6 metros.'
    if (!ref) P.erros.referencia = 'Escreva a referência da medida.'
    if (!por) P.erros.por = 'Escreva o nome de quem informa.'
    if (Object.keys(P.erros).length) {
      pintar()
      const alvo = document.getElementById(P.erros.valor ? 'esPubValor' : P.erros.referencia ? 'esPubRef' : 'esPubPor')
      if (alvo) alvo.focus()
      return
    }
    const corpo = { valor_m: Math.round(v * 100) / 100, tipo: P.tipo === 'previsto' ? 'previsto' : 'observado', referencia: ref, por }
    const antes = estado() && obj(estado().nivel) ? (estado().nivel.informado_em || '') : ''
    P.enviando = true
    pintar()
    enviar('/api/nivel', corpo).then(r => {
      const dev = obj(r) ? (obj(r.nivel) || (r.valor_m != null ? r : null)) : null
      S.nivelLocal = Object.assign({ informado_em: new Date().toISOString() }, corpo, dev || {}, { _antes: antes })
      P.valor = ''
      const campo = document.getElementById('esPubValor')
      if (campo) campo.value = ''
      P.msg = 'Nível de ' + nf(corpo.valor_m, 2, 2) + ' m publicado ' + quando(Date.now()) + '.'
      const a = api()
      try { if (a && typeof a.sincronizar === 'function') a.sincronizar() } catch (e) { }
    }).catch(e => {
      P.falhou = true
      P.msg = msgErro(e, 'O nível não foi publicado.')
    }).then(() => { P.enviando = false; pintar() })
  }

  function gerar() {
    const R = S.resumo
    if (R.gerando) return
    const nivel = nivelCenario(), pedido = ++R.pedido
    R.gerando = true; R.erro = ''; R.pedidoNivel = nivel
    S.aprov.msg = ''; S.aprov.falhou = false; S.aprov.campo = false
    pintar()
    enviar('/api/resumo', { nivel_m: nivel }).then(r => {
      if (pedido !== R.pedido) return
      if (!obj(r)) throw new Error('resposta vazia')
      R.dados = r; R.nivel = nivel; R.recebidoEm = Date.now()
    }).catch(e => {
      if (pedido !== R.pedido) return
      R.erro = e && e.message === 'resposta vazia' ? 'O servidor respondeu sem resumo. O resumo não foi gerado.' : msgErro(e, 'O resumo não foi gerado.')
    }).then(() => { if (pedido === R.pedido) { R.gerando = false; pintar() } })
  }

  function aprovar() {
    const A = S.aprov, r = obj(S.resumo.dados)
    if (A.enviando || !r || !conferenciaOk(r)) return
    const nome = A.nome.trim()
    A.msg = ''; A.falhou = false; A.campo = false
    if (!nome) {
      A.falhou = true; A.campo = true; A.msg = 'Escreva o nome de quem aprova.'
      pintar()
      const campo = document.getElementById('esAprovNome')
      if (campo) campo.focus()
      return
    }
    if (r.id == null) { A.falhou = true; A.msg = 'Este resumo veio sem identificação. Gere de novo.'; pintar(); return }
    const antes = estado() && obj(estado().resumo_aprovado) ? (estado().resumo_aprovado.aprovado_em || '') : ''
    A.enviando = true
    pintar()
    enviar('/api/resumo/aprovar', { id: r.id, aprovado_por: nome }).then(resp => {
      const em = (obj(resp) && resp.aprovado_em) || new Date().toISOString()
      A.feitoId = r.id
      A.msg = 'Resumo aprovado por ' + nome + ' ' + quando(em) + '.'
      S.aprovadoLocal = { texto: r.texto, sugestoes: r.sugestoes, aprovado_por: nome, aprovado_em: em, gerado_em: r.gerado_em, _antes: antes }
      const a = api()
      try { if (a && typeof a.sincronizar === 'function') a.sincronizar() } catch (e) { }
    }).catch(e => {
      A.falhou = true
      A.msg = msgErro(e, 'O resumo não foi aprovado.')
    }).then(() => { A.enviando = false; pintar() })
  }

  // ---------- eventos (escutas próprias no contêiner; nada de <form> nem de data-do) ----------
  function aoClicar(ev) {
    const b = ev.target.closest('[data-es]')
    if (!b || b.disabled) return
    const a = b.dataset.es
    if (a === 'publicar') publicar()
    else if (a === 'gerar') gerar()
    else if (a === 'aprovar') aprovar()
    else if (a === 'todos') {
      S.verTodos = !S.verTodos
      pintar()
      const novo = document.querySelector('#' + ID + ' [data-es="todos"]')
      if (novo) novo.focus({ preventScroll: true })
    } else if (a === 'reais') {
      try { localStorage.removeItem('elo-dados') } catch (e) { }
      carregarCenario()
      pintar()
    }
  }
  function aoDigitar(ev) {
    const t = ev.target, P = S.pub
    switch (t.id) {
      case 'esNivel': {
        const v = num(t.value)
        if (v !== null) S.nivelUser = Math.min(N_MAX, Math.max(N_MIN, Math.round(v * 10) / 10))
        const c = document.getElementById(ID)
        if (c) { pintarCenario(c); pintarResumo(c) }
        break
      }
      case 'esAnoSel': { S.ano = Number(t.value) || null; const c = document.getElementById(ID); if (c) pintarAno(c); break }
      case 'esPubValor': P.valor = t.value; limparPub('valor'); break
      case 'esPubTipo': P.tipo = t.value === 'previsto' ? 'previsto' : 'observado'; break
      case 'esPubRef': P.referencia = t.value; limparPub('referencia'); break
      case 'esPubPor': P.por = t.value; limparPub('por'); break
      case 'esAprovNome':
        S.aprov.nome = t.value
        if (S.aprov.campo) { S.aprov.campo = false; S.aprov.falhou = false; S.aprov.msg = ''; const c = document.getElementById(ID); if (c) pintarResumo(c) }
        break
    }
    guardarFoco(ev)
  }
  function limparPub(campo) {
    if (!S.pub.erros[campo]) return
    delete S.pub.erros[campo]
    const c = document.getElementById(ID)
    if (c) pintarAgora(c)
  }
  function aoTeclar(ev) {
    if (ev.key !== 'Enter' || ev.isComposing) return
    const id = ev.target.id
    if (id === 'esPubValor' || id === 'esPubRef' || id === 'esPubPor') { ev.preventDefault(); publicar() }
    else if (id === 'esAprovNome') { ev.preventDefault(); aprovar() }
  }
  function aoAbrir(ev) {
    const d = ev.target
    if (d && d.tagName === 'DETAILS' && d.dataset.k) {
      if (d.open) S.abertos[d.dataset.k] = true; else delete S.abertos[d.dataset.k]
    }
  }
  function guardarFoco(ev) {
    const t = ev.target
    if (!t || !t.id) return
    let ini = null, fim = null
    try { if (t.type === 'text') { ini = t.selectionStart; fim = t.selectionEnd } } catch (e) { }
    S.foco = { id: t.id, ini, fim }
  }

  // ---------- registro (não toca no DOM do app no carregamento) ----------
  window.eloExt = window.eloExt || {}
  if (!Array.isArray(window.eloExt.afterRender)) window.eloExt.afterRender = []
  window.eloExt.afterRender.push(function () { pintar() })
  try { const a = api(); if (a && typeof a.onChange === 'function') a.onChange(function () { pintar() }) } catch (e) { }
  window.eloSituacao = { repintar: pintar }
})()
