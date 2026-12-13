"""Elo (HackaPel 2026) - auditoria com a cheia de maio de 2024.

Pergunta: se o Elo existisse em maio de 2024, a lista de "regioes que podem ser afetadas" teria
apontado os lugares que de fato alagaram? Para a resposta ser honesta, o teste NAO usa nada de
2024: so a altura do terreno (MDT do kit) e o nivel do canal. O resultado de 2024 (lista oficial
de enderecos alagados) e usado apenas como gabarito.

Compara tambem com a lista de risco que a prefeitura tinha no dia do alerta
(residencias_areas_risco_v07052024.xlsx) e confere se os numeros que o app mostra (cenario.json)
batem com os dados brutos.

Uso (Python 3.13, so biblioteca padrao; precisa de saida/domicilios.csv do gerar_tabelas.py):
    set PYTHONIOENCODING=utf-8
    python -I auditar_cheia_2024.py
Grava saida/auditoria_cheia_2024.json (fora do git) e imprime o resumo.
Dado pessoal: le so LATITUDE, LONGITUDE, NUM_ENDERE e COD_ESPECI das planilhas.
"""
from __future__ import annotations

import collections
import csv
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # -I tira a pasta do script do sys.path
from gerar_tabelas import (  # noqa: E402
    CSV_DOM, ESPECIE_DOMICILIO, KIT_PADRAO, NIVEIS_MM, PUBLICO, SAIDA,
                           _limpo, _numero, casar_alagados, ler_xlsx)

ARQ_RISCO = "residencias_areas_risco_v07052024.xlsx"
# Niveis do Canal Sao Goncalo em Pelotas citados na imprensa (ver o relatorio para as fontes):
# 2,34 m no dia do alerta (07/05/2024), 2,88 m em 12/05, 3,02 m em 16/05, 3,06 a 3,12 m no pico (27/05).
NIVEIS_TESTE = [2.0, 2.34, 2.5, 2.88, 3.0, 3.06, 3.12, 3.5, 4.0]
NIVEL_ALERTA, NIVEL_PICO = 2.34, 3.12
# Localidades do alerta da prefeitura de 07/05/2024 que tem bairro com o mesmo nome no mapa do app.
# Ficam de fora (sem bairro correspondente): Z3, entorno da rua das Trairas, Lagoa de Sao Goncalo,
# Parque Uma e Quadrado.
ALERTA_2024 = {"LA.3.5": "Pontal da Barra", "LA.3.2": "Santo Antonio", "LA.3.4": "Valverde",
               "SG.1.1": "Marina Ilha Verde", "SG.3.3": "Fatima", "SG.3.2": "Navegantes",
               "CE.4.4": "Doquinhas", "FR.6.2": "Simoes Lopes"}


def metricas(pred: list[bool], real: list[bool]) -> dict:
    vp = sum(1 for p, r in zip(pred, real) if p and r)
    fp = sum(1 for p, r in zip(pred, real) if p and not r)
    fn = sum(1 for p, r in zip(pred, real) if not p and r)
    rec = vp / (vp + fn) if vp + fn else 0.0
    pre = vp / (vp + fp) if vp + fp else 0.0
    f1 = 2 * pre * rec / (pre + rec) if pre + rec else 0.0
    return {"previstos": vp + fp, "acertos": vp, "alarmes_falsos": fp, "nao_previstos": fn,
            "recall": round(rec, 4), "precisao": round(pre, 4), "f1": round(f1, 4)}


