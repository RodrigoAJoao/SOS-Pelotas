// vendaval.js: protocolos de vendaval e de inundação (antes, na hora, depois) para o app do cidadão.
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
  // Resumo do alerta aberto: a primeira frase de cada fase.
  const resumoDe = fases => ({ antes: fases[0].itens[0], hora: fases[1].itens[0], depois: fases[2].itens[0] })
  const RESUMO_CHEIA = resumoDe(CHEIA)
  const RESUMO = resumoDe(PROTOCOLO)

  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

  /** Protocolo completo (Orientações) ou resumo em três linhas (alerta aberto). kind: 0 inundação, 1 vendaval. */
  function protocoloDe(kind, compacto) {
    const fases = kind === 0 ? CHEIA : kind === 1 ? PROTOCOLO : null
    if (!fases) return ''
    if (compacto) {
      const r = kind === 0 ? RESUMO_CHEIA : RESUMO
      return `<div class="vd-resumo"><p class="vd-rot">O que fazer ${kind === 0 ? 'na inundação' : 'no vendaval'}</p><ul>` +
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
      `${P} .guiaOculto{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}`
    document.head.appendChild(st)
  }

  const protocolo = compacto => protocoloDe(1, compacto)
  G.eloVendaval = { protocolo, PROTOCOLO, RESUMO }
  G.eloProtocolo = { de: protocoloDe, tem: kind => kind === 0 || kind === 1, CHEIA, RESUMO_CHEIA }
  if (!G.document) return
  const ext = G.eloExt = G.eloExt || { afterRender: [] }
  if (!Array.isArray(ext.afterRender)) ext.afterRender = []
  ext.afterRender.push(estilo)
  estilo()
})()
