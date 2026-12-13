// impacto.js: regiões que podem ser afetadas por um alerta.
// O código cruza o alerta com o nível da água (o previsto no alerta ou, sem ele, o pico provisório medido pela FURG),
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

/**
 * Início do alerta em hora local de Pelotas ("AAAA-MM-DDTHH:MM"), a partir da primeira versão.
 * O painel grava "13/12/2026, 03:17"; aceita também "2026-12-13T03:17".
 */
export function inicioDoAlerta(alerta) {
  const t = String(alerta?.versions?.[0]?.time ?? '');
  let m = /^(\d{2})\/(\d{2})\/(\d{4}),?\s+(\d{2}):(\d{2})/.exec(t);
  if (m) return `${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}`;
  m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(t);
  return m ? `${m[1]}T${m[2]}` : null;
}

const minutos = (local) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(local ?? ''));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) / 60000 : NaN;
};
const TOLERANCIA_INICIO_MIN = 60; // a última leitura antes do alerta conta, se for de até 1 h antes

/**
 * Pico provisório: o maior nível medido na estação Pelotas desde o início do alerta. É um piso: o pico real
 * é igual ou maior. `serie` são leituras válidas (sem repetições de sensor parado); `anterior` é o pico já
 * guardado, que vale mesmo depois de sair da janela de 5 dias da FURG. Devolve null se não há leitura.
 */
export function picoDesde(serie, inicio, anterior = null) {
  const t0 = minutos(inicio);
  if (Number.isNaN(t0)) return anterior ?? null;
  let melhor = anterior && anterior.desde === inicio && num(anterior.valor_cm) !== null ? anterior : null;
  const pontos = (serie ?? []).filter((p) => num(p?.valor_cm) !== null && !Number.isNaN(minutos(p.data_hora_local)));
  const antes = pontos.filter((p) => minutos(p.data_hora_local) < t0).pop();
  const candidatos = pontos.filter((p) => minutos(p.data_hora_local) >= t0);
  if (antes && t0 - minutos(antes.data_hora_local) <= TOLERANCIA_INICIO_MIN) candidatos.push(antes);
  for (const p of candidatos) {
    if (!melhor || p.valor_cm > melhor.valor_cm) melhor = { valor_cm: p.valor_cm, medido_em: p.data_hora_local, desde: inicio };
  }
  return melhor ? { valor_cm: melhor.valor_cm, medido_em: melhor.medido_em, desde: inicio } : null;
}

/**
 * Nível usado no cruzamento, nesta ordem: o previsto no alerta (a Defesa Civil sempre ganha); o pico
 * provisório medido pela FURG desde o início do alerta; a leitura de agora, só se o sensor não estiver
 * parado e não houver série. Leitura parada nunca entra.
 */
function nivelDoCruzamento(versao, aoVivo, pico) {
  const previsto = num(versao?.level_m);
  if (previsto !== null) return { valor_m: arred(previsto), origem: 'alerta', rotulo: 'Nível previsto do canal informado no alerta' };
  if (pico && num(pico.valor_cm) !== null) {
    return {
      valor_m: arred(pico.valor_cm / 100), valor_cm: arred(pico.valor_cm, 1), origem: 'furg_pico', medido_em: fmtDataHora(pico.medido_em), desde: fmtDataHora(pico.desde),
      rotulo: 'Pico provisório: maior nível medido na estação Pelotas da FURG/CIEX desde o início do alerta (referência Imbituba); o pico real pode ser maior',
    };
  }
  const f = aoVivo?.furg;
  if (f?.status === 'ok' && num(f.valor_cm) !== null) {
    return {
      valor_m: arred(f.valor_cm / 100), valor_cm: arred(f.valor_cm, 1), origem: 'furg', medido_em: fmtDataHora(f.data_hora_local),
      rotulo: 'Nível medido agora na estação Pelotas da FURG/CIEX (referência Imbituba)',
    };
  }
  return null;
}

