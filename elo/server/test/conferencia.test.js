import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { conferir, textoModelo, montarFatos, fatosDoCenario, lerNumero, lerRespostaIA, gerarResumo } from '../ia.js';

const fixture = (nome) => JSON.parse(readFileSync(new URL(`../../data/fixtures/${nome}`, import.meta.url), 'utf8'));

const FATOS = [
  { chave: 'nivel_publicado', rotulo: 'Nível observado publicado pelo gestor, Canal São Gonçalo', valor: 3.1, unidade: 'm' },
  { chave: 'furg_nivel', rotulo: 'Nível na estação Pelotas da FURG/CIEX, referência Imbituba', valor: 11.9, unidade: 'cm' },
  { chave: 'inmet_avisos_qtd', rotulo: 'Avisos do INMET vigentes ou futuros para Pelotas', valor: 2, unidade: '' },
  { chave: 'inmet_aviso_1', rotulo: 'Aviso do INMET: Tempestade, severidade Perigo', valor: 'de 13/12/2026 00:01 até 13/12/2026 23:59', unidade: '' },
  { chave: 'inmet_aviso_2', rotulo: 'Aviso do INMET: Tempestade, severidade Perigo', valor: 'de 14/12/2026 00:00 até 14/12/2026 12:00', unidade: '' },
  { chave: 'abrigos_qtd', rotulo: 'Abrigos cadastrados pelo gestor', valor: 4, unidade: '' },
  { chave: 'cenario_domicilios_fora_dique', rotulo: 'Domicílios com terreno até 3,1 m, fora do dique', valor: 1234, unidade: 'domicílios' },
  { chave: 'dcrs_DCRS-00039_chuva_h024', rotulo: 'Chuva acumulada em 24 h, Pelotas - Colônia Z3 (Defesa Civil RS)', valor: 87.2, unidade: 'mm' },
];

test('conferência: texto bom passa', () => {
  const texto = 'O gestor publicou 3,1 m no Canal São Gonçalo. A estação Pelotas da FURG/CIEX marca 11,9 cm. '
    + 'Há 2 avisos do INMET, de 13/12 às 00:01 até 14/12 às 12:00. São 4 abrigos cadastrados e 1.234 domicílios fora do dique. '
    + 'A Colônia Z3 registrou 87,2 mm em 24 h.';
  const r = conferir(texto, ['Confirmar a leitura de 3,1 m com a equipe.'], FATOS);
  assert.deepEqual(r.numeros_fora, []);
  assert.equal(r.ok, true);
});

test('conferência: número inventado é barrado', () => {
  const r = conferir('O nível chegou a 3,4 m e há 4 abrigos.', [], FATOS);
  assert.equal(r.ok, false);
  assert.deepEqual(r.numeros_fora, ['3,4']);
});

test('conferência: número inventado dentro de uma sugestão é barrado', () => {
  const r = conferir('Há 4 abrigos.', ['Avisar os 500 moradores da área.'], FATOS);
  assert.equal(r.ok, false);
  assert.deepEqual(r.numeros_fora, ['500']);
});

test('conferência: "seguro", "segura", "seguros" e "seguras" são barrados; "segurança" não', () => {
  for (const palavra of ['seguro', 'Segura', 'seguros', 'seguras']) {
    const r = conferir(`O bairro está ${palavra}.`, [], FATOS);
    assert.equal(r.ok, false, palavra);
    assert.deepEqual(r.palavras_proibidas, [palavra.toLowerCase()]);
  }
  assert.equal(conferir('Há 4 abrigos e a equipe de segurança foi avisada.', [], FATOS).ok, true);
  assert.equal(conferir('Há 4 abrigos.', ['Dizer que o local é seguro.'], FATOS).ok, false);
});

test('conferência: vírgula e ponto ("1.234" = 1234, "3,1" = 3.1, "3.1" = 3.1)', () => {
  assert.deepEqual(lerNumero('1.234'), [1234, 1.234]);
  assert.deepEqual(lerNumero('3,1'), [3.1]);
  assert.deepEqual(lerNumero('1.234,5'), [1234.5]);
  assert.equal(conferir('São 1.234 domicílios.', [], FATOS).ok, true);
  assert.equal(conferir('São 1234 domicílios.', [], FATOS).ok, true);
  assert.equal(conferir('Nível de 3,1 m.', [], FATOS).ok, true);
  assert.equal(conferir('Nível de 3.1 m.', [], FATOS).ok, true);
  assert.equal(conferir('São 1.235 domicílios.', [], FATOS).ok, false);
  assert.equal(conferir('São 12,34 domicílios.', [], FATOS).ok, false);
});

