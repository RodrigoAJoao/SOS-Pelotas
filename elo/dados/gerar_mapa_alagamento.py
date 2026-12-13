"""Camada "alagou em 2024" do mapa do Elo, feita a partir dos endereços, não de polígonos desenhados.

Por que: os 28 polígonos do KMZ de complementação foram desenhados à mão. Cerca de 17% da área
deles cai na água (Laguna, Canal São Gonçalo) e 12% dos endereços alagados em 2024 ficam fora deles.

Como: cada endereço da lista oficial de alagados (já casado com o IBGE em saida/domicilios.csv)
marca a célula de ~44 m da grade do mapa onde está. Só ficam células cujo centro está dentro de
um bairro. Células vizinhas da mesma linha viram um retângulo só, para o desenho ficar leve.

Entrada: saida/domicilios.csv (gerado por gerar_tabelas.py) e a geometria dos bairros do app
(objeto geo em ../public/index.html). Saída: mapa_alagamento.json, que o desmembrar-elo.mjs
usa no lugar de geo.flood.

Uso:  python -I gerar_mapa_alagamento.py
"""
import csv
import json
import sys
from collections import Counter
from pathlib import Path

AQUI = Path(__file__).resolve().parent
CSV_DOM = AQUI / "saida" / "domicilios.csv"
INDEX = AQUI.parent / "public" / "index.html"
SAIDA = AQUI / "mapa_alagamento.json"

PASSO = 2.0                 # unidades do mapa: 2/4340 grau de longitude, cerca de 44 m
X0, Y0 = -50.0, -55.0       # origem da grade (canto do viewBox do mapa)


def xy(lat: float, lon: float) -> tuple[float, float]:
    """Mesma projeção do app: x=(lon+52.477)*4340, y=(-31.635-lat)*5100."""
    return (lon + 52.477) * 4340, (-31.635 - lat) * 5100


def ler_geo() -> dict:
    s = INDEX.read_text(encoding="utf-8")
    i = s.index('"zones":[')
    j = s.rindex("{", 0, i)
    d, k, aspas = 0, j, False
    while k < len(s):
        c = s[k]
        if aspas:
            if c == "\\":
                k += 1
            elif c == '"':
                aspas = False
        elif c == '"':
            aspas = True
        elif c in "{[":
            d += 1
        elif c in "}]":
            d -= 1
            if d == 0:
                break
        k += 1
    return json.loads(s[j:k + 1])


def aneis(caminho: str) -> list[list[tuple[float, float]]]:
    out = []
    for parte in caminho.replace("Z", " ").replace("z", " ").split("M"):
        pts = [tuple(map(float, p.split(","))) for p in parte.split() if "," in p]
        if len(pts) >= 3:
            out.append(pts)
    return out


def celulas_dentro(rs: list) -> set[tuple[int, int]]:
    """Células cujo centro fica dentro do polígono (regra par-ímpar, varredura por linha)."""
    cel = set()
    ys = [p[1] for r in rs for p in r]
    for iy in range(int((min(ys) - Y0) / PASSO), int((max(ys) - Y0) / PASSO) + 2):
        y = Y0 + (iy + 0.5) * PASSO
        xs = []
        for r in rs:
            for a in range(len(r)):
                (x1, y1), (x2, y2) = r[a], r[(a + 1) % len(r)]
                if (y1 > y) != (y2 > y):
                    xs.append(x1 + (y - y1) * (x2 - x1) / (y2 - y1))
        xs.sort()
        for xa, xb in zip(xs[::2], xs[1::2]):
            for ix in range(int((xa - X0) / PASSO + 0.5), int((xb - X0) / PASSO - 0.5) + 1):
                cel.add((ix, iy))
    return cel


def main() -> int:
    if not CSV_DOM.exists():
        print("Falta", CSV_DOM, "- rode antes: python -I gerar_tabelas.py", file=sys.stderr)
        return 1
    geo = ler_geo()
    terra = set()
    for z in geo["zones"]:
        terra |= celulas_dentro(aneis(z["shape"]))

    alagados, fora_terra, total = Counter(), 0, 0
    with CSV_DOM.open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["alagou_2024"] != "1":
                continue
            total += 1
            x, y = xy(float(r["lat"]), float(r["lon"]))
            c = (int((x - X0) // PASSO), int((y - Y0) // PASSO))
            if c in terra:
                alagados[c] += 1
            else:
                fora_terra += 1

    # Junta células vizinhas da mesma linha num retângulo: "M x y h w v 2 h -w z".
    linhas: dict[int, list[int]] = {}
    for ix, iy in alagados:
        linhas.setdefault(iy, []).append(ix)
    partes, n_ret = [], 0
    for iy in sorted(linhas):
        xs = sorted(linhas[iy])
        ini = ant = xs[0]
        for ix in xs[1:] + [None]:
            if ix is not None and ix == ant + 1:
                ant = ix
                continue
            x, y, w = X0 + ini * PASSO, Y0 + iy * PASSO, (ant - ini + 1) * PASSO
            partes.append(f"M{x:g} {y:g}h{w:g}v{PASSO:g}h-{w:g}z")
            n_ret += 1
            if ix is not None:
                ini = ant = ix
    caminho = "".join(partes)

    resumo = {
        "fonte": "Lista oficial de endereços alagados em 2024 (kit HackaPel), casada com o Censo 2022",
        "celula_m": 44,
        "enderecos_alagados": total,
        "enderecos_desenhados": total - fora_terra,
        "enderecos_fora_dos_bairros": fora_terra,
        "celulas": len(alagados),
        "retangulos": n_ret,
        "area_km2": round(len(alagados) * (PASSO * 21.75 / 1000) ** 2, 2),
    }
    SAIDA.write_text(json.dumps({"resumo": resumo, "flood": [caminho]}, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(resumo, ensure_ascii=False, indent=1))
    print("tamanho do caminho:", len(caminho), "caracteres")
    return 0


if __name__ == "__main__":
    sys.exit(main())
