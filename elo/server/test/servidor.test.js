import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, copyFileSync } from 'node:fs';
import { criarApp, caminhoEstatico } from '../server.js';
import { criarFontes, URL_FURG, URL_FURG_SERIE, URL_INMET } from '../fontes.js';
import { URL_IA } from '../ia.js';

const fixture = (nome) => new URL(`../../data/fixtures/${nome}`, import.meta.url);
const lerFixture = (nome) => JSON.parse(readFileSync(fixture(nome), 'utf8'));
const AGORA = Date.parse('2026-12-13T02:00:00Z'); // 12/12/2026 23:00 em Pelotas
const CHAVE_FALSA = 'sk-teste-0123456789abcdef0123456789abcdef';

let dir, app, porta, respostaIA, chamadasIA, linhasDeLog;

/** Pedido HTTP cru (o caminho vai como está, sem normalizar "..") */
function pedir(metodo, caminho, { corpo, cabecalhos = {}, bruto } = {}) {
  return new Promise((resolver, rejeitar) => {
    const dados = bruto ?? (corpo === undefined ? null : JSON.stringify(corpo));
    const req = http.request({ host: '127.0.0.1', port: porta, method: metodo, path: caminho,
      headers: { ...(dados ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(dados) } : {}), ...cabecalhos } }, (res) => {
      const partes = [];
      res.on('data', (p) => partes.push(p));
      res.on('end', () => {
        const texto = Buffer.concat(partes).toString('utf8');
        let json = null;
        try { json = JSON.parse(texto); } catch { /* não é JSON */ }
        resolver({ status: res.statusCode, cabecalhos: res.headers, texto, json });
      });
    });
    req.on('error', rejeitar);
    if (dados) req.write(dados);
    req.end();
  });
}

before(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'elo-servidor-'));
  const pub = path.join(dir, 'public');
  const data = path.join(dir, 'data');
  mkdirSync(path.join(pub, 'js'), { recursive: true });
  mkdirSync(path.join(data, 'fixtures'), { recursive: true });
  writeFileSync(path.join(pub, 'index.html'), '<!doctype html><title>Elo</title>');
  writeFileSync(path.join(pub, 'sw.js'), '// sw');
  writeFileSync(path.join(pub, 'js', 'app.js'), 'console.log(1)');
  writeFileSync(path.join(pub, 'manifest.webmanifest'), '{}');
  writeFileSync(path.join(pub, '.oculto'), 'x');
  writeFileSync(path.join(dir, 'segredo.txt'), 'fora da pasta publica');
  copyFileSync(fixture('cenario-exemplo.json'), path.join(data, 'fixtures', 'cenario-exemplo.json'));

  chamadasIA = [];
  respostaIA = () => JSON.stringify({ texto: 'Resumo de teste sem números.', sugestoes: ['Conferir as leituras.'] });
  const fetchImpl = async (url, opcoes = {}) => {
    if (url === URL_FURG) return { ok: true, status: 200, json: async () => lerFixture('furg-sensor7.json') };
    if (url === URL_FURG_SERIE) return { ok: true, status: 200, json: async () => lerFixture('furg-sensor7-grafico.json') };
    if (url === URL_INMET) return { ok: true, status: 200, json: async () => lerFixture('inmet-avisos-pelotas.json') };
    if (url === URL_IA) {
      chamadasIA.push(opcoes);
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: respostaIA() } }] }) };
    }
    throw new Error(`chamada de rede não prevista no teste: ${url}`);
  };
  linhasDeLog = [];
  const registrar = (t) => linhasDeLog.push(String(t));
  const env = { OPENROUTER_API_KEY: CHAVE_FALSA, AI_MODEL: 'modelo-de-teste' };
  const fontes = criarFontes({ arquivoCache: path.join(data, 'cache-fontes.json'), env, fetchImpl, registrar, agora: () => AGORA });
  await fontes.lerAgora('furg');
  await fontes.lerAgora('inmet');
  app = await criarApp({ dirPublic: pub, dirData: data, env, fetchImpl, registrar, fontes });
  await new Promise((ok) => app.servidor.listen(0, '127.0.0.1', ok));
  porta = app.servidor.address().port;
});

