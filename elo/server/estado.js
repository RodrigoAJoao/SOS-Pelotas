// estado.js: estado compartilhado em um arquivo JSON, com escrita atômica.
import { promises as fs } from 'node:fs';
import path from 'node:path';

const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Lê um JSON do disco. Devolve `padrao` se o arquivo não existir. */
export async function lerJson(arquivo, padrao = null) {
  let texto;
  try {
    texto = await fs.readFile(arquivo, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return padrao;
    throw e;
  }
  return JSON.parse(texto);
}

/** Grava em arquivo temporário e renomeia por cima (não deixa arquivo pela metade). */
export async function gravarJsonAtomico(arquivo, dados) {
  await fs.mkdir(path.dirname(arquivo), { recursive: true });
  const tmp = `${arquivo}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(dados, null, 2), 'utf8');
  // No Windows (antivírus, OneDrive) o rename pode falhar por instantes: tenta de novo.
  for (let i = 0; ; i++) {
    try {
      await fs.rename(tmp, arquivo);
      return;
    } catch (e) {
      const passageiro = ['EPERM', 'EBUSY', 'EACCES'].includes(e.code);
      if (!passageiro || i >= 6) {
        await fs.rm(tmp, { force: true }).catch(() => {});
        throw e;
      }
      await pausa(40 * (i + 1));
    }
  }
}

// picos_furg: { [id do alerta]: { valor_cm, medido_em, desde, nivel_cenario_m } }, o maior nível medido desde o início
// de cada alerta de inundação (pico provisório), guardado porque a FURG só mantém 5 dias.
const vazio = () => ({ atualizado_em: null, alertas: [], abrigos: [], nivel: null, resumo_aprovado: null, impactos: {}, picos_furg: {} });

function sanear(bruto) {
  const e = vazio();
  if (!bruto || typeof bruto !== 'object') return e;
  if (typeof bruto.atualizado_em === 'string') e.atualizado_em = bruto.atualizado_em;
  if (Array.isArray(bruto.alertas)) e.alertas = bruto.alertas;
  if (Array.isArray(bruto.abrigos)) e.abrigos = bruto.abrigos;
  if (bruto.nivel && typeof bruto.nivel === 'object') e.nivel = bruto.nivel;
  if (bruto.resumo_aprovado && typeof bruto.resumo_aprovado === 'object') e.resumo_aprovado = bruto.resumo_aprovado;
  if (bruto.impactos && typeof bruto.impactos === 'object' && !Array.isArray(bruto.impactos)) e.impactos = bruto.impactos;
  if (bruto.picos_furg && typeof bruto.picos_furg === 'object' && !Array.isArray(bruto.picos_furg)) e.picos_furg = bruto.picos_furg;
  return e;
}

/**
 * Abre (ou cria) o estado. `ler()` devolve uma cópia; `alterar(fn)` aplica a mudança,
 * carimba `atualizado_em` e grava no disco, uma alteração por vez.
 */
export async function abrirEstado(arquivo, { registrar = console.log } = {}) {
  let atual;
  try {
    atual = sanear(await lerJson(arquivo, null));
  } catch {
    // Arquivo ilegível: guarda uma cópia e recomeça vazio, para o servidor não ficar fora do ar.
    const copia = `${arquivo}.corrompido-${Date.now()}`;
    await fs.rename(arquivo, copia).catch(() => {});
    registrar(`[estado] arquivo ilegível; cópia guardada em ${path.basename(copia)} e estado reiniciado`);
    atual = vazio();
  }
  let fila = Promise.resolve();

  return {
    ler: () => structuredClone(atual),
    alterar(mudar) {
      const tarefa = fila.then(async () => {
        const novo = structuredClone(atual);
        mudar(novo);
        novo.atualizado_em = new Date().toISOString();
        await gravarJsonAtomico(arquivo, novo);
        atual = novo;
        return structuredClone(novo);
      });
      fila = tarefa.catch(() => {});
      return tarefa;
    },
  };
}
