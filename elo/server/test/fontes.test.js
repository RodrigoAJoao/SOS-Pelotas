import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  interpretarFurg, interpretarInmet, interpretarDcrs, textoParaLista, avisosVigentes,
  interpretarSerieFurg, limparSerieFurg, combinarFurg,
  criarFontes, URL_FURG, URL_FURG_SERIE, URL_INMET, URL_DCRS,
} from '../fontes.js';

const fixture = (nome) => JSON.parse(readFileSync(new URL(`../../data/fixtures/${nome}`, import.meta.url), 'utf8'));
// 12/12/2026 23:00 em Pelotas (as amostras são de 22:30 e 22:50 desse dia)
const AGORA = Date.parse('2026-12-13T02:00:00Z');

test('FURG: valor em cm e data_hora tratada como hora local (o "Z" não converte fuso)', () => {
  const r = interpretarFurg(fixture('furg-sensor7.json'));
  assert.deepEqual(r, { valor_cm: 11.9, data_hora_local: '2026-12-12T22:30:00' });
  assert.throws(() => interpretarFurg({ dado: { valor: 'x' } }));
  assert.throws(() => interpretarFurg({}));
});

test('INMET: filtra Pelotas pelo geocode e converte os campos', () => {
  const bruto = fixture('inmet-avisos-pelotas.json');
  // um aviso de outro lugar (código parecido, mas diferente) tem que ficar de fora
  const deFora = { ...bruto.futuro[0], id: 99999, geocodes: '4314408,3550308,14314407' };
  const { avisos } = interpretarInmet({ hoje: [deFora], futuro: [...bruto.futuro, bruto.futuro[0]] });
  assert.equal(avisos.length, 4); // 4 de Pelotas, sem o de fora e sem o repetido
  assert.deepEqual(avisos.map((a) => a.id).sort(), [56671, 56686, 56688, 56690]);
  const a = avisos.find((x) => x.id === 56671);
  assert.equal(a.evento, 'Tempestade');
  assert.equal(a.severidade, 'Perigo');
  assert.equal(a.cor, '#F96602');
  assert.equal(a.inicio, '2026-12-13 00:01');
  assert.equal(a.fim, '2026-12-13 23:59');
  assert.ok(Array.isArray(a.riscos) && a.riscos.length === 1 && a.riscos[0].startsWith('Chuva entre 30 e 60 mm/h'));
  assert.equal(a.instrucoes.length, 3);
  assert.ok(a.instrucoes.every((s) => s === s.trim()));
  assert.equal(a.poligono.type, 'Polygon');
  assert.ok(Array.isArray(a.poligono.coordinates[0][0]));
  assert.deepEqual(Object.keys(a).sort(), ['cor', 'evento', 'fim', 'id', 'inicio', 'instrucoes', 'poligono', 'riscos', 'severidade']);
  assert.ok(!JSON.stringify(avisos).includes('base64'));
  // em ordem de início
  assert.deepEqual(avisos.map((x) => x.inicio), [...avisos.map((x) => x.inicio)].sort());
  assert.throws(() => interpretarInmet({ erro: 'x' }));
});

test('INMET: texto que parece lista vira lista', () => {
  assert.deepEqual(textoParaLista("['frase 1', 'frase 2']"), ['frase 1', 'frase 2']);
  assert.deepEqual(textoParaLista('["a", "b"]'), ['a', 'b']);
  assert.deepEqual(textoParaLista("['Evite o d'água, se puder. ', \"Ligue 199\"]"), ["Evite o d'água, se puder.", 'Ligue 199']);
  assert.deepEqual(textoParaLista("['com \\'aspas\\' dentro']"), ["com 'aspas' dentro"]);
  assert.deepEqual(textoParaLista('frase solta'), ['frase solta']);
  assert.deepEqual(textoParaLista(['  já é lista ', '']), ['já é lista']);
  assert.deepEqual(textoParaLista('[]'), []);
  assert.deepEqual(textoParaLista(null), []);
});

test('INMET: aviso vencido some no relógio de Pelotas', () => {
  const avisos = [{ id: 1, fim: '2026-12-12 22:59' }, { id: 2, fim: '2026-12-12 23:59' }, { id: 3, fim: null }];
  assert.deepEqual(avisosVigentes(avisos, AGORA).map((a) => a.id), [2, 3]);
});

