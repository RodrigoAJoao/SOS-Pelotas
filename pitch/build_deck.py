"""Gera o deck do pitch do SOS Pelotas (HackaPel 2026) no design system prznt-deck.

Uso:
    python pitch/build_deck.py [saida.pptx]

Precisa do python-pptx e da skill prznt-deck. O caminho da skill vem de
PRZNT_DECK_DIR (padrão: ~/.claude/skills/prznt-deck).
"""

import os
import sys
from pathlib import Path

SKILL_DIR = Path(os.environ.get("PRZNT_DECK_DIR",
                                Path.home() / ".claude/skills/prznt-deck"))
sys.path.insert(0, str(SKILL_DIR / "scripts"))

from przntperfect.deck import Deck                      # noqa: E402
from przntperfect import primitives as P                # noqa: E402
from przntperfect import components as K                # noqa: E402
from przntperfect.cards import add_card_row             # noqa: E402
from przntperfect.tokens import TOKENS                  # noqa: E402

HIGH = TOKENS.color("High")
GRAPHITE = TOKENS.color("Graphite")
GRAY_DARK = TOKENS.color("Gray-Dark")
WHITE_COOL = TOKENS.color("White-Cool")
WHITE = TOKENS.color("White")

APP = "SOS Pelotas"
CAPTION = "HackaPel 2026"
DATE = "2026.12.13"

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
       "morador: o alerta explicado, o mapa da rua dele, os canais de socorro e o "
       "ponto de apoio mais perto. Nunca dizemos \"você está seguro\".",
    5: "1:40–4:10 | DEMO AO VIVO (2 min 30). 1) Chega o alerta laranja. 2) Abrir o "
       "SOS Pelotas e ligar o MODO AVIÃO na frente da banca. 3) Localização: a região já "
       "alagou ou pode alagar. 4) O que fazer neste evento. 5) Canais de socorro. "
       "6) Ponto de apoio mais perto. Tenha um vídeo de reserva gravado.",
    6: "4:10–4:40 | Impacto. Na próxima noite de alerta, a Dona Lúcia sabe o que "
       "fazer, quem chamar e para onde ir, mesmo sem internet. A Defesa Civil vê os "
       "números por bairro, e nada vai para a população sem uma pessoa aprovar. É "
       "software livre e sem cadastro: o município pode hospedar e manter. E o aviso "
       "do INMET é nacional: outra cidade troca os dados locais e usa.",
    7: "4:40–5:00 | Fecho. Repita a mensagem central: \"O alerta avisa. O SOS Pelotas "
       "orienta.\" Chamada para ação: pilotar o SOS Pelotas com a Defesa Civil de Pelotas "
       "antes da próxima cheia.",
}


def content_slide(deck, page):
    s = deck.add_slide()
    P.add_solid_background(s, WHITE)
    K.add_logo(s, name=APP)
    P.add_footer(s, caption_color=GRAY_DARK, page=str(page), page_color=GRAY_DARK,
                 caption=CAPTION)
    return s


