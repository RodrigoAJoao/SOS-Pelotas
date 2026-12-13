// casoteste.js: caso de teste para conferir a olho se o cruzamento funciona.
// Usa a mesma análise dos alertas (analisarImpacto), só com a altura do terreno, o dique e um nível do canal:
//  - "hoje": o maior nível medido pela FURG nas últimas 24 horas. Com o canal baixo, não há área de risco.
//  - um dia da cheia de maio de 2024: o nível publicado na época. A área apontada é comparada com a lista
//    oficial de áreas alagadas, que o cálculo não usa (teste cego).
import { maiorNivel24h } from './fontes.js';
import { analisarImpacto, analisePublica, motivoDaRegiao } from './impacto.js';

// Níveis do Canal São Gonçalo publicados na imprensa (ver AUDITORIA-CHEIA-2024.md).
export const DIAS_CHEIA_2024 = Object.freeze([
  { data: '2024-05-07', nivel_m: 2.34, nota: 'a prefeitura emite alerta de alagamento para 13 localidades', fonte: 'Jornal do Comércio' },
  { data: '2024-05-12', nivel_m: 2.88, nota: 'o canal chega à marca da cheia de 1941', fonte: 'Brasil de Fato' },
  { data: '2024-05-16', nivel_m: 3.0, nota: 'o canal passa de 3 m', fonte: 'Metrópoles' },
  { data: '2024-05-27', nivel_m: 3.12, nota: 'pico da cheia; as fontes divergem entre 3,06 m e 3,12 m', fonte: 'ICL Notícias e Correio da Manhã' },
]);

// Localidades do alerta da prefeitura de 07/05/2024 que têm bairro com o mesmo nome no mapa do app.
// Sem bairro no mapa: Z3, entorno da rua das Traíras, Lagoa de São Gonçalo, Parque Uma e Quadrado.
export const ALERTA_PREFEITURA_2024 = Object.freeze({
  'LA.3.5': 'Pontal da Barra', 'LA.3.2': 'Santo Antônio', 'LA.3.4': 'Valverde', 'SG.1.1': 'Marina Ilha Verde',
  'SG.3.3': 'Fátima', 'SG.3.2': 'Navegantes', 'CE.4.4': 'Doquinhas', 'FR.6.2': 'Simões Lopes',
});
const LOCALIDADES_ALERTA_2024 = 13;

const alagou = (b) => (typeof b?.alagou_2024 === 'number' ? b.alagou_2024 : b?.alagou_2024 === true ? 1 : 0);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);

/** Base "da época": o cenário sem o que alagou em 2024 e o histórico só com o que veio antes da cheia. */
export function basesDaEpoca(cenario, historico, corte = '2024-05-01') {
  return {
    cenario: { ...cenario, bairros: (cenario?.bairros ?? []).map((b) => ({ ...b, alagou_2024: 0 })) },
    historico: historico ? { ...historico, eventos: (historico.eventos ?? []).filter((e) => String(e?.inicio ?? '') < corte) } : null,
  };
}

/** Compara a lista do sistema com a lista oficial de áreas alagadas em 2024, bairro a bairro. */
export function compararComCheia(analise, cenario, idx) {
  const lista = new Set(analise.codigos);
  const por_bairro = {};
  const acertos = [], sobras = [], faltas = [];
  let alagados = 0, alagadosNaLista = 0, sobraFora = 0, sobraAtras = 0;
  for (const b of cenario?.bairros ?? []) {
    if (!b?.code) continue;
    const real = alagou(b) > 0, apontado = lista.has(b.code);
    alagados += alagou(b);
    if (apontado && real) { por_bairro[b.code] = 'acerto'; acertos.push(b); alagadosNaLista += alagou(b); }
    else if (apontado) {
      por_bairro[b.code] = 'sobra'; sobras.push(b);
      if (idx !== null && idx >= 0) { sobraFora += b.fora_dique?.[idx] ?? 0; sobraAtras += b.atras_dique?.[idx] ?? 0; }
    } else if (real) { por_bairro[b.code] = 'falta'; faltas.push(b); }
  }
  const nomeDe = (b) => ({ code: b.code, nome: b.nome, regiao: b.macro ?? '', alagou_2024: alagou(b) });
  const em = (lista2, i) => (i !== null && i >= 0 && typeof lista2?.[i] === 'number' ? lista2[i] : 0);
  const ORDEM = { acerto: 0, sobra: 1, falta: 2 };
  // uma linha por bairro que está na lista ou alagou, para conferir número a número
  const tabela = [...acertos, ...sobras, ...faltas].map((b) => ({
    ...nomeDe(b), categoria: por_bairro[b.code], fora_dique: em(b.fora_dique, idx), atras_dique: em(b.atras_dique, idx),
  })).sort((x, y) => ORDEM[x.categoria] - ORDEM[y.categoria] || y.alagou_2024 - x.alagou_2024
    || (y.fora_dique + y.atras_dique) - (x.fora_dique + x.atras_dique) || x.nome.localeCompare(y.nome));
  const alerta = Object.entries(ALERTA_PREFEITURA_2024).map(([code, nome]) => ({ code, nome, na_lista: lista.has(code) }));
  return {
    por_bairro,
    tabela,
    bairros: {
      na_lista: lista.size, alagaram: acertos.length + faltas.length,
      acertos: acertos.length, sobras: sobras.length, faltas: faltas.length,
    },
    domicilios: { alagados, alagados_na_lista: alagadosNaLista, pct_alagados_na_lista: pct(alagadosNaLista, alagados) },
    sobras_dique: { fora: sobraFora, atras: sobraAtras },
    faltas: faltas.sort((a, b) => alagou(b) - alagou(a)).map(nomeDe),
    sobras: sobras.sort((a, b) => (b.atras_dique?.[idx] ?? 0) - (a.atras_dique?.[idx] ?? 0)).map(nomeDe),
    alerta_prefeitura: { localidades: LOCALIDADES_ALERTA_2024, no_mapa: alerta.length, na_lista: alerta.filter((a) => a.na_lista).length, itens: alerta },
  };
}

