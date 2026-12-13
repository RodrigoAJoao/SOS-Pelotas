// Refaz as imagens do deck a partir do app: o logo (sos.svg) e os ícones das
// quatro abas do cidadão (tabela "strokes" do morador.html).
// Uso, na raiz do repositório:  node pitch/assets/gerar.js
// Precisa do Playwright com o Chromium. Depois, apare as margens do logo se o
// desenho mudar (o deck usa a proporção 1420 x 515 das imagens atuais).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const raiz = path.resolve(__dirname, '..', '..');
const app = path.join(raiz, 'sos-pelotas', 'public');
const saida = __dirname;

(async () => {
  const html = fs.readFileSync(path.join(app, 'morador.html'), 'utf8');
  const bloco = html.match(/const strokes=\{[\s\S]*?\n\}/);
  if (!bloco) throw new Error('tabela "strokes" não encontrada no morador.html');
  const strokes = new Function(bloco[0] + '; return strokes;')();
  const icone = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${strokes[k]}"/></svg>`;

  const navegador = await chromium.launch();
  const pagina = await (await navegador.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const desenha = async (nome, svg, w, h, cor, apara) => {
    await pagina.setContent(`<html><body style="margin:0;background:transparent"><div id="x" style="width:${w}px;height:${h}px;color:${cor}">${svg}</div></body></html>`);
    await pagina.addStyleTag({ content: '#x svg{width:100%;height:100%;display:block}' });
    const opcoes = { path: path.join(saida, nome + '.png'), omitBackground: true };
    if (apara) await pagina.screenshot({ ...opcoes, clip: apara });
    else await pagina.locator('#x').screenshot(opcoes);
  };

  // abas do app do cidadão: Alertas, Mapa, Contatos e Abrigo
  const abas = { warn: 'icone-alertas', map: 'icone-mapa', call: 'icone-contatos', home: 'icone-abrigo' };
  for (const [k, nome] of Object.entries(abas)) {
    if (!strokes[k]) throw new Error('ícone ausente no app: ' + k);
    await desenha(nome, icone(k), 384, 384, '#a47916');
  }

  // logo: sobre fundo claro (como no cabeçalho) e sobre o marinho (como no ícone do app)
  const logo = fs.readFileSync(path.join(app, 'sos.svg'), 'utf8');
  const escuro = logo.replace(/fill="#102B45"/i, 'fill="#ffffff"').replace(/fill="#B18117"/i, 'fill="#d9a536"');
  if (escuro === logo) throw new Error('cores do logo não encontradas no sos.svg');
  const apara = { x: 10, y: 81, width: 1420, height: 515 };   // tira a margem vazia do desenho
  await desenha('logo-sos-claro', logo, 1440, 640, '#102b45', apara);
  await desenha('logo-sos-escuro', escuro, 1440, 640, '#ffffff', apara);
  await navegador.close();
  console.log('imagens gravadas em', saida);
})();
