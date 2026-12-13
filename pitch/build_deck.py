"""Gera o deck do pitch do SOS Pelotas (HackaPel 2026) na identidade visual do app.

Uso:
    python pitch/build_deck.py [saida.pptx]

A identidade vem do próprio app (pasta sos-pelotas/public):
  - cores: sos.css e manifest.webmanifest (azul-marinho, dourado e os tons claros);
  - logo: sos.svg, exportado em pitch/assets/logo-sos-claro.png e logo-sos-escuro.png;
  - ícones do slide 4: os das quatro abas do app do cidadão (tabela "strokes" do
    morador.html), exportados em pitch/assets/icone-*.png;
  - cabeçalho branco com a linha dourada, etiqueta creme e botão marinho, como no app;
  - letra: Arial, que está na lista de fontes do app ("Segoe UI", Arial).
Para refazer as imagens depois de mudar o logo ou os ícones: pitch/assets/gerar.js.

Precisa do python-pptx e da skill prznt-deck (tela 16:9, tema e guias). O caminho da
skill vem de PRZNT_DECK_DIR (padrão: ~/.claude/skills/prznt-deck).
"""

import os
import sys
from pathlib import Path

SKILL_DIR = Path(os.environ.get("PRZNT_DECK_DIR",
                                Path.home() / ".claude/skills/prznt-deck"))
sys.path.insert(0, str(SKILL_DIR / "scripts"))

from pptx.dml.color import RGBColor                     # noqa: E402
from pptx.enum.shapes import MSO_SHAPE                  # noqa: E402
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN         # noqa: E402
from pptx.util import Pt                                # noqa: E402

from przntperfect.deck import Deck                      # noqa: E402
from przntperfect.tokens import Tokens, TOKENS          # noqa: E402
from przntperfect.units import PXt, tracking_spc        # noqa: E402
from przntperfect.textbalance import (                  # noqa: E402
    glue_short_words, normalize_dashes, text_width_px)

ASSETS = Path(__file__).with_name("assets")


def rgb(hex_str):
    return RGBColor.from_string(hex_str.lstrip("#").upper())


# --- Identidade do SOS Pelotas ------------------------------------------------
NAVY = rgb("#102B45")         # --navy: texto, botões e fundo do ícone do app
GOLD = rgb("#B18117")         # --gold: destaque sobre fundo claro (pino do logo)
GOLD_ESCURO = rgb("#D9A536")  # dourado sobre fundo marinho (pino do ícone do app)
GOLD_LINHA = rgb("#BB902F")   # linha de baixo do cabeçalho do app
MUTED = rgb("#40566B")        # --muted: texto secundário
MID = rgb("#8DA2B4")          # tom médio do app
LINE = rgb("#D2DCE5")         # --line: bordas dos cards
LIGHT = rgb("#EDF3F8")        # --lilac (já em azul claro): superfícies
CREAM = rgb("#FFF4D8")        # fundo da aba ativa
PILL_BG = rgb("#F9F0D8")      # etiqueta "Cidadão / Gestor"
PILL_TX = rgb("#72520A")
WHITE = rgb("#FFFFFF")
CELULAR = rgb("#081726")      # corpo e tela apagada do celular do slide da demo

# Mesma paleta no seletor de cores do PowerPoint (para quem editar o arquivo).
TEMA = {"Black": "#102B45", "White": "#FFFFFF", "Navy": "#40566B",
        "White-Cool": "#EDF3F8", "High": "#B18117", "Graphite": "#102B45",
        "Gray-Dark": "#8DA2B4", "Grey-Light": "#D2DCE5", "Semi-Light": "#FFF4D8",
        "High-1": "#D9A536"}

APP = "SOS Pelotas"
EVENTO = "HackaPel 2026"
DATA = "13 de dezembro de 2026"

# Tela de 1920 x 1080 px (o motor converte px em pt).
W, H = 1920, 1080
M = 50                    # margem lateral
CONTENT_W = W - 2 * M
HEADER_H = 104            # altura do cabeçalho, até a linha dourada
BOTTOM = 1000             # base dos cards
LOGO_RATIO = 1420 / 515   # proporção das imagens do logo

# Tela do celular no slide da demo. O espelho do celular (scrcpy) abre dentro deste
# retângulo: os mesmos números estão em pitch/demo-android/comum.ps1 ($QuadroSlide).
# Ao mudar aqui, mude lá também.
QUADRO = {"x": 745, "y": 75, "w": 430, "h": 930}