def build(out_path):
    deck = Deck()

    # 1 — Capa (o título já é o nome do app, então sem marca no canto: R41)
    s = deck.add_slide()
    K.add_gradient_cover(
        s, [(APP, HIGH), ("\ndo alerta à ação", GRAY_DARK)],
        date=DATE, quarter="Q4")

    # 2 — Persona
    s = content_slide(deck, 2)
    n = K.add_title(s, [("Dona Lúcia recebe o alerta. ", GRAPHITE),
                        ("E agora?", HIGH)])
    K.add_subhead(s, "Persona ilustrativa de quem vive em área de alagamento "
                     "em Pelotas", title_lines=n)
    add_card_row(s, [
        {"value": "56 anos", "title": "Mora sozinha no Laranjal",
         "body": "Bairro à beira da lagoa, onde a água volta a cada cheia"},
        {"value": "2024", "title": "Quase perdeu a casa",
         "body": "Na enchente de maio, a água chegou à porta dela"},
        {"value": "Hoje", "title": "Recebe todos os alertas",
         "body": "Chuva, vento, cheia. Nenhum diz o que ela deve fazer"},
    ], h_px=420)

    # 3 — Problema
    s = content_slide(deck, 3)
    n = K.add_title(s, [("O alerta chega. ", GRAPHITE),
                        ("A orientação, não", HIGH)])
    K.add_subhead(s, "Em 2024, 11.915 endereços de Pelotas alagaram. "
                     "Sem informação, o alerta vira pânico", title_lines=n)
    add_card_row(s, [
        {"title": "O que eu faço?",
         "body": "Cada evento pede um protocolo diferente"},
        {"title": "Para quem eu ligo?",
         "body": "Vários números, nenhum explicado"},
        {"title": "Para onde eu vou?",
         "body": "Onde buscar apoio fora da área de risco"},
        {"title": "E depois?",
         "body": "Como pedir assistência se a casa foi danificada"},
    ], h_px=380)

    # 4 — Solução
    s = content_slide(deck, 4)
    n = K.add_title(s, [("Human first: começamos pela dor, ", GRAPHITE),
                        ("não pela IA", HIGH)])
    K.add_subhead(s, "Simples de propósito. A IA organiza os dados e tira "
                     "o cidadão do escuro; quem decide é a pessoa", title_lines=n)
    add_card_row(s, [
        {"number": "1", "title": "Alerta explicado",
         "body": "O que o alerta significa e o que fazer agora"},
        {"number": "2", "title": "Mapa da sua rua",
         "body": "Pela localização: se a região já alagou ou pode alagar"},
        {"number": "3", "title": "Socorro a um toque",
         "body": "Todos os canais de emergência em um só lugar"},
        {"number": "4", "title": "Ponto de apoio",
         "body": "O mais perto de você, fora da área atingida"},
    ], h_px=440)

    # 5 — Demo ao vivo (divisor escuro)
    s = deck.add_slide()
    K.add_section_statement(
        s, [("Ao vivo, de ponta a ponta.", WHITE_COOL), ("\nE sem internet", HIGH)],
        logo_name=APP)

    # 6 — Impacto: da persona para a cidade (inovação, modelo e expansão)
    s = content_slide(deck, 6)
    K.add_title(s, [("Da Dona Lúcia ", GRAPHITE), ("para a cidade inteira", HIGH)])
    add_card_row(s, [
        {"title": "Para a Dona Lúcia",
         "body": "Sabe o que fazer, quem chamar e para onde ir, mesmo sem internet"},
        {"title": "Para a Defesa Civil",
         "body": "Números por bairro. A IA escreve, uma pessoa aprova"},
        {"title": "Para Pelotas",
         "body": "Software livre e sem cadastro, pronto para o município hospedar"},
        {"title": "Para outras cidades",
         "body": "O aviso do INMET é nacional: basta trocar os dados locais"},
    ], h_px=380)

    # 7 — Encerramento (mesma capa, sem seta, frase em duas linhas)
    s = deck.add_slide()
    K.add_gradient_cover(
        s, [("O alerta avisa.", GRAY_DARK), ("\nO SOS Pelotas orienta", HIGH)],
        date=DATE, quarter="Q4", arrow=False, logo_name=APP)
    P.add_text(s, 50, 330, 1200, 50,
               "Vamos pilotar com a Defesa Civil de Pelotas antes da próxima cheia",
               size_px=36, line_height_pct=110, color=WHITE_COOL)

    for i, slide in enumerate(deck.prs.slides, start=1):
        slide.notes_slide.notes_text_frame.text = NOTES[i]
        flatten_for_other_apps(slide)
    brand_notes_theme(deck)

    deck.save(out_path)
    return out_path


def flatten_for_other_apps(slide):
    """LibreOffice e Google Slides ignoram o effectLst vazio e desenham a sombra
    do tema nos cards. Apontar o effectRef para 0 mantém tudo plano em qualquer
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
        el.set("name", T.THEME_NAME)


if __name__ == "__main__":
    default = Path(__file__).with_name("SOS-Pelotas-pitch-HackaPel-2026.pptx")
    print(build(sys.argv[1] if len(sys.argv) > 1 else str(default)))