after(async () => {
  await new Promise((ok) => app.servidor.close(ok));
  rmSync(dir, { recursive: true, force: true });
});

test('estático: tipos e cache', async () => {
  const raiz = await pedir('GET', '/');
  assert.equal(raiz.status, 200);
  assert.match(raiz.cabecalhos['content-type'], /^text\/html/);
  assert.equal(raiz.cabecalhos['cache-control'], 'no-cache');
  const sw = await pedir('GET', '/sw.js');
  assert.match(sw.cabecalhos['content-type'], /^text\/javascript/);
  assert.equal(sw.cabecalhos['cache-control'], 'no-cache');
  const man = await pedir('GET', '/manifest.webmanifest');
  assert.match(man.cabecalhos['content-type'], /^application\/manifest\+json/);
  const js = await pedir('GET', '/js/app.js?v=2');
  assert.equal(js.status, 200);
  assert.equal(js.texto, 'console.log(1)');
  const de_novo = await pedir('GET', '/js/app.js', { cabecalhos: { 'If-None-Match': js.cabecalhos.etag } });
  assert.equal(de_novo.status, 304);
  const falta = await pedir('GET', '/nao-existe.png');
  assert.equal(falta.status, 404);
  assert.deepEqual(Object.keys(falta.json), ['erro']);
  assert.equal((await pedir('POST', '/index.html')).status, 405);
});

test('estático: não deixa sair da pasta pública', async () => {
  const tentativas = [
    '/../segredo.txt',
    '/js/../../segredo.txt',
    '/%2e%2e/segredo.txt',
    '/%2e%2e%2fsegredo.txt',
    '/..%5csegredo.txt',
    '/js/..%5c..%5csegredo.txt',
    '/%252e%252e/segredo.txt',
    '/....//segredo.txt',
    '//etc/passwd',
    '/C:/Windows/win.ini',
    '/index.html%00.png',
    '/index.html::$DATA',
    '/.oculto',
  ];
  for (const t of tentativas) {
    const r = await pedir('GET', t);
    assert.ok([403, 404].includes(r.status), `${t} devolveu ${r.status}`);
    assert.ok(!r.texto.includes('fora da pasta publica'), `${t} vazou o arquivo`);
    assert.ok(r.json && typeof r.json.erro === 'string', `${t} sem erro em JSON`);
  }
  for (const t of ['/../x', '/a/../../x', '/%2e%2e/x', '/..%5cx', '/c:/x', '/x%00', 'x']) {
    assert.equal(caminhoEstatico(path.join(dir, 'public'), t), null, t);
  }
  assert.equal(caminhoEstatico(path.join(dir, 'public'), '/js/app.js'), path.join(dir, 'public', 'js', 'app.js'));
});

test('API: saúde, estado inicial e ao-vivo no formato do contrato', async () => {
  const s = await pedir('GET', '/api/saude');
  assert.equal(s.status, 200);
  assert.equal(s.cabecalhos['cache-control'], 'no-store');
  assert.deepEqual(Object.keys(s.json), ['ok', 'versao', 'ia_configurada', 'fontes']);
  assert.equal(s.json.ia_configurada, true);
  assert.deepEqual(s.json.fontes, { furg: 'ok', dcrs: 'desligado', inmet: 'ok' });

  const e = await pedir('GET', '/api/estado');
  assert.deepEqual(e.json, { atualizado_em: null, alertas: [], abrigos: [], nivel: null, resumo_aprovado: null, impactos: {}, picos_furg: {}, locais_fora: [] });

  const v = await pedir('GET', '/api/ao-vivo');
  assert.deepEqual(Object.keys(v.json), ['furg', 'dcrs', 'inmet']);
  assert.equal(v.json.furg.valor_cm, 11.9);
  assert.equal(v.json.dcrs.status, 'desligado');
  assert.equal(v.json.inmet.avisos.length, 4);
});

