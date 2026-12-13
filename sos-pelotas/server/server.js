// server.js: servidor Node do Elo (uso local e hospedagens com Node). Só módulos nativos do Node 22.
// As rotas da API ficam em api.js, o mesmo módulo que o Worker da Cloudflare usa; aqui ficam só
// a porta, os arquivos estáticos, o estado em disco e a leitura do corpo com limite de tamanho.
import http from 'node:http';
import path from 'node:path';
import { promises as fs, createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { abrirEstado, lerJson, gravarJsonAtomico } from './estado.js';
import { abrirRegistros } from './registros.js';
import { criarFontes } from './fontes.js';
import { cenarioValido } from './ia.js';
import { criarApi, redigir, ErroHttp, LIMITE_CORPO, LOCAL, PIN_MINIMO } from './api.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..');

const AUSENTE = Symbol('arquivo ausente');

/**
 * Pode abrir o servidor neste endereço? Fora do próprio computador, o painel do gestor publica
 * alertas para a cidade inteira: sem GESTOR_PIN forte, qualquer pessoa publicaria um alerta falso.
 * Devolve a mensagem do problema, ou null se pode abrir.
 */
export function problemaParaAbrir(host, env) {
  if (LOCAL.includes(host)) return null;
  const pin = (env.GESTOR_PIN ?? '').trim();
  if (!pin) return `Servidor em ${host} (acessível pela rede) sem GESTOR_PIN: defina GESTOR_PIN para proteger o painel do gestor.`;
  if (pin.length < PIN_MINIMO) return `GESTOR_PIN curto demais: use pelo menos ${PIN_MINIMO} caracteres quando o servidor fica acessível pela rede.`;
  return null;
}

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

function responderJson(res, status, corpo, cabecalhos = {}) {
  const texto = JSON.stringify(corpo);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(texto),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...cabecalhos,
  });
  res.end(texto);
}

/** Lê o corpo como texto, com limite de 1 MB (a interpretação do JSON fica em api.js). */
function lerTexto(req) {
  return new Promise((resolver, rejeitar) => {
    if (Number(req.headers['content-length']) > LIMITE_CORPO) {
      req.resume();
      rejeitar(new ErroHttp(413, 'Corpo maior que 1 MB.'));
      return;
    }
    const pedacos = [];
    let total = 0;
    let estourou = false;
    req.on('data', (p) => {
      if (estourou) return;
      total += p.length;
      if (total > LIMITE_CORPO) {
        estourou = true;
        pedacos.length = 0;
        rejeitar(new ErroHttp(413, 'Corpo maior que 1 MB.'));
        return;
      }
      pedacos.push(p);
    });
    req.on('error', () => rejeitar(new ErroHttp(400, 'Não foi possível ler o corpo do pedido.')));
    req.on('end', () => { if (!estourou) resolver(Buffer.concat(pedacos).toString('utf8')); });
  });
}

/**
 * Resolve um caminho de URL dentro da pasta pública. Devolve null se o pedido tentar sair dela.
 * (Exportada para os testes.)
 */
export function caminhoEstatico(dirPublic, caminhoUrl) {
  let decodificado;
  try {
    decodificado = decodeURIComponent(caminhoUrl);
  } catch {
    return null;
  }
  if (!decodificado.startsWith('/')) return null;
  if (/[\0\\:]/.test(decodificado)) return null; // byte nulo, barra invertida, letra de unidade ou fluxo NTFS
  const partes = decodificado.split('/');
  if (partes.some((p) => p === '..' || (p.startsWith('.') && p !== '.'))) return null; // sobe de pasta ou arquivo oculto
  const raiz = path.resolve(dirPublic);
  const alvo = path.resolve(raiz, '.' + decodificado);
  if (alvo !== raiz && !alvo.startsWith(raiz + path.sep)) return null;
  return alvo;
}

/**
 * Monta o servidor (sem abrir a porta). Devolve { servidor, fontes, versao, iaConfigurada, modeloIA }.
 */