/** Índice do nível no cenário: -1 abaixo da faixa calculada; o último se passar dela. */
export function indiceDoNivel(niveis, valor) {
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
 * Vendaval: o terreno não diz por onde o vento passa; a área do alerta inteira entra na lista, com os bairros de mais
 *   domicílios primeiro, e o vendaval de 06/08/2026 (dados/vendaval_2026-08-06.json) entra como referência.
 * Outros: a lista fica vazia e o motivo vai junto.
 */
export function analisarImpacto({ alerta, cenario = null, historico = null, aoVivo = null, nomesBairros = new Map(), pico = null, vendaval = null }) {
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
    const nivel = nivelDoCruzamento(v, aoVivo, pico);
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
      // terreno até o nível OU alagamento registrado: há bairros que alagaram em 2024 com o terreno bem acima
      // do nível do canal (ex.: Vila Peres, ~19 m), e eles não podem sumir da lista
      lista = linhas.filter((r) => r.domicilios_ate_nivel > 0 || temRegistro(r))
        // primeiro quem mais alagou na cheia de 2024 (impacto observado); depois os demais, por domicílios até o nível
        .sort((a, b) => Number(temRegistro(b)) - Number(temRegistro(a)) || (Number(b.alagou_2024) || 0) - (Number(a.alagou_2024) || 0)
          || b.domicilios_ate_nivel - a.domicilios_ate_nivel || a.nome.localeCompare(b.nome));
    } else if (nivel && idx === -1) {
      base.criterio = 'nivel_abaixo_do_terreno';
      base.nivel.minimo_cenario_m = cenario.niveis_m[0];
      lista = linhas.filter(temRegistro)
        .sort((a, b) => (Number(b.alagou_2024) || 0) - (Number(a.alagou_2024) || 0) || b.registros - a.registros || a.nome.localeCompare(b.nome));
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

  if (kind === 1) {
    base.criterio = 'vendaval_area_toda';
    const corredor = vendaval && typeof vendaval.por_zona === 'object' ? vendaval.por_zona : {};
    const linhas = bairrosNaArea.map((b) => ({
      tipo: 'bairro', code: b.code, nome: nomes.get(b.code) ?? b.code, regiao: b.macro ? String(b.macro).slice(0, 60) : '',
      domicilios: num(b.domicilios_total) ?? 0, corredor_2026: num(corredor[b.code]) ?? 0,
    })).filter((r) => r.domicilios > 0)
      .sort((a, b) => b.domicilios - a.domicilios || a.nome.localeCompare(b.nome));
    base.total_regioes = linhas.length;
    base.codigos = linhas.map((r) => r.code);
    base.domicilios_na_area = linhas.reduce((t, r) => t + r.domicilios, 0);
    base.regioes = linhas.slice(0, MAX_REGIOES);
    const p = vendaval?.prefeitura, rel = vendaval?.relato;
    if (p && num(vendaval.domicilios) !== null) {
      const telhas = num(rel?.atendimentos) !== null && num(rel?.telhas_por_casa) !== null ? rel.atendimentos * rel.telhas_por_casa : null;
      base.vendaval_ref = {
        data: '06/08/2026', largura_m: num(vendaval.largura_m), comprimento_km: num(vendaval.comprimento_km),
        domicilios_corredor: vendaval.domicilios, edificacoes_corredor: num(p.edificacoes_no_corredor), edificacoes_danos: num(p.edificacoes_com_danos),
        atendimentos: num(rel?.atendimentos), telhas, toneladas: telhas !== null && num(rel?.kg_por_telha) !== null ? arred(telhas * rel.kg_por_telha / 1000, 0) : null,
      };
    }
    return base;
  }

  return base; // outros: sem registro por bairro no histórico disponível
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
    else if (r.alagou_2024 === true || r.registros > 0) partes.push('alagou na cheia de 2024');
    else if (r.domicilios_ate_nivel > 0) partes.push('sem alagamento registrado em 2024');
    if (!(r.domicilios_ate_nivel > 0) && nivel != null) partes.push(`nenhum domicílio com terreno até ${fmtNumero(nivel)} m`);
  } else if (analise?.kind === 1) {
    partes.push(`${fmtNumero(r.domicilios)} domicílios no bairro`);
    if (r.corredor_2026 > 0) partes.push(`${fmtNumero(r.corredor_2026)} deles ficavam no corredor do vendaval de 06/08/2026`);
  } else if (analise?.kind === 2) {
    partes.push(`${fmtNumero(r.registros)} ${r.registros === 1 ? 'alagamento por chuva registrado' : 'alagamentos por chuva registrados'} desde 2024`);
    if (r.ultimo_registro) partes.push(`o último em ${r.ultimo_registro}${r.chuva_ultimo ? ` (${r.chuva_ultimo})` : ''}`);
  }
  return partes.join('; ');
}

