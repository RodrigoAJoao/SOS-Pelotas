// fontes.js: leitura das fontes ao vivo (FURG/CIEX, INMET, rede da Defesa Civil RS) e cache.
// As duas estações de nível (FURG em cm, referência Imbituba; Colônia Z3 em m, referência não informada)
// NÃO são comparáveis. Nada aqui soma, compara ou mistura os dois valores.
// Sem acesso a disco no topo do módulo: o Worker da Cloudflare usa este arquivo e guarda o cache no KV.
// O servidor Node passa um arquivo (arquivoCache) ou um "armazém" { ler, gravar }.

export const URL_FURG = 'https://api-medidas-porto-7bni.onrender.com/dados/sensor_7';
export const URL_FURG_SERIE = `${URL_FURG}/grafico`; // últimos 5 dias, uma leitura a cada 30 min
export const REPETICOES_PARADA = 4; // o mesmo valor 4 vezes seguidas (2 h) = sensor parado
export const URL_INMET = 'https://apiprevmet3.inmet.gov.br/avisos/ativos';
export const URL_DCRS = 'https://redehidrometeorologica.defesacivil.rs.gov.br/graphql';
export const GEOCODE_PELOTAS = '4314407';
export const ESTACOES_DCRS = ['DCRS-00039', 'DCRS-00062'];

const MIN = 60_000;
const LIMITE_CHAMADA_MS = 20_000;
const LEITURA_ANTIGA_MS = 45 * MIN; // última leitura boa há mais que isso => "antigo"
const MEDICAO_ANTIGA_MS = 120 * MIN; // medição com carimbo muito atrás do relógio de Pelotas => "antigo"
const INTERVALOS = { furg: 10 * MIN, inmet: 15 * MIN, dcrs: 10 * MIN };
const NOVA_TENTATIVA_MS = 1 * MIN; // depois de falha (o serviço da FURG leva ~1 min para acordar)

// ---------- relógio de Pelotas ----------

const FORMATO_LOCAL = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
});

/** Hora de parede em Pelotas, "AAAA-MM-DDTHH:MM:SS", para um instante (ms). */
export function horaLocalPelotas(ms = Date.now()) {
  return FORMATO_LOCAL.format(new Date(ms)).replace(' ', 'T');
}

/**
 * Maior nível válido da série da FURG nas últimas 24 horas (a série já vem sem as repetições de sensor
 * parado). Devolve { valor_cm, medido_em } ou null.
 */
export function maiorNivel24h(serie, agoraLocal) {
  const t = relogioParaNumero(agoraLocal);
  if (!Number.isFinite(t)) return null;
  let melhor = null;
  for (const p of serie ?? []) {
    if (typeof p?.valor_cm !== 'number' || !(relogioParaNumero(p.data_hora_local) >= t - 24 * 3600e3)) continue;
    if (!melhor || p.valor_cm > melhor.valor_cm) melhor = p;
  }
  return melhor ? { valor_cm: melhor.valor_cm, medido_em: melhor.data_hora_local } : null;
}

/** Converte hora de parede ("AAAA-MM-DD HH:MM[:SS]") em número só para subtrair uma da outra. */
export function relogioParaNumero(texto) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(texto ?? ''));
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
}

const numero = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// ---------- FURG / CIEX ----------

/**
 * `data_hora` vem com "Z" mas é hora local de Pelotas: o "Z" é descartado, sem conversão de fuso.
 * `valor` em cm, referência Imbituba, estação Pelotas.
 */
export function interpretarFurg(bruto) {
  const dado = bruto?.dado;
  const valor = numero(dado?.valor);
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})/.exec(String(dado?.data_hora ?? ''));
  if (valor === null || !m) throw new Error('resposta da FURG fora do formato esperado');
  return { valor_cm: valor, data_hora_local: `${m[1]}T${m[2]}` };
}

/**
 * Série dos últimos 5 dias ([{data, valor}], "data" também em hora local com "Z" descartado).
 * Devolve [{data_hora_local, valor_cm}] em ordem de horário, sem horários repetidos.
 */