# Roteiro de fala por slide (vai para as anotações do apresentador).
NOTES = {
    1: "0:00–0:15 | Abertura. \"Nós somos o SOS Pelotas. O alerta avisa. O SOS Pelotas orienta.\" "
       "Apresente o time em uma frase (nomes e o que cada pessoa fez) e passe "
       "direto para a história.",
    2: "0:15–0:45 | História. A Dona Lúcia é uma persona: 56 anos, mora sozinha no "
       "Laranjal, quase perdeu a casa na enchente de 2024. O celular dela recebe "
       "todos os alertas da Defesa Civil: chuva, vento, cheia. Ela lê e pensa: e agora?",
    3: "0:45–1:10 | Problema. O alerta chega, a orientação não. Ela não sabe o que "
       "fazer em cada tipo de evento, para quem ligar, para onde ir, nem como pedir "
       "assistência depois. Falta de informação vira pânico. Em 2024, 11.915 endereços "
       "de Pelotas alagaram (lista do kit do HackaPel). O SOS Pelotas não substitui o alerta "
       "da Defesa Civil: ele completa o alerta.",
    4: "1:10–1:40 | Solução. Somos human first. O SOS Pelotas é simples de propósito: "
       "resolve uma dor, de forma pontual e certeira. A gente não começou pela IA, "
       "começou pela Dona Lúcia. A IA entra para organizar os dados e tirar o "
       "cidadão do escuro: o código faz as contas, a IA lê e escreve, e uma pessoa "
       "da Defesa Civil aprova o que vai para a população. Quatro coisas na mão do "
       "morador, que são as quatro abas do app: o alerta explicado, o mapa da rua "
       "dele, os canais de socorro e o ponto de apoio mais perto. Nunca dizemos "
       "\"você está seguro\".",
    5: "1:40–1:45 | Chamada da demo. \"Agora, ao vivo, de ponta a ponta. E sem internet.\" "
       "Avance para o slide do celular.",
    6: "1:45–3:55 | DEMO AO VIVO. Ctrl+Alt+E abre o espelho do celular dentro da "
       "moldura; Ctrl+Alt+F fecha (ver pitch/demo-android). "
       "1) Chega o alerta laranja. 2) Abrir o SOS Pelotas e ligar o MODO AVIÃO na "
       "frente da banca. 3) Localização: a região já alagou ou pode alagar. 4) O que "
       "fazer neste evento. 5) Canais de socorro. 6) Ponto de apoio mais perto. "
       "No fim, feche o espelho e clique uma vez no slide antes de avançar. "
       "Tenha um vídeo de reserva gravado.",
    7: "3:55–4:20 | Impacto. Na próxima noite de alerta, a Dona Lúcia sabe o que "
       "fazer, quem chamar e para onde ir, mesmo sem internet. A Defesa Civil vê os "
       "números por bairro, e nada vai para a população sem uma pessoa aprovar. É "
       "software livre e sem cadastro: o município pode hospedar e manter. E o aviso "
       "do INMET é nacional: outra cidade troca os dados locais e usa.",
    8: "4:20–4:45 | Custo e retorno. \"Manter o SOS Pelotas no ar custa uns 5 dólares "
       "por mês, e a IA soma menos de 1 dólar: ela escreve uma vez por alerta, não uma "
       "vez por morador. Do outro lado, a ANA estima até 661 reais em perdas evitadas "
       "para cada real em alerta de inundação, e um dia de aviso reduz o dano em 30%. "
       "Mas isso só vale se a pessoa age a tempo: é esse passo que o SOS Pelotas "
       "entrega.\" SE PERGUNTAREM. Hospedagem: os US$ 5 são o plano pago, com 10 "
       "milhões de acessos ao servidor por mês. Acesso não é usuário: cada pessoa gera "
       "uns 20 acessos em 5 minutos de uso, então cabem cerca de 500 mil usos por mês; "
       "acima disso, US$ 0,30 por milhão. Hoje roda no plano gratuito (100 mil acessos "
       "por dia, uns 5 mil usos). IA: cada texto custa menos de 1 centavo de dólar e só "
       "o gestor dispara; é estimativa nossa, pelo tamanho real dos pedidos e pelo preço "
       "público do modelo. O custo de verdade é de pessoas: manutenção e operação. "
       "Fontes: ANA (2024), estudo de custos e benefícios da rede hidrometeorológica; "
       "Comissão Global de Adaptação (2019), citada pela OMM.",
    9: "4:45–5:00 | Fecho. \"O alerta avisa. O SOS Pelotas orienta. Porque informação é "
       "o primeiro socorro, e ninguém deveria enfrentar a próxima cheia no escuro.\" "
       "Chamada para ação: pilotar o SOS Pelotas com a Defesa Civil de Pelotas antes da "
       "próxima cheia.",
}


