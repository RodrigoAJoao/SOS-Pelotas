// vendaval.js: protocolos de vendaval, inundação e chuva intensa (antes, na hora, depois) para o app do cidadão.
// Texto fixo, sem IA. Usado nas Orientações (aba Contatos) e no alerta aberto.
// "Fique no banheiro" segue a orientação de Diego, da Defesa Civil de Pelotas, na abertura do HackaPel 2026.
// Texto a validar com a Defesa Civil antes de uso real.
(function () {
  'use strict'

  const G = typeof window !== 'undefined' ? window : globalThis

  // Três fases, três frases curtas cada: leitura rápida no meio do evento.
  const PROTOCOLO = [
    { id: 'antes', titulo: 'Antes', itens: [
      'Recolha ou amarre o que pode voar.',
      'Carregue o celular e deixe a lanterna à mão.',
      'Separe documentos e remédios.',
    ] },
    { id: 'hora', titulo: 'Durante', itens: [
      'Fique no banheiro ou num corredor sem janela.',
      'Fique longe de janelas, árvores e postes.',
      'Não saia de casa nem de carro.',
    ] },
    { id: 'depois', titulo: 'Depois', itens: [
      'Não toque em fios caídos.',
      'Não suba no telhado com chuva ou vento.',
      'Precisa de lona? Peça à Defesa Civil.',
    ] },
  ]
  const CHEIA = [
    { id: 'antes', titulo: 'Antes', itens: [
      'Separe documentos, remédios e carregador.',
      'Suba móveis e aparelhos para o alto.',
      'Combine com a família para onde ir.',
    ] },
    { id: 'hora', titulo: 'Durante', itens: [
      'Saia quando a Defesa Civil pedir.',
      'Não atravesse água a pé nem de carro.',
      'Ficou ilhado? Acione os Bombeiros (193).',
    ] },
    { id: 'depois', titulo: 'Depois', itens: [
      'Volte só quando a Defesa Civil liberar.',
      'Não ligue a luz com a casa molhada.',
      'Jogue fora comida que tocou a água.',
    ] },
  ]
  // Chuva intensa: alagamento de rua, o evento mais frequente nos registros desde 2024.
  const CHUVA = [
    { id: 'antes', titulo: 'Antes', itens: [
      'Guarde documentos e remédios no alto, em saco plástico.',
      'Tire o lixo da calçada para não entupir o bueiro.',
      'Evite sair se não for preciso.',
    ] },
    { id: 'hora', titulo: 'Durante', itens: [
      'Não atravesse rua alagada a pé nem de carro.',
      'Fique longe de bueiros, valas e fios caídos.',
      'Ficou preso pela água? Ligue para os Bombeiros (193).',
    ] },
    { id: 'depois', titulo: 'Depois', itens: [
      'Evite contato com a água da rua: pode ter esgoto.',
      'Não ligue aparelhos que molharam.',
      'Jogue fora comida que tocou a água.',
    ] },
  ]
  // Resumo do alerta aberto: a primeira frase de cada fase.
  const resumoDe = fases => ({ antes: fases[0].itens[0], hora: fases[1].itens[0], depois: fases[2].itens[0] })
  const RESUMO_CHEIA = resumoDe(CHEIA)
  const RESUMO = resumoDe(PROTOCOLO)
  const FASES = { 0: CHEIA, 1: PROTOCOLO, 2: CHUVA }
  const ROTULO = { 0: 'na inundação', 1: 'no vendaval', 2: 'na chuva intensa' }

  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

  /** Protocolo completo (Orientações) ou resumo em três linhas (alerta aberto). kind: 0 inundação, 1 vendaval, 2 chuva intensa. */
  function protocoloDe(kind, compacto) {
    const fases = FASES[kind]
    if (!fases) return ''
    if (compacto) {
      const r = resumoDe(fases)
      return `<div class="vd-resumo"><p class="vd-rot">O que fazer ${ROTULO[kind]}</p><ul>` +
        `<li><b>Antes:</b> ${esc(r.antes)}</li><li><b>Durante:</b> ${esc(r.hora)}</li><li><b>Depois:</b> ${esc(r.depois)}</li></ul></div>`
    }
    return `<div class="vd-protocolo">` + fases.map(p => `<section class="vd-fase vd-${p.id}"><h4>${esc(p.titulo)}</h4><ul>${p.itens.map(i => `<li>${esc(i)}</li>`).join('')}</ul></section>`).join('') + '</div>'
  }

  function estilo() {
    if (!G.document || document.getElementById('eloVendavalCss')) return
    const P = 'html body #elo#elo'
    const st = document.createElement('style')
    st.id = 'eloVendavalCss'
    st.textContent =
      `${P} .vd-protocolo{display:grid;gap:10px;margin-top:4px}` +
      `${P} .vd-fase h4{margin:0 0 2px;font-size:.95em}` +
      `${P} .vd-fase ul,${P} .vd-resumo ul{margin:0;padding-left:1.2em;display:grid;gap:2px}` +
      `${P} .vd-resumo{display:grid;gap:4px}` +
      `${P} .vd-rot{margin:0;font-weight:700}` +
      // Orientações: lista fechada; a do evento em vigor ganha fundo claro na cor do nível (sem selo)
      `${P} .guide details.guiaItem{border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin-top:10px}` +
      `${P} .guide details.guiaAtivo{border-color:#e7a9bc;background:#fdeef3}` +
      `${P} .guide details.guiaAtivo.level2{border-color:#efb27c;background:#fff1e3}` +
      `${P} .guide details.guiaAtivo.level3{border-color:#d9738b;background:#fde8ec}` +
      `${P} .guiaOculto{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}` +
      // formulário do alerta (gestor): o guia fixo que o cidadão também vê
      `${P} .eloGuiaForm{grid-column:1/-1;border:1px dashed var(--line);border-radius:8px;padding:10px 12px;display:grid;gap:4px;font-size:.94em}` +
      `${P} .eloGuiaForm p{margin:0}`
    document.head.appendChild(st)
  }

  // Gestor: no formulário do alerta, mostra abaixo de "Orientação recebida" o guia fixo que o cidadão também vê,
  // para a orientação escrita não repetir nem contradizer o guia.
  function guiaNoFormulario() {
    const tipo = document.getElementById('hazard'), campo = document.getElementById('guidance')
    if (!tipo || !campo) return
    const rot = campo.closest('label') || campo
    let caixa = document.getElementById('eloGuiaForm')
    if (!caixa || caixa.previousElementSibling !== rot) {
      if (caixa) caixa.remove()
      caixa = document.createElement('div'); caixa.id = 'eloGuiaForm'; caixa.className = 'eloGuiaForm'; caixa.setAttribute('aria-live', 'polite')
      rot.insertAdjacentElement('afterend', caixa)
    }
    const k = Number(tipo.value)
    caixa.innerHTML = k in FASES
      ? '<p class="muted">O cidadão também vê este guia no alerta e na aba Contatos. Na orientação, escreva só o que é deste alerta.</p>' + protocoloDe(k, true)
      : '<p class="muted">Para "outro risco" não há guia fixo: o cidadão vê só a orientação escrita aqui.</p>'
  }

  const protocolo = compacto => protocoloDe(1, compacto)
  G.eloVendaval = { protocolo, PROTOCOLO, RESUMO }
  G.eloProtocolo = { de: protocoloDe, tem: kind => kind in FASES, CHEIA, CHUVA, RESUMO_CHEIA }
  if (!G.document) return
  const ext = G.eloExt = G.eloExt || { afterRender: [] }
  if (!Array.isArray(ext.afterRender)) ext.afterRender = []
  ext.afterRender.push(estilo)
  estilo()
  if (document.body && document.body.dataset.role === 'gestor') {
    ext.afterRender.push(guiaNoFormulario)
    document.addEventListener('change', ev => { if (ev.target && ev.target.id === 'hazard') guiaNoFormulario() })
  }
})()
