import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ler = (f) => fs.readFileSync(new URL('../../public/' + f, import.meta.url), 'utf8');

// ---- mapa do guia e do acompanhamento (public/js/rotas.js): botões + − ◎ iguais aos dos outros mapas ----
// rotas.js roda no navegador; aqui um DOM e um MapLibre mínimos, só com o que mapa() usa.
function elemento(tag) {
  const el = {
    tag, className: '', innerHTML: '', textContent: '', style: {}, filhos: [], ouvintes: {},
    classList: { add() {} }, clientWidth: 300,
    setAttribute() {}, appendChild(f) { el.filhos.push(f); return f },
    addEventListener(tipo, fn) { el.ouvintes[tipo] = fn },
  };
  return el;
}
function montarRotas() {
  const chamadas = [];
  class MapaFalso {
    constructor() { this.zoom = 12 }
    on(ev, fn) { if (ev === 'load') fn() }
    zoomIn(_o, dados) { chamadas.push(['mais', dados]) }
    zoomOut(_o, dados) { chamadas.push(['menos', dados]) }
    getZoom() { return this.zoom }
    easeTo(o) { chamadas.push(['centralizar', o]) }
    fitBounds(b) { chamadas.push(['enquadrar', b]) }
    addSource() {} addLayer() {} getSource() { return { setData() {} } }
  }
  const caixa = {
    document: { createElement: elemento, head: elemento('head') },
    maplibregl: { Map: MapaFalso, Marker: class { setLngLat() { return this } addTo() { return this } remove() {} } },
    eloMapaBase: { estilo: async () => ({}) },
  };
  caixa.window = caixa;
  vm.runInNewContext(ler('js/rotas.js'), caixa);
  return { rotas: caixa.eloRotas, chamadas };
}
const clicar = (botoes, mz) => botoes.ouvintes.click({
  target: { closest: () => ({ dataset: { mz } }) }, preventDefault() {}, stopPropagation() {},
});
const botoesDe = (container) => container.filhos.find((f) => /\bzoom\b/.test(f.className));

test('mapa do guia: quadrinho + − ◎ no canto, com as mesmas classes dos outros mapas', async () => {
  const { rotas, chamadas } = montarRotas();
  const container = elemento('div');
  let centralizou = 0;
  const api = await rotas.mapa(container, { centralizar: () => centralizou++, rotuloCentro: 'Centralizar em mim ou ver a rota' });
  assert.ok(api);
  const botoes = botoesDe(container);
  assert.ok(botoes, 'faltou o quadrinho de botões');
  assert.match(botoes.className, /\bzoom\b/);
  assert.match(botoes.className, /\beloZoom\b/);
  assert.match(botoes.innerHTML, /data-mz="mais"[^>]*aria-label="Aproximar"/);
  assert.match(botoes.innerHTML, /data-mz="menos"[^>]*aria-label="Afastar"/);
  assert.match(botoes.innerHTML, /data-mz="centro"[^>]*aria-label="Centralizar em mim ou ver a rota"/);
  clicar(botoes, 'mais');
  clicar(botoes, 'menos');
  clicar(botoes, 'centro');
  assert.deepEqual(chamadas.map((c) => c[0]), ['mais', 'menos']);
  assert.equal(chamadas[0][1].botao, true); // o guia sabe que o zoom foi da pessoa
  assert.equal(centralizou, 1);
});

test('mapa sem função de centralizar: ◎ enquadra a última rota desenhada', async () => {
  const { rotas, chamadas } = montarRotas();
  const container = elemento('div');
  const api = await rotas.mapa(container);
  await api.rota([[100, 100], [200, 300]]);
  clicar(botoesDe(container), 'centro');
  assert.equal(chamadas.at(-1)[0], 'enquadrar');
});

test('mapa só de leitura (não interativo): sem botões', async () => {
  const { rotas } = montarRotas();
  const container = elemento('div');
  await rotas.mapa(container, { interativo: false });
  assert.equal(botoesDe(container), undefined);
});

// ---- abas do cidadão: Abrigo e Guia juntas ----
test('cidadão: sem a aba Guia; o guia abre no topo da aba Abrigo', () => {
  const morador = ler('morador.html');
  assert.match(morador, /:\['Alertas','Mapa','Situação','Contatos','Abrigo'\],navLabels/);
  assert.doesNotMatch(morador, /'Abrigo','Guia'/);
  assert.match(morador, /\[home,mapScreen,report,contacts,shelterPage\]/);
  assert.doesNotMatch(morador, /function guiaPage\(/);
  // o espaço do guia fica dentro da página de abrigos, antes da lista
  const abrigo = morador.slice(morador.indexOf('function shelterPage(){'), morador.indexOf('function houseForm(){'));
  assert.match(abrigo, /<div id="eloGuiaVaga"><\/div><div class="singleColumn">/);
  assert.match(ler('js/guia.js'), /const PAGINA = 4\b/);
  // a barra de baixo tem uma coluna por aba visível (4), sem espaço vazio à direita
  assert.match(morador, /#elo\{--tabs:4\}/);
});

test('gestor: continua com as abas Trajetos e Métricas', () => {
  const gestor = ler('gestor.html');
  assert.match(gestor, /navLabels=isManager\?\[[^\]]*'Trajetos','Métricas'/);
});
