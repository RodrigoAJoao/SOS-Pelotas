// server.js: rotas da API e arquivos estáticos do Elo. Só módulos nativos do Node 22.
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { promises as fs, createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { abrirEstado, lerJson } from './estado.js';
import { criarFontes } from './fontes.js';
import { montarFatos, gerarResumo, cenarioValido, MODELO_PADRAO } from './ia.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..');

const LIMITE_CORPO = 1024 * 1024; // 1 MB
const MAX_ITENS = 500; // tamanho máximo das listas de alertas e de abrigos
const RESUMOS_POR_HORA = 30;
const RESUMOS_GUARDADOS = 20;
const AUSENTE = Symbol('arquivo ausente');
const FALHAS_PIN_POR_MINUTO = 8;
const PIN_MINIMO = 8; // caracteres exigidos em GESTOR_PIN quando o servidor fica acessível pela rede
const LOCAL = ['127.0.0.1', 'localhost', '::1'];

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

class ErroHttp extends Error {
  constructor(status, mensagem, cabecalhos = {}) {
    super(mensagem);
    this.status = status;
    this.cabecalhos = cabecalhos;
  }
}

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

/** Lê o corpo como JSON, com limite de 1 MB. Corpo vazio vira {}. */
function lerCorpo(req) {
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
    req.on('end', () => {
      if (estourou) return;
      const texto = Buffer.concat(pedacos).toString('utf8').trim();
      if (!texto) { resolver({}); return; }
      // Só JSON declarado: um formulário ou fetch "text/plain" de outro site (sem preflight) não grava nada.
      if (!/^application\/json\b/i.test(String(req.headers['content-type'] ?? ''))) {
        rejeitar(new ErroHttp(415, 'Envie o corpo como application/json.'));
        return;
      }
      try {
        const valor = JSON.parse(texto);
        resolver(valor && typeof valor === 'object' ? valor : {}); // null ou número viram {}
      } catch {
        rejeitar(new ErroHttp(400, 'O corpo não é um JSON válido.'));
      }
    });
  });
}