test('API: grava listas e nível sem senha; valida entradas', async () => {

  const a = await pedir('PUT', '/api/alertas', { corpo: [{ id: 'a1', titulo: 'Teste' }] });
  assert.equal(a.status, 200);
  assert.equal(a.json.total, 1);
  const b = await pedir('PUT', '/api/abrigos', { corpo: [{ id: 'h1', type: 'bed', open: true, until: '2099-01-01T12:00' }, { id: 'h2', type: 'church', support: true, open: true, until: '2099-01-01T12:00' }] });
  assert.equal(b.status, 200);

  assert.equal((await pedir('PUT', '/api/alertas', { corpo: { nao: 'lista' } })).status, 400);
  assert.equal((await pedir('PUT', '/api/alertas', { corpo: Array.from({ length: 501 }, () => 1) })).status, 400);
  assert.equal((await pedir('PUT', '/api/alertas', { bruto: '{quebrado' })).status, 400);
  const grande = await pedir('PUT', '/api/alertas', { bruto: JSON.stringify(['x'.repeat(1024 * 1024 + 10)]) });
  assert.equal(grande.status, 413);

  for (const ruim of [{ valor_m: 6.1, tipo: 'observado', por: 'x' }, { valor_m: -1, tipo: 'observado', por: 'x' }, { valor_m: '2', tipo: 'observado', por: 'x' },
    { valor_m: 2, tipo: 'chute', por: 'x' }, { valor_m: 2, tipo: 'previsto' }]) {
    assert.equal((await pedir('POST', '/api/nivel', { corpo: ruim })).status, 400, JSON.stringify(ruim));
  }
  const n = await pedir('POST', '/api/nivel', { corpo: { valor_m: 2.5, tipo: 'previsto', referencia: 'boletim', por: 'Coordenação' } });
  assert.equal(n.status, 200);

  const e = (await pedir('GET', '/api/estado')).json;
  assert.deepEqual(e.alertas, [{ id: 'a1', titulo: 'Teste' }]);
  assert.equal(e.abrigos.length, 2);
  assert.deepEqual(Object.keys(e.nivel), ['valor_m', 'tipo', 'referencia', 'informado_em', 'por']);
  assert.equal(e.nivel.valor_m, 2.5);
  assert.ok(e.atualizado_em);
  // gravado em disco
  const disco = JSON.parse(readFileSync(path.join(dir, 'data', 'estado.json'), 'utf8'));
  assert.equal(disco.nivel.valor_m, 2.5);

  assert.equal((await pedir('GET', '/api/nada')).status, 404);
  const m = await pedir('GET', '/api/nivel');
  assert.equal(m.status, 405);
  assert.match(m.cabecalhos.allow, /POST/);
});

test('API: locais padrão retirados da lista do cidadão', async () => {
  const ok = await pedir('PUT', '/api/locais-fora', { corpo: [{ chave: 'EMEF Teste|LA.3.4', nome: 'EMEF Teste' }, { chave: 'EMEF Teste|LA.3.4' }, { chave: 'Posto X|FR.2.4' }] });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.total, 2, 'chave repetida conta uma vez');
  const e = (await pedir('GET', '/api/estado')).json;
  assert.deepEqual(e.locais_fora.map((x) => x.chave), ['EMEF Teste|LA.3.4', 'Posto X|FR.2.4']);
  assert.equal(e.locais_fora[0].nome, 'EMEF Teste');
  assert.equal((await pedir('PUT', '/api/locais-fora', { corpo: { nao: 'lista' } })).status, 400);
  assert.equal((await pedir('PUT', '/api/locais-fora', { corpo: [{ nome: 'sem chave' }] })).status, 400);
  assert.equal((await pedir('PUT', '/api/locais-fora', { corpo: Array.from({ length: 1001 }, (_, i) => ({ chave: 'x' + i })) })).status, 400);
  assert.equal((await pedir('PUT', '/api/locais-fora', { corpo: [] })).status, 200);
  assert.deepEqual((await pedir('GET', '/api/estado')).json.locais_fora, []);
});

