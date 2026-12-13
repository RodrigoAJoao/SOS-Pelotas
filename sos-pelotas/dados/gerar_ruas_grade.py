"""Grade de ruas para mostrar "rua e bairro" da localização da pessoa (GPS ou ponto no mapa).

Divide Pelotas em quadrados de cerca de 45 m e guarda, para cada quadrado com endereços do Censo 2022 (IBGE),
o nome da rua mais comum ali. O app procura o quadrado da posição e os vizinhos e mostra a rua do mais próximo.
É uma aproximação: perto de esquinas pode sair a rua do lado.

Entrada:
  saida/domicilios.csv          endereços do kit (gerado por gerar_tabelas.py; fica fora do git)
Saída:
  ../public/dados/ruas_grade.json  {"lat0", "lon0", "dlat", "dlon", "ruas": [...], "linhas": {"i": "j:k,j:k"}}

Nada pessoal sai daqui: só o nome da rua por quadrado, sem número nem endereço.
Rodar em elo/dados/:  python -I gerar_ruas_grade.py
"""
from __future__ import annotations

import csv
import json
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))  # python -I não põe a pasta do script no caminho
from gerar_ruas_locais import titulo  # noqa: E402

DOMICILIOS = AQUI / "saida" / "domicilios.csv"
SAIDA = AQUI.parent / "public" / "dados" / "ruas_grade.json"
DLAT, DLON = 0.0004, 0.00047      # cerca de 45 m x 45 m em Pelotas
LAT0, LON0 = -31.90, -52.60       # canto de origem da grade (sudoeste, fora da cidade)


def main() -> None:
    celulas: dict[tuple[int, int], Counter] = defaultdict(Counter)
    with DOMICILIOS.open(encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            try:
                lat, lon = float(r["lat"]), float(r["lon"])
            except (TypeError, ValueError):
                continue
            nome = " ".join(v for v in (r["tipo_logradouro"].strip(), r["logradouro"].strip()) if v)
            if not nome:
                continue
            celulas[(int((lat - LAT0) // DLAT), int((lon - LON0) // DLON))][nome] += 1

    nomes: list[str] = []
    indice: dict[str, int] = {}
    linhas: dict[int, list[str]] = defaultdict(list)
    for (i, j), cont in sorted(celulas.items()):
        nome = titulo(cont.most_common(1)[0][0])
        if nome not in indice:
            indice[nome] = len(nomes)
            nomes.append(nome)
        linhas[i].append(f"{j}:{indice[nome]}")

    SAIDA.write_text(json.dumps({
        "fonte": "IBGE, Censo 2022, cadastro de endereços do kit HackaPel 2026: rua mais comum em cada quadrado de cerca de 45 m",
        "gerado_em": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "lat0": LAT0, "lon0": LON0, "dlat": DLAT, "dlon": DLON,
        "ruas": nomes,
        "linhas": {str(i): ",".join(v) for i, v in linhas.items()},
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(celulas)} quadrados, {len(nomes)} ruas, {SAIDA.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
