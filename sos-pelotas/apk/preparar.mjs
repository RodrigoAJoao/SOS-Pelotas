// preparar.mjs: monta a pasta www/ que vai dentro do APK, a partir de ../public.
// - Copia o app inteiro (páginas, js, dados), para funcionar sem internet desde a instalação.
// - Tira o sw.js: no APK os arquivos já estão no aparelho, não precisa de cópia offline.
// - Grava js/config.js com o endereço do servidor (ELO_API), de onde vêm alertas, abrigos e nível.
// Uso: npm run apk (usa o servidor publicado, https://sos.pelotas.workers.dev). Outro servidor: ELO_API=https://...
// npm run apk (no PowerShell: $env:ELO_API='https://...'). ELO_API vazio: o app mostra só os dados guardados.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const ORIGEM = path.resolve(AQUI, '..', 'public');
const DESTINO = path.join(AQUI, 'www');
// Só https: o app manda dados por esse endereço. http só para testar no emulador (10.0.2.2) ou no computador.
const API_OK = /^https:\/\/[^\s"'<>\\]+$|^http:\/\/(127\.0\.0\.1|localhost|10\.0\.2\.2)(:\d+)?\/?$/;

const SERVIDOR_PADRAO = 'https://sos.pelotas.workers.dev';
const api = (process.env.ELO_API ?? SERVIDOR_PADRAO).trim().replace(/\/+$/, '');
if (api && !API_OK.test(api)) {
  console.error(`ELO_API inválido: "${api}". Use https://... (http só para 127.0.0.1, localhost ou 10.0.2.2).`);
  process.exit(1);
}
if (!fs.existsSync(path.join(ORIGEM, 'index.html'))) {
  console.error('Não achei ../public/index.html. Gere as páginas antes: npm run paginas (em sos-pelotas/)');
  process.exit(1);
}

fs.rmSync(DESTINO, { recursive: true, force: true });
fs.cpSync(ORIGEM, DESTINO, { recursive: true });
fs.rmSync(path.join(DESTINO, 'sw.js'), { force: true });
fs.writeFileSync(path.join(DESTINO, 'js', 'config.js'),
  `// Gerado por apk/preparar.mjs: endereço do servidor do SOS Pelotas para o app instalado.\nwindow.ELO_API = ${JSON.stringify(api)}\nwindow.ELO_APK = true\n`);

const arquivos = fs.readdirSync(DESTINO, { recursive: true }).filter((f) => fs.statSync(path.join(DESTINO, f)).isFile());
console.log(`www/ pronto: ${arquivos.length} arquivos. Servidor: ${api || '(nenhum: só dados guardados no aparelho)'}`);
