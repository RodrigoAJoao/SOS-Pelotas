import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// public/js/situacao.js (tela inicial do gestor) roda no navegador; sem tela, só expõe o agrupamento dos avisos do INMET.
const codigo = fs.readFileSync(new URL('../../public/js/situacao.js', import.meta.url), 'utf8');
const janela = {};
janela.window = janela;
vm.runInNewContext(codigo, janela);
const { agruparInmet } = janela.eloSituacao;

const riscos = ['Chuva entre 30 e 60 mm/h, ventos intensos (60-100 km/h).'];
const instrucoes = ['Não se abrigue debaixo de árvores.', 'Defesa Civil: 199.'];
const aviso = (id, severidade, inicio, fim, extra = {}) => ({ id, evento: 'Tempestade', severidade, inicio, fim, riscos, instrucoes, ...extra });

test('avisos iguais em períodos seguidos viram um cartão só, com os períodos em ordem', () => {
  const avs = [
    aviso('56692', 'Perigo Potencial', '2026-12-13 08:35', '2026-12-14 23:59', { riscos: ['Chuva até 50 mm/dia.'] }),
    aviso('56700', 'Perigo', '2026-12-14 00:00', '2026-12-14 12:00'),
    aviso('56694', 'Perigo', '2026-12-13 08:45', '2026-12-13 23:59'),
  ];
  const grupos = agruparInmet(avs);
  assert.equal(grupos.length, 2);
  assert.equal(grupos[0].itens.length, 1); // Perigo Potencial, com riscos diferentes: cartão próprio
  assert.deepEqual([...grupos[1].itens.map((x) => x.av.id)], ['56694', '56700']); // do primeiro início ao último
  assert.deepEqual([...grupos[1].itens.map((x) => x.k)], [2, 1]); // índices originais, para o "Publicar como alerta"
});

test('mesma severidade mas riscos ou instruções diferentes: cartões separados', () => {
  const grupos = agruparInmet([
    aviso('1', 'Perigo', '2026-12-13 08:00', '2026-12-13 20:00'),
    aviso('2', 'Perigo', '2026-12-14 08:00', '2026-12-14 20:00', { instrucoes: ['Outra instrução.'] }),
  ]);
  assert.equal(grupos.length, 2);
});

test('mesmos riscos mas com buraco entre os períodos: cartões separados (o alerta não cobre o intervalo sem aviso)', () => {
  const grupos = agruparInmet([
    aviso('10', 'Perigo', '2026-12-13 08:00', '2026-12-13 23:59'),
    aviso('11', 'Perigo', '2026-12-14 00:00', '2026-12-14 12:00'), // encosta no anterior: mesmo cartão
    aviso('12', 'Perigo', '2026-12-15 09:00', '2026-12-15 18:00'), // outro dia, com buraco: cartão próprio
  ]);
  assert.deepEqual([...grupos.map((g) => [...g.itens.map((x) => x.av.id)])], [['10', '11'], ['12']]);
});

test('alertas do gestor no tema do cidadão: gravidade e tipo no título; a página do cidadão não muda', () => {
  const ler = (f) => fs.readFileSync(new URL('../../public/' + f, import.meta.url), 'utf8');
  const gestor = ler('gestor.html'), morador = ler('morador.html');
  // alerta publicado: mesmo cartão (brief levelN) e título "Gravidade X · Tipo · Área"
  assert.match(gestor, /<div class="bullet brief\$\{last\(v\)\.severity\?' level'\+last\(v\)\.severity:''\}"/);
  assert.match(gestor, /class="bulletTitulo">\$\{ic\('warn',18\)\}Gravidade \$\{\(severities/);
  assert.doesNotMatch(morador, /bulletTitulo/);
  // aviso do INMET: cartão brief com "Gravidade X · Tipo" e "Aviso do INMET · evento · cor"
  assert.match(codigo, /<article class="brief es-brief\$\{sev \? ' level' \+ sev : ''\}">/);
  assert.match(codigo, /Aviso do INMET · \$\{esc\(av\.evento/);
});
