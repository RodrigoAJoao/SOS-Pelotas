// index.js: Worker da Cloudflare do Elo.
// - Arquivos do app (../public) saem direto da Cloudflare, sem passar por aqui (ver wrangler.jsonc).
// - /api/* passa pelas mesmas rotas do servidor Node (../../server/api.js).
// - Estado, cache das fontes e resumos à espera ficam no banco D1 (armazem-d1.js).
// - A cada 10 minutos (cron), lê FURG e INMET e guarda no D1.
// Segredos (não vão no código): GESTOR_PIN e, se quiser IA, OPENROUTER_API_KEY. Ver README.
import { criarApi, redigir, ErroHttp, LIMITE_CORPO, PIN_MINIMO } from '../../server/api.js';
import { criarFontes } from '../../server/fontes.js';
import { cenarioValido } from '../../server/ia.js';
import { armazemD1, estadoD1, pendentesD1, registrosD1 } from './armazem-d1.js';

const VERSAO = '0.1.0';
const RECARREGAR_FONTES_MS = 30_000; // cada cópia relê o cache das fontes no D1 no máximo a cada 30 s

/** Lê o corpo em pedaços e para assim que passar de 1 MB (com ou sem Content-Length). */
async function lerTexto(request) {
  if (Number(request.headers.get('content-length')) > LIMITE_CORPO) throw new ErroHttp(413, 'Corpo maior que 1 MB.');
  if (!request.body) return '';
  const leitor = request.body.getReader();
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > LIMITE_CORPO) {
      leitor.cancel().catch(() => {});
      throw new ErroHttp(413, 'Corpo maior que 1 MB.');
    }
    partes.push(value);
  }
  const bytes = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) { bytes.set(p, pos); pos += p.byteLength; }
  return new TextDecoder().decode(bytes);
}

/** IPv4 inteiro; IPv6 pelo prefixo /64 (quem tem um /64 tem bilhões de endereços para trocar a cada tentativa). */
export function chaveDoIp(ip) {
  const t = String(ip ?? '').trim().toLowerCase();
  if (!t.includes(':')) return t || 'desconhecido';
  const [esq, dir = null] = t.split('::');
  const a = esq ? esq.split(':') : [];
  const b = dir === null ? [] : (dir ? dir.split(':') : []);
  const zeros = dir === null ? [] : Array(Math.max(0, 8 - a.length - b.length)).fill('0');
  const grupos = [...a, ...zeros, ...b].slice(0, 4).map((g) => (g.replace(/^0+(?=.)/, '') || '0'));
  return grupos.join(':') + '::/64';
}

const json = (status, corpo, cabecalhos = {}) => new Response(JSON.stringify(corpo), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...cabecalhos },
});