# --- Medida de texto ----------------------------------------------------------
_FONTES = {
    False: ["/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
            "C:/Windows/Fonts/arial.ttf",
            "/System/Library/Fonts/Supplemental/Arial.ttf"],
    True: ["/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
           "C:/Windows/Fonts/arialbd.ttf",
           "/System/Library/Fonts/Supplemental/Arial Bold.ttf"],
}
_cache = {}


def largura(texto, size_px, bold=False):
    """Largura do texto em px da tela, com o aperto de -1% entre letras."""
    try:
        from PIL import ImageFont
        chave = (bold, size_px)
        if chave not in _cache:
            caminho = next(p for p in _FONTES[bold] if os.path.exists(p))
            _cache[chave] = ImageFont.truetype(caminho, size_px)
        return _cache[chave].getlength(texto) - 0.01 * size_px * len(texto)
    except Exception:        # sem Pillow ou sem a fonte: estimativa pelo motor
        return text_width_px(texto, size_px) * (1.09 if bold else 1.0)


def linhas(txt, size_px, max_w, bold=False):
    """Quantas linhas o texto ocupa em uma caixa de largura max_w (quebra simples,
    respeitando as palavras coladas). Sobra 2% de folga para o aplicativo."""
    limite = max_w * 0.98
    espaco = largura(" ", size_px, bold)
    n, atual = 1, 0.0
    for palavra in glue_short_words(normalize_dashes(txt)).split(" "):
        w = largura(palavra, size_px, bold)
        if atual and atual + espaco + w > limite:
            n, atual = n + 1, w
        else:
            atual = atual + espaco + w if atual else w
    return n


_NAO_TERMINA = {"a", "o", "e", "é", "à", "de", "da", "do", "em", "se", "um", "uma",
                "que", "por", "sem", "com", "na", "no", "os", "as", "ou", "já", "para"}


def equilibra(txt, size_px, max_w, duas=False):
    """Texto de duas linhas: quebra depois de um ponto ou de dois-pontos quando
    dá, senão onde as duas linhas ficam mais parecidas, sem deixar uma preposição
    no fim da linha de cima. Com duas=True, um texto de uma linha que ocupa mais
    da metade da largura também é dividido (para igualar aos cards vizinhos)."""
    n = linhas(txt, size_px, max_w)
    if n > 2 or (n == 1 and not (duas and largura(txt, size_px) > 0.55 * max_w)):
        return txt
    palavras = txt.split(" ")
    melhor = None
    for i in range(1, len(palavras)):
        fim = palavras[i - 1]
        if fim.strip(",.;:").lower() in _NAO_TERMINA:
            continue
        a, b = " ".join(palavras[:i]), " ".join(palavras[i:])
        wa, wb = largura(a, size_px), largura(b, size_px)
        if max(wa, wb) > max_w * 0.98:
            continue
        nota = abs(wa - wb)
        if fim[-1] in ".:":
            nota -= 0.35 * max_w
        elif fim[-1] in ",;":
            nota -= 0.12 * max_w
        if melhor is None or nota < melhor[0]:
            melhor = (nota, a + "\n" + b)
    return melhor[1] if melhor else txt


# --- Peças --------------------------------------------------------------------
def _plano(shape):
    shape.shadow.inherit = False


def retangulo(slide, x, y, w, h, fill, line=None, raio=0, line_px=1.5):
    tipo = MSO_SHAPE.ROUNDED_RECTANGLE if raio else MSO_SHAPE.RECTANGLE
    shp = slide.shapes.add_shape(tipo, PXt(x), PXt(y), PXt(w), PXt(h))
    if raio:
        shp.adjustments[0] = min(0.5, raio / min(w, h))
    shp.fill.solid()
    shp.fill.fore_color.rgb = fill
    if line is None:
        shp.line.fill.background()
    else:
        shp.line.color.rgb = line
        shp.line.width = PXt(line_px)
    _plano(shp)
    return shp


