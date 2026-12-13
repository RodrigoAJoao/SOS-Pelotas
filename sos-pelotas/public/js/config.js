// config.js: endereço do servidor do SOS Pelotas.
// Vazio: o app fala com o mesmo endereço de onde foi aberto (site ou servidor local).
// No app instalado (APK), o script do Capacitor (npm run apk:preparar) troca por algo como
// window.ELO_API = 'https://elo-pelotas.exemplo.com'
window.ELO_API = window.ELO_API || ''
