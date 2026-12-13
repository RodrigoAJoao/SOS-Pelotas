# Auditoria do Elo com a cheia de maio de 2024

**Pergunta:** se o Elo existisse em maio de 2024, a análise de impacto do alerta teria apontado os lugares que de fato alagaram? E os números que o app mostra batem com os dados?

**Como foi testado:** o teste não usa o resultado de 2024 para prever. Usa só a altura do terreno (modelo de terreno do kit) e o nível do Canal São Gonçalo. A lista oficial de endereços alagados em 2024 serve só de gabarito. Tudo pode ser refeito com os dois scripts do fim deste documento.

## O evento

| Data | O que aconteceu | Fonte |
|---|---|---|
| 07/05/2024 | A prefeitura emite alerta de alagamento para 13 localidades; o canal está em 2,34 m | Jornal do Comércio |
| 12/05/2024 | O canal chega a 2,88 m, a marca de 1941 | Brasil de Fato |
| 16/05/2024 | O canal passa de 3 m | Metrópoles |
| 27/05/2024 | Pico: 3,06 m a 3,12 m (as fontes divergem) | Correio da Manhã, ICL Notícias |

**Dados do kit usados:**
- 191.829 endereços do IBGE 2022, sendo 177.908 com altura do terreno;
- a lista oficial de alagados: 11.915 endereços;
- a lista de risco da prefeitura de 07/05/2024: 33.923 endereços.

Todos os endereços das duas listas foram encontrados na base do IBGE pela mesma coordenada.

## Resultado em uma frase

Fora do dique, o terreno explica a cheia quase perfeitamente. Atrás do dique, e em bairros que alagaram por outro curso d'água, só o histórico explica. Por isso o Elo cruza os dois, e com essa correção a lista pegou todos os 34 bairros que alagaram.

## 1. Os números do app batem com os dados brutos

- **Tabela do cenário:** 6.848 valores conferidos (107 bairros × 31 níveis × fora e atrás do dique, mais totais e alagados de 2024), com **0 diferenças**.
- **Fluxo completo:** um alerta de exercício foi publicado com o nível do pico (3,1 m), a IA real gerou a análise e o gestor aprovou. Depois o cidadão abriu o alerta.
  - A lista tem 47 regiões, exatamente as esperadas, uma a uma.
  - Os números de cada região batem com a tabela.
  - Todos os números do texto da IA estão nos fatos calculados pelo código.
- **Tela do cidadão:** Valverde, Simões Lopes, Vila Peres e Vila Jacob Brod aparecem como "está entre as regiões da lista"; Leopoldo Brod e Parque Gonzaga, que não alagaram, aparecem fora.
- **Dados ao vivo:** a leitura da FURG no servidor (15 cm às 02h00) é igual à da fonte, e os 4 avisos do INMET para Pelotas são os mesmos, com os mesmos números.

## 2. Fora do dique, o terreno acerta

Parte dos endereços fora do dique que alagaram, por faixa de altura do terreno:

| Altura do terreno | Endereços | Alagaram |
|---|---|---|
| até 2,8 m | 5.235 | 99,8% |
| 2,8 a 2,9 m | 220 | 77% |
| 2,9 a 3,0 m | 173 | 60% |
| 3,0 a 3,1 m | 133 | 34% |
| 3,1 a 3,2 m | 95 | 35% |
| 3,2 a 3,4 m | 192 | 15% |
| 3,4 a 4,0 m | 1.627 | 2,6% |

- **Linha d'água:** a água parou por volta de **3,0 m** no modelo de terreno. O pico medido no canal foi de 3,06 a 3,12 m. A diferença de cerca de 10 cm sugere que a referência de altura do modelo e a da régua do canal são próximas. É uma observação, não uma conferência formal: o modelo não declara a referência.
- **Acerto com o nível do pico:** dos 5.788 endereços fora do dique com terreno até 3,12 m, **96% alagaram**.

## 3. Atrás do dique, só o histórico explica

- **Domicílios atrás do dique:** 42% dos domicílios alagados (4.158 de 9.811) estavam atrás do dique. Os maiores casos foram Simões Lopes (1.193), Fraget (704), Doquinhas (565), Balsa (273) e Ceval (266). O terreno sozinho não diz quais áreas protegidas vão alagar.
- **Outro curso d'água:** Vila Peres e Vila Jacob Brod tiveram 1.267 endereços alagados, num terreno entre 18 e 20 m. Não foi a água do canal, que chegou a cerca de 3 m.

## 4. O Elo empata com a lista de risco da prefeitura

Comparação com a mesma quantidade de endereços marcados, por volta de 34 mil:

| | Pegou dos alagados | Dos marcados, alagaram |
|---|---|---|
| Lista de risco da prefeitura (07/05/2024) | 74,6% | 26,1% |
| Elo, só terreno até 3,17 m | 74,2% | 25,9% |

Só com o modelo de terreno e um nível, o Elo chega ao mesmo resultado da lista oficial da época, e qualquer outro nível também sai na hora.

## 5. Por bairro, como o app mostra

- **Nível do pico (3,1 m):**
  - **Só pelo terreno:** 31 dos 34 bairros que alagaram entram na lista, somando 87,5% dos domicílios alagados.
  - **Com o histórico:** com a correção do item 7, os outros 3 também entram (Vila Peres, Vila Jacob Brod e Cohab Guabiroba), e a lista fica com **47 bairros, incluindo todos os 34 que alagaram**.
