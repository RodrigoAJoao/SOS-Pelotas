import test from 'node:test';
import assert from 'node:assert/strict';
import { analisarImpacto, fatosDoImpacto, textoModeloImpacto, analisePublica, cobre } from '../impacto.js';
import { conferir } from '../ia.js';

const niveis = [1, 1.5, 2, 2.5, 3];
const cenario = {
  niveis_m: niveis,
  bairros: [
    { code: 'SG.1.1', nome: 'Baixo Alagado', macro: 'São Gonçalo', fora_dique: [0, 10, 40, 80, 120], atras_dique: [0, 0, 0, 0, 0], alagou_2024: 90 },
    { code: 'SG.1.2', nome: 'Atrás do Dique', macro: 'São Gonçalo', fora_dique: [0, 0, 0, 0, 0], atras_dique: [0, 0, 300, 600, 900], alagou_2024: 0 },
    { code: 'CE.1.1', nome: 'Centro Alto', macro: 'Centro', fora_dique: [0, 0, 0, 0, 0], atras_dique: [0, 0, 0, 0, 0], alagou_2024: 0 },
  ],
  equipamentos: [],
};
const historico = {
  desde: '2024-01-01',
  eventos: [
    { tipo: 'cheia', inicio: '2024-05-07', zonas: ['SG.1.1'], regioes: [] },
    { tipo: 'chuva', inicio: '2025-08-22', zonas: ['CE.1.1'], regioes: ['LA'], chuva: '80 mm' },
    { tipo: 'chuva', inicio: '2025-12-09', zonas: ['CE.1.1'], regioes: [], chuva: '120 mm em 24 horas' },
  ],
};
const alerta = (kind, extra = {}) => ({ id: 1, kind, code: 'all', until: '2026-12-14T10:00', versions: [{ severity: 2, time: 't1', ...extra }] });
const furg = (cm) => ({ furg: { status: 'ok', valor_cm: cm, data_hora_local: '2026-12-13T01:30:00' } });

test('cobre: município, região e bairro', () => {
  assert.equal(cobre('all', 'SG.1.1'), true);
  assert.equal(cobre('SG', 'SG.1.1'), true);
  assert.equal(cobre('SG', 'SGX.1'), false);
  assert.equal(cobre('SG.1.1', 'SG.1.1'), true);
  assert.equal(cobre('SG.1.1', 'SG.1.2'), false);
});

test('inundação com nível do alerta: só bairros com terreno até o nível; quem já alagou vem primeiro', () => {
  const a = analisarImpacto({ alerta: alerta(0, { level_m: 2.5 }), cenario, historico });
  assert.equal(a.criterio, 'terreno_e_historico');
  assert.equal(a.nivel.origem, 'alerta');
  assert.deepEqual(a.regioes.map((r) => r.code), ['SG.1.1', 'SG.1.2']); // 80 < 600, mas SG.1.1 já alagou
  assert.deepEqual(a.codigos, ['SG.1.1', 'SG.1.2']);
  assert.equal(a.domicilios_ate_nivel, 680);
  assert.equal(a.regioes[0].registros, 1);
});

test('inundação sem nível no alerta usa a FURG; abaixo do terreno não lista bairros', () => {
  const a = analisarImpacto({ alerta: alerta(0), cenario, historico, aoVivo: furg(15) });
  assert.equal(a.nivel.origem, 'furg');
  assert.equal(a.nivel.valor_m, 0.15);
  assert.equal(a.criterio, 'nivel_abaixo_do_terreno');
  assert.equal(a.regioes.length, 0);
});

test('inundação sem nível nenhum: lista pelo histórico de cheia', () => {
  const a = analisarImpacto({ alerta: alerta(0), cenario, historico, aoVivo: null });
  assert.equal(a.criterio, 'historico');
  assert.deepEqual(a.regioes.map((r) => r.code), ['SG.1.1']);
});

test('área do alerta limita a lista', () => {
  const a = analisarImpacto({ alerta: { ...alerta(0, { level_m: 3 }), code: 'CE' }, cenario, historico });
  assert.equal(a.regioes.length, 0);
});

test('chuva intensa: bairros e regiões com alagamento por chuva, por número de registros', () => {
  const a = analisarImpacto({ alerta: alerta(2), cenario, historico });
  assert.equal(a.criterio, 'historico_chuva');
  assert.equal(a.regioes[0].code, 'CE.1.1');
  assert.equal(a.regioes[0].registros, 2);
  assert.equal(a.regioes[0].ultimo_registro, '09/12/2025');
  assert.equal(a.regioes[1].tipo, 'regiao');
});

test('vendaval: sem histórico por bairro, sem regiões', () => {
  const a = analisarImpacto({ alerta: alerta(1), cenario, historico });
  assert.equal(a.criterio, 'sem_historico');
  assert.equal(a.regioes.length, 0);
});

test('fatos e texto do sistema passam na conferência; prévia pública tem motivo', () => {
  for (const al of [alerta(0, { level_m: 2.5 }), alerta(0), alerta(2), alerta(1)]) {
    const a = analisarImpacto({ alerta: al, cenario, historico, aoVivo: furg(15) });
    const fatos = fatosDoImpacto(a, { ...furg(15), inmet: { status: 'ok', avisos: [] } });
    const m = textoModeloImpacto(a);
    assert.equal(conferir(m.texto, m.sugestoes, fatos).ok, true, a.criterio);
    const p = analisePublica(a);
    assert.ok(p.regioes.every((r) => typeof r.motivo === 'string'));
  }
  const a = analisarImpacto({ alerta: alerta(0, { level_m: 2.5 }), cenario, historico });
  const fatos = fatosDoImpacto(a);
  assert.equal(conferir('Baixo Alagado tem 80 domicílios com terreno até 2,5 m.', [], fatos).ok, true);
  assert.equal(conferir('Baixo Alagado tem 81 domicílios.', [], fatos).ok, false);
  assert.equal(conferir('O Centro Alto está seguro.', [], fatos).ok, false);
});
