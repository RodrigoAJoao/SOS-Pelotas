// api.js: rotas da API do Elo, sem depender de onde roda.
// O servidor Node (server.js) e o Worker da Cloudflare (../cloudflare) usam este mesmo módulo:
// quem mexe numa rota mexe uma vez só. Nada aqui lê disco nem abre porta; o que muda de um lugar
// para o outro (estado, fontes ao vivo, cenário, resumos à espera) chega por parâmetro.
import crypto from 'node:crypto';
import { montarFatos, gerarResumo, MODELO_PADRAO } from './ia.js';
import {
  analisarImpacto, fatosDoImpacto, INSTRUCAO_IMPACTO, textoModeloImpacto, analisePublica, alertaVigente, ultimaVersao,
  inicioDoAlerta, picoDesde, indiceDoNivel,
} from './impacto.js';
import { rotasAcompanhamento, ROTAS_PRIVADAS } from './acompanhamento.js';
import { registrosEmMemoria } from './registros.js';

export const LIMITE_CORPO = 1024 * 1024; // 1 MB
const MAX_ITENS = 500; // tamanho máximo das listas de alertas e de abrigos
const MAX_LOCAIS_FORA = 1000; // locais padrão retirados da lista do cidadão
const RESUMOS_POR_HORA = 30;
const RESUMOS_GUARDADOS = 20;
const FALHAS_PIN_POR_MINUTO = 8;
export const PIN_MINIMO = 8; // caracteres exigidos em GESTOR_PIN quando o servidor fica acessível pela rede
export const LOCAL = ['127.0.0.1', 'localhost', '::1'];
const ID_RESUMO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; // crypto.randomUUID()

/** Função de log que nunca escreve a chave da IA. Use a mesma para estado, fontes e rotas. */
export function redigir(env, registrar = console.log) {
  const chave = (env.OPENROUTER_API_KEY ?? '').trim();
  return (t) => registrar(chave ? String(t).split(chave).join('[oculto]') : String(t));
}
const CABECALHOS_PROXY = ['x-forwarded-for', 'forwarded', 'x-real-ip', 'cf-connecting-ip', 'x-forwarded-host'];

export class ErroHttp extends Error {
  constructor(status, mensagem, cabecalhos = {}) {
    super(mensagem);
    this.status = status;
    this.cabecalhos = cabecalhos;
  }
}

export const textoCurto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Corpo do pedido (texto) -> objeto. Vazio vira {}. Só JSON declarado: um "text/plain" de outro site não grava nada. */
export function interpretarCorpo(texto, tipo) {
  const t = String(texto ?? '').trim();
  if (!t) return {};
  if (!/^application\/json\b/i.test(String(tipo ?? ''))) throw new ErroHttp(415, 'Envie o corpo como application/json.');
  let valor;
  try {
    valor = JSON.parse(t);
  } catch {
    throw new ErroHttp(400, 'O corpo não é um JSON válido.');
  }
  return valor && typeof valor === 'object' ? valor : {}; // null ou número viram {}
}

/** Resumos gerados e ainda não aprovados, guardados na memória (servidor Node). Mantém os 20 mais novos. */
export function pendentesEmMemoria(max = RESUMOS_GUARDADOS) {
  const m = new Map();
  return {
    async guardar(id, r) { m.set(id, r); while (m.size > max) m.delete(m.keys().next().value); },
    async obter(id) { return m.get(id) ?? null; },
    async apagar(id) { m.delete(id); },
  };
}

/**
 * Monta a API.
 * - estado: { ler(), alterar(fn) } (ler pode ser síncrono ou devolver Promise)
 * - fontes: { aoVivo(), status() } (idem)
 * - lerCenario: async () => { cenario, exemplo }
 * - pendentes: resumos à espera de aprovação { guardar, obter, apagar }
 * Devolve { tratar(pedido) }, com pedido = { metodo, caminho, cabecalhos (nomes em minúsculas), ip, texto: async () => string }.
 * tratar devolve { status, corpo, cabecalhos } e nunca lança erro.
 */
