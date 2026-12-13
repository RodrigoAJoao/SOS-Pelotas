// impacto.js: regiões que podem ser afetadas por um alerta.
// O código cruza o alerta com o nível da água (o previsto no alerta ou, sem ele, o medido agora na FURG),
// a altura do terreno de cada bairro (cenário) e o histórico de alagamentos. A IA só escreve a explicação
// a partir desses fatos; o código confere os números e uma pessoa aprova antes de chegar ao cidadão.
import { fmtNumero, fmtDataHora } from './ia.js';

export const PERIGOS = ['Inundação', 'Vendaval', 'Chuva intensa', 'Outro risco'];
const GRAVIDADES = ['não informada', 'moderada', 'severa', 'extrema'];
export const MAX_REGIOES = 6;

const arred = (v, casas = 2) => Math.round(v * 10 ** casas) / 10 ** casas;
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const fmtData = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

export const ultimaVersao = (a) => (Array.isArray(a?.versions) && a.versions.length ? a.versions[a.versions.length - 1] : {});
export const alertaVigente = (a, agora = Date.now()) => Boolean(a && !a.closed && Date.parse(String(a.until) + '-03:00') > agora);

/** O código do alerta cobre o bairro? 'all' = município; 'SG' = região inteira; 'SG.3.2' = um bairro. */
export function cobre(codigoAlerta, codigoBairro) {
  const a = String(codigoAlerta ?? ''), b = String(codigoBairro ?? '');
  return a === 'all' || b === a || b.startsWith(a + '.');
}

/** Nomes das regiões (AR, SG...) a partir do campo "macro" dos bairros do cenário. */
function nomesDasRegioes(cenario) {
  const m = new Map();
  for (const b of cenario?.bairros ?? []) {
    const r = String(b?.code ?? '').split('.')[0];
    if (r && b?.macro && !m.has(r)) m.set(r, String(b.macro).slice(0, 60));
  }
  return m;
}

function nomeDaArea(codigo, nomesBairros, regioes) {
  if (codigo === 'all') return 'todo o município';
  if (!String(codigo).includes('.')) return `região ${regioes.get(codigo) ?? codigo}`;
  return `bairro ${nomesBairros.get(codigo) ?? codigo}`;
}

/** Nível usado no cruzamento: o previsto no alerta; sem ele, o medido agora na estação Pelotas da FURG. */
function nivelDoCruzamento(versao, aoVivo) {
  const previsto = num(versao?.level_m);
  if (previsto !== null) return { valor_m: arred(previsto), origem: 'alerta', rotulo: 'Nível previsto do canal informado no alerta' };
  const f = aoVivo?.furg;
  if (f?.status === 'ok' && num(f.valor_cm) !== null) {
    return {
      valor_m: arred(f.valor_cm / 100), origem: 'furg', medido_em: fmtDataHora(f.data_hora_local),
      rotulo: 'Nível medido agora na estação Pelotas da FURG/CIEX (referência Imbituba)',
    };
  }
  return null;
}

/** Índice do nível no cenário: -1 abaixo da faixa calculada; o último se passar dela. */
function indiceDoNivel(niveis, valor) {
  if (!Array.isArray(niveis) || !niveis.length || valor === null) return null;
  if (valor < niveis[0] - 0.05) return -1;
  let i = 0;
  for (let k = 1; k < niveis.length; k++) if (Math.abs(niveis[k] - valor) < Math.abs(niveis[i] - valor) - 1e-9) i = k;
  return i;
}

/** Eventos do histórico por tipo: por bairro (zonas) e por região inteira (regioes). */
function contarEventos(historico, tipo) {
  const porBairro = new Map(), porRegiao = new Map();
  const somar = (mapa, chave, ev) => {
    const atual = mapa.get(chave) ?? { registros: 0, ultimo: null };
    atual.registros++;
    if (!atual.ultimo || String(ev.inicio) > String(atual.ultimo.inicio)) atual.ultimo = ev;
    mapa.set(chave, atual);
  };
  const eventos = (historico?.eventos ?? []).filter((e) => e && e.tipo === tipo);
  for (const ev of eventos) {
    for (const z of new Set(ev.zonas ?? [])) somar(porBairro, String(z), ev);
    for (const r of new Set(ev.regioes ?? [])) somar(porRegiao, String(r), ev);
  }
  return { eventos, porBairro, porRegiao };
}

