"""Elo (HackaPel 2026) - gera as tabelas que o app e o painel leem.

Uso (Python 3.13, so biblioteca padrao):
    set PYTHONIOENCODING=utf-8
    python -I gerar_tabelas.py               # tudo: le o kit, amostra o MDT, grava CSV e JSON
    python -I gerar_tabelas.py --so-agregar  # refaz so os JSON a partir dos CSV de saida/
    python -I gerar_tabelas.py --kit "C:/caminho/HackaPel 2026 - Material de Apoio"

Etapa 1 (amostragem), grava intermediarios que NAO vao para o cliente:
    saida/domicilios.csv     uma linha por endereco do IBGE (todas as especies)
    saida/equipamentos.csv   UBS, escolas municipais e estaduais, hospitais
    saida/resumo_amostragem.json
Etapa 2 (agregacao), grava o que o app publica:
    ../public/dados/ruas.json      uma linha por (logradouro, zona), so domicilios
    ../public/dados/cenario.json   curva "domicilios com terreno <= nivel" por bairro + equipamentos

Dado pessoal: o script nunca abre o KMZ de complementacao do kit, e nao le nem grava
COD_UNICO, DSC_ESTABE ou complemento de endereco.
"""
from __future__ import annotations

import argparse
import collections
import csv
import json
import math
import statistics
import struct
import sys
import time
import zipfile
import zlib
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

AQUI = Path(__file__).resolve().parent
KIT_PADRAO = AQUI.parents[1] / "HackaPel 2026 - Material de Apoio"
SAIDA = AQUI / "saida"
PUBLICO = AQUI.parent / "public" / "dados"
CSV_DOM = SAIDA / "domicilios.csv"
CSV_EQP = SAIDA / "equipamentos.csv"
RESUMO = SAIDA / "resumo_amostragem.json"
ZONAS_APP = AQUI / "zonas_app.json"

ARQ_IBGE = "residenciais_totais_Pelotas_IBGE_2022.xlsx"
ARQ_ALAGADOS = "residencias_areas_alagadas.xlsx"
ARQ_BAIRROS = "Bairros.kml"
ARQ_COTA2 = "areas_baixas_Cota2M.kml"
ARQ_COTA4 = "areas_baixas_Cota4M.kml"
# (arquivo, tipo no contrato). So estes quatro; o KMZ de complementacao fica de fora.
ARQ_EQUIPAMENTOS = [
    ("UBS.kml", "ubs"),
    ("ESCOLAS_MUNICIPAIS.kml", "escola"),
    ("ESCOLAS_ESTADUAIS.kml", "escola"),
    ("HOSPITAIS.kml", "hospital"),
]

# Filtro de especie para "domicilio": so esta. Ficam de fora: Domicilio coletivo (hotel,
# asilo, quartel...), Edificacao em construcao e os quatro tipos de Estabelecimento.
ESPECIE_DOMICILIO = "Domicílio particular"

REFERENCIA_ALTURA = "MDT 2015 do kit, referência vertical não declarada"
NIVEIS_MM = [1000 + 100 * i for i in range(31)]  # 1,0 a 4,0 m de 10 em 10 cm
RAIO_VIZINHO_M = 5.0
CELULA_UGRAUS = 60  # celula da grade em milionesimos de grau (>= 5 m nos dois eixos em Pelotas)
M_POR_UGRAU_LAT = 0.110_9
M_POR_UGRAU_LON = 0.094_7  # a -31,75 graus

COLUNAS_DOM = ["lat", "lon", "tipo_logradouro", "logradouro", "numero", "localidade", "especie",
               "code", "terreno_m", "status_mdt", "cota", "atras_dique", "alagou_2024"]
COLUNAS_EQP = ["tipo", "nome", "code", "terreno_m", "status_mdt", "cota", "atras_dique", "lat", "lon"]
COLUNAS_RUAS = ["id", "nome", "code", "n_domicilios", "sem_altura_n", "terreno_min_m",
                "terreno_p10_m", "terreno_mediana_m", "variacao_m", "atras_dique",
                "pct_atras_dique", "alagou_2024_n", "alagou_2024_pct", "lat", "lon"]