test('API: resumo com IA (falsa), com cenário de exemplo, e aprovação', async () => {
  respostaIA = () => JSON.stringify({
    texto: 'O gestor publicou 2,5 m previstos para o Canal São Gonçalo. A estação Pelotas da FURG/CIEX marca 11,9 cm. Há 4 avisos do INMET. '
      + 'No cenário de exemplo, 790 domicílios ficam fora do dique. Há 2 abrigos cadastrados.',
    sugestoes: ['Confirmar a leitura com a FURG.', 'Checar os 2 abrigos.'],
  });
  const r = await pedir('POST', '/api/resumo', { corpo: { nivel_m: 2.5 } });
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.json).slice(0, 10), ['id', 'fatos', 'texto', 'sugestoes', 'conferencia', 'origem', 'tentativas', 'modelo', 'gerado_em', 'aviso']);
  assert.equal(r.json.origem, 'ia');
  assert.equal(r.json.tentativas, 1);
  assert.equal(r.json.modelo, 'modelo-de-teste');
  assert.equal(r.json.conferencia.ok, true);
  const fato = (chave) => r.json.fatos.find((f) => f.chave === chave);
  assert.equal(fato('nivel_publicado'), undefined); // o nível vem dentro dos alertas, não à parte
  assert.equal(fato('cenario_nivel').valor, 2.5);
  assert.equal(fato('furg_nivel').valor, 11.9);
  assert.equal(fato('inmet_avisos_qtd').valor, 4);
  assert.equal(fato('locais_publicados_qtd').valor, 2);
  assert.equal(fato('locais_church_qtd').valor, 1);
  assert.equal(fato('alertas_vigentes_qtd').valor, 0); // o alerta de teste não tem validade: não está vigente
  assert.equal(fato('cenario_domicilios_fora_dique').valor, 790);
  assert.equal(fato('cenario_domicilios_fora_dique').exemplo, true);
  assert.ok(r.json.fatos.every((f) => 'chave' in f && 'rotulo' in f && 'valor' in f && 'unidade' in f));
  // a chave vai só no cabeçalho da chamada à IA
  assert.equal(chamadasIA.at(-1).headers.Authorization, `Bearer ${CHAVE_FALSA}`);
  assert.ok(!r.texto.includes(CHAVE_FALSA));

  assert.equal((await pedir('POST', '/api/resumo/aprovar', { corpo: { id: r.json.id } })).status, 400);
  assert.equal((await pedir('POST', '/api/resumo/aprovar', { corpo: { id: 'nao-existe', aprovado_por: 'Ana' } })).status, 404);
  const ap = await pedir('POST', '/api/resumo/aprovar', { corpo: { id: r.json.id, aprovado_por: 'Ana' } });
  assert.equal(ap.status, 200);
  const e = (await pedir('GET', '/api/estado')).json;
  assert.equal(ap.json.aprovado_em, e.resumo_aprovado.aprovado_em);
  assert.deepEqual(Object.keys(e.resumo_aprovado), ['texto', 'sugestoes', 'aprovado_por', 'aprovado_em', 'gerado_em', 'nivel_m', 'origem']);
  assert.equal(e.resumo_aprovado.texto, r.json.texto);
  assert.equal(e.resumo_aprovado.aprovado_por, 'Ana');
  // o mesmo id não aprova duas vezes
  assert.equal((await pedir('POST', '/api/resumo/aprovar', { corpo: { id: r.json.id, aprovado_por: 'Ana' } })).status, 404);
});