export function interpretarSerieFurg(bruto) {
  if (!Array.isArray(bruto)) throw new Error('série da FURG fora do formato esperado');
  const porHora = new Map();
  for (const p of bruto) {
    const valor = numero(p?.valor);
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})/.exec(String(p?.data ?? p?.data_hora ?? ''));
    if (valor !== null && m) porHora.set(`${m[1]}T${m[2]}`, valor);
  }
  return [...porHora].sort((a, b) => a[0].localeCompare(b[0])).map(([data_hora_local, valor_cm]) => ({ data_hora_local, valor_cm }));
}

/**
 * Sensor parado: a API continua carimbando horários novos, mas repete o mesmo valor. Numa sequência de
 * `minimo` ou mais valores iguais seguidos, só a primeira leitura é medição de verdade; as repetições saem.
 * Devolve { validos, parada }: `parada` descreve a sequência do fim da série, se houver.
 */
export function limparSerieFurg(serie, minimo = REPETICOES_PARADA) {
  const validos = [];
  let parada = null;
  for (let i = 0; i < serie.length;) {
    let j = i + 1;
    while (j < serie.length && serie[j].valor_cm === serie[i].valor_cm) j++;
    const repeticoes = j - i;
    if (repeticoes >= minimo) {
      validos.push(serie[i]);
      if (j === serie.length) parada = { desde: serie[i].data_hora_local, valor_cm: serie[i].valor_cm, repeticoes };
    } else {
      validos.push(...serie.slice(i, j));
    }
    i = j;
  }
  return { validos, parada };
}

/** Leitura mais recente + série: junta as duas e marca se o sensor está parado. */
export function combinarFurg(ultima, serieBruta) {
  if (!serieBruta) return { ...ultima, serie: [], parada: null };
  const serie = interpretarSerieFurg(serieBruta);
  const fim = serie[serie.length - 1];
  if (!fim || fim.data_hora_local < ultima.data_hora_local) serie.push({ data_hora_local: ultima.data_hora_local, valor_cm: ultima.valor_cm });
  const { validos, parada } = limparSerieFurg(serie);
  return { ...ultima, serie: validos, parada };
}

// ---------- INMET ----------

/** Converte "['frase 1', 'frase 2']" (ou lista de verdade, ou JSON) em lista de frases. */
export function textoParaLista(valor) {
  const limpar = (lista) => lista.map((s) => String(s).trim()).filter(Boolean);
  if (Array.isArray(valor)) return limpar(valor);
  if (typeof valor !== 'string') return [];
  const t = valor.trim();
  if (!t) return [];
  if (!(t.startsWith('[') && t.endsWith(']'))) return [t];
  try {
    const j = JSON.parse(t);
    if (Array.isArray(j)) return limpar(j);
  } catch { /* não é JSON: segue para o leitor de aspas simples */ }
  const itens = [];
  let i = 1;
  const fim = t.length - 1;
  while (i < fim) {
    const c = t[i];
    if (c === "'" || c === '"') {
      let s = '';
      i++;
      while (i < fim) {
        if (t[i] === '\\' && i + 1 < fim) { s += t[i + 1]; i += 2; continue; }
        if (t[i] === c) {
          // a aspa só fecha o item se depois vier vírgula ou o fim da lista
          const resto = t.slice(i + 1, fim).trimStart();
          if (resto === '' || resto.startsWith(',')) break;
        }
        s += t[i];
        i++;
      }
      itens.push(s);
      i++;
    } else {
      i++;
    }
  }
  if (itens.length) return limpar(itens);
  const miolo = t.slice(1, -1).trim();
  return miolo ? [miolo] : [];
}

function lerPoligono(valor) {
  let g = valor;
  if (typeof g === 'string') {
    try { g = JSON.parse(g); } catch { return null; }
  }
  if (!g || typeof g !== 'object') return null;
  if (!['Polygon', 'MultiPolygon'].includes(g.type) || !Array.isArray(g.coordinates)) return null;
  return { type: g.type, coordinates: g.coordinates };
}

const temGeocode = (geocodes, codigo) => {
  const lista = Array.isArray(geocodes) ? geocodes.map(String) : String(geocodes ?? '').split(/[^0-9]+/);
  return lista.includes(codigo);
};

const DATA_HORA_INMET = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

