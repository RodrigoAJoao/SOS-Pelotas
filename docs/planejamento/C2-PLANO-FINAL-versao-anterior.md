# C2 final: guia de emergência que funciona sem internet

> HackaPel 2026, Pelotas Resiliente. Versão de 12/12/2026. Junta o C2 enxuto (do BRAINSTORM e da conversa de ideação) com o `PLANO-HACKAPEL.md` do grupo. Traz os stress tests pela skill `hackathon-idea-evaluator` e pela tabela de pontos do edital. Tudo marcado como **confirmar** precisa ser checado com os mentores antes do pitch.

## 0. Atualização (12/12, tarde): mapa histórico com relatório por IA

**Mudança decidida pelo grupo:** sai a previsão por IA. O app usa **dados históricos para mostrar se a área da pessoa já foi atingida por aquele tipo de evento** (exemplo: alerta amarelo de enchente). A IA cruza os dados e monta um relatório. A pessoa vê no mapa o risco histórico da área dela, o ponto de apoio ou abrigo mais próximo, os protocolos principais e os números para ligar. O botão de pedido de ajuda e a tela de aviso do operador não aparecem na descrição nova, então ficam fora desta versão. **As seções 3, 5 e 7 abaixo são da versão anterior.**

### Edital oficial conferido (Edital 001/2026, Anexo II)

- **Pesos confirmados:** Solução 20, Inovação 20 ("Inovação é algo diferente que exerce impacto"), Protótipo usual e testável (completude funcional) 15, Expansão para outras áreas e regiões 15, Pitch 15, Modelo de negócio 10, Título 4, Mulher presente 1. Cada critério recebe nota de 1 a 20.
- **Tema central:** soluções com IA **voltadas à gestão pública**. A banca inclui gestores da prefeitura de Pelotas.
- **Entregas obrigatórias:** objetivo geral, objetivos específicos, **requisitos funcionais com IA agregada**, **uso de IA no desenvolvimento**, wireframe de baixa fidelidade, UX/design, software livre e apresentação.
- **Entregas opcionais:** matriz SWOT, personas, mockup e fluxograma.
- **Pitch:** até 5 minutos. O edital não recomenda texto nos slides.
- **Desempate:** relevância, usabilidade, completude funcional e Desafio Redes Sociais.
- **Prazo:** o evento termina em 13/12 às 20h; as entregas, segundo o Notion, às 15h30.

### O que o histórico do kit sustenta (cruzamento feito agora)

| Dado | Resultado | O que significa |
|---|---|---|
| 11.915 endereços alagados em 2024 × cota de 4 m do decreto | **1.640 (14%) alagaram fora da cota** | O histórico mostra risco que o decreto não mostra: 1 em cada 7 casas alagadas estava fora da área de risco oficial. Parte pode ser alagamento por chuva ou erro de endereço; confirmar. |
| 38.166 domicílios abaixo de 4 m × alagados em 2024 | **Só 10.275 (27%) alagaram** | O histórico evita alarmismo: a maioria das casas na cota não alagou, por causa do dique. |
| 33.923 endereços na área de risco de 07/05/2024 | 3.790 (11%) fora da cota | Mesmo padrão. |
| Vendaval, tornado e granizo | **Nenhum dado histórico no kit** | É o tipo de evento mais recente (3 desde agosto) e o diretor disse que ninguém sabe onde a próxima supercélula desce. Mapa de "risco histórico" para vendaval engana. |
| Alagamento por chuva | 6 pontos e 28 polígonos no KMZ de complementação, a maioria de avanço da lagoa | Fraco. Pedir à Defesa Civil ou ao SANEP o histórico de ocorrências. |

**Cuidado LGPD:** a descrição do KMZ traz o CPF e o telefone de um servidor e o nome e o endereço de uma moradora. Não exibir no app nem nos slides.

### Como o produto funciona por tipo de evento

