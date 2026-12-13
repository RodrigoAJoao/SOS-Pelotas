// estado-base.js: forma do estado compartilhado do Elo, sem disco.
// Usado pelo estado em arquivo (estado.js, servidor Node) e pelo estado no banco D1 (Worker da Cloudflare).

// picos_furg: { [id do alerta]: { valor_cm, medido_em, desde, nivel_cenario_m } }, o maior nível medido desde o início
// de cada alerta de inundação (pico provisório), guardado porque a FURG só mantém 5 dias.
// locais_fora: [{ chave, nome, em }], locais padrão (escolas, saúde, postos...) que o gestor retirou da lista do cidadão.
export const vazio = () => ({ atualizado_em: null, alertas: [], abrigos: [], nivel: null, resumo_aprovado: null, impactos: {}, picos_furg: {}, locais_fora: [] });

/** Aceita qualquer coisa lida (arquivo, banco) e devolve um estado no formato combinado. */
export function sanear(bruto) {
  const e = vazio();
  if (!bruto || typeof bruto !== 'object') return e;
  if (typeof bruto.atualizado_em === 'string') e.atualizado_em = bruto.atualizado_em;
  if (Array.isArray(bruto.alertas)) e.alertas = bruto.alertas;
  if (Array.isArray(bruto.abrigos)) e.abrigos = bruto.abrigos;
  if (bruto.nivel && typeof bruto.nivel === 'object') e.nivel = bruto.nivel;
  if (bruto.resumo_aprovado && typeof bruto.resumo_aprovado === 'object') e.resumo_aprovado = bruto.resumo_aprovado;
  if (bruto.impactos && typeof bruto.impactos === 'object' && !Array.isArray(bruto.impactos)) e.impactos = bruto.impactos;
  if (bruto.picos_furg && typeof bruto.picos_furg === 'object' && !Array.isArray(bruto.picos_furg)) e.picos_furg = bruto.picos_furg;
  if (Array.isArray(bruto.locais_fora)) e.locais_fora = bruto.locais_fora;
  return e;
}