const fmtLocal = (local) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(local ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : '';
};

/**
 * Nível de hoje: o maior nível válido medido pela FURG na estação Pelotas nas últimas 24 horas (a série já
 * vem sem as repetições de sensor parado). Sem série, usa a leitura de agora, se não estiver parada.
 */
export function nivelDeHoje(serie, aoVivo, agoraLocal) {
  const m = maiorNivel24h(serie, agoraLocal);
  if (m) return { ...m, como: 'maior nível medido nas últimas 24 horas' };
  const f = aoVivo?.furg;
  if (f?.status === 'ok' && typeof f.valor_cm === 'number') return { valor_cm: f.valor_cm, medido_em: f.data_hora_local, como: 'leitura de agora' };
  return null;
}

/**
 * Roda o caso de teste. `data` é "hoje" (nível medido pela FURG) ou um dos dias de DIAS_CHEIA_2024 (nível
 * publicado na época). A área de risco vem só do cruzamento do nível com a altura do terreno e o dique:
 * nada do que alagou em 2024 entra no cálculo. Nos dias de 2024, o resultado é comparado com a lista oficial
 * de áreas alagadas.
 */
export function rodarCasoTeste({ data, cenario, historico = null, aoVivo = null, serie = [], agoraLocal = '', nomesBairros = new Map() }) {
  if (!cenario?.bairros?.length) throw new Error('sem tabela de cenário');
  let caso, nivel_m = null;
  if (data === 'hoje') {
    const h = nivelDeHoje(serie, aoVivo, agoraLocal);
    nivel_m = h ? Math.round(h.valor_cm) / 100 : null;
    caso = {
      id: 'hoje', titulo: 'Hoje', data: String(agoraLocal).slice(0, 10), nivel_m, nivel_cm: h ? h.valor_cm : null,
      medido_em: h ? fmtLocal(h.medido_em) : '', fonte: 'FURG/CIEX, estação Pelotas (referência Imbituba)',
      nota: h ? h.como : 'sem leitura válida da FURG nas últimas 24 horas',
      parada_desde: aoVivo?.furg?.status === 'parada' ? fmtLocal(aoVivo.furg.parada_desde) : '',
    };
  } else {
    const dia = DIAS_CHEIA_2024.find((d) => d.data === data);
    if (!dia) throw new Error('dia fora do caso de teste');
    nivel_m = dia.nivel_m;
    caso = { id: 'cheia-2024', titulo: 'Cheia de maio de 2024', ...dia };
  }
  const [a, m, d] = String(caso.data).split('-');
  const alerta = {
    id: 'caso-teste', kind: 0, code: 'all', until: '2099-01-01T00:00',
    versions: [{ code: 'all', severity: 3, ...(nivel_m !== null ? { level_m: nivel_m } : {}), time: `${d}/${m}/${a}, 12:00` }],
  };
  const bases = basesDaEpoca(cenario, historico);
  const analise = analisarImpacto({ alerta, cenario: bases.cenario, historico: bases.historico, nomesBairros });
  const idx = Array.isArray(cenario.niveis_m) && analise.nivel?.nivel_cenario_m != null
    ? cenario.niveis_m.findIndex((n) => Math.abs(n - analise.nivel.nivel_cenario_m) < 1e-6) : null;
  const nivelTexto = nivel_m !== null ? `${String(nivel_m).replace('.', ',')} m` : 'sem nível';
  return {
    caso,
    dias: DIAS_CHEIA_2024,
    analise: {
      ...analisePublica(analise),
      codigos: analise.codigos,
      domicilios_ate_nivel: analise.domicilios_ate_nivel,
      minimo_cenario_m: Array.isArray(cenario.niveis_m) ? cenario.niveis_m[0] : null,
      regioes: analise.regioes.map((r) => ({ code: r.code, nome: r.nome, regiao: r.regiao, motivo: motivoDaRegiao(r, analise) })),
    },
    // hoje não há o que comparar: a cheia de 2024 é a referência só para os dias de 2024
    comparacao: caso.id === 'cheia-2024' ? compararComCheia(analise, cenario, idx) : null,
    bases_usadas: [
      'Altura do terreno (modelo de 2015)', 'Domicílios do Censo IBGE de 2022', 'Posição do dique',
      caso.id === 'hoje' ? `Nível de hoje: ${nivelTexto}, ${caso.nota}${caso.medido_em ? ` (${caso.medido_em})` : ''}, ${caso.fonte}`
        : `Nível do canal em ${d}/${m}/${a}: ${nivelTexto} (${caso.fonte})`,
    ],
  };
}