| Tipo de alerta | O que o app mostra |
|---|---|
| Enchente ou cheia | Mapa com o histórico (alagou em 2024? área de risco de 07/05/2024? faixa de cota), ponto de apoio fora da cota, protocolo de enchente e telefones |
| Alagamento por chuva | O mesmo, se houver histórico de ocorrências da Defesa Civil ou do SANEP; sem isso, só protocolo e telefones |
| Vendaval, tornado ou granizo | **Sem mapa de risco histórico.** Protocolo ("banheiro ou cômodo pequeno sem janela"), aviso para a cidade toda e onde buscar apoio depois do evento |

O alerta chega pelo canal oficial (Defesa Civil Alerta, SMS 40199). Na versão sem servidor, a pessoa toca em qual alerta recebeu (tipo e cor). Se houver um servidor mínimo, a Defesa Civil publica o alerta e o app lê.

### Onde está a IA, e o limite dela

- **O cruzamento é feito por código, não pela IA.** Saber se um endereço está num polígono é conta geométrica. Se o LLM fizer essa conta, ele inventa números.
- **A IA escreve o relatório a partir dos fatos cruzados:** tipo de evento, nível, histórico do endereço, ponto de apoio e protocolo. Os números entram no texto pelo código e são conferidos depois da geração.
- **Sem internet:** o LLM não roda no celular. Os textos são gerados antes para cada combinação (cerca de 3 tipos × 3 níveis × 6 classes de exposição, uns 54 textos), revisados e guardados no app. O código encaixa os dados do endereço.
- **Na demo:** gerar ao vivo o relatório do endereço que o jurado escolher (notebook com Ollama), depois ligar o modo avião e mostrar a versão guardada.

### Stress test pela skill: versão histórica

| Dimensão | Nota | Justificativa |
|---|---|---|
| Inovação | 5/10 | O cruzamento histórico × cota × ponto de apoio é novo para Pelotas, e os números (14% fora da cota, 64% de escolas erradas) sustentam isso. A tecnologia já existe, então o limite é 7. Um relatório em linguagem simples por LLM não é novidade. |
| Viabilidade | 8/10 | Todos os dados estão no kit, sem previsão e sem servidor obrigatório. É a versão mais construível até agora. Nenhuma dedução. |
| Escala | 7/10 | Outras cidades precisam ter histórico por endereço; Pelotas tem por causa do mapeamento de 2024. |
| Impacto | 5/10 | Só informa: não há canal de ajuda. Adoção depende do link, e o vendaval, o evento mais frequente agora, fica sem mapa. |
| Demo | 8/10 | Dado real, endereço escolhido pelo jurado, modo avião e relatório gerado ao vivo. |
| Encaixe no tema | 8/10 | Responde à pergunta 3 e ao "antes", mas o tema central do edital é **gestão pública**, e o produto só atende o cidadão. |
| **Total** | **41/60** | Versão anterior com pedido de ajuda: 44. |

**Veredito: construir, com dois ajustes.** Sem alerta vermelho da skill, mas fica no limite em impacto e inovação (5 e 5).

**Para subir de 41 para 45–46 sem tela nova para o cidadão:**
1. **Relatório para o gestor (+2: encaixe e impacto).** Com o mesmo cruzamento e outro modelo de texto: "Alerta amarelo de enchente: X endereços que alagaram em 2024, Y escolas e UBS na área, pontos de apoio sugeridos". Isso atende o tema de gestão pública e a frase do secretário na abertura: juntar as informações, processar e apontar soluções para os gestores.
2. **Pedir à Defesa Civil o histórico de ocorrências** (as 1.000 de 6 de agosto e as de alagamento) (+1 impacto). Para vendaval, mostrar "eventos passados perto de você", nunca "risco".
3. **Abrir o pitch com os 14% e os 64%** (+1 inovação).

### Stress test: cenários de falha da versão histórica