/** Monta o Worker para um ambiente (env: DB, ASSETS e segredos). Exportada para os testes. */
export function montar(env, { fetchImpl = (...a) => fetch(...a), registrar = console.log } = {}) {
  const log = redigir(env, registrar); // nenhum log escreve a chave da IA
  // Na Cloudflare o IP vem do cf-connecting-ip (posto pela própria Cloudflare); X-Forwarded-For não vale.
  const envApi = { ...env, TRUST_PROXY_HOPS: undefined };
  const armazem = armazemD1(env.DB);
  const estado = estadoD1(armazem);
  const fontes = criarFontes({
    env,
    fetchImpl,
    registrar: log,
    armazem: { ler: () => armazem.ler('fontes'), gravar: (r) => armazem.gravar('fontes', r) },
    lerQueryDcrs: async () => { throw new Error('rede da Defesa Civil RS não é lida pelo Worker'); },
  });
  let fontesEm = 0;
  async function atualizarFontes() {
    if (Date.now() - fontesEm < RECARREGAR_FONTES_MS) return;
    await fontes.carregar();
    fontesEm = Date.now();
  }

  async function lerCenario() {
    try {
      const r = await env.ASSETS.fetch(new Request('https://assets.local/dados/cenario.json'));
      if (!r.ok) return { cenario: null, exemplo: false };
      const c = await r.json();
      return cenarioValido(c) ? { cenario: c, exemplo: false } : { cenario: null, exemplo: false };
    } catch {
      return { cenario: null, exemplo: false };
    }
  }

  async function lerHistorico() {
    try {
      const r = await env.ASSETS.fetch(new Request('https://assets.local/dados/historico_alagamentos.json'));
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  }

  async function lerVendaval() {
    try {
      const r = await env.ASSETS.fetch(new Request('https://assets.local/dados/vendaval_2026-08-06.json'));
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  }

  // Dois endereços, o mesmo código e o mesmo banco (PERFIL vem de "vars" no wrangler.jsonc):
  // - "cidadao" (sos.pelotas.workers.dev): só o app do cidadão; pedido do painel do gestor volta para o início;
  // - "gestor" (sos-gestor.pelotas.workers.dev): a página inicial abre direto no painel do gestor.
  // Sem PERFIL (wrangler dev, testes), os dois perfis ficam abertos.
  function desvioDoPerfil(url, perfil) {
    const inicio = url.pathname === '/' || url.pathname === '/index.html';
    const pedeGestor = /^gestor/.test(url.searchParams.get('p') ?? '');
    if (perfil === 'gestor' && inicio && !pedeGestor) return Response.redirect(new URL('/?p=gestor', url).href, 302);
    if (perfil === 'cidadao') {
      if (inicio && pedeGestor) return Response.redirect(new URL('/', url).href, 302);
      if (url.pathname === '/gestor.html' || url.pathname === '/gestor') return new Response('Não encontrado.', { status: 404 });
    }
    return null;
  }

  const api = criarApi({
    estado, fontes, lerCenario, lerHistorico, lerVendaval, env: envApi, fetchImpl, registrar, versao: VERSAO,
    pendentes: pendentesD1(armazem), pendentesImpacto: pendentesD1(armazem, 3_600_000, 'impacto:'),
    registros: registrosD1(armazem),
  });
  const pin = (env.GESTOR_PIN ?? '').trim();
  // Na Cloudflare todo pedido vem pela rede: sem PIN, ou com PIN curto, nada é gravado.
  const problemaPin = !pin ? 'Servidor sem GESTOR_PIN: defina o segredo GESTOR_PIN para o painel do gestor gravar.'
    : pin.length < PIN_MINIMO ? `GESTOR_PIN curto demais: use pelo menos ${PIN_MINIMO} caracteres (de preferência 12 ou mais).`
    : null;

  return {
    async fetch(request) {
      const url = new URL(request.url);
      const ehApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
      if (!ehApi) {
        const desvio = desvioDoPerfil(url, env.PERFIL);
        if (desvio) return desvio;
        // A Cloudflare redireciona /x.html para /x (307). O app pede morador.html/gestor.html (iframe e cópia
        // offline do sw.js), e uma resposta redirecionada guardada quebra a abertura sem internet:
        // aqui eles saem direto, com 200.
        const html = /^\/(index|morador|gestor)\.html$/.exec(url.pathname);
        if (html) {
          const destino = new URL(html[1] === 'index' ? '/' : '/' + html[1], url);
          return env.ASSETS.fetch(new Request(destino, request));
        }
        return env.ASSETS.fetch(request);
      }
      const ip = request.headers.get('cf-connecting-ip') ?? 'desconhecido';
      // Envios do app do cidadão (métricas anônimas e trajeto compartilhado no guia): sem PIN, também no Worker
      // "sos", que não tem PIN. Limite próprio (LIMITE_CIDADAO), separado do limite das gravações do gestor.
      const doCidadao = request.method === 'POST' && /^\/api\/(eventos|trajeto(\/parar)?)$/.test(url.pathname);
      if (doCidadao) {
        if (env.LIMITE_CIDADAO && typeof env.LIMITE_CIDADAO.limit === 'function') {
          const { success } = await env.LIMITE_CIDADAO.limit({ key: chaveDoIp(ip) });
          if (!success) return json(429, { erro: 'Muitos envios. Espere um minuto.' }, { 'Retry-After': '60' });
        }
      } else if (request.method !== 'GET') {
        if (problemaPin) return json(403, { erro: problemaPin });
        // Limite de tentativas fora da memória do Worker (vale para todas as cópias): binding LIMITE_ESCRITA.
        if (env.LIMITE_ESCRITA && typeof env.LIMITE_ESCRITA.limit === 'function') {
          const { success } = await env.LIMITE_ESCRITA.limit({ key: chaveDoIp(ip) });
          if (!success) return json(429, { erro: 'Muitas tentativas. Espere um minuto.' }, { 'Retry-After': '60' });
        }
      }
      try { await atualizarFontes(); } catch (e) { log(`[fontes] cache não lido: ${String(e?.message ?? e).slice(0, 120)}`); }
      const r = await api.tratar({
        metodo: request.method,
        caminho: url.pathname,
        consulta: url.searchParams,
        cabecalhos: Object.fromEntries(request.headers), // nomes já em minúsculas
        ip: chaveDoIp(ip),
        texto: () => lerTexto(request),
      });
      return json(r.status, r.corpo, r.cabecalhos);
    },
    async scheduled() {
      await fontes.carregar();
      await fontes.lerAgora('furg');
      await fontes.lerAgora('inmet');
      fontesEm = 0; // a próxima consulta relê do D1
      // pico provisório dos alertas de inundação com a leitura nova da FURG (espera terminar antes de sair)
      await api.atualizarPicos().catch((e) => log(`[picos] ${String(e?.message ?? e).slice(0, 120)}`));
      await armazem.limparVencidos().catch((e) => log(`[d1] limpeza falhou: ${String(e?.message ?? e).slice(0, 120)}`));
    },
  };
}

// Uma montagem por cópia do Worker (a Cloudflare reaproveita a mesma cópia entre pedidos).
let atual = null;
const obter = (env) => (atual && atual.env === env ? atual.w : (atual = { env, w: montar(env) }).w);

export default {
  fetch: (request, env) => obter(env).fetch(request),
  scheduled: (controller, env, ctx) => {
    const tarefa = obter(env).scheduled(controller);
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(tarefa);
    return tarefa;
  },
};
