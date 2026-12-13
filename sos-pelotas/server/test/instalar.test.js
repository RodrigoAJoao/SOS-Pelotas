// Testes do aviso de instalação do PWA (public/js/instalar.js): quando mostrar no iPhone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = { window: {}, console };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../../public/js/instalar.js', import.meta.url), 'utf8'), ctx);
const { deveMostrar } = ctx.window.eloInstalar;

const SAFARI_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const CHROME_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';

test('mostra o passo a passo no Safari do iPhone (e do iPad)', () => {
  assert.equal(deveMostrar({ ua: SAFARI_IPHONE }), 'ios');
  assert.equal(deveMostrar({ ua: IPAD_DESKTOP }), 'ios');
});

test('dispensado volta a aparecer depois de 14 dias; painel do gestor nunca mostra', () => {
  const agora = Date.parse('2026-12-13T12:00:00Z'), dia = 86_400_000;
  assert.equal(deveMostrar({ ua: SAFARI_IPHONE, dispensadoEm: agora - 3 * dia, agora }), null);
  assert.equal(deveMostrar({ ua: SAFARI_IPHONE, dispensadoEm: agora - 15 * dia, agora }), 'ios');
  assert.equal(deveMostrar({ ua: SAFARI_IPHONE, perfil: 'gestor' }), null);
  assert.equal(deveMostrar({ ua: SAFARI_IPHONE, perfil: 'gestor-app' }), null);
  assert.equal(deveMostrar({ ua: SAFARI_IPHONE, perfil: 'cidadao-app' }), 'ios');
});

test('não mostra já instalado, depois de dispensado, nem fora do Safari do iPhone', () => {
  assert.equal(deveMostrar({ ua: SAFARI_IPHONE, instalado: true }), null);
  assert.equal(deveMostrar({ ua: SAFARI_IPHONE, dispensadoEm: Date.now() }), null);
  assert.equal(deveMostrar({ ua: CHROME_IPHONE }), null);
  assert.equal(deveMostrar({ ua: ANDROID }), null); // no Android o Chrome oferece a instalação sozinho
  assert.equal(deveMostrar({ ua: MAC }), null);
  assert.equal(deveMostrar({}), null);
});