const CRITERIOS = {
  terreno_e_historico: 'bairros com domicílios de terreno até o nível do cruzamento ou que alagaram na cheia de 2024; primeiro os que mais alagaram em 2024, depois os demais, por número de domicílios até o nível',
  nivel_abaixo_do_terreno: 'o nível do cruzamento fica abaixo da menor altura calculada do terreno, então nenhum bairro entra pela altura do terreno; a lista traz só os bairros que alagaram na cheia de 2024',
  historico: 'sem nível disponível, a lista usa só os bairros que já alagaram em cheia',
  historico_chuva: 'bairros e regiões com alagamento por chuva registrado no histórico, por número de registros',
  sem_historico: 'o histórico disponível não registra este tipo de evento por bairro, então a análise não aponta regiões',
  vendaval_area_toda: 'o vendaval pode atingir qualquer bairro da área do alerta, e não dá para saber antes por onde o vento mais forte vai passar; a lista mostra primeiro os bairros com mais domicílios, onde mais casas podem ser atingidas',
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
    if (n.medido_em) fatos.push({ chave: 'nivel_em', rotulo: n.origem === 'furg_pico' ? 'Medição do pico provisório feita em' : 'Medição da estação Pelotas da FURG/CIEX feita em', valor: n.medido_em, unidade: '' });
    if (n.desde) fatos.push({ chave: 'nivel_desde', rotulo: 'Início do alerta, a partir do qual o pico provisório é contado', valor: n.desde, unidade: '' });
    if (n.nivel_cenario_m != null && n.nivel_cenario_m !== n.valor_m) {
      fatos.push({ chave: 'nivel_cenario', rotulo: 'Nível mais próximo calculado para o terreno', valor: n.nivel_cenario_m, unidade: 'm' });
    }
    if (n.minimo_cenario_m != null) fatos.push({ chave: 'nivel_minimo', rotulo: 'Menor nível calculado para o terreno da cidade', valor: n.minimo_cenario_m, unidade: 'm' });
  } else if (analise.kind === 0) {
    fatos.push({ chave: 'nivel', rotulo: 'Nível da água para o cruzamento', valor: 'não informado no alerta e sem leitura válida da FURG desde o início do alerta', unidade: '' });
  }
  // leitura ao vivo da FURG como contexto, quando o nível do cruzamento não é a própria leitura de agora
  const f = aoVivo?.furg;
  if (n?.origem !== 'furg' && f?.status === 'ok' && num(f.valor_cm) !== null) {
    fatos.push({ chave: 'furg_nivel', rotulo: 'Nível medido agora na estação Pelotas da FURG/CIEX, referência Imbituba', valor: arred(f.valor_cm), unidade: 'cm' });
  } else if (f?.status === 'parada' && f.parada_desde) {
    fatos.push({ chave: 'furg_situacao', rotulo: 'Estação Pelotas da FURG/CIEX: o sensor repete o mesmo valor, leitura não usada', valor: `parada desde ${fmtDataHora(f.parada_desde)}`, unidade: '' });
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
  if (analise.kind === 1) {
    fatos.push({ chave: 'domicilios_area', rotulo: 'Domicílios na área do alerta (IBGE, Censo 2022)', valor: analise.domicilios_na_area ?? 0, unidade: 'domicílios' });
    const ref = analise.vendaval_ref;
    if (ref) {
      fatos.push({ chave: 'vendaval_ref_corredor', rotulo: `Vendaval de ${ref.data}: domicílios no corredor de ${fmtNumero(ref.largura_m)} m da Gotuzzo ao Barro Duro, calculado pelo sistema`, valor: ref.domicilios_corredor, unidade: 'domicílios' });
      if (ref.edificacoes_danos !== null) fatos.push({ chave: 'vendaval_ref_danos', rotulo: `Vendaval de ${ref.data}: edificações com danos, segundo a prefeitura`, valor: ref.edificacoes_danos, unidade: 'edificações' });
      if (ref.telhas !== null) fatos.push({ chave: 'vendaval_ref_telhas', rotulo: `Telhas para ${fmtNumero(ref.atendimentos)} atendimentos como os de ${ref.data}, a 15 telhas por casa (números da Defesa Civil)`, valor: ref.telhas, unidade: 'telhas' });
      if (ref.toneladas !== null) fatos.push({ chave: 'vendaval_ref_toneladas', rotulo: 'Peso dessas telhas, a 30 kg cada', valor: ref.toneladas, unidade: 'toneladas' });
    }
  }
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
  '- Se o nível for um pico provisório, diga que é o maior nível medido desde o início do alerta e que o pico real pode ser maior.',
  '- Se a lista de regiões estiver vazia, explique o motivo usando o critério dos fatos.',
  '- Se o perigo for Vendaval: diga que o aviso vale para toda a área do alerta e que não dá para saber antes por onde o vento mais forte vai passar; diga que a lista mostra onde há mais casas, não onde o vento vai passar; não fale de histórico de alagamentos nem de altura do terreno; se houver fatos do vendaval de 06/08/2026, use-os como referência do tamanho do estrago.',
  '- Nunca diga que alguém ou algum lugar está "seguro". Não dê ordem de evacuação e não invente orientações.',
  '- No campo "sugestoes", escreva até 3 ações para a Defesa Civil (avisar os bairros listados, conferir em campo, confirmar uma leitura).',
  'Responda somente com JSON: {"texto": "...", "sugestoes": ["..."]}.',
].join('\n');