KML = "{http://www.opengis.net/kml/2.2}"
XLSX = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"

T0 = time.time()


def log(msg: str) -> None:
    print("[%5.0fs] %s" % (time.time() - T0, msg), flush=True)


# ---------------------------------------------------------------- UTM 22S (serie de Kruger)
_A = 6378137.0
_F = 1 / 298.257223563
_N = _F / (2 - _F)
_AA = _A / (1 + _N) * (1 + _N**2 / 4 + _N**4 / 64)
_AL = [_N / 2 - 2 * _N**2 / 3 + 5 * _N**3 / 16, 13 * _N**2 / 48 - 3 * _N**3 / 5, 61 * _N**3 / 240]
_C2N = 2 * math.sqrt(_N) / (1 + _N)


def utm(lat: float, lon: float, lon0: float = -51.0) -> tuple[float, float]:
    """WGS 84 -> UTM fuso 22 (E, N), com falso norte do hemisferio sul."""
    phi = math.radians(lat)
    lam = math.radians(lon - lon0)
    t = math.sinh(math.atanh(math.sin(phi)) - _C2N * math.atanh(_C2N * math.sin(phi)))
    xi = math.atan2(t, math.cos(lam))
    eta = math.atanh(math.sin(lam) / math.sqrt(1 + t * t))
    e = 500000 + 0.9996 * _AA * (eta + sum(_AL[j] * math.cos(2 * (j + 1) * xi) * math.sinh(2 * (j + 1) * eta) for j in range(3)))
    n = 0.9996 * _AA * (xi + sum(_AL[j] * math.sin(2 * (j + 1) * xi) * math.cosh(2 * (j + 1) * eta) for j in range(3)))
    return e, n + (10000000 if lat < 0 else 0)


