// sync.js: liga o Elo ao servidor sem mudar como o app guarda os dados.
// O app continua lendo alertas e abrigos do armazenamento do navegador; este módulo
// copia o que o servidor tem para as mesmas chaves (morador) e envia o que o gestor
// altera (gestor). Sem servidor, o app segue funcionando com o último dado guardado.
// Expõe window.eloApi para os outros módulos.
(function () {
  'use strict'
  const isManager = document.body.dataset.role === 'gestor'
  const bridge = parent.eloBridge
  const KEYS = { alertas: 'seg-pelotas-boletins-6', abrigos: 'seg-abrigos-v1' }
  const CACHE = { estado: 'elo-estado-v1', aoVivo: 'elo-aovivo-v1' }
  // o cidadão também lê o nível ao vivo (mapa de risco), com menos frequência que o painel do gestor
  const T_ESTADO = 20000, T_AOVIVO = 60000, T_AOVIVO_MORADOR = 300000, T_ENVIO = 2500

  // Mesma regra do app: armazenamento local se existir, senão a ponte do lançador.
  const read = k => { try { return localStorage.getItem(k) } catch { try { return bridge.get(k) } catch { return null } } }
  const write = (k, v) => { try { bridge.set(k, v) } catch { } try { localStorage.setItem(k, v) } catch { } }
  const parse = (s, def = null) => { try { return JSON.parse(s) ?? def } catch { return def } }

  const S = {
    estado: parse(read(CACHE.estado)), aoVivo: parse(read(CACHE.aoVivo)),
    online: false, tentou: false, sincronizadoEm: null, erro: null, pinRecusado: false
  }
  if (S.estado && S.estado._lido_em) S.sincronizadoEm = S.estado._lido_em
  const listeners = []
  const enviado = { alertas: null, abrigos: null } // último texto que o servidor e este navegador têm em comum
  let enviando = false, ultimoEnvio = 0

  // Endereço do servidor: o mesmo do site, ou o de js/config.js (window.ELO_API) no app instalado (APK).
  // Só https (o PIN do gestor vai num cabeçalho); http só para o computador ou o emulador do Android (10.0.2.2).
  const API_OK = /^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost|10\.0\.2\.2)(:\d+)?(\/|$)/
  const API = typeof window.ELO_API === 'string' && API_OK.test(window.ELO_API) ? window.ELO_API.replace(/\/+$/, '') + '/' : ''
  const url = p => new URL(String(p).replace(/^\//, ''), API || location.href)

  // PIN do gestor: só é pedido quando o servidor responde 401 (servidor com GESTOR_PIN).
  const PIN_KEY = 'elo-gestor-pin'
  let pin = ''
  try { pin = sessionStorage.getItem(PIN_KEY) || '' } catch { }
  function guardarPin(v) {
    pin = v
    try { if (v) sessionStorage.setItem(PIN_KEY, v); else sessionStorage.removeItem(PIN_KEY) } catch { }
  }
  function pedirPin(errado) {
    const v = window.prompt(errado ? 'PIN incorreto. Digite o PIN do gestor:' : 'Digite o PIN do gestor:', '')
    if (v === null || !v.trim()) { S.pinRecusado = true; pintar(); return false }
    guardarPin(v.trim()); S.pinRecusado = false; pintar()
    return true
  }

  // ---- painel de debug do lançador (só neste navegador; nada vai ao servidor) ----
  const dbg = k => parse(read(k))
  const semConexaoTeste = () => read('elo-debug-offline') === '1'
  const isoLocal = t => new Date(t - 3 * 3600000).toISOString().slice(0, 19) // hora de Pelotas (UTC-3), sem fuso
  const diaHoraLocal = t => isoLocal(t).slice(0, 16).replace('T', ' ')
  function furgTeste(f, real) {
    const agora = Date.now(), cm = Number.isFinite(+f.valor_cm) ? +f.valor_cm : (real && Number.isFinite(+real.valor_cm) ? +real.valor_cm : 20)
    const base = { valor_cm: cm, simulado: true, maximo_24h: { valor_cm: cm, medido_em: isoLocal(agora) } }
    if (f.modo === 'parada') {
      const desde = agora - 3 * 3600000
      return { ...base, data_hora_local: isoLocal(agora), lido_em: new Date(agora).toISOString(), status: 'parada', parada_desde: isoLocal(desde), repeticoes: 6, maximo_24h: { valor_cm: cm, medido_em: isoLocal(desde) } }
    }
    if (f.modo === 'antiga') {
      const t = agora - 3 * 86400000
      return { ...base, data_hora_local: isoLocal(t), lido_em: new Date(t).toISOString(), status: 'ok', maximo_24h: { valor_cm: cm, medido_em: isoLocal(t) } }
    }
    return { ...base, data_hora_local: isoLocal(agora), lido_em: new Date(agora).toISOString(), status: 'ok' }
  }
  const INMET_TESTE = {
    'tempestade-2': { evento: 'Tempestade', severidade: 'Perigo', cor: '#FFA500', riscos: ['TESTE do painel de debug. Ventos intensos (60-100 km/h) e queda de granizo.'] },
    'chuva-3': { evento: 'Chuvas Intensas', severidade: 'Grande Perigo', cor: '#FF0000', riscos: ['TESTE do painel de debug. Chuva superior a 60 mm/h ou maior que 100 mm/dia.'] },
    'vendaval-1': { evento: 'Vendaval', severidade: 'Perigo Potencial', cor: '#FFFE00', riscos: ['TESTE do painel de debug. Ventos de 40 a 60 km/h.'] },
  }
  function inmetTeste(i, real) {
    const m = INMET_TESTE[i.aviso]
    if (!m) return real
    const agora = Date.now()
    const av = { id: 'TESTE-' + i.aviso, ...m, inicio: diaHoraLocal(agora), fim: diaHoraLocal(agora + 24 * 3600000), instrucoes: ['Obtenha mais informações junto à Defesa Civil (199) e ao Corpo de Bombeiros (193).'], simulado: true }
    const r = real && typeof real === 'object' ? real : {}
    return { ...r, lido_em: r.lido_em || new Date(agora).toISOString(), status: r.status || 'ok', avisos: [av, ...(Array.isArray(r.avisos) ? r.avisos : [])] }
  }
  function comDebug(v) {
    const f = dbg('elo-debug-furg'), i = dbg('elo-debug-inmet')
    const temF = f && ['nivel', 'parada', 'antiga'].includes(f.modo), temI = i && INMET_TESTE[i.aviso]
    if (!temF && !temI) return v
    const out = { ...(v && typeof v === 'object' ? v : {}) }
    if (temF) out.furg = furgTeste(f, out.furg)
    if (temI) out.inmet = inmetTeste(i, out.inmet)
    return out
  }

  // ---- avisos do INMET para Pelotas: viram alertas automáticos no app do cidadão ----
  // O aviso aparece como o INMET emitiu (riscos e instruções), com a fonte e a validade. Quando o gestor publica o
  // aviso como alerta (fonte "INMET · aviso N ..."), o automático sai, para o cidadão não ver o mesmo aviso duas vezes.
  // Gravidade pelo grau do INMET: Perigo Potencial (amarelo) = moderada, Perigo (laranja) = severa, Grande Perigo (vermelho) = extrema.
  const gravidadeInmet = sev => { const t = String(sev || '').toLowerCase(); return /grande perigo/.test(t) ? 3 : /perigo potencial/.test(t) ? 1 : /perigo/.test(t) ? 2 : 0 }
  const corInmet = sev => ['', 'amarelo', 'laranja', 'vermelho'][gravidadeInmet(sev)]
  // Mesmos tipos do app: 0 inundação, 1 vendaval (inclui "Tempestade"), 2 chuva intensa, 3 outro risco.
  const tipoInmet = ev => { const t = String(ev || '').toLowerCase(); return /inunda|enchente|alagamento/.test(t) ? 0 : /vendaval|vento|tempestade|ciclone|tornado/.test(t) ? 1 : /chuva/.test(t) ? 2 : 3 }
  const horaInmet = t => /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(String(t || '')) ? String(t).slice(0, 16).replace(' ', 'T') : ''
  // Vários avisos do mesmo evento se sobrepõem (um amarelo para a região toda e laranjas para o pior momento, um por
  // janela de tempo). O cidadão vê um cartão por tipo de evento: o aviso mais grave em vigor agora (ou, se nenhum
  // começou, o próximo a começar) e uma linha "Depois:" com os que continuam depois dele. Cálculo pelo código, sem IA.
  function inmetAlertas() {
    const v = comDebug(S.aoVivo), avisos = v && v.inmet && Array.isArray(v.inmet.avisos) ? v.inmet.avisos : []
    if (!avisos.length) return []
    const publicados = (a => Array.isArray(a) ? a : [])(parse(read(KEYS.alertas), []))
      .filter(b => b && !b.closed && Array.isArray(b.versions) && Date.parse(String(b.until) + ':00-03:00') > Date.now())
    const agora = Date.now(), ms = t => Date.parse(t + ':00-03:00')
    const dh = t => t.slice(8, 10) + '/' + t.slice(5, 7) + ' às ' + t.slice(11, 16)
    const refDe = av => `INMET · aviso ${av.id != null ? av.id : ''}`
    // alertas que o gestor publicou a partir de um aviso do INMET: o aviso sai da lista automática
    const doInmet = publicados.map(b => ({ b, fonte: b.versions.map(q => String(q && q.source || '')).find(f => f.startsWith('INMET · aviso ')) })).filter(x => x.fonte)
    const grupos = new Map()
    avisos.forEach((av, i) => {
      if (!av || typeof av !== 'object') return
      const fim = horaInmet(av.fim), ini = horaInmet(av.inicio) || fim
      if (!fim || !(ms(fim) > agora)) return
      if (doInmet.some(x => x.fonte.startsWith(refDe(av) + ' '))) return
      const kind = tipoInmet(av.evento)
      if (!grupos.has(kind)) grupos.set(kind, [])
      grupos.get(kind).push({ av, i, ini, fim, sev: gravidadeInmet(av.severidade), cor: corInmet(av.severidade), jaComecou: ms(ini) <= agora })
    })
    const out = []
    for (const [kind, lista] of grupos) {
      const emVigor = lista.filter(x => x.jaComecou).sort((a, b) => b.sev - a.sev || ms(b.fim) - ms(a.fim))
      const proximos = lista.filter(x => !x.jaComecou).sort((a, b) => ms(a.ini) - ms(b.ini) || b.sev - a.sev)
      const top = emVigor[0] || proximos[0]
      // a Defesa Civil já publicou, a partir do INMET, um alerta deste tipo tão grave quanto: o automático não repete
      if (doInmet.some(x => x.b.kind === kind && (Number(x.b.versions[x.b.versions.length - 1].severity) || 0) >= top.sev)) continue
      // em ordem de fim (o que acaba antes vem antes), que é a ordem em que cada um passa a ser o mais grave em vigor
      const depois = lista.filter(x => x !== top && ms(x.fim) > ms(top.fim)).sort((a, b) => ms(a.fim) - ms(b.fim) || b.sev - a.sev)
        .map(x => (x.cor || 'aviso') + (x.jaComecou ? ' até ' + dh(x.fim) : ' de ' + dh(x.ini) + ' até ' + (x.ini.slice(0, 10) === x.fim.slice(0, 10) ? x.fim.slice(11, 16) : dh(x.fim)))).join(' · ')
      const av = top.av, comeca = top.jaComecou ? '' : dh(top.ini)
      const riscos = (Array.isArray(av.riscos) ? av.riscos : []).join(' '), instr = (Array.isArray(av.instrucoes) ? av.instrucoes : [])[0] || ''
      const action = ((comeca ? `Começa em ${comeca}. ` : '') + riscos + (instr ? ' ' + instr : '') + (depois ? ` Depois: ${depois}.` : '')).replace(/\s+/g, ' ').trim().slice(0, 800)
      out.push({
        id: Number.isFinite(+av.id) ? 9e8 + (+av.id % 1e8) : 9e8 + 99e6 + top.i, kind, code: 'all', until: top.fim,
        inmet: { evento: String(av.evento || 'aviso'), cor: top.cor, comeca, depois },
        versions: [{ code: 'all', until: top.fim, action, severity: top.sev,
          source: `${refDe(av)} · ${av.evento || 'aviso'} (${av.severidade || 'sem grau'}${top.cor ? ', ' + top.cor : ''}) · automático`,
          time: top.ini ? `${top.ini.slice(8, 10)}/${top.ini.slice(5, 7)}/${top.ini.slice(0, 4)}, ${top.ini.slice(11, 16)}` : '' }]
      })
    }
    return out
  }
  const assinaturaInmet = () => JSON.stringify(inmetAlertas().map(a => [a.id, a.until, a.versions[0].severity]))

  async function call(method, path, body, ms) {
    if (semConexaoTeste()) { const e = new Error('sem conexão (teste do painel de debug)'); e.status = 0; throw e }
    const headers = {}
    if (body !== undefined) headers['content-type'] = 'application/json'
    if (pin && method !== 'GET') headers['x-gestor-pin'] = pin
    const r = await fetch(url(path), {
      method, headers, cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(ms || (method === 'GET' ? 8000 : 45000))
    })
    let j = null
    try { j = await r.json() } catch { }
    if (!r.ok) {
      const e = new Error((j && (j.erro || j.error)) || ('Erro ' + r.status)); e.status = r.status; throw e
    }
    return j
  }

  // Envio do gestor: se o servidor pedir PIN (401), pergunta e tenta mais uma vez.
  async function send(method, path, body) {
    try { return await call(method, path, body) } catch (e) {
      if (e.status !== 401 || !isManager) throw e
      const tinha = !!pin
      guardarPin('')
      if (!pedirPin(tinha)) throw e
      return await call(method, path, body)
    }
  }

  function aplicar(e) {
    let mudou = false
    for (const k of ['alertas', 'abrigos']) {
      if (!Array.isArray(e[k])) continue
      const remoto = JSON.stringify(e[k]), local = read(KEYS[k]) || '[]'
      if (!isManager) {
        // Morador espelha o servidor, mas um servidor recém-iniciado e vazio não apaga o que já estava guardado.
        if (remoto !== local && (e.atualizado_em || e[k].length)) { write(KEYS[k], remoto); mudou = true }
      } else if (enviado[k] === null) {
        // Primeiro contato do gestor: se o servidor já tem dados, eles valem; se está vazio, o envio leva os locais.
        if (e[k].length) { if (remoto !== local) { write(KEYS[k], remoto); mudou = true } enviado[k] = remoto }
        else enviado[k] = '[]'
      } else if (!e.atualizado_em && !e[k].length) {
        // Servidor reiniciado vazio: não apaga a lista do gestor; ela é enviada de novo.
        enviado[k] = '[]'
      } else if (remoto !== enviado[k] && local === enviado[k]) {
        // Outro gestor alterou e este navegador não tem edição pendente.
        write(KEYS[k], remoto); enviado[k] = remoto; mudou = true
      }
    }
    if (mudou && window.eloApp) window.eloApp.refresh()
  }

  // App instalado (APK) sem endereço de servidor: não há com quem falar; não adianta tentar.
  const SEM_SERVIDOR = window.ELO_APK === true && !API
  async function puxar() {
    // erro preenchido: a tela "Minha rua" também mostra que está usando os dados guardados
    if (SEM_SERVIDOR) { S.online = false; S.tentou = true; S.erro = 'app sem servidor configurado'; avisar(); return }
    const t0 = Date.now()
    try {
      const e = await call('GET', '/api/estado')
      S.estado = e; S.online = true; S.erro = null; S.sincronizadoEm = Date.now()
      write(CACHE.estado, JSON.stringify({ ...e, _lido_em: S.sincronizadoEm }))
      // Resposta pedida antes de um envio não pode desfazer o que acabou de ser enviado.
      if (!enviando && ultimoEnvio < t0) aplicar(e)
    } catch (err) { S.online = false; S.erro = String(err.message || err) }
    S.tentou = true
    avisar()
  }
  async function puxarAoVivo() {
    if (SEM_SERVIDOR) return
    try {
      const v = await call('GET', '/api/ao-vivo')
      const antes = isManager ? '' : assinaturaInmet()
      S.aoVivo = v; write(CACHE.aoVivo, JSON.stringify(v)); avisar()
      // cidadão: aviso do INMET novo, alterado ou vencido redesenha a lista de alertas
      if (!isManager && assinaturaInmet() !== antes && window.eloApp) window.eloApp.refresh()
    } catch { }
  }
  async function enviar() {
    // Sem PIN depois de o gestor cancelar o pedido: não insiste a cada 2,5 s; a faixa oferece "Digitar PIN".
    if (!isManager || enviando || !S.online || S.pinRecusado) return
    enviando = true
    try {
      for (const k of ['alertas', 'abrigos']) {
        const local = read(KEYS[k]) || '[]'
        if (enviado[k] === null || local === enviado[k]) continue
        const lista = parse(local, [])
        if (!Array.isArray(lista)) continue
        try { await send('PUT', '/api/' + k, lista); enviado[k] = local; ultimoEnvio = Date.now(); S.erro = null }
        catch (e) { S.erro = String(e.message || e); break }
      }
    } finally { enviando = false; pintar() }
  }
  const pendente = () => isManager && ['alertas', 'abrigos'].some(k => enviado[k] !== null && (read(KEYS[k]) || '[]') !== enviado[k])

  // Faixa de estado, fora da área que o app redesenha.
  const hora = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  const dia = t => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  const quando = t => (new Date(t).toDateString() === new Date().toDateString() ? '' : dia(t) + ' ') + 'às ' + hora(t)
  let faixa = null
  function montarFaixa() {
    const main = document.querySelector('#elo main')
    if (!main || faixa) return
    const st = document.createElement('style')
    st.textContent = '#eloSync{margin:10px 0 0;font-size:.86em;color:var(--muted);display:flex;gap:8px;align-items:center;flex-wrap:wrap}' +
      '#eloSync.alerta{color:var(--rose);font-weight:600}#eloSync button{font:inherit;padding:3px 10px;border:1px solid var(--line);border-radius:999px;background:transparent;color:inherit;cursor:pointer}'
    document.head.appendChild(st)
    faixa = document.createElement('div'); faixa.id = 'eloSync'; faixa.setAttribute('role', 'status')
    main.insertBefore(faixa, main.firstChild)
  }
  function pintar() {
    if (!faixa) return
    let txt = '', alerta = false
    if (!S.tentou) txt = 'Conectando ao servidor…'
    else if (S.online) {
      txt = 'Atualizado ' + quando(S.sincronizadoEm)
      if (pendente() && S.pinRecusado) {
        alerta = true
        faixa.className = 'alerta'
        faixa.textContent = txt + ' · alterações não enviadas: falta o PIN do gestor. '
        const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Digitar PIN'
        b.onclick = () => { if (pedirPin(false)) enviar() }
        faixa.appendChild(b)
        return
      }
      if (pendente()) txt += ' · enviando alterações…'
    } else {
      alerta = true
      // Diz o motivo certo: app sem servidor, aparelho sem internet, ou servidor que não respondeu.
      const motivo = semConexaoTeste() ? 'Sem conexão (teste do painel de debug).'
        : SEM_SERVIDOR ? 'Este app ainda não está ligado ao servidor do SOS Pelotas.'
        : navigator.onLine === false ? 'Sem internet.'
        : 'O servidor do SOS Pelotas não respondeu.'
      txt = motivo + (S.sincronizadoEm ? ' Mostrando os dados guardados ' + quando(S.sincronizadoEm) + '.' : ' Mostrando só o que está neste aparelho.')
    }
    faixa.className = alerta ? 'alerta' : ''
    faixa.textContent = txt
  }
  function avisar() {
    pintar()
    for (const f of listeners) { try { f() } catch (e) { console.error('elo sync:', e) } }
  }

  window.eloApi = {
    get: p => call('GET', p),
    send,
    estado: () => S.estado,
    aoVivo: () => comDebug(S.aoVivo),
    inmetAlertas,
    status: () => ({ online: S.online, sincronizadoEm: S.sincronizadoEm, erro: S.erro }),
    onChange: f => { listeners.push(f) },
    sincronizar: async () => { await puxar(); await puxarAoVivo() }
  }

  montarFaixa(); pintar()
  setTimeout(() => {
    puxar(); setInterval(puxar, T_ESTADO)
    puxarAoVivo(); setInterval(puxarAoVivo, isManager ? T_AOVIVO : T_AOVIVO_MORADOR)
    if (isManager) setInterval(enviar, T_ENVIO)
  }, 0)
  window.addEventListener('online', puxar)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) puxar() })
})()
