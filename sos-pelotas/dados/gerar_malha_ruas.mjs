// Converte as ruas do OpenStreetMap (resposta da Overpass) em public/dados/malha_ruas.json, a malha que o guia
// do cidadão usa para traçar o caminho até um abrigo ou ponto de apoio sem internet (public/js/rotas.js).
// Dados © colaboradores do OpenStreetMap, licença ODbL (https://www.openstreetmap.org/copyright).
//
// Consulta usada (https://overpass-api.de/api/interpreter), mesma caixa de dados/gerar_locais_osm.mjs:
//   [out:json][timeout:120];
//   way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|
//     pedestrian|footway|path|track|steps|cycleway|motorway_link|trunk_link|primary_link|secondary_link|
//     tertiary_link|road)$"](-31.812,-52.489,-31.624,-52.189);
//   out body qt;>;out skel qt;
//
// Rodar em sos-pelotas/: node dados/gerar_malha_ruas.mjs <resposta-overpass.json> [mais respostas...]
// (se a Overpass cortar a resposta, baixe os nós que faltaram com node(id:...) e passe os dois arquivos)
//
// Formato da saída (compacto; coordenadas do app x100, em diferenças sucessivas):
//   { fonte, escala: 100, nomes: [...], nos: [dx0, dy0, dx1, dy1, ...], vias: [[nome, flags, no0, +d1, +d2, ...], ...] }
//   flags: 1 carro, 2 a pé, 4 mão única para carro (no sentido dos nós); bits 3-5: classe de velocidade (rotas.js)
import fs from 'node:fs'

const entradas = process.argv.slice(2)
if (!entradas.length) { console.error('uso: node dados/gerar_malha_ruas.mjs <resposta-overpass.json> [mais respostas...]'); process.exit(1) }
const partes = entradas.map(f => JSON.parse(fs.readFileSync(f, 'utf8')))
const osm = { osm3s: partes[0].osm3s, elements: partes.flatMap(p => p.elements) }

const KX = 4340, KY = 5100, LON0 = -52.477, LAT0 = -31.635
const SEM_CARRO = new Set(['pedestrian', 'footway', 'path', 'steps', 'cycleway'])
const SEM_PE = new Set(['motorway', 'motorway_link'])
// índice em VEL de rotas.js: [10, 15, 20, 30, 40, 50, 60, 80] km/h
const CLASSE = { motorway: 7, trunk: 6, primary: 5, secondary: 5, tertiary: 4, motorway_link: 4, trunk_link: 4, primary_link: 4,
  secondary_link: 4, tertiary_link: 4, unclassified: 3, residential: 3, road: 3, living_street: 1, service: 2, track: 1 }

const coord = new Map()
for (const e of osm.elements) if (e.type === 'node') coord.set(e.id, [Math.round((e.lon - LON0) * KX * 100), Math.round((LAT0 - e.lat) * KY * 100)])

const vias = []
let semAcesso = 0, semCoord = 0
for (const e of osm.elements) {
  if (e.type !== 'way' || !Array.isArray(e.nodes) || e.nodes.length < 2) continue
  const t = e.tags || {}, hw = t.highway
  const fechado = ['no', 'private'].includes(t.access)
  let carro = !SEM_CARRO.has(hw) && !fechado && t.motor_vehicle !== 'no' && t.motorcar !== 'no'
  let pe = !SEM_PE.has(hw) && t.foot !== 'no' && (!fechado || ['yes', 'designated', 'permissive'].includes(t.foot))
  if (!carro && !pe) { semAcesso++; continue }
  let mao = carro && (['yes', 'true', '1'].includes(t.oneway) || t.junction === 'roundabout')
  const todos = carro && t.oneway === '-1' ? e.nodes.slice().reverse() : e.nodes
  if (carro && t.oneway === '-1') mao = true
  const nome = (t.name || t.ref || '').trim()
  const flags = (carro ? 1 : 0) | (pe ? 2 : 0) | (mao ? 4 : 0) | ((CLASSE[hw] ?? 0) << 3)
  // nó sem coordenada (resposta incompleta) corta a via ali, em vez de ligar pontos que não são vizinhos
  let trecho = []
  for (const n of [...todos, null]) {
    if (n !== null && coord.has(n)) { trecho.push(n); continue }
    if (n !== null) semCoord++
    if (trecho.length >= 2) vias.push({ nome, flags, nos: trecho })
    trecho = []
  }
}

// só o maior pedaço conectado da malha (pedaços soltos, como pátios fechados, dariam rota impossível)
const pai = new Map()
const raiz = a => { while (pai.get(a) !== a) { pai.set(a, pai.get(pai.get(a))); a = pai.get(a) } return a }
for (const v of vias) for (const n of v.nos) if (!pai.has(n)) pai.set(n, n)
for (const v of vias) for (let i = 1; i < v.nos.length; i++) { const a = raiz(v.nos[i - 1]), b = raiz(v.nos[i]); if (a !== b) pai.set(a, b) }
const tamanho = new Map()
for (const n of pai.keys()) { const r = raiz(n); tamanho.set(r, (tamanho.get(r) || 0) + 1) }
const maior = [...tamanho].sort((a, b) => b[1] - a[1])[0][0]
const ficam = vias.filter(v => raiz(v.nos[0]) === maior)

// numeração dos nós na ordem em que aparecem (os de uma via ficam seguidos: diferenças pequenas)
const indice = new Map(), ordem = []
for (const v of ficam) for (const n of v.nos) if (!indice.has(n)) { indice.set(n, ordem.length); ordem.push(n) }
const nos = []
let px = 0, py = 0
for (const n of ordem) { const [x, y] = coord.get(n); nos.push(x - px, y - py); px = x; py = y }
const nomes = [''], idNome = new Map([['', 0]])
const saida = ficam.map(v => {
  if (!idNome.has(v.nome)) { idNome.set(v.nome, nomes.length); nomes.push(v.nome) }
  const ids = v.nos.map(n => indice.get(n))
  const linha = [idNome.get(v.nome), v.flags, ids[0]]
  for (let i = 1; i < ids.length; i++) linha.push(ids[i] - ids[i - 1])
  return linha
})
const data = String(osm.osm3s?.timestamp_osm_base || '').slice(0, 10)
const json = { fonte: '© colaboradores do OpenStreetMap (ODbL)' + (data ? ' · dados de ' + data.split('-').reverse().join('/') : ''), escala: 100, nomes, nos, vias: saida }
const destino = new URL('../public/dados/malha_ruas.json', import.meta.url)
fs.writeFileSync(destino, JSON.stringify(json))
console.log(`malha_ruas.json: ${saida.length} vias, ${ordem.length} nós, ${nomes.length - 1} nomes; ${vias.length - ficam.length} vias fora do pedaço principal; ${semAcesso} sem acesso; ${semCoord} nós sem coordenada; ${(fs.statSync(destino).size / 1024).toFixed(0)} KB`)
