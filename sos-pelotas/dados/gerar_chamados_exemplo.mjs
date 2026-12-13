// Gera public/dados/exemplo/chamados.json: chamados de ajuda FICTÍCIOS para a demonstração
// (aba Mapa e aba Info do gestor). Nenhum dado real; os bairros vêm do mapa do app.
// Formato proposto para a futura integração com a triagem por WhatsApp (Coinpel).
// Rodar a partir de sos-pelotas/: node dados/gerar_chamados_exemplo.mjs
import fs from 'node:fs'

const idx = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')
function geoDoLancador() {
  const i = idx.indexOf('"zones":['); if (i < 0) throw new Error('geo não encontrado em index.html')
  const k = idx.lastIndexOf('{', i); let d = 0, j = k
  for (; j < idx.length; j++) {
    const c = idx[j]
    if (c === '"') { j++; while (idx[j] !== '"') { if (idx[j] === '\\') j++; j++ } continue }
    if (c === '{') d++; else if (c === '}') { d--; if (!d) break }
  }
  return JSON.parse(idx.slice(k, j + 1))
}
const zonas = new Map(geoDoLancador().zones.map(z => [z.code, z]))

// gerador determinístico (mesma saída a cada execução)
let semente = 20261213
const rnd = () => { semente = (semente * 1664525 + 1013904223) % 4294967296; return semente / 4294967296 }
const sorteia = pesos => { const t = pesos.reduce((a, [, p]) => a + p, 0); let r = rnd() * t; for (const [v, p] of pesos) { if ((r -= p) < 0) return v } return pesos[0][0] }

const PRIOR_DO_TIPO = {
  'Pessoa ilhada': [['critica', 8], ['alta', 2]],
  'Risco de desabamento': [['critica', 4], ['alta', 5], ['media', 1]],
  'Destelhamento': [['alta', 4], ['media', 5], ['baixa', 2]],
  'Água dentro de casa': [['alta', 3], ['media', 5], ['baixa', 2]],
  'Árvore caída': [['alta', 2], ['media', 4], ['baixa', 4]],
  'Sem energia': [['media', 3], ['baixa', 6], ['alta', 1]],
  'Precisa de abrigo': [['critica', 2], ['alta', 5], ['media', 3]]
}
const EVENTOS = [
  { ano: 2024, inicio: '2024-05-04', dias: 20, n: 90, status: 'concluido',
    tipos: [['Água dentro de casa', 10], ['Pessoa ilhada', 4], ['Precisa de abrigo', 5], ['Sem energia', 3], ['Risco de desabamento', 1]],
    bairros: [['SG.3.2', 9], ['SG.3.3', 6], ['SG.3.6', 6], ['CE.4.3', 5], ['FR.6.2', 6], ['FR.4.3', 3], ['LA.3.4', 8], ['AR.3.7', 3]] },
  { ano: 2025, inicio: '2025-06-18', dias: 6, n: 32, status: 'concluido',
    tipos: [['Árvore caída', 5], ['Sem energia', 5], ['Destelhamento', 4], ['Água dentro de casa', 3]],
    bairros: [['TV.3.3', 4], ['TV.3.4', 3], ['TV.5.5', 4], ['AR.3.3', 3], ['AR.3.5', 3], ['FR.2.4', 3], ['SG.3.2', 2]] },
  { ano: 2026, inicio: '2026-08-06', dias: 5, n: 52, status: 'concluido',
    tipos: [['Destelhamento', 10], ['Árvore caída', 4], ['Risco de desabamento', 2], ['Sem energia', 3], ['Precisa de abrigo', 2]],
    bairros: [['FR.1.4', 6], ['FR.2.4', 5], ['TV.5.5', 5], ['TV.4.1', 4], ['AR.4.2', 4], ['AR.3.5', 3]] },
  { ano: 2026, inicio: '2026-12-12', dias: 2, n: 34, status: 'aberto',
    tipos: [['Água dentro de casa', 6], ['Pessoa ilhada', 1], ['Destelhamento', 3], ['Árvore caída', 4], ['Sem energia', 5], ['Precisa de abrigo', 1]],
    bairros: [['SG.3.2', 7], ['SG.3.3', 4], ['SG.3.6', 2], ['CE.4.3', 3], ['FR.6.2', 3], ['LA.3.4', 5], ['AR.3.7', 2], ['TV.5.5', 2], ['AR.3.3', 2], ['FR.2.4', 1]] }
]

const chamados = []
const seq = {}
for (const ev of EVENTOS) {
  const t0 = Date.parse(ev.inicio + 'T00:00:00-03:00')
  for (let i = 0; i < ev.n; i++) {
    const code = sorteia(ev.bairros), z = zonas.get(code)
    if (!z) throw new Error('bairro inexistente no mapa: ' + code)
    const tipo = sorteia(ev.tipos), prioridade = sorteia(PRIOR_DO_TIPO[tipo])
    const aberto = new Date(t0 + rnd() * ev.dias * 864e5)
    const n = seq[ev.ano] = (seq[ev.ano] || 0) + 1
    const status = ev.status === 'concluido' ? 'concluido' : (rnd() < 0.35 ? 'em_atendimento' : 'aberto')
    // posição aproximada dentro do bairro (x, y na projeção do mapa do app)
    const x = Math.round((z.x + (rnd() - 0.5) * z.box[2] * 0.5) * 10) / 10
    const y = Math.round((z.y + (rnd() - 0.5) * z.box[3] * 0.5) * 10) / 10
    chamados.push({
      protocolo: `EX-${ev.ano}-${String(n).padStart(4, '0')}`,
      aberto_em: aberto.toISOString(),
      bairro: code, bairro_nome: z.name,
      x, y,
      tipo, prioridade, status,
      pessoas: 1 + Math.floor(rnd() * 5),
      origem: 'WhatsApp · triagem (exemplo)'
    })
  }
}
chamados.sort((a, b) => a.aberto_em.localeCompare(b.aberto_em))
const saida = new URL('../public/dados/exemplo/chamados.json', import.meta.url)
fs.writeFileSync(saida, JSON.stringify({
  exemplo: true,
  aviso: 'Chamados fictícios para demonstração. Nenhum dado real.',
  gerado_em: new Date().toISOString().slice(0, 10),
  prioridades: ['critica', 'alta', 'media', 'baixa'],
  chamados
}, null, 1) + '\n')
console.log('ok', chamados.length, 'chamados;', chamados.filter(c => c.status !== 'concluido').length, 'abertos')
