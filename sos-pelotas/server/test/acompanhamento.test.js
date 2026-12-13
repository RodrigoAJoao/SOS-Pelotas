// Guia até o local: eventos anônimos (métricas) e trajetos compartilhados (acompanhamento do gestor).
// O cidadão envia sem PIN; só o gestor lê, com PIN, e nada disso aparece no estado público nem tem CORS.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { criarApp } from '../server.js';

const PIN = 'senha-forte-123';
let dir, app, porta;

function pedir(metodo, caminho, { corpo, cabecalhos = {}, tipo = 'application/json' } = {}) {
  return new Promise((resolver, rejeitar) => {
    const dados = corpo === undefined ? null : JSON.stringify(corpo);
    const req = http.request({ host: '127.0.0.1', port: porta, method: metodo, path: caminho,
      headers: { ...(dados ? { 'Content-Type': tipo, 'Content-Length': Buffer.byteLength(dados) } : {}), ...cabecalhos } }, (res) => {
      const partes = [];
      res.on('data', (p) => partes.push(p));
      res.on('end', () => {
        const texto = Buffer.concat(partes).toString('utf8');
        let json = null;
        try { json = JSON.parse(texto); } catch { /* não é JSON */ }
        resolver({ status: res.statusCode, cabecalhos: res.headers, json, texto });
      });
    });
    req.on('error', rejeitar);
    if (dados) req.write(dados);
    req.end();
  });
}
const comPin = { 'x-gestor-pin': PIN };
const fontesFalsas = { status: () => ({}), aoVivo: async () => ({ furg: null, inmet: null }), iniciar: async () => {}, parar: () => {} };

before(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'elo-acomp-'));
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

test('eventos: o cidadão envia sem PIN (até como texto puro) e as métricas contam por número, bairro e guia', async () => {
  const em = new Date().toISOString();
  const r = await pedir('POST', '/api/eventos', { tipo: 'text/plain;charset=UTF-8', corpo: { dispositivo: 'aparelho-teste-1', eventos: [
    { tipo: 'contato', detalhe: '193', bairro: 'CE.1.1', em },
    { tipo: 'contato', detalhe: '193', bairro: 'CE.1.1', em },
    { tipo: 'contato', detalhe: 'whatsapp', bairro: 'TV.2.2', em },
    { tipo: 'rota_inicio', detalhe: 'Escola X', modo: 'pe', em },
    { tipo: 'rota_chegada', detalhe: 'Escola X', modo: 'pe', duracao_s: 600, em }] } });
  assert.equal(r.status, 200);
  assert.equal(r.json.gravados, 5);
  assert.equal(r.cabecalhos['access-control-allow-origin'], '*', 'o app instalado (outra origem) precisa conseguir enviar');
  assert.equal((await pedir('POST', '/api/eventos', { corpo: { dispositivo: 'x', eventos: [] } })).status, 400);
  assert.equal((await pedir('POST', '/api/eventos', { corpo: { dispositivo: 'x', eventos: Array(51).fill({ tipo: 'contato', detalhe: '193', em }) } })).status, 400);

  assert.equal((await pedir('GET', '/api/metricas?dias=1')).status, 401, 'métricas só com PIN');
  const m = await pedir('GET', '/api/metricas?dias=1', { cabecalhos: comPin });
  assert.equal(m.status, 200);
  assert.equal(m.cabecalhos['access-control-allow-origin'], undefined, 'leitura do gestor sem CORS');
  assert.equal(m.json.contatos.total, 3);
  assert.equal(m.json.contatos.por_numero['193'], 2);
  assert.equal(m.json.contatos.por_numero.whatsapp, 1);
  assert.deepEqual(m.json.contatos.por_bairro[0], { nome: 'CE.1.1', total: 2 });
  assert.equal(m.json.rotas.iniciadas, 1);
  assert.equal(m.json.rotas.chegadas, 1);
  assert.equal(m.json.rotas.taxa_chegada, 100);
  assert.equal(m.json.rotas.tempo_medio_min, 10);
  assert.equal(m.json.contatos.por_hora.length, 24);
});

