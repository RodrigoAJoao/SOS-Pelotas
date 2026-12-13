// estado-base.js: forma do estado compartilhado do Elo, sem disco.
// Usado pelo estado em arquivo (estado.js, servidor Node) e pelo estado no banco D1 (Worker da Cloudflare).

export const vazio = () => ({ atualizado_em: null, alertas: [], abrigos: [], nivel: null, resumo_aprovado: null });

/** Aceita qualquer coisa lida (arquivo, banco) e devolve um estado no formato combinado. */
export function sanear(bruto) {
  const e = vazio();
  if (!bruto || typeof bruto !== 'object') return e;
  if (typeof bruto.atualizado_em === 'string') e.atualizado_em = bruto.atualizado_em;
  if (Array.isArray(bruto.alertas)) e.alertas = bruto.alertas;
  if (Array.isArray(bruto.abrigos)) e.abrigos = bruto.abrigos;
  if (bruto.nivel && typeof bruto.nivel === 'object') e.nivel = bruto.nivel;
  if (bruto.resumo_aprovado && typeof bruto.resumo_aprovado === 'object') e.resumo_aprovado = bruto.resumo_aprovado;
  return e;
}
