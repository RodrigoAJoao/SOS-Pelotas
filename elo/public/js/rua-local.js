// rua-local.js: nome da rua perto de um ponto (GPS ou ponto marcado no mapa), para mostrar "rua · bairro" na localização.
// Usa dados/ruas_grade.json (gerado por dados/gerar_ruas_grade.py a partir dos endereços do Censo 2022 do kit): a rua
// mais comum em cada quadrado de cerca de 45 m. Procura o quadrado do ponto e os vizinhos (até ~90 m) e devolve a
// rua do mais próximo. É uma aproximação: perto de esquinas pode sair a rua do lado. Funciona sem internet (cópia offline).
// Expõe window.eloRuaLocal = { de(lat, lon) } -> nome da rua ou '' (enquanto a grade carrega, também '').
(function () {
  'use strict'
  const RAIO_M = 90
  let G = null, pedido = null

  function carregar() {
    if (pedido) return pedido
    pedido = fetch(new URL('dados/ruas_grade.json', location.href))
      .then(r => (r.ok ? r.json() : null))
      .then(j => {
        if (!j || !Array.isArray(j.ruas) || !j.linhas) return
        const linhas = new Map()
        for (const [i, txt] of Object.entries(j.linhas)) {
          const m = new Map()
          for (const par of String(txt).split(',')) { const [a, b] = par.split(':'); m.set(+a, +b) }
          linhas.set(+i, m)
        }
        G = { lat0: +j.lat0, lon0: +j.lon0, dlat: +j.dlat, dlon: +j.dlon, ruas: j.ruas, linhas }
        if (window.eloApp && typeof window.eloApp.refresh === 'function') window.eloApp.refresh()
      })
      .catch(() => { pedido = null })
    return pedido
  }

  function de(lat, lon) {
    if (!G) { carregar(); return '' }
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return ''
    const fi = (lat - G.lat0) / G.dlat, fj = (lon - G.lon0) / G.dlon
    const i0 = Math.floor(fi), j0 = Math.floor(fj)
    const my = 111320 * G.dlat, mx = 111320 * Math.cos(lat * Math.PI / 180) * G.dlon
    let melhor = -1, md = Infinity
    for (let di = -2; di <= 2; di++) {
      const linha = G.linhas.get(i0 + di)
      if (!linha) continue
      for (let dj = -2; dj <= 2; dj++) {
        const k = linha.get(j0 + dj)
        if (k === undefined) continue
        const d = Math.hypot((i0 + di + 0.5 - fi) * my, (j0 + dj + 0.5 - fj) * mx)
        if (d < md) { md = d; melhor = k }
      }
    }
    return melhor >= 0 && md <= RAIO_M ? String(G.ruas[melhor] || '') : ''
  }

  carregar()
  window.eloRuaLocal = { de }
})()
