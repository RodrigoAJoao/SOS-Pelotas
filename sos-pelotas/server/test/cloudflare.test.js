// Testes do Worker da Cloudflare (sos-pelotas/cloudflare/src): arquivos, rotas, PIN, banco D1 e tarefa agendada.
// O D1 e os arquivos (ASSETS) são simulados em memória; o código das rotas é o mesmo do servidor Node (api.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker, { montar } from '../../cloudflare/src/index.js';
import { URL_FURG, URL_INMET } from '../fontes.js';

const fixture = (nome) => JSON.parse(readFileSync(new URL(`../../data/fixtures/${nome}`, import.meta.url), 'utf8'));
const PIN = 'pin-de-teste-cloudflare';

/** D1 de mentira: só as instruções que o armazém usa (com meta.changes, como o D1 de verdade). */
function d1Falso() {
  const linhas = new Map();
  const res = (changes) => ({ success: true, meta: { changes } });
  const versaoDe = (valor) => { try { return JSON.parse(valor).atualizado_em ?? null; } catch { return null; } };
  const preparar = (sql) => {
    let args = [];
    const exec = {
      bind: (...a) => { args = a; return exec; },
      async first() {
        if (!/^SELECT valor, expira FROM dados WHERE chave = \?/.test(sql)) throw new Error('first() inesperado: ' + sql);
        return linhas.get(args[0]) ?? null;
      },
      async run() {
        if (/^CREATE TABLE IF NOT EXISTS dados/.test(sql)) return res(0);
        if (/^INSERT INTO dados .* DO NOTHING$/.test(sql)) {
          if (linhas.has(args[0])) return res(0);
          linhas.set(args[0], { valor: args[1], expira: null }); return res(1);
        }
        if (/^INSERT INTO dados/.test(sql)) { linhas.set(args[0], { valor: args[1], expira: args[2] }); return res(1); }
        if (/^UPDATE dados SET valor = \? WHERE chave = \? AND json_extract\(valor, '\$\.atualizado_em'\) IS \?$/.test(sql)) {
          const l = linhas.get(args[1]);
          if (!l || versaoDe(l.valor) !== args[2]) return res(0);
          linhas.set(args[1], { valor: args[0], expira: l.expira }); return res(1);
        }
        if (/^DELETE FROM dados WHERE expira IS NOT NULL AND expira < \?$/.test(sql)) {
          let n = 0;
          for (const [k, l] of linhas) if (l.expira !== null && l.expira < args[0]) { linhas.delete(k); n++; }
          return res(n);
        }
        if (/^DELETE FROM dados WHERE chave = \?/.test(sql)) { linhas.delete(args[0]); return res(1); }
        throw new Error('run() inesperado: ' + sql);
      },
      async all() {
        if (!/^SELECT chave, valor FROM dados WHERE chave >= \? AND chave < \?/.test(sql)) throw new Error('all() inesperado: ' + sql);
        const results = [...linhas].filter(([k, l]) => k >= args[0] && k < args[1] && (l.expira === null || l.expira > args[2]))
          .map(([chave, l]) => ({ chave, valor: l.valor }));
        return { success: true, results };
      },
    };
    return exec;
  };
  return { prepare: preparar, linhas };
}

/** Limitador da Cloudflare de mentira: deixa passar `cota` pedidos por chave. */
function limitadorFalso(cota) {
  const usados = new Map();
  return { chaves: usados, async limit({ key }) { const n = (usados.get(key) ?? 0) + 1; usados.set(key, n); return { success: n <= cota }; } };
}

/** Arquivos do site: index.html e o cenário de exemplo no lugar de dados/cenario.json. */
const assetsFalsos = () => ({
  async fetch(pedido) {
    const caminho = new URL(typeof pedido === 'string' ? pedido : pedido.url).pathname;
    if (caminho === '/' || caminho === '/index.html') return new Response('<!doctype html><title>Elo</title>', { headers: { 'content-type': 'text/html' } });
    if (caminho === '/dados/cenario.json') return Response.json(fixture('cenario-exemplo.json'));
    return new Response('não encontrado', { status: 404 });
  },
});