| # | Cenário | Gravidade | Resposta |
|---|---|---|---|
| 1 | Mapa de risco histórico para vendaval | Alta | Por tipo de evento: vendaval mostra protocolo e cidade inteira, sem mapa. |
| 2 | "Não alagou em 2024" lido como "estou seguro" | Alta | Nunca dizer seguro; mostrar histórico e cota juntos ("não há registro em 2024, mas sua rua está na faixa de 2–4 m"). |
| 3 | LLM inventa números no relatório | Alta | Cruzamento por código; números inseridos e conferidos; texto revisado. |
| 4 | A pessoa nunca abriu o link | Alta | Link no alerta e no SMS 40199, QR em escolas e UBS; na cheia há 7 a 10 dias de aviso. |
| 5 | A banca acha que a IA é "só um texto" | Média-alta | Geração ao vivo na demo e relatório do gestor. |
| 6 | Cores do alerta diferentes das da Defesa Civil | Média | Usar a escala oficial; confirmar com a Defesa Civil. |
| 7 | A pessoa escolhe o alerta errado | Média | Lista curta com ícones; quando houver servidor, o app lê o alerta publicado. |
| 8 | Ponto de apoio lotado ou não oficial | Média | Chamar de "sugerido", mostrar 2 ou 3, com data. |
| 9 | Dados pessoais do KMZ aparecem | Baixa, mas grave na banca | Filtrar a descrição antes de usar. |

### Stress test pela tabela oficial do edital

| Critério | Peso | Pessimista | Provável | Otimista | Comentário |
|---|---|---|---|---|---|
| Solução para o problema | 20 | 10 | 13 | 16 | Cobre a disseminação de informação sem internet e o "antes" da cheia. Perde no vendaval e por não ter canal de ajuda. |
| Inovação ("algo diferente que exerce impacto") | 20 | 8 | 11 | 15 | Os 14% e os 64% são o diferencial; sem eles, parece app de informação. |
| Protótipo usual e testável | 15 | 7 | 13 | 14 | Mais simples, então mais completo. O critério fala em completude funcional. |
| Expansão para outras áreas e regiões | 15 | 6 | 9 | 12 | Depende de histórico por endereço em cada cidade. Os mapas de risco do Serviço Geológico do Brasil podem servir de base: confirmar cobertura. |
| Modelo de negócio | 10 | 4 | 6 | 8 | Custo muito baixo (arquivos estáticos). Falta quem paga; o relatório do gestor ajuda a vender para a prefeitura. |
| Pitch | 15 | 9 | 12 | 14 | A história é simples. Slides com mapa e imagens, não texto, como o edital recomenda. |
| Título | 4 | 2 | 3 | 4 | Falta o nome. |
| Mulher presente | 1 | ? | ? | ? | Confirmar. |
| **Total** | **100** | **46** | **67** | **83** | Versão anterior: cerca de 71. |

**Com o relatório do gestor:** Solução +1, Inovação +1, Expansão +1 e Negócio +1, cerca de **71**.

**Exigências obrigatórias:**
- **Requisitos funcionais com IA:** o relatório precisa aparecer como requisito ("RF03: gerar relatório de risco personalizado por tipo de alerta").
- **Uso de IA no desenvolvimento:** é uma entrega separada. Registrar no README como a IA foi usada para construir.
- **Software livre:** MapLibre, PMTiles do OpenStreetMap, Workbox, Dexie, Ollama com Qwen.
- **Wireframe e UX:** ainda faltam.

## 1. O produto em uma frase

**O alerta da Defesa Civil avisa; o app mostra a cada pessoa, mesmo sem internet, se ela está em risco onde está, o que fazer, para onde ir e como pedir ajuda. E a escola mais próxima nem sempre é a certa.**

O app responde três perguntas, nesta ordem: **estou em risco?**, **o que eu faço?** e **como peço ajuda?** (estrutura do PLANO-HACKAPEL). Ele não substitui a Defesa Civil: é o que a pessoa abre **depois** do alerta oficial.

## 2. O que entrou do PLANO-HACKAPEL e o que ficou para depois

