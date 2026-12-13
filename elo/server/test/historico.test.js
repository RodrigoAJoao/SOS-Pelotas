// Testes do histórico de alagamentos (public/js/historico.js e public/dados/historico_alagamentos.json).
// O módulo é um script de navegador; aqui ele roda num contexto vm só com a parte de lógica.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ler = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const lerJson = (rel) => JSON.parse(ler(rel));

function carregarModulo() {
  const ctx = { window: {}, console };
  vm.createContext(ctx);
  vm.runInContext(ler('../../public/js/historico.js'), ctx, { filename: 'historico.js' });
  return ctx.window.eloHistorico;
}

const H = carregarModulo();
const base = lerJson('../../public/dados/historico_alagamentos.json');
const zonas = lerJson('../../dados/zonas_app.json').zonas;
const CODIGOS = new Set(zonas.map((z) => z.code));
const MACROS = new Set(zonas.map((z) => z.code.split('.')[0]));

const ev = (id, inicio, fim, extra = {}) => ({
  id, inicio, fim, tipo: 'chuva', titulo: id, zonas: [], regioes: [], citados_sem_mapa: [], ruas: [],
  fontes: [{ nome: 'Fonte', url: 'https://exemplo.org/' + id, data: inicio }], ...extra,
});

test('hojeEmPelotas usa o fuso de Pelotas, não o UTC', () => {
  // 13/12/2026 01:30 UTC ainda é 12/12 em Pelotas (UTC-3)
  assert.equal(H.hojeEmPelotas(Date.parse('2026-12-13T01:30:00Z')), '2026-12-12');
  assert.equal(H.hojeEmPelotas(Date.parse('2026-12-13T03:30:00Z')), '2026-12-13');
});

test('inicioPeriodo volta os meses no calendário e corrige o fim do mês', () => {
  assert.equal(H.inicioPeriodo('2026-12-13', '1m'), '2026-11-13');
  assert.equal(H.inicioPeriodo('2026-12-13', '6m'), '2026-06-13');
  assert.equal(H.inicioPeriodo('2026-12-13', '1a'), '2025-12-13');
  assert.equal(H.inicioPeriodo('2026-12-13', '2a'), '2024-12-13');
  assert.equal(H.inicioPeriodo('2026-03-31', '1m'), '2026-02-28'); // fevereiro não tem 31
  assert.equal(H.inicioPeriodo('2026-12-13', 'tudo'), '2024-01-01');
  // dois anos antes de 2025 cairia antes de 2024: o histórico começa em 2024
  assert.equal(H.inicioPeriodo('2025-06-01', '2a'), '2024-01-01');
  assert.throws(() => H.inicioPeriodo('2026-12-13', '5a'));
});

test('noPeriodo inclui eventos que tocam o intervalo e ordena do mais novo para o mais velho', () => {
  const lista = [
    ev('velho', '2024-05-07', '2024-05-31'),
    ev('borda', '2025-12-09', '2025-12-13'), // termina no primeiro dia do período
    ev('novo', '2026-08-15', '2026-08-17'),
    ev('futuro', '2027-01-01', '2027-01-02'),
  ];
  const r = H.noPeriodo(lista, '2025-12-13', '2026-12-13');
  assert.deepEqual([...r.map((e) => e.id)], ['novo', 'borda']);
  assert.equal(H.noPeriodo(lista, '2026-11-13', '2026-12-13').length, 0);
  // não muda a lista recebida
  assert.equal(lista[0].id, 'velho');
});

test('contar soma bairros e regiões; tocaZona vale para o bairro e para a região dele', () => {
  const lista = [
    ev('a', '2025-01-01', '2025-01-01', { zonas: ['AR.3.7', 'TV.7.2'], regioes: ['AR'] }),
    ev('b', '2025-02-01', '2025-02-01', { zonas: ['AR.3.7'] }),
  ];
  const c = H.contar(lista);
  assert.deepEqual({ ...c.zonas }, { 'AR.3.7': 2, 'TV.7.2': 1 });
  assert.deepEqual({ ...c.regioes }, { AR: 1 });
  assert.equal(H.tocaZona(lista[0], 'AR.3.5'), true);  // Bom Jesus fica na região Areal
  assert.equal(H.tocaZona(lista[1], 'AR.3.5'), false);
  assert.equal(H.tocaZona(lista[0], 'LA.3.4'), false);
});

test('validar exige a data de atualização da base e não quebra com evento nulo', () => {
  const ok = ev('ok', '2025-01-01', '2025-01-02');
  const semData = H.validar({ eventos: [ok] }, CODIGOS, MACROS);
  assert.ok(semData.some((m) => m.startsWith('base:') && m.includes('atualizado_em')));
  assert.ok(H.validar({ atualizado_em: '2026-13-40', eventos: [ok] }, CODIGOS, MACROS).some((m) => m.startsWith('base:')));
  // evento nulo vira erro com o índice, sem derrubar a validação dos outros
  const erros = H.validar({ atualizado_em: '2026-12-13', eventos: [null, ok] }, CODIGOS, MACROS);
  assert.deepEqual([...erros], ['#0: evento inválido']);
});

test('validar recusa evento sem fonte, com data ruim ou com bairro que não existe no mapa', () => {
  const ok = ev('ok', '2025-01-01', '2025-01-02', { zonas: ['AR.3.7'] });
  assert.deepEqual([...H.validar({ atualizado_em: '2026-12-13', eventos: [ok] }, CODIGOS, MACROS)], []);
  const ruins = [
    ev('sem-fonte', '2025-01-01', '2025-01-01', { fontes: [] }),
    ev('data', '2025-13-01', '2025-01-01'),
    ev('invertido', '2025-02-01', '2025-01-01'),
    ev('antes', '2023-12-31', '2024-01-02'),
    ev('zona', '2025-01-01', '2025-01-01', { zonas: ['XX.9.9'] }),
    ev('regiao', '2025-01-01', '2025-01-01', { regioes: ['ZZ'] }),
    ev('link', '2025-01-01', '2025-01-01', { fontes: [{ nome: 'x', url: 'javascript:alert(1)', data: '2025' }] }),
  ];
  const erros = H.validar({ eventos: ruins }, CODIGOS, MACROS);
  for (const e of ruins) assert.ok(erros.some((m) => m.startsWith(e.id + ':')), 'esperava erro para ' + e.id);
  assert.ok(H.validar({ atualizado_em: '2026-12-13', eventos: [ok, ok] }, CODIGOS, MACROS).some((m) => m.includes('repetido')));
});

test('a base real passa na validação', () => {
  assert.deepEqual([...H.validar(base, CODIGOS, MACROS)], []);
  assert.ok(H.dataValida(base.atualizado_em), 'a base precisa dizer quando foi atualizada');
  assert.ok(base.eventos.length >= 5);
  assert.ok(base.aviso && base.aviso.includes('incompleto'));
});

test('cheia de 2024 marca exatamente os bairros com endereço na lista oficial de alagados', () => {
  const cen = lerJson('../../public/dados/cenario.json');
  const esperado = cen.bairros.filter((b) => b.alagou_2024 > 0).map((b) => b.code).sort();
  const cheia = base.eventos.find((e) => e.id === '2024-05-cheia');
  assert.deepEqual([...cheia.zonas].sort(), esperado);
});
