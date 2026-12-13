import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, copyFileSync } from 'node:fs';
import { criarApp, caminhoEstatico } from '../server.js';
import { criarFontes, URL_FURG, URL_INMET } from '../fontes.js';
import { URL_IA } from '../ia.js';

const fixture = (nome) => new URL(`../../data/fixtures/${nome}`, import.meta.url);
const lerFixture = (nome) => JSON.parse(readFileSync(fixture(nome), 'utf8'));
const AGORA = Date.parse('2026-12-13T02:00:00Z'); // 12/12/2026 23:00 em Pelotas
const PIN = '482915';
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
const comPin = { 'x-gestor-pin': PIN };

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
    if (url === URL_INMET) return { ok: true, status: 200, json: async () => lerFixture('inmet-avisos-pelotas.json') };
    if (url === URL_IA) {
      chamadasIA.push(opcoes);
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: respostaIA() } }] }) };
    }
    throw new Error(`chamada de rede não prevista no teste: ${url}`);
  };
  linhasDeLog = [];
  const registrar = (t) => linhasDeLog.push(String(t));
  const env = { GESTOR_PIN: PIN, OPENROUTER_API_KEY: CHAVE_FALSA, AI_MODEL: 'modelo-de-teste' };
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
  assert.deepEqual(e.json, { atualizado_em: null, alertas: [], abrigos: [], nivel: null, resumo_aprovado: null });

  const v = await pedir('GET', '/api/ao-vivo');
  assert.deepEqual(Object.keys(v.json), ['furg', 'dcrs', 'inmet']);
  assert.equal(v.json.furg.valor_cm, 11.9);
  assert.equal(v.json.dcrs.status, 'desligado');
  assert.equal(v.json.inmet.avisos.length, 4);
});

test('API: PIN errado ou ausente => 401 em todas as rotas de escrita, e nada é gravado', async () => {
  const rotas = [
    ['PUT', '/api/alertas', [{ id: 1 }]],
    ['PUT', '/api/abrigos', [{ id: 1 }]],
    ['POST', '/api/nivel', { valor_m: 2, tipo: 'observado', referencia: 'r', por: 'x' }],
    ['DELETE', '/api/nivel', undefined],
    ['POST', '/api/resumo', {}],
    ['POST', '/api/resumo/aprovar', { id: 'x', aprovado_por: 'y' }],
  ];
  for (const [metodo, caminho, corpo] of rotas) {
    const semPin = await pedir(metodo, caminho, { corpo });
    assert.equal(semPin.status, 401, `${metodo} ${caminho} sem PIN`);
    assert.equal(typeof semPin.json.erro, 'string');
  }
  const errado = await pedir('PUT', '/api/alertas', { corpo: [{ id: 1 }], cabecalhos: { 'x-gestor-pin': '000000' } });
  assert.equal(errado.status, 401);
  const conferir = await pedir('POST', '/api/pin/conferir', { cabecalhos: { 'x-gestor-pin': '111111' } });
  assert.equal(conferir.status, 401);
  assert.equal(conferir.json.ok, false);
  assert.deepEqual((await pedir('GET', '/api/estado')).json.alertas, []);
  assert.equal(chamadasIA.length, 0);
  // muitas tentativas erradas => 429, até para o PIN certo
  let ultimo;
  for (let i = 0; i < 10; i++) ultimo = await pedir('POST', '/api/pin/conferir', { cabecalhos: { 'x-gestor-pin': 'errado' } });
  assert.equal(ultimo.status, 429);
  assert.ok(Number(ultimo.cabecalhos['retry-after']) > 0);
  assert.equal((await pedir('POST', '/api/pin/conferir', { cabecalhos: comPin })).status, 429);
});

test('API: com o PIN certo grava listas e nível; valida entradas', async (t) => {
  // o teste anterior esgotou as tentativas deste IP: libera a janela de 1 minuto
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 61_000 });
  assert.deepEqual((await pedir('POST', '/api/pin/conferir', { cabecalhos: comPin })).json, { ok: true });
  assert.deepEqual((await pedir('POST', '/api/pin/conferir', { corpo: { pin: PIN } })).json, { ok: true });

  const a = await pedir('PUT', '/api/alertas', { corpo: [{ id: 'a1', titulo: 'Teste' }], cabecalhos: comPin });
  assert.equal(a.status, 200);
  assert.equal(a.json.total, 1);
  const b = await pedir('PUT', '/api/abrigos', { corpo: [{ id: 'h1', beds: 120, used: 85 }, { id: 'h2', beds: 40, used: 10 }], cabecalhos: comPin });
  assert.equal(b.status, 200);

  assert.equal((await pedir('PUT', '/api/alertas', { corpo: { nao: 'lista' }, cabecalhos: comPin })).status, 400);
  assert.equal((await pedir('PUT', '/api/alertas', { corpo: Array.from({ length: 501 }, () => 1), cabecalhos: comPin })).status, 400);
  assert.equal((await pedir('PUT', '/api/alertas', { bruto: '{quebrado', cabecalhos: comPin })).status, 400);
  const grande = await pedir('PUT', '/api/alertas', { bruto: JSON.stringify(['x'.repeat(1024 * 1024 + 10)]), cabecalhos: comPin });
  assert.equal(grande.status, 413);

  for (const ruim of [{ valor_m: 6.1, tipo: 'observado', por: 'x' }, { valor_m: -1, tipo: 'observado', por: 'x' }, { valor_m: '2', tipo: 'observado', por: 'x' },
    { valor_m: 2, tipo: 'chute', por: 'x' }, { valor_m: 2, tipo: 'previsto' }]) {
    assert.equal((await pedir('POST', '/api/nivel', { corpo: ruim, cabecalhos: comPin })).status, 400, JSON.stringify(ruim));
  }
  const n = await pedir('POST', '/api/nivel', { corpo: { valor_m: 2.5, tipo: 'previsto', referencia: 'boletim', por: 'Coordenação' }, cabecalhos: comPin });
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