O plano do grupo é bom, mas tem escopo para três equipes. O filtro foi a definição do C2: **informar a pessoa sobre a situação onde ela está e orientá-la para a melhor decisão, com ou sem internet**.

| Do PLANO-HACKAPEL | Decisão | Por quê |
|---|---|---|
| Três perguntas: estou em risco / o que faço / como peço ajuda | **Entra** | É o C2 dito melhor. |
| Princípios: fonte oficial manda; nunca dizer "você está seguro"; toda informação mostra a idade; sem cadastro; acessível para idosos | **Entra** | São cuidados, não telas. Custam quase nada e protegem o projeto na banca. |
| Graus ⬜ 🟨 🟧 pelo app e 🟥 **só pela Defesa Civil** | **Entra** | É o melhor argumento de segurança do plano: "somos aliados do protocolo, não um protocolo paralelo". |
| Botão de pedir ajuda com WhatsApp já preenchido (`wa.me`) e "Ligar 199" | **Entra** (volta ao C2) | É onde a IA tem função real, a ligação com a Coinpel e a dor das 2.000 mensagens em 4 h. |
| "Sua casa e a água de 2024" | **Entra, simplificado** | O kit já traz a lista de endereços alagados em 2024 (11.915) e a de áreas de risco de 07/05/2024 (33.923). É consulta por endereço, sem LIDAR. Sai o "a água chegou a X cm". |
| Mapa offline com abrigos, UBS, escolas, hospitais e "você está aqui" | **Entra** | É o núcleo do C2. |
| Arquitetura livre: MapLibre + PMTiles, Workbox + Dexie, Ollama + Qwen | **Entra** | Cumpre a exigência de software livre. |
| Distribuição por QR (escolas, UBS, conta do SANEP) e link no SMS 40199 | **Entra no pitch** | Responde ao risco de adoção. Confirmar com a Defesa Civil e o SANEP. |
| Uma tela para a Defesa Civil publicar o aviso | **Entra, mínima** | Só um formulário: texto, áreas e grau. Sem ele o item "o que está acontecendo agora" não existe. |
| Mancha por nível com LIDAR (de 10 em 10 cm) e "sua casa fica 0,3 m abaixo" | **Depois** | Arquivo de 1,1 GB, sem bibliotecas de geo instaladas, e o risco do datum (referência de altura). Sem LIDAR no MVP, **o risco técnico número 1 do plano some**. |
| Previsão do nível do São Gonçalo por IA (LightGBM) | **Depois** (ou bônus se a série histórica sair no primeiro bloco) | Depende de dados que não temos em mãos. É a IA mais inovadora, mas a mais arriscada. |
| Notificações Web Push | **Depois** | No iPhone só funcionam com o app na tela de início. O app lê o aviso ao abrir. |
| Check-in e última localização para a Defesa Civil | **Depois** | Exige servidor com dado pessoal, LGPD e painel. Foge do "informar". |
| Painel completo (cenário "e se", pedidos, pessoas, lotação de abrigos) | **Depois** | É outro produto: o do gestor. |
| Perguntas por RAG, voz (Piper, whisper), cadastro de pessoa vulnerável, Fila Justa | **Depois** | Cada um é uma funcionalidade nova. O botão "ouvir este aviso" pela voz do próprio navegador é barato e entra se sobrar tempo. |

## 3. O MVP

### Tela inicial (camada 1)

```
┌───────────────────────────────┐
│ Rua Exemplo, 123 · Navegantes ✎│
│ ┌───────────────────────────┐ │
│ │ 🟧 PREPARE-SE             │ │
│ │ Aviso da Defesa Civil para │ │
│ │ a sua área. Sua casa fica  │ │
│ │ na faixa de 0–2 m e estava │ │
│ │ na área alagada em 2024.   │ │
│ │ [ O que fazer agora → ]    │ │
│ └───────────────────────────┘ │
│ 📍 Ponto de apoio sugerido:    │
│ Escola X · 0,8 km ↗ (fora da   │
│ área de risco)  [ ver mapa ]   │
│ [ 🆘 PRECISO DE AJUDA ]        │
│ [ 📞 Telefones ]               │
│ Aviso atualizado há 12 min · 🔊│
└───────────────────────────────┘
```