test('conferência: datas e horas só passam se estiverem nos fatos', () => {
  assert.equal(conferir('Aviso de 13/12/2026 00:01 até 23:59.', [], FATOS).ok, true);
  assert.equal(conferir('Aviso no dia 13 e no dia 14.', [], FATOS).ok, true);
  assert.equal(conferir('Avisos nos dias 13 e 14 de dezembro de 2026.', [], FATOS).ok, true);
  assert.equal(conferir('Aviso até as 12h do dia 14.', [], FATOS).ok, true);
  assert.deepEqual(conferir('Aviso em 15/12.', [], FATOS).numeros_fora, ['15/12']);
  assert.deepEqual(conferir('Aviso até 18:30.', [], FATOS).numeros_fora, ['18:30']);
  assert.equal(conferir('Aviso no dia 16.', [], FATOS).ok, false);
  // 13 é dia de um aviso, mas não é quantidade de nada: fora do contexto de data, não passa.
  assert.equal(conferir('São 13 abrigos.', [], FATOS).ok, false);
});

test('conferência: nomes com número colado (Z3, DCRS-00039) não contam como número', () => {
  assert.equal(conferir('A estação DCRS-00039 fica na Colônia Z3.', [], FATOS).ok, true);
});

test('texto-modelo passa na própria conferência (com milhar, decimal, data e hora)', () => {
  const m = textoModelo(FATOS);
  const r = conferir(m.texto, m.sugestoes, FATOS);
  assert.deepEqual(r, { ok: true, numeros_fora: [], palavras_proibidas: [] });
  assert.ok(m.texto.includes('1.234 domicílios'));
  assert.ok(m.texto.includes('3,1 m'));
  assert.ok(m.sugestoes.length >= 1 && m.sugestoes.length <= 3);
});

test('fatos do cenário: contas feitas pelo código, marcadas como exemplo', () => {
  const cenario = fixture('cenario-exemplo.json');
  const fatos = fatosDoCenario(cenario, 2.5, { exemplo: true });
  const v = (chave) => fatos.find((f) => f.chave === chave)?.valor;
  assert.equal(v('cenario_nivel'), 2.5);
  assert.equal(v('cenario_domicilios_fora_dique'), 790);
  assert.equal(v('cenario_domicilios_atras_dique'), 744);
  assert.equal(v('cenario_bairro_1'), 520);
  assert.equal(v('cenario_bairro_2'), 225);
  assert.equal(v('cenario_bairro_3'), 45);
  assert.equal(v('cenario_ubs'), 1);
  assert.equal(v('cenario_escolas'), 2);
  assert.equal(v('cenario_hospitais'), 0);
  assert.ok(fatos.every((f) => f.exemplo === true && f.rotulo.includes('EXEMPLO')));
  // nível fora da faixa: nenhuma contagem
  const fora = fatosDoCenario(cenario, 5, {});
  assert.deepEqual(fora.map((f) => f.chave), ['cenario_fora_da_faixa']);
});

test('fatos: as duas estações de nível ficam separadas, cada uma com seu rótulo; antigo não entra', () => {
  const aoVivo = {
    furg: { valor_cm: 11.9, data_hora_local: '2026-12-12T22:30:00', lido_em: 'x', status: 'ok' },
    dcrs: {
      status: 'ok',
      estacoes: [{ id: 'DCRS-00039', nome: 'Pelotas - Colônia Z3', data_hora_local: '2026-12-12T22:50:00',
        sensores: [{ tipo: 'rio_nivel', valor: 0.44, unidade: 'm', rotulo: 'Nível do rio, Pelotas - Colônia Z3 (Defesa Civil RS), referência não informada' }] }],
    },
    inmet: { status: 'antigo', avisos: [{ evento: 'Tempestade' }] },
  };
  const estado = { nivel: null, abrigos: [{ beds: 120, used: 85 }, { beds: 40, used: 50 }, { nome: 'sem números' }] };
  const fatos = montarFatos({ estado, aoVivo });
  const f = (chave) => fatos.find((x) => x.chave === chave);
  assert.equal(f('furg_nivel').valor, 11.9);
  assert.equal(f('furg_nivel').unidade, 'cm');
  assert.match(f('furg_nivel').rotulo, /Imbituba/);
  assert.equal(f('dcrs_DCRS-00039_rio_nivel').valor, 0.44);
  assert.equal(f('dcrs_DCRS-00039_rio_nivel').unidade, 'm');
  assert.equal(f('inmet_avisos_qtd'), undefined);
  assert.equal(f('inmet_situacao').valor, 'sem leitura recente');
  assert.equal(f('abrigos_qtd').valor, 3);
  assert.equal(f('abrigos_camas_totais').valor, 160);
  assert.equal(f('abrigos_camas_ocupadas').valor, 135);
  assert.equal(f('abrigos_camas_livres').valor, 35); // 35 + 0 (abrigo lotado não vira número negativo)
  // nenhum fato mistura cm com m
  assert.equal(fatos.filter((x) => /nivel$/.test(x.chave)).length, 2);
});

