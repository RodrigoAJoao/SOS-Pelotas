# Caso de teste: hoje e a cheia de maio de 2024

Roteiro para a apresentação. O caso mostra que o Elo cruza o nível do canal com a altura do terreno e aponta a área de risco: com o nível de hoje, o mapa fica vazio; com o nível de um dia da cheia de 2024, o mapa mostra as áreas atingidas, e dá para conferir a olho contra o que alagou de verdade.

## Onde fica

Painel do gestor, aba **Info**, bloco **"Caso de teste: hoje e a cheia de 2024"** (abre com um toque). O servidor precisa estar ligado (`npm start`); o caso não usa a IA nem cria alerta.

## Os dois níveis

- **Hoje (FURG ao vivo):** o maior nível medido pela FURG/CIEX na estação Pelotas nas últimas 24 horas, sem as leituras repetidas de sensor parado. Com o canal baixo, nenhum bairro tem domicílio com terreno até esse nível, e a área de risco fica vazia.
- **Cheia de 2024:** o nível publicado num dos quatro dias da cheia. O sistema não sabe o que alagou: recebe só o nível e cruza com a altura do terreno (modelo de 2015), os domicílios do Censo IBGE de 2022 e a posição do dique. As cores do mapa comparam a área de risco com a lista oficial de áreas alagadas em 2024.

Nos dois casos, o cálculo é o mesmo dos alertas de inundação. O histórico de alagamentos não entra, para a comparação com 2024 ser um teste cego.

## Roteiro de fala (cerca de 1 minuto)

1. Abra o bloco em **Hoje (FURG ao vivo)**: "Este é o nível do Canal São Gonçalo agora, medido pela FURG: cerca de 0,3 m. Cruzando com a altura de cada domicílio, nenhum bairro está em risco. O mapa fica vazio."
2. Clique em **Cheia de 2024** (abre em 27/05/2024 · 3,12 m): "Agora o mesmo cálculo com o nível do pico de maio de 2024. Não demos ao sistema nada sobre o que alagou."
3. "Ele apontou 44 bairros. Dos 34 que alagaram de verdade, 31 estavam na área de risco: 87,5% dos domicílios alagados." Mostre o vermelho no mapa.
4. "Os laranjas foram apontados e não alagaram: quase todos os domicílios deles ficam atrás do dique, que segurou a água ali. O sistema mostra isso separado."
5. "Os 3 azuis alagaram fora da área. Vila Peres e Vila Jacob Brod ficam a 18 a 20 m de altura: a água veio de outro curso d'água, não do canal."
6. Troque o dia para **07/05/2024 · 2,34 m**: "No dia em que a prefeitura emitiu o alerta para 13 localidades, as 8 que existem no mapa estão todas na área de risco."

## Números de cada dia de 2024

| Dia | Nível do canal | Bairros na área de risco | Acertos | Domicílios alagados na área | Na área e não alagaram (domicílios atrás do dique) | Alagaram fora da área |
|---|---|---|---|---|---|---|
| 07/05/2024 | 2,34 m | 36 | 27 de 34 | 86,5% | 9 (8.249 de 8.250) | 7 |
| 12/05/2024 | 2,88 m | 43 | 31 de 34 | 87,5% | 12 (11.670 de 11.671) | 3 |
| 16/05/2024 | 3,0 m | 44 | 31 de 34 | 87,5% | 13 (12.130 de 12.132) | 3 |
| 27/05/2024 | 3,12 m | 44 | 31 de 34 | 87,5% | 13 (12.548 de 12.552) | 3 |

Hoje (13/12/2026, 4h): 0,27 m, o maior nível válido das últimas 24 horas (12/12, 15h). Nenhum bairro na área de risco. O número muda com a FURG; o resultado só muda quando o canal passa de 1 m, onde começa a tabela de terreno.

## Como conferir a olho

- **Pelo mapa:** a faixa vermelha cobre o Laranjal (Valverde, Santo Antônio, Pontal da Barra), o São Gonçalo e a beira do canal no Fragata e no Centro (Simões Lopes, Doquinhas), áreas que apareceram nas notícias de 2024.
- **Pelo alerta da prefeitura:** o alerta de 07/05/2024 citou 13 localidades ([Jornal do Comércio](https://www.jornaldocomercio.com/jornal-cidades/2024/05/1153544-prefeitura-de-pelotas-emite-alerta-de-alagamento-para-13-bairros.html)). As 8 com bairro no mapa (Pontal da Barra, Santo Antônio, Valverde, Marina Ilha Verde, Fátima, Navegantes, Doquinhas e Simões Lopes) estão na área de risco em todos os dias.
- **Bairro a bairro:** em "Cheia de 2024", "Conferir bairro a bairro" abre a tabela com os domicílios com terreno até o nível, fora e atrás do dique, e os domicílios de cada bairro na lista oficial de áreas alagadas.

## Perguntas prováveis

- **"Não é circular?"** Não: o cálculo usa só o nível, o terreno, os domicílios e o dique. A lista de alagados entra só depois, para pintar a comparação.
- **"De onde vêm os níveis de 2024?"** Da imprensa da época, que não informa a régua nem o zero dela. No pico, as fontes divergem entre 3,06 m e 3,12 m. Pelos endereços alagados, a água parou por volta de 3,0 m no modelo de terreno (ver [AUDITORIA-CHEIA-2024.md](AUDITORIA-CHEIA-2024.md)).
- **"O nível de hoje é da mesma régua?"** A FURG mede na referência de Imbituba; a referência do modelo de terreno não foi confirmada. A diferença estimada é de cerca de 10 cm, o que não muda o resultado de hoje.
- **"Por que nos dias antes do pico há mais bairros fora da área?"** A lista oficial reúne tudo o que alagou na cheia inteira, até o pico. Num dia antes do pico, parte desses bairros alagou depois, com o canal mais alto.
- **"É uma mancha de inundação?"** Não. É uma contagem por bairro dos domicílios com terreno até o nível.

## Dados ao vivo nos alertas

O fluxo ao vivo continua na aba **Situação**: um alerta de inundação sem nível previsto usa o pico provisório medido pela FURG desde o início do alerta, e a IA escreve a explicação, que o gestor aprova.
