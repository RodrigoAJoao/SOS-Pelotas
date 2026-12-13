import test from 'node:test';
import assert from 'node:assert/strict';
import { analisarImpacto, fatosDoImpacto, textoModeloImpacto, analisePublica, cobre, motivoDaRegiao, inicioDoAlerta, picoDesde } from '../impacto.js';
import { conferir } from '../ia.js';

const niveis = [1, 1.5, 2, 2.5, 3];
const cenario = {
  niveis_m: niveis,
  bairros: [
    { code: 'SG.1.1', nome: 'Baixo Alagado', macro: 'São Gonçalo', fora_dique: [0, 10, 40, 80, 120], atras_dique: [0, 0, 0, 0, 0], alagou_2024: 90 },
    { code: 'SG.1.2', nome: 'Atrás do Dique', macro: 'São Gonçalo', fora_dique: [0, 0, 0, 0, 0], atras_dique: [0, 0, 300, 600, 900], alagou_2024: 0 },
    { code: 'CE.1.1', nome: 'Centro Alto', macro: 'Centro', fora_dique: [0, 0, 0, 0, 0], atras_dique: [0, 0, 0, 0, 0], alagou_2024: 0 },
    // alagou em 2024 com o terreno acima de todos os níveis (como Vila Peres, ~19 m)
    { code: 'TV.1.1', nome: 'Alto que Alagou', macro: 'Três Vendas', fora_dique: [0, 0, 0, 0, 0], atras_dique: [0, 0, 0, 0, 0], alagou_2024: 50 },
  ],
  equipamentos: [],
};
const historico = {
  desde: '2024-01-01',
  eventos: [
    { tipo: 'cheia', inicio: '2024-05-07', zonas: ['SG.1.1', 'TV.1.1'], regioes: [] },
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

test('inundação com nível do alerta: terreno até o nível ou alagou em 2024; quem já alagou vem primeiro', () => {
  const a = analisarImpacto({ alerta: alerta(0, { level_m: 2.5 }), cenario, historico });
  assert.equal(a.criterio, 'terreno_e_historico');
  assert.equal(a.nivel.origem, 'alerta');
  // 80 < 600, mas SG.1.1 já alagou; TV.1.1 alagou em 2024 com o terreno acima do nível e não pode sumir
  assert.deepEqual(a.regioes.map((r) => r.code), ['SG.1.1', 'TV.1.1', 'SG.1.2']);
  assert.deepEqual(a.codigos, ['SG.1.1', 'TV.1.1', 'SG.1.2']);
  assert.equal(a.domicilios_ate_nivel, 680);
  assert.equal(a.regioes[0].registros, 1);
  assert.equal(motivoDaRegiao(a.regioes[1], a), '50 domicílios alagaram na cheia de 2024; nenhum domicílio com terreno até 2,5 m');
});

test('inundação sem nível no alerta usa a FURG; abaixo do terreno lista só quem alagou em 2024', () => {
  const a = analisarImpacto({ alerta: alerta(0), cenario, historico, aoVivo: furg(15) });
  assert.equal(a.nivel.origem, 'furg');
  assert.equal(a.nivel.valor_m, 0.15);
  assert.equal(a.criterio, 'nivel_abaixo_do_terreno');
  assert.deepEqual(a.regioes.map((r) => r.code), ['SG.1.1', 'TV.1.1']);
});

test('inundação sem nível nenhum: lista pelo histórico de cheia', () => {
  const a = analisarImpacto({ alerta: alerta(0), cenario, historico, aoVivo: null });
  assert.equal(a.criterio, 'historico');
  assert.deepEqual(a.regioes.map((r) => r.code), ['SG.1.1', 'TV.1.1']);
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

const vendaval = {
  largura_m: 500, comprimento_km: 16.78, domicilios: 12631, por_zona: { 'SG.1.1': 40, 'CE.1.1': 7 },
  prefeitura: { edificacoes_no_corredor: 13125, edificacoes_com_danos: 3905 },
  relato: { atendimentos: 1000, telhas_por_casa: 15, kg_por_telha: 30 },
};
const comTotais = { ...cenario, bairros: cenario.bairros.map((b, i) => ({ ...b, domicilios_total: [500, 900, 0, 300][i] })) };

test('vendaval: a área toda entra, bairros com mais domicílios primeiro; 06/08 como referência', () => {
  const a = analisarImpacto({ alerta: alerta(1), cenario: comTotais, historico, vendaval });
  assert.equal(a.criterio, 'vendaval_area_toda');
  assert.deepEqual(a.regioes.map((r) => r.code), ['SG.1.2', 'SG.1.1', 'TV.1.1']); // Centro Alto tem 0 domicílios
  assert.equal(a.domicilios_na_area, 1700);
  assert.equal(a.regioes[1].corredor_2026, 40);
  assert.equal(a.vendaval_ref.telhas, 15000);
  assert.equal(a.vendaval_ref.toneladas, 450);
  assert.match(motivoDaRegiao(a.regioes[1], a), /500 domicílios no bairro; 40 deles ficavam no corredor do vendaval de 06\/08\/2026/);
  const fatos = fatosDoImpacto(a);
  const m = textoModeloImpacto(a);
  assert.equal(conferir(m.texto, m.sugestoes, fatos).ok, true, m.texto);
  assert.equal(conferir('No vendaval de 06/08/2026 a prefeitura contou 3905 edificações com danos; seriam 450 toneladas de telhas.', [], fatos).ok, true);
  assert.equal(conferir('O vendaval vai passar por 3 bairros com 2000 casas.', [], fatos).ok, false);
  // só um bairro no alerta: a lista fica nele
  const b = analisarImpacto({ alerta: { ...alerta(1), code: 'SG.1.1' }, cenario: comTotais, historico, vendaval });
  assert.deepEqual(b.codigos, ['SG.1.1']);
  // sem o arquivo do corredor: a análise sai sem a referência
  assert.equal(analisarImpacto({ alerta: alerta(1), cenario: comTotais, historico }).vendaval_ref, undefined);
});

test('fatos e texto do sistema passam na conferência; prévia pública tem motivo', () => {
  const pico = { valor_cm: 212, medido_em: '2026-12-13T01:00:00', desde: '2026-12-13T00:10' };
  for (const [al, pk] of [[alerta(0, { level_m: 2.5 }), null], [alerta(0), null], [alerta(0), pico], [alerta(2), null], [alerta(1), null]]) {
    const a = analisarImpacto({ alerta: al, cenario: comTotais, historico, aoVivo: furg(15), pico: pk, vendaval });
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

test('início do alerta: formato do painel e ISO', () => {
  assert.equal(inicioDoAlerta({ versions: [{ time: '13/12/2026, 03:17' }] }), '2026-12-13T03:17');
  assert.equal(inicioDoAlerta({ versions: [{ time: '2026-12-13T03:17' }, { time: '14/12/2026, 08:00' }] }), '2026-12-13T03:17');
  assert.equal(inicioDoAlerta({ versions: [{ time: '13/12 03:00' }] }), null); // sem ano: não arrisca
  assert.equal(inicioDoAlerta({}), null);
});

test('pico provisório: maior leitura desde o início do alerta; a de até 1 h antes conta; nunca diminui', () => {
  const serie = [['20:00', 50], ['21:00', 30], ['21:30', 34], ['22:00', 31]].map(([h, v]) => ({ data_hora_local: `2026-12-12T${h}:00`, valor_cm: v }));
  // 20:00 (50 cm) é de antes do alerta e fica de fora; 21:00 é de 10 min antes e entra
  assert.deepEqual(picoDesde(serie, '2026-12-12T21:10'), { valor_cm: 34, medido_em: '2026-12-12T21:30:00', desde: '2026-12-12T21:10' });
  assert.deepEqual(picoDesde(serie, '2026-12-12T22:10'), { valor_cm: 31, medido_em: '2026-12-12T22:00:00', desde: '2026-12-12T22:10' });
  assert.equal(picoDesde(serie, '2026-12-12T23:30'), null); // última leitura de 1h30 antes: não conta
  // o pico guardado vale mesmo depois de sair da janela de 5 dias
  const guardado = { valor_cm: 80, medido_em: '2026-12-05T10:00:00', desde: '2026-12-05T09:00' };
  assert.deepEqual(picoDesde(serie, '2026-12-05T09:00', guardado), guardado);
  // pico guardado de outro alerta (início diferente) não vale
  assert.equal(picoDesde(serie, '2026-12-12T21:10', { ...guardado, desde: 'outro' }).valor_cm, 34);
});

test('inundação: nível do alerta > pico provisório > leitura de agora; leitura parada nunca entra', () => {
  const pico = { valor_cm: 251, medido_em: '2026-12-13T01:00:00', desde: '2026-12-13T00:10' };
  const a = analisarImpacto({ alerta: alerta(0), cenario, historico, aoVivo: furg(15), pico });
  assert.equal(a.nivel.origem, 'furg_pico');
  assert.equal(a.nivel.valor_m, 2.51);
  assert.equal(a.nivel.nivel_cenario_m, 2.5);
  assert.equal(a.nivel.medido_em, '13/12/2026 01:00');
  assert.match(a.nivel.rotulo, /Pico provisório.*o pico real pode ser maior/);
  assert.deepEqual(a.codigos, ['SG.1.1', 'TV.1.1', 'SG.1.2']);
  const p = analisePublica(a);
  assert.deepEqual(p.nivel, { valor_m: 2.51, valor_cm: 251, origem: 'furg_pico', medido_em: '13/12/2026 01:00', desde: '13/12/2026 00:10', nivel_cenario_m: 2.5 });
  // a Defesa Civil sempre ganha
  assert.equal(analisarImpacto({ alerta: alerta(0, { level_m: 1.5 }), cenario, historico, pico }).nivel.origem, 'alerta');
  // sensor parado e sem pico: nada de leitura, só o histórico
  const parada = { furg: { status: 'parada', valor_cm: 15, data_hora_local: '2026-12-13T03:00:00', parada_desde: '2026-12-13T00:30:00' } };
  const h = analisarImpacto({ alerta: alerta(0), cenario, historico, aoVivo: parada });
  assert.equal(h.criterio, 'historico');
  const fatos = fatosDoImpacto(h, parada);
  assert.equal(fatos.find((f) => f.chave === 'furg_situacao').valor, 'parada desde 13/12/2026 00:30');
  assert.ok(!fatos.some((f) => f.chave === 'furg_nivel'));
});
