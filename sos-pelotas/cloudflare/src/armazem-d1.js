// armazem-d1.js: onde o Worker guarda o que o servidor Node guardaria em disco ou na memória.
// Uma tabela só no banco D1 (SQLite da Cloudflare): chave -> JSON, com validade opcional.
// D1 lê na hora o que acabou de ser gravado (o KV pode demorar até 60 s): sem isso, o painel do gestor
// leria a versão antiga logo depois de publicar e desfaria a própria edição.
import { sanear } from '../../server/estado-base.js';
import { ErroHttp } from '../../server/api.js';

const CRIAR = 'CREATE TABLE IF NOT EXISTS dados (chave TEXT PRIMARY KEY, valor TEXT NOT NULL, expira INTEGER)';
const LER = 'SELECT valor, expira FROM dados WHERE chave = ?';
const GRAVAR = 'INSERT INTO dados (chave, valor, expira) VALUES (?, ?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, expira = excluded.expira';
const APAGAR = 'DELETE FROM dados WHERE chave = ?';
const LISTAR = 'SELECT chave, valor FROM dados WHERE chave >= ? AND chave < ? AND (expira IS NULL OR expira > ?) LIMIT 50000';
const LIMPAR = 'DELETE FROM dados WHERE expira IS NOT NULL AND expira < ?';
// Troca condicional do estado: só grava se ninguém gravou desde a leitura (mesmo atualizado_em).
const CRIAR_SE_NOVO = 'INSERT INTO dados (chave, valor, expira) VALUES (?, ?, NULL) ON CONFLICT(chave) DO NOTHING';
const TROCAR = "UPDATE dados SET valor = ? WHERE chave = ? AND json_extract(valor, '$.atualizado_em') IS ?";
const TENTATIVAS = 5;

export function armazemD1(db) {
  let pronto = null; // a tabela é criada uma vez por cópia do Worker
  const preparar = () => (pronto ??= db.prepare(CRIAR).run().catch((e) => { pronto = null; throw e; }));
  return {
    async ler(chave) {
      await preparar();
      const linha = await db.prepare(LER).bind(chave).first();
      if (!linha || (linha.expira && linha.expira < Date.now())) return null;
      try { return JSON.parse(linha.valor); } catch { return null; }
    },
    async gravar(chave, valor, validadeMs = 0) {
      await preparar();
      await db.prepare(GRAVAR).bind(chave, JSON.stringify(valor), validadeMs ? Date.now() + validadeMs : null).run();
    },
    async apagar(chave) {
      await preparar();
      await db.prepare(APAGAR).bind(chave).run();
    },
    /** Registros cuja chave começa com `prefixo` e que não venceram (trajetos e métricas). */
    async listar(prefixo) {
      await preparar();
      const fim = prefixo.slice(0, -1) + String.fromCharCode(prefixo.charCodeAt(prefixo.length - 1) + 1);
      const r = await db.prepare(LISTAR).bind(prefixo, fim, Date.now()).all();
      const out = [];
      for (const l of r?.results ?? []) { try { out.push({ chave: l.chave, valor: JSON.parse(l.valor) }); } catch { /* registro ilegível fica de fora */ } }
      return out;
    },
    /** Apaga o que venceu (resumos não aprovados). Chamado pela tarefa agendada. */
    async limparVencidos() {
      await preparar();
      await db.prepare(LIMPAR).bind(Date.now()).run();
    },
    /** Grava `valor` só se o registro ainda tem a versão `versaoAntiga` (null = registro ainda não existe). */
    async trocar(chave, versaoAntiga, existia, valor) {
      await preparar();
      const r = existia
        ? await db.prepare(TROCAR).bind(JSON.stringify(valor), chave, versaoAntiga).run()
        : await db.prepare(CRIAR_SE_NOVO).bind(chave, JSON.stringify(valor)).run();
      return (r?.meta?.changes ?? 0) > 0;
    },
    /** Lê e diz se o registro existe (para a troca condicional). */
    async lerComExistencia(chave) {
      await preparar();
      const linha = await db.prepare(LER).bind(chave).first();
      if (!linha) return { existia: false, valor: null };
      try { return { existia: true, valor: JSON.parse(linha.valor) }; } catch { return { existia: true, valor: null }; }
    },
  };
}

/**
 * Estado compartilhado (alertas, abrigos, nível, resumo aprovado) no formato de estado.js: { ler, alterar }.
 * Duas cópias do Worker podem gravar ao mesmo tempo: cada alteração relê e só grava se ninguém mudou
 * nesse meio-tempo; se mudou, tenta de novo em cima da versão nova (assim um alerta não apaga o nível).
 */
export function estadoD1(armazem) {
  return {
    ler: async () => sanear(await armazem.ler('estado')),
    async alterar(mudar) {
      for (let i = 0; i < TENTATIVAS; i++) {
        const { existia, valor } = await armazem.lerComExistencia('estado');
        const antes = sanear(valor);
        const novo = structuredClone(antes);
        mudar(novo);
        let carimbo = new Date().toISOString();
        if (carimbo === antes.atualizado_em) carimbo = new Date(Date.parse(carimbo) + 1).toISOString(); // versão sempre muda
        novo.atualizado_em = carimbo;
        const versaoAntiga = valor && typeof valor.atualizado_em === 'string' ? valor.atualizado_em : null;
        if (await armazem.trocar('estado', versaoAntiga, existia, novo)) return structuredClone(novo);
      }
      throw new ErroHttp(409, 'Outra alteração foi gravada ao mesmo tempo. Tente de novo.');
    },
  };
}

/** Resumos da IA à espera de aprovação: valem 1 hora (a aprovação pode cair noutra cópia do Worker). */
export function pendentesD1(armazem, validadeMs = 3_600_000, prefixo = 'resumo:') {
  return {
    guardar: (id, r) => armazem.gravar(prefixo + id, r, validadeMs),
    obter: (id) => armazem.ler(prefixo + id),
    apagar: (id) => armazem.apagar(prefixo + id),
  };
}

/** Trajetos compartilhados e métricas de uso: um registro por chave, fora do estado público. */
export function registrosD1(armazem) {
  return {
    ler: (chave) => armazem.ler(chave),
    gravar: (chave, valor, validadeMs = 0) => armazem.gravar(chave, valor, validadeMs),
    apagar: (chave) => armazem.apagar(chave),
    listar: (prefixo) => armazem.listar(prefixo),
  };
}