const fetchFalso = async (url) => {
  if (url === URL_FURG) return Response.json(fixture('furg-sensor7.json'));
  if (url === URL_INMET) return Response.json(fixture('inmet-avisos-pelotas.json'));
  throw new Error('rede não prevista no teste: ' + url);
};

const pedir = (w, metodo, caminho, { corpo, cabecalhos = {}, bruto } = {}) => w.fetch(new Request('https://elo.exemplo.workers.dev' + caminho, {
  method: metodo,
  headers: { 'cf-connecting-ip': '203.0.113.7', ...(corpo !== undefined || bruto ? { 'content-type': 'application/json' } : {}), ...cabecalhos },
  body: bruto ?? (corpo === undefined ? undefined : JSON.stringify(corpo)),
}));

test('arquivos do site saem do ASSETS; /api passa pelas rotas, com CORS na leitura', async () => {
  const env = { DB: d1Falso(), ASSETS: assetsFalsos(), GESTOR_PIN: PIN };
  const w = montar(env, { fetchImpl: fetchFalso, registrar: () => {} });
  const pagina = await pedir(w, 'GET', '/?p=gestor');
  assert.equal(pagina.status, 200);
  assert.match(await pagina.text(), /<title>Elo<\/title>/);
  const r = await pedir(w, 'GET', '/api/estado');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual((await r.json()).alertas, []);
  assert.equal((await pedir(w, 'GET', '/api/nada')).status, 404);
});

test('PERFIL gestor: a página inicial abre no painel do gestor; o resto passa', async () => {
  const w = montar({ DB: d1Falso(), ASSETS: assetsFalsos(), GESTOR_PIN: PIN, PERFIL: 'gestor' }, { fetchImpl: fetchFalso, registrar: () => {} });
  for (const caminho of ['/', '/index.html', '/?p=cidadao-app', '/?p=xyz']) {
    const r = await pedir(w, 'GET', caminho);
    assert.equal(r.status, 302, caminho);
    assert.equal(r.headers.get('location'), 'https://elo.exemplo.workers.dev/?p=gestor');
  }
  assert.equal((await pedir(w, 'GET', '/?p=gestor')).status, 200);
  assert.equal((await pedir(w, 'GET', '/?p=gestor-app')).status, 200);
  assert.equal((await pedir(w, 'GET', '/api/estado')).status, 200);
});

test('PERFIL cidadao: sem painel do gestor (volta ao início ou 404); o app do cidadão abre', async () => {
  const w = montar({ DB: d1Falso(), ASSETS: assetsFalsos(), PERFIL: 'cidadao' }, { fetchImpl: fetchFalso, registrar: () => {} });
  const r = await pedir(w, 'GET', '/?p=gestor-pc');
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), 'https://elo.exemplo.workers.dev/');
  assert.equal((await pedir(w, 'GET', '/gestor.html')).status, 404);
  assert.equal((await pedir(w, 'GET', '/gestor')).status, 404);
  assert.equal((await pedir(w, 'GET', '/')).status, 200);
  assert.equal((await pedir(w, 'GET', '/?p=cidadao-app')).status, 200);
  // sem PIN neste endereço: nada é gravado
  assert.equal((await pedir(w, 'PUT', '/api/alertas', { corpo: [] })).status, 403);
});

test('sem GESTOR_PIN o Worker não grava nada (pedido sempre vem pela rede)', async () => {
  const w = montar({ DB: d1Falso(), ASSETS: assetsFalsos() }, { fetchImpl: fetchFalso, registrar: () => {} });
  assert.equal((await pedir(w, 'PUT', '/api/alertas', { corpo: [] })).status, 403);
});

test('com PIN: grava, e outra cópia do Worker lê na hora o que foi gravado (D1)', async () => {
  const env = { DB: d1Falso(), ASSETS: assetsFalsos(), GESTOR_PIN: PIN };
  const a = montar(env, { fetchImpl: fetchFalso, registrar: () => {} });
  const b = montar({ ...env }, { fetchImpl: fetchFalso, registrar: () => {} }); // outra cópia, mesmo banco
  const lista = [{ id: 'x1', titulo: 'Teste' }];
  assert.equal((await pedir(a, 'PUT', '/api/alertas', { corpo: lista })).status, 401);
  assert.equal((await pedir(a, 'PUT', '/api/alertas', { corpo: lista, cabecalhos: { 'x-gestor-pin': 'errado' } })).status, 401);
  const ok = await pedir(a, 'PUT', '/api/alertas', { corpo: lista, cabecalhos: { 'x-gestor-pin': PIN } });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('access-control-allow-origin'), null);
  const lido = await (await pedir(b, 'GET', '/api/estado')).json();
  assert.deepEqual(lido.alertas, lista);
  assert.ok(lido.atualizado_em);
});

