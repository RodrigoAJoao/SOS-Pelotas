// ligacoes.js: faz os links de ligação (tel:) abrirem o discador no site e no PWA.
// O app roda dentro de um iframe do index.html. Um link tel: dentro do iframe tenta abrir no próprio iframe, a
// política de segurança do site (public/_headers, frame-src) bloqueia e o app fica em branco. Aqui o toque abre
// na janela principal: o celular abre o discador e o app continua na tela.
// No APK isso não acontece (o Android intercepta o tel: em qualquer quadro), então lá o link segue normal.
(function () {
  'use strict'
  if (window.ELO_APK === true) return
  document.addEventListener('click', ev => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return
    const a = ev.target.closest && ev.target.closest('a[href]')
    if (!a) return
    const href = a.getAttribute('href') || ''
    if (!/^tel:\+?[\d*#]+$/i.test(href)) return
    let topo = null
    try { topo = window.top !== window ? window.top : null } catch { topo = null }
    if (!topo) return // fora do iframe (página aberta direto): o link funciona sozinho
    ev.preventDefault()
    topo.location.href = href
  })
})()
