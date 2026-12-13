"""Rua de cada local de referência da aba Abrigo (escolas, saúde, postos, igrejas, mercados).

Para cada local do mapa, pega o endereço do Censo 2022 (IBGE) mais próximo, até RAIO_M metros,
e guarda só o nome da rua (tipo + nome do logradouro). É uma aproximação: num local de esquina
pode sair a rua do lado.

Entradas:
  saida/domicilios.csv      endereços do kit (gerado por gerar_tabelas.py; fica fora do git)
  ../public/index.html      lista de locais do app (array points=[[tipo, nome, code, x, y, hist], ...])
Saída:
  ruas_locais.json          {"ruas": {"x,y": "Rua ..."}}, lido por gerar-paginas.mjs

Nada pessoal sai daqui: só o nome da rua, sem número.
Rodar em sos-pelotas/dados/:  python -I gerar_ruas_locais.py
"""
from __future__ import annotations

import csv
import json
import math
from datetime import datetime, timezone
from pathlib import Path

AQUI = Path(__file__).resolve().parent
DOMICILIOS = AQUI / "saida" / "domicilios.csv"
LANCADOR = AQUI.parent / "public" / "index.html"
SAIDA = AQUI / "ruas_locais.json"
RAIO_M = 120.0
CELULA = 0.002  # graus (~200 m), para buscar só nas células vizinhas

PEQUENAS = {"DE", "DA", "DO", "DAS", "DOS", "E"}


def titulo(s: str) -> str:
    """'RUA MARCILIO DIAS' -> 'Rua Marcilio Dias' (mantém números, BR, RS e algarismos romanos)."""
    ws = s.split()
    out = []
    for i, w in enumerate(ws):
        W = w.upper()
        if any(c.isdigit() for c in W) or W in ("BR", "RS"):
            out.append(W)
        elif len(W) > 1 and all(c in "IVX" for c in W):
            out.append(W)
        elif 0 < i < len(ws) - 1 and W in PEQUENAS:
            out.append(w.lower())
        else:
            out.append(w[:1].upper() + w[1:].lower())
    return " ".join(out)


def locais() -> list[list]:
    s = LANCADOR.read_text(encoding="utf-8")
    i = s.index("points=[[") + len("points=")
    d, j, dentro, escape = 0, i, False, False
    while j < len(s):
        c = s[j]
        if dentro:
            if escape:
                escape = False
            elif c == "\\":
                escape = True
            elif c == '"':
                dentro = False
        elif c == '"':
            dentro = True
        elif c == "[":
            d += 1
        elif c == "]":
            d -= 1
            if d == 0:
                break
        j += 1
    return json.loads(s[i:j + 1])


def distancia(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    k = math.pi / 180
    a = math.sin((lat2 - lat1) * k / 2) ** 2 + math.cos(lat1 * k) * math.cos(lat2 * k) * math.sin((lon2 - lon1) * k / 2) ** 2
    return 12742000 * math.asin(min(1.0, math.sqrt(a)))


def main() -> None:
    grade: dict[tuple[int, int], list[tuple[float, float, str]]] = {}
    with DOMICILIOS.open(encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            try:
                lat, lon = float(r["lat"]), float(r["lon"])
            except (TypeError, ValueError):
                continue
            nome = " ".join(v for v in (r["tipo_logradouro"].strip(), r["logradouro"].strip()) if v)
            if not nome:
                continue
            grade.setdefault((int(lat // CELULA), int(lon // CELULA)), []).append((lat, lon, nome))

    ruas: dict[str, str] = {}
    sem = 0
    pts = locais()
    for p in pts:
        x, y = float(p[3]), float(p[4])
        lon, lat = x / 4340 - 52.477, -31.635 - y / 5100
        ci, cj = int(lat // CELULA), int(lon // CELULA)
        melhor, md = None, RAIO_M
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                for la, lo, nome in grade.get((ci + di, cj + dj), ()):
                    dd = distancia(lat, lon, la, lo)
                    if dd <= md:
                        melhor, md = nome, dd
        if melhor:
            ruas[f"{x:.2f},{y:.2f}"] = titulo(melhor)
        else:
            sem += 1

    SAIDA.write_text(json.dumps({
        "fonte": "IBGE, Censo 2022, cadastro de endereços do kit HackaPel 2026: rua do endereço mais próximo de cada local, até %d m" % RAIO_M,
        "gerado_em": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "ruas": ruas,
    }, ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"{len(pts)} locais, {len(ruas)} com rua, {sem} sem endereço a até {RAIO_M:.0f} m")


if __name__ == "__main__":
    main()