def _run(par, texto, size_px, cor, bold):
    run = par.add_run()
    run.text = texto
    f = run.font
    f.name = "Arial"
    f.size = PXt(size_px)
    f.bold = bold
    f.italic = False
    f.color.rgb = cor
    run._r.get_or_add_rPr().set("spc", str(tracking_spc(size_px)))


def texto(slide, x, y, w, h, paragrafos, ancora="t", alinha="l"):
    """Caixa de texto sem margens. `paragrafos` é uma lista de dicionários:
    {"partes": [(texto, cor, negrito), ...], "size": px, "lh": %, "antes": px}."""
    box = slide.shapes.add_textbox(PXt(x), PXt(y), PXt(w), PXt(h))
    _preenche(box.text_frame, paragrafos, ancora, alinha)
    return box


def _preenche(tf, paragrafos, ancora="t", alinha="l"):
    tf.word_wrap = True
    tf.auto_size = None
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = Pt(0)
    tf.vertical_anchor = {"t": MSO_ANCHOR.TOP, "m": MSO_ANCHOR.MIDDLE,
                          "b": MSO_ANCHOR.BOTTOM}[ancora]
    for i, p in enumerate(paragrafos):
        par = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        par.alignment = {"l": PP_ALIGN.LEFT, "c": PP_ALIGN.CENTER,
                         "r": PP_ALIGN.RIGHT}[alinha]
        par.line_spacing = PXt(p["size"] * p.get("lh", 100) / 100.0)
        if p.get("antes"):
            par.space_before = PXt(p["antes"])
        for txt, cor, bold in p["partes"]:
            for j, trecho in enumerate(txt.split("\n")):
                if j:
                    par.add_line_break()
                # cola as palavras curtas à seguinte, para nenhuma ficar no fim da linha
                _run(par, glue_short_words(normalize_dashes(trecho)), p["size"], cor, bold)


def imagem(slide, nome, x, y, w, h):
    pic = slide.shapes.add_picture(str(ASSETS / nome), PXt(x), PXt(y), PXt(w), PXt(h))
    _plano(pic)
    return pic


def fundo(slide, cor):
    retangulo(slide, -4, -4, W + 8, H + 8, cor)


def etiqueta(slide, x, y, rotulo, h=44, size=22):
    """Etiqueta creme, como a de "Cidadão" e "Gestor" no cabeçalho do app."""
    w = round(largura(rotulo, size, bold=True)) + 36
    shp = retangulo(slide, x, y, w, h, PILL_BG, raio=10)
    _preenche(shp.text_frame, [{"partes": [(rotulo, PILL_TX, True)], "size": size}],
              ancora="m", alinha="c")
    return w


def cabecalho(slide, pagina, escuro=False, linha=True):
    """Cabeçalho do app: logo, etiqueta, linha dourada e o botão à direita
    (aqui, com o número do slide)."""
    fundo(slide, NAVY if escuro else WHITE)
    logo_h = 46
    logo_w = logo_h * LOGO_RATIO
    imagem(slide, "logo-sos-escuro.png" if escuro else "logo-sos-claro.png",
           M, 29, logo_w, logo_h)
    etiqueta(slide, M + logo_w + 20, 30, EVENTO)
    lado = 48
    botao = retangulo(slide, W - M - lado, 28, lado, lado,
                      WHITE if escuro else NAVY, raio=12)
    _preenche(botao.text_frame,
              [{"partes": [(str(pagina), NAVY if escuro else WHITE, True)], "size": 22}],
              ancora="m", alinha="c")
    if linha:
        retangulo(slide, -4, HEADER_H - 3, W + 8, 3, GOLD_ESCURO if escuro else GOLD_LINHA)


def celular(slide):
    """Moldura de celular no centro do slide, onde o espelho do celular abre.
    A tela tem a mesma cor do corpo: se o celular da demo for mais largo ou mais
    estreito que o quadro, a sobra em volta do espelho parece parte da moldura.
    Enquanto o espelho não abre, a tela mostra o logo."""
    q = QUADRO
    lado, topo = 20, 28                       # borda nos lados; em cima e embaixo
    bx, by = q["x"] - lado, q["y"] - topo
    bw, bh = q["w"] + 2 * lado, q["h"] + 2 * topo
    for y, h in ((300, 150), (490, 92)):      # botões de volume e de ligar
        retangulo(slide, bx + bw - 12, y, 20, h, MID, raio=7)
    retangulo(slide, bx, by, bw, bh, CELULAR, line=MID, raio=62, line_px=3)
    retangulo(slide, W / 2 - 42, by + 11, 84, 6, MUTED, raio=3)          # alto-falante
    logo_w = 230
    logo_h = logo_w / LOGO_RATIO
    imagem(slide, "logo-sos-escuro.png", W / 2 - logo_w / 2, H / 2 - logo_h / 2,
           logo_w, logo_h)


