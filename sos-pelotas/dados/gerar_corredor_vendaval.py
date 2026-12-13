"""Elo (HackaPel 2026) - corredor do vendaval de 6 de agosto de 2026.

Desenha o corredor descrito pela Defesa Civil de Pelotas (palestra de abertura do HackaPel 2026):
o vendaval "começou na Gotuzzo, lá no fim do Fragata, e percorreu uma largura de 500 metros até o
Barro Duro". Conta os endereços do IBGE (Censo 2022) dentro do corredor e grava o resultado para a
análise por IA dos alertas de vendaval. A prefeitura contou 13.125 edificações no corredor, 3.905 com danos
(Jornal do Comércio, agosto de 2026).

Uso (Python 3.13, só biblioteca padrão), depois de gerar_tabelas.py:
    set PYTHONIOENCODING=utf-8
    python -I gerar_corredor_vendaval.py

Lê:   saida/domicilios.csv (intermediário de gerar_tabelas.py; um endereço do IBGE por linha)
Grava: ../public/dados/vendaval_2026-08-06.json (só contagens agregadas; nenhum endereço)

O corredor é uma linha reta entre o centro dos endereços da localidade GOTUZO e o da localidade
BARRO DURO (mediana de latitude e longitude), com 250 m para cada lado. É uma aproximação do relato:
o traçado real do vendaval não foi publicado.
"""
from __future__ import annotations

import collections
import csv
import json
import math
import statistics
from datetime import datetime, timezone
from pathlib import Path

AQUI = Path(__file__).resolve().parent
ENTRADA = AQUI / "saida" / "domicilios.csv"
SAIDA = AQUI.parent / "public" / "dados" / "vendaval_2026-08-06.json"

LARGURA_M = 500
LAT_REF = -31.74
KX = 111320 * math.cos(math.radians(LAT_REF))  # metros por grau de longitude
KY = 110900                                    # metros por grau de latitude

PREFEITURA = {
    "edificacoes_no_corredor": 13125,
    "edificacoes_com_danos": 3905,
    "fonte": "Jornal do Comércio, 'Pelotas contabiliza quase 4 mil edificações com danos após ciclone' (agosto de 2026)",
    "url": "https://www.jornaldocomercio.com/jornal-cidades/2026/08/1259354-pelotas-contabiliza-quase-4-mil-edificacoes-com-danos-apos-ciclone.html",
}
RELATO = {
    "fonte": "Diego, Defesa Civil de Pelotas, palestra de abertura do HackaPel 2026",
    "corredor": "da Gotuzzo, no fim do Fragata, até o Barro Duro, com cerca de 500 m de largura",
    "horario": "a linha de instabilidade chegou às 19h30; o ciclone era esperado à meia-noite",
    "atendimentos": 1000,
    "telhas_por_casa": 15,
    "kg_por_telha": 30,
}


def xy(lat: float, lon: float) -> tuple[float, float]:
    return lon * KX, lat * KY


def mapa(lat: float, lon: float) -> list[float]:
    """Projeção do mapa do app: x=(lon+52.477)*4340, y=(-31.635-lat)*5100."""
    return [round((lon + 52.477) * 4340, 1), round((-31.635 - lat) * 5100, 1)]


def main() -> None:
    linhas = []
    with ENTRADA.open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            linhas.append((float(r["lat"]), float(r["lon"]), r["especie"], r["localidade"], r["code"]))

    def centro(localidade: str) -> tuple[float, float, int]:
        pts = [(a, b) for a, b, _, loc, _ in linhas if loc == localidade]
        return statistics.median(p[0] for p in pts), statistics.median(p[1] for p in pts), len(pts)

    def contar(ini: tuple[float, float], fim: tuple[float, float]) -> dict:
        ax, ay = xy(*ini)
        bx, by = xy(*fim)
        dx, dy = bx - ax, by - ay
        l2 = dx * dx + dy * dy
        meia = LARGURA_M / 2
        tot = dom = 0
        pontos = set()
        por_zona: collections.Counter = collections.Counter()
        por_loc: collections.Counter = collections.Counter()
        for lat, lon, esp, loc, code in linhas:
            px, py = xy(lat, lon)
            t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / l2))
            if math.hypot(px - (ax + t * dx), py - (ay + t * dy)) > meia:
                continue
            tot += 1
            pontos.add((round(lat, 5), round(lon, 5)))
            if esp == "Domicílio particular":
                dom += 1
                por_zona[code] += 1
                por_loc[loc] += 1
        return {
            "comprimento_km": round(math.sqrt(l2) / 1000, 2),
            "enderecos": tot, "domicilios": dom, "pontos_unicos": len(pontos),
            "por_zona": dict(sorted(por_zona.items())),
            "por_localidade": por_loc.most_common(),
        }

    g_lat, g_lon, g_n = centro("GOTUZO")
    b_lat, b_lon, b_n = centro("BARRO DURO")
    r = contar((g_lat, g_lon), (b_lat, b_lon))

    # sensibilidade: começar no centro do bairro Gotuzzo do mapa (FR.2.1) em vez da localidade do IBGE
    z = [(a, b) for a, b, _, _, code in linhas if code == "FR.2.1"]
    alt = contar((statistics.median(p[0] for p in z), statistics.median(p[1] for p in z)), (b_lat, b_lon))

    # cantos do corredor (para desenhar no mapa)
    ax, ay = xy(g_lat, g_lon)
    bx, by = xy(b_lat, b_lon)
    ux, uy = bx - ax, by - ay
    n = math.hypot(ux, uy)
    nx, ny = -uy / n * LARGURA_M / 2, ux / n * LARGURA_M / 2
    cantos = [(ax + nx, ay + ny), (bx + nx, by + ny), (bx - nx, by - ny), (ax - nx, ay - ny)]
    cantos_ll = [(cy / KY, cx / KX) for cx, cy in cantos]

    saida = {
        "evento": "Vendaval de 6 de agosto de 2026",
        "gerado_em": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "metodo": "Linha reta entre o centro dos endereços do IBGE das localidades GOTUZO e BARRO DURO, com 250 m para cada lado; conta os endereços do Censo 2022 dentro do corredor.",
        "inicio": {"nome": "Gotuzzo (fim do Fragata)", "lat": round(g_lat, 6), "lon": round(g_lon, 6), "xy": mapa(g_lat, g_lon), "enderecos_localidade": g_n},
        "fim": {"nome": "Barro Duro", "lat": round(b_lat, 6), "lon": round(b_lon, 6), "xy": mapa(b_lat, b_lon), "enderecos_localidade": b_n},
        "largura_m": LARGURA_M,
        "poligono_xy": [mapa(la, lo) for la, lo in cantos_ll],
        **r,
        "sensibilidade": {"inicio": "centro do bairro Gotuzzo do mapa (FR.2.1)", "domicilios": alt["domicilios"], "enderecos": alt["enderecos"]},
        "prefeitura": PREFEITURA,
        "relato": RELATO,
        "fontes_dados": ["IBGE, Censo 2022: endereços de Pelotas (kit do HackaPel 2026)"],
    }
    SAIDA.write_text(json.dumps(saida, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"corredor {r['comprimento_km']} km x {LARGURA_M} m: {r['enderecos']} endereços, {r['domicilios']} domicílios, "
          f"{r['pontos_unicos']} pontos únicos; prefeitura: {PREFEITURA['edificacoes_no_corredor']} edificações; "
          f"sensibilidade: {alt['domicilios']} domicílios -> {SAIDA}")


if __name__ == "__main__":
    main()
