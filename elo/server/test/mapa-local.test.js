// Testes do mapa de "Minha localização" (public/js/mapa-local.js): rua mais próxima, nomes e zoom.
// O módulo é um script de navegador; aqui roda num contexto vm só com a parte de lógica.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ler = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const ctx = { window: {}, console };
vm.createContext(ctx);
vm.runInContext(ler('../../public/js/mapa-local.js'), ctx, { filename: 'mapa-local.js' });
const M = ctx.window.eloMapaLocal;

const RUAS = [
  { nome: 'RUA GENERAL OSORIO', code: 'CE.3.1', lat: -31.7700, lon: -52.3400 },
  { nome: 'AVENIDA BENTO GONCALVES', code: 'CE.3.2', lat: -31.7600, lon: -52.3300 },
  { nome: '1A TRAVESSA DA RUA PRINCIPAL', code: 'SG.3.6', lat: -31.7800, lon: -52.3270 },
];

test('maisProxima acha a rua mais perto e a distância em metros', () => {
  const r = M.maisProxima(RUAS, -31.7701, -52.3401);
  assert.equal(r.nome, 'RUA GENERAL OSORIO');
  assert.ok(r.metros > 5 && r.metros < 25, 'distância ' + r.metros);
  assert.equal(M.maisProxima([], -31.77, -52.34), null);
});

test('maisProxima ignora rua longe demais (mais de 400 m)', () => {
  assert.equal(M.maisProxima(RUAS, -31.70, -52.20), null);
});

test('titulo deixa o nome legível, com "de/da/do" minúsculos', () => {
  assert.equal(M.titulo('RUA GENERAL OSORIO'), 'Rua General Osorio');
  assert.equal(M.titulo('1A TRAVESSA DA RUA PRINCIPAL'), '1a Travessa da Rua Principal');
  assert.equal(M.titulo('AVENIDA DOS ANDRADAS E SILVA'), 'Avenida dos Andradas e Silva');
});

test('zoomEm aproxima mantendo fixo o ponto sob o dedo', () => {
  const v = { x: 0, y: 0, w: 100, h: 64 };
  const z = M.zoomEm(v, 0.5, 50, 32);
  assert.deepEqual({ ...z }, { x: 25, y: 16, w: 50, h: 32 });
  const canto = M.zoomEm(v, 0.5, 0, 0);
  assert.equal(canto.x, 0);
  assert.equal(canto.y, 0);
});

test('limitar não deixa aproximar nem afastar demais e mantém o mapa à vista', () => {
  const muitoPerto = M.limitar({ x: 500, y: 400, w: 1, h: 0.64 });
  assert.equal(muitoPerto.w, M.LIMITES.minW);
  const muitoLonge = M.limitar({ x: 0, y: 0, w: 99999, h: 63999 });
  assert.equal(muitoLonge.w, M.LIMITES.maxW);
  const fora = M.limitar({ x: 99999, y: 99999, w: 100, h: 64 });
  assert.ok(fora.x + fora.w / 2 <= M.LIMITES.x1 && fora.y + fora.h / 2 <= M.LIMITES.y1);
  // a proporção (altura = largura × 0,64) é mantida
  assert.ok(Math.abs(muitoPerto.h / muitoPerto.w - 0.64) < 1e-9);
});

test('zonaMaisProxima: ponto fora dos contornos (beira d\'água) usa o bairro mais perto, até o limite', () => {
  // dois quadrados de 10x10 no formato do app ("M x,y x,y ... Z"), separados por 20 unidades
  const zonas = [
    { code: 'A', name: 'Bairro A', shape: 'M0,0 10,0 10,10 0,10Z' },
    { code: 'B', name: 'Vazio Urbano', shape: 'M30,0 40,0 40,10 30,10Z' },
  ];
  assert.equal(M.zonaMaisProxima(zonas, 12, 5).code, 'A');      // 2 unidades à direita de A
  assert.equal(M.zonaMaisProxima(zonas, 27, 5).code, 'B');      // área sem nome também vale
  assert.equal(M.zonaMaisProxima(zonas, 5, 5).code, 'A');       // dentro de A: distância 0
  assert.equal(M.zonaMaisProxima(zonas, 5, 60), null);          // longe demais (50 unidades)
  assert.equal(M.zonaMaisProxima([], 5, 5), null);
});

test('localizar: usa o contorno quando acha; senão os bairros sobrepostos; senão o mais perto; ou null', () => {
  const zA = { code: 'A', name: 'Bairro A', shape: 'M0,0 10,0 10,10 0,10Z' };
  const zB = { code: 'B', name: 'Bairro B', shape: 'M0,0 10,0 10,10 0,10Z' };
  const lat = (y) => -31.635 - y / 5100, lon = (x) => x / 4340 - 52.477; // mesma projeção do app
  // 1) o locate do app achou o bairro: passa direto
  assert.equal(M.localizar(() => ({ x: 5, y: 5, zone: zA, hits: [zA] }), [zA], lat(5), lon(5)).zone.code, 'A');
  // 2) caiu em dois bairros sobrepostos sem desempate: fica com um deles (não falha)
  assert.ok(['A', 'B'].includes(M.localizar(() => ({ x: 5, y: 5, zone: undefined, hits: [zA, zB] }), [zA, zB], lat(5), lon(5)).zone.code));
  // 3) fora de todos, perto de A (beira d'água)
  const perto = M.localizar(() => null, [zA], lat(5), lon(12));
  assert.equal(perto.zone.code, 'A');
  assert.ok(Math.abs(perto.x - 12) < 1e-6 && Math.abs(perto.y - 5) < 1e-6);
  // 4) longe de tudo
  assert.equal(M.localizar(() => null, [zA], lat(200), lon(200)), null);
});

test('limitar aceita sem mudar a vista inicial da cidade inteira (sem salto no primeiro gesto)', () => {
  // a mesma conta do app: caixa da cidade [-50,-55,1300,960] => largura max(24, 1300*1.26, 960*1.9)
  const lw = Math.max(24, 1300 * 1.26, 960 * 1.9);
  const inicial = { x: -50 + 650 - lw / 2, y: -55 + 480 - lw * 0.32, w: lw, h: lw * 0.64 };
  const v = M.limitar(inicial);
  assert.ok(Math.abs(v.w - inicial.w) < 1e-9 && Math.abs(v.x - inicial.x) < 1e-9 && Math.abs(v.y - inicial.y) < 1e-9);
});