### Como o grau é calculado (sem modelo de previsão)

- **Exposição do endereço** (fixa, do kit): faixa de cota (0–2 m, 2–4 m, acima); dentro ou fora do dique; se estava na área alagada de 2024; se estava na área de risco de 07/05/2024.
- **Perigo agora:** o aviso que a Defesa Civil publicou para aquela área. O app nunca sobe o grau sozinho.

| Grau | Quando | Quem aciona |
|---|---|---|
| ⬜ Sem alerta para o seu endereço agora | Sem aviso para a área | App |
| 🟨 Fique atento | Aviso para a cidade (ex.: vendaval) ou aviso para a área e endereço fora das faixas | App, a partir do aviso |
| 🟧 Prepare-se | Aviso para a área e endereço exposto | App, a partir do aviso |
| 🟥 Saia agora | Ordem de evacuação | **Só a Defesa Civil** |

Isso resolve o problema do dique (85% das casas abaixo de 4 m estão protegidas): sem aviso oficial, ninguém recebe laranja só por morar na cota.

### Para onde ir

Os dois ou três **pontos de apoio sugeridos** mais próximos **fora da cota de 4 m**, em linha reta com distância e direção. São chamados de "sugeridos", não de abrigo oficial, porque o kit não traz os abrigos. Quando a Defesa Civil publicar a lista oficial no aviso, ela substitui a sugestão.

### Onde está a IA (dois usos funcionais, ambos com Qwen local via Ollama)

1. **Pedido de ajuda em texto livre → campos.** A pessoa escreve ou dita ("caiu metade do telhado, minha mãe é acamada"). A IA preenche tipo, gravidade, pessoas, vulneráveis e endereço. A pessoa confere e toca em enviar, e o WhatsApp da Defesa Civil abre com a mensagem pronta, no formato combinado com a Coinpel. Sem internet: formulário de três toques, guardado no celular, e o botão "Ligar 199".
2. **Aviso do operador → instruções por situação.** O operador escreve o aviso uma vez ("nível previsto de 2,5 m, dique ok, vendaval à noite"). A IA propõe o texto para cada combinação de faixa de cota e ameaça, e o operador revisa antes de publicar. O texto do grau em si vem de **frases fixas**, nunca gerado na hora.

### Dados do kit usados (contagens conferidas)

| Dado | Uso | Quantidade |
|---|---|---|
| CNEFE/IBGE 2022 | Busca de endereço offline | 165.896 domicílios particulares |
| Cotas 0–2 m e 0–4 m (Decreto 7.072/2025) | Exposição e filtro dos pontos de apoio | 17 e 77 polígonos; 38.166 domicílios abaixo de 4 m |
| Residências em área alagada (2024) | "Sua casa estava na área alagada" | 11.915 endereços |
| Residências em área de risco (07/05/2024) | Exposição | 33.923 endereços |
| Escolas municipais, estaduais e particulares | Pontos de apoio | 37, 49 e 16 |
| UBS e hospitais | Mapa | 37 e 6 |

## 4. Correções ao PLANO-HACKAPEL

1. **Nível de 2024:** o plano diz 2,88 m. Essa foi a marca de 1941, igualada no começo da cheia. O pico foi de **cerca de 3,12 m em 27/05/2024** (uma fonte dá 3,06 m). Confirmar o valor oficial antes do pitch.
2. **"Pedido enviado sozinho quando a rede voltar":** não vale para o WhatsApp. Nenhum app pode enviar uma mensagem de WhatsApp sem a pessoa tocar em enviar. O app guarda o pedido e avisa quando houver sinal. Envio automático só para um servidor próprio, e só no Android (Background Sync).
3. **"37 + 16 + 49 escolas":** são municipais, particulares e estaduais, nessa ordem. O cálculo dos 64% usou só municipais e estaduais (86).
4. **Datum:** continua sendo o risco número 1 **se** o LIDAR entrar. No MVP ele não entra.