test('corpo maior que 1 MB dá 413 sem gravar', async () => {
  const env = { DB: d1Falso(), ASSETS: assetsFalsos(), GESTOR_PIN: PIN };
  const w = montar(env, { fetchImpl: fetchFalso, registrar: () => {} });
  const r = await pedir(w, 'PUT', '/api/abrigos', { bruto: '[' + '"x",'.repeat(300_000) + '"x"]', cabecalhos: { 'x-gestor-pin': PIN } });
  assert.equal(r.status, 413);
  assert.equal(env.DB.linhas.has('estado'), false);
});

test('tarefa agendada lê FURG e INMET e guarda no D1; o /api/ao-vivo de outra cópia mostra', async () => {
  const env = { DB: d1Falso(), ASSETS: assetsFalsos(), GESTOR_PIN: PIN };
  const a = montar(env, { fetchImpl: fetchFalso, registrar: () => {} });
  await a.scheduled({ cron: '*/10 * * * *', scheduledTime: Date.now() });
  const b = montar({ ...env }, { fetchImpl: fetchFalso, registrar: () => {} });
  const v = await (await pedir(b, 'GET', '/api/ao-vivo')).json();
  assert.equal(v.furg.valor_cm, fixture('furg-sensor7.json').dado.valor);
  assert.ok(v.inmet.lido_em);
});

test('resumo gerado numa cópia é aprovado em outra (resumos à espera ficam no D1); cenário vem dos arquivos', async () => {
  const env = { DB: d1Falso(), ASSETS: assetsFalsos(), GESTOR_PIN: PIN };
  const a = montar(env, { fetchImpl: fetchFalso, registrar: () => {} });
  const b = montar({ ...env }, { fetchImpl: fetchFalso, registrar: () => {} });
  const pin = { 'x-gestor-pin': PIN };
  const gerado = await pedir(a, 'POST', '/api/resumo', { corpo: { nivel_m: 2 }, cabecalhos: pin });
  assert.equal(gerado.status, 200);
  const resumo = await gerado.json();
  assert.equal(resumo.origem, 'modelo'); // sem chave de IA: texto-modelo conferido
  // o cenário (contagens por bairro) veio do arquivo dados/cenario.json servido pelo ASSETS
  assert.match(JSON.stringify(resumo.fatos), /domic/i);
  const aprovado = await pedir(b, 'POST', '/api/resumo/aprovar', { corpo: { id: resumo.id, aprovado_por: 'Teste' }, cabecalhos: pin });
  assert.equal(aprovado.status, 200);
  assert.equal((await (await pedir(a, 'GET', '/api/estado')).json()).resumo_aprovado.aprovado_por, 'Teste');
});

test('PIN curto (menos de 8 caracteres) no Worker: nada é gravado', async () => {
  const w = montar({ DB: d1Falso(), ASSETS: assetsFalsos(), GESTOR_PIN: '1234' }, { fetchImpl: fetchFalso, registrar: () => {} });
  const r = await pedir(w, 'PUT', '/api/alertas', { corpo: [], cabecalhos: { 'x-gestor-pin': '1234' } });
  assert.equal(r.status, 403);
  assert.match((await r.json()).erro, /8 caracteres/);
});

