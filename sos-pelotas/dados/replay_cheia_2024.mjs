// Elo (HackaPel 2026) - réplica da cheia de maio de 2024 no fluxo real do app.
//
// Publica um alerta de inundação marcado como EXERCÍCIO com o nível do pico de 2024, pede a análise
// de impacto ao servidor (com a IA, se configurada), aprova, e confere tudo contra os dados:
//   - a lista de regiões contra o cenario.json (que bate com os dados brutos: auditar_cheia_2024.py)
//   - cada número do texto da IA contra os fatos calculados pelo código
//   - a frase "Seu local" para bairros que alagaram e que não alagaram em 2024
// No fim devolve ao servidor a lista de alertas que já estava lá (use --manter para deixar o
// alerta da réplica publicado e conferir a tela do cidadão no navegador).
//
// Uso, com o servidor ligado (npm start):
//   node dados/replay_cheia_2024.mjs            # nível 3,1 m (pico de 27/05/2024: 3,06 a 3,12 m)
//   node dados/replay_cheia_2024.mjs 2.3        # nível do dia do alerta da prefeitura (07/05/2024: 2,34 m)
//   node dados/replay_cheia_2024.mjs 3.1 --manter
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ELO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const NIVEL = Number(args.find((a) => !a.startsWith('--')) ?? 3.1);
const MANTER = args.includes('--manter');
const API = process.env.ELO_API ?? 'http://127.0.0.1:8787';
const ID = 90;

const j = async (metodo, rota, corpo) => {
  const r = await fetch(API + rota, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined });
  const t = await r.text();
  let d; try { d = JSON.parse(t); } catch { d = t; }
  return { status: r.status, d };
};
const pad = (n) => String(n).padStart(2, '0');
const local = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
let falhas = 0;
const confere = (ok, msg) => { console.log(ok ? '  OK  ' : '  FALHA', msg); if (!ok) falhas++; };

const cen = JSON.parse(fs.readFileSync(path.join(ELO, 'public/dados/cenario.json'), 'utf8'));
const hist = JSON.parse(fs.readFileSync(path.join(ELO, 'public/dados/historico_alagamentos.json'), 'utf8'));
const i = cen.niveis_m.findIndex((n) => Math.abs(n - NIVEL) < 1e-9);
if (i < 0) { console.log('Use um nível da tabela do cenário (1,0 a 4,0 m, de 0,1 em 0,1).'); process.exit(2); }

const original = (await j('GET', '/api/estado')).d.alertas ?? [];
if (original.some((x) => x.id === ID)) { console.log(`Já existe um alerta ${ID} no servidor; nada foi feito.`); process.exit(2); }
const ate = local(new Date(Date.now() + 24 * 3600e3));
const alerta = { id: ID, kind: 0, code: 'all', until: ate, closed: false, versions: [{
  code: 'all', source: 'EXERCÍCIO · réplica da cheia de maio de 2024', until: ate, severity: 3, level_m: NIVEL,
  action: 'Réplica para auditoria com o nível do Canal São Gonçalo em maio de 2024.', time: new Date().toISOString() }] };

try {
  console.log(`Alertas que já estavam no servidor: ${original.length} (voltam no fim)`);
  confere((await j('PUT', '/api/alertas', [...original, alerta])).status === 200, `alerta de exercício publicado com nível ${NIVEL} m`);

  const t0 = Date.now();
  const imp = await j('POST', '/api/impacto', { alerta_id: ID });
  confere(imp.status === 200, `análise gerada em ${((Date.now() - t0) / 1000).toFixed(1)} s (origem: ${imp.d.origem}, modelo: ${imp.d.modelo ?? '-'})`);
  const a = imp.d.analise;

  // 1. a lista = bairros com domicílio até o nível OU que alagaram na cheia de 2024
  const cheia = new Set(hist.eventos.filter((e) => e.tipo === 'cheia').flatMap((e) => e.zonas));
  const esperados = cen.bairros.filter((b) => b.fora_dique[i] + b.atras_dique[i] > 0 || b.alagou_2024 > 0 || cheia.has(b.code));
  confere(a.total_regioes === esperados.length, `regiões na lista: app ${a.total_regioes}, esperado ${esperados.length}`);
  confere(new Set(a.codigos).size === esperados.length && esperados.every((b) => a.codigos.includes(b.code)), 'mesmos bairros, um a um');
  for (const r of a.regioes) {
    const b = cen.bairros.find((x) => x.code === r.code);
    const ok = b && r.fora_dique === b.fora_dique[i] && r.atras_dique === b.atras_dique[i] && r.alagou_2024 === b.alagou_2024;
    confere(ok, `${r.nome}: ${r.fora_dique} fora + ${r.atras_dique} atrás do dique até ${NIVEL} m; ${r.alagou_2024} alagaram em 2024`);
  }

  // 2. números do texto da IA contra os fatos
  const norm = (s) => s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  const valores = new Set();
  for (const f of imp.d.fatos ?? []) for (const m of String(f.valor ?? '').matchAll(/\d+(?:[.,]\d+)*/g)) valores.add(norm(m[0]));
  const noTexto = [...String(imp.d.texto ?? '').matchAll(/\d+(?:[.,]\d+)*/g)].map((m) => norm(m[0]));
  const soltos = noTexto.filter((n) => !valores.has(n) && !valores.has(String(Number(n))));
  console.log('\nTexto:', imp.d.texto);
  console.log('Sugestões ao gestor (não vão ao cidadão):', JSON.stringify(imp.d.sugestoes));
  confere(imp.d.conferencia?.ok === true, 'conferência do servidor aprovou o texto');
  confere(soltos.length === 0, `números do texto que não estão nos fatos: ${soltos.length ? soltos.join(', ') : 'nenhum'}`);

  // 3. aprovação e o que o cidadão recebe
  const ap = await j('POST', '/api/impacto/aprovar', { id: imp.d.id, aprovado_por: 'Réplica 2024 (teste)' });
  confere(ap.status === 200, 'análise aprovada');
  const pub = (await j('GET', '/api/estado')).d.impactos?.[String(ID)];
  confere(Boolean(pub) && pub.codigos.length === esperados.length, `publicada para o cidadão com ${pub?.codigos?.length} códigos`);
  const cobre = (c) => (pub?.codigos ?? []).some((k) => k === c || c.startsWith(k + '.'));
  for (const b of cen.bairros.filter((x) => ['LA.3.4', 'FR.6.2', 'TV.5.2', 'TV.5.1', 'TV.2.2', 'CE.1.1'].includes(x.code))) {
    const alagou = b.alagou_2024 > 0;
    confere(cobre(b.code) === (alagou || b.fora_dique[i] + b.atras_dique[i] > 0),
      `Seu local ${b.nome}: ${cobre(b.code) ? 'na lista' : 'fora da lista'} (alagou em 2024: ${b.alagou_2024})`);
  }
} finally {
  if (MANTER) console.log(`\nAlerta ${ID} mantido. Para tirar: rode de novo sem --manter depois de apagá-lo no painel, ou devolva a lista original.`);
  else confere((await j('PUT', '/api/alertas', original)).status === 200, 'lista de alertas original devolvida ao servidor');
}
console.log(falhas ? `\n${falhas} conferência(s) falharam.` : '\nTodas as conferências passaram.');
process.exit(falhas ? 1 : 0);