/**
 * Analisa um alerta. Devolve as regiões em ordem, cada uma com os números que justificam estar na lista.
 * Inundação: bairros com domicílios de terreno até o nível; primeiro os que mais alagaram na cheia de 2024.
 * Chuva intensa: bairros e regiões com alagamento por chuva registrado desde 2024.
 * Vendaval e outros: o histórico não tem registro por bairro; a lista fica vazia e o motivo vai junto.
 */
export function analisarImpacto({ alerta, cenario = null, historico = null, aoVivo = null, nomesBairros = new Map() }) {
  const v = ultimaVersao(alerta);
  const kind = Number.isInteger(alerta?.kind) && alerta.kind >= 0 && alerta.kind < PERIGOS.length ? alerta.kind : 3;
  const regioesNomes = nomesDasRegioes(cenario);
  const nomes = new Map(nomesBairros);
  for (const b of cenario?.bairros ?? []) if (b?.code && b?.nome && !nomes.has(b.code)) nomes.set(b.code, String(b.nome).slice(0, 60));
  const codigo = String(alerta?.code ?? 'all');
  const base = {
    alerta_id: alerta?.id ?? null,
    versao: String(v.time ?? ''),
    kind,
    perigo: PERIGOS[kind],
    gravidade: GRAVIDADES[v.severity] ?? GRAVIDADES[0],
    area: { code: codigo, nome: nomeDaArea(codigo, nomes, regioesNomes) },
    valido_ate: String(alerta?.until ?? ''),
    nivel: null,
    criterio: 'sem_historico',
    regioes: [],
    codigos: [], // todos os códigos da lista (para o cidadão saber se o seu bairro está nela)
    total_regioes: 0,
    domicilios_ate_nivel: 0,
    eventos_no_historico: 0,
    historico_desde: historico?.desde ?? null,
  };
  const bairrosNaArea = (cenario?.bairros ?? []).filter((b) => b?.code && cobre(codigo, b.code));

  if (kind === 0) {
    const nivel = nivelDoCruzamento(v, aoVivo);
    base.nivel = nivel;
    const { eventos, porBairro } = contarEventos(historico, 'cheia');
    base.eventos_no_historico = eventos.length;
    const idx = nivel ? indiceDoNivel(cenario?.niveis_m, nivel.valor_m) : null;
    if (nivel && idx !== null && idx >= 0) base.nivel.nivel_cenario_m = arred(cenario.niveis_m[idx], 1);
    const linhas = bairrosNaArea.map((b) => {
      const conta = (lista) => (idx !== null && idx >= 0 && Array.isArray(lista) && num(lista[idx]) !== null ? lista[idx] : 0);
      const fora = conta(b.fora_dique), atras = conta(b.atras_dique);
      const alagou = typeof b.alagou_2024 === 'number' ? b.alagou_2024 : b.alagou_2024 === true ? true : 0;
      const ev = porBairro.get(b.code);
      return {
        tipo: 'bairro', code: b.code, nome: nomes.get(b.code) ?? b.code, regiao: b.macro ? String(b.macro).slice(0, 60) : '',
        domicilios_ate_nivel: fora + atras, fora_dique: fora, atras_dique: atras,
        alagou_2024: alagou, registros: ev?.registros ?? 0,
        ultimo_registro: ev?.ultimo ? fmtData(ev.ultimo.inicio) : '',
      };
    });
    const temRegistro = (r) => r.registros > 0 || r.alagou_2024 === true || r.alagou_2024 > 0;
    let lista;
    if (nivel && idx !== null && idx >= 0) {
      base.criterio = 'terreno_e_historico';
      lista = linhas.filter((r) => r.domicilios_ate_nivel > 0)
        // primeiro quem mais alagou na cheia de 2024 (impacto observado); depois os demais, por domicílios até o nível
        .sort((a, b) => Number(temRegistro(b)) - Number(temRegistro(a)) || (Number(b.alagou_2024) || 0) - (Number(a.alagou_2024) || 0)
          || b.domicilios_ate_nivel - a.domicilios_ate_nivel || a.nome.localeCompare(b.nome));
    } else if (nivel && idx === -1) {
      base.criterio = 'nivel_abaixo_do_terreno';
      base.nivel.minimo_cenario_m = cenario.niveis_m[0];
      lista = [];
    } else {
      base.criterio = 'historico';
      lista = linhas.filter(temRegistro)
        .sort((a, b) => (Number(b.alagou_2024) || 0) - (Number(a.alagou_2024) || 0) || b.registros - a.registros || a.nome.localeCompare(b.nome));
    }
    base.total_regioes = lista.length;
    base.codigos = lista.map((r) => r.code);
    base.domicilios_ate_nivel = lista.reduce((s, r) => s + r.domicilios_ate_nivel, 0);
    base.regioes = lista.slice(0, MAX_REGIOES);
    return base;
  }

  if (kind === 2) {
    const { eventos, porBairro, porRegiao } = contarEventos(historico, 'chuva');
    base.eventos_no_historico = eventos.length;
    base.criterio = 'historico_chuva';
    const linhas = [];
    for (const [code, ev] of porBairro) {
      if (!cobre(codigo, code)) continue;
      const b = (cenario?.bairros ?? []).find((x) => x.code === code);
      linhas.push({
        tipo: 'bairro', code, nome: nomes.get(code) ?? code, regiao: b?.macro ? String(b.macro).slice(0, 60) : '',
        registros: ev.registros, ultimo_registro: fmtData(ev.ultimo?.inicio), chuva_ultimo: ev.ultimo?.chuva ? String(ev.ultimo.chuva).slice(0, 90) : '',
      });
    }
    for (const [code, ev] of porRegiao) {
      // região inteira citada sem bairro exato: entra se o alerta cobre a região (ou o município)
      if (!(codigo === 'all' || codigo === code || codigo.startsWith(code + '.'))) continue;
      linhas.push({
        tipo: 'regiao', code, nome: `${regioesNomes.get(code) ?? code} (região, sem bairro exato)`, regiao: regioesNomes.get(code) ?? code,
        registros: ev.registros, ultimo_registro: fmtData(ev.ultimo?.inicio), chuva_ultimo: ev.ultimo?.chuva ? String(ev.ultimo.chuva).slice(0, 90) : '',
      });
    }
    linhas.sort((a, b) => b.registros - a.registros || String(b.ultimo_registro.split('/').reverse().join('')).localeCompare(a.ultimo_registro.split('/').reverse().join('')) || a.nome.localeCompare(b.nome));
    base.total_regioes = linhas.length;
    base.codigos = linhas.map((r) => r.code);
    base.regioes = linhas.slice(0, MAX_REGIOES);
    return base;
  }

  return base; // vendaval e outros: sem registro por bairro no histórico disponível
}

