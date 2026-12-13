// ia.js: resumo da situação.
// Regra do produto: o código faz as contas, a IA só escreve, o código confere, uma pessoa aprova.
import { horaLocalPelotas } from './fontes.js';

export const URL_IA = 'https://openrouter.ai/api/v1/chat/completions';
export const MODELO_PADRAO = 'qwen/qwen4-35b-a3b';
const LIMITE_IA_MS = 15_000;
const MAX_TEXTO = 2000;
const MAX_SUGESTAO = 300;
const MAX_AVISOS_NOS_FATOS = 6;

// ---------- formatação ----------

const arred = (v, casas = 2) => Math.round(v * 10 ** casas) / 10 ** casas;

/** Número no padrão brasileiro: 1234.5 -> "1.234,5". */
export function fmtNumero(v) {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(v);
}

/** "AAAA-MM-DD HH:MM" ou "AAAA-MM-DDTHH:MM:SS" (hora local) -> "DD/MM/AAAA HH:MM". */
export function fmtDataHora(local) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(local ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : null;
}

const fmtValor = (f) => {
  const v = typeof f.valor === 'number' ? fmtNumero(f.valor) : String(f.valor);
  return f.unidade ? `${v} ${f.unidade}` : v;
};

// ---------- fatos ----------

const CAMPOS_ABRIGO = {
  totais: ['beds', 'camas', 'camas_totais', 'capacidade', 'vagas', 'vagas_total', 'vagas_totais', 'total_vagas'],
  ocupadas: ['used', 'ocupadas', 'camas_ocupadas', 'ocupacao', 'ocupação', 'vagas_ocupadas'],
};

function numeroDoCampo(obj, nomes) {
  if (!obj || typeof obj !== 'object') return null;
  for (const nome of nomes) {
    const v = obj[nome];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
    if (typeof v === 'string' && /^\d+(?:[.,]\d+)?$/.test(v.trim())) return Number(v.trim().replace(',', '.'));
  }
  return null;
}

function fatosDosAbrigos(abrigos) {
  const fatos = [{ chave: 'abrigos_qtd', rotulo: 'Abrigos cadastrados pelo gestor', valor: abrigos.length, unidade: '' }];
  let totais = 0, nTotais = 0, ocupadas = 0, nOcupadas = 0, livres = 0, nLivres = 0;
  for (const a of abrigos) {
    const t = numeroDoCampo(a, CAMPOS_ABRIGO.totais);
    const o = numeroDoCampo(a, CAMPOS_ABRIGO.ocupadas);
    if (t !== null) { totais += t; nTotais++; }
    if (o !== null) { ocupadas += o; nOcupadas++; }
    if (t !== null && o !== null) { livres += Math.max(0, t - o); nLivres++; }
  }
  const de = (n) => `soma de ${n} ${n === 1 ? 'abrigo' : 'abrigos'}`;
  if (nTotais) fatos.push({ chave: 'abrigos_camas_totais', rotulo: `Camas totais informadas (${de(nTotais)})`, valor: arred(totais), unidade: 'camas' });
  if (nOcupadas) fatos.push({ chave: 'abrigos_camas_ocupadas', rotulo: `Camas ocupadas informadas (${de(nOcupadas)})`, valor: arred(ocupadas), unidade: 'camas' });
  if (nLivres) fatos.push({ chave: 'abrigos_camas_livres', rotulo: `Camas livres, totais menos ocupadas (${de(nLivres)})`, valor: arred(livres), unidade: 'camas' });
  return fatos;
}

/** Confere o formato mínimo do cenario.json. */
export function cenarioValido(c) {
  return Boolean(c && Array.isArray(c.niveis_m) && c.niveis_m.length > 0
    && c.niveis_m.every((n) => typeof n === 'number')
    && Array.isArray(c.bairros) && Array.isArray(c.equipamentos));
}