## 5. Stress test pela skill (hackathon-idea-evaluator)

### C2 final (o MVP acima)

| Dimensão | Nota | Justificativa |
|---|---|---|
| Inovação | 5/10 | Não achamos app que junte modo offline, grau por endereço a partir das listas oficiais de 2024 e ponto de apoio fora da cota. A tecnologia já existe (limite de 7 pela regra 1), e a estruturação de pedidos por IA é o que a Coinpel também faz. |
| Viabilidade | 7/10 | Todos os dados estão no kit e já foram lidos em Python. Sem LIDAR e sem série histórica, nenhuma dedução. Perde pontos pelo LLM local, que precisa de um notebook com memória, e pelo número da Coinpel, que ainda não está definido. |
| Escala | 8/10 | Arquivos estáticos mais um servidor pequeno. Qualquer cidade com Censo e áreas de risco consegue gerar o seu. |
| Impacto | 6/10 | 38 mil domicílios expostos e cerca de 100 mil moradores. Adoção: depende de a pessoa abrir o link antes de perder a internet. |
| Demo | 9/10 | Dado real, interativo, com o momento "uau": modo avião ligado, **um jurado escolhe o endereço** e o app mostra que a escola mais próxima alaga. Depois o operador publica um aviso e o celular muda de grau. |
| Encaixe no tema | 9/10 | Pergunta 3 do edital e a frase "a pessoa certa, na rua certa". |
| **Total** | **44/60** | |

**Veredito: construir.** Fica abaixo da meta de 48 da skill e sem nenhum alerta vermelho.

### PLANO-HACKAPEL completo, para comparação

| Dimensão | Nota | Justificativa |
|---|---|---|
| Inovação | 6/10 | A previsão de nível com mancha por endereço é mais nova, mas também fica limitada a 7. |
| Viabilidade | 3/10 | Série histórica que não está em mãos (−2), LIDAR de 1,1 GB com datum incerto, Web Push, servidor, painel com 6 telas, check-in, voz e RAG, tudo até 13/12 às 15h30. |
| Escala | 7/10 | Depende de LIDAR, que poucas cidades têm. |
| Impacto | 7/10 | O alcance é maior com o painel do gestor. |
| Demo | 6/10 | Valeria 9 se tudo funcionasse. Com previsão em modo simulação e pedidos sintéticos (−1 cada) e muitas partes que podem falhar, o esperado é 6. |
| Encaixe no tema | 10/10 | Cobre antes, durante e depois. |
| **Total** | **39/60** | **Alerta vermelho:** total abaixo de 40 e viabilidade abaixo de 5. |

**O plano completo tem teto mais alto, mas nota esperada menor. O C2 final ganha por ser construível.**

### Como chegar a 48 sem funcionalidade nova

- **+2 em Impacto:** uma frase da Defesa Civil dizendo que divulgaria o link no alerta e no SMS 40199.
- **+1 em Viabilidade:** o formato da mensagem acertado com a Coinpel e o número oficial (ou de teste) confirmado.
- **+1 em Inovação:** abrir o pitch com a comparação "escola mais próxima × ponto de apoio certo" (64%).
- **Bônus:** se a série histórica do nível sair no primeiro bloco, a previsão por IA entra como camada 3, rotulada. É o único item do plano que move a inovação de verdade.

## 6. Cenários de falha (stress test do produto)

