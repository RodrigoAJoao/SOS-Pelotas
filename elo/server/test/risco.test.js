import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// public/js/risco.js roda no navegador; sem document, ele só expõe o cálculo em eloRiscoCalc.
const codigo = fs.readFileSync(new URL('../../public/js/risco.js', import.meta.url), 'utf8');
const caixa = {};
vm.runInNewContext(codigo, caixa);
const { nivelPara, leituraAntiga, semHistorico, classe, registrosPorBairro, indice, vendavalPara, modoMapa } = caixa.eloRiscoCalc;

const AGORA = Date.parse('2026-12-13T04:00:00-03:00');
const alerta = (id, o) => ({ id, kind: 0, code: 'all', until: '2026-12-14T03:00', versions: [{ severity: 3, time: '13/12/2026, 03:34', ...o }] });
const niveis = [1, 1.5, 2, 2.5, 3];
const LIDO = '2026-12-13T06:50:00.000Z'; // 03:50 em Pelotas: 10 minutos antes de AGORA

test('nível em vigor: alerta com nível > pico do alerta > maior das 24 h da FURG > leitura de agora', () => {
  const aoVivo = { furg: { status: 'ok', valor_cm: 15, data_hora_local: '2026-12-13T03:30:00', lido_em: LIDO, maximo_24h: { valor_cm: 26.8, medido_em: '2026-12-12T15:00:00' } } };
  assert.deepEqual({ ...nivelPara('LA.3.4', { alertas: [alerta(4, { level_m: 2.8 })], aoVivo, agora: AGORA }) },
    { valor_m: 2.8, origem: 'alerta', alerta_id: 4, quando: '13/12/2026, 03:34' });
  assert.equal(nivelPara('LA.3.4', { alertas: [alerta(5, {})], picos: { 5: { valor_cm: 131, medido_em: '2026-12-13T03:00:00' } }, aoVivo, agora: AGORA }).origem, 'furg_pico');
  assert.equal(nivelPara('LA.3.4', { alertas: [], aoVivo, agora: AGORA }).valor_m, 0.27);
  assert.equal(nivelPara('LA.3.4', { alertas: [], aoVivo: { furg: { status: 'ok', valor_cm: 15, lido_em: LIDO } }, agora: AGORA }).origem, 'furg');
  assert.equal(nivelPara('LA.3.4', { alertas: [], aoVivo: { furg: { status: 'parada', valor_cm: 15, lido_em: LIDO } }, agora: AGORA }), null);
});

test('nível em vigor: só alerta de inundação, vigente e que cobre o bairro', () => {
  const aoVivo = { furg: { status: 'ok', valor_cm: 20, lido_em: LIDO } };
  const vendaval = { ...alerta(6, { level_m: 3 }), kind: 1 };
  const encerrado = { ...alerta(7, { level_m: 3 }), closed: '13/12/2026, 03:00' };
  const vencido = { ...alerta(8, { level_m: 3 }), until: '2026-12-12T10:00' };
  const outraRegiao = { ...alerta(9, { level_m: 3 }), code: 'SG' };
  for (const a of [vendaval, encerrado, vencido, outraRegiao]) {
    assert.equal(nivelPara('LA.3.4', { alertas: [a], aoVivo, agora: AGORA }).origem, 'furg', `alerta ${a.id}`);
  }
  assert.equal(nivelPara('SG.3.3', { alertas: [outraRegiao], aoVivo, agora: AGORA }).origem, 'alerta');
  // dois alertas: vale o maior nível
  assert.equal(nivelPara('SG.3.3', { alertas: [alerta(10, { level_m: 2 }), outraRegiao], agora: AGORA }).valor_m, 3);
});

test('leitura velha da FURG não vale como nível de agora (celular semanas sem conexão)', () => {
  const velha = { furg: { status: 'ok', valor_cm: 15, lido_em: '2026-11-20T12:00:00.000Z', maximo_24h: { valor_cm: 26.8, medido_em: '2026-11-20T08:00:00' } } };
  assert.equal(nivelPara('LA.3.4', { alertas: [], aoVivo: velha, agora: AGORA }), null);
  assert.equal(leituraAntiga(velha, AGORA), Date.parse('2026-11-20T12:00:00.000Z'));
  // sem lido_em não dá para saber a idade: não vale como agora
  assert.equal(nivelPara('LA.3.4', { alertas: [], aoVivo: { furg: { status: 'ok', valor_cm: 15 } }, agora: AGORA }), null);
  // até 6 horas ainda vale
  const seisHoras = { furg: { status: 'ok', valor_cm: 15, lido_em: new Date(AGORA - 6 * 3600000).toISOString() } };
  assert.equal(nivelPara('LA.3.4', { alertas: [], aoVivo: seisHoras, agora: AGORA }).origem, 'furg');
  assert.equal(leituraAntiga(seisHoras, AGORA), null);
  // o nível previsto no alerta não depende da FURG
  assert.equal(nivelPara('LA.3.4', { alertas: [alerta(4, { level_m: 2.8 })], aoVivo: velha, agora: AGORA }).origem, 'alerta');
});