/** Contagens do cenário para um nível. Tudo aqui é conta feita pelo código. */
export function fatosDoCenario(cenario, nivel_m, { exemplo = false } = {}) {
  const marca = exemplo ? ' [EXEMPLO: dados fictícios de teste]' : '';
  const base = (f) => (exemplo ? { ...f, rotulo: f.rotulo + marca, exemplo: true } : f);
  const niveis = cenario.niveis_m;
  const min = niveis[0];
  const max = niveis[niveis.length - 1];
  if (nivel_m < min - 0.05 || nivel_m > max + 0.05) {
    return [base({
      chave: 'cenario_fora_da_faixa',
      rotulo: `Nível consultado, fora da faixa calculada do cenário (${fmtNumero(min)} a ${fmtNumero(max)} m): sem contagem de domicílios`,
      valor: nivel_m,
      unidade: 'm',
    })];
  }
  let i = 0;
  for (let k = 1; k < niveis.length; k++) {
    if (Math.abs(niveis[k] - nivel_m) < Math.abs(niveis[i] - nivel_m) - 1e-9) i = k;
  }
  const nivel = arred(niveis[i], 1);
  const ate = `com terreno até ${fmtNumero(nivel)} m`;
  const conta = (lista) => (Array.isArray(lista) && Number.isFinite(lista[i]) ? lista[i] : 0);
  const fora = cenario.bairros.reduce((s, b) => s + conta(b.fora_dique), 0);
  const atras = cenario.bairros.reduce((s, b) => s + conta(b.atras_dique), 0);
  const ref = cenario.referencia_altura ? `, altura do terreno em ${String(cenario.referencia_altura).slice(0, 80)}` : '';
  const fatos = [
    base({ chave: 'cenario_nivel', rotulo: `Nível do cenário consultado${ref}`, valor: nivel, unidade: 'm' }),
    base({ chave: 'cenario_domicilios_fora_dique', rotulo: `Domicílios ${ate}, fora do dique`, valor: fora, unidade: 'domicílios' }),
    base({ chave: 'cenario_domicilios_atras_dique', rotulo: `Domicílios ${ate}, atrás do dique`, valor: atras, unidade: 'domicílios' }),
  ];
  const top = cenario.bairros
    .map((b) => ({ nome: String(b.nome ?? b.code ?? '').slice(0, 60), n: conta(b.fora_dique) }))
    .filter((b) => b.n > 0 && b.nome)
    .sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome))
    .slice(0, 3);
  top.forEach((b, k) => fatos.push(base({
    chave: `cenario_bairro_${k + 1}`,
    rotulo: `Bairro com mais domicílios fora do dique ${ate}: ${b.nome}`,
    valor: b.n,
    unidade: 'domicílios',
  })));
  const tipos = [['ubs', 'cenario_ubs', 'UBS'], ['escola', 'cenario_escolas', 'Escolas'], ['hospital', 'cenario_hospitais', 'Hospitais']];
  for (const [tipo, chave, nome] of tipos) {
    const n = cenario.equipamentos.filter((e) => e?.tipo === tipo && typeof e.terreno_m === 'number' && e.terreno_m <= nivel + 1e-9).length;
    fatos.push(base({ chave, rotulo: `${nome} ${ate}`, valor: n, unidade: '' }));
  }
  return fatos;
}

/**
 * Monta a lista de fatos: [{chave, rotulo, valor, unidade}].
 * Só entram leituras com status "ok". Cada leitura leva o rótulo da sua estação;
 * as estações de nível não são somadas nem comparadas.
 */