| # | Cenário | O que acontece | Gravidade | Resposta |
|---|---|---|---|---|
| 1 | A pessoa nunca abriu o link | Sem internet, ela não tem o app | Alta | Link no alerta, no SMS 40199 e no WhatsApp da Defesa Civil; QR nas escolas e UBS dentro da cota e na conta do SANEP (confirmar); cheia com 7 a 10 dias de aviso. |
| 2 | Regra ingênua de "escola mais próxima" | 64% dos domicílios expostos seriam mandados para escola também abaixo de 4 m | Alta | Já resolvido: só pontos fora da cota. É o argumento do pitch. |
| 3 | Todo mundo vai para o mesmo ponto | Uma só escola receberia 8.418 domicílios | Média | Mostrar 2 ou 3 opções; a lista e a lotação oficiais vêm no aviso da Defesa Civil. Sem algoritmo de distribuição. |
| 4 | Alarmismo atrás do dique | 85% das casas abaixo de 4 m ficariam em laranja | Alta | Grau só sobe com aviso oficial para a área. |
| 5 | IA estrutura o pedido errado | Endereço ou gravidade trocados | Média | A pessoa confere os campos e o texto original vai junto na mensagem. |
| 6 | Sem dados móveis na hora do pedido | O WhatsApp não envia | Média | Pedido guardado com aviso na tela, "Ligar 199" (voz funciona sem dados) e SMS se a Defesa Civil tiver número que receba (confirmar). |
| 7 | iPhone apaga os dados após 7 dias sem uso | O mapa offline some | Média | Ensinar "adicionar à tela de início"; cerca de 75% dos celulares no Brasil são Android. |
| 8 | Informação envelhece ou o aviso é antigo | Ponto de apoio fechado, telefone errado | Média | "Atualizado há X" em tudo; telefones confirmados antes da demo. |
| 9 | O LLM falha ou demora na demo | Pedido não é estruturado | Média | Rodar no notebook mais forte do time; o formulário de três toques funciona sem IA. |
| 10 | Bateria acaba (sem luz por dias) | App inútil | Baixa | Modo escuro e leve; plano impresso (C4) no roteiro de evolução. |

## 7. Stress test pela tabela do edital (100 pontos)

Pesos de `BRAINSTORM.md` e da leitura do agente estrategista. Os dois batem, mas o Anexo II oficial não foi aberto: **confirmar com a organização**.

| Critério | Peso | C2 final (pessimista / provável / otimista) | PLANO completo (provável) | Comentário |
|---|---|---|---|---|
| Solução para o problema | 20 | 12 / 15 / 18 | 17 | Com o botão de ajuda de volta, o C2 cobre a pergunta 3 do edital e encosta na dor das 2.000 mensagens. |
| Inovação e criatividade | 20 | 8 / 12 / 15 | 14 | O número dos 64% sustenta a inovação do C2. |
| Protótipo testável | 15 | 5 / 12 / 14 | 6 | É aqui que o plano completo perde: provavelmente chega pela metade. |
| Expansão e comercialização | 15 | 7 / 10 / 12 | 10 | Qualquer cidade com Censo e áreas de risco. Venda por CPSI (contrato público para solução inovadora) e fundos de reconstrução: confirmar. |
| Pitch | 15 | 9 / 12 / 14 | 10 | O C2 cabe em 5 minutos; o roteiro do plano completo tem conteúdo demais. |
| Viabilidade e negócio | 10 | 4 / 7 / 8 | 7 | Custo baixo e hospedagem pela Coinpel como canal da Defesa Civil. |
| Título | 4 | 2 / 3 / 4 | 3 | Falta o nome. |
| Mulher na equipe | 1 | ? | ? | Confirmar composição. |
| **Total** | **100** | **47 / 71 / 85** | **~67** | |

**Exigências que eliminam:**
- **IA funcional:** coberta pelos dois usos da seção 3. É preciso mostrar ao vivo pelo menos o pedido em texto livre virando campos.
- **Software livre:** MapLibre, PMTiles do OpenStreetMap, Workbox, Dexie, FastAPI ou PocketBase, Ollama com Qwen (Apache-2.0). Nada de Google Maps, Mapbox ou Llama.
- **Repositório Git, wireframe e UX:** o repositório ainda está vazio.

## 8. Roteiro da demo (5 min)

