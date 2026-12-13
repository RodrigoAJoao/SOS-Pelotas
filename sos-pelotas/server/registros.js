// registros.js: registros do acompanhamento e das métricas (trajetos compartilhados e cliques do app do cidadão).
// Ficam FORA do estado público (GET /api/estado): posição de pessoa só sai para o gestor, pelas rotas com PIN.
// Interface: { ler(chave), gravar(chave, valor, validadeMs), apagar(chave), listar(prefixo) }.
// - registrosEmMemoria(): testes e servidor sem disco.
// - abrirRegistros(arquivo): servidor Node; grava em data/registros.json (fora do git), no máximo a cada 2 s.
// - Na Cloudflare, o mesmo formato vem do banco D1 (cloudflare/src/armazem-d1.js).
import { lerJson, gravarJsonAtomico } from './estado.js';

const MAX_REGISTROS = 50_000; // teto de segurança: acima disso, os mais antigos saem primeiro

function base(inicial = {}, aoMudar = () => {}) {
  const mapa = new Map(Object.entries(inicial));
  const vivo = (r) => r && (!r.expira || r.expira > Date.now());
  function podar() {
    for (const [k, r] of mapa) if (!vivo(r)) mapa.delete(k);
    if (mapa.size > MAX_REGISTROS) {
      const velhos = [...mapa.keys()].sort().slice(0, mapa.size - MAX_REGISTROS);
      for (const k of velhos) mapa.delete(k);
    }
  }
  return {
    mapa,
    async ler(chave) {
      const r = mapa.get(chave);
      return vivo(r) ? structuredClone(r.valor) : null;
    },
    async gravar(chave, valor, validadeMs = 0) {
      mapa.set(chave, { valor: structuredClone(valor), expira: validadeMs ? Date.now() + validadeMs : 0 });
      if (mapa.size > MAX_REGISTROS) podar();
      aoMudar();
    },
    async apagar(chave) {
      if (mapa.delete(chave)) aoMudar();
    },
    async listar(prefixo) {
      const out = [];
      for (const [k, r] of mapa) if (k.startsWith(prefixo) && vivo(r)) out.push({ chave: k, valor: structuredClone(r.valor) });
      return out;
    },
    podar,
  };
}

export function registrosEmMemoria() {
  const { mapa, podar, ...api } = base();
  return api;
}

export async function abrirRegistros(arquivo, { registrar = console.log } = {}) {
  let inicial = {};
  try {
    const j = await lerJson(arquivo, {});
    if (j && typeof j === 'object' && !Array.isArray(j)) inicial = j;
  } catch {
    registrar('[registros] arquivo ilegível; começando vazio');
  }
  let timer = null, gravando = Promise.resolve();
  const r = base(inicial, () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      r.podar();
      const copia = Object.fromEntries(r.mapa);
      gravando = gravando.then(() => gravarJsonAtomico(arquivo, copia)).catch((e) => registrar(`[registros] não gravou: ${e.message}`));
    }, 2000);
    timer.unref?.();
  });
  r.podar();
  const { mapa, podar, ...api } = r;
  return api;
}