export function montarFatos({ estado, aoVivo, nivel_m = null, cenario = null, cenarioExemplo = false }) {
  const fatos = [];
  const n = estado?.nivel;
  if (n && typeof n.valor_m === 'number') {
    const tipo = n.tipo === 'previsto' ? 'previsto' : 'observado';
    const ref = n.referencia ? `, referência: ${String(n.referencia).slice(0, 80)}` : '';
    fatos.push({ chave: 'nivel_publicado', rotulo: `Nível ${tipo} publicado pelo gestor, Canal São Gonçalo${ref}`, valor: n.valor_m, unidade: 'm' });
    const quando = fmtDataHora(horaLocalPelotas(Date.parse(n.informado_em)));
    if (quando) fatos.push({ chave: 'nivel_publicado_em', rotulo: 'Nível do gestor informado em', valor: quando, unidade: '' });
  }

  const f = aoVivo?.furg;
  if (f?.status === 'ok' && typeof f.valor_cm === 'number') {
    fatos.push({ chave: 'furg_nivel', rotulo: 'Nível na estação Pelotas da FURG/CIEX, referência Imbituba', valor: arred(f.valor_cm), unidade: 'cm' });
    const quando = fmtDataHora(f.data_hora_local);
    if (quando) fatos.push({ chave: 'furg_nivel_em', rotulo: 'Medição da estação Pelotas da FURG/CIEX feita em', valor: quando, unidade: '' });
  } else if (f && f.status !== 'desligado') {
    fatos.push({ chave: 'furg_situacao', rotulo: 'Leitura ao vivo da estação Pelotas da FURG/CIEX', valor: 'sem leitura recente', unidade: '' });
  }

  const d = aoVivo?.dcrs;
  if (d?.status === 'ok') {
    for (const e of d.estacoes ?? []) {
      for (const s of e.sensores ?? []) {
        fatos.push({ chave: `dcrs_${e.id}_${s.tipo}`, rotulo: s.rotulo, valor: arred(s.valor), unidade: s.unidade ?? '' });
      }
      const quando = fmtDataHora(e.data_hora_local);
      if (quando && e.sensores?.length) fatos.push({ chave: `dcrs_${e.id}_em`, rotulo: `Medição de ${e.nome} (Defesa Civil RS) feita em`, valor: quando, unidade: '' });
    }
  }

  const i = aoVivo?.inmet;
  if (i?.status === 'ok') {
    const avisos = i.avisos ?? [];
    fatos.push({ chave: 'inmet_avisos_qtd', rotulo: 'Avisos do INMET vigentes ou futuros para Pelotas', valor: avisos.length, unidade: '' });
    avisos.slice(0, MAX_AVISOS_NOS_FATOS).forEach((a, k) => {
      const ini = fmtDataHora(a.inicio);
      const fim = fmtDataHora(a.fim);
      fatos.push({
        chave: `inmet_aviso_${k + 1}`,
        rotulo: `Aviso do INMET: ${a.evento || 'evento não informado'}, severidade ${a.severidade || 'não informada'}`,
        valor: ini && fim ? `de ${ini} até ${fim}` : 'período não informado',
        unidade: '',
      });
    });
  } else if (i) {
    fatos.push({ chave: 'inmet_situacao', rotulo: 'Avisos do INMET', valor: 'sem leitura recente', unidade: '' });
  }

  fatos.push(...fatosDosAbrigos(Array.isArray(estado?.abrigos) ? estado.abrigos : []));

  if (typeof nivel_m === 'number' && cenario) {
    fatos.push(...fatosDoCenario(cenario, nivel_m, { exemplo: cenarioExemplo }));
  }
  return fatos;
}

// ---------- conferência ----------

const MESES = {
  janeiro: 1, fevereiro: 2, 'março': 3, marco: 3, abril: 4, maio: 5, junho: 6,
  julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
};
const MES = Object.keys(MESES).join('|');
// Um número só conta se não estiver colado em letra (Z3, h024) nem em código com hífen (DCRS-00039).
const ANTES = '(?<![\\p{L}\\d_])(?<![\\p{L}\\d]-)';
const FICHAS = new RegExp(
  ANTES + '(?:'
  + '(?<isoA>\\d{4})-(?<isoM>\\d{2})-(?<isoD>\\d{2})(?:[T ](?<isoH>\\d{2}):(?<isoMin>\\d{2})(?::\\d{2}(?:\\.\\d+)?)?)?'
  + '|(?<bD>\\d{1,2})/(?<bM>\\d{1,2})(?:/(?<bA>\\d{4}|\\d{2}))?(?!\\d)'
  + '|(?<pD>\\d{1,2})\\.(?<pM>\\d{1,2})\\.(?<pA>\\d{4})(?!\\d)'
  + `|(?<eD1>\\d{1,2})º?\\s*(?:,|e|a|ou|até)\\s*(?<eD2>\\d{1,2})º?\\s+de\\s+(?<eM>${MES})(?:\\s+de\\s+(?<eA>\\d{4}))?`
  + `|(?<xD>\\d{1,2})º?\\s+de\\s+(?<xM>${MES})(?:\\s+de\\s+(?<xA>\\d{4}))?`
  + '|(?<tH>\\d{1,2})(?::|h)(?<tMin>\\d{2})(?!\\d)(?::\\d{2}(?!\\d))?'
  + '|(?<num>\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?)(?<suf>\\s?(?:h|hs|horas?)(?![\\p{L}\\d]))?'
  + ')',
  'giu',
);