1. **O problema (40 s):** 38 mil domicílios abaixo de 4 m; na noite de 6 de agosto, 2.000 mensagens em 4 horas, sem endereço; apps de desastre que ninguém instala e que caem no pico.
2. **A pessoa (2 min):** um jurado escolhe um endereço → modo avião → o app mostra a faixa de cota e que a casa estava na área alagada de 2024 → "a escola mais próxima alaga; vá para esta, a 0,8 km" → o operador publica um aviso (com rede) e o celular passa para 🟧 → a pessoa escreve o pedido do jeito dela, a IA preenche os campos e o WhatsApp abre pronto.
3. **A IA (40 s):** o pedido estruturado e o aviso transformado em instruções por faixa, com revisão humana.
4. **Por que é seguro (30 s):** vermelho só da Defesa Civil, nunca "você está seguro", tudo com data.
5. **Negócio e expansão (40 s):** software livre, arquivos estáticos, custo baixo, qualquer cidade com Censo e áreas de risco.

## 9. Divisão e blocos até 13/12 às 15h30

| Frente | Entrega |
|---|---|
| Dados | GeoJSON das cotas, pontos de apoio fora da cota, índice de endereços com as marcas de 2024 e de 07/05/2024 |
| App | PWA: busca de endereço, grau, mapa offline, pontos de apoio, telefones, pedido |
| Servidor e IA | Endpoint de aviso, formulário do operador, Ollama com Qwen para os dois usos |
| Pitch e design | Wireframe (exigido), slides, roteiro, nome, perguntas aos mentores |

| Bloco | Meta |
|---|---|
| Primeiras 4 h | Perguntas aos mentores; framework; wireframe; repositório criado |
| Até a metade | Dados prontos; app mostrando endereço, grau e mapa |
| Até 4 h antes | Modo offline, pedido com IA e WhatsApp, formulário de aviso |
| Últimas 4 h | Teste em celular real em modo avião; vídeo de reserva da demo; ensaio do pitch; README |

## 10. Perguntas para os mentores (primeiro bloco)

**Defesa Civil**
1. Divulgariam o link do app no alerta, no SMS 40199 e no WhatsApp?
2. Existe lista oficial de abrigos e pontos de apoio, com capacidade?
3. Os números de telefone locais estão certos?

**Coinpel**
1. Qual é o número do WhatsApp e o bot já está no ar?
2. Que campos tem o formulário? O bot entende uma mensagem em formato fixo?
3. Existe API ou formulário web que aceite campos preenchidos pelo link?

## 11. Decisões abertas

1. Nome. Sugestões: "Ponto Seguro", "Pelotas Pronta". "Cota Certa" fica estreito com vendaval no escopo.
2. React ou Svelte? FastAPI (Python, já usado nos dados) ou PocketBase?
3. A previsão por IA entra como bônus? Depende de a série histórica sair no primeiro bloco.

## Fontes

- [Defesa Civil Alerta (Anatel)](https://www.gov.br/anatel/pt-br/dados/utilidade-publica/alertas-de-desastres/defesa-civil-alerta)
- [São Gonçalo atinge 3,12 m (ICL Notícias)](https://iclnoticias.com.br/pelotas-canal-sao-goncalo-atinge-312-metros/)
- [São Gonçalo sobe e novas áreas são alagadas (Correio da Manhã)](https://www.correiodamanha.com.br/nacional/sul/2024/05/135060-nivel-do-sao-goncalo-sobe-e-novas-areas-sao-alagadas.html)
- [Nível do São Gonçalo pode superar 3 m (Jornal do Comércio)](https://www.jornaldocomercio.com/jornal-cidades/2024/05/1154431-nivel-do-canal-sao-goncalo-em-pelotas-pode-superar-3-metros.html)
- [Web Push em apps da tela de início no iOS (WebKit)](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
- [Limitações de PWA no iOS (firt.dev)](https://firt.dev/notes/pwa-ios/)
- [StatCounter: sistemas móveis no Brasil](https://gs.statcounter.com/os-market-share/mobile/brazil)
- Demais fontes no `PLANO-HACKAPEL.md` do grupo.