/** Filtra os avisos do município e devolve só os campos usados (o `icone` em base64 é descartado). */
export function interpretarInmet(bruto, geocode = GEOCODE_PELOTAS) {
  if (!bruto || typeof bruto !== 'object' || (!Array.isArray(bruto.hoje) && !Array.isArray(bruto.futuro))) {
    throw new Error('resposta do INMET fora do formato esperado');
  }
  const vistos = new Set();
  const avisos = [];
  for (const a of [...(bruto.hoje ?? []), ...(bruto.futuro ?? [])]) {
    if (!a || typeof a !== 'object' || !temGeocode(a.geocodes, geocode)) continue;
    if (vistos.has(a.id)) continue;
    vistos.add(a.id);
    avisos.push({
      id: a.id,
      evento: String(a.descricao ?? '').trim(),
      severidade: String(a.severidade ?? '').trim(),
      cor: typeof a.aviso_cor === 'string' ? a.aviso_cor : null,
      inicio: DATA_HORA_INMET.test(a.inicio) ? a.inicio : null,
      fim: DATA_HORA_INMET.test(a.fim) ? a.fim : null,
      riscos: textoParaLista(a.riscos),
      instrucoes: textoParaLista(a.instrucoes),
      poligono: lerPoligono(a.poligono),
    });
  }
  avisos.sort((x, y) => String(x.inicio).localeCompare(String(y.inicio)) || String(x.id).localeCompare(String(y.id)));
  return { avisos };
}

/** Tira os avisos cujo `fim` já passou no relógio de Pelotas. */
export function avisosVigentes(avisos, agoraMs = Date.now()) {
  const agora = relogioParaNumero(horaLocalPelotas(agoraMs));
  return avisos.filter((a) => {
    const fim = relogioParaNumero(a.fim);
    return Number.isNaN(fim) || fim >= agora;
  });
}

// ---------- Rede hidrometeorológica da Defesa Civil RS ----------

const ROTULO_ESTACAO = (nome) => `${nome} (Defesa Civil RS)`;

/**
 * Lê `data.tags_data.qualle_meteorologia[]` e devolve só as estações de Pelotas.
 * Cada grandeza (rio, chuva, vento) só entra se `homologacao.relacao.valido.value` for verdadeiro.
 * `timestamp` já é hora local.
 */
export function interpretarDcrs(bruto, codigos = ESTACOES_DCRS) {
  const lista = bruto?.data?.tags_data?.qualle_meteorologia;
  if (!Array.isArray(lista)) throw new Error('resposta da rede da Defesa Civil fora do formato esperado');
  const valido = (grupo) => grupo?.homologacao?.relacao?.valido?.value === true;
  const estacoes = [];
  for (const codigo of codigos) {
    const e = lista.find((x) => x?.codigo === codigo);
    if (!e) continue;
    const nome = String(e.name?.general ?? codigo).trim();
    const onde = ROTULO_ESTACAO(nome);
    const sensores = [];
    const por = (tipo, v, unidade, rotulo) => {
      const valor = numero(v?.value);
      if (valor !== null) sensores.push({ tipo, valor, unidade, rotulo });
    };
    const d = e.data ?? {};
    if (valido(d.rio)) {
      por('rio_nivel', d.rio.rio_nivel, 'm', `Nível do rio, ${onde}, referência não informada`);
      por('rio_nivel_tendencia', d.rio.rio_nivel_tendencia, null, `Tendência do nível, ${onde}, unidade não informada`);
    }
    if (valido(d.chuva)) {
      por('chuva_h001', d.chuva.acumulado?.h001, 'mm', `Chuva acumulada em 1 h, ${onde}`);
      por('chuva_h024', d.chuva.acumulado?.h024, 'mm', `Chuva acumulada em 24 h, ${onde}`);
      por('chuva_h168', d.chuva.acumulado?.h168, 'mm', `Chuva acumulada em 168 h, ${onde}`);
    }
    if (valido(d.vento)) {
      por('vento_velocidade_media', d.vento.velocidade_media, 'km/h', `Vento médio, ${onde}`);
      por('vento_velocidade_maxima', d.vento.velocidade_maxima, 'km/h', `Vento máximo, ${onde}`);
    }
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})/.exec(String(e.timestamp ?? ''));
    estacoes.push({
      id: codigo,
      nome,
      lat: numero(e.position?.latitude),
      lon: numero(e.position?.longitude),
      sensores,
      data_hora_local: m ? `${m[1]}T${m[2]}` : null,
    });
  }
  return { estacoes };
}