/** Interpretações possíveis de um número escrito: "1.234" -> 1234 (e 1.234), "3,1" -> 3.1. */
export function lerNumero(texto) {
  const t = String(texto);
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(t)) {
    const milhar = Number(t.replace(/\./g, '').replace(',', '.'));
    return /^\d{1,3}\.\d{3}$/.test(t) ? [milhar, Number(t)] : [milhar];
  }
  return [Number(t.replace(',', '.'))];
}

/** Quebra um texto em fichas: datas, horas e números. */
export function extrairFichas(texto) {
  const fichas = [];
  const t = String(texto ?? '');
  for (const m of t.matchAll(FICHAS)) {
    const g = m.groups;
    const bruto = m[0].trim();
    const pos = m.index;
    const data = (d, mes, a) => fichas.push({ tipo: 'data', bruto, pos, d: +d, m: +mes, a: a === undefined ? null : +a });
    if (g.isoA) {
      data(g.isoD, g.isoM, g.isoA);
      if (g.isoH) fichas.push({ tipo: 'hora', bruto, pos, h: +g.isoH, min: +g.isoMin });
    } else if (g.bD) data(g.bD, g.bM, g.bA);
    else if (g.pD) data(g.pD, g.pM, g.pA);
    else if (g.eD1) {
      const mes = MESES[g.eM.toLowerCase()];
      data(g.eD1, mes, g.eA);
      data(g.eD2, mes, g.eA);
    } else if (g.xD) data(g.xD, MESES[g.xM.toLowerCase()], g.xA);
    else if (g.tH) fichas.push({ tipo: 'hora', bruto, pos, h: +g.tH, min: +g.tMin });
    else if (g.num) fichas.push({ tipo: 'numero', bruto: g.num, pos, valores: lerNumero(g.num), comHora: Boolean(g.suf) });
  }
  return fichas;
}

function permitidosDosFatos(fatos) {
  const numeros = [];
  const datas = [];
  const horas = new Set();
  const usar = (texto) => {
    for (const f of extrairFichas(texto)) {
      if (f.tipo === 'numero') numeros.push(...f.valores.map(Math.abs));
      else if (f.tipo === 'data') datas.push(f);
      else horas.add(`${f.h}:${f.min}`);
    }
  };
  for (const f of fatos) {
    if (typeof f.valor === 'number' && Number.isFinite(f.valor)) numeros.push(Math.abs(f.valor));
    else usar(f.valor);
    usar(f.rotulo);
    usar(f.unidade);
  }
  return { numeros, datas, horas };
}

const mesmoAno = (a, b) => a === null || b === null || a === b || a % 100 === b % 100;
const PROIBIDAS = /(?<!\p{L})segur[oa]s?(?!\p{L})/giu;

/**
 * Confere o texto e as sugestões contra os fatos.
 * Todo número, data e hora escritos têm que existir nos fatos; "seguro(s)/segura(s)" é barrado.
 */
export function conferir(texto, sugestoes, fatos) {
  const permitidos = permitidosDosFatos(fatos);
  const fora = new Set();
  const proibidas = new Set();
  for (const parte of [texto, ...(Array.isArray(sugestoes) ? sugestoes : [])]) {
    const t = String(parte ?? '');
    for (const m of t.matchAll(PROIBIDAS)) proibidas.add(m[0].toLowerCase());
    for (const f of extrairFichas(t)) {
      let ok = false;
      if (f.tipo === 'data') {
        ok = permitidos.datas.some((d) => d.d === f.d && d.m === f.m && mesmoAno(d.a, f.a));
      } else if (f.tipo === 'hora') {
        ok = permitidos.horas.has(`${f.h}:${f.min}`);
      } else {
        ok = f.valores.some((v) => permitidos.numeros.some((p) => Math.abs(p - v) < 1e-9));
        const inteiro = f.valores.length === 1 && Number.isInteger(f.valores[0]) ? f.valores[0] : null;
        // "12h" ou "12 horas": vale se 12:00 estiver nos fatos.
        if (!ok && inteiro !== null && f.comHora) ok = permitidos.horas.has(`${inteiro}:0`);
        // "dia 13" / "dias 13 e 14": vale se for o dia de uma data dos fatos.
        if (!ok && inteiro !== null && /(?<!\p{L})dias?(?!\p{L})[\s\d,eaou]*$/iu.test(t.slice(Math.max(0, f.pos - 24), f.pos))) {
          ok = permitidos.datas.some((d) => d.d === inteiro);
        }
        // "dezembro de 2026": vale se for o ano de uma data dos fatos.
        if (!ok && inteiro !== null && inteiro >= 1900 && inteiro <= 2100) {
          ok = permitidos.datas.some((d) => d.a === inteiro);
        }
      }
      if (!ok) fora.add(f.bruto);
    }
  }
  const numeros_fora = [...fora];
  const palavras_proibidas = [...proibidas];
  return { ok: numeros_fora.length === 0 && palavras_proibidas.length === 0, numeros_fora, palavras_proibidas };
}