test('DCRS: só estações de Pelotas e só sensores com valido verdadeiro', () => {
  const { estacoes } = interpretarDcrs(fixture('dcrs-tags.json'));
  assert.deepEqual(estacoes.map((e) => e.id), ['DCRS-00039', 'DCRS-00062']);
  const z3 = estacoes[0];
  const arroio = estacoes[1];
  assert.equal(z3.nome, 'Pelotas - Colônia Z3');
  assert.equal(z3.data_hora_local, '2026-12-12T22:50:00');
  assert.ok(Math.abs(z3.lat - -31.7023) < 0.001 && Math.abs(z3.lon - -52.1566) < 0.001);
  const tipos = (e) => e.sensores.map((s) => s.tipo);
  assert.deepEqual(tipos(z3), ['rio_nivel', 'rio_nivel_tendencia', 'chuva_h001', 'chuva_h024', 'chuva_h168', 'vento_velocidade_media', 'vento_velocidade_maxima']);
  const s = (e, tipo) => e.sensores.find((x) => x.tipo === tipo);
  assert.deepEqual({ valor: s(z3, 'rio_nivel').valor, unidade: s(z3, 'rio_nivel').unidade }, { valor: 0.44, unidade: 'm' });
  assert.match(s(z3, 'rio_nivel').rotulo, /Colônia Z3.*referência não informada/);
  assert.equal(s(z3, 'chuva_h168').valor, 87.2);
  assert.equal(s(z3, 'chuva_h168').unidade, 'mm');
  assert.equal(s(z3, 'vento_velocidade_maxima').valor, 36.65);
  assert.equal(s(z3, 'vento_velocidade_media').unidade, 'km/h');
  // na amostra o nível do Arroio Pelotas (19,14) está com valido=false: tem que sumir
  assert.ok(!tipos(arroio).includes('rio_nivel'));
  assert.ok(!tipos(arroio).includes('rio_nivel_tendencia'));
  assert.ok(!JSON.stringify(arroio).includes('19.14'));
  assert.equal(s(arroio, 'chuva_h168').valor, 20.8);
  assert.throws(() => interpretarDcrs({ data: {} }));
});

function fetchFalso(registro, { falhar = [], serie = null } = {}) {
  return async (url, opcoes = {}) => {
    registro.push({ url, opcoes });
    if (falhar.includes(url)) throw new Error('fetch failed');
    const corpo = url === URL_FURG ? fixture('furg-sensor7.json')
      : url === URL_FURG_SERIE ? (serie ?? fixture('furg-sensor7-grafico.json'))
      : url === URL_INMET ? fixture('inmet-avisos-pelotas.json')
      : url === URL_DCRS ? fixture('dcrs-tags.json')
      : null;
    if (!corpo) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => corpo };
  };
}

test('fontes: DCRS desligado por padrão não faz chamada; status e formato do ao-vivo', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'elo-fontes-'));
  try {
    const chamadas = [];
    const fontes = criarFontes({ arquivoCache: path.join(dir, 'cache.json'), env: {}, fetchImpl: fetchFalso(chamadas), registrar: () => {}, agora: () => AGORA });
    assert.deepEqual(fontes.status(), { furg: 'indisponivel', dcrs: 'desligado', inmet: 'indisponivel' });
    assert.equal(await fontes.lerAgora('furg'), true);
    assert.equal(await fontes.lerAgora('inmet'), true);
    assert.equal(await fontes.lerAgora('dcrs'), false);
    assert.ok(chamadas.every((c) => c.url !== URL_DCRS));
    const v = fontes.aoVivo();
    assert.deepEqual(v.furg, { valor_cm: 11.9, data_hora_local: '2026-12-12T22:30:00', lido_em: new Date(AGORA).toISOString(), status: 'ok', parada_desde: null, repeticoes: null,
      maximo_24h: { valor_cm: 12.3, medido_em: '2026-12-12T20:00:00' } }); // o maior da série nas últimas 24 h, não a última leitura
    assert.equal(fontes.serieFurg().length, 12);
    assert.deepEqual(v.dcrs, { estacoes: [], lido_em: null, status: 'desligado' });
    assert.equal(v.inmet.status, 'ok');
    assert.equal(v.inmet.avisos.length, 4);
    assert.ok(existsSync(path.join(dir, 'cache.json')));

    // outro processo: sobe do cache, sem rede, 50 min depois => "antigo"
    const depois = criarFontes({ arquivoCache: path.join(dir, 'cache.json'), env: {}, fetchImpl: fetchFalso([], { falhar: [URL_FURG, URL_INMET] }), registrar: () => {}, agora: () => AGORA + 50 * 60_000 });
    await depois.iniciar();
    depois.parar();
    assert.equal(depois.aoVivo().furg.status, 'antigo');
    assert.equal(depois.aoVivo().furg.valor_cm, 11.9);
    assert.equal(depois.aoVivo().inmet.status, 'antigo');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('fontes: com DCRS_ATIVO=1 o leitor manda a consulta Tags_data e devolve as duas estações', async () => {
  const chamadas = [];
  const fontes = criarFontes({ arquivoCache: null, env: { DCRS_ATIVO: '1' }, fetchImpl: fetchFalso(chamadas), registrar: () => {}, agora: () => AGORA });
  assert.equal(await fontes.lerAgora('dcrs'), true);
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0].opcoes.method, 'POST');
  const corpo = JSON.parse(chamadas[0].opcoes.body);
  assert.equal(corpo.operationName, 'Tags_data');
  assert.match(corpo.query, /^query Tags_data \{/);
  const v = fontes.aoVivo().dcrs;
  assert.equal(v.status, 'ok');
  assert.deepEqual(v.estacoes.map((e) => e.id), ['DCRS-00039', 'DCRS-00062']);
});

