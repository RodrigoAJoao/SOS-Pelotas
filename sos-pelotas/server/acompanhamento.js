// acompanhamento.js: rotas do guia até o local (trajetos) e das métricas de uso do app do cidadão.
//
// Do cidadão (sem PIN, corpo JSON enviado como text/plain para o app instalado não precisar de pré-consulta CORS):
//   POST /api/eventos         cliques e rotas, em lote, anônimos (sem nome nem posição; só o bairro escolhido)
//   POST /api/trajeto         posição de quem LIGOU "Compartilhar minha localização" no guia (vale 6 h; chegou: 1 min)
//   POST /api/trajeto/parar   a pessoa desligou o compartilhamento ou encerrou o guia: fica "encerrado" por 1 min
// Do gestor (com PIN quando o servidor tem GESTOR_PIN; sem CORS):
//   GET  /api/trajetos        quem está a caminho de um local agora
//   GET  /api/metricas?dias=7 contagem de cliques nos contatos e das rotas iniciadas e concluídas
import crypto from 'node:crypto';

const DIA = 86_400_000;
const VALIDADE_EVENTO = 30 * DIA;
const VALIDADE_TRAJETO = 6 * 3_600_000;
// chegou ou encerrado: o gestor mostra o retorno e tira da lista em 15 s; o registro some do servidor em 1 min
const VALIDADE_FIM = 60_000;
const MAX_EVENTOS = 50;
const MAX_RASTRO = 40;
const POR_MINUTO = 30; // pedidos do cidadão por IP e por minuto (servidor Node; na Cloudflare vale o LIMITE_ESCRITA)
const TIPOS = new Set(['contato', 'rota_inicio', 'rota_chegada', 'rota_encerrada']);
const MODOS = new Set(['pe', 'carro']);
const ID_TRAJETO = /^[a-f0-9]{16,40}$/;
const ID_DISPOSITIVO = /^[a-z0-9]{8,32}$/;
const CONTATOS = ['193', '192', '199', '190', 'whatsapp'];