// ---------- texto-modelo (sem IA) ----------

/** Texto fixo montado pelo código: cada fato vira uma frase com o próprio rótulo. */
export function textoModelo(fatos) {
  const frase = (f) => `${f.rotulo}: ${fmtValor(f)}.`;
  const grupo = (prefixos) => fatos.filter((f) => prefixos.some((p) => f.chave.startsWith(p))).map(frase).join(' ');
  const partes = [
    'Resumo montado pelo sistema, sem IA, só com os fatos conferidos.',
    grupo(['nivel_']),
    grupo(['furg_']),
    grupo(['dcrs_']),
    grupo(['inmet_']),
    grupo(['abrigos_']),
    grupo(['cenario_']),
  ].filter(Boolean);
  const tem = (p) => fatos.some((f) => f.chave.startsWith(p));
  const qtdAvisos = fatos.find((f) => f.chave === 'inmet_avisos_qtd')?.valor ?? 0;
  const sugestoes = [];
  if (tem('nivel_publicado') || tem('furg_nivel') || tem('dcrs_')) {
    sugestoes.push('Conferir a leitura de nível na régua ou com o responsável pela estação antes de comunicar.');
  }
  if (qtdAvisos > 0) sugestoes.push('Comunicar aos moradores os avisos do INMET em vigor, com as datas informadas.');
  sugestoes.push('Confirmar com os responsáveis a situação atual dos abrigos cadastrados.');
  if (tem('cenario_')) sugestoes.push('Conferir em campo os bairros listados no cenário antes de divulgar números.');
  return { texto: partes.join(' '), sugestoes: sugestoes.slice(0, 3) };
}

// ---------- chamada à IA ----------

const INSTRUCAO = [
  'Você escreve o resumo da situação para o coordenador da Defesa Civil de Pelotas (RS), a partir de uma lista de fatos.',
  'Regras obrigatórias:',
  '- Escreva de 4 a 6 frases, em português claro e direto, no campo "texto".',
  '- Use somente os números que estão nos fatos, sempre em algarismos (nunca por extenso), copiados exatamente como aparecem. Não faça contas, não arredonde, não crie percentuais.',
  '- Escreva datas como DD/MM e horas como HH:MM, iguais às dos fatos.',
  '- Chame o corpo d\'água de "Canal São Gonçalo" ou use o rótulo da estação de medição. Cada medida vale só para a estação do seu rótulo: não some, não compare e não misture estações diferentes.',
  '- Não faça previsão: descreva apenas o que os fatos dizem.',
  '- Nunca diga que alguém ou algum lugar está "seguro".',
  '- Se um fato estiver marcado como EXEMPLO, diga que é dado de exemplo.',
  '- No campo "sugestoes", escreva até 3 ações de comunicação ou de conferência de informação (confirmar uma leitura, checar um abrigo, avisar moradores sobre um aviso em vigor). Não escreva ordens de evacuação.',
  'Responda somente com JSON: {"texto": "...", "sugestoes": ["..."]}.',
].join('\n');

const ESQUEMA = {
  type: 'json_schema',
  json_schema: {
    name: 'resumo',
    strict: true,
    schema: {
      type: 'object',
      properties: {
        texto: { type: 'string' },
        sugestoes: { type: 'array', items: { type: 'string' }, maxItems: 3 },
      },
      required: ['texto', 'sugestoes'],
      additionalProperties: false,
    },
  },
};