test('API: resumo com IA (falsa), com cenário de exemplo, e aprovação', async () => {
  respostaIA = () => JSON.stringify({
    texto: 'O gestor publicou 2,5 m previstos para o Canal São Gonçalo. A estação Pelotas da FURG/CIEX marca 11,9 cm. Há 4 avisos do INMET. '
      + 'No cenário de exemplo, 790 domicílios ficam fora do dique. Há 2 abrigos cadastrados.',
    sugestoes: ['Confirmar a leitura com a FURG.', 'Checar os 2 abrigos.'],
  });
  const r = await pedir('POST', '/api/resumo', { corpo: { nivel_m: 2.5 }, cabecalhos: comPin });
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.json).slice(0, 10), ['id', 'fatos', 'texto', 'sugestoes', 'conferencia', 'origem', 'tentativas', 'modelo', 'gerado_em', 'aviso']);
  assert.equal(r.json.origem, 'ia');
  assert.equal(r.json.tentativas, 1);
  assert.equal(r.json.modelo, 'modelo-de-teste');
  assert.equal(r.json.conferencia.ok, true);
  const fato = (chave) => r.json.fatos.find((f) => f.chave === chave);
  assert.equal(fato('nivel_publicado').valor, 2.5);
  assert.equal(fato('furg_nivel').valor, 11.9);
  assert.equal(fato('inmet_avisos_qtd').valor, 4);
  assert.equal(fato('abrigos_camas_livres').valor, 65);
  assert.equal(fato('cenario_domicilios_fora_dique').valor, 790);
  assert.equal(fato('cenario_domicilios_fora_dique').exemplo, true);
  assert.ok(r.json.fatos.every((f) => 'chave' in f && 'rotulo' in f && 'valor' in f && 'unidade' in f));
  // a chave vai só no cabeçalho da chamada à IA
  assert.equal(chamadasIA.at(-1).headers.Authorization, `Bearer ${CHAVE_FALSA}`);
  assert.ok(!r.texto.includes(CHAVE_FALSA));

  assert.equal((await pedir('POST', '/api/resumo/aprovar', { corpo: { id: r.json.id }, cabecalhos: comPin })).status, 400);
  assert.equal((await pedir('POST', '/api/resumo/aprovar', { corpo: { id: 'nao-existe', aprovado_por: 'Ana' }, cabecalhos: comPin })).status, 404);
  const ap = await pedir('POST', '/api/resumo/aprovar', { corpo: { id: r.json.id, aprovado_por: 'Ana' }, cabecalhos: comPin });
  assert.equal(ap.status, 200);
  const e = (await pedir('GET', '/api/estado')).json;
  assert.equal(ap.json.aprovado_em, e.resumo_aprovado.aprovado_em);
  assert.deepEqual(Object.keys(e.resumo_aprovado), ['texto', 'sugestoes', 'aprovado_por', 'aprovado_em', 'gerado_em', 'nivel_m', 'origem']);
  assert.equal(e.resumo_aprovado.texto, r.json.texto);
  assert.equal(e.resumo_aprovado.aprovado_por, 'Ana');
  // o mesmo id não aprova duas vezes
  assert.equal((await pedir('POST', '/api/resumo/aprovar', { corpo: { id: r.json.id, aprovado_por: 'Ana' }, cabecalhos: comPin })).status, 404);
});

test('API: IA inventa número duas vezes => texto-modelo conferido; nivel_m inválido => 400', async () => {
  const antes = chamadasIA.length;
  respostaIA = () => JSON.stringify({ texto: 'Há 9.999 domicílios em risco e o centro está seguro.', sugestoes: [] });
  const r = await pedir('POST', '/api/resumo', { corpo: {}, cabecalhos: comPin });
  assert.equal(r.status, 200);
  assert.equal(r.json.origem, 'modelo');
  assert.equal(r.json.tentativas, 2);
  assert.equal(chamadasIA.length - antes, 2);
  assert.deepEqual(r.json.conferencia, { ok: true, numeros_fora: [], palavras_proibidas: [] });
  assert.ok(!r.json.texto.includes('9.999'));
  assert.ok(!r.json.fatos.some((f) => f.chave.startsWith('cenario_')));
  assert.equal((await pedir('POST', '/api/resumo', { corpo: { nivel_m: 7 }, cabecalhos: comPin })).status, 400);
  assert.equal((await pedir('POST', '/api/resumo', { corpo: { nivel_m: 'alto' }, cabecalhos: comPin })).status, 400);
});

test('segredos: a chave e o PIN não aparecem em resposta nem em log', async () => {
  const respostas = [];
  for (const c of ['/api/saude', '/api/estado', '/api/ao-vivo', '/api/nada', '/']) respostas.push((await pedir('GET', c)).texto);
  respostas.push((await pedir('POST', '/api/resumo', { corpo: {}, cabecalhos: comPin })).texto);
  const tudo = respostas.join('\n') + '\n' + linhasDeLog.join('\n') + '\n' + readFileSync(path.join(dir, 'data', 'estado.json'), 'utf8');
  assert.ok(linhasDeLog.length > 5);
  assert.ok(!tudo.includes(CHAVE_FALSA));
  assert.ok(!tudo.includes(CHAVE_FALSA.slice(0, 16)));
  assert.ok(!tudo.includes(PIN));
});