test('limitador da Cloudflare: passou da cota, 429 sem nem conferir o PIN; IPv6 conta pelo /64', async () => {
  const lim = limitadorFalso(2);
  const env = { DB: d1Falso(), ASSETS: assetsFalsos(), GESTOR_PIN: PIN, LIMITE_ESCRITA: lim };
  const w = montar(env, { fetchImpl: fetchFalso, registrar: () => {} });
  const de = (ip) => ({ 'cf-connecting-ip': ip, 'x-gestor-pin': PIN });
  assert.equal((await pedir(w, 'PUT', '/api/abrigos', { corpo: [], cabecalhos: de('2001:db8:1:2:aaaa::1') })).status, 200);
  assert.equal((await pedir(w, 'PUT', '/api/abrigos', { corpo: [], cabecalhos: de('2001:db8:1:2:bbbb::9') })).status, 200);
  const terceiro = await pedir(w, 'PUT', '/api/abrigos', { corpo: [], cabecalhos: de('2001:0db8:0001:0002::7') });
  assert.equal(terceiro.status, 429); // mesmo /64, endereços diferentes: mesma cota
  assert.ok(terceiro.headers.get('retry-after'));
  assert.deepEqual([...lim.chaves.keys()], ['2001:db8:1:2::/64']);
  // leitura não passa pelo limitador
  assert.equal((await pedir(w, 'GET', '/api/estado', { cabecalhos: { 'cf-connecting-ip': '2001:db8:1:2::5' } })).status, 200);
});

test('duas gravações ao mesmo tempo não se apagam (troca só se ninguém mudou antes)', async () => {
  const env = { DB: d1Falso(), ASSETS: assetsFalsos(), GESTOR_PIN: PIN };
  const a = montar(env, { fetchImpl: fetchFalso, registrar: () => {} });
  const b = montar({ ...env }, { fetchImpl: fetchFalso, registrar: () => {} });
  const pin = { 'x-gestor-pin': PIN };
  const [r1, r2] = await Promise.all([
    pedir(a, 'PUT', '/api/alertas', { corpo: [{ id: 'al' }], cabecalhos: pin }),
    pedir(b, 'POST', '/api/nivel', { corpo: { valor_m: 1.5, tipo: 'observado', por: 'Teste' }, cabecalhos: pin }),
  ]);
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  const e = await (await pedir(a, 'GET', '/api/estado')).json();
  assert.deepEqual(e.alertas, [{ id: 'al' }]);
  assert.equal(e.nivel.valor_m, 1.5);
});

test('corpo sem Content-Length (em pedaços) também para em 1 MB na rota pública de conferir PIN', async () => {
  const w = montar({ DB: d1Falso(), ASSETS: assetsFalsos(), GESTOR_PIN: PIN }, { fetchImpl: fetchFalso, registrar: () => {} });
  const pedaco = new TextEncoder().encode('x'.repeat(64 * 1024));
  let enviados = 0;
  const corpo = new ReadableStream({ pull(c) { if (enviados++ < 40) c.enqueue(pedaco); else c.close(); } }); // ~2,5 MB
  const r = await w.fetch(new Request('https://elo.exemplo.workers.dev/api/pin/conferir', {
    method: 'POST', body: corpo, duplex: 'half', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' },
  }));
  assert.equal(r.status, 413);
  assert.ok(enviados < 40, 'parou de ler antes do fim');
});

test('id de resumo fora do formato não é procurado (404); a tarefa agendada apaga resumos vencidos', async () => {
  const env = { DB: d1Falso(), ASSETS: assetsFalsos(), GESTOR_PIN: PIN };
  const w = montar(env, { fetchImpl: fetchFalso, registrar: () => {} });
  env.DB.linhas.set('resumo:../estado', { valor: '{"conferencia":{"ok":true}}', expira: null });
  const r = await pedir(w, 'POST', '/api/resumo/aprovar', { corpo: { id: '../estado', aprovado_por: 'X' }, cabecalhos: { 'x-gestor-pin': PIN } });
  assert.equal(r.status, 404);
  env.DB.linhas.set('resumo:velho', { valor: '{}', expira: Date.now() - 1000 });
  await w.scheduled({});
  assert.equal(env.DB.linhas.has('resumo:velho'), false);
});

test('respostas da API do Worker têm nosniff e no-store; TRUST_PROXY_HOPS é ignorado', async () => {
  const lim = limitadorFalso(100);
  const env = { DB: d1Falso(), ASSETS: assetsFalsos(), GESTOR_PIN: PIN, TRUST_PROXY_HOPS: '2', LIMITE_ESCRITA: lim };
  const w = montar(env, { fetchImpl: fetchFalso, registrar: () => {} });
  const r = await pedir(w, 'GET', '/api/estado');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  // com TRUST_PROXY_HOPS=2, um X-Forwarded-For forjado decidiria o IP; no Worker vale o cf-connecting-ip
  await pedir(w, 'PUT', '/api/abrigos', { corpo: [], cabecalhos: { 'x-gestor-pin': PIN, 'x-forwarded-for': '6.6.6.6, 7.7.7.7' } });
  assert.deepEqual([...lim.chaves.keys()], ['203.0.113.7']);
});

