import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// public/js/ligacoes.js roda no navegador, dentro do iframe do app; aqui janela, documento e clique simulados.
const codigo = fs.readFileSync(new URL('../../public/js/ligacoes.js', import.meta.url), 'utf8');

function carregar({ apk = false, dentroDoIframe = true } = {}) {
  let ouvinte = null;
  const topo = { location: { href: 'https://sos.pelotas.workers.dev/' } };
  const janela = {
    ELO_APK: apk,
    document: { addEventListener: (tipo, fn) => { if (tipo === 'click') ouvinte = fn } },
  };
  janela.window = janela;
  janela.top = dentroDoIframe ? topo : janela;
  vm.runInNewContext(codigo, janela);
  const clicar = (href, extra = {}) => {
    const ev = {
      button: 0, defaultPrevented: false, ...extra,
      target: { closest: () => ({ getAttribute: () => href }) },
      preventDefault() { this.defaultPrevented = true },
    };
    if (ouvinte) ouvinte(ev);
    return ev;
  };
  return { clicar, topo, temOuvinte: () => Boolean(ouvinte) };
}

test('site e PWA: link de ligação abre na janela principal, e não dentro do iframe', () => {
  const { clicar, topo } = carregar();
  const ev = clicar('tel:193');
  assert.equal(ev.defaultPrevented, true);
  assert.equal(topo.location.href, 'tel:193');
});

test('APK: o link de ligação segue normal (o Android já abre o discador)', () => {
  const { clicar, topo, temOuvinte } = carregar({ apk: true });
  assert.equal(temOuvinte(), false);
  clicar('tel:193');
  assert.equal(topo.location.href, 'https://sos.pelotas.workers.dev/');
});

test('outros links, cliques com tecla e página fora do iframe não mudam', () => {
  const { clicar, topo } = carregar();
  assert.equal(clicar('https://wa.me/5553997007575').defaultPrevented, false);
  assert.equal(clicar('tel:193', { ctrlKey: true }).defaultPrevented, false);
  assert.equal(clicar('tel:javascript:alert(1)').defaultPrevented, false); // só números
  assert.equal(topo.location.href, 'https://sos.pelotas.workers.dev/');
  const fora = carregar({ dentroDoIframe: false });
  assert.equal(fora.clicar('tel:193').defaultPrevented, false);
});