def titulo(slide, partes, sub=None):
    """Título em uma linha (marinho, com o destaque em dourado) e subtítulo."""
    inteiro = "".join(t for t, _ in partes)
    size = next((s for s in (72, 68, 64) if largura(inteiro, s, bold=True) <= CONTENT_W),
                None)
    assert size, f"título longo demais para uma linha: {inteiro}"
    y = HEADER_H + 52
    texto(slide, M, y, CONTENT_W, size + 8,
          [{"partes": [(t, c, True) for t, c in partes], "size": size}])
    if sub:
        assert linhas(sub, SUB, CONTENT_W) == 1, f"subtítulo longo: {sub}"
        texto(slide, M, y + size + 24, CONTENT_W, SUB + 14,
              [{"partes": [(sub, MUTED, False)], "size": SUB, "lh": 120}])


SUB = 34          # subtítulo
CORPO = 34        # texto dos cards
GAP = 24          # espaço entre cards
PAD = 44          # margem interna dos cards


def _titulo_que_cabe(itens, interno, opcoes):
    """O maior tamanho em que todos os títulos cabem em uma linha."""
    return next((s for s in opcoes
                 if all(largura(c["title"], s, bold=True) <= interno * 0.98
                        for c in itens)), opcoes[-1])


def _bloco(slide, x, y, w, c, size_t, n_corpo):
    """Título e texto de um card, a partir do topo (os títulos ficam alinhados)."""
    h = round(size_t * 1.15) + 12 + n_corpo * round(CORPO * 1.28) + 8
    texto(slide, x, y, w, h, [
        {"partes": [(c["title"], NAVY, True)], "size": size_t, "lh": 115},
        {"partes": [(equilibra(c["body"], CORPO, w, duas=n_corpo == 2), MUTED, False)],
         "size": CORPO, "lh": 128, "antes": 12},
    ])
    return h


def cards_fila(slide, itens, valor=104):
    """Fila de cards na base do slide, cada um com um número em destaque."""
    n = len(itens)
    w = (CONTENT_W - GAP * (n - 1)) / n
    interno = w - 2 * PAD
    size_t = _titulo_que_cabe(itens, interno, (46, 44, 42, 40, 38, 36))
    n_corpo = max(linhas(c["body"], CORPO, interno) for c in itens)
    h_bloco = round(size_t * 1.15) + 12 + n_corpo * round(CORPO * 1.28)
    altura = PAD + valor + 56 + h_bloco + PAD
    y = BOTTOM - altura
    for i, c in enumerate(itens):
        x = M + i * (w + GAP)
        retangulo(slide, x, y, w, altura, LIGHT, line=LINE, raio=24)
        texto(slide, x + PAD, y + PAD, interno, valor + 12,
              [{"partes": [(c["value"], GOLD, True)], "size": valor}])
        _bloco(slide, x + PAD, y + PAD + valor + 56, interno, c, size_t, n_corpo)