test('fontes: falha de rede sem leitura anterior => indisponivel; medição parada no tempo => antigo', async () => {
  const fontes = criarFontes({ arquivoCache: null, env: {}, fetchImpl: fetchFalso([], { falhar: [URL_FURG] }), registrar: () => {}, agora: () => AGORA });
  assert.equal(await fontes.lerAgora('furg'), false);
  assert.deepEqual(fontes.aoVivo().furg, { valor_cm: null, data_hora_local: null, lido_em: null, status: 'indisponivel', parada_desde: null, repeticoes: null, maximo_24h: null });
  // a fonte responde, mas o carimbo da medição (22:30) fica 3 h atrás do relógio de Pelotas (01:30)
  const tarde = AGORA + 150 * 60_000;
  const parada = criarFontes({ arquivoCache: null, env: {}, fetchImpl: fetchFalso([]), registrar: () => {}, agora: () => tarde });
  assert.equal(await parada.lerAgora('furg'), true);
  assert.equal(parada.aoVivo().furg.status, 'antigo');
});

test('FURG: série de 5 dias em ordem, sem horário repetido e sem ponto fora do formato', () => {
  const s = interpretarSerieFurg([
    { data: '2026-12-12T18:00:00.000Z', valor: 10 },
    { data: '2026-12-12T17:30:00.000Z', valor: 9 },
    { data: '2026-12-12T18:00:00.000Z', valor: 10.5 },
    { data: 'x', valor: 1 },
    { data: '2026-12-12T18:30:00.000Z', valor: 'y' },
  ]);
  assert.deepEqual(s, [{ data_hora_local: '2026-12-12T17:30:00', valor_cm: 9 }, { data_hora_local: '2026-12-12T18:00:00', valor_cm: 10.5 }]);
  assert.throws(() => interpretarSerieFurg({ erro: 1 }));
});

test('FURG: 4 valores iguais seguidos = sensor parado; fica só a primeira leitura da sequência', () => {
  const serie = [1, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4, 4].map((v, i) => ({ data_hora_local: `2026-12-12T${String(10 + i).padStart(2, '0')}:00:00`, valor_cm: v }));
  const { validos, parada } = limparSerieFurg(serie);
  assert.deepEqual(validos.map((p) => p.valor_cm), [1, 2, 3, 3, 3, 4]); // 3 repetições ainda contam como leitura
  assert.equal(validos[1].data_hora_local, '2026-12-12T11:00:00');
  assert.deepEqual(parada, { desde: '2026-12-12T18:00:00', valor_cm: 4, repeticoes: 5 });
  assert.equal(limparSerieFurg(serie.slice(0, 8)).parada, null); // a sequência do meio não marca o sensor como parado agora
  // a leitura única mais nova que a série entra no fim
  const c = combinarFurg({ valor_cm: 4, data_hora_local: '2026-12-13T00:00:00' }, serie.map((p) => ({ data: p.data_hora_local + '.000Z', valor: p.valor_cm })));
  assert.equal(c.parada.repeticoes, 6);
  assert.deepEqual(combinarFurg({ valor_cm: 4, data_hora_local: 'x' }, null), { valor_cm: 4, data_hora_local: 'x', serie: [], parada: null });
});

test('fontes: sensor parado => status "parada", série sem as repetições; sem série a leitura continua valendo', async () => {
  const serie = fixture('furg-sensor7-grafico.json').map((p, i, l) => (i >= l.length - 4 ? { ...p, valor: 11.9 } : p));
  const parada = criarFontes({ arquivoCache: null, env: {}, fetchImpl: fetchFalso([], { serie }), registrar: () => {}, agora: () => AGORA });
  const avisos = [];
  parada.onAtualizar((nome) => avisos.push(nome));
  assert.equal(await parada.lerAgora('furg'), true);
  assert.deepEqual(avisos, ['furg']);
  const v = parada.aoVivo().furg;
  assert.equal(v.status, 'parada');
  assert.equal(v.parada_desde, '2026-12-12T21:00:00');
  assert.equal(v.repeticoes, 4);
  assert.deepEqual(parada.status().furg, 'parada');
  assert.equal(parada.serieFurg().at(-1).data_hora_local, '2026-12-12T21:00:00');

  const linhas = [];
  const semSerie = criarFontes({ arquivoCache: null, env: {}, fetchImpl: fetchFalso([], { falhar: [URL_FURG_SERIE] }), registrar: (t) => linhas.push(t), agora: () => AGORA });
  assert.equal(await semSerie.lerAgora('furg'), true);
  assert.equal(semSerie.aoVivo().furg.status, 'ok');
  assert.deepEqual(semSerie.serieFurg(), []);
  assert.ok(linhas.some((t) => t.includes('série de 5 dias indisponível')));
});