/** Motivo de uma região em uma frase curta (usado nos fatos, no texto sem IA e no app). */
export function motivoDaRegiao(r, analise) {
  const partes = [];
  if (analise?.kind === 0) {
    const nivel = analise.nivel?.nivel_cenario_m ?? analise.nivel?.valor_m;
    if (r.domicilios_ate_nivel > 0 && nivel != null) {
      const onde = r.fora_dique > 0 && r.atras_dique > 0 ? ` (${fmtNumero(r.fora_dique)} fora do dique e ${fmtNumero(r.atras_dique)} atrás do dique)`
        : r.fora_dique > 0 ? ', fora do dique' : ', atrás do dique';
      partes.push(`${fmtNumero(r.domicilios_ate_nivel)} domicílios com terreno até ${fmtNumero(nivel)} m${onde}`);
    }
    if (typeof r.alagou_2024 === 'number' && r.alagou_2024 > 0) partes.push(`${fmtNumero(r.alagou_2024)} domicílios alagaram na cheia de 2024`);
    else if (r.alagou_2024 === true) partes.push('alagou na cheia de 2024');
    else if (r.domicilios_ate_nivel > 0) partes.push('sem alagamento registrado em 2024');
  } else if (analise?.kind === 2) {
    partes.push(`${fmtNumero(r.registros)} ${r.registros === 1 ? 'alagamento por chuva registrado' : 'alagamentos por chuva registrados'} desde 2024`);
    if (r.ultimo_registro) partes.push(`o último em ${r.ultimo_registro}${r.chuva_ultimo ? ` (${r.chuva_ultimo})` : ''}`);
  }
  return partes.join('; ');
}

