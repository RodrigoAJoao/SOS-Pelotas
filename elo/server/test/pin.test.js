// PIN do gestor (só quando GESTOR_PIN está definido), regra de abertura fora do 127.0.0.1 e CORS de leitura.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { criarApp, problemaParaAbrir } from '../server.js';

const PIN = 'senha-forte-123';
let dir, app, porta;

function pedir(metodo, caminho, { corpo, cabecalhos = {}, naPorta, bruto } = {}) {
  return new Promise((resolver, rejeitar) => {
    const dados = bruto ?? (corpo === undefined ? null : JSON.stringify(corpo));
    const req = http.request({ host: '127.0.0.1', port: naPorta ?? porta, method: metodo, path: caminho,
      headers: { ...(dados ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(dados) } : {}), ...cabecalhos } }, (res) => {
      const partes = [];
      res.on('data', (p) => partes.push(p));
      res.on('end', () => {
        const texto = Buffer.concat(partes).toString('utf8');
        let json = null;
        try { json = JSON.parse(texto); } catch { /* não é JSON */ }
        resolver({ status: res.statusCode, cabecalhos: res.headers, json });
      });
    });
    req.on('error', rejeitar);
    if (dados) req.write(dados);
    req.end();
  });
}

const fontesFalsas = { status: () => ({}), aoVivo: async () => ({ furg: null, inmet: null }), iniciar: async () => {}, parar: () => {} };

before(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'elo-pin-'));
  mkdirSync(path.join(dir, 'public'), { recursive: true });
  mkdirSync(path.join(dir, 'data'), { recursive: true });
  writeFileSync(path.join(dir, 'public', 'index.html'), '<!doctype html><title>Elo</title>');
  app = await criarApp({ dirPublic: path.join(dir, 'public'), dirData: path.join(dir, 'data'),
    env: { GESTOR_PIN: PIN }, registrar: () => {}, fontes: fontesFalsas });
  await new Promise((ok) => app.servidor.listen(0, '127.0.0.1', ok));
  porta = app.servidor.address().port;
});

after(async () => {
  await new Promise((ok) => app.servidor.close(ok));
  rmSync(dir, { recursive: true, force: true });
});

