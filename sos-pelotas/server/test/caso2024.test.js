// Caso de apresentação da cheia de maio de 2024 (public/js/caso2024.js, aba Análise do gestor):
// os números que a tela mostra, recalculados aqui direto de public/dados/cenario.json, com o mesmo critério de risco.js.
// Têm de bater com AUDITORIA-CHEIA-2024.md (refeita a partir dos dados brutos por dados/auditar_cheia_2024.py).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const caixa = {};
vm.runInNewContext(fs.readFileSync(new URL('../../public/js/risco.js', import.meta.url), 'utf8'), caixa);
const { indice, nivelPara } = caixa.eloRiscoCalc;
const cen = JSON.parse(fs.readFileSync(new URL('../../public/dados/cenario.json', import.meta.url), 'utf8'));

function conta(nivel) {
  const i = indice(cen.niveis_m, nivel);
  const r = { alto: 0, dique: 0, alagaram: 0, naArea: 0, domTotal: 0, domNaArea: 0, area: new Set() };
  for (const b of cen.bairros) {
    const alto = (b.fora_dique[i] || 0) > 0, dique = !alto && (b.atras_dique[i] || 0) > 0, a24 = b.alagou_2024 || 0;
    if (alto) r.alto++;
    if (dique) r.dique++;
    if (alto || dique) r.area.add(b.code);
    if (a24 > 0) { r.alagaram++; r.domTotal += a24; if (alto || dique) { r.naArea++; r.domNaArea += a24; } }
  }
  r.pct = Math.round(r.domNaArea / r.domTotal * 1000) / 10;
  return r;
}

test('07/05/2024 (2,34 m): 36 bairros apontados, 27 dos 34 que alagaram, 86,5% dos domicílios alagados, 8 de 8 localidades do alerta', () => {
  const r = conta(2.34);
  assert.equal(r.alto + r.dique, 36);
  assert.equal(r.alagaram, 34);
  assert.equal(r.naArea, 27);
  assert.equal(r.domTotal, 9811);
  assert.equal(r.pct, 86.5);
  for (const c of ['LA.3.5', 'LA.3.2', 'LA.3.4', 'SG.1.1', 'SG.3.3', 'SG.3.2', 'CE.4.4', 'FR.6.2']) assert.ok(r.area.has(c), c);
});

test('27/05/2024 (pico, 3,12 m): 44 bairros apontados, 31 dos 34 que alagaram, 87,5% dos domicílios alagados', () => {
  const r = conta(3.12);
  assert.equal(r.alto + r.dique, 44);
  assert.equal(r.naArea, 31);
  assert.equal(r.pct, 87.5);
});

test('alerta do caso: o nível vem do dia escolhido e é identificado como medido em 2024, não como alerta da Defesa Civil', () => {
  const agora = Date.parse('2024-05-07T12:00:00-03:00');
  const a = { id: 'caso-2024', kind: 0, code: 'all', closed: false, until: '2024-06-30T23:59', fonteNivel: 'medido em 07/05/2024',
    versions: [{ level_m: 2.34, severity: 3, time: '2024-05-07T12:00' }] };
  const n = nivelPara('LA.3.4', { alertas: [a], agora });
  assert.equal(n.valor_m, 2.34);
  assert.equal(n.origem, 'caso');
  assert.equal(n.texto, 'medido em 07/05/2024');
});
