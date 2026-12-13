// instalar.js: convite para instalar o SOS Pelotas como app (PWA), na página principal (index.html).
// - iPhone/iPad (Safari): o sistema não oferece instalar sozinho; mostra o passo a passo
//   (Compartilhar -> Adicionar à Tela de Início).
// - Android (Chrome): quando o navegador oferece (beforeinstallprompt), mostra o botão "Instalar".
// Não aparece se já estiver instalado, se a pessoa dispensou, nem dentro do APK.
(function () {
  'use strict'

  const CHAVE = 'elo-instalar-dispensado-em'
  const ESPERA_MS = 14 * 86_400_000 // quem dispensou vê o convite de novo depois de 14 dias

  // ---------- lógica (testada em server/test/instalar.test.js) ----------
  const ehIphone = ua => /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && /Mobile\//.test(ua)) // iPad novo diz "Macintosh"
  const ehSafari = ua => /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua)
  const dispensadoHaPouco = (em, agora) => Number.isFinite(em) && em > 0 && agora - em < ESPERA_MS
  // O app instalado abre sempre no cidadão (start_url do manifest): no painel do gestor não há convite.
  const ehGestor = perfil => /^gestor/.test(String(perfil || ''))
  function deveMostrar({ ua = '', instalado = false, dispensadoEm = 0, agora = Date.now(), perfil = '' } = {}) {
    if (instalado || ehGestor(perfil) || dispensadoHaPouco(dispensadoEm, agora)) return null
    return ehIphone(ua) && ehSafari(ua) ? 'ios' : null
  }

  window.eloInstalar = { deveMostrar }
  if (typeof document === 'undefined') return

  // ---------- tela ----------
  const lerEm = () => { try { return Number(localStorage.getItem(CHAVE)) || 0 } catch (e) { return 0 } }
  const dispensar = () => { try { localStorage.setItem(CHAVE, String(Date.now())) } catch (e) { } }
  const instalado = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true
  const perfil = new URLSearchParams(location.search).get('p') || ''
  if (instalado() || /\bwv\b|Capacitor/i.test(navigator.userAgent) || ehGestor(perfil)) return // instalado, APK ou gestor

  function aviso(texto, botaoInstalar) {
    if (document.getElementById('eloInstalar') || dispensadoHaPouco(lerEm(), Date.now())) return
    const caixa = document.createElement('div')
    caixa.id = 'eloInstalar'
    caixa.setAttribute('role', 'dialog')
    caixa.setAttribute('aria-label', 'Instalar o SOS Pelotas')
    caixa.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(80px + env(safe-area-inset-bottom,0px));z-index:50;' +
      'width:min(420px,calc(100% - 24px));box-sizing:border-box;padding:12px 14px;border-radius:14px;background:#fff;color:#102b45;' +
      'box-shadow:0 10px 30px #102b4540;border:1px solid #d2dce5;font:15px/1.4 system-ui,-apple-system,sans-serif;display:flex;gap:10px;align-items:center'
    const t = document.createElement('div'); t.style.flex = '1'; t.textContent = texto
    caixa.appendChild(t)
    const btn = (rotulo, primario) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = rotulo
      b.style.cssText = 'flex:none;min-height:40px;padding:8px 12px;border-radius:9px;font:600 14px system-ui,sans-serif;cursor:pointer;' +
        (primario ? 'background:#102b45;color:#fff;border:1px solid #102b45' : 'background:#fff;color:#102b45;border:1px solid #d2dce5')
      caixa.appendChild(b); return b
    }
    if (botaoInstalar) btn('Instalar', true).onclick = () => { caixa.remove(); botaoInstalar() }
    btn(botaoInstalar ? 'Agora não' : 'Entendi', false).onclick = () => { dispensar(); caixa.remove() }
    document.body.appendChild(caixa)
  }

  if (deveMostrar({ ua: navigator.userAgent, instalado: instalado(), dispensadoEm: lerEm(), perfil }) === 'ios') {
    setTimeout(() => aviso('Instale o SOS Pelotas: toque em Compartilhar (quadrado com seta) e depois em "Adicionar à Tela de Início".'), 2500)
  }
  // Android (Chrome): o navegador avisa que pode instalar; o pedido só abre com um toque da pessoa.
  // No computador o Chrome tem o próprio botão de instalar na barra de endereço: o convite fica só no celular.
  window.addEventListener('beforeinstallprompt', ev => {
    if (!/Android/i.test(navigator.userAgent)) return
    ev.preventDefault()
    aviso('Instale o SOS Pelotas no celular para abrir mais rápido e sem internet.', () => { ev.prompt(); ev.userChoice.then(r => { if (r.outcome !== 'accepted') dispensar() }).catch(() => { }) })
  })
  window.addEventListener('appinstalled', () => { dispensar(); document.getElementById('eloInstalar')?.remove() })
})()