const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const numero = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const ponto = (p) => {
  if (!p || typeof p !== 'object') return null;
  const x = numero(p.x, -200, 1600), y = numero(p.y, -200, 1200);
  return x === null || y === null ? null : { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
};

export function rotasAcompanhamento({ registros, exigirPin, ErroHttp }) {
  const janelas = new Map(); // ip -> { n, ate }
  function limitar(p) {
    const agora = Date.now(), ip = String(p.ip ?? '?');
    let j = janelas.get(ip);
    if (!j || j.ate < agora) { j = { n: 0, ate: agora + 60_000 }; janelas.set(ip, j); }
    if (++j.n > POR_MINUTO) throw new ErroHttp(429, 'Muitos envios. Espere um minuto.', { 'Retry-After': '60' });
    if (janelas.size > 5000) for (const [k, v] of janelas) if (v.ate < agora) janelas.delete(k);
  }
  async function corpoCidadao(p) {
    const t = String((await p.texto()) ?? '').trim();
    if (!t) return {};
    let v;
    try { v = JSON.parse(t); } catch { throw new ErroHttp(400, 'O corpo não é um JSON válido.'); }
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new ErroHttp(400, 'O corpo deve ser um objeto.');
    return v;
  }
  const horaValida = (v) => {
    const t = Date.parse(typeof v === 'string' ? v : '');
    return Number.isFinite(t) && t > Date.now() - 7 * DIA && t < Date.now() + 5 * 60_000 ? new Date(t).toISOString() : new Date().toISOString();
  };

  return {
    'POST /api/eventos': async (p) => {
      limitar(p);
      const c = await corpoCidadao(p);
      const lista = Array.isArray(c.eventos) ? c.eventos : [];
      if (!lista.length) throw new ErroHttp(400, 'Envie a lista "eventos".');
      if (lista.length > MAX_EVENTOS) throw new ErroHttp(400, `No máximo ${MAX_EVENTOS} eventos por envio.`);
      const disp = ID_DISPOSITIVO.test(String(c.dispositivo ?? '')) ? c.dispositivo : '';
      let gravados = 0;
      for (const ev of lista) {
        if (!ev || typeof ev !== 'object' || !TIPOS.has(ev.tipo)) continue;
        const em = horaValida(ev.em);
        const r = { t: ev.tipo, d: texto(ev.detalhe, 120), b: texto(ev.bairro, 40), em, disp };
        const modo = MODOS.has(ev.modo) ? ev.modo : '';
        if (modo) r.m = modo;
        const dur = numero(ev.duracao_s, 0, 86_400);
        if (dur !== null) r.s = Math.round(dur);
        await registros.gravar(`ev:${em}:${crypto.randomBytes(4).toString('hex')}`, r, VALIDADE_EVENTO);
        gravados++;
      }
      return { ok: true, gravados };
    },

    'POST /api/trajeto': async (p) => {
      limitar(p);
      const c = await corpoCidadao(p);
      const id = String(c.id ?? '');
      if (!ID_TRAJETO.test(id)) throw new ErroHttp(400, 'id do trajeto inválido.');
      const pos = ponto(c.pos), destino = ponto(c.destino);
      if (!pos || !destino) throw new ErroHttp(400, 'Envie a posição (pos) e o destino com x e y.');
      const chegou = c.situacao === 'chegou';
      const antigo = (await registros.ler('traj:' + id)) ?? {};
      // envio atrasado depois de encerrar ou chegar não reabre o trajeto
      if (antigo.situacao === 'encerrado' || antigo.situacao === 'chegou') return { ok: true, situacao: antigo.situacao };
      const agora = new Date().toISOString();
      const rastro = Array.isArray(antigo.rastro) ? antigo.rastro : [];
      const ultimo = rastro[rastro.length - 1];
      if (!ultimo || Math.hypot(ultimo.x - pos.x, ultimo.y - pos.y) > 0.4) rastro.push({ ...pos, em: agora });
      const r = {
        codigo: id.slice(0, 4).toUpperCase(),
        destino: { ...destino, nome: texto(c.destino.nome, 160) || 'Local de apoio', tipo: texto(c.destino.tipo, 60) },
        modo: MODOS.has(c.modo) ? c.modo : 'pe',
        pos: { ...pos, precisao_m: numero(c.pos.precisao_m, 0, 20_000) },
        restante_m: numero(c.restante_m, 0, 200_000),
        eta_min: numero(c.eta_min, 0, 10_000),
        bairro: texto(c.bairro, 40),
        situacao: chegou ? 'chegou' : 'a_caminho',
        iniciado_em: antigo.iniciado_em ?? horaValida(c.iniciado_em),
        chegou_em: chegou ? (antigo.chegou_em ?? agora) : null,
        atualizado_em: agora,
        rastro: rastro.slice(-MAX_RASTRO),
      };
      await registros.gravar('traj:' + id, r, chegou ? VALIDADE_FIM : VALIDADE_TRAJETO);
      return { ok: true, situacao: r.situacao };
    },

    'POST /api/trajeto/parar': async (p) => {
      limitar(p);
      const c = await corpoCidadao(p);
      const id = String(c.id ?? '');
      if (!ID_TRAJETO.test(id)) throw new ErroHttp(400, 'id do trajeto inválido.');
      // não apaga na hora: marca "encerrado pelo cidadão" para o gestor ver o retorno (some em 1 min)
      const antigo = await registros.ler('traj:' + id);
      if (!antigo || antigo.situacao === 'chegou' || antigo.situacao === 'encerrado') return { ok: true };
      const agora = new Date().toISOString();
      await registros.gravar('traj:' + id, { ...antigo, situacao: 'encerrado', encerrado_em: agora, atualizado_em: agora }, VALIDADE_FIM);
      return { ok: true };
    },

    'GET /api/trajetos': async (p) => {
      exigirPin(p);
      const lista = (await registros.listar('traj:')).map((x) => x.valor)
        .sort((a, b) => String(b.atualizado_em).localeCompare(String(a.atualizado_em)));
      return { trajetos: lista, gerado_em: new Date().toISOString() };
    },

    'GET /api/metricas': async (p) => {
      exigirPin(p);
      const dias = [1, 7, 30].includes(Number(p.consulta?.get?.('dias'))) ? Number(p.consulta.get('dias')) : 7;
      const desde = Date.now() - dias * DIA;
      const evs = (await registros.listar('ev:')).map((x) => x.valor).filter((e) => Date.parse(e.em) >= desde);
      const conta = (arr, f) => arr.reduce((m, e) => { const k = f(e); if (k) m[k] = (m[k] ?? 0) + 1; return m; }, {});
      const ordenar = (m, n = 10) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n).map(([nome, total]) => ({ nome, total }));
      const contatos = evs.filter((e) => e.t === 'contato');
      const porNumero = Object.fromEntries(CONTATOS.map((k) => [k, 0]));
      for (const e of contatos) porNumero[CONTATOS.includes(e.d) ? e.d : 'outro'] = (porNumero[CONTATOS.includes(e.d) ? e.d : 'outro'] ?? 0) + 1;
      const inicios = evs.filter((e) => e.t === 'rota_inicio'), chegadas = evs.filter((e) => e.t === 'rota_chegada');
      const encerradas = evs.filter((e) => e.t === 'rota_encerrada');
      const duracoes = chegadas.map((e) => e.s).filter((s) => typeof s === 'number');
      // por dia (horário de Pelotas, UTC-3) e por hora do dia
      const diaDe = (iso) => new Date(Date.parse(iso) - 3 * 3_600_000).toISOString().slice(0, 10);
      const horaDe = (iso) => new Date(Date.parse(iso) - 3 * 3_600_000).getUTCHours();
      const porDia = {};
      for (let i = dias - 1; i >= 0; i--) porDia[diaDe(new Date(Date.now() - i * DIA).toISOString())] = { contatos: 0, rotas: 0 };
      for (const e of evs) {
        const d = porDia[diaDe(e.em)];
        if (!d) continue;
        if (e.t === 'contato') d.contatos++;
        if (e.t === 'rota_inicio') d.rotas++;
      }
      const porHora = Array(24).fill(0);
      for (const e of contatos) porHora[horaDe(e.em)]++;
      return {
        dias,
        desde: new Date(desde).toISOString(),
        gerado_em: new Date().toISOString(),
        total_eventos: evs.length,
        aparelhos: new Set(evs.map((e) => e.disp).filter(Boolean)).size,
        contatos: {
          total: contatos.length,
          por_numero: porNumero,
          por_bairro: ordenar(conta(contatos, (e) => e.b)),
          por_hora: porHora,
          aparelhos: new Set(contatos.map((e) => e.disp).filter(Boolean)).size,
        },
        rotas: {
          iniciadas: inicios.length,
          chegadas: chegadas.length,
          encerradas: encerradas.length,
          taxa_chegada: inicios.length ? Math.round((chegadas.length / inicios.length) * 100) : null,
          tempo_medio_min: duracoes.length ? Math.round(duracoes.reduce((a, b) => a + b, 0) / duracoes.length / 60) : null,
          por_modo: conta(inicios, (e) => e.m || 'pe'),
          destinos: ordenar(conta(inicios, (e) => e.d), 8),
        },
        por_dia: Object.entries(porDia).map(([dia, v]) => ({ dia, ...v })),
      };
    },
  };
}

/** Rotas do gestor que não podem sair com CORS aberto (posição de pessoas e uso do app). */
export const ROTAS_PRIVADAS = new Set(['/api/trajetos', '/api/metricas']);