test('morador.html e gestor.html saem direto (200), sem o redirecionamento que quebraria a cópia offline', async () => {
  const pedidos = [];
  const assets = {
    async fetch(p) {
      const caminho = new URL(typeof p === 'string' ? p : p.url).pathname;
      pedidos.push(caminho);
      if (caminho.endsWith('.html')) return new Response(null, { status: 307, headers: { location: caminho.slice(0, -5) } });
      return new Response('<!doctype html><title>' + caminho + '</title>', { status: 200, headers: { 'content-type': 'text/html' } });
    },
  };
  const w = montar({ DB: d1Falso(), ASSETS: assets, GESTOR_PIN: PIN }, { fetchImpl: fetchFalso, registrar: () => {} });
  const r = await pedir(w, 'GET', '/morador.html');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /\/morador</);
  assert.equal((await pedir(w, 'GET', '/gestor.html')).status, 200);
  assert.equal((await pedir(w, 'GET', '/index.html')).status, 200);
  assert.deepEqual(pedidos, ['/morador', '/gestor', '/']);
});

test('a exportação padrão tem fetch e scheduled (formato de Worker)', () => {
  assert.equal(typeof worker.fetch, 'function');
  assert.equal(typeof worker.scheduled, 'function');
});

test('Worker do cidadão sem PIN aceita os envios do app (métricas e trajeto); a leitura fica só para o gestor com PIN', async () => {
  const DB = d1Falso();
  const cidadao = montar({ DB, ASSETS: assetsFalsos(), PERFIL: 'cidadao', LIMITE_CIDADAO: limitadorFalso(5) }, { fetchImpl: fetchFalso, registrar: () => {} });
  const em = new Date().toISOString();
  const ev = await pedir(cidadao, 'POST', '/api/eventos', { corpo: { dispositivo: 'aparelho-cf', eventos: [{ tipo: 'contato', detalhe: '199', bairro: 'CE.1.1', em }] } });
  assert.equal(ev.status, 200);
  assert.equal(ev.headers.get('access-control-allow-origin'), '*');
  const tr = await pedir(cidadao, 'POST', '/api/trajeto', { corpo: { id: 'b1b2c3d4e5f60718', destino: { x: 600, y: 400, nome: 'Escola Z' }, modo: 'pe', pos: { x: 590, y: 390 }, situacao: 'a_caminho', iniciado_em: em } });
  assert.equal(tr.status, 200);
  // o resto continua fechado no Worker sem PIN, e a leitura das posições também
  assert.equal((await pedir(cidadao, 'PUT', '/api/alertas', { corpo: [] })).status, 403);
  assert.equal((await pedir(cidadao, 'GET', '/api/trajetos')).status, 403);
  // limite próprio dos envios do cidadão
  for (let i = 0; i < 3; i++) await pedir(cidadao, 'POST', '/api/trajeto/parar', { corpo: { id: 'c1b2c3d4e5f60718' } });
  assert.equal((await pedir(cidadao, 'POST', '/api/trajeto/parar', { corpo: { id: 'c1b2c3d4e5f60718' } })).status, 429);

  const gestor = montar({ DB, ASSETS: assetsFalsos(), PERFIL: 'gestor', GESTOR_PIN: PIN }, { fetchImpl: fetchFalso, registrar: () => {} });
  const l = await pedir(gestor, 'GET', '/api/trajetos', { cabecalhos: { 'x-gestor-pin': PIN } });
  assert.equal(l.status, 200);
  assert.equal((await l.json()).trajetos[0].destino.nome, 'Escola Z');
  const m = await pedir(gestor, 'GET', '/api/metricas?dias=1', { cabecalhos: { 'x-gestor-pin': PIN } });
  assert.equal((await m.json()).contatos.por_numero['199'], 1);
  assert.equal((await pedir(gestor, 'GET', '/api/metricas?dias=1')).status, 401);
});