export function montarMensagens(fatos, recusa = null, instrucao = INSTRUCAO) {
  // Rótulos podem trazer texto de terceiros (INMET, estações): uma linha só e tamanho limitado.
  const linhas = fatos.map((f) => `- ${String(f.rotulo).replace(/\s+/g, ' ').slice(0, 160)}: ${fmtValor(f)}`);
  let usuario = `Fatos (única fonte de números, datas e horas):\n${linhas.join('\n')}`;
  if (recusa) usuario += `\n\nA resposta anterior foi recusada pela conferência: ${recusa} Escreva de novo seguindo todas as regras.`;
  return [
    { role: 'system', content: instrucao },
    { role: 'user', content: usuario },
  ];
}

/** Lê a resposta do modelo. Devolve {texto, sugestoes} ou null se não for o JSON pedido. */
export function lerRespostaIA(conteudo) {
  let bruto = conteudo;
  if (Array.isArray(bruto)) bruto = bruto.map((p) => (typeof p === 'string' ? p : p?.text ?? '')).join('');
  if (typeof bruto !== 'string') return null;
  bruto = bruto.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let j;
  try { j = JSON.parse(bruto); } catch { return null; }
  if (!j || typeof j.texto !== 'string' || !Array.isArray(j.sugestoes)) return null;
  const texto = j.texto.trim();
  const sugestoes = j.sugestoes.filter((s) => typeof s === 'string').map((s) => s.trim()).filter(Boolean).slice(0, 3);
  if (!texto || texto.length > MAX_TEXTO || sugestoes.some((s) => s.length > MAX_SUGESTAO)) return null;
  return { texto, sugestoes };
}

async function chamarIA({ chave, modelo, mensagens, fetchImpl }) {
  const r = await fetchImpl(URL_IA, {
    method: 'POST',
    headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: modelo, temperature: 0.2, max_tokens: 1500, messages: mensagens, response_format: ESQUEMA }),
    signal: AbortSignal.timeout(LIMITE_IA_MS),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  return j?.choices?.[0]?.message?.content;
}

function motivoDaRecusa(c) {
  const partes = [];
  if (c.numeros_fora.length) partes.push(`estes números, datas ou horas não estão nos fatos: ${c.numeros_fora.join('; ')}.`);
  if (c.palavras_proibidas.length) partes.push('a palavra "seguro" (ou variação) não pode aparecer.');
  return partes.join(' ');
}

/**
 * Gera o resumo. Com chave: até 2 chamadas (a segunda só se o JSON vier inválido ou a conferência falhar);
 * falha de rede, tempo esgotado ou segunda recusa caem no texto-modelo. Sem chave: texto-modelo direto.
 */
export async function gerarResumo({ fatos, chave, modelo = MODELO_PADRAO, fetchImpl = globalThis.fetch, registrar = () => {}, instrucao = INSTRUCAO, textoFixo = textoModelo }) {
  const viaModelo = (tentativas, aviso) => {
    const m = textoFixo(fatos);
    return { ...m, conferencia: conferir(m.texto, m.sugestoes, fatos), origem: 'modelo', tentativas, modelo: chave ? modelo : null, aviso };
  };
  if (!chave) return viaModelo(0, 'IA não configurada: texto-modelo.');

  let recusa = null;
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    let conteudo;
    try {
      conteudo = await chamarIA({ chave, modelo, mensagens: montarMensagens(fatos, recusa, instrucao), fetchImpl });
    } catch (e) {
      const porque = e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'tempo esgotado (15 s)' : String(e?.message ?? 'erro').slice(0, 60);
      registrar(`[ia] chamada falhou: ${porque}`);
      return viaModelo(tentativa, 'A IA não respondeu: texto-modelo.');
    }
    const lido = lerRespostaIA(conteudo);
    if (!lido) {
      registrar(`[ia] tentativa ${tentativa}: resposta fora do formato`);
      recusa = 'a resposta não veio no JSON pedido.';
      continue;
    }
    const conferencia = conferir(lido.texto, lido.sugestoes, fatos);
    if (conferencia.ok) return { ...lido, conferencia, origem: 'ia', tentativas: tentativa, modelo, aviso: null };
    registrar(`[ia] tentativa ${tentativa}: recusada na conferência (${conferencia.numeros_fora.length} números fora, ${conferencia.palavras_proibidas.length} palavras proibidas)`);
    recusa = motivoDaRecusa(conferencia);
  }
  return viaModelo(2, 'O texto da IA não passou na conferência: texto-modelo.');
}
