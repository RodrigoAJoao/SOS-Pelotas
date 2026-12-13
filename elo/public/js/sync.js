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
  const PIN_KEY = 'elo-gestor-pin'
  const T_ESTADO = 20000, T_AOVIVO = 60000, T_ENVIO = 2500

  // Mesma regra do app: armazenamento local se existir, senão a ponte do lançador.
  const read = k => { try { return localStorage.getItem(k) } catch { try { return bridge.get(k) } catch { return null } } }
  const write = (k, v) => { try { bridge.set(k, v) } catch { } try { localStorage.setItem(k, v) } catch { } }
  const parse = (s, def = null) => { try { return JSON.parse(s) ?? def } catch { return def } }

  const S = {
    estado: parse(read(CACHE.estado)), aoVivo: parse(read(CACHE.aoVivo)),
    online: false, tentou: false, sincronizadoEm: null, erro: null, pinRecusado: false
  }
  if (S.estado && S.estado._lido_em) S.sincronizadoEm = S.estado._lido_em
  let pin = ''
  try { pin = sessionStorage.getItem(PIN_KEY) || '' } catch { }
  const listeners = []
  const enviado = { alertas: null, abrigos: null } // último texto que o servidor e este navegador têm em comum
  let enviando = false, ultimoEnvio = 0

  const url = p => new URL(String(p).replace(/^\//, ''), location.href)
  async function call(method, path, body, ms) {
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

  function pedirPin() {
    const v = window.prompt('PIN do gestor (aparece no console do servidor):', '')
    if (v === null || !v.trim()) { S.pinRecusado = true; pintar(); return false }
    pin = v.trim(); S.pinRecusado = false
    try { sessionStorage.setItem(PIN_KEY, pin) } catch { }
    pintar(); enviar()
    return true
  }
  // Envio com PIN: pede o PIN se faltar ou se o servidor recusar, e tenta mais uma vez.
  async function send(method, path, body) {
    if (!pin && !pedirPin()) { const e = new Error('PIN do gestor não informado'); e.status = 401; throw e }
    try { return await call(method, path, body) }
    catch (e) {
      if (e.status !== 401) throw e
      pin = ''; try { sessionStorage.removeItem(PIN_KEY) } catch { }
      if (!pedirPin()) throw e
      return call(method, path, body)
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

  async function puxar() {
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
    try {
      const v = await call('GET', '/api/ao-vivo')
      S.aoVivo = v; write(CACHE.aoVivo, JSON.stringify(v)); avisar()
    } catch { }
  }
  async function enviar() {
    if (!isManager || enviando || !S.online || !pin) return
    enviando = true
    try {
      for (const k of ['alertas', 'abrigos']) {
        const local = read(KEYS[k]) || '[]'
        if (enviado[k] === null || local === enviado[k]) continue
        const lista = parse(local, [])
        if (!Array.isArray(lista)) continue
        try { await call('PUT', '/api/' + k, lista); enviado[k] = local; ultimoEnvio = Date.now(); S.erro = null }
        catch (e) {
          if (e.status === 401) { pin = ''; try { sessionStorage.removeItem(PIN_KEY) } catch { } }
          S.erro = String(e.message || e); break
        }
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
    faixa.addEventListener('click', ev => { if (ev.target.closest('button')) pedirPin() })
  }
  function pintar() {
    if (!faixa) return
    let txt = '', alerta = false, botao = false
    if (!S.tentou) txt = 'Conectando ao servidor…'
    else if (S.online) {
      txt = 'Atualizado ' + quando(S.sincronizadoEm)
      if (isManager && !pin) { txt = 'Alterações ficam só neste navegador até informar o PIN.'; alerta = true; botao = true }
      else if (pendente()) txt += ' · enviando alterações…'
    } else {
      alerta = true
      txt = S.sincronizadoEm ? 'Sem conexão. Mostrando os dados guardados ' + quando(S.sincronizadoEm) + '.' : 'Sem conexão com o servidor. Mostrando só o que está neste aparelho.'
    }
    faixa.className = alerta ? 'alerta' : ''
    faixa.textContent = txt
    if (botao) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Informar PIN'; faixa.appendChild(b) }
  }
  function avisar() {
    pintar()
    for (const f of listeners) { try { f() } catch (e) { console.error('elo sync:', e) } }
  }

  window.eloApi = {
    get: p => call('GET', p),
    send,
    estado: () => S.estado,
    aoVivo: () => S.aoVivo,
    status: () => ({ online: S.online, sincronizadoEm: S.sincronizadoEm, erro: S.erro }),
    onChange: f => { listeners.push(f) },
    sincronizar: async () => { await puxar(); if (isManager) await puxarAoVivo() },
    temPin: () => !!pin,
    pedirPin
  }

  montarFaixa(); pintar()
  setTimeout(() => {
    puxar(); setInterval(puxar, T_ESTADO)
    if (isManager) { puxarAoVivo(); setInterval(puxarAoVivo, T_AOVIVO); setInterval(enviar, T_ENVIO) }
  }, 0)
  window.addEventListener('online', puxar)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) puxar() })
})()