test('API: IA inventa número duas vezes => texto-modelo conferido; nivel_m inválido => 400', async () => {
  const antes = chamadasIA.length;
  respostaIA = () => JSON.stringify({ texto: 'Há 9.999 domicílios em risco e o centro está seguro.', sugestoes: [] });
  const r = await pedir('POST', '/api/resumo', { corpo: {} });
  assert.equal(r.status, 200);
  assert.equal(r.json.origem, 'modelo');
  assert.equal(r.json.tentativas, 2);
  assert.equal(chamadasIA.length - antes, 2);
  assert.deepEqual(r.json.conferencia, { ok: true, numeros_fora: [], palavras_proibidas: [] });
  assert.ok(!r.json.texto.includes('9.999'));
  assert.ok(!r.json.fatos.some((f) => f.chave.startsWith('cenario_')));
  assert.equal((await pedir('POST', '/api/resumo', { corpo: { nivel_m: 7 } })).status, 400);
  assert.equal((await pedir('POST', '/api/resumo', { corpo: { nivel_m: 'alto' } })).status, 400);
});

test('segredos: a chave não aparece em resposta nem em log', async () => {
  const respostas = [];
  for (const c of ['/api/saude', '/api/estado', '/api/ao-vivo', '/api/nada', '/']) respostas.push((await pedir('GET', c)).texto);
  respostas.push((await pedir('POST', '/api/resumo', { corpo: {} })).texto);
  const tudo = respostas.join('\n') + '\n' + linhasDeLog.join('\n') + '\n' + readFileSync(path.join(dir, 'data', 'estado.json'), 'utf8');
  assert.ok(linhasDeLog.length > 5);
  assert.ok(!tudo.includes(CHAVE_FALSA));
  assert.ok(!tudo.includes(CHAVE_FALSA.slice(0, 16)));
});

test('API: a rota antiga de conferência de senha não existe mais', async () => {
  assert.equal((await pedir('POST', '/api/pin/conferir', { corpo: {} })).status, 404);
});

test('API: análise de impacto de um alerta (IA falsa), conferência e aprovação', async () => {
  // histórico mínimo na pasta pública do teste (o cenário vem do exemplo)
  mkdirSync(path.join(dir, 'public', 'dados'), { recursive: true });
  writeFileSync(path.join(dir, 'public', 'dados', 'historico_alagamentos.json'), JSON.stringify({
    desde: '2024-01-01', eventos: [{ id: 'c', tipo: 'cheia', inicio: '2024-05-07', zonas: ['EX01'], regioes: [] }],
  }));
  const ate = new Date(Date.now() + 6 * 3600_000 - 3 * 3600_000).toISOString().slice(0, 16);
  const alerta = { id: 7, kind: 0, code: 'all', until: ate, versions: [{ code: 'all', source: 'teste', until: ate, action: 'Saia da área baixa.', severity: 2, level_m: 2.5, time: '13/12 03:00' }] };
  assert.equal((await pedir('PUT', '/api/alertas', { corpo: [alerta] })).status, 200);

  assert.equal((await pedir('POST', '/api/impacto', { corpo: {} })).status, 400);
  assert.equal((await pedir('POST', '/api/impacto', { corpo: { alerta_id: 99 } })).status, 404);

  respostaIA = () => JSON.stringify({ texto: 'Bairro Exemplo A aparece primeiro: 520 domicílios com terreno até 2,5 m.', sugestoes: ['Avisar os bairros listados.'] });
  const r = await pedir('POST', '/api/impacto', { corpo: { alerta_id: 7 } });
  assert.equal(r.status, 200);
  assert.equal(r.json.origem, 'ia');
  assert.equal(r.json.conferencia.ok, true);
  assert.equal(r.json.versao, '13/12 03:00');
  assert.equal(r.json.previa.regioes[0].code, 'EX01'); // já alagou: vem primeiro
  assert.ok(r.json.fatos.some((f) => f.chave === 'regiao_1'));

  // número inventado duas vezes: cai no texto do sistema, que passa na conferência
  respostaIA = () => JSON.stringify({ texto: 'São 99999 domicílios.', sugestoes: [] });
  const r2 = await pedir('POST', '/api/impacto', { corpo: { alerta_id: 7 } });
  assert.equal(r2.json.origem, 'modelo');
  assert.equal(r2.json.conferencia.ok, true);

  assert.equal((await pedir('POST', '/api/impacto/aprovar', { corpo: { id: r.json.id } })).status, 400);
  const ap = await pedir('POST', '/api/impacto/aprovar', { corpo: { id: r.json.id, aprovado_por: 'Teste' } });
  assert.equal(ap.status, 200);
  const e = (await pedir('GET', '/api/estado')).json;
  assert.equal(e.impactos['7'].versao, '13/12 03:00');
  assert.equal(e.impactos['7'].aprovado_por, 'Teste');
  assert.ok(e.impactos['7'].codigos.includes('EX01'));

  // alerta atualizado depois da análise: a análise antiga não pode ser aprovada
  const r3 = await pedir('POST', '/api/impacto', { corpo: { alerta_id: 7 } });
  alerta.versions.push({ ...alerta.versions[0], level_m: 3, time: '13/12 04:00' });
  await pedir('PUT', '/api/alertas', { corpo: [alerta] });
  assert.equal((await pedir('POST', '/api/impacto/aprovar', { corpo: { id: r3.json.id, aprovado_por: 'Teste' } })).status, 409);
  await pedir('PUT', '/api/alertas', { corpo: [] });
  assert.deepEqual((await pedir('GET', '/api/estado')).json.impactos, {}); // alerta apagado leva a análise junto
});

