import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// public/js/mapa-gestos.js roda no navegador; sem document, ele só expõe o cálculo em eloMapa.
const caixa = {};
vm.runInNewContext(fs.readFileSync(new URL('../../public/js/mapa-gestos.js', import.meta.url), 'utf8'), caixa);
const { zoomEm, limitar, encaixar, CIDADE } = caixa.eloMapa;

test('zoom mantém parado o ponto sob os dedos ou o mouse', () => {
  const v = zoomEm({ x: 0, y: 0, w: 100, h: 80 }, 0.5, 25, 20);
  assert.deepEqual({ ...v }, { x: 12.5, y: 10, w: 50, h: 40 });
});

test('limites: zoom entre o mínimo e o máximo, centro dentro de Pelotas, proporção mantida', () => {
  const longe = limitar({ x: 5000, y: 5000, w: 100, h: 50 });
  assert.equal(longe.x + longe.w / 2, 1250);
  assert.equal(longe.y + longe.h / 2, 905);
  const perto = limitar({ x: 0, y: 0, w: 1, h: 2 });
  assert.ok(Math.abs(perto.w - 1300 / 28) < 1e-9);
  assert.ok(Math.abs(perto.h / perto.w - 2) < 1e-9);
});

test('visão completa: a cidade inteira cabe na área do mapa, centralizada', () => {
  const alto = encaixar(CIDADE, 1);       // área quadrada: cresce na altura
  assert.equal(alto.w, 1300); assert.equal(alto.h, 1300); assert.equal(alto.y + alto.h / 2, CIDADE.y + CIDADE.h / 2);
  const largo = encaixar(CIDADE, 0.5);    // área larga: cresce na largura
  assert.equal(largo.h, 960); assert.equal(largo.w, 1920);
});