// ---------- chamadas de rede ----------

async function buscarJson(fetchImpl, url, opcoes = {}) {
  const r = await fetchImpl(url, {
    ...opcoes,
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (leitor-local)', ...(opcoes.headers ?? {}) },
    signal: AbortSignal.timeout(LIMITE_CHAMADA_MS),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

function motivo(e) {
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return 'tempo esgotado (20 s)';
  return String(e?.cause?.code ?? e?.message ?? e).slice(0, 120);
}

/**
 * Cria o leitor das fontes. `iniciar()` carrega o cache e começa as leituras em segundo plano;
 * `aoVivo()` devolve o retrato atual, sempre do que está em memória (não espera a rede).
 */
// Cache num arquivo (servidor Node). O disco só é carregado aqui, quando alguém pede arquivo.
function armazemEmArquivo(arquivo) {
  const est = () => import('./estado.js');
  return {
    ler: async () => (await est()).lerJson(arquivo, null),
    gravar: async (retrato) => (await est()).gravarJsonAtomico(arquivo, retrato),
  };
}
async function queryDcrsDoDisco() {
  const [{ readFile }, { fileURLToPath }] = await Promise.all([import('node:fs/promises'), import('node:url')]);
  return readFile(fileURLToPath(new URL('./dcrs-query.graphql', import.meta.url)), 'utf8');
}

export function criarFontes({
  arquivoCache,
  armazem = arquivoCache ? armazemEmArquivo(arquivoCache) : null,
  lerQueryDcrs = queryDcrsDoDisco,
  env = globalThis.process?.env ?? {},
  fetchImpl = globalThis.fetch,
  registrar = console.log,
  agora = () => Date.now(),
} = {}) {
  const dcrsAtivo = env.DCRS_ATIVO === '1';
  const cache = { furg: null, inmet: null, dcrs: null };
  const ultimoErro = { furg: null, inmet: null, dcrs: null };
  const relogios = new Map();
  let parado = true;
  let gravando = Promise.resolve();

  const ouvintes = new Set();
  let avisouSerie = false;

  const leitores = {
    furg: async () => {
      const [ultima, serie] = await Promise.all([
        buscarJson(fetchImpl, URL_FURG).then(interpretarFurg),
        // sem a série a leitura continua valendo; só não dá para ver se o sensor parou
        buscarJson(fetchImpl, URL_FURG_SERIE).then((s) => { interpretarSerieFurg(s); avisouSerie = false; return s; }).catch((e) => {
          if (!avisouSerie) registrar(`[fontes] furg: série de 5 dias indisponível (${motivo(e)})`);
          avisouSerie = true;
          return null;
        }),
      ]);
      return combinarFurg(ultima, serie);
    },
    inmet: async () => interpretarInmet(await buscarJson(fetchImpl, URL_INMET)),
    dcrs: async () => {
      const query = await lerQueryDcrs();
      const bruto = await buscarJson(fetchImpl, URL_DCRS, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ operationName: 'Tags_data', variables: {}, query }),
      });
      return interpretarDcrs(bruto);
    },
  };

  function gravarCache() {
    if (!armazem) return gravando;
    const retrato = structuredClone(cache);
    gravando = gravando
      .then(() => armazem.gravar(retrato))
      .catch((e) => registrar(`[fontes] cache não gravado: ${motivo(e)}`));
    return gravando;
  }

  /** Lê uma fonte agora. Devolve true se a leitura foi boa. */
  async function lerAgora(nome) {
    if (nome === 'dcrs' && !dcrsAtivo) return false;
    try {
      const dados = await leitores[nome]();
      const antes = ultimoErro[nome];
      cache[nome] = { ...dados, lido_em: new Date(agora()).toISOString() };
      ultimoErro[nome] = null;
      if (antes) registrar(`[fontes] ${nome}: voltou a responder`);
      await gravarCache();
      for (const f of ouvintes) {
        try { await f(nome); } catch (e) { registrar(`[fontes] ${nome}: aviso de leitura nova falhou (${motivo(e)})`); }
      }
      return true;
    } catch (e) {
      const texto = motivo(e);
      if (ultimoErro[nome] !== texto) registrar(`[fontes] ${nome}: leitura falhou (${texto})`);
      ultimoErro[nome] = texto;
      return false;
    }
  }

  function ciclo(nome) {
    if (parado) return;
    lerAgora(nome).then((ok) => {
      if (parado) return;
      const espera = ok ? INTERVALOS[nome] : Math.min(INTERVALOS[nome], NOVA_TENTATIVA_MS);
      const t = setTimeout(() => ciclo(nome), espera);
      t.unref?.();
      relogios.set(nome, t);
    });
  }

  function statusDe(nome) {
    if (nome === 'dcrs' && !dcrsAtivo) return 'desligado';
    const c = cache[nome];
    if (!c?.lido_em) return 'indisponivel';
    const t = agora();
    if (t - Date.parse(c.lido_em) > LEITURA_ANTIGA_MS) return 'antigo';
    // A fonte respondeu, mas a medição em si pode estar parada no tempo.
    const local = relogioParaNumero(horaLocalPelotas(t));
    const carimbos = nome === 'furg' ? [c.data_hora_local]
      : nome === 'dcrs' ? (c.estacoes ?? []).map((e) => e.data_hora_local)
      : [];
    for (const carimbo of carimbos) {
      const n = relogioParaNumero(carimbo);
      if (!Number.isNaN(n) && local - n > MEDICAO_ANTIGA_MS) return 'antigo';
    }
    // carimbo novo, mas o mesmo valor repetido há 2 h ou mais: o sensor parou
    if (nome === 'furg' && c.parada) return 'parada';
    return 'ok';
  }

  /** Carrega o cache guardado (arquivo ou KV), sem começar leituras. O Worker usa isto a cada pedido. */
  async function carregar() {
    if (!armazem) return;
    try {
      const salvo = await armazem.ler();
      for (const nome of Object.keys(cache)) {
        if (salvo?.[nome] && typeof salvo[nome].lido_em === 'string') cache[nome] = salvo[nome];
      }
    } catch {
      registrar('[fontes] cache guardado ilegível; começando sem ele');
    }
  }

  return {
    carregar,
    async iniciar() {
      await carregar();
      parado = false;
      for (const nome of ['furg', 'inmet', 'dcrs']) {
        if (nome === 'dcrs' && !dcrsAtivo) continue;
        ciclo(nome);
      }
    },
    parar() {
      parado = true;
      for (const t of relogios.values()) clearTimeout(t);
      relogios.clear();
    },
    lerAgora,
    /** Chamado depois de cada leitura boa, com o nome da fonte. */
    onAtualizar(f) { ouvintes.add(f); return () => ouvintes.delete(f); },
    /** Leituras válidas da estação Pelotas nos últimos 5 dias (repetições de sensor parado já tiradas). */
    serieFurg: () => structuredClone(cache.furg?.serie ?? []),
    status: () => ({ furg: statusDe('furg'), dcrs: statusDe('dcrs'), inmet: statusDe('inmet') }),
    aoVivo() {
      const f = cache.furg;
      const i = cache.inmet;
      const d = dcrsAtivo ? cache.dcrs : null;
      return {
        furg: {
          valor_cm: f?.valor_cm ?? null,
          data_hora_local: f?.data_hora_local ?? null,
          lido_em: f?.lido_em ?? null,
          status: statusDe('furg'),
          parada_desde: f?.parada?.desde ?? null,
          repeticoes: f?.parada?.repeticoes ?? null,
          maximo_24h: maiorNivel24h(f?.serie, horaLocalPelotas(agora())),
        },
        dcrs: {
          estacoes: structuredClone(d?.estacoes ?? []),
          lido_em: d?.lido_em ?? null,
          status: statusDe('dcrs'),
        },
        inmet: {
          avisos: structuredClone(avisosVigentes(i?.avisos ?? [], agora())),
          lido_em: i?.lido_em ?? null,
          status: statusDe('inmet'),
        },
      };
    },
  };
}