- **Nível do dia do alerta (2,34 m):** os 8 bairros do alerta da prefeitura que existem no mapa do app estão todos na lista: Pontal da Barra, Santo Antônio, Valverde, Marina Ilha Verde, Fátima, Navegantes, Doquinhas e Simões Lopes. Ficam de fora da comparação as 5 localidades do alerta sem bairro no mapa: Z3, rua das Traíras, Lagoa de São Gonçalo, Parque Uma e Quadrado.
- **Bairros listados que não alagaram (13 no pico):** 12.548 dos 12.552 domicílios deles com terreno até 3,1 m ficam atrás do dique (Baixada, Village, Umuharama, Fátima e outros). O dique segurou a água ali em 2024.

## 6. A ordem da lista depende do histórico

- **Ordem só pelo terreno:** não acerta quem alagou mais. A correlação com o número de alagados é praticamente zero (0,09), e só 1 dos 6 primeiros coincide com os 6 que mais alagaram, porque os bairros com mais casas baixas ficam atrás do dique. Contando só as casas fora do dique, a correlação sobe para 0,39, mas os grandes casos atrás do dique continuam de fora.
- **Ordem do app:** o app ordena primeiro pelo histórico, do bairro que mais alagou em 2024 para o que menos alagou. **Na réplica de 2024 essa ordem é circular**: ela usa o próprio resultado de 2024, então não prova nada sobre a ordem. Para a próxima cheia, ela é a melhor referência que existe; mas se a próxima for diferente da de 2024, a ordem vai errar.

## 7. Erro encontrado e corrigido

- **O problema:** com um nível no alerta, a lista só aceitava bairros com casas em terreno até o nível. Vila Peres, Vila Jacob Brod e Cohab Guabiroba alagaram em 2024 com o terreno acima de 3,1 m e ficavam fora. O morador de lá leria que o local dele **não aparece "entre as regiões com alagamento registrado", o que era falso**.
- **A correção:**
  - **Lista:** passa a incluir também os bairros que alagaram na cheia de 2024, com o motivo escrito ("712 domicílios alagaram na cheia de 2024; nenhum domicílio com terreno até 3,1 m").
  - **Nível abaixo do terreno:** a lista traz os bairros que alagaram em 2024, em vez de ficar vazia.
  - **Frase do cidadão:** agora diz exatamente o critério de cada tipo de alerta.

## 8. A IA: o que a conferência pega e o que não pega

- **Texto ao cidadão:** em 4 rodadas com a IA real (Qwen pelo OpenRouter), todos os números estavam nos fatos. Em 3 delas conferi um a um, e cada número estava ligado ao bairro certo.
- **Sugestões ao gestor:** numa rodada, a IA sugeriu conferir "os 3 de Valverde" fora do dique. O número 3 existe nos fatos, mas é de Simões Lopes; Valverde tem 2.273.
  - **O que a conferência pega:** um número inventado.
  - **O que ela não pega:** um número verdadeiro colocado no lugar errado.
  - **A barreira hoje:** as sugestões não vão ao cidadão, e o gestor precisa aprovar antes de qualquer coisa ser publicada.

## Limites

- **Uma cheia só:** maio de 2024. Não há outro evento com lista oficial de alagados no kit.
- **Modelo de terreno:** é de 2015, e a referência de altura não é declarada.
- **Ordem da lista:** usa o histórico de 2024 (item 6).
- **Níveis do canal:** vêm da imprensa, e as fontes divergem no pico (3,06 m ou 3,12 m). Nenhuma reportagem diz quem mediu, onde fica a régua nem qual é o zero dela; só o Metrópoles atribui um número (os 3 m de 16/05) à Prefeitura de Pelotas. O único pico calculado com dados que temos é o dos endereços alagados (cerca de 3,0 m, item 2).
- **Bairros:** 11.667 domicílios do IBGE ficam fora dos bairros do mapa do app (inclusive a Colônia Z3) e não entram nas contas por bairro.

## Como refazer

Com os dados do kit na pasta do projeto, gerar as tabelas uma vez (`python -I dados/gerar_tabelas.py`) e depois:

```
python -I dados/auditar_cheia_2024.py        # itens 1 a 6, grava dados/saida/auditoria_cheia_2024.json
npm start                                    # em outra janela
node dados/replay_cheia_2024.mjs 3.1         # fluxo completo com o nível do pico
node dados/replay_cheia_2024.mjs 2.3         # com o nível do dia do alerta
```

A réplica publica um alerta marcado como EXERCÍCIO e, no fim, devolve ao servidor a lista de alertas que já estava lá.

## Fontes

- [Jornal do Comércio, 07/05/2024: alerta de alagamento para 13 bairros](https://www.jornaldocomercio.com/jornal-cidades/2024/05/1153544-prefeitura-de-pelotas-emite-alerta-de-alagamento-para-13-bairros.html)
- [Brasil de Fato, 13/05/2024: canal atinge o nível de 1941](https://www.brasildefato.com.br/2024/05/13/enchente-em-pelotas-atinge-nivel-de-1941-aguas-recuam-mas-ameaca-permanece/)
- [Metrópoles: canal chega a 3 m](https://www.metropoles.com/brasil/risco-de-alagamento-canal-em-pelotas-chega-a-marca-de-3-m)
- [Correio da Manhã: nível do São Gonçalo sobe](https://www.correiodamanha.com.br/nacional/sul/2024/05/135060-nivel-do-sao-goncalo-sobe-e-novas-areas-sao-alagadas.html)
- [ICL Notícias: canal atinge 3,12 m](https://iclnoticias.com.br/pelotas-canal-sao-goncalo-atinge-312-metros/)