test('API: alerta de inundação sem nível usa o pico provisório da FURG desde o início do alerta', async () => {
  mkdirSync(path.join(dir, 'public', 'dados'), { recursive: true });
  writeFileSync(path.join(dir, 'public', 'dados', 'historico_alagamentos.json'), JSON.stringify({ desde: '2024-01-01', eventos: [] }));
  const ate = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 16);
  // amostra: 12,3 cm às 20:00 (antes do alerta), 11,7 às 21:00 (10 min antes, conta), 12,1 às 21:30 (o maior depois)
  const alerta = { id: 8, kind: 0, code: 'all', until: ate, versions: [{ code: 'all', source: 'teste', until: ate, action: 'Acompanhe.', severity: 1, time: '12/12/2026, 21:10' }] };
  assert.equal((await pedir('PUT', '/api/alertas', { corpo: [alerta] })).status, 200);
  const e = (await pedir('GET', '/api/estado')).json;
  assert.deepEqual(e.picos_furg, { 8: { valor_cm: 12.1, medido_em: '2026-12-12T21:30:00', desde: '2026-12-12T21:10', nivel_cenario_m: null } });

  respostaIA = () => JSON.stringify({ texto: 'O pico provisório é o maior nível medido desde o início do alerta; o pico real pode ser maior.', sugestoes: [] });
  const r = await pedir('POST', '/api/impacto', { corpo: { alerta_id: 8 } });
  assert.equal(r.status, 200);
  assert.equal(r.json.previa.nivel.origem, 'furg_pico');
  assert.equal(r.json.previa.nivel.valor_m, 0.12);
  assert.ok(r.json.fatos.some((f) => f.chave === 'nivel_desde' && f.valor === '12/12/2026 21:10'));
  const ap = await pedir('POST', '/api/impacto/aprovar', { corpo: { id: r.json.id, aprovado_por: 'Teste' } });
  assert.equal(ap.json.impacto.nivel.origem, 'furg_pico');

  // alerta apagado leva o pico junto
  await pedir('PUT', '/api/alertas', { corpo: [] });
  assert.deepEqual((await pedir('GET', '/api/estado')).json.picos_furg, {});
});