/** Texto sem IA: montado pelo código, só com os fatos. */
export function textoModeloImpacto(analise) {
  let texto;
  if (analise.kind === 1) {
    const ref = analise.vendaval_ref;
    texto = `Análise montada pelo sistema, sem IA. O aviso de vendaval vale para ${analise.area.nome}, com ${fmtNumero(analise.domicilios_na_area ?? 0)} domicílios: não dá para saber antes por onde o vento mais forte vai passar. `
      + `Bairros com mais domicílios: ${analise.regioes.slice(0, 4).map((r) => r.nome).join(', ')}.`
      + (ref ? ` Referência: no vendaval de ${ref.data}, o corredor de ${fmtNumero(ref.largura_m)} m tinha ${fmtNumero(ref.domicilios_corredor)} domicílios${ref.edificacoes_danos !== null ? ` e a prefeitura contou ${fmtNumero(ref.edificacoes_danos)} edificações com danos` : ''}.` : '');
  } else if (!analise.regioes.length) {
    texto = `Análise montada pelo sistema, sem IA. Para este alerta de ${analise.perigo.toLowerCase()}, a lista não aponta regiões: ${CRITERIOS[analise.criterio]}.`;
  } else {
    const itens = analise.regioes.slice(0, 4).map((r) => `${r.nome} (${motivoDaRegiao(r, analise)})`);
    texto = `Análise montada pelo sistema, sem IA, a partir do histórico de alagamentos e da altura do terreno; não é uma previsão exata. `
      + `Regiões que podem ser mais afetadas por este alerta de ${analise.perigo.toLowerCase()}: ${itens.join('; ')}.`;
  }
  const sugestoes = analise.kind === 1
    ? ['Divulgar o aviso e o protocolo de vendaval para toda a cidade.', 'Conferir o estoque de lonas e telhas antes do temporal.', 'Combinar com a companhia de energia a prioridade de quem depende de aparelho elétrico.']
    : analise.regioes.length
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
    nivel: analise.nivel ? {
      valor_m: analise.nivel.valor_m, valor_cm: analise.nivel.valor_cm ?? null, origem: analise.nivel.origem,
      medido_em: analise.nivel.medido_em ?? null, desde: analise.nivel.desde ?? null, nivel_cenario_m: analise.nivel.nivel_cenario_m ?? null,
    } : null,
    total_regioes: analise.total_regioes,
    codigos: analise.codigos.slice(0, 200),
    regioes: analise.regioes.map((r) => ({ tipo: r.tipo, code: r.code, nome: r.nome, regiao: r.regiao, motivo: motivoDaRegiao(r, analise) })),
  };
}
