// seletor.js: listas de seleção com o visual do SOS Pelotas no lugar da lista nativa do sistema (fundo azul, cantos retos).
// Cada <select> ganha um botão e uma lista própria; o <select> continua na página, escondido, com o mesmo id e valor,
// então o código do app (onchange, $('id').value, validação de formulário) segue funcionando igual. Escolher uma opção
// muda o valor do <select> e dispara "input" e "change". Teclado: setas, Home/End, Enter/Espaço, Esc, letras (busca).
// Leitor de tela: botão com aria-haspopup="listbox" e aria-expanded; lista role="listbox" com aria-activedescendant.
// O app redesenha as telas trocando o HTML: um observador liga as listas novas sozinho.
(function () {
  'use strict'
  if (window.eloSeletor) return
  const ATR = 'data-elo-sel'
  let seq = 0, aberto = null

  const visivelTexto = sel => { const o = sel.options[sel.selectedIndex]; return o ? o.text : '' }

  function estilo() {
    if (document.getElementById('eloSeletorCss')) return
    const c = document.createElement('style'); c.id = 'eloSeletorCss'
    const P = ':is(#elo#elo#elo,html) ' // mais forte que as regras de botão do tema (#elo button{...})
    c.textContent = [
      P + '.eloSel{position:relative;display:block;width:100%;margin-top:4px}',
      // o <select> fica no lugar (para validação de formulário), invisível e fora do Tab
      P + '.eloSel>select{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;opacity:0!important;pointer-events:none!important;margin:0!important}',
      P + '.eloSelBotao{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:10px;width:100%;min-height:48px;padding:10px 12px 10px 14px;' +
        'border:1.5px solid #c3cfda;border-radius:12px;background:#fff;color:#102b45;font:inherit;font-size:16px;font-weight:600;line-height:1.3;cursor:pointer;text-align:left}',
      P + '.eloSelBotao:hover{border-color:#102b45}',
      P + '.eloSelBotao:focus-visible{outline:2.4px solid #185cbe;outline-offset:2px}',
      P + '.eloSelBotao[aria-expanded="true"]{border-color:#102b45;box-shadow:0 0 0 3px #102b4514}',
      P + '.eloSelBotao:disabled{cursor:default;color:#5b6b7b;background:#f4f6f8;border-color:#d2dce5}',
      P + '.eloSelTxt{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      P + '.eloSelSeta{flex:none;width:20px;height:20px;color:#b18117;transition:transform .15s}',
      P + '.eloSelBotao[aria-expanded="true"] .eloSelSeta{transform:rotate(180deg)}',
      P + '.eloSelLista{position:fixed;z-index:2147483000;box-sizing:border-box;margin:0;padding:6px;overflow:auto;overscroll-behavior:contain;background:#fff;' +
        'border:1px solid #d2dce5;border-radius:14px;box-shadow:0 14px 36px #102b4533;outline:none;color:#102b45;font-size:16px}',
      P + '.eloSelLista[hidden]{display:none}',
      P + '.eloSelGrupo{padding:10px 12px 4px;font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#40566b}',
      P + '.eloSelOp{display:flex;align-items:center;gap:10px;min-height:44px;padding:9px 12px;border-radius:10px;cursor:pointer;line-height:1.3}',
      P + '.eloSelOp.ativo{background:#edf3f8}',
      P + '.eloSelOp[aria-selected="true"]{font-weight:750}',
      P + '.eloSelOp[aria-disabled="true"]{color:#8a97a5;cursor:default}',
      P + '.eloSelOp .eloSelOk{flex:none;width:18px;height:18px;margin-left:auto;color:#b18117;visibility:hidden}',
      P + '.eloSelOp[aria-selected="true"] .eloSelOk{visibility:visible}',
      '@media (prefers-reduced-motion:reduce){' + P + '.eloSelSeta{transition:none}}',
      '@media (forced-colors:active){' + P + '.eloSelOp.ativo{outline:2px solid Highlight}' + P + '.eloSelBotao{border:1px solid ButtonText}}'
    ].join('')
    document.head.appendChild(c)
  }

  const SETA = '<svg class="eloSelSeta" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>'
  const OK = '<svg class="eloSelOk" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

  function ligar(sel) {
    if (sel.hasAttribute(ATR) || sel.multiple || sel.size > 1 || sel.hidden) return
    const tinhaFoco = document.activeElement === sel // mover o select no DOM tira o foco dele
    const id = 'eloSel' + (++seq)
    sel.setAttribute(ATR, id)
    const caixa = document.createElement('span'); caixa.className = 'eloSel'
    const bot = document.createElement('button'); bot.type = 'button'; bot.className = 'eloSelBotao'; bot.id = id + 'b'
    bot.setAttribute('aria-haspopup', 'listbox'); bot.setAttribute('aria-expanded', 'false'); bot.setAttribute('aria-controls', id + 'l')
    bot.innerHTML = '<span class="eloSelTxt"></span>' + SETA
    const lista = document.createElement('div'); lista.className = 'eloSelLista'; lista.id = id + 'l'; lista.hidden = true
    lista.setAttribute('role', 'listbox'); lista.tabIndex = -1
    sel.parentNode.insertBefore(caixa, sel)
    caixa.appendChild(bot); caixa.appendChild(sel)
    // a lista vai no mesmo "andar" do botão: dentro da janela aberta (top layer) ou do app
    ;(sel.closest('dialog') || document.getElementById('elo') || document.body).appendChild(lista)
    sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true')
    // <label for="id">: passa a apontar para o botão
    if (sel.id) document.querySelectorAll(`label[for="${CSS.escape(sel.id)}"]`).forEach(l => { l.htmlFor = bot.id })
    const S = { sel, bot, lista, caixa, ativo: -1, busca: '', buscaT: 0 }
    sel._eloSel = S
    // mudanças feitas pelo código do app (sel.value = ..., opção nova) atualizam o botão
    const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')
    const protoIdx = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex')
    Object.defineProperty(sel, 'value', { configurable: true, get() { return proto.get.call(this) }, set(v) { proto.set.call(this, v); pintar(S) } })
    Object.defineProperty(sel, 'selectedIndex', { configurable: true, get() { return protoIdx.get.call(this) }, set(v) { protoIdx.set.call(this, v); pintar(S) } })
    new MutationObserver(() => pintar(S)).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected', 'aria-label', 'hidden'] })
    sel.addEventListener('change', () => pintar(S))
    // o app às vezes devolve o foco ao <select> depois de redesenhar: o foco vai para o botão
    sel.addEventListener('focus', () => bot.focus({ preventScroll: true }))
    if (tinhaFoco || document.activeElement === sel) bot.focus({ preventScroll: true })
    bot.addEventListener('click', () => (aberto === S ? fechar(true) : abrir(S)))
    bot.addEventListener('keydown', ev => {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(ev.key) || (ev.altKey && ev.key === 'ArrowDown')) { ev.preventDefault(); abrir(S) }
    })
    lista.addEventListener('keydown', ev => tecla(S, ev))
    lista.addEventListener('click', ev => {
      const op = ev.target.closest('.eloSelOp'); if (!op || op.getAttribute('aria-disabled') === 'true') return
      escolher(S, +op.dataset.i)
    })
    lista.addEventListener('pointermove', ev => { const op = ev.target.closest('.eloSelOp'); if (op && +op.dataset.i !== S.ativo) marcar(S, +op.dataset.i, false) })
    lista.addEventListener('focusout', ev => { if (aberto === S && !S.caixa.contains(ev.relatedTarget) && !lista.contains(ev.relatedTarget)) fechar(false) })
    pintar(S)
  }

  function pintar(S) {
    const { sel, bot } = S
    if (!bot.isConnected) return
    bot.querySelector('.eloSelTxt').textContent = visivelTexto(sel) || ' '
    bot.disabled = sel.disabled
    S.caixa.hidden = sel.hidden
    // nome acessível: o rótulo visível (por <label>, que agora rotula o botão) ou o aria-label do select, mais o valor
    const rot = sel.getAttribute('aria-label')
    if (rot) bot.setAttribute('aria-label', rot + ': ' + visivelTexto(sel)); else bot.removeAttribute('aria-label')
  }

  function montarLista(S) {
    const { sel, lista } = S
    let html = '', i = 0
    const op = (o, idx) => `<div class="eloSelOp" role="option" id="${lista.id}o${idx}" data-i="${idx}" aria-selected="${o.selected}"${o.disabled ? ' aria-disabled="true"' : ''}><span>${esc(o.text)}</span>${OK}</div>`
    for (const filho of sel.children) {
      if (filho.tagName === 'OPTGROUP') {
        const g = `${lista.id}g${i}`
        html += `<div role="group" aria-labelledby="${g}"><div class="eloSelGrupo" id="${g}" role="presentation">${esc(filho.label)}</div>`
        for (const o of filho.children) html += op(o, o.index)
        html += '</div>'; i++
      } else if (filho.tagName === 'OPTION') html += op(filho, filho.index)
    }
    lista.innerHTML = html
    const lab = S.caixa.closest('label') || document.querySelector(`label[for="${S.bot.id}"]`)
    const txt = lab ? [...lab.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ') : ''
    const nome = sel.getAttribute('aria-label') || txt
    if (nome && nome.trim()) lista.setAttribute('aria-label', nome.replace(/\s+/g, ' ').trim()); else lista.removeAttribute('aria-label')
  }

  function posicionar(S) {
    const r = S.bot.getBoundingClientRect(), vh = window.innerHeight, vw = window.innerWidth
    const baixo = vh - r.bottom - 10, cima = r.top - 10
    const paraCima = baixo < 220 && cima > baixo
    const alt = Math.max(120, Math.min(360, paraCima ? cima - 6 : baixo - 6))
    const L = S.lista
    L.style.maxHeight = alt + 'px'
    L.style.width = Math.min(Math.max(r.width, 200), vw - 16) + 'px'
    L.style.left = Math.max(8, Math.min(r.left, vw - 8 - Math.max(r.width, 200))) + 'px'
    if (paraCima) { L.style.top = ''; L.style.bottom = (vh - r.top + 6) + 'px' } else { L.style.bottom = ''; L.style.top = (r.bottom + 6) + 'px' }
  }

  function abrir(S) {
    if (S.sel.disabled) return
    if (aberto && aberto !== S) fechar(false)
    montarLista(S)
    S.lista.hidden = false
    S.bot.setAttribute('aria-expanded', 'true')
    posicionar(S)
    aberto = S
    marcar(S, S.sel.selectedIndex >= 0 ? S.sel.selectedIndex : primeiro(S, 0, 1), true)
    S.lista.focus({ preventScroll: true })
  }

  function fechar(focarBotao) {
    const S = aberto; if (!S) return
    aberto = null
    S.lista.hidden = true
    S.lista.removeAttribute('aria-activedescendant')
    S.bot.setAttribute('aria-expanded', 'false')
    if (focarBotao && S.bot.isConnected) S.bot.focus()
  }

  const opcoes = S => [...S.sel.options]
  function primeiro(S, de, passo) {
    const os = opcoes(S)
    for (let i = de; i >= 0 && i < os.length; i += passo) if (!os[i].disabled) return i
    return -1
  }

  function marcar(S, i, rolar) {
    if (i < 0) return
    const ant = S.lista.querySelector('.eloSelOp.ativo'); if (ant) ant.classList.remove('ativo')
    const el = S.lista.querySelector(`[data-i="${i}"]`)
    if (!el) return
    el.classList.add('ativo'); S.ativo = i
    S.lista.setAttribute('aria-activedescendant', el.id)
    if (rolar) el.scrollIntoView({ block: 'nearest' })
  }

  function escolher(S, i) {
    const o = S.sel.options[i]; if (!o || o.disabled) return
    const mudou = S.sel.selectedIndex !== i
    fechar(true)
    if (mudou) {
      S.sel.selectedIndex = i
      S.sel.dispatchEvent(new Event('input', { bubbles: true }))
      S.sel.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }

  function tecla(S, ev) {
    const n = S.sel.options.length
    let alvo = null
    switch (ev.key) {
      case 'ArrowDown': alvo = primeiro(S, Math.min(n - 1, S.ativo + 1), 1); if (alvo < 0) alvo = S.ativo; break
      case 'ArrowUp': alvo = primeiro(S, Math.max(0, S.ativo - 1), -1); if (alvo < 0) alvo = S.ativo; break
      case 'Home': alvo = primeiro(S, 0, 1); break
      case 'End': alvo = primeiro(S, n - 1, -1); break
      case 'PageDown': alvo = primeiro(S, Math.min(n - 1, S.ativo + 8), 1); break
      case 'PageUp': alvo = primeiro(S, Math.max(0, S.ativo - 8), -1); break
      case 'Enter': case ' ': ev.preventDefault(); escolher(S, S.ativo); return
      case 'Escape': ev.preventDefault(); ev.stopPropagation(); fechar(true); return
      case 'Tab': fechar(false); return
      default:
        if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
          // busca por letras: "val" vai para Valverde
          const agora = Date.now(); S.busca = (agora - S.buscaT > 700 ? '' : S.busca) + ev.key.toLowerCase(); S.buscaT = agora
          const norm = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
          const q = norm(S.busca), os = opcoes(S)
          for (let k = 1; k <= os.length; k++) {
            const i = (S.ativo + (S.busca.length > 1 ? 0 : 1) + k - 1 + os.length) % os.length
            if (!os[i].disabled && norm(os[i].text).startsWith(q)) { alvo = i; break }
          }
        }
    }
    if (alvo !== null && alvo >= 0) { ev.preventDefault(); marcar(S, alvo, true) }
  }

  // fecha ao tocar fora, e acompanha rolagem e tamanho da tela
  document.addEventListener('pointerdown', ev => {
    if (aberto && !aberto.lista.contains(ev.target) && !aberto.caixa.contains(ev.target)) fechar(false)
  }, true)
  addEventListener('resize', () => { if (aberto) posicionar(aberto) })
  addEventListener('scroll', ev => { if (aberto && !aberto.lista.contains(ev.target)) posicionar(aberto) }, true)

  function varrer(raiz) {
    estilo()
    ;(raiz || document).querySelectorAll(`select:not([${ATR}])`).forEach(ligar)
    // lista de um select que saiu da página (o app redesenhou) vai embora junto
    document.querySelectorAll('.eloSelLista').forEach(l => {
      const s = document.querySelector(`select[${ATR}="${l.id.slice(0, -1)}"]`)
      if (!s) { if (aberto && aberto.lista === l) aberto = null; l.remove() }
    })
  }
  let pend = 0
  new MutationObserver(() => { if (!pend) pend = requestAnimationFrame(() => { pend = 0; varrer() }) })
    .observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] })
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => varrer())
  else varrer()
  window.eloSeletor = { varrer, fechar: () => fechar(false) }
})()