# ---------------------------------------------------------------- MDT (1o IFD do .ovr = 1 m)
class Mdt:
    """Visao reduzida de 1 m do modelo de terreno: BigTIFF em blocos, Deflate, float32."""

    NODATA = 1e38

    def __init__(self, ovr: Path) -> None:
        self.fh = open(ovr, "rb")
        h = self.fh.read(16)
        if h[:2] != b"II" or struct.unpack("<H", h[2:4])[0] != 43:
            raise ValueError("esperava BigTIFF little-endian em %s" % ovr)
        self.fh.seek(struct.unpack("<Q", h[8:16])[0])
        cnt = struct.unpack("<Q", self.fh.read(8))[0]
        raw = self.fh.read(cnt * 20)
        self._tags = {}
        for i in range(cnt):
            tag, typ, c = struct.unpack("<HHQ", raw[i * 20:i * 20 + 12])
            self._tags[tag] = (typ, c, raw[i * 20 + 12:i * 20 + 20])
        self.w, self.h = self._val(256)[0], self._val(257)[0]
        self.tw, self.th = self._val(322)[0], self._val(323)[0]
        self.offs, self.cnts = self._val(324), self._val(325)
        self.ta = -(-self.w // self.tw)
        if self._val(259)[0] != 8 or self._val(258)[0] != 32:
            raise ValueError("esperava Deflate e 32 bits")
        # Georreferencia: o .ovr nao a traz; vem do .tfw do mosaico de 0,5 m (centro do 1o pixel).
        self.x0, self.y0, self.res = 360047.5, 6499665.0, 1.0
        tfw = ovr.with_name(ovr.name.replace(".tif.ovr", ".tfw"))
        if tfw.exists():
            a, _, _, e, cx, cy = [float(v) for v in tfw.read_text().split()]
            x0, y0 = cx - a / 2, cy - e / 2
            if (x0, y0) != (self.x0, self.y0):
                raise ValueError("origem do .tfw (%s, %s) difere da esperada" % (x0, y0))
        self.blocos_lidos = 0

    def _val(self, tag: int) -> list[int]:
        typ, c, v = self._tags[tag]
        sz = {3: 2, 4: 4, 16: 8}[typ]
        fm = {3: "H", 4: "I", 16: "Q"}[typ]
        if c * sz <= 8:
            return list(struct.unpack("<%d%s" % (c, fm), v[:c * sz]))
        self.fh.seek(struct.unpack("<Q", v)[0])
        return list(struct.unpack("<%d%s" % (c, fm), self.fh.read(c * sz)))

    def amostrar(self, pontos: list[tuple[float, float]]) -> list[tuple[float | None, str]]:
        """pontos: (lon, lat). Devolve (altura em m ou None, 'ok' | 'fora' | 'sem_dado')."""
        out: list[tuple[float | None, str]] = [(None, "sem_dado")] * len(pontos)
        por_bloco = collections.defaultdict(list)
        for k, (lo, la) in enumerate(pontos):
            e, n = utm(la, lo)
            col = int((e - self.x0) // self.res)
            row = int((self.y0 - n) // self.res)
            if 0 <= col < self.w and 0 <= row < self.h:
                por_bloco[(row // self.th) * self.ta + col // self.tw].append((k, (row % self.th) * self.tw + col % self.tw))
            else:
                out[k] = (None, "fora")
        for t, lst in por_bloco.items():
            if self.cnts[t] == 0:
                continue
            self.fh.seek(self.offs[t])
            buf = zlib.decompress(self.fh.read(self.cnts[t]))
            self.blocos_lidos += 1
            for k, o in lst:
                v = struct.unpack_from("<f", buf, o * 4)[0]
                if v == v and abs(v) < self.NODATA:
                    out[k] = (v, "ok")
        return out


# ---------------------------------------------------------------- poligonos (KML)
class Anel:
    """Anel de poligono com as arestas indexadas por faixa de latitude (ponto-em-poligono rapido)."""

    def __init__(self, pts: list[tuple[float, float]]) -> None:
        ys = [p[1] for p in pts]
        self.y0, self.y1 = min(ys), max(ys)
        self.nb = max(1, min(512, len(pts) // 8))
        self.h = (self.y1 - self.y0) / self.nb or 1.0
        self.faixas: list[list[tuple[float, float, float, float]]] = [[] for _ in range(self.nb)]
        j = len(pts) - 1
        for i in range(len(pts)):
            xi, yi = pts[i]
            xj, yj = pts[j]
            j = i
            if yi == yj:
                continue  # aresta horizontal nunca cruza o raio
            b0 = min(self.nb - 1, int((min(yi, yj) - self.y0) / self.h))
            b1 = min(self.nb - 1, int((max(yi, yj) - self.y0) / self.h))
            for b in range(b0, b1 + 1):
                self.faixas[b].append((xi, yi, xj, yj))

    def contem(self, x: float, y: float) -> bool:
        if not self.y0 <= y <= self.y1:
            return False
        dentro = False
        for xi, yi, xj, yj in self.faixas[min(self.nb - 1, int((y - self.y0) / self.h))]:
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                dentro = not dentro
        return dentro


class Poligono:
    def __init__(self, anel, furos, nome: str, dados: dict[str, str]) -> None:
        xs = [p[0] for p in anel]
        ys = [p[1] for p in anel]
        self.caixa = (min(xs), min(ys), max(xs), max(ys))
        self.anel = Anel(anel)
        self.furos = [Anel(f) for f in furos]
        self.nome = nome
        self.dados = dados

    def contem(self, x: float, y: float) -> bool:
        a, b, c, d = self.caixa
        if not (a <= x <= c and b <= y <= d):
            return False
        return self.anel.contem(x, y) and not any(f.contem(x, y) for f in self.furos)


def _coords(txt: str) -> list[tuple[float, float]]:
    return [(float(c.split(",")[0]), float(c.split(",")[1])) for c in txt.split()]


def ler_poligonos(caminho: Path) -> list[Poligono]:
    out = []
    for pm in ET.parse(caminho).getroot().iter(KML + "Placemark"):
        dados = {sd.get("name"): (sd.text or "") for sd in pm.iter(KML + "SimpleData")}
        nome = (pm.findtext(KML + "name") or "").strip()
        for poly in pm.iter(KML + "Polygon"):
            anel = _coords(poly.find(".//" + KML + "outerBoundaryIs//" + KML + "coordinates").text)
            furos = [_coords(x.text) for x in poly.findall(".//" + KML + "innerBoundaryIs//" + KML + "coordinates")]
            out.append(Poligono(anel, furos, nome, dados))
    return out


def ler_pontos(caminho: Path, tipo: str) -> list[dict]:
    """Pontos de equipamento: so o campo NOME e a coordenada. O NOME vai como esta no KML
    (inclusive espacos duplos), porque e a mesma grafia que o app usa na lista de pontos."""
    out = []
    for pm in ET.parse(caminho).getroot().iter(KML + "Placemark"):
        dados = {sd.get("name"): (sd.text or "") for sd in pm.iter(KML + "SimpleData")}
        lon, lat = [float(v) for v in pm.findtext(".//" + KML + "Point/" + KML + "coordinates").strip().split(",")[:2]]
        out.append({"tipo": tipo, "nome": dados.get("NOME", "").strip(), "lat": lat, "lon": lon})
    return out


class Classificador:
    """Zona (Bairros.kml), cota do decreto e lado do dique para um ponto. Um teste por ponto."""

    def __init__(self, pasta_kml: Path) -> None:
        self.bairros = ler_poligonos(pasta_kml / ARQ_BAIRROS)
        self.p2 = ler_poligonos(pasta_kml / ARQ_COTA2)
        self.p4 = ler_poligonos(pasta_kml / ARQ_COTA4)
        self.rotulos = collections.Counter(p.dados.get("Local", "?") for p in self.p2 + self.p4)
        self.conflitos_dique = 0

    def zona(self, lon: float, lat: float) -> str:
        for p in self.bairros:
            if p.contem(lon, lat):
                return p.nome
        return ""

    def cota_e_dique(self, lon: float, lat: float) -> tuple[str, int]:
        em2 = [p for p in self.p2 if p.contem(lon, lat)]
        em4 = [p for p in self.p4 if p.contem(lon, lat)]
        cota = "0-2" if em2 else ("2-4" if em4 else "fora")
        lados = {"Dentro" in p.dados.get("Local", "") for p in em2 + em4}
        if len(lados) == 2:
            self.conflitos_dique += 1
        return cota, int(True in lados)


# ---------------------------------------------------------------- planilhas (.xlsx em fluxo)
def ler_xlsx(caminho: Path, colunas: list[str]):
    """Gera um dict {nome_da_coluna: texto} por linha, so com as colunas pedidas."""
    z = zipfile.ZipFile(caminho)
    raiz = ET.fromstring(z.read("xl/sharedStrings.xml"))
    ss = ["".join(t.text or "" for t in si.iter(XLSX + "t")) for si in raiz.findall(XLSX + "si")]
    letra_de = None
    with z.open("xl/worksheets/sheet1.xml") as f:
        for _, el in ET.iterparse(f):
            if not el.tag.endswith("}row"):
                continue
            d = {}
            for c in el.findall(XLSX + "c"):
                col = "".join(ch for ch in c.get("r") if ch.isalpha())
                v = c.find(XLSX + "v")
                d[col] = "" if v is None else (ss[int(v.text)] if c.get("t") == "s" else v.text)
            el.clear()
            if letra_de is None:
                inv = {v: k for k, v in d.items()}
                faltam = [c for c in colunas if c not in inv]
                if faltam:
                    raise KeyError("%s sem as colunas %s" % (caminho.name, faltam))
                letra_de = {c: inv[c] for c in colunas}
                continue
            yield {c: d.get(letra, "") for c, letra in letra_de.items()}


def _numero(txt: str) -> str:
    try:
        v = float(txt)
        return str(int(v)) if v == int(v) else txt
    except ValueError:
        return txt.strip()


def _limpo(txt: str) -> str:
    return " ".join(txt.split())


def _chave(lat: float, lon: float) -> tuple[int, int]:
    return round(lat * 1e6), round(lon * 1e6)


def _mm_para_cima(v: float) -> str:
    """Altura com 3 casas, arredondada PARA CIMA: preserva exatamente todo teste 'terreno <= nivel'
    em niveis multiplos de 1 mm (ceil(x) <= n  <=>  x <= n)."""
    return "%.3f" % (math.ceil(v * 1000) / 1000)


# ---------------------------------------------------------------- etapa 1: amostragem
def casar_alagados(linhas: list[dict], alagados: list[dict]) -> dict:
    """Marca alagou_2024 nas linhas do IBGE. Um endereco da lista marca no maximo uma linha.
    1o: mesma coordenada (6 casas); 2o: vizinho livre mais proximo ate 5 m (grade)."""
    por_chave = collections.defaultdict(list)
    grade = collections.defaultdict(list)
    for i, r in enumerate(linhas):
        k = _chave(r["lat"], r["lon"])
        por_chave[k].append(i)
        grade[(k[0] // CELULA_UGRAUS, k[1] // CELULA_UGRAUS)].append(i)
    usado = bytearray(len(linhas))
    est = collections.Counter()
    for a in alagados:
        k = _chave(a["lat"], a["lon"])
        livres = [i for i in por_chave.get(k, ()) if not usado[i]]
        if livres:
            # entre as linhas da mesma coordenada, prefere mesma especie e mesmo numero
            i = max(livres, key=lambda i: (linhas[i]["especie"] == a["especie"]) * 2 + (linhas[i]["numero"] == a["numero"]))
            est["mesma_coordenada"] += 1
            est["mesma_coordenada_e_mesma_especie_e_numero"] += int(
                linhas[i]["especie"] == a["especie"] and linhas[i]["numero"] == a["numero"])
        else:
            melhor, i = RAIO_VIZINHO_M, -1
            gy, gx = k[0] // CELULA_UGRAUS, k[1] // CELULA_UGRAUS
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    for j in grade.get((gy + dy, gx + dx), ()):
                        if usado[j]:
                            continue
                        kj = _chave(linhas[j]["lat"], linhas[j]["lon"])
                        dist = math.hypot((kj[0] - k[0]) * M_POR_UGRAU_LAT, (kj[1] - k[1]) * M_POR_UGRAU_LON)
                        if dist <= melhor:
                            melhor, i = dist, j
            if i < 0:
                est["sem_par"] += 1
                est["sem_par_coordenada_existe_mas_ja_usada"] += int(k in por_chave)
                continue
            est["vizinho_ate_5m"] += 1
        usado[i] = 1
        linhas[i]["alagou_2024"] = 1
    est["lista_2024_total"] = len(alagados)
    return dict(est)


def amostrar(kit: Path) -> None:
    pasta_kml, pasta_xlsx = kit / "Dados KML", kit / "Dados planilhas"
    ovrs = sorted((kit / "MDT - Modelo Digital de Terreno").glob("*.tif.ovr"))
    if len(ovrs) != 1:
        raise FileNotFoundError("esperava um .tif.ovr no kit, achei %d" % len(ovrs))
    mdt = Mdt(ovrs[0])
    log("MDT: visao de %d x %d px a %.0f m, %d blocos" % (mdt.w, mdt.h, mdt.res, len(mdt.offs)))
    e, n = utm(-31.7654, -52.3376)
    log("checagem UTM: (-31.7654, -52.3376) -> E=%.0f N=%.0f (esperado ~373328, ~6484788)" % (e, n))
    clas = Classificador(pasta_kml)
    log("poligonos: %d zonas, %d de cota 2 m, %d de cota 4 m | rotulos: %s"
        % (len(clas.bairros), len(clas.p2), len(clas.p4), dict(clas.rotulos)))

    linhas, descartadas = [], 0
    cols = ["DSC_LOCALI", "NOM_TIPO_S", "NOM_TITULO", "NOM_SEGLOG", "NUM_ENDERE", "LATITUDE", "LONGITUDE", "COD_ESPECI"]
    for d in ler_xlsx(pasta_xlsx / ARQ_IBGE, cols):
        try:
            lat, lon = float(d["LATITUDE"]), float(d["LONGITUDE"])
        except ValueError:
            descartadas += 1
            continue
        linhas.append({
            "lat": lat, "lon": lon,
            "tipo_logradouro": _limpo(d["NOM_TIPO_S"]),
            "logradouro": _limpo(d["NOM_TITULO"] + " " + d["NOM_SEGLOG"]),
            "numero": _numero(d["NUM_ENDERE"]),
            "localidade": _limpo(d["DSC_LOCALI"]),
            "especie": _limpo(d["COD_ESPECI"]),
            "alagou_2024": 0,
        })
    especies = collections.Counter(r["especie"] for r in linhas)
    log("IBGE: %d linhas com coordenada (%d sem) | especies: %s" % (len(linhas), descartadas, especies.most_common()))

    alagados = []
    for d in ler_xlsx(pasta_xlsx / ARQ_ALAGADOS, ["NUM_ENDERE", "LATITUDE", "LONGITUDE", "COD_ESPECI"]):
        alagados.append({"lat": float(d["LATITUDE"]), "lon": float(d["LONGITUDE"]),
                         "numero": _numero(d["NUM_ENDERE"]), "especie": _limpo(d["COD_ESPECI"])})
    casamento = casar_alagados(linhas, alagados)
    log("alagados 2024: %s" % casamento)

    alturas = mdt.amostrar([(r["lon"], r["lat"]) for r in linhas])
    log("MDT amostrado: %d blocos lidos | %s" % (mdt.blocos_lidos, dict(collections.Counter(s for _, s in alturas))))
    for k, (r, (h, status)) in enumerate(zip(linhas, alturas)):
        r["terreno_m"] = "" if h is None else _mm_para_cima(h)
        r["status_mdt"] = status
        r["code"] = clas.zona(r["lon"], r["lat"])
        r["cota"], r["atras_dique"] = clas.cota_e_dique(r["lon"], r["lat"])
        if k % 40000 == 0 and k:
            log("  poligonos: %d / %d" % (k, len(linhas)))
    log("poligonos prontos | pontos em poligono 'Dentro' e 'Fora' ao mesmo tempo: %d" % clas.conflitos_dique)

    SAIDA.mkdir(parents=True, exist_ok=True)
    with open(CSV_DOM, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, COLUNAS_DOM)
        w.writeheader()
        for r in linhas:
            r["lat"], r["lon"] = "%.6f" % r["lat"], "%.6f" % r["lon"]
            w.writerow(r)
    log("gravado %s (%d linhas, %d bytes)" % (CSV_DOM, len(linhas), CSV_DOM.stat().st_size))

    eqp = []
    for arq, tipo in ARQ_EQUIPAMENTOS:
        eqp.extend(ler_pontos(pasta_kml / arq, tipo))
    for r, (h, status) in zip(eqp, mdt.amostrar([(r["lon"], r["lat"]) for r in eqp])):
        r["terreno_m"] = "" if h is None else _mm_para_cima(h)
        r["status_mdt"] = status
        r["code"] = clas.zona(r["lon"], r["lat"])
        r["cota"], r["atras_dique"] = clas.cota_e_dique(r["lon"], r["lat"])
        r["lat"], r["lon"] = "%.6f" % r["lat"], "%.6f" % r["lon"]
    with open(CSV_EQP, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, COLUNAS_EQP)
        w.writeheader()
        w.writerows(eqp)
    log("gravado %s (%d equipamentos: %s)" % (CSV_EQP, len(eqp), dict(collections.Counter(r["tipo"] for r in eqp))))

    resumo = {"gerado_em": _agora(), "linhas_ibge": len(linhas), "linhas_sem_coordenada": descartadas,
              "especies": dict(especies), "status_mdt": dict(collections.Counter(r["status_mdt"] for r in linhas)),
              "casamento_alagados_2024": casamento, "conflitos_dique": clas.conflitos_dique,
              "rotulos_cota": dict(clas.rotulos), "equipamentos": len(eqp)}
    RESUMO.write_text(json.dumps(resumo, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


# ---------------------------------------------------------------- etapa 2: agregacao
def _agora() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _percentil(ordenado: list[float], q: float) -> float:
    pos = q * (len(ordenado) - 1)
    i = int(pos)
    if i + 1 >= len(ordenado):
        return ordenado[-1]
    return ordenado[i] + (ordenado[i + 1] - ordenado[i]) * (pos - i)


def _pct(parte: int, total: int) -> float | int:
    v = round(100 * parte / total, 1) if total else 0
    return int(v) if v == int(v) else v


def _gravar_json(caminho: Path, obj: dict) -> None:
    caminho.parent.mkdir(parents=True, exist_ok=True)
    caminho.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    log("gravado %s (%d bytes)" % (caminho, caminho.stat().st_size))


def agregar() -> None:
    zonas = json.loads(ZONAS_APP.read_text(encoding="utf-8"))["zonas"]
    with open(CSV_DOM, encoding="utf-8", newline="") as f:
        todas = list(csv.DictReader(f))
    dom = [r for r in todas if r["especie"] == ESPECIE_DOMICILIO]
    log("CSV: %d enderecos, %d domicilios (especie '%s')" % (len(todas), len(dom), ESPECIE_DOMICILIO))
    desconhecidas = {r["code"] for r in dom if r["code"]} - {z["code"] for z in zonas}
    if desconhecidas:
        raise ValueError("zonas do CSV que o app nao conhece: %s" % sorted(desconhecidas))
    gerado = _agora()
    fontes_base = [
        "IBGE, Censo 2022, cadastro de endereços (%s do kit HackaPel 2026); só espécie '%s'" % (ARQ_IBGE, ESPECIE_DOMICILIO),
        "Modelo digital de terreno de 2015 do kit (mdt_50cm_2015_mosaico32bts), visão reduzida de 1 m",
        "Áreas baixas do decreto de cotas (%s e %s), com o rótulo dentro/fora do dique" % (ARQ_COTA2, ARQ_COTA4),
        "Lista de endereços em área alagada em 2024 (%s)" % ARQ_ALAGADOS,
        "Zonas: %s (microrregiões), com os nomes usados no app" % ARQ_BAIRROS,
    ]

    # ---- ruas.json: uma linha por (logradouro, zona)
    grupos = collections.defaultdict(list)
    for r in dom:
        grupos[(_limpo(r["tipo_logradouro"] + " " + r["logradouro"]), r["code"])].append(r)
    ruas = []
    for ident, ((nome, code), rs) in enumerate(sorted(grupos.items()), start=1):
        hs = sorted(float(r["terreno_m"]) for r in rs if r["terreno_m"])
        n, atras, alag = len(rs), sum(r["atras_dique"] == "1" for r in rs), sum(r["alagou_2024"] == "1" for r in rs)
        if hs:
            p10 = _percentil(hs, 0.1)
            alt = [round(hs[0], 2), round(p10, 2), round(_percentil(hs, 0.5), 2), round(_percentil(hs, 0.9) - p10, 2)]
        else:
            alt = [None, None, None, None]
        ruas.append([ident, nome, code, n, n - len(hs), *alt, int(atras * 2 > n), _pct(atras, n), alag, _pct(alag, n),
                     round(statistics.median(float(r["lat"]) for r in rs), 5),
                     round(statistics.median(float(r["lon"]) for r in rs), 5)])
    _gravar_json(PUBLICO / "ruas.json", {
        "gerado_em": gerado, "fontes": fontes_base, "referencia_altura": REFERENCIA_ALTURA,
        "colunas": COLUNAS_RUAS, "ruas": ruas})

    # ---- cenario.json: curva acumulada por bairro + equipamentos
    por_zona = collections.defaultdict(list)
    for r in dom:
        por_zona[r["code"]].append(r)
    bairros = []
    for z in zonas:
        rs = por_zona.get(z["code"], [])
        hist = {"0": [0] * 31, "1": [0] * 31}
        sem_altura = 0
        for r in rs:
            if not r["terreno_m"]:
                sem_altura += 1
                continue
            mm = round(float(r["terreno_m"]) * 1000)
            i = max(0, -(-(mm - NIVEIS_MM[0]) // 100))  # 1o nivel com terreno <= nivel
            if i < 31:
                hist[r["atras_dique"]][i] += 1
        acum = {}
        for lado, h in hist.items():
            total, acum[lado] = 0, []
            for v in h:
                total += v
                acum[lado].append(total)
        bairros.append({"code": z["code"], "nome": z["nome"], "macro": z["macro"],
                        "domicilios_total": len(rs), "sem_altura": sem_altura,
                        "fora_dique": acum["0"], "atras_dique": acum["1"],
                        "alagou_2024": sum(r["alagou_2024"] == "1" for r in rs)})
    with open(CSV_EQP, encoding="utf-8", newline="") as f:
        equipamentos = [{"tipo": r["tipo"], "nome": r["nome"], "code": r["code"],
                         "terreno_m": round(float(r["terreno_m"]), 2) if r["terreno_m"] else None,
                         "atras_dique": r["atras_dique"] == "1", "cota": r["cota"],
                         "lat": round(float(r["lat"]), 5), "lon": round(float(r["lon"]), 5)}
                        for r in csv.DictReader(f)]
    _gravar_json(PUBLICO / "cenario.json", {
        "gerado_em": gerado,
        "fontes": fontes_base + ["Equipamentos: " + ", ".join(a for a, _ in ARQ_EQUIPAMENTOS) + " do kit"],
        "referencia_altura": REFERENCIA_ALTURA,
        "niveis_m": [mm / 1000 for mm in NIVEIS_MM],
        "bairros": bairros, "equipamentos": equipamentos})

    sem_zona = len(por_zona.get("", []))
    com_altura = sum(1 for r in dom if r["terreno_m"])
    ate4 = sum(1 for r in dom if r["terreno_m"] and round(float(r["terreno_m"]) * 1000) <= 4000)
    log("domicilios: %d | com altura %d | terreno <= 4,00 m: %d | sem zona: %d | soma dos bairros: %d"
        % (len(dom), com_altura, ate4, sem_zona, sum(b["domicilios_total"] for b in bairros)))
    log("ruas: %d linhas | bairros: %d | equipamentos: %d" % (len(ruas), len(bairros), len(equipamentos)))


def main() -> int:
    ap = argparse.ArgumentParser(description="Gera domicilios.csv, ruas.json e cenario.json do Elo.")
    ap.add_argument("--kit", type=Path, default=KIT_PADRAO, help="pasta do material de apoio do HackaPel")
    ap.add_argument("--so-agregar", action="store_true", help="pula a amostragem e refaz os JSON a partir dos CSV")
    args = ap.parse_args()
    if not args.so_agregar:
        amostrar(args.kit)
    elif not (CSV_DOM.exists() and CSV_EQP.exists()):
        print("faltam os CSV em %s; rode uma vez sem --so-agregar" % SAIDA, file=sys.stderr)
        return 1
    agregar()
    log("fim")
    return 0


if __name__ == "__main__":
    sys.exit(main())
