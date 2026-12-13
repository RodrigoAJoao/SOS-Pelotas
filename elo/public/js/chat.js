// chat.js: aba "Chatbot" do painel do gestor (Elo).
// Por enquanto só a interface: as respostas são automáticas e avisam que a IA ainda não está ligada.
// Para ligar a IA (OpenRouter), troque a função responder() por uma chamada ao servidor
// (ex.: POST /api/chat com o PIN do gestor). A chave fica só no servidor, nunca aqui.
// O app recria o contêiner #eloChat a cada render; a conversa fica guardada neste módulo.
(function () {
  'use strict'

  const ext = window.eloExt = window.eloExt || { afterRender: [] }
  if (!Array.isArray(ext.afterRender)) ext.afterRender = []

  const ID = 'eloChat'
  const AVISO = 'Ainda não estou ligado à inteligência artificial. Quando estiver, vou responder com os dados deste painel: alertas publicados, leituras ao vivo, cenário por nível e locais de apoio.'
  const S = { msgs: [{ de: 'bot', texto: 'Olá! Sou o assistente do painel da Defesa Civil. ' + AVISO }], rascunho: '', foco: false, esperando: false }

  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const hora = d => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

  // Ponto de troca: hoje devolve a resposta fixa.
  async function responder(texto) {
    return AVISO
  }

  function estilo() {
    if (document.getElementById('eloChatCss')) return
    const st = document.createElement('style')
    st.id = 'eloChatCss'
    const p = '#' + ID
    st.textContent = [
      p + ' .ch{display:grid;gap:12px}',
      p + ' .chLista{display:grid;gap:10px;max-height:min(60vh,520px);overflow-y:auto;padding:4px 2px}',
      p + ' .chMsg{max-width:85%;padding:10px 13px;border-radius:12px;line-height:1.45;overflow-wrap:anywhere;white-space:pre-wrap}',
      p + ' .chMsg small{display:block;margin-top:4px;font-size:.78em;color:var(--muted)}',
      p + ' .chBot{justify-self:start;background:var(--lilac);color:var(--ink);border-bottom-left-radius:4px}',
      p + ' .chEu{justify-self:end;background:var(--p);color:#fff;border-bottom-right-radius:4px}',
      p + ' .chEu small{color:#ffffffcc}',
      p + ' .chCampo{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:end}',
      p + ' .chCampo textarea{min-height:48px;max-height:160px;resize:vertical;width:100%}',
      p + ' .chAviso{font-size:.85em}'
    ].join('\n')
    document.head.appendChild(st)
  }

  function html() {
    return '<section class="panel box ch" aria-labelledby="chT">' +
      '<h2 id="chT">Assistente do painel</h2>' +
      '<p class="muted chAviso">Em preparação: a IA ainda não está ligada e as respostas abaixo são automáticas.</p>' +
      '<div class="chLista" id="chLista" role="log" aria-live="polite">' +
      S.msgs.map(m => '<p class="chMsg ' + (m.de === 'eu' ? 'chEu' : 'chBot') + '">' + esc(m.texto) + (m.em ? '<small>' + esc(m.em) + '</small>' : '') + '</p>').join('') +
      (S.esperando ? '<p class="chMsg chBot">Escrevendo…</p>' : '') + '</div>' +
      '<div class="chCampo"><label class="sr-only" for="chTexto" style="position:absolute;left:-9999px">Mensagem</label>' +
      '<textarea id="chTexto" rows="2" maxlength="800" placeholder="Escreva uma pergunta sobre a situação" autocomplete="off"></textarea>' +
      '<button type="button" class="primary" id="chEnviar"' + (S.esperando ? ' disabled' : '') + '>Enviar</button></div>' +
      '</section>'
  }

  function pintar() {
    const c = document.getElementById(ID)
    if (!c) return
    estilo()
    const foco = S.foco || (document.activeElement && document.activeElement.id === 'chTexto')
    c.innerHTML = html()
    const t = c.querySelector('#chTexto')
    t.value = S.rascunho
    if (foco) { try { t.focus({ preventScroll: true }) } catch (e) { t.focus() } }
    const l = c.querySelector('#chLista'); l.scrollTop = l.scrollHeight
    if (!c._chLigado) { c._chLigado = true; ligar(c) }
  }

  async function enviar() {
    const texto = S.rascunho.trim()
    if (!texto || S.esperando) return
    S.msgs.push({ de: 'eu', texto, em: hora(new Date()) })
    S.rascunho = ''; S.esperando = true; S.foco = true
    pintar()
    let r
    try { r = await responder(texto) } catch (e) { r = 'Não consegui responder agora. Tente de novo.' }
    S.msgs.push({ de: 'bot', texto: String(r || AVISO), em: hora(new Date()) })
    S.esperando = false
    pintar()
  }

  function ligar(c) {
    c.addEventListener('click', ev => { if (ev.target && ev.target.closest && ev.target.closest('#chEnviar')) enviar() })
    c.addEventListener('input', ev => { if (ev.target && ev.target.id === 'chTexto') S.rascunho = ev.target.value })
    c.addEventListener('keydown', ev => {
      if (ev.target && ev.target.id === 'chTexto' && ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); enviar() }
    })
    c.addEventListener('focusin', ev => { if (ev.target && ev.target.id === 'chTexto') S.foco = true })
    c.addEventListener('focusout', ev => { if (ev.target && ev.target.id === 'chTexto') S.foco = false })
  }

  ext.afterRender.push(function (st) {
    if (!st || !st.isManager) return
    pintar()
  })
  window.eloChat = { mensagens: () => S.msgs.slice() }
})()