test('com GESTOR_PIN, gravar sem PIN ou com PIN errado dá 401; com o PIN certo grava', async () => {
  const lista = [{ id: 'a1', titulo: 'Teste' }];
  assert.equal((await pedir('PUT', '/api/alertas', { corpo: lista })).status, 401);
  assert.equal((await pedir('PUT', '/api/alertas', { corpo: lista, cabecalhos: { 'x-gestor-pin': 'errado' } })).status, 401);
  const ok = await pedir('PUT', '/api/alertas', { corpo: lista, cabecalhos: { 'x-gestor-pin': PIN } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.total, 1);
  assert.equal((await pedir('POST', '/api/nivel', { corpo: { valor_m: 1 } })).status, 401);
  assert.equal((await pedir('DELETE', '/api/nivel')).status, 401);
  assert.equal((await pedir('POST', '/api/resumo', { corpo: {} })).status, 401);
  // rotas da análise de impacto (vindas da main) também exigem o PIN
  assert.equal((await pedir('POST', '/api/impacto', { corpo: { alerta_id: 'a1' } })).status, 401);
  assert.equal((await pedir('POST', '/api/impacto/aprovar', { corpo: { id: 'x', aprovado_por: 'A' } })).status, 401);
});

test('leitura pública: estado sem PIN e com CORS liberado para o app (APK); gravação sem CORS', async () => {
  const r = await pedir('GET', '/api/estado');
  assert.equal(r.status, 200);
  assert.equal(r.cabecalhos['access-control-allow-origin'], '*');
  assert.equal((await pedir('GET', '/api/ao-vivo')).cabecalhos['access-control-allow-origin'], '*');
  const w = await pedir('PUT', '/api/abrigos', { corpo: [], cabecalhos: { 'x-gestor-pin': PIN } });
  assert.equal(w.status, 200);
  assert.equal(w.cabecalhos['access-control-allow-origin'], undefined);
});

/** Abre outro app (porta própria) para um teste e fecha no fim. */
async function comApp(env, fn) {
  const d = mkdtempSync(path.join(os.tmpdir(), 'elo-pin2-'));
  mkdirSync(path.join(d, 'public'), { recursive: true });
  mkdirSync(path.join(d, 'data'), { recursive: true });
  const a = await criarApp({ dirPublic: path.join(d, 'public'), dirData: path.join(d, 'data'), env, registrar: () => {}, fontes: fontesFalsas });
  await new Promise((ok) => a.servidor.listen(0, '127.0.0.1', ok));
  try { await fn(a.servidor.address().port); } finally {
    await new Promise((ok) => a.servidor.close(ok));
    rmSync(d, { recursive: true, force: true });
  }
}

test('conferir PIN; corpo null não derruba; limite por minuto atrás de 1 proxy (TRUST_PROXY_HOPS=1)', async () => {
  await comApp({ GESTOR_PIN: PIN, TRUST_PROXY_HOPS: '1' }, async (p) => {
    const de = (ip) => ({ 'x-forwarded-for': ip });
    assert.equal((await pedir('POST', '/api/pin/conferir', { naPorta: p, corpo: {}, cabecalhos: { ...de('203.0.113.1'), 'x-gestor-pin': PIN } })).status, 200);
    assert.equal((await pedir('POST', '/api/pin/conferir', { naPorta: p, bruto: 'null', cabecalhos: de('203.0.113.1') })).status, 401);
    let ultimo;
    for (let i = 0; i < 10; i++) ultimo = await pedir('POST', '/api/pin/conferir', { naPorta: p, corpo: { pin: 'nao' + i }, cabecalhos: de('203.0.113.1') });
    assert.equal(ultimo.status, 429);
    assert.ok(ultimo.cabecalhos['retry-after']);
    // outro endereço (atrás do mesmo proxy) não fica bloqueado pelo primeiro
    assert.equal((await pedir('POST', '/api/pin/conferir', { naPorta: p, corpo: {}, cabecalhos: { ...de('203.0.113.2'), 'x-gestor-pin': PIN } })).status, 200);
  });
});

test('sem proxy confiável, X-Forwarded-For trocado a cada palpite não escapa do limite', async () => {
  await comApp({ GESTOR_PIN: PIN }, async (p) => {
    let ultimo;
    for (let i = 0; i < 10; i++) {
      ultimo = await pedir('POST', '/api/pin/conferir', { naPorta: p, corpo: { pin: 'chute' + i }, cabecalhos: { 'x-forwarded-for': '198.51.100.' + i } });
    }
    assert.equal(ultimo.status, 429);
  });
});

test('sem GESTOR_PIN: grava só do próprio computador (sem proxy, Host local) e só com JSON', async () => {
  await comApp({}, async (p) => {
    const ok = await pedir('PUT', '/api/alertas', { naPorta: p, corpo: [] });
    assert.equal(ok.status, 200);
    // túnel ou proxy na mesma máquina: chega com cabeçalho de proxy
    assert.equal((await pedir('PUT', '/api/alertas', { naPorta: p, corpo: [], cabecalhos: { 'x-forwarded-for': '203.0.113.5' } })).status, 403);
    assert.equal((await pedir('PUT', '/api/alertas', { naPorta: p, corpo: [], cabecalhos: { 'cf-connecting-ip': '203.0.113.5' } })).status, 403);
    // DNS rebinding / túnel com domínio público: Host que não é local
    assert.equal((await pedir('PUT', '/api/alertas', { naPorta: p, corpo: [], cabecalhos: { host: 'elo.exemplo.com' } })).status, 403);
    // outro site tentando gravar com text/plain (sem preflight): recusado
    assert.equal((await pedir('POST', '/api/nivel', { naPorta: p, bruto: '{"valor_m":5.5}', cabecalhos: { 'content-type': 'text/plain' } })).status, 415);
    // leitura continua liberada
    assert.equal((await pedir('GET', '/api/estado', { naPorta: p, cabecalhos: { host: 'elo.exemplo.com' } })).status, 200);
  });
});

test('depois do limite, nem o PIN certo passa naquele minuto (o teto vale antes de conferir)', async () => {
  // este teste fica por último: deixa 127.0.0.1 bloqueado no app principal
  for (let i = 0; i < 10; i++) await pedir('POST', '/api/pin/conferir', { corpo: { pin: 'x' + i } });
  assert.equal((await pedir('POST', '/api/pin/conferir', { corpo: {}, cabecalhos: { 'x-gestor-pin': PIN } })).status, 429);
});

test('problemaParaAbrir: fora do 127.0.0.1 exige GESTOR_PIN com pelo menos 8 caracteres', () => {
  assert.equal(problemaParaAbrir('127.0.0.1', {}), null);
  assert.equal(problemaParaAbrir('localhost', {}), null);
  assert.match(problemaParaAbrir('0.0.0.0', {}), /GESTOR_PIN/);
  assert.match(problemaParaAbrir('0.0.0.0', { GESTOR_PIN: '1234' }), /8 caracteres/);
  assert.equal(problemaParaAbrir('0.0.0.0', { GESTOR_PIN: PIN }), null);
});