const textoCurto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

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
 * Monta o servidor (sem abrir a porta). Devolve { servidor, fontes }.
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

  const chaveIA = (env.OPENROUTER_API_KEY ?? '').trim();
  const modeloIA = (env.AI_MODEL ?? '').trim() || MODELO_PADRAO;
  // Nada que vá para log ou resposta pode carregar a chave.
  const semSegredo = (t) => (chaveIA ? String(t).split(chaveIA).join('[oculto]') : String(t));
  const log = (t) => registrar(semSegredo(t));

  const estado = await abrirEstado(path.join(dirData, 'estado.json'), { registrar: log });
  const fontes = fontesDeFora ?? criarFontes({ arquivoCache: path.join(dirData, 'cache-fontes.json'), env, fetchImpl, registrar: log });

  // ----- PIN do gestor -----
  // Só vale com GESTOR_PIN definido. Sem ele (uso local em 127.0.0.1), o painel grava sem senha;
  // fora do 127.0.0.1 o servidor nem abre sem PIN (ver problemaParaAbrir).
  const pinConfigurado = (env.GESTOR_PIN ?? '').trim();
  const resumoPin = pinConfigurado ? crypto.createHash('sha256').update(pinConfigurado).digest() : null;
  const falhas = new Map(); // ip -> { n, ate } (ordem de inserção: o mais antigo sai primeiro)
  const geral = { n: 0, ate: 0 }; // teto de falhas somando todos os endereços
  // Quantos proxies confiáveis ficam na frente (ex.: 1 no Render). Com 0, X-Forwarded-For é ignorado:
  // quem chama direto pode escrever o que quiser nesse cabeçalho.
  const saltosProxy = Math.max(0, Math.min(5, Number.parseInt(env.TRUST_PROXY_HOPS ?? '0', 10) || 0));
  const ipDe = (req) => {
    if (saltosProxy) {
      const lista = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      const ip = lista[lista.length - saltosProxy];
      if (ip) return ip.slice(0, 64);
    }
    return String(req.socket.remoteAddress ?? 'desconhecido').slice(0, 64);
  };
  const muitas = (s) => new ErroHttp(429, 'Muitas tentativas de PIN. Espere um minuto.', { 'Retry-After': String(Math.max(1, s)) });
  function pinConfere(req, candidato) {
    const ip = ipDe(req);
    const agora = Date.now();
    let f = falhas.get(ip);
    if (f && f.ate <= agora) { falhas.delete(ip); f = undefined; }
    if (f && f.n >= FALHAS_PIN_POR_MINUTO) throw muitas(Math.ceil((f.ate - agora) / 1000));
    if (geral.ate <= agora) { geral.n = 0; geral.ate = agora + 60_000; }
    // O teto geral vale antes de conferir: senão um palpite certo passaria mesmo depois do limite.
    if (geral.n >= FALHAS_PIN_POR_MINUTO * 25) throw muitas(Math.ceil((geral.ate - agora) / 1000));
    const dado = crypto.createHash('sha256').update(typeof candidato === 'string' ? candidato : '').digest();
    const ok = crypto.timingSafeEqual(dado, resumoPin); // tempo constante
    if (!ok) {
      geral.n++;
      if (f) f.n++;
      else {
        if (falhas.size >= 5000) falhas.delete(falhas.keys().next().value); // tira o mais antigo, não zera todos
        falhas.set(ip, { n: 1, ate: agora + 60_000 });
      }
    }
    return ok;
  }
  // Sem GESTOR_PIN, só grava quem está no próprio computador: sem cabeçalho de proxy e com Host local.
  // Um túnel (Cloudflare Tunnel, ngrok) ou proxy na mesma máquina chega em 127.0.0.1, mas traz esses sinais.
  const CABECALHOS_PROXY = ['x-forwarded-for', 'forwarded', 'x-real-ip', 'cf-connecting-ip', 'x-forwarded-host'];
  function pedidoLocal(req) {
    if (CABECALHOS_PROXY.some((c) => req.headers[c] !== undefined)) return false;
    const host = String(req.headers.host ?? '').toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
    return LOCAL.includes(host);
  }
  const pinDoCabecalho = (req) => { const c = req.headers['x-gestor-pin']; return Array.isArray(c) ? c[0] : c; };
  function exigirPin(req) {
    if (!resumoPin) {
      if (!pedidoLocal(req)) throw new ErroHttp(403, 'Servidor sem GESTOR_PIN: o painel só grava a partir deste computador. Defina GESTOR_PIN para usar pela rede.');
      return;
    }
    if (!pinConfere(req, pinDoCabecalho(req))) throw new ErroHttp(401, 'PIN do gestor ausente ou incorreto.');
  }

  // ----- cenário -----
  async function carregarCenario() {
    const real = path.join(dirPublic, 'dados', 'cenario.json');
    try {
      const c = await lerJson(real, AUSENTE);
      if (c !== AUSENTE) {
        if (cenarioValido(c)) return { cenario: c, exemplo: false };
        log('[resumo] public/dados/cenario.json fora do formato combinado; contagens do cenário omitidas');
        return { cenario: null, exemplo: false };
      }
    } catch {
      log('[resumo] public/dados/cenario.json ilegível; contagens do cenário omitidas');
      return { cenario: null, exemplo: false };
    }
    const exemplo = await lerJson(path.join(dirData, 'fixtures', 'cenario-exemplo.json'), null).catch(() => null);
    return cenarioValido(exemplo) ? { cenario: exemplo, exemplo: true } : { cenario: null, exemplo: false };
  }

  // ----- resumos à espera de aprovação -----
  const resumos = new Map(); // id -> resumo
  let gerando = false;
  let janelaResumos = { n: 0, ate: 0 };

  // ----- rotas da API -----
  const rotas = {
    'GET /api/saude': async () => ({
      ok: true,
      versao,
      ia_configurada: Boolean(chaveIA),
      fontes: fontes.status(),
    }),

    'GET /api/estado': async () => estado.ler(),

    'GET /api/ao-vivo': async () => fontes.aoVivo(),

    'PUT /api/alertas': async (req) => gravarLista(req, 'alertas'),
    'PUT /api/abrigos': async (req) => gravarLista(req, 'abrigos'),

    'POST /api/nivel': async (req) => {
      exigirPin(req);
      const c = await lerCorpo(req);
      if (typeof c.valor_m !== 'number' || !Number.isFinite(c.valor_m) || c.valor_m < 0 || c.valor_m > 6) {
        throw new ErroHttp(400, 'valor_m deve ser um número entre 0 e 6 (metros).');
      }
      if (c.tipo !== 'observado' && c.tipo !== 'previsto') throw new ErroHttp(400, 'tipo deve ser "observado" ou "previsto".');
      const por = textoCurto(c.por, 80);
      if (!por) throw new ErroHttp(400, 'Informe quem está publicando (campo "por").');
      const nivel = {
        valor_m: Math.round(c.valor_m * 100) / 100,
        tipo: c.tipo,
        referencia: textoCurto(c.referencia, 120),
        informado_em: new Date().toISOString(),
        por,
      };
      const novo = await estado.alterar((e) => { e.nivel = nivel; });
      return { ok: true, nivel: novo.nivel, atualizado_em: novo.atualizado_em };
    },

    'DELETE /api/nivel': async (req) => {
      exigirPin(req);
      const novo = await estado.alterar((e) => { e.nivel = null; });
      return { ok: true, nivel: null, atualizado_em: novo.atualizado_em };
    },

    'POST /api/resumo': async (req) => {
      exigirPin(req);
      const c = await lerCorpo(req);
      let nivel_m = null;
      if (c.nivel_m !== undefined && c.nivel_m !== null) {
        if (typeof c.nivel_m !== 'number' || !Number.isFinite(c.nivel_m) || c.nivel_m < 0 || c.nivel_m > 6) {
          throw new ErroHttp(400, 'nivel_m deve ser um número entre 0 e 6 (metros).');
        }
        nivel_m = Math.round(c.nivel_m * 100) / 100;
      }
      if (gerando) throw new ErroHttp(409, 'Já existe um resumo sendo gerado. Espere terminar.');
      const agora = Date.now();
      if (janelaResumos.ate <= agora) janelaResumos = { n: 0, ate: agora + 3_600_000 };
      if (janelaResumos.n >= RESUMOS_POR_HORA) throw new ErroHttp(429, 'Limite de resumos por hora atingido.');
      janelaResumos.n++;
      gerando = true;
      try {
        const carregado = await carregarCenario();
        const { cenario, exemplo } = nivel_m === null ? { cenario: null, exemplo: false } : carregado;
        // nomes dos bairros (para os alertas por bairro), tirados do cenário quando ele existe
        const nomesBairros = new Map((carregado.cenario?.bairros ?? []).filter((b) => b?.code && b?.nome).map((b) => [b.code, String(b.nome).slice(0, 80)]));
        const fatos = montarFatos({ estado: estado.ler(), aoVivo: fontes.aoVivo(), nivel_m, cenario, cenarioExemplo: exemplo, nomesBairros });
        const r = await gerarResumo({ fatos, chave: chaveIA, modelo: modeloIA, fetchImpl, registrar: log });
        const resumo = {
          id: crypto.randomUUID(),
          fatos,
          texto: r.texto,
          sugestoes: r.sugestoes,
          conferencia: r.conferencia,
          origem: r.origem,
          tentativas: r.tentativas,
          modelo: r.modelo,
          gerado_em: new Date().toISOString(),
          aviso: r.aviso,
          nivel_m,
        };
        resumos.set(resumo.id, resumo);
        while (resumos.size > RESUMOS_GUARDADOS) resumos.delete(resumos.keys().next().value);
        return resumo;
      } finally {
        gerando = false;
      }
    },

    'POST /api/resumo/aprovar': async (req) => {
      exigirPin(req);
      const c = await lerCorpo(req);
      const aprovado_por = textoCurto(c.aprovado_por, 80);
      if (typeof c.id !== 'string' || !c.id) throw new ErroHttp(400, 'Informe o id do resumo.');
      if (!aprovado_por) throw new ErroHttp(400, 'Informe quem aprova (campo "aprovado_por").');
      const r = resumos.get(c.id);
      if (!r) throw new ErroHttp(404, 'Resumo não encontrado ou vencido. Gere outro.');
      if (!r.conferencia.ok) throw new ErroHttp(409, 'Este resumo não passou na conferência e não pode ser aprovado.');
      const aprovado = {
        texto: r.texto,
        sugestoes: r.sugestoes,
        aprovado_por,
        aprovado_em: new Date().toISOString(),
        gerado_em: r.gerado_em,
        nivel_m: r.nivel_m ?? null,
        origem: r.origem,
      };
      const novo = await estado.alterar((e) => { e.resumo_aprovado = aprovado; });
      resumos.delete(c.id);
      return { ok: true, aprovado_em: aprovado.aprovado_em, resumo_aprovado: novo.resumo_aprovado, atualizado_em: novo.atualizado_em };
    },
  };

  // A rota de conferir o PIN só existe quando há PIN (sem GESTOR_PIN não há o que conferir).
  if (resumoPin) {
    rotas['POST /api/pin/conferir'] = async (req) => {
      const c = await lerCorpo(req);
      const candidato = pinDoCabecalho(req) ?? (typeof c.pin === 'string' ? c.pin : '');
      if (!pinConfere(req, candidato)) return { __status: 401, ok: false, erro: 'PIN incorreto.' };
      return { ok: true };
    };
  }

  async function gravarLista(req, campo) {
    exigirPin(req);
    const lista = await lerCorpo(req);
    if (!Array.isArray(lista)) throw new ErroHttp(400, `O corpo deve ser a lista inteira de ${campo}.`);
    if (lista.length > MAX_ITENS) throw new ErroHttp(400, `Lista de ${campo} com mais de ${MAX_ITENS} itens.`);
    if (!lista.every((x) => x && typeof x === 'object' && !Array.isArray(x))) throw new ErroHttp(400, `Cada item de ${campo} deve ser um objeto.`);
    const novo = await estado.alterar((e) => { e[campo] = lista; });
    return { ok: true, total: lista.length, atualizado_em: novo.atualizado_em };
  }

  const caminhosApi = new Map(); // caminho -> métodos aceitos
  for (const chave of Object.keys(rotas)) {
    const [metodo, caminho] = chave.split(' ');
    caminhosApi.set(caminho, [...(caminhosApi.get(caminho) ?? []), metodo]);
  }

  async function tratarApi(req, res, caminho) {
    const rota = rotas[`${req.method} ${caminho}`];
    if (!rota) {
      const metodos = caminhosApi.get(caminho);
      if (metodos) throw new ErroHttp(405, 'Método não aceito nesta rota.', { Allow: metodos.join(', ') });
      throw new ErroHttp(404, 'Rota não encontrada.');
    }
    const corpo = await rota(req);
    const { __status = 200, ...resto } = corpo;
    // Leituras são públicas: o app instalado (APK) roda em outra origem e precisa ler alertas e abrigos.
    // Gravações ficam sem CORS (e com PIN quando há GESTOR_PIN).
    const cors = req.method === 'GET' ? { 'Access-Control-Allow-Origin': '*' } : {};
    responderJson(res, __status, Array.isArray(corpo) ? corpo : resto, cors);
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
      if (status === 500) log(`[erro] ${req.method} ${caminho.slice(0, 80)}: ${String(e?.message ?? e).slice(0, 200)}`);
      if (res.headersSent) { res.destroy(); return; }
      // Depois de um corpo grande demais, fecha a conexão em vez de continuar lendo.
      const extra = status === 413 ? { Connection: 'close' } : {};
      responderJson(res, status, { erro: status === 500 ? 'Erro interno do servidor.' : e.message }, { ...(e.cabecalhos ?? {}), ...extra });
    } finally {
      if (ehApi) log(`${req.method} ${caminho.slice(0, 80)} ${res.statusCode} ${Date.now() - inicio}ms`);
    }
  });
  servidor.requestTimeout = 60_000;
  servidor.headersTimeout = 20_000;

  return { servidor, fontes, versao, iaConfigurada: Boolean(chaveIA), modeloIA };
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
    console.log(`Elo ${app.versao} em http://${HOST}:${PORT}`);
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