export function criarApi({
  estado,
  fontes,
  lerCenario = async () => ({ cenario: null, exemplo: false }),
  lerHistorico = async () => null, // public/dados/historico_alagamentos.json ({ eventos: [...] }) ou null
  lerVendaval = async () => null, // public/dados/vendaval_2026-08-06.json (corredor de 06/08/2026) ou null
  pendentes = pendentesEmMemoria(),
  pendentesImpacto = pendentesEmMemoria(), // análises de impacto à espera de aprovação
  registros = registrosEmMemoria(), // trajetos compartilhados e métricas de uso (fora do estado público)
  env = {},
  fetchImpl = globalThis.fetch,
  registrar = console.log,
  versao = '0.0.0',
} = {}) {
  const chaveIA = (env.OPENROUTER_API_KEY ?? '').trim();
  const modeloIA = (env.AI_MODEL ?? '').trim() || MODELO_PADRAO;
  // Nada que vá para log ou resposta pode carregar a chave.
  const log = redigir(env, registrar);

  // ----- PIN do gestor -----
  // Só vale com GESTOR_PIN definido. Sem ele (uso local em 127.0.0.1), o painel grava sem senha,
  // mas só a partir do próprio computador; fora do 127.0.0.1 o servidor Node nem abre sem PIN.
  const pinConfigurado = (env.GESTOR_PIN ?? '').trim();
  const resumoPin = pinConfigurado ? crypto.createHash('sha256').update(pinConfigurado).digest() : null;
  const falhas = new Map(); // ip -> { n, ate } (ordem de inserção: o mais antigo sai primeiro)
  const geral = { n: 0, ate: 0 }; // teto de falhas somando todos os endereços
  // Quantos proxies confiáveis ficam na frente (ex.: 1 no Render). Com 0, X-Forwarded-For é ignorado:
  // quem chama direto pode escrever o que quiser nesse cabeçalho.
  const saltosProxy = Math.max(0, Math.min(5, Number.parseInt(env.TRUST_PROXY_HOPS ?? '0', 10) || 0));
  const ipDe = (p) => {
    if (saltosProxy) {
      const lista = String(p.cabecalhos['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      const ip = lista[lista.length - saltosProxy];
      if (ip) return ip.slice(0, 64);
    }
    return String(p.ip ?? 'desconhecido').slice(0, 64);
  };
  const muitas = (s) => new ErroHttp(429, 'Muitas tentativas de PIN. Espere um minuto.', { 'Retry-After': String(Math.max(1, s)) });
  function pinConfere(p, candidato) {
    const ip = ipDe(p);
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
  function pedidoLocal(p) {
    if (CABECALHOS_PROXY.some((c) => p.cabecalhos[c] !== undefined)) return false;
    const host = String(p.cabecalhos.host ?? '').toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
    return LOCAL.includes(host);
  }
  const pinDoCabecalho = (p) => { const c = p.cabecalhos['x-gestor-pin']; return Array.isArray(c) ? c[0] : c; };
  function exigirPin(p) {
    if (!resumoPin) {
      if (!pedidoLocal(p)) throw new ErroHttp(403, 'Servidor sem GESTOR_PIN: o painel só grava a partir deste computador. Defina GESTOR_PIN para usar pela rede.');
      return;
    }
    if (!pinConfere(p, pinDoCabecalho(p))) throw new ErroHttp(401, 'PIN do gestor ausente ou incorreto.');
  }

  const lerCorpo = async (p) => interpretarCorpo(await p.texto(), p.cabecalhos['content-type']);

  // ----- resumos (memória deste processo: no Worker, cada cópia conta à parte) -----
  let gerando = false;
  let janelaResumos = { n: 0, ate: 0 };
  let analisando = false;

  const nomesDoCenario = (c) => new Map((c?.bairros ?? []).filter((b) => b?.code && b?.nome).map((b) => [b.code, String(b.nome).slice(0, 80)]));
  // vendaval de 06/08/2026: corredor e contagens (gerado por dados/gerar_corredor_vendaval.py)
  async function carregarVendaval() {
    const v = await Promise.resolve(lerVendaval()).catch(() => null);
    return v && typeof v === 'object' && v.por_zona && typeof v.por_zona === 'object' ? v : null;
  }
  async function carregarHistorico() {
    const h = await Promise.resolve(lerHistorico()).catch(() => null);
    return h && Array.isArray(h.eventos) ? h : null;
  }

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
      const serie = (await fontes.serieFurg?.()) ?? [];
      const { cenario } = await lerCenario();
      const niveis = Array.isArray(cenario?.niveis_m) ? cenario.niveis_m : null;
      const atual = await estado.ler();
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

  // ----- rotas -----
  const rotas = {
    'GET /api/saude': async () => ({
      ok: true,
      versao,
      ia_configurada: Boolean(chaveIA),
      fontes: await fontes.status(),
    }),

    'GET /api/estado': async () => estado.ler(),

    'GET /api/ao-vivo': async () => fontes.aoVivo(),

    // Análise de impacto: regiões que podem ser afetadas por um alerta publicado (só o gestor, com PIN).
    'POST /api/impacto': async (p) => {
      exigirPin(p);
      const c = await lerCorpo(p);
      if ((typeof c.alerta_id !== 'number' && typeof c.alerta_id !== 'string') || c.alerta_id === '') throw new ErroHttp(400, 'Informe o alerta_id.');
      const alerta = (await estado.ler()).alertas.find((a) => a && String(a.id) === String(c.alerta_id));
      if (!alerta) throw new ErroHttp(404, 'Alerta não encontrado no servidor. Espere a publicação chegar ao servidor e tente de novo.');
      if (!alertaVigente(alerta)) throw new ErroHttp(409, 'Este alerta não está vigente.');
      if (analisando) throw new ErroHttp(409, 'Já existe uma análise sendo gerada. Espere terminar.');
      const agora = Date.now();
      if (janelaResumos.ate <= agora) janelaResumos = { n: 0, ate: agora + 3_600_000 };
      if (janelaResumos.n >= RESUMOS_POR_HORA) throw new ErroHttp(429, 'Limite de análises por hora atingido.');
      janelaResumos.n++;
      analisando = true;
      try {
        const { cenario } = await lerCenario();
        const historico = await carregarHistorico();
        const aoVivo = await fontes.aoVivo();
        const picos = await atualizarPicos().catch(async () => (await estado.ler()).picos_furg ?? {});
        const pico = picos?.[String(alerta.id)] ?? null;
        const vendaval = alerta.kind === 1 ? await carregarVendaval() : null;
        const analise = analisarImpacto({ alerta, cenario, historico, aoVivo, nomesBairros: nomesDoCenario(cenario), pico, vendaval });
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
        await pendentesImpacto.guardar(item.id, item);
        return item;
      } finally {
        analisando = false;
      }
    },

    'POST /api/impacto/aprovar': async (p) => {
      exigirPin(p);
      const c = await lerCorpo(p);
      const aprovado_por = textoCurto(c.aprovado_por, 80);
      if (typeof c.id !== 'string' || !c.id) throw new ErroHttp(400, 'Informe o id da análise.');
      if (!aprovado_por) throw new ErroHttp(400, 'Informe quem aprova (campo "aprovado_por").');
      const r = ID_RESUMO.test(c.id) ? await pendentesImpacto.obter(c.id) : null;
      if (!r) throw new ErroHttp(404, 'Análise não encontrada ou vencida. Gere outra.');
      if (!r.conferencia.ok) throw new ErroHttp(409, 'Esta análise não passou na conferência e não pode ser aprovada.');
      const alerta = (await estado.ler()).alertas.find((a) => a && String(a.id) === String(r.alerta_id));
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
      await pendentesImpacto.apagar(c.id);
      return { ok: true, impacto: novo.impactos[String(r.alerta_id)], atualizado_em: novo.atualizado_em };
    },

    'PUT /api/alertas': async (p) => gravarLista(p, 'alertas'),
    'PUT /api/abrigos': async (p) => gravarLista(p, 'abrigos'),

    // Locais padrão (escolas, saúde, postos, igrejas, mercados) que o gestor retirou da lista do cidadão.
    // Corpo: a lista inteira de { chave, nome? }; a chave identifica o local no app ("nome|bairro|x|y").
    'PUT /api/locais-fora': async (p) => {
      exigirPin(p);
      const lista = await lerCorpo(p);
      if (!Array.isArray(lista)) throw new ErroHttp(400, 'O corpo deve ser a lista inteira de locais retirados.');
      if (lista.length > MAX_LOCAIS_FORA) throw new ErroHttp(400, `Lista com mais de ${MAX_LOCAIS_FORA} locais.`);
      const vistos = new Set(), limpa = [];
      for (const x of lista) {
        const chave = x && typeof x === 'object' && !Array.isArray(x) ? textoCurto(x.chave, 200) : '';
        if (!chave) throw new ErroHttp(400, 'Cada local precisa de uma chave (texto).');
        if (vistos.has(chave)) continue;
        vistos.add(chave);
        limpa.push({ chave, nome: textoCurto(x.nome, 160), em: textoCurto(x.em, 40) || new Date().toISOString() });
      }
      const novo = await estado.alterar((e) => { e.locais_fora = limpa; });
      return { ok: true, total: limpa.length, atualizado_em: novo.atualizado_em };
    },

    'POST /api/nivel': async (p) => {
      exigirPin(p);
      const c = await lerCorpo(p);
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

    'DELETE /api/nivel': async (p) => {
      exigirPin(p);
      const novo = await estado.alterar((e) => { e.nivel = null; });
      return { ok: true, nivel: null, atualizado_em: novo.atualizado_em };
    },

    'POST /api/resumo': async (p) => {
      exigirPin(p);
      const c = await lerCorpo(p);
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
        const carregado = await lerCenario();
        const { cenario, exemplo } = nivel_m === null ? { cenario: null, exemplo: false } : carregado;
        // nomes dos bairros (para os alertas por bairro), tirados do cenário quando ele existe
        const nomesBairros = new Map((carregado.cenario?.bairros ?? []).filter((b) => b?.code && b?.nome).map((b) => [b.code, String(b.nome).slice(0, 80)]));
        const fatos = montarFatos({ estado: await estado.ler(), aoVivo: await fontes.aoVivo(), nivel_m, cenario, cenarioExemplo: exemplo, nomesBairros });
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
        await pendentes.guardar(resumo.id, resumo);
        return resumo;
      } finally {
        gerando = false;
      }
    },

    'POST /api/resumo/aprovar': async (p) => {
      exigirPin(p);
      const c = await lerCorpo(p);
      const aprovado_por = textoCurto(c.aprovado_por, 80);
      if (typeof c.id !== 'string' || !c.id) throw new ErroHttp(400, 'Informe o id do resumo.');
      if (!aprovado_por) throw new ErroHttp(400, 'Informe quem aprova (campo "aprovado_por").');
      // id fora do formato de crypto.randomUUID() nem é procurado (não existe, e não vira chave no banco)
      const r = ID_RESUMO.test(c.id) ? await pendentes.obter(c.id) : null;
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
      await pendentes.apagar(c.id);
      return { ok: true, aprovado_em: aprovado.aprovado_em, resumo_aprovado: novo.resumo_aprovado, atualizado_em: novo.atualizado_em };
    },
  };

  // Guia até o local (trajetos) e métricas de uso: ver acompanhamento.js.
  const rotasCidadao = rotasAcompanhamento({ registros, exigirPin, ErroHttp });
  Object.assign(rotas, rotasCidadao);

  // A rota de conferir o PIN só existe quando há PIN (sem GESTOR_PIN não há o que conferir).
  if (resumoPin) {
    rotas['POST /api/pin/conferir'] = async (p) => {
      const c = await lerCorpo(p);
      const candidato = pinDoCabecalho(p) ?? (typeof c.pin === 'string' ? c.pin : '');
      if (!pinConfere(p, candidato)) return { __status: 401, ok: false, erro: 'PIN incorreto.' };
      return { ok: true };
    };
  }

  async function gravarLista(p, campo) {
    exigirPin(p);
    const lista = await lerCorpo(p);
    if (!Array.isArray(lista)) throw new ErroHttp(400, `O corpo deve ser a lista inteira de ${campo}.`);
    if (lista.length > MAX_ITENS) throw new ErroHttp(400, `Lista de ${campo} com mais de ${MAX_ITENS} itens.`);
    if (!lista.every((x) => x && typeof x === 'object' && !Array.isArray(x))) throw new ErroHttp(400, `Cada item de ${campo} deve ser um objeto.`);
    const novo = await estado.alterar((e) => {
      e[campo] = lista;
      // análise de impacto e pico de alerta apagado não ficam para trás
      if (campo === 'alertas') {
        const vivos = new Set(lista.map((x) => String(x.id)));
        e.impactos = Object.fromEntries(Object.entries(e.impactos ?? {}).filter(([k]) => vivos.has(k)));
        e.picos_furg = Object.fromEntries(Object.entries(e.picos_furg ?? {}).filter(([k]) => vivos.has(k)));
      }
    });
    // alerta novo de inundação já sai com o pico provisório (a leitura de até 1 h antes conta)
    if (campo === 'alertas') {
      const picos = await atualizarPicos().catch(() => null);
      if (picos) return { ok: true, total: lista.length, atualizado_em: (await estado.ler()).atualizado_em };
    }
    return { ok: true, total: lista.length, atualizado_em: novo.atualizado_em };
  }

  const caminhosApi = new Map(); // caminho -> métodos aceitos
  for (const chave of Object.keys(rotas)) {
    const [metodo, caminho] = chave.split(' ');
    caminhosApi.set(caminho, [...(caminhosApi.get(caminho) ?? []), metodo]);
  }

  async function tratar(p) {
    try {
      const rota = rotas[`${p.metodo} ${p.caminho}`];
      if (!rota) {
        const metodos = caminhosApi.get(p.caminho);
        if (metodos) throw new ErroHttp(405, 'Método não aceito nesta rota.', { Allow: metodos.join(', ') });
        throw new ErroHttp(404, 'Rota não encontrada.');
      }
      const corpo = await rota(p);
      const { __status = 200, ...resto } = corpo;
      // Leituras são públicas: o app instalado (APK) roda em outra origem e precisa ler alertas e abrigos.
      // Gravações ficam sem CORS (e com PIN quando há GESTOR_PIN).
      // Exceções: posição de pessoas e métricas (gestor) nunca têm CORS; os envios do cidadão (eventos e trajeto) têm,
      // para o app instalado gravar sem pré-consulta (o corpo vai como text/plain).
      const doCidadao = p.metodo === 'POST' && /^\/api\/(eventos|trajeto(\/parar)?)$/.test(p.caminho);
      const cors = (p.metodo === 'GET' && !ROTAS_PRIVADAS.has(p.caminho)) || doCidadao ? { 'Access-Control-Allow-Origin': '*' } : {};
      return { status: __status, corpo: Array.isArray(corpo) ? corpo : resto, cabecalhos: cors };
    } catch (e) {
      const status = e instanceof ErroHttp ? e.status : 500;
      if (status === 500) log(`[erro] ${p.metodo} ${String(p.caminho).slice(0, 80)}: ${String(e?.message ?? e).slice(0, 200)}`);
      return { status, corpo: { erro: status === 500 ? 'Erro interno do servidor.' : e.message }, cabecalhos: e.cabecalhos ?? {} };
    }
  }

  return { tratar, atualizarPicos, iaConfigurada: Boolean(chaveIA), modeloIA, log };
}