const CRITERIOS = {
  terreno_e_historico: 'bairros com domicílios de terreno até o nível do cruzamento; primeiro os que mais alagaram na cheia de 2024, depois os demais, por número de domicílios até o nível',
  nivel_abaixo_do_terreno: 'o nível do cruzamento fica abaixo da menor altura calculada do terreno, então nenhum bairro entra pela altura do terreno',
  historico: 'sem nível disponível, a lista usa só os bairros que já alagaram em cheia',
  historico_chuva: 'bairros e regiões com alagamento por chuva registrado no histórico, por número de registros',
  sem_historico: 'o histórico disponível não registra este tipo de evento por bairro, então a análise não aponta regiões',
};

/** Fatos para a IA: [{chave, rotulo, valor, unidade}]. Tudo aqui foi calculado pelo código. */
export function fatosDoImpacto(analise, aoVivo = null) {
  const fatos = [];
  const ate = fmtDataHora(analise.valido_ate);
  fatos.push({
    chave: 'alerta', rotulo: `Alerta publicado pela Defesa Civil: ${analise.perigo}, gravidade ${analise.gravidade}, para ${analise.area.nome}`,
    valor: ate ? `válido até ${ate}` : 'validade não informada', unidade: '',
  });
  const n = analise.nivel;
  if (n) {
    fatos.push({ chave: 'nivel', rotulo: n.rotulo, valor: n.valor_m, unidade: 'm' });
    if (n.medido_em) fatos.push({ chave: 'nivel_em', rotulo: 'Medição da estação Pelotas da FURG/CIEX feita em', valor: n.medido_em, unidade: '' });
    if (n.nivel_cenario_m != null && n.nivel_cenario_m !== n.valor_m) {
      fatos.push({ chave: 'nivel_cenario', rotulo: 'Nível mais próximo calculado para o terreno', valor: n.nivel_cenario_m, unidade: 'm' });
    }
    if (n.minimo_cenario_m != null) fatos.push({ chave: 'nivel_minimo', rotulo: 'Menor nível calculado para o terreno da cidade', valor: n.minimo_cenario_m, unidade: 'm' });
  } else if (analise.kind === 0) {
    fatos.push({ chave: 'nivel', rotulo: 'Nível da água para o cruzamento', valor: 'não informado no alerta e sem leitura recente da FURG', unidade: '' });
  }
  // leitura ao vivo da FURG como contexto, quando o nível do cruzamento veio do alerta
  const f = aoVivo?.furg;
  if (n?.origem !== 'furg' && f?.status === 'ok' && num(f.valor_cm) !== null) {
    fatos.push({ chave: 'furg_nivel', rotulo: 'Nível medido agora na estação Pelotas da FURG/CIEX, referência Imbituba', valor: arred(f.valor_cm), unidade: 'cm' });
  }
  const i = aoVivo?.inmet;
  if (i?.status === 'ok') {
    const avisos = i.avisos ?? [];
    fatos.push({ chave: 'inmet_avisos_qtd', rotulo: 'Avisos do INMET vigentes ou futuros para Pelotas', valor: avisos.length, unidade: '' });
    avisos.slice(0, 2).forEach((a, k) => fatos.push({
      chave: `inmet_aviso_${k + 1}`, rotulo: `Aviso do INMET: ${a.evento || 'evento não informado'}, severidade ${a.severidade || 'não informada'}`,
      valor: fmtDataHora(a.inicio) && fmtDataHora(a.fim) ? `de ${fmtDataHora(a.inicio)} até ${fmtDataHora(a.fim)}` : 'período não informado', unidade: '',
    }));
  }
  fatos.push({ chave: 'criterio', rotulo: 'Critério da lista de regiões', valor: CRITERIOS[analise.criterio] ?? '', unidade: '' });
  if (analise.kind === 0 || analise.kind === 2) {
    fatos.push({
      chave: 'historico_eventos', rotulo: `Registros de ${analise.kind === 0 ? 'cheia' : 'alagamento por chuva'} no histórico de alagamentos${analise.historico_desde ? ` desde ${fmtData(analise.historico_desde)}` : ''}`,
      valor: analise.eventos_no_historico, unidade: '',
    });
  }
  fatos.push({ chave: 'regioes_qtd', rotulo: 'Regiões na lista', valor: analise.total_regioes, unidade: '' });
  analise.regioes.forEach((r, k) => fatos.push({
    chave: `regiao_${k + 1}`, rotulo: `Região ${k + 1} da lista: ${r.nome}${r.tipo === 'bairro' && r.regiao ? ` (região ${r.regiao})` : ''}`,
    valor: motivoDaRegiao(r, analise) || 'sem detalhe', unidade: '',
  }));
  if (analise.kind === 0 && analise.criterio === 'terreno_e_historico') {
    fatos.push({ chave: 'domicilios_total', rotulo: 'Domicílios com terreno até o nível, somando todos os bairros da lista', valor: analise.domicilios_ate_nivel, unidade: 'domicílios' });
  }
  return fatos;
}