test('sem histórico: nem na cheia de 2024, nem nos registros', () => {
  const regs = new Map([['FR.1', 2]]);
  assert.equal(semHistorico({ code: 'LB.1', alagou_2024: 0 }, regs), true);
  assert.equal(semHistorico({ code: 'LB.1', alagou_2024: 12 }, regs), false);
  assert.equal(semHistorico({ code: 'FR.1' }, regs), false);
});

test('classe do bairro: terreno fora do dique > atrás do dique > histórico > sem histórico', () => {
  const regs = registrosPorBairro({ eventos: [{ zonas: ['CE.1.1', 'CE.1.1'] }, { zonas: ['CE.1.1'], regioes: ['FR'] }] });
  assert.equal(regs.get('CE.1.1'), 2); // um evento conta uma vez por bairro; a região inteira não conta
  const valverde = { code: 'LA.3.4', fora_dique: [0, 10, 40, 80, 90], atras_dique: [0, 0, 0, 0, 0], alagou_2024: 70 };
  const fatima = { code: 'SG.3.3', fora_dique: [0, 0, 0, 0, 0], atras_dique: [0, 0, 200, 400, 500], alagou_2024: 0 };
  const centro = { code: 'CE.1.1', fora_dique: [0, 0, 0, 0, 0], atras_dique: [0, 0, 0, 0, 0], alagou_2024: 0 };
  const alto = { code: 'TV.9.9', fora_dique: [0, 0, 0, 0, 0], atras_dique: [0, 0, 0, 0, 0], alagou_2024: 0 };
  assert.equal(classe(valverde, 2.8, niveis, regs), 'alto');
  assert.equal(classe(fatima, 2.8, niveis, regs), 'dique');
  assert.equal(classe(valverde, 0.27, niveis, regs), 'hist'); // canal baixo: só o histórico
  assert.equal(classe(fatima, 0.27, niveis, regs), 'nada');
  assert.equal(classe(centro, 2.8, niveis, regs), 'hist');
  assert.equal(classe(alto, 2.8, niveis, regs), 'nada');
  assert.equal(classe(valverde, null, niveis, regs), 'hist'); // sem nível: só o histórico
  assert.equal(indice(niveis, 0.9), -1);
  assert.equal(indice(niveis, 2.8), 4);
});

test('vendaval no mapa: o aviso mais grave que cobre o bairro; o modo segue o alerta mais recente ou a escolha', () => {
  const v = (id, sev, o = {}) => ({ ...alerta(id, { severity: sev }), kind: 1, ...o });
  const cheia = alerta(4, { level_m: 2.8 });
  assert.equal(vendavalPara('LA.3.4', { alertas: [cheia], agora: AGORA }), null);
  assert.equal(vendavalPara('LA.3.4', { alertas: [v(5, 2), v(6, 1)], agora: AGORA }).alerta.id, 5);
  assert.equal(vendavalPara('LA.3.4', { alertas: [v(5, 2), v(6, 2)], agora: AGORA }).alerta.id, 6);
  assert.equal(vendavalPara('LA.3.4', { alertas: [v(5, 3, { code: 'SG' })], agora: AGORA }), null);
  assert.equal(vendavalPara('LA.3.4', { alertas: [v(5, 3, { closed: '13/12/2026, 03:00' })], agora: AGORA }), null);
  assert.equal(modoMapa([cheia], AGORA), 'cheia');
  assert.equal(modoMapa([v(5, 2)], AGORA), 'vendaval');
  assert.equal(modoMapa([cheia, v(5, 2)], AGORA), 'vendaval');
  assert.equal(modoMapa([cheia, v(3, 2)], AGORA), 'cheia');
  assert.equal(modoMapa([cheia, v(5, 2)], AGORA, 'cheia'), 'cheia');
});