test('resposta da IA: JSON válido, cercado por crases ou inválido', () => {
  assert.deepEqual(lerRespostaIA('{"texto":"a","sugestoes":["b","c","d","e"]}'), { texto: 'a', sugestoes: ['b', 'c', 'd'] });
  assert.deepEqual(lerRespostaIA('```json\n{"texto":"a","sugestoes":[]}\n```'), { texto: 'a', sugestoes: [] });
  assert.equal(lerRespostaIA('texto solto'), null);
  assert.equal(lerRespostaIA('{"texto":""}'), null);
  assert.equal(lerRespostaIA(null), null);
});

function iaFalsa(respostas) {
  const chamadas = [];
  const fetchImpl = async (url, opcoes) => {
    chamadas.push({ url, opcoes });
    const r = respostas[Math.min(chamadas.length - 1, respostas.length - 1)];
    if (r instanceof Error) throw r;
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: r } }] }) };
  };
  return { fetchImpl, chamadas };
}

test('resumo: sem chave devolve o texto-modelo sem chamar a rede', async () => {
  const { fetchImpl, chamadas } = iaFalsa(['{}']);
  const r = await gerarResumo({ fatos: FATOS, chave: '', fetchImpl });
  assert.equal(r.origem, 'modelo');
  assert.equal(r.tentativas, 0);
  assert.equal(r.modelo, null);
  assert.equal(r.conferencia.ok, true);
  assert.equal(chamadas.length, 0);
});

test('resumo: resposta boa da IA na primeira tentativa', async () => {
  const { fetchImpl, chamadas } = iaFalsa([JSON.stringify({ texto: 'Há 4 abrigos cadastrados.', sugestoes: ['Confirmar os abrigos.'] })]);
  const r = await gerarResumo({ fatos: FATOS, chave: 'chave-de-teste', modelo: 'modelo-x', fetchImpl });
  assert.equal(r.origem, 'ia');
  assert.equal(r.tentativas, 1);
  assert.equal(r.modelo, 'modelo-x');
  assert.equal(chamadas.length, 1);
  const corpo = JSON.parse(chamadas[0].opcoes.body);
  assert.equal(corpo.temperature, 0.2);
  assert.equal(corpo.max_tokens, 1500);
  assert.equal(corpo.response_format.json_schema.strict, true);
  assert.equal(chamadas[0].opcoes.headers.Authorization, 'Bearer chave-de-teste');
});

test('resumo: número inventado, nova tentativa boa', async () => {
  const { fetchImpl, chamadas } = iaFalsa([
    JSON.stringify({ texto: 'Há 9 abrigos.', sugestoes: [] }),
    JSON.stringify({ texto: 'Há 4 abrigos.', sugestoes: [] }),
  ]);
  const r = await gerarResumo({ fatos: FATOS, chave: 'k', fetchImpl });
  assert.equal(r.origem, 'ia');
  assert.equal(r.tentativas, 2);
  assert.match(JSON.parse(chamadas[1].opcoes.body).messages[1].content, /recusada pela conferência/);
});

test('resumo: duas recusas (JSON inválido e "seguro") caem no texto-modelo', async () => {
  const { fetchImpl, chamadas } = iaFalsa(['não é json', JSON.stringify({ texto: 'O bairro está seguro.', sugestoes: [] })]);
  const r = await gerarResumo({ fatos: FATOS, chave: 'k', fetchImpl });
  assert.equal(r.origem, 'modelo');
  assert.equal(r.tentativas, 2);
  assert.equal(r.conferencia.ok, true);
  assert.equal(chamadas.length, 2);
});

test('resumo: falha de rede cai direto no texto-modelo', async () => {
  const { fetchImpl, chamadas } = iaFalsa([new Error('fetch failed')]);
  const r = await gerarResumo({ fatos: FATOS, chave: 'k', fetchImpl });
  assert.equal(r.origem, 'modelo');
  assert.equal(r.tentativas, 1);
  assert.equal(chamadas.length, 1);
});
