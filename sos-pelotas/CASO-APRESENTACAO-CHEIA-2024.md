# Caso de apresentação: cheia de maio de 2024

Roteiro de cerca de 2 minutos para mostrar, no painel do gestor, o fluxo completo do app com um caso real e conferível.

**Onde fica:** painel do gestor → aba **Análise** → caixa **"Caso real · cheia de maio de 2024"** → **Abrir o caso**.
Nada é gravado no servidor nem enviado ao cidadão: o caso só muda o que esta tela mostra. "Sair do caso" volta ao normal.

## O que clicar e o que dizer

1. **Hoje.** "Este é o nível do Canal São Gonçalo agora, lido ao vivo da FURG. Com esse nível, a água não chega às casas: o mapa fica sem risco." Se a FURG estiver sem leitura recente, o mapa fica cinza ("Sem leitura recente"): diga que o app não afirma que a água não chega quando não tem dado atual.
2. **07/05.** "Agora com os dados de 7 de maio de 2024, quando a prefeitura emitiu o alerta para 13 localidades. O canal estava em 2,34 m."
   - O app faz o mesmo cálculo de um alerta real: cruza o nível com a altura do terreno de cada casa (modelo de terreno e endereços do Censo, do kit).
   - Resultado: **13 bairros com risco alto e 23 com risco se o dique falhar.**
   - "As 8 localidades do alerta da prefeitura que existem no nosso mapa estão todas na área apontada."
3. **27/05 · pico** (3,12 m). **44 bairros** apontados.
4. **Mostrar no mapa o que alagou.** "Agora comparamos com o gabarito: a lista oficial de endereços que alagaram em 2024, que a previsão não usou."
   - Vinho: apontado e alagou. Laranja-claro: apontado e não alagou. Azul: alagou fora da área apontada.
   - **Dos 34 bairros que alagaram, 31 estavam na área apontada, com 87,5% dos 9.811 domicílios alagados.**
5. **O que o morador vê.** Toque em Valverde (risco alto), Simões Lopes (risco se o dique falhar) e Leopoldo Brod (área alta): é o mesmo cartão que aparece no celular do morador, inclusive a orientação para quem não está em área de risco ficar em casa e deixar as ruas livres.
6. **Conferir bairro a bairro** (abaixo do mapa): a tabela com os domicílios até o nível, fora e atrás do dique, e os alagados de 2024 em cada bairro.

## Números da tela

| Dia | Nível | Bairros apontados | Dos 34 que alagaram, na área | Domicílios alagados na área |
|---|---|---|---|---|
| 07/05/2024 | 2,34 m | 36 (13 alto, 23 dique) | 27 | 86,5% |
| 12/05/2024 | 2,88 m | 43 | 31 | 87,5% |
| 16/05/2024 | 3,02 m | 44 | 31 | 87,5% |
| 27/05/2024 | 3,12 m | 44 (17 alto, 27 dique) | 31 | 87,5% |

Os mesmos números estão em `AUDITORIA-CHEIA-2024.md`, refeita a partir dos dados brutos (`dados/auditar_cheia_2024.py`), e são conferidos a cada `npm test` (`server/test/caso2024.test.js`).

## Perguntas prováveis

- **"Não é circular? Vocês usaram 2024 para prever 2024?"** Não. A área apontada vem só do terreno e do nível do canal. A lista de 2024 aparece só na conferência. No uso normal, o app também mostra o histórico, mas no caso ele fica fora.
- **"E os 3 bairros que alagaram fora da área?"** Vila Peres e Vila Jacob Brod ficam a 18–20 m de altura: alagaram por outro curso d'água, não pelo canal. Cohab Guabiroba teve 72 domicílios. No uso normal, o app os mostra pelo histórico.
- **"E os 13 apontados que não alagaram?"** 12.548 dos 12.552 domicílios desses bairros com terreno abaixo do nível ficam atrás do dique (Baixada, Village, Umuharama, Fátima e outros). Por isso o app separa "risco alto" de "risco se o dique falhar": em 2024 o dique segurou a água ali.
- **"De onde vem o nível?"** Na época, da imprensa (as fontes estão na tela). Hoje, da FURG ao vivo ou do nível previsto que a Defesa Civil põe no alerta.

## Limites que vale dizer

- Os níveis de 2024 vêm da imprensa; no pico as fontes divergem entre 3,06 e 3,12 m.
- A lista oficial cobre a cheia inteira: nos dias antes do pico, parte do que fica fora da área alagou depois.
- É uma contagem por bairro, não uma mancha de inundação, e a referência de altura do modelo de terreno não foi confirmada.