export async function criarApp({
  dirPublic = path.join(RAIZ, 'public'),
  dirData = path.join(RAIZ, 'data'),
  env = process.env,
  fetchImpl = globalThis.fetch,
  registrar = console.log,
  fontes: fontesDeFora = null,
} = {}) {
  const pacote = await lerJson(path.join(RAIZ, 'package.json'), {}).catch(() => ({}));
  const versao = pacote?.version ?? '0.0.0';

  const log = redigir(env, registrar); // estado, fontes e rotas: nenhum log escreve a chave da IA
  const estado = await abrirEstado(path.join(dirData, 'estado.json'), { registrar: log });
  const arquivoCache = path.join(dirData, 'cache-fontes.json');
  const registros = await abrirRegistros(path.join(dirData, 'registros.json'), { registrar: log });
  const fontes = fontesDeFora ?? criarFontes({
    env,
    fetchImpl,
    registrar: log,
    armazem: { ler: () => lerJson(arquivoCache, null), gravar: (retrato) => gravarJsonAtomico(arquivoCache, retrato) },
    lerQueryDcrs: () => fs.readFile(path.join(AQUI, 'dcrs-query.graphql'), 'utf8'),
  });

  // ----- cenário (contagens por bairro para o resumo) -----
  async function lerCenario() {
    const real = path.join(dirPublic, 'dados', 'cenario.json');
    try {
      const c = await lerJson(real, AUSENTE);
      if (c !== AUSENTE) {
        if (cenarioValido(c)) return { cenario: c, exemplo: false };
        api.log('[resumo] public/dados/cenario.json fora do formato combinado; contagens do cenário omitidas');
        return { cenario: null, exemplo: false };
      }
    } catch {
      api.log('[resumo] public/dados/cenario.json ilegível; contagens do cenário omitidas');
      return { cenario: null, exemplo: false };
    }
    const exemplo = await lerJson(path.join(dirData, 'fixtures', 'cenario-exemplo.json'), null).catch(() => null);
    return cenarioValido(exemplo) ? { cenario: exemplo, exemplo: true } : { cenario: null, exemplo: false };
  }

  const lerHistorico = () => lerJson(path.join(dirPublic, 'dados', 'historico_alagamentos.json'), null).catch(() => null);
  const lerVendaval = () => lerJson(path.join(dirPublic, 'dados', 'vendaval_2026-08-06.json'), null).catch(() => null);
  const api = criarApi({ estado, fontes, lerCenario, lerHistorico, lerVendaval, env, fetchImpl, registrar, versao, registros });

  async function tratarApi(req, res, caminho) {
    const r = await api.tratar({
      metodo: req.method,
      caminho,
      consulta: new URL(req.url ?? '/', 'http://local').searchParams,
      cabecalhos: req.headers,
      ip: req.socket.remoteAddress,
      texto: () => lerTexto(req),
    });
    // Depois de um corpo grande demais, fecha a conexão em vez de continuar lendo.
    const extra = r.status === 413 ? { Connection: 'close' } : {};
    responderJson(res, r.status, r.corpo, { ...r.cabecalhos, ...extra });
  }

  async function tratarEstatico(req, res, caminho) {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new ErroHttp(405, 'Método não aceito.', { Allow: 'GET, HEAD' });
    let alvo = caminhoEstatico(dirPublic, caminho);
    if (!alvo) throw new ErroHttp(403, 'Caminho não permitido.');
    let info = await fs.stat(alvo).catch(() => null);
    if (info?.isDirectory()) {
      alvo = path.join(alvo, 'index.html');
      info = await fs.stat(alvo).catch(() => null);
    }
    if (!info?.isFile()) throw new ErroHttp(404, 'Arquivo não encontrado.');
    const etag = `W/"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
    const cabecalhos = {
      'Content-Type': TIPOS[path.extname(alvo).toLowerCase()] ?? 'application/octet-stream',
      // "no-cache": o navegador guarda, mas sempre pergunta se mudou (vale para sw.js, *.html e o resto).
      'Cache-Control': 'no-cache',
      ETag: etag,
      'X-Content-Type-Options': 'nosniff',
    };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, cabecalhos);
      res.end();
      return;
    }
    res.writeHead(200, { ...cabecalhos, 'Content-Length': info.size });
    if (req.method === 'HEAD') { res.end(); return; }
    await new Promise((ok) => {
      const fluxo = createReadStream(alvo);
      fluxo.on('error', () => { res.destroy(); ok(); });
      fluxo.on('end', ok);
      fluxo.pipe(res);
    });
  }

  const servidor = http.createServer(async (req, res) => {
    const inicio = Date.now();
    const caminho = (req.url ?? '/').split('?')[0].split('#')[0];
    const ehApi = caminho === '/api' || caminho.startsWith('/api/');
    try {
      if (ehApi) await tratarApi(req, res, caminho);
      else await tratarEstatico(req, res, caminho);
    } catch (e) {
      const status = e instanceof ErroHttp ? e.status : 500;
      if (status === 500) api.log(`[erro] ${req.method} ${caminho.slice(0, 80)}: ${String(e?.message ?? e).slice(0, 200)}`);
      if (res.headersSent) { res.destroy(); return; }
      responderJson(res, status, { erro: status === 500 ? 'Erro interno do servidor.' : e.message }, e.cabecalhos ?? {});
    } finally {
      if (ehApi) api.log(`${req.method} ${caminho.slice(0, 80)} ${res.statusCode} ${Date.now() - inicio}ms`);
    }
  });
  servidor.requestTimeout = 60_000;
  servidor.headersTimeout = 20_000;

  return { servidor, fontes, versao, iaConfigurada: api.iaConfigurada, modeloIA: api.modeloIA };
}

// ----- início (quando chamado direto: node server/server.js) -----
const chamadoDireto = process.argv[1]
  && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();

if (chamadoDireto) {
  const HOST = process.env.HOST || '127.0.0.1';
  const PORT = Number(process.env.PORT) || 8787;
  const problema = problemaParaAbrir(HOST, process.env);
  if (problema) {
    console.error(problema);
    process.exit(1);
  }
  const app = await criarApp();
  app.servidor.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `A porta ${PORT} já está em uso. Mude com PORT=...` : `Falha ao abrir a porta: ${e.code ?? e.message}`);
    process.exit(1);
  });
  app.servidor.listen(PORT, HOST, async () => {
    console.log(`SOS Pelotas ${app.versao} em http://${HOST}:${PORT}`);
    console.log(app.iaConfigurada ? `IA configurada (modelo ${app.modeloIA}).` : 'IA não configurada: o resumo usa o texto-modelo.');
    console.log(process.env.GESTOR_PIN?.trim() ? 'Painel do gestor protegido pelo PIN de GESTOR_PIN.' : 'Painel do gestor sem PIN (só neste computador).');
    await app.fontes.iniciar();
  });
  const encerrar = () => {
    app.fontes.parar();
    app.servidor.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGINT', encerrar);
  process.on('SIGTERM', encerrar);
}
