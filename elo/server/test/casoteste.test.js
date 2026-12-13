import test from 'node:test';
import assert from 'node:assert/strict';
import { rodarCasoTeste, basesDaEpoca, nivelDeHoje, DIAS_CHEIA_2024 } from '../casoteste.js';

// Níveis de 2,0 a 3,5 m; o caso usa o mais próximo do nível do dia (3,12 -> 3,0; 2,34 -> 2,5).
const cenario = {
  niveis_m: [2, 2.5, 3, 3.5],
  bairros: [
    // baixo, fora do dique, alagou: acerto
    { code: 'LA.3.4', nome: 'Valverde', macro: 'Laranjal', fora_dique: [10, 40, 80, 90], atras_dique: [0, 0, 0, 0], alagou_2024: 70 },
    // baixo, atrás do dique, não alagou: sobra
    { code: 'SG.3.3', nome: 'Fátima', macro: 'São Gonçalo', fora_dique: [0, 0, 0, 0], atras_dique: [0, 200, 400, 500], alagou_2024: 0 },
    // terreno alto, alagou por outro curso d'água: falta na época, acerto com os dados atuais
    { code: 'TV.1.1', nome: 'Vila Peres', macro: 'Três Vendas', fora_dique: [0, 0, 0, 0], atras_dique: [0, 0, 0, 0], alagou_2024: 30 },
    // alto, não alagou: fora de tudo
    { code: 'CE.1.1', nome: 'Centro Alto', macro: 'Centro', fora_dique: [0, 0, 0, 0], atras_dique: [0, 0, 0, 0], alagou_2024: 0 },
  ],
};
const historico = {
  desde: '2024-01-01',
  eventos: [
    { tipo: 'cheia', inicio: '2024-05-07', fim: '2024-06-10', zonas: ['LA.3.4', 'TV.1.1'], regioes: [] },
    { tipo: 'chuva', inicio: '2024-03-01', fim: '2024-03-01', zonas: ['CE.1.1'], regioes: [] },
  ],
};

test('dados da época: nada do que alagou em 2024 entra; o que veio antes da cheia fica', () => {
  const b = basesDaEpoca(cenario, historico);
  assert.ok(b.cenario.bairros.every((x) => x.alagou_2024 === 0));
  assert.deepEqual(b.historico.eventos.map((e) => e.tipo), ['chuva']);
  assert.equal(cenario.bairros[0].alagou_2024, 70); // não muda a tabela original
});

test('caso de teste no pico de 2024: só terreno e dique; comparação com o que alagou', () => {
  const r = rodarCasoTeste({ data: '2024-05-27', cenario, historico });
  assert.equal(r.caso.nivel_m, 3.12);
  assert.equal(r.analise.nivel.nivel_cenario_m, 3);
  assert.deepEqual(r.analise.codigos.sort(), ['LA.3.4', 'SG.3.3']);
  const c = r.comparacao;
  assert.deepEqual(c.por_bairro, { 'LA.3.4': 'acerto', 'SG.3.3': 'sobra', 'TV.1.1': 'falta' });
  assert.deepEqual(c.bairros, { na_lista: 2, alagaram: 2, acertos: 1, sobras: 1, faltas: 1 });
  assert.deepEqual(c.domicilios, { alagados: 100, alagados_na_lista: 70, pct_alagados_na_lista: 70 });
  assert.deepEqual(c.sobras_dique, { fora: 0, atras: 400 });
  assert.deepEqual(c.faltas.map((f) => f.nome), ['Vila Peres']);
  assert.deepEqual(c.tabela.map((t) => [t.code, t.categoria, t.fora_dique, t.atras_dique, t.alagou_2024]), [
    ['LA.3.4', 'acerto', 80, 0, 70], ['SG.3.3', 'sobra', 0, 400, 0], ['TV.1.1', 'falta', 0, 0, 30],
  ]);
  assert.equal(c.alerta_prefeitura.no_mapa, 8);
  assert.equal(c.alerta_prefeitura.na_lista, 2); // Valverde e Fátima estão no mapa de teste e na lista
  // o histórico de 2024 não entra: Vila Peres alagou, mas fica fora da área de risco
  assert.ok(!r.analise.codigos.includes('TV.1.1'));
});

// série da FURG (já sem repetições de sensor parado), em hora local
const serie = [
  { data_hora_local: '2026-12-11T20:00:00', valor_cm: 47.2 }, // mais de 24 h antes: não conta
  { data_hora_local: '2026-12-12T15:00:00', valor_cm: 26.8 },
  { data_hora_local: '2026-12-12T22:00:00', valor_cm: 17.6 },
  { data_hora_local: '2026-12-13T00:30:00', valor_cm: 15 },
];

test('nível de hoje: o maior medido nas últimas 24 horas; sem série, a leitura de agora se não estiver parada', () => {
  assert.deepEqual(nivelDeHoje(serie, null, '2026-12-13T04:00:00'),
    { valor_cm: 26.8, medido_em: '2026-12-12T15:00:00', como: 'maior nível medido nas últimas 24 horas' });
  assert.equal(nivelDeHoje([], { furg: { status: 'ok', valor_cm: 12, data_hora_local: '2026-12-13T03:00:00' } }, '2026-12-13T04:00:00').como, 'leitura de agora');
  assert.equal(nivelDeHoje([], { furg: { status: 'parada', valor_cm: 15 } }, '2026-12-13T04:00:00'), null);
  assert.equal(nivelDeHoje(serie, null, '2026-12-15T04:00:00'), null);
});

test('caso de teste hoje: canal baixo, nenhuma área de risco e nada a comparar', () => {
  const r = rodarCasoTeste({ data: 'hoje', cenario, historico, serie, agoraLocal: '2026-12-13T04:00:00',
    aoVivo: { furg: { status: 'parada', parada_desde: '2026-12-13T00:30:00' } } });
  assert.equal(r.caso.id, 'hoje');
  assert.equal(r.caso.nivel_m, 0.27);
  assert.equal(r.caso.medido_em, '12/12/2026 15:00');
  assert.equal(r.caso.parada_desde, '13/12/2026 00:30');
  assert.equal(r.analise.criterio, 'nivel_abaixo_do_terreno');
  assert.deepEqual(r.analise.codigos, []);
  assert.equal(r.analise.minimo_cenario_m, 2);
  assert.equal(r.comparacao, null);
  // o mesmo cálculo com o nível do pico de 2024 aponta a área
  const pico = rodarCasoTeste({ data: '2024-05-27', cenario, historico });
  assert.ok(pico.analise.codigos.length > 0);
});

test('caso de teste hoje sem leitura válida: sem nível e sem área', () => {
  const r = rodarCasoTeste({ data: 'hoje', cenario, historico, serie: [], agoraLocal: '2026-12-13T04:00:00' });
  assert.equal(r.caso.nivel_m, null);
  assert.equal(r.analise.nivel, null);
  assert.deepEqual(r.analise.codigos, []);
});

test('caso de teste: dia inválido e sem tabela', () => {
  assert.equal(DIAS_CHEIA_2024.length, 4);
  assert.throws(() => rodarCasoTeste({ data: '2024-05-08', cenario, historico }));
  assert.throws(() => rodarCasoTeste({ data: '2024-05-27', cenario: { bairros: [] }, historico }));
});
