// server.js: rotas da API e arquivos estáticos do Elo. Só módulos nativos do Node 22.
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { promises as fs, createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { abrirEstado, lerJson } from './estado.js';
import { criarFontes, horaLocalPelotas } from './fontes.js';
import { montarFatos, gerarResumo, cenarioValido, MODELO_PADRAO } from './ia.js';
import {
  analisarImpacto, fatosDoImpacto, INSTRUCAO_IMPACTO, textoModeloImpacto, analisePublica, alertaVigente, ultimaVersao,
  inicioDoAlerta, picoDesde, indiceDoNivel,
} from './impacto.js';
import { rodarCasoTeste, DIAS_CHEIA_2024 } from './casoteste.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..');

const LIMITE_CORPO = 1024 * 1024; // 1 MB
const MAX_ITENS = 500; // tamanho máximo das listas de alertas e de abrigos
const RESUMOS_POR_HORA = 30;
const RESUMOS_GUARDADOS = 20;
const AUSENTE = Symbol('arquivo ausente');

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
      try {
        resolver(JSON.parse(texto));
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

  // ----- histórico de alagamentos (arquivo do Diogo) -----
  async function carregarHistorico() {
    const h = await lerJson(path.join(dirPublic, 'dados', 'historico_alagamentos.json'), null).catch(() => null);
    return h && Array.isArray(h.eventos) ? h : null;
  }
  const nomesDoCenario = (c) => new Map((c?.bairros ?? []).filter((b) => b?.code && b?.nome).map((b) => [b.code, String(b.nome).slice(0, 80)]));

  // ----- pico provisório dos alertas de inundação -----
  // O maior nível medido pela FURG desde o início de cada alerta vigente. Só cresce enquanto o alerta vale e
  // fica guardado no estado, porque a FURG só mantém 5 dias. O nível previsto no alerta sempre ganha dele.
  function calcularPicos(e, serie, niveis) {
    const picos = {};
    for (const a of e.alertas ?? []) {
      if (!a || a.kind !== 0) continue;
      const id = String(a.id);
      const anterior = e.picos_furg?.[id] ?? null;
      const inicio = inicioDoAlerta(a);
      // alerta encerrado ou vencido: o pico fica como estava
      const pico = alertaVigente(a) && inicio ? picoDesde(serie, inicio, anterior) : anterior;
      if (!pico) continue;
      const idx = niveis ? indiceDoNivel(niveis, pico.valor_cm / 100) : null;
      picos[id] = { ...pico, nivel_cenario_m: idx !== null && idx >= 0 ? Math.round(niveis[idx] * 10) / 10 : null };
    }
    return picos;
  }
  let filaPicos = Promise.resolve();
  function atualizarPicos() {
    const tarefa = filaPicos.then(async () => {
      const serie = fontes.serieFurg?.() ?? [];
      const { cenario } = await carregarCenario();
      const niveis = Array.isArray(cenario?.niveis_m) ? cenario.niveis_m : null;
      const atual = estado.ler();
      const novos = calcularPicos(atual, serie, niveis);
      // só grava se mudou: gravar carimba o estado e faz todos os aparelhos sincronizarem
      if (JSON.stringify(novos) === JSON.stringify(atual.picos_furg ?? {})) return atual.picos_furg ?? {};
      const novo = await estado.alterar((e) => { e.picos_furg = calcularPicos(e, serie, niveis); });
      return novo.picos_furg;
    });
    filaPicos = tarefa.catch((e) => log(`[picos] não atualizados: ${String(e?.message ?? e).slice(0, 200)}`));
    return tarefa;
  }
  fontes.onAtualizar?.((nome) => (nome === 'furg' ? atualizarPicos() : undefined));

  // ----- análises de impacto à espera de aprovação -----
  const impactos = new Map(); // id -> análise
  let analisando = false;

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

    // Caso de teste da cheia de maio de 2024: a mesma análise dos alertas, com o nível de um dia da cheia,
    // comparada com a lista oficial de áreas alagadas. Só lê; não cria alerta nem chama a IA.
    'GET /api/caso-teste': async (req) => {
      const q = new URL(req.url ?? '/', 'http://local').searchParams;
      const data = q.get('data') || 'hoje';
      if (data !== 'hoje' && !DIAS_CHEIA_2024.some((d) => d.data === data)) {
        throw new ErroHttp(400, `data deve ser "hoje" ou um destes dias: ${DIAS_CHEIA_2024.map((d) => d.data).join(', ')}.`);
      }
      const { cenario, exemplo } = await carregarCenario();
      if (!cenario || exemplo) throw new ErroHttp(503, 'A tabela de cenário (public/dados/cenario.json) ainda não foi gerada.');
      const historico = await carregarHistorico();
      return rodarCasoTeste({
        data, cenario, historico, aoVivo: fontes.aoVivo(), serie: fontes.serieFurg?.() ?? [],
        agoraLocal: horaLocalPelotas(), nomesBairros: nomesDoCenario(cenario),
      });
    },

    'PUT /api/alertas': async (req) => gravarLista(req, 'alertas'),
    'PUT /api/abrigos': async (req) => gravarLista(req, 'abrigos'),

    'POST /api/nivel': async (req) => {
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
      const novo = await estado.alterar((e) => { e.nivel = null; });
      return { ok: true, nivel: null, atualizado_em: novo.atualizado_em };
    },

    'POST /api/resumo': async (req) => {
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

    // Análise de impacto: regiões que podem ser afetadas por um alerta publicado.
    'POST /api/impacto': async (req) => {
      const c = await lerCorpo(req);
      if ((typeof c.alerta_id !== 'number' && typeof c.alerta_id !== 'string') || c.alerta_id === '') throw new ErroHttp(400, 'Informe o alerta_id.');
      const alerta = estado.ler().alertas.find((a) => a && String(a.id) === String(c.alerta_id));
      if (!alerta) throw new ErroHttp(404, 'Alerta não encontrado no servidor. Espere a publicação chegar ao servidor e tente de novo.');
      if (!alertaVigente(alerta)) throw new ErroHttp(409, 'Este alerta não está vigente.');
      if (analisando) throw new ErroHttp(409, 'Já existe uma análise sendo gerada. Espere terminar.');
      const agora = Date.now();
      if (janelaResumos.ate <= agora) janelaResumos = { n: 0, ate: agora + 3_600_000 };
      if (janelaResumos.n >= RESUMOS_POR_HORA) throw new ErroHttp(429, 'Limite de análises por hora atingido.');
      janelaResumos.n++;
      analisando = true;
      try {
        const { cenario } = await carregarCenario();
        const historico = await carregarHistorico();
        const aoVivo = fontes.aoVivo();
        const picos = await atualizarPicos().catch(() => estado.ler().picos_furg ?? {});
        const pico = picos?.[String(alerta.id)] ?? null;
        const analise = analisarImpacto({ alerta, cenario, historico, aoVivo, nomesBairros: nomesDoCenario(cenario), pico });
        const fatos = fatosDoImpacto(analise, aoVivo);
        const r = await gerarResumo({
          fatos, chave: chaveIA, modelo: modeloIA, fetchImpl, registrar: log,
          instrucao: INSTRUCAO_IMPACTO, textoFixo: () => textoModeloImpacto(analise),
        });
        const item = {
          id: crypto.randomUUID(),
          alerta_id: alerta.id,
          versao: analise.versao,
          analise,
          previa: analisePublica(analise),
          fatos,
          texto: r.texto,
          sugestoes: r.sugestoes,
          conferencia: r.conferencia,
          origem: r.origem,
          tentativas: r.tentativas,
          modelo: r.modelo,
          gerado_em: new Date().toISOString(),
          aviso: r.aviso,
          historico_disponivel: Boolean(historico),
        };
        impactos.set(item.id, item);
        while (impactos.size > RESUMOS_GUARDADOS) impactos.delete(impactos.keys().next().value);
        return item;
      } finally {
        analisando = false;
      }
    },

    'POST /api/impacto/aprovar': async (req) => {
      const c = await lerCorpo(req);
      const aprovado_por = textoCurto(c.aprovado_por, 80);
      if (typeof c.id !== 'string' || !c.id) throw new ErroHttp(400, 'Informe o id da análise.');
      if (!aprovado_por) throw new ErroHttp(400, 'Informe quem aprova (campo "aprovado_por").');
      const r = impactos.get(c.id);
      if (!r) throw new ErroHttp(404, 'Análise não encontrada ou vencida. Gere outra.');
      if (!r.conferencia.ok) throw new ErroHttp(409, 'Esta análise não passou na conferência e não pode ser aprovada.');
      const alerta = estado.ler().alertas.find((a) => a && String(a.id) === String(r.alerta_id));
      if (!alerta || !alertaVigente(alerta)) throw new ErroHttp(409, 'O alerta foi encerrado ou venceu.');
      if (String(ultimaVersao(alerta).time ?? '') !== r.versao) throw new ErroHttp(409, 'O alerta foi atualizado depois da análise. Gere outra.');
      const publicada = {
        alerta_id: r.alerta_id,
        versao: r.versao,
        ...analisePublica(r.analise),
        texto: r.texto,
        origem: r.origem,
        gerado_em: r.gerado_em,
        aprovado_por,
        aprovado_em: new Date().toISOString(),
      };
      const novo = await estado.alterar((e) => {
        const vivos = new Set(e.alertas.map((a) => String(a?.id)));
        const lista = Object.fromEntries(Object.entries(e.impactos ?? {}).filter(([k]) => vivos.has(k)));
        lista[String(r.alerta_id)] = publicada;
        e.impactos = lista;
      });
      impactos.delete(c.id);
      return { ok: true, impacto: novo.impactos[String(r.alerta_id)], atualizado_em: novo.atualizado_em };
    },

    'POST /api/resumo/aprovar': async (req) => {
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

  async function gravarLista(req, campo) {
    const lista = await lerCorpo(req);
    if (!Array.isArray(lista)) throw new ErroHttp(400, `O corpo deve ser a lista inteira de ${campo}.`);
    if (lista.length > MAX_ITENS) throw new ErroHttp(400, `Lista de ${campo} com mais de ${MAX_ITENS} itens.`);
    if (!lista.every((x) => x && typeof x === 'object' && !Array.isArray(x))) throw new ErroHttp(400, `Cada item de ${campo} deve ser um objeto.`);
    const novo = await estado.alterar((e) => {
      e[campo] = lista;
      // análise de impacto de alerta apagado não fica para trás
      if (campo === 'alertas') {
        const vivos = new Set(lista.map((x) => String(x.id)));
        e.impactos = Object.fromEntries(Object.entries(e.impactos ?? {}).filter(([k]) => vivos.has(k)));
        e.picos_furg = Object.fromEntries(Object.entries(e.picos_furg ?? {}).filter(([k]) => vivos.has(k)));
      }
    });
    // alerta novo de inundação já sai com o pico provisório (a leitura de até 1 h antes conta)
    if (campo === 'alertas') {
      const picos = await atualizarPicos().catch(() => null);
      if (picos) return { ok: true, total: lista.length, atualizado_em: estado.ler().atualizado_em };
    }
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
    responderJson(res, __status, Array.isArray(corpo) ? corpo : resto);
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
  const app = await criarApp();
  app.servidor.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `A porta ${PORT} já está em uso. Mude com PORT=...` : `Falha ao abrir a porta: ${e.code ?? e.message}`);
    process.exit(1);
  });
  app.servidor.listen(PORT, HOST, async () => {
    console.log(`Elo ${app.versao} em http://${HOST}:${PORT}`);
    console.log(app.iaConfigurada ? `IA configurada (modelo ${app.modeloIA}).` : 'IA não configurada: o resumo usa o texto-modelo.');
    if (!['127.0.0.1', 'localhost', '::1'].includes(HOST)) console.log('Atenção: servidor acessível pela rede, sem HTTPS e sem senha do gestor: qualquer pessoa na rede pode publicar alertas.');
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