def spearman(a: list[float], b: list[float]) -> float:
    def postos(v):
        ordem = sorted(range(len(v)), key=lambda i: v[i])
        r = [0.0] * len(v)
        i = 0
        while i < len(ordem):
            j = i
            while j + 1 < len(ordem) and v[ordem[j + 1]] == v[ordem[i]]:
                j += 1
            for k in range(i, j + 1):
                r[ordem[k]] = (i + j) / 2 + 1
            i = j + 1
        return r
    ra, rb = postos(a), postos(b)
    ma, mb = sum(ra) / len(ra), sum(rb) / len(rb)
    cov = sum((x - ma) * (y - mb) for x, y in zip(ra, rb))
    va = sum((x - ma) ** 2 for x in ra) ** 0.5
    vb = sum((y - mb) ** 2 for y in rb) ** 0.5
    return round(cov / (va * vb), 4) if va and vb else 0.0


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # -I ignora PYTHONIOENCODING
    if not CSV_DOM.exists():
        print("falta %s; rode gerar_tabelas.py antes" % CSV_DOM, file=sys.stderr)
        return 1
    linhas = []
    with CSV_DOM.open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            linhas.append({"lat": float(r["lat"]), "lon": float(r["lon"]), "numero": r["numero"],
                           "especie": r["especie"], "code": r["code"],
                           "terreno": float(r["terreno_m"]) if r["status_mdt"] == "ok" and r["terreno_m"] else None,
                           "atras": r["atras_dique"] == "1", "alagou": r["alagou_2024"] == "1"})
    out: dict = {"fonte": "saida/domicilios.csv (IBGE 2022 + MDT 2015 do kit + lista oficial de alagados 2024)"}

    # ---- 1. a lista de risco da prefeitura em 07/05/2024, casada com os enderecos do IBGE ----
    riscos = [{"lat": float(d["LATITUDE"]), "lon": float(d["LONGITUDE"]), "numero": _numero(d["NUM_ENDERE"]),
               "especie": _limpo(d["COD_ESPECI"])}
              for d in ler_xlsx(KIT_PADRAO / "Dados planilhas" / ARQ_RISCO, ["NUM_ENDERE", "LATITUDE", "LONGITUDE", "COD_ESPECI"])
              if d["LATITUDE"] and d["LONGITUDE"]]
    copia = [{"lat": r["lat"], "lon": r["lon"], "numero": r["numero"], "especie": r["especie"], "alagou_2024": 0} for r in linhas]
    out["lista_risco_07_05_2024"] = {"enderecos_na_planilha": len(riscos), "casamento": casar_alagados(copia, riscos)}
    for r, c in zip(linhas, copia):
        r["risco"] = c["alagou_2024"] == 1

    # ---- 2. teste por endereco (todas as especies, como a lista oficial de alagados) ----
    com_altura = [r for r in linhas if r["terreno"] is not None]
    alagados = [r for r in linhas if r["alagou"]]
    out["universo"] = {"enderecos": len(linhas), "com_altura_do_terreno": len(com_altura),
                       "alagados_2024": len(alagados),
                       "alagados_sem_altura": sum(1 for r in alagados if r["terreno"] is None)}
    real = [r["alagou"] for r in com_altura]
    por_nivel = {}
    for n in NIVEIS_TESTE:
        lim = round(n * 1000)
        pred = [round(r["terreno"] * 1000) <= lim for r in com_altura]
        fora = [p and not r["atras"] for p, r in zip(pred, com_altura)]
        por_nivel["%.2f" % n] = {"terreno_ate_o_nivel": metricas(pred, real),
                                 "so_fora_do_dique": metricas(fora, real)}
    out["por_endereco_elo_so_terreno"] = por_nivel
    out["por_endereco_lista_da_prefeitura"] = metricas([r["risco"] for r in com_altura], real)
    # Elo com o mesmo numero de enderecos previstos que a lista da prefeitura (comparacao justa)
    n_risco = sum(1 for r in com_altura if r["risco"])
    alturas = sorted(r["terreno"] for r in com_altura)
    corte = alturas[n_risco - 1] if n_risco else 0
    out["por_endereco_elo_mesmo_tamanho_da_lista"] = {
        "nivel_equivalente_m": round(corte, 3),
        **metricas([r["terreno"] <= corte for r in com_altura], real)}
    # melhor nivel pelo F1, de 1,0 a 4,0 m (calibracao empirica da referencia do MDT)
    melhor = max(((m / 1000, metricas([round(r["terreno"] * 1000) <= m for r in com_altura], real)["f1"])
                  for m in range(1000, 4001, 50)), key=lambda x: x[1])
    out["nivel_com_melhor_f1_m"] = {"nivel": melhor[0], "f1": melhor[1]}

    # ---- 3. teste por bairro, como o app mostra (so domicilios particulares, por bairro) ----
    dom = [r for r in linhas if r["especie"] == ESPECIE_DOMICILIO and r["code"]]
    alag_bairro = collections.Counter(r["code"] for r in dom if r["alagou"])
    nomes = {b["code"]: b["nome"] for b in json.loads((PUBLICO / "cenario.json").read_text(encoding="utf-8"))["bairros"]}
    afetados = {c for c, n in alag_bairro.items() if n >= 1}
    total_alag_dom = sum(alag_bairro.values())
    por_bairro = {}
    for n in (NIVEL_ALERTA, NIVEL_PICO):
        lim = round(n * 1000)
        expo = collections.Counter(r["code"] for r in dom if r["terreno"] is not None and round(r["terreno"] * 1000) <= lim)
        listados = {c for c, v in expo.items() if v > 0}
        ordem = sorted(listados, key=lambda c: (-expo[c], nomes.get(c, c)))
        top_real = [c for c, _ in alag_bairro.most_common(6)]
        codigos = sorted(set(expo) | set(alag_bairro))
        por_bairro["%.2f" % n] = {
            "bairros_listados": len(listados),
            "bairros_que_alagaram": len(afetados),
            "alagados_dentro_dos_bairros_listados_pct": round(sum(alag_bairro[c] for c in listados) / total_alag_dom, 4),
            "bairros_que_alagaram_e_foram_listados": len(listados & afetados),
            "bairros_listados_que_nao_alagaram": sorted(nomes.get(c, c) for c in listados - afetados),
            "bairros_que_alagaram_e_nao_foram_listados": sorted("%s (%d)" % (nomes.get(c, c), alag_bairro[c]) for c in afetados - listados),
            "spearman_exposicao_x_alagados": spearman([expo[c] for c in codigos], [alag_bairro[c] for c in codigos]),
            "top6_elo": [nomes.get(c, c) for c in ordem[:6]],
            "top6_real": ["%s (%d)" % (nomes.get(c, c), alag_bairro[c]) for c in top_real],
            "top6_em_comum": len(set(ordem[:6]) & set(top_real)),
            "alerta_07_05_entre_os_listados": sorted(v for c, v in ALERTA_2024.items() if c in listados),
            "alerta_07_05_fora_da_lista": sorted(v for c, v in ALERTA_2024.items() if c not in listados),
            "alerta_07_05_posicao_no_ranking": {v: (ordem.index(c) + 1 if c in ordem else None) for c, v in ALERTA_2024.items()},
        }
    out["por_bairro_elo_so_terreno"] = por_bairro
    out["alerta_07_05_bairros_que_alagaram"] = sorted("%s (%d)" % (v, alag_bairro.get(c, 0)) for c, v in ALERTA_2024.items())

    # ---- 4. conferencia: o que o app mostra (cenario.json) bate com os dados brutos? ----
    cen = json.loads((PUBLICO / "cenario.json").read_text(encoding="utf-8"))
    dif = []
    for b in cen["bairros"]:
        meus = [r for r in dom if r["code"] == b["code"]]
        if b["domicilios_total"] != len(meus):
            dif.append((b["nome"], "total", b["domicilios_total"], len(meus)))
        if b["alagou_2024"] != sum(1 for r in meus if r["alagou"]):
            dif.append((b["nome"], "alagou_2024", b["alagou_2024"], sum(1 for r in meus if r["alagou"])))
        for i, mm in enumerate(NIVEIS_MM):
            fora = sum(1 for r in meus if r["terreno"] is not None and not r["atras"] and round(r["terreno"] * 1000) <= mm)
            atras = sum(1 for r in meus if r["terreno"] is not None and r["atras"] and round(r["terreno"] * 1000) <= mm)
            if b["fora_dique"][i] != fora or b["atras_dique"][i] != atras:
                dif.append((b["nome"], "nivel %.1f" % (mm / 1000), [b["fora_dique"][i], b["atras_dique"][i]], [fora, atras]))
    out["conferencia_cenario_app"] = {"bairros": len(cen["bairros"]), "niveis": len(NIVEIS_MM),
                                      "valores_conferidos": len(cen["bairros"]) * (2 + 2 * len(NIVEIS_MM)),
                                      "diferencas": dif[:20], "total_diferencas": len(dif)}

    # ---- 5. linha d'agua fora do dique: % alagado por faixa de 10 cm de terreno ----
    faixas = collections.defaultdict(lambda: [0, 0])
    for r in com_altura:
        if not r["atras"] and 1.5 <= r["terreno"] < 4.0:
            f = faixas[int(r["terreno"] * 10) / 10]
            f[0] += 1
            f[1] += int(r["alagou"])
    out["linha_dagua_fora_do_dique"] = {"%.1f-%.1f" % (k, k + 0.1): {"enderecos": v[0], "alagados": v[1],
                                        "pct": round(v[1] / v[0], 3) if v[0] else None}
                                        for k, v in sorted(faixas.items())}

    # ---- 6. onde alagou atras do dique (o terreno sozinho nao explica) ----
    atras = collections.defaultdict(list)
    for r in dom:
        if r["alagou"] and r["atras"]:
            atras[r["code"]].append(r["terreno"])
    tot_alag = sum(1 for r in dom if r["alagou"])
    out["alagados_atras_do_dique"] = {
        "domicilios_alagados": tot_alag,
        "atras_do_dique": sum(len(v) for v in atras.values()),
        "por_bairro": ["%s: %d (terreno mediano %.2f m)" % (nomes.get(c, c), len(v),
                       sorted(t for t in v if t is not None)[len([t for t in v if t is not None]) // 2] if any(t is not None for t in v) else -1)
                       for c, v in sorted(atras.items(), key=lambda kv: -len(kv[1]))[:10]]}

    # ---- 7. ordem alternativa: exposicao FORA do dique primeiro ----
    alt = {}
    for n in (NIVEL_ALERTA, NIVEL_PICO):
        lim = round(n * 1000)
        fora = collections.Counter(r["code"] for r in dom if r["terreno"] is not None and not r["atras"] and round(r["terreno"] * 1000) <= lim)
        tudo = collections.Counter(r["code"] for r in dom if r["terreno"] is not None and round(r["terreno"] * 1000) <= lim)
        ordem = sorted(tudo, key=lambda c: (-fora[c], -tudo[c], nomes.get(c, c)))
        codigos = sorted(set(tudo) | set(alag_bairro))
        top_real = [c for c, _ in alag_bairro.most_common(6)]
        alt["%.2f" % n] = {"top6": [nomes.get(c, c) for c in ordem[:6]],
                           "top6_em_comum_com_o_real": len(set(ordem[:6]) & set(top_real)),
                           "spearman_fora_do_dique_x_alagados": spearman([fora[c] for c in codigos], [alag_bairro[c] for c in codigos])}
    out["ordem_fora_do_dique_primeiro"] = alt

    (SAIDA / "auditoria_cheia_2024.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(out, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
