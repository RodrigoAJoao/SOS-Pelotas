// Converte a resposta do OpenStreetMap (Overpass) em dados/locais_osm.json: postos de combustível,
// igrejas e mercados de Pelotas, no formato dos locais do app: [tipo, nome, bairro, x, y, 0].
// O gerar-paginas.mjs junta esta lista aos locais de referência (escolas e saúde).
// Dados © colaboradores do OpenStreetMap, licença ODbL (https://www.openstreetmap.org/copyright).
//
// Consulta usada (https://overpass-api.de/api/interpreter), caixa da área do mapa do app:
//   [out:json][timeout:90];(
//   nwr["amenity"="fuel"](-31.812,-52.489,-31.624,-52.189);
//   nwr["amenity"="place_of_worship"]["religion"="christian"](-31.812,-52.489,-31.624,-52.189);
//   nwr["shop"="supermarket"](-31.812,-52.489,-31.624,-52.189);
//   );out center tags;
//
// Rodar em sos-pelotas/: node dados/gerar_locais_osm.mjs <resposta-overpass.json>
import fs from 'node:fs'

const entrada = process.argv[2]
if (!entrada) { console.error('uso: node dados/gerar_locais_osm.mjs <resposta-overpass.json>'); process.exit(1) }
const osm = JSON.parse(fs.readFileSync(entrada, 'utf8'))

const idx = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')
function geoDoLancador() {
  const i = idx.indexOf('"zones":['); const k = idx.lastIndexOf('{', i); let d = 0, j = k
  for (; j < idx.length; j++) {
    const c = idx[j]
    if (c === '"') { j++; while (idx[j] !== '"') { if (idx[j] === '\\') j++; j++ } continue }
    if (c === '{') d++; else if (c === '}') { d--; if (!d) break }
  }
  return JSON.parse(idx.slice(k, j + 1))
}
const zonas = geoDoLancador().zones.filter(z => z.name !== 'Vazio Urbano').map(z => ({
  code: z.code, box: z.box,
  pts: z.shape.replace(/^M|Z$/g, '').trim().split(/\s+/).map(p => p.split(',').map(Number))
}))
function dentro(x, y, v) {
  let ok = false
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
    const [xi, yi] = v[i], [xj, yj] = v[j]
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ok = !ok
  }
  return ok
}
const bairroDe = (x, y) => zonas.find(z => x >= z.box[0] && x <= z.box[0] + z.box[2] && y >= z.box[1] && y <= z.box[1] + z.box[3] && dentro(x, y, z.pts))?.code

const TIPO = t => t.amenity === 'fuel' ? 'Posto de combustível' : t.amenity === 'place_of_worship' ? 'Igreja' : t.shop === 'supermarket' ? 'Mercado' : null
const saida = [], vistos = new Set()
let semNome = 0, fora = 0
for (const e of osm.elements) {
  const t = e.tags || {}, tipo = TIPO(t)
  const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon
  if (!tipo || lat == null || lon == null) continue
  const nome = (t.name || (t.brand ? (tipo === 'Posto de combustível' ? 'Posto ' : '') + t.brand : '')).trim()
  if (!nome) { semNome++; continue }
  const x = Math.round((lon + 52.477) * 4340 * 100) / 100, y = Math.round((-31.635 - lat) * 5100 * 100) / 100
  const code = bairroDe(x, y)
  if (!code) { fora++; continue }
  const chave = tipo + '|' + nome.toLowerCase() + '|' + Math.round(x / 3) + '|' + Math.round(y / 3)
  if (vistos.has(chave)) continue
  vistos.add(chave)
  saida.push([tipo, nome.toUpperCase(), code, x, y, 0])
}
saida.sort((a, b) => a[0].localeCompare(b[0], 'pt-BR') || a[1].localeCompare(b[1], 'pt-BR'))
fs.writeFileSync(new URL('./locais_osm.json', import.meta.url), JSON.stringify({
  fonte: 'OpenStreetMap (Overpass API)', licenca: 'ODbL · © colaboradores do OpenStreetMap',
  consultado_em: new Date().toISOString().slice(0, 10), locais: saida
}) + '\n')
const c = {}; for (const l of saida) c[l[0]] = (c[l[0]] || 0) + 1
console.log('ok', saida.length, c, '| sem nome:', semNome, '| fora dos bairros do mapa:', fora)