export const INSTRUCAO_IMPACTO = [
  'Você explica para a população de Pelotas (RS) quais regiões podem ser mais afetadas por um alerta da Defesa Civil, a partir de uma lista de fatos calculados pelo sistema.',
  'Regras obrigatórias:',
  '- Escreva de 3 a 5 frases curtas, em português simples, no campo "texto".',
  '- Cite as regiões na ordem dos fatos (no máximo 4) e diga por que cada uma aparece, usando o motivo escrito nos fatos.',
  '- Diga que a lista vem do histórico de alagamentos e da altura do terreno, e que não é uma previsão exata.',
  '- Use somente os números que estão nos fatos, em algarismos, copiados exatamente como aparecem. Não some, não arredonde, não crie percentuais.',
  '- Escreva datas como DD/MM/AAAA e horas como HH:MM, iguais às dos fatos.',
  '- Se a lista de regiões estiver vazia, explique o motivo usando o critério dos fatos.',
  '- Nunca diga que alguém ou algum lugar está "seguro". Não dê ordem de evacuação e não invente orientações.',
  '- No campo "sugestoes", escreva até 3 ações para a Defesa Civil (avisar os bairros listados, conferir em campo, confirmar uma leitura).',
  'Responda somente com JSON: {"texto": "...", "sugestoes": ["..."]}.',
].join('\n');

/** Texto sem IA: montado pelo código, só com os fatos. */
export function textoModeloImpacto(analise) {
  let texto;
  if (!analise.regioes.length) {
    texto = `Análise montada pelo sistema, sem IA. Para este alerta de ${analise.perigo.toLowerCase()}, a lista não aponta regiões: ${CRITERIOS[analise.criterio]}.`;
  } else {
    const itens = analise.regioes.slice(0, 4).map((r) => `${r.nome} (${motivoDaRegiao(r, analise)})`);
    texto = `Análise montada pelo sistema, sem IA, a partir do histórico de alagamentos e da altura do terreno; não é uma previsão exata. `
      + `Regiões que podem ser mais afetadas por este alerta de ${analise.perigo.toLowerCase()}: ${itens.join('; ')}.`;
  }
  const sugestoes = analise.regioes.length
    ? ['Avisar primeiro os moradores dos bairros listados.', 'Conferir em campo a situação dos bairros listados antes de divulgar números.']
    : ['Comunicar as orientações do alerta para toda a área.'];
  return { texto, sugestoes };
}

/** Versão enxuta da análise aprovada, que vai para o estado público e para o cidadão. */
export function analisePublica(analise) {
  return {
    perigo: analise.perigo,
    kind: analise.kind,
    criterio: analise.criterio,
    nivel: analise.nivel ? { valor_m: analise.nivel.valor_m, origem: analise.nivel.origem } : null,
    total_regioes: analise.total_regioes,
    codigos: analise.codigos.slice(0, 200),
    regioes: analise.regioes.map((r) => ({ tipo: r.tipo, code: r.code, nome: r.nome, regiao: r.regiao, motivo: motivoDaRegiao(r, analise) })),
  };
}