def cards_grade(slide, itens, colunas=2, titulo_max=52):
    """Cards em grade (2 x 2) na base do slide. Com "icon", o ícone da aba do app
    fica à esquerda, em um quadro creme, como a aba ativa do app."""
    w = (CONTENT_W - GAP * (colunas - 1)) / colunas
    com_icone = any("icon" in c for c in itens)
    quadro = 116
    recuo = quadro + 36 if com_icone else 0
    interno = w - 2 * PAD - recuo
    size_t = _titulo_que_cabe(itens, interno, range(titulo_max, 38, -2))
    n_corpo = max(linhas(c["body"], CORPO, interno) for c in itens)
    h_bloco = round(size_t * 1.15) + 12 + n_corpo * round(CORPO * 1.28)
    altura = PAD + max(h_bloco, quadro if com_icone else 0) + PAD
    n_linhas = -(-len(itens) // colunas)
    y0 = BOTTOM - n_linhas * altura - (n_linhas - 1) * GAP
    for i, c in enumerate(itens):
        x = M + (i % colunas) * (w + GAP)
        y = y0 + (i // colunas) * (altura + GAP)
        retangulo(slide, x, y, w, altura, LIGHT, line=LINE, raio=24)
        if "icon" in c:
            retangulo(slide, x + PAD, y + PAD, quadro, quadro, CREAM, raio=24)
            imagem(slide, c["icon"], x + PAD + 22, y + PAD + 22, quadro - 44, quadro - 44)
        topo = y + PAD + (max(quadro - h_bloco, 0) / 2 if com_icone else 0)
        _bloco(slide, x + PAD + recuo, topo, interno, c, size_t, n_corpo)


def frase(slide, itens, y, size=84, extra=None):
    """Frase grande dos slides escuros: uma linha por item, na cor indicada."""
    for i, (txt, cor) in enumerate(itens):
        texto(slide, M, y + i * round(size * 1.12), 1280, size + 10,
              [{"partes": [(txt, cor, True)], "size": size}])
    if extra:
        texto(slide, M, y + len(itens) * round(size * 1.12) + 36, 1400, 54,
              [{"partes": [(extra, WHITE, False)], "size": 40, "lh": 120}])


# --- Deck ---------------------------------------------------------------------
def build(out_path):
    dados = dict(TOKENS.data)
    dados["colors"] = {nome: dict(spec, hex=TEMA.get(nome, spec["hex"]))
                       for nome, spec in TOKENS.data["colors"].items()}
    deck = Deck(tokens=Tokens(dados))

    # 1 — Capa: fundo marinho e logo, como o ícone do app
    s = deck.add_slide()
    fundo(s, NAVY)
    logo_h = 190
    imagem(s, "logo-sos-escuro.png", M, 250, logo_h * LOGO_RATIO, logo_h)
    frase(s, [(APP, WHITE), ("do alerta à ação", GOLD_ESCURO)], y=508)
    retangulo(s, -4, 944, W + 8, 3, GOLD_ESCURO)
    etiqueta(s, M, 978, EVENTO)
    texto(s, W - M - 700, 984, 700, 36,
          [{"partes": [(f"Pelotas, RS · {DATA}", MID, False)], "size": 26}], alinha="r")

    # 2 — Persona
    s = deck.add_slide()
    cabecalho(s, 2)
    titulo(s, [("Dona Lúcia recebe o alerta. ", NAVY), ("E agora?", GOLD)],
           sub="Persona ilustrativa de quem vive em área de alagamento em Pelotas")
    cards_fila(s, [
        {"value": "56 anos", "title": "Mora sozinha no Laranjal",
         "body": "Bairro à beira da lagoa, onde a água volta a cada cheia"},
        {"value": "2024", "title": "Quase perdeu a casa",
         "body": "Na enchente de maio, a água chegou à porta dela"},
        {"value": "Hoje", "title": "Recebe todos os alertas",
         "body": "Chuva, vento, cheia. Nenhum diz o que ela deve fazer"},
    ])

    # 3 — Problema
    s = deck.add_slide()
    cabecalho(s, 3)
    titulo(s, [("O alerta chega. ", NAVY), ("A orientação, não", GOLD)],
           sub="Em 2024, 11.915 endereços de Pelotas alagaram. "
               "Sem informação, o alerta vira pânico")
    cards_grade(s, [
        {"title": "O que eu faço?",
         "body": "Cada evento pede um protocolo diferente"},
        {"title": "Para quem eu ligo?",
         "body": "Vários números, nenhum explicado"},
        {"title": "Para onde eu vou?",
         "body": "Onde buscar apoio fora da área de risco"},
        {"title": "E depois?",
         "body": "Como pedir assistência se a casa foi danificada"},
    ], titulo_max=60)

    # 4 — Solução: as quatro abas do app do cidadão, com os ícones do app
    s = deck.add_slide()
    cabecalho(s, 4)
    titulo(s, [("Human first: começamos pela dor, ", NAVY), ("não pela IA", GOLD)],
           sub="Simples de propósito. A IA organiza os dados e tira o cidadão do "
               "escuro; quem decide é a pessoa")
    cards_grade(s, [
        {"icon": "icone-alertas.png", "title": "Alerta explicado",
         "body": "O que o alerta significa e o que fazer agora"},
        {"icon": "icone-mapa.png", "title": "Mapa da sua rua",
         "body": "Pela localização: se a região já alagou ou pode alagar"},
        {"icon": "icone-contatos.png", "title": "Socorro a um toque",
         "body": "Todos os canais de emergência em um só lugar"},
        {"icon": "icone-abrigo.png", "title": "Ponto de apoio",
         "body": "O mais perto de você, fora da área atingida"},
    ])

    # 5 — Chamada da demo
    s = deck.add_slide()
    cabecalho(s, 5, escuro=True)
    frase(s, [("Ao vivo, de ponta a ponta.", WHITE), ("E sem internet", GOLD_ESCURO)],
          y=452)

    # 6 — Demo ao vivo: moldura de celular no centro, onde o espelho abre
    s = deck.add_slide()
    cabecalho(s, 6, escuro=True, linha=False)
    celular(s)

    # 7 — Impacto: da persona para a cidade (inovação, modelo e expansão)
    s = deck.add_slide()
    cabecalho(s, 7)
    titulo(s, [("Da Dona Lúcia ", NAVY), ("para a cidade inteira", GOLD)])
    cards_grade(s, [
        {"title": "Para a Dona Lúcia",
         "body": "Sabe o que fazer, quem chamar e para onde ir, mesmo sem internet"},
        {"title": "Para a Defesa Civil",
         "body": "Números por bairro. A IA escreve, uma pessoa aprova"},
        {"title": "Para Pelotas",
         "body": "Software livre e sem cadastro, pronto para o município hospedar"},
        {"title": "Para outras cidades",
         "body": "O aviso do INMET é nacional: basta trocar os dados locais"},
    ])

    # 8 — Custo e retorno: o que custa manter no ar e o que a prevenção evita
    s = deck.add_slide()
    cabecalho(s, 8)
    titulo(s, [("Custa pouco. ", NAVY), ("Evita muito", GOLD)],
           sub="O alerta só reduz o dano se a pessoa age a tempo. "
               "O SOS Pelotas é esse passo")
    cards_fila(s, [
        {"value": "US$ 5", "title": "Para manter no ar",
         "body": "Hospedagem por mês. A IA soma menos de US$ 1"},
        {"value": "R$ 661", "title": "Evitados por R$ 1",
         "body": "Até esse valor, com alerta de inundação (ANA, 2024)"},
        {"value": "30%", "title": "Menos dano no temporal",
         "body": "Com 24 horas de aviso (Comissão Global de Adaptação)"},
    ])

    # 9 — Encerramento: a frase de impacto
    s = deck.add_slide()
    cabecalho(s, 9, escuro=True)
    frase(s, [("Informação é", WHITE), ("o primeiro socorro", GOLD_ESCURO)],
          y=412, extra="Ninguém deveria enfrentar a próxima cheia no escuro")

    for i, slide in enumerate(deck.prs.slides, start=1):
        slide.notes_slide.notes_text_frame.text = NOTES[i]
        flatten_for_other_apps(slide)
    brand_notes_theme(deck)

    deck.save(out_path)
    return out_path


def flatten_for_other_apps(slide):
    """LibreOffice e Google Slides ignoram o effectLst vazio e desenham a sombra
    do tema nas formas. Apontar o effectRef para 0 mantém tudo plano em qualquer
    aplicativo (no PowerPoint nada muda)."""
    from pptx.oxml.ns import qn
    for ref in slide._element.iter(qn("a:effectRef")):
        ref.set("idx", "0")


def brand_notes_theme(deck):
    """As anotações do apresentador trazem um segundo tema. O motor só troca a
    paleta dos temas guardados como bytes, então este é trocado aqui."""
    from pptx.oxml.ns import qn
    from przntperfect import theme as T
    for part in deck.prs.part.package.iter_parts():
        el = getattr(part, "_element", None)
        if el is None or not str(part.partname).startswith("/ppt/theme/"):
            continue
        elements = el.find(qn("a:themeElements"))
        old = elements.find(qn("a:clrScheme"))
        elements.replace(old, T._build_clrScheme(deck.tokens))
        el.set("name", APP)


if __name__ == "__main__":
    default = Path(__file__).with_name("SOS-Pelotas-pitch-HackaPel-2026.pptx")
    print(build(sys.argv[1] if len(sys.argv) > 1 else str(default)))