test('trajeto: compartilhado sem PIN, lido só pelo gestor, fora do estado público; chegada fica marcada', async () => {
  const id = 'a1b2c3d4e5f60718';
  const corpo = { id, destino: { x: 600, y: 400, nome: 'Escola Y', tipo: 'Escola' }, modo: 'pe',
    pos: { x: 580, y: 380, precisao_m: 12 }, restante_m: 900, eta_min: 12, situacao: 'a_caminho', bairro: 'TV.2.2', iniciado_em: new Date().toISOString() };
  const r = await pedir('POST', '/api/trajeto', { corpo });
  assert.equal(r.status, 200);
  assert.equal(r.cabecalhos['access-control-allow-origin'], '*');
  assert.equal((await pedir('POST', '/api/trajeto', { corpo: { ...corpo, id: 'curto' } })).status, 400);
  assert.equal((await pedir('POST', '/api/trajeto', { corpo: { id } })).status, 400);
  // segunda posição: entra no rastro
  assert.equal((await pedir('POST', '/api/trajeto', { corpo: { ...corpo, pos: { x: 590, y: 390, precisao_m: 10 }, restante_m: 400 } })).status, 200);

  assert.equal((await pedir('GET', '/api/trajetos')).status, 401, 'posições só com PIN');
  const l = await pedir('GET', '/api/trajetos', { cabecalhos: comPin });
  assert.equal(l.status, 200);
  assert.equal(l.cabecalhos['access-control-allow-origin'], undefined);
  assert.equal(l.json.trajetos.length, 1);
  const t = l.json.trajetos[0];
  assert.equal(t.codigo, 'A1B2');
  assert.equal(t.restante_m, 400);
  assert.equal(t.rastro.length, 2);
  assert.equal(t.destino.nome, 'Escola Y');

  const pub = await pedir('GET', '/api/estado');
  assert.equal(pub.status, 200);
  assert.ok(!pub.texto.includes('rastro') && !pub.texto.includes(id) && !pub.texto.includes('aparelho-teste-1'), 'nada de trajeto nem aparelho no estado público');

  assert.equal((await pedir('POST', '/api/trajeto', { corpo: { ...corpo, situacao: 'chegou', restante_m: 10 } })).status, 200);
  const c = await pedir('GET', '/api/trajetos', { cabecalhos: comPin });
  assert.equal(c.json.trajetos[0].situacao, 'chegou');
  assert.ok(c.json.trajetos[0].chegou_em);

  // depois da chegada, parar e envios atrasados não mudam o "Chegou" (o registro some sozinho em 1 min)
  assert.equal((await pedir('POST', '/api/trajeto/parar', { corpo: { id } })).status, 200);
  assert.equal((await pedir('POST', '/api/trajeto', { corpo })).status, 200);
  const d = await pedir('GET', '/api/trajetos', { cabecalhos: comPin });
  assert.equal(d.json.trajetos.length, 1);
  assert.equal(d.json.trajetos[0].situacao, 'chegou');
});

test('trajeto: cidadão encerra o guia -> fica "encerrado" para o gestor ver, e não reabre', async () => {
  const id = 'b1b2c3d4e5f60718';
  const corpo = { id, destino: { x: 600, y: 400, nome: 'Escola Z', tipo: 'Escola' }, modo: 'carro',
    pos: { x: 580, y: 380, precisao_m: 12 }, restante_m: 900, eta_min: 4, situacao: 'a_caminho', iniciado_em: new Date().toISOString() };
  assert.equal((await pedir('POST', '/api/trajeto', { corpo })).status, 200);
  assert.equal((await pedir('POST', '/api/trajeto/parar', { corpo: { id } })).status, 200);
  const doId = async () => (await pedir('GET', '/api/trajetos', { cabecalhos: comPin })).json.trajetos.find((t) => t.codigo === 'B1B2');
  const t = await doId();
  assert.equal(t.situacao, 'encerrado');
  assert.ok(t.encerrado_em);
  // posição enviada atrasada (sem internet na hora) não volta para "a caminho"
  assert.equal((await pedir('POST', '/api/trajeto', { corpo: { ...corpo, pos: { x: 590, y: 390, precisao_m: 9 } } })).status, 200);
  assert.equal((await doId()).situacao, 'encerrado');
  // parar um trajeto que não existe não cria nada
  assert.equal((await pedir('POST', '/api/trajeto/parar', { corpo: { id: 'c9b2c3d4e5f60718' } })).status, 200);
  assert.equal((await pedir('GET', '/api/trajetos', { cabecalhos: comPin })).json.trajetos.some((x) => x.codigo === 'C9B2'), false);
});
