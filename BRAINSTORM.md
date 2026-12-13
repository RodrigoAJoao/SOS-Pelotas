# Brainstorm HackaPel 2026: Pelotas Resiliente

12/12/2026

## Resumo

Recomendação: uma plataforma única que liga cada endereço de Pelotas à sua cota, ao abrigo e à UBS de referência, e usa essa base nos dois momentos que a Defesa Civil pediu, o antes e o depois.

- **Antes (Como podemos 2):** um simulador de cheia por nível do Canal São Gonçalo diz quantos domicílios, quais ruas, UBS e escolas ficam abaixo da água e qual escola fora de risco recebe cada área. A enchente dá de 7 a 10 dias de aviso.
- **Depois (Como podemos 1 e 3):** cada pedido de ajuda vira um protocolo numa **fila justa e pública**, com critérios de prioridade abertos e rastreio da entrega, como um pedido de loja online. Funciona offline e por canais simples.
- **IA:** lê e classifica os pedidos, acha duplicados, localiza o endereço na base do IBGE e escreve avisos em linguagem simples.

A frase do pitch: a enchente avisa com 7 dias e o vendaval com poucas horas, mas nos dois casos o que sobra é o mesmo problema: saber quem foi atingido e atender com justiça.

Abaixo estão 17 ideias, divididas pelas três perguntas, cada uma com prós e contras, e depois a matriz que levou a essa recomendação.

## O problema

Pelotas tem dois tipos de evento com dinâmicas opostas: a cheia avisa com dias, o vendaval chega em horas e quase sempre à noite. A Defesa Civil pediu foco no **antes** e no **depois**, porque durante um tornado ou microexplosão "o recurso tecnológico mais poderoso é um banheiro".

### O que a Defesa Civil contou (áudios)

- **6/ago/2026:** uma linha de instabilidade chegou às 19h30, quando o ciclone era esperado à meia-noite. Cortou a cidade da Gotuzzo ao Barro Duro numa faixa de 500 m. Foram 1.000 ocorrências e a sede da Defesa Civil ficou sem luz.
- **WhatsApp foi o canal mais rápido:** cerca de 2.000 mensagens em 4 horas, com muitos pedidos repetidos. A Coinpel já trabalha numa solução para essa triagem.
- **Logística pesada:** cada casa destelhada precisa de 15 telhas de 30 kg, ou 450 kg por endereço, vezes 1.000 atendimentos, com chuva prevista para dali a dias.
- **Justiça na fila:** a pessoa não comprou, está recebendo. A entrega tem de ir para quem precisa, com drone para ver a área e Cadastro Único para priorizar os mais vulneráveis. As pessoas querem saber que estão na lista e que ninguém passou na frente.
- **Vulneráveis invisíveis:** quem depende de concentrador de oxigênio tem um cilindro de reserva de 12 horas. Em setembro, 4 estações de tratamento de água ficaram sem energia e os hospitais receberam água de caminhão-pipa vindo de Rio Grande.
- **Pedido explícito:** criar "uma série de backups", ou seja, saber que estrutura assume quando outra cai.
- **NUPDECs:** são 5 núcleos comunitários, que nascem do trauma de um evento.

### O que os slides e o kit de dados mostram

- **Maio/2024:** o Canal São Gonçalo chegou a 3,13 m, acima dos 2,88 m de 1941. Cerca de 100 mil moradores vivem em área de risco.
- **Janela de aviso:** a cheia leva de 7 a 10 dias para chegar a Pelotas pela Lagoa dos Patos. A pergunta é como usar esses dias para avisar a pessoa certa, na rua certa.
- **Exposição:** 38.166 domicílios (23% da cidade) estão abaixo de 4 m, e 85% deles dependem do dique. Em 2024 alagaram 10.680 domicílios.
- **Serviços expostos:** 7 UBS e 6 escolas municipais estão abaixo de 4 m.
- **A água não veio só da lagoa:** ela também voltou pelo esgoto e entrou pelos banhados atrás das casas. Muitos alagamentos não aparecem em drone nem satélite, e quem os viu foi o morador, com a foto no celular.
- **Retorno do investimento:** a ANA estima de R$ 18 a R$ 41 em perdas evitadas para cada R$ 1 investido em previsão no RS, e recomenda alerta com geolocalização.
- **O que o kit tem:** áreas alagadas em 2024, cotas de 0 a 2 m e de 2 a 4 m (dentro e fora do dique), 107 microrregiões, UBS, escolas, hospitais, 191.829 endereços do Censo 2022 com coordenadas e um modelo de terreno LIDAR de 50 cm.
- **O mapa do link** junta as mesmas camadas, mais as **49 escolas estaduais** (que faltavam no kit) e o **mapa de risco de 07/05/2024**, com polígonos de Alerta e Evacuação Imediata.

### Os três "Como podemos"

1. ...ampliar a rastreabilidade e a transparência dos recursos públicos e das doações destinados à recuperação?
2. ...usar dados históricos e meteorológicos para antecipar eventos e reduzir danos?
3. ...melhorar a organização e a disseminação de informações durante e depois dos eventos, inclusive sem energia ou internet?

## Como a banca pontua

55 dos 100 pontos vêm de resolver o problema certo de um jeito novo e mostrar funcionando. Por isso a ideia tem de ser estreita o bastante para virar demo em 36 horas.

| Critério | Peso | O que isso pede da nossa ideia |
| --- | --- | --- |
| Solução para o problema proposto | 20 | Atacar uma dor que a Defesa Civil citou com número: a fila das telhas, as 2.000 mensagens, a janela de 7 a 10 dias |
| Inovação e criatividade | 20 | Não ser só "mais um painel". Mostrar o que ninguém faz hoje em Pelotas |
| Protótipo testável e funcional | 15 | Uma demo ao vivo com os dados reais do kit, não só slides |
| Potencial de expansão e comercialização | 15 | Servir para outras cidades com cheia ou vendaval (zona sul do RS, Vale do Taquari) |
| Pitch no tempo e com o conteúdo pedido | 15 | 5 minutos: necessidade, como resolve, o que é novo |
| Viabilidade e modelo de negócio | 10 | Quem paga, quanto custa manter, por que a prefeitura adotaria |
| Título coerente | 4 | Nome que diga o que faz |
| Mulher na equipe | 1 | Confirmar na composição |

Exigências que eliminam ideias: **software livre** (nada de Google Maps, WhatsApp Business pago ou bibliotecas pagas), **IA nos requisitos funcionais**, repositório Git, wireframe e UX. Os desempates são relevância, usabilidade, completude e redes sociais.

## Como podemos 1: transparência dos recursos e doações

A ideia mais forte aqui é a T1, a fila justa, porque nasce de uma dor que o diretor contou em detalhe (as telhas e o senso de justiça) e é o ponto onde transparência e logística se encontram.

### T1. Fila Justa: protocolo, prioridade pública e rastreio da entrega

Cada pedido de ajuda (telha, lona, cesta, colchão) vira um protocolo. A posição na fila segue critérios públicos: dano, vulnerabilidade e ordem de chegada. A pessoa consulta pelo número, por SMS ou num ponto físico e acompanha o status: recebido, vistoriado, na rota, entregue. Cada entrega fecha com foto, localização e confirmação de quem recebeu. Um painel aberto mostra os totais por microrregião, sem nomes.

- **Prós:** responde à frase do diretor sobre entregar "como uma entrega do Mercado Livre" e garantir que ninguém passe na frente. Junta transparência (CP1) e informação depois do evento (CP3). A IA tem papel real: classificar, deduplicar, localizar e sugerir rotas. A demo funciona com dados sintéticos sobre os endereços reais do IBGE.
- **Contras:** exige dado pessoal e um flag de vulnerabilidade, então o desenho tem de seguir a LGPD (ver Riscos). Depende de a Defesa Civil operar o sistema. A triagem de mensagens se sobrepõe ao trabalho da Coinpel, então temos de nos posicionar como a camada seguinte, a da fila e da entrega, e não como mais um leitor de WhatsApp.

### T2. Para onde foi o dinheiro: painel de recursos por evento

O painel mostra entradas (repasses federais e estaduais, PIX de doação, doações físicas) e saídas (contratos, compras, entregas) de cada evento, ligadas ao mapa por microrregião. A IA lê notas fiscais e o Diário Oficial e responde perguntas como "quanto foi gasto no Simões Lopes?".

- **Prós:** é a leitura literal da CP1 e é fácil de demonstrar. Gestores e imprensa entendem na hora.
- **Contras:** o kit não traz nenhum dado financeiro, então tudo seria simulado. Já existem o Portal da Transparência e os painéis do Plano Rio Grande, o que reduz a inovação. Sozinho, não reduz dano nenhum.

### T3. Doação rastreada: do doador ao abrigo

Cada lote doado ganha um QR. O lote faz check-in no centro de distribuição e no abrigo, e o doador recebe "sua doação chegou ao abrigo X". Os abrigos publicam o que falta, e o sistema casa oferta com necessidade para evitar sobra de roupa e falta de água.

- **Prós:** a dor é conhecida desde 2024 (doações erradas, depósitos lotados). Engaja a população e dá confiança ao doador privado, que a CP1 cita.
- **Contras:** etiquetar no meio do caos é difícil. Depende de ONGs e voluntários aderirem. Não usa quase nada do kit de dados.

### T4. Registro imutável dos atos (blockchain ou log assinado)

Cada entrada da fila, cada entrega e cada gasto vira um registro que não pode ser apagado nem alterado sem deixar rastro.

- **Prós:** a palavra chama atenção da banca e dá auditabilidade real.
- **Contras:** blockchain pública é exagero: tem custo, complexidade e cheira a buzzword para uma banca de govtech. O mesmo efeito sai de um log append-only com hash encadeado publicado como dado aberto. **Melhor como recurso da T1 do que como produto.**

### T5. Vistoria cidadã: fotos de antes e depois

O morador ou o NUPDEC fotografa o dano e depois a obra ou a entrega concluída, com localização. A IA compara as fotos e marca suspeitas de duplicidade ou fraude.

- **Prós:** é controle social de verdade e usa os NUPDECs. Captura o dano que drone e satélite não veem, o que os relatos de campo do kit apontam.
- **Contras:** exige moderação e adesão. A detecção de fraude por foto é imprecisa. Funciona melhor como etapa de vistoria dentro da T1.

## Como podemos 2: antecipar com dados históricos e meteorologia

A ideia mais forte aqui é a A1, o simulador de cheia por nível, porque usa quase todo o kit e responde à pergunta do próprio slide: "saber antes quem será atingido". Prever tornado por bairro não é cientificamente viável, e o diretor disse isso com todas as letras.

### A1. Quem será atingido: simulador de cheia por nível

O operador informa o nível previsto do São Gonçalo (por exemplo 2,5 m, 3,0 m ou 3,5 m) e marca se considera falha do dique. O mapa mostra, com o terreno LIDAR e os endereços do IBGE, quantos domicílios ficam abaixo da água, em quais ruas e microrregiões, e quais UBS e escolas. Para cada área, o sistema indica a escola fora de risco mais próxima como abrigo e calcula se as vagas dão conta. O nível previsto pode vir do boletim do gêmeo digital da FURG, que já prevê o nível em Pelotas.

- **Prós:** usa o kit inteiro (terreno, endereços, cotas dentro e fora do dique, equipamentos e as 49 escolas estaduais do mapa). Aproveita a janela de 7 a 10 dias. A demo é muito visual: um controle deslizante de nível e o mapa enchendo. Responde a duas perguntas que os slides deixaram prontas, a do abrigo mais próximo e a das casas que dependem só do dique.
- **Contras:** é um modelo de "banheira" que ignora vento, drenagem e retorno pelo esgoto, e o próprio kit avisa que as cotas não simulam cheia. O terreno é de 2015 e o arquivo tem 1,1 GB, então tem de ser reamostrado. Não serve para vendaval. A FURG já faz a modelagem; nosso diferencial é traduzir o nível em "quem, onde e para onde ir", não refazer o modelo.

### A2. Alerta por rua com o que fazer

O morador se cadastra pelo endereço num bot do Telegram ou num app web. Quando o nível previsto atinge a sua cota, recebe um aviso com a altura esperada da água na rua, o abrigo, a rota a pé e o que levar. A IA escreve em linguagem simples e gera áudio para quem lê com dificuldade.

- **Prós:** é o "pessoa certa, rua certa" do slide. A ANA aponta falha na comunicação de risco em 2024, quando só 11,2% da população estava cadastrada nos alertas.
- **Contras:** o Defesa Civil Alerta (Cell Broadcast, sem cadastro) e o SMS 40199 já existem, e competir com o alerta oficial seria um erro. A saída é complementar: a IA monta o rascunho do polígono e do texto para o agente revisar e publicar no canal oficial (IDAP). A adesão a cadastro é historicamente baixa. A API do WhatsApp é paga e proprietária.

### A3. Mapa de eletrodependentes e acamados

O cadastro é voluntário e feito com consentimento, pelos agentes comunitários das UBS, que já visitam as casas. Entram quem usa concentrador de oxigênio, acamados e idosos que moram sozinhos. Antes do evento, o mapa vira uma lista de visita ou remoção preventiva. Depois, cruzado com a área sem luz, vira a lista de prioridade para a concessionária e para os geradores.

- **Prós:** é a história mais forte para o pitch: o cilindro que dura 12 horas. É lacuna real, porque o cadastro da ANEEL só cobre desligamento programado, não queda por temporal. Serve para cheia e para vendaval. Salva vidas, não só patrimônio.
- **Contras:** são dados de saúde, sensíveis pela LGPD. A base legal existe (proteção da vida e política pública), mas pede finalidade restrita e controle de acesso. O kit não tem esse dado, então a demo será sintética. Depende da Secretaria de Saúde.

### A4. Pré-posicionamento para vendaval

Antes de um evento previsto, o sistema combina a previsão de rajadas (Open-Meteo, INMET), o histórico de ocorrências de 2026 e o tipo de construção para estimar quantas telhas, lonas e equipes posicionar e em quais bairros.

- **Prós:** ataca o evento mais frequente de 2026, com três eventos extremos de agosto até agora. Transforma os "kitzinhos prontos" em números.
- **Contras:** o kit não traz o histórico de ocorrências, que teria de ser pedido à Defesa Civil. A previsão de onde um tornado vai passar é fraca, e prometer isso tira credibilidade. O radar de Pelotas ainda não está operando.

### A5. Painel de gatilhos e protocolos

O painel junta as estações do ClimaRS, a ANA e o Open-Meteo. Para cada gatilho (nível X no São Gonçalo, rajada Y prevista), abre o checklist do protocolo: quem acionar, qual kit e qual comunicado.

- **Prós:** a ANA recomenda protocolos de evacuação ligados a cotas. Dá à Defesa Civil o "centro de decisão" de que o secretário falou.
- **Contras:** o ClimaRS não tem API aberta confirmada e há relatos de estações sem dados, então a integração pode falhar no meio do hackathon. O estado já tem um painel parecido.

### A6. Mapa de backups dos serviços essenciais

Para cada UBS, escola ou ponto de serviço exposto, o sistema indica qual unidade fora de risco assume o atendimento, a que distância e com que capacidade. É o plano de contingência em forma de grafo.

- **Prós:** é literalmente o "construir uma série de backups" do diretor e uma das perguntas prontas dos slides. Os dados estão no kit.
- **Contras:** sozinho é mais análise do que produto. Faltam estações de tratamento de água, creches e abrigos oficiais. Funciona melhor como camada do A1.

## Como podemos 3: informação durante e depois, sem luz e sem internet

A ideia mais forte aqui é a C1, a triagem inteligente das mensagens, porque a dor tem número (2.000 mensagens em 4 horas, segundo o diretor) e a IA faz o trabalho pesado. Para o "sem luz e sem internet", a combinação barata é C2 + C3: um app que funciona offline e um ponto físico de informação.

### C1. Triagem inteligente dos pedidos de ajuda

As mensagens chegam por qualquer canal: Telegram, SMS, formulário, ligação transcrita ou registro offline. A IA classifica cada uma por tipo (destelhamento, árvore caída, fio no chão, ferido, eletrodependente), extrai o endereço e o localiza na base de 191 mil endereços do IBGE. Também junta as mensagens repetidas sobre o mesmo caso e entrega um mapa de calor e uma fila priorizada.

- **Prós:** é a dor número 1 da noite de 6 de agosto. A IA é o centro do produto, não um enfeite. Dá para demonstrar ao vivo com centenas de mensagens sintéticas. Alimenta direto a fila justa (T1).
- **Contras:** a Coinpel já trabalha nisso, segundo o diretor, embora não tenhamos achado notícia pública da solução. Temos de nos posicionar como módulo aberto de localização e deduplicação que alimenta a fila, e confirmar com os mentores da Coinpel no começo. A API do WhatsApp é paga e o Evolution API viola os termos do WhatsApp, então a demo usa Telegram e SMS simulado.

### C2. App offline-first (PWA)

É um site instalável que, antes do evento, baixa o mapa da região, os abrigos, as instruções e o "plano da minha casa". Funciona sem internet. O pedido de ajuda é gravado no aparelho e enviado sozinho quando a rede volta, por dados ou por SMS.

- **Prós:** é demonstrável no laptop com o modo avião ligado. Não depende de loja de aplicativos. Usa só ferramentas livres (Workbox, IndexedDB, mapa PMTiles local).
- **Contras:** só serve para quem instalou antes. A bateria do celular acaba em um ou dois dias sem luz. O envio em segundo plano é limitado no iPhone.

### C3. Ponto de Resiliência: o NUPDEC como nó físico

Escolas, UBS, igrejas e sedes de NUPDEC fora da cota viram pontos de informação com bateria ou placa solar. Cada ponto tem mural impresso, QR, um rádio LoRa (Meshtastic) que repassa pedidos à Defesa Civil sem internet e tomada para carregar celular.

- **Prós:** funciona com infraestrutura zero. Cada nó custa poucas centenas de reais e alcança de 1 a 4 km. Dá papel concreto aos NUPDECs, que uma nota técnica do MPRS e do TCE de 2026 recomenda estruturar. É o item mais inovador para a banca.
- **Contras:** é preciso hardware, e no hackathon podemos ter de simular. Exige manutenção e alguém que opere o ponto. Em 2024 os repetidores de rádio amador também caíram por falta de bateria.

### C4. Plano da minha casa, impresso

Antes do evento, o sistema gera para cada endereço um cartão ou folha A4 com a cota da casa, o abrigo mais próximo, a rota a pé, os telefones e o que levar. A distribuição é por escolas, UBS e NUPDEC, para ficar na geladeira. A IA escreve em linguagem simples.

- **Prós:** funciona com zero energia e custa centavos. Inclui idosos e quem não tem smartphone. Sai direto da base do A1.
- **Contras:** parece pouco "tecnológico" para a banca se vier sozinho. Desatualiza e depende de impressão e distribuição. Funciona melhor como saída do A1.

### C5. Boletim de áudio para rádio e carro de som

A IA gera, a partir dos dados oficiais, um boletim curto por bairro, em texto e em áudio sintetizado. Ele vai para as rádios AM e FM (que funcionam a pilha), para os carros de som e para os pontos físicos.

- **Prós:** rádio a pilha funciona sem luz e alcança ribeirinhos e a Colônia Z3. O custo é baixo.
- **Contras:** depende de parceria com as rádios e é comunicação de mão única. A banca pode ver como pouco inovador.

### C6. SMS como canal de reserva

Celulares simples funcionam em rede 2G, que aguentou melhor que a internet em 2024. Um número de SMS recebe pedidos ("AJUDA telhado Rua X 123") e responde consultas ("FILA 4521").

- **Prós:** alcança qualquer celular. Combina com C1 e T1.
- **Contras:** o gateway de SMS tem custo por mensagem. Depois de algumas horas sem luz, as próprias antenas das operadoras desligam.

## Matriz de avaliação

Três ideias ficam no quadrante de alto impacto e protótipo viável: T1 (fila justa), C1 (triagem com IA) e A1 (simulador de cheia). A3 (eletrodependentes) e C3 (ponto LoRa) têm impacto alto, mas dependem de dados ou hardware que não temos no evento.

![17 ideias · impacto × viabilidade em 36 horas](brainstorm-img/matriz-impacto-viabilidade.png)

Impacto é a média de solução, inovação e expansão. Viabilidade é a média de protótipo em 36 horas e uso do kit. As notas são julgamento desta análise e servem para a equipe discutir e mudar.

| Ideia | Solução | Inovação | Expansão | Protótipo em 36 h | Uso do kit |
| --- | --- | --- | --- | --- | --- |
| T1 Fila Justa | 5 | 5 | 5 | 4 | 3 |
| A3 Eletrodependentes | 5 | 5 | 5 | 4 | 2 |
| C1 Triagem com IA | 5 | 4 | 5 | 4 | 3 |
| C3 Ponto LoRa / NUPDEC | 4 | 5 | 4 | 2 | 2 |
| A1 Simulador de cheia | 5 | 3 | 4 | 5 | 5 |
| C2 App offline | 4 | 3 | 4 | 4 | 2 |
| A6 Backups de serviços | 4 | 3 | 3 | 5 | 5 |
| T3 Doação rastreada | 3 | 3 | 4 | 3 | 1 |
| A4 Vendaval | 3 | 4 | 3 | 2 | 1 |
| T5 Vistoria cidadã | 3 | 3 | 3 | 3 | 2 |
| A2 Alerta por rua | 4 | 2 | 3 | 4 | 4 |
| C4 Plano impresso | 3 | 3 | 3 | 5 | 5 |
| T2 Painel do dinheiro | 3 | 2 | 3 | 4 | 1 |
| A5 Painel de gatilhos | 3 | 2 | 3 | 2 | 2 |
| C5 Boletim de rádio | 3 | 2 | 3 | 4 | 2 |
| T4 Blockchain | 2 | 3 | 2 | 2 | 1 |
| C6 SMS de reserva | 3 | 2 | 2 | 3 | 1 |

## Conceito recomendado

O conceito junta as três ideias do quadrante "fazer agora" (A1, C1 e T1) sobre uma base comum de endereços. Com isso, o mesmo produto responde às três perguntas e ainda cabe numa demo de dois fluxos.

![Conceito recomendado · antes e depois sobre a mesma base](brainstorm-img/fluxo-conceito-recomendado.png)

A base se calcula uma vez a partir do kit e alimenta os dois fluxos: no antes, diz quem a água vai alcançar; no depois, localiza e prioriza cada pedido.

### O que entra no protótipo e o que fica para o roadmap

| No protótipo (36 h) | No pitch, como roadmap |
| --- | --- |
| Base de endereços × cotas × microrregiões × escolas e UBS | A3 Eletrodependentes, com as UBS e a concessionária |
| A1 Simulador com controle de nível e opção de falha do dique | C3 Pontos de Resiliência com LoRa nos NUPDECs |
| C1 Triagem com IA sobre 300 a 500 pedidos sintéticos | A6 Backups de serviços essenciais |
| T1 Fila com critérios visíveis, protocolo e status da entrega | T3 Rastreio de doações físicas por QR |
| C2 Consulta do protocolo offline e C4 plano da casa em PDF | T4 Log assinado e dados abertos da fila |

### Nomes possíveis

- **Cota Certa:** fala do antes e da rua certa.
- **Fila Justa:** fala do depois e do senso de justiça.
- **Pelotas Pronta:** cobre os dois, mas diz menos.

O critério "título coerente" vale 4 pontos. Um nome com subtítulo resolve: "Cota Certa: quem será atingido, quem será atendido".

### Alternativas ao conceito

São quatro caminhos. O recomendado e o "só o depois" ficam praticamente empatados na estimativa; o que decide entre eles é se a equipe quer usar o kit de cheia que a organização preparou.

| Conceito | Solução (20) | Inovação (20) | Protótipo (15) | Expansão (15) | Negócio (10) | Total (80) |
| --- | --- | --- | --- | --- | --- | --- |
| **Recomendado: antes + depois** | 18 | 15 | 12 | 13 | 8 | 66 |
| B. Só o depois: Fila Justa | 15 | 16 | 14 | 13 | 8 | 66 |
| C. Ninguém esquecido | 16 | 18 | 9 | 12 | 7 | 62 |
| D. Só o antes: Cota Certa | 15 | 10 | 14 | 12 | 7 | 58 |

A estimativa é julgamento desta análise e deixa de fora o pitch (15) e o título (4), que dependem da execução e não do conceito.

#### Recomendado: antes + depois (A1 + C1 + T1)

- **Demo:** o controle de nível enche o mapa; depois chegam 300 pedidos, a IA organiza e a fila se monta; por fim, a moradora consulta o protocolo em modo avião.
- **Prós:** responde às três perguntas, usa o kit inteiro e tem IA no centro. A base comum mostra arquitetura pensada, não três apps colados.
- **Contras:** o escopo é o maior dos quatro. Se o corte do sábado às 15h não for respeitado, os dois fluxos ficam pela metade.
- **Escolha se:** a equipe tem pelo menos uma pessoa forte em dados e geo e outra em backend e IA.

#### B. Só o depois: Fila Justa (C1 + T1 + C2 + T5)

- **Demo:** às 19h30 passa um vendaval. Chegam 500 mensagens; a IA classifica, localiza e junta os repetidos. A fila se monta com critérios visíveis, o caminhão sai com a rota e cada entrega fecha com foto. A moradora acompanha tudo pelo protocolo e o painel público mostra as entregas por bairro.
- **Prós:** foco total na dor mais recente e mais detalhada pelo diretor: telhas, justiça, mensagens. Com escopo menor, o protótipo sai mais polido. A transparência (pergunta 1) fica muito forte.
- **Contras:** praticamente não usa o kit de cheia, que a organização montou com cuidado (cotas, terreno, mapa de risco). Não responde à pergunta 2 e encosta no trabalho que a Coinpel já faz com o WhatsApp.
- **Escolha se:** o mentor da Coinpel disser que a triagem deles não cobre a fila e a entrega, ou se a equipe for pequena.

#### C. Ninguém esquecido (A3 + A6 + C3)

- **Demo:** começa com a história do cilindro de oxigênio que dura 12 horas. O mapa mostra os eletrodependentes cadastrados pelas UBS. Cai a luz numa região e o sistema gera a lista de quem atender primeiro, que vai para a concessionária. A UBS alagada passa o atendimento para a unidade de backup, e um nó LoRa (real ou simulado) recebe pedidos sem internet.
- **Prós:** é a história mais emocionante para a banca e o conceito mais inovador. É uma lacuna real, porque o cadastro da ANEEL só cobre desligamento programado. Abre um cliente pagante, a concessionária.
- **Contras:** todos os dados de pessoas são sintéticos. A LGPD é pesada (dados de saúde). Depende de hardware que talvez não tenhamos e da Secretaria de Saúde. A pergunta 1, de transparência, fica quase de fora.
- **Escolha se:** alguém da equipe tiver placas LoRa ou ESP32 em mãos e a equipe quiser apostar em inovação acima de completude.

#### D. Só o antes: Cota Certa (A1 + A2 + A6 + C4)

- **Demo:** com o boletim de "3,0 m em 5 dias", o mapa enche. O sistema lista as casas por rua, aponta a escola-abrigo de cada área e verifica se há vagas. Indica qual UBS assume o atendimento de cada unidade alagada e imprime o plano de uma casa e o rascunho do alerta.
- **Prós:** é o mais viável, porque tudo está no kit, e responde à pergunta-desafio dos slides ("saber antes quem será atingido"). O risco técnico é baixo.
- **Contras:** é o menos inovador: a FURG já modela a cheia, e o resultado parece um SIG bem feito. Não serve para vendaval, o evento mais frequente de 2026. A IA fica periférica, só escrevendo textos.
- **Escolha se:** a equipe for mais forte em dados do que em desenvolvimento web, ou quiser a demo mais segura possível.

## Stack livre e IA

Tudo abaixo é software livre e roda sem pagar licença. O ponto que mais elimina equipes é usar, sem perceber, uma peça proprietária: Google Maps, Mapbox GL v2 ou superior, WhatsApp Cloud API, ou API paga de modelo de IA.

| Camada | Escolha | Por quê | Cuidado |
| --- | --- | --- | --- |
| Mapa | MapLibre GL JS + OpenFreeMap; PMTiles local para offline | Livres, sem chave nem cadastro | Mapbox GL v2+ e Google Maps não são livres. O OpenFreeMap não tem SLA, então o PMTiles local é o plano B |
| Backend | FastAPI + SQLite/SpatiaLite, ou PocketBase | Sobe em minutos, com autenticação e tempo real no PocketBase | Supabase self-hosted é pesado demais para 36 h |
| Dados geo | GeoPandas + DuckDB spatial + rasterio, com pré-processamento para GeoJSON e PMTiles | Cruza os 191 mil endereços com os polígonos em segundos | Reamostrar o terreno de 50 cm para 2 a 5 m e recortar |
| IA de texto | Ollama com Qwen (Apache-2.0) | Pesos abertos e roda local, inclusive sem internet | Llama não é open source pela OSI. APIs da OpenAI, Anthropic e Google são pagas e proprietárias |
| IA de áudio | faster-whisper (transcrição) + Piper (voz sintetizada) | Livres e funcionam offline | Confirmar a qualidade da voz em português |
| App offline | PWA com Workbox + Dexie (IndexedDB) | Funciona em modo avião e sem loja de aplicativos | Envio em segundo plano limitado no iPhone |
| Canal de mensagem | Bot do Telegram (API gratuita) + SMS simulado | Sem custo e sem risco de banimento | WhatsApp só como conector opcional futuro, pela API oficial e paga |

### Onde a IA entra (requisitos funcionais)

1. **Classificar** cada pedido de ajuda por tipo e urgência.
2. **Extrair o endereço** de texto livre ("perto do mercado da Bento") e casar com a base do IBGE.
3. **Deduplicar**: juntar mensagens diferentes sobre o mesmo caso.
4. **Escrever avisos** em linguagem simples por rua e gerar áudio para rádio e para quem lê com dificuldade.
5. **Rascunhar o alerta oficial** (polígono + texto) para o agente revisar e publicar no IDAP. A IA sugere e a pessoa decide.
6. **Responder perguntas** sobre a fila e os gastos em linguagem natural ("quantas casas do Simões Lopes já receberam telha?").

### O que reaproveitar em vez de construir

- **SOS RS** (código aberto, de 2024): modelo de abrigos e necessidades mantidos por voluntários. Pode virar fork.
- **KoboToolbox:** levantamento de danos casa a casa, offline, com API.
- **OpenG2P:** referência de regra de elegibilidade explícita e ranking para a fila.
- **Boletins da FURG** (gêmeo digital da Lagoa dos Patos): fonte do nível previsto para o simulador.
- **Open-Meteo** (dados CC BY 4.0, servidor AGPL): previsão e histórico desde 1940. **ANA HidroWeb:** série histórica da régua do São Gonçalo.

## Modelo de negócio e expansão

O modelo mais coerente com a exigência de software livre é código aberto com implantação, hospedagem, suporte e capacitação pagos. Quem vende para Defesa Civil no RS hoje se sustenta com contratos de serviço, não com venda de licença: é o caso da Catavento e da Arvut, contratadas por licitação em Porto Alegre para monitoramento 24/7.

| Modelo | Quem paga | Prós | Contras |
| --- | --- | --- | --- |
| Código aberto + implantação e suporte | Prefeitura | Casa com o edital, sem trava de fornecedor, confiança do setor público | Receita depende de contratos, com ciclo de venda longo |
| Assinatura anual hospedada (SaaS), preço por porte do município | Prefeitura ou consórcio | Receita recorrente e escala regional (Azonasul, Crepdec 4 com 27 municípios) | Exige licitação ou CPSI. Concorre com ferramentas federais gratuitas (IDAP, Defesa Civil Alerta) |
| B2B2G com concessionárias | CEEE Equatorial, SANEP | O módulo de eletrodependentes e de prioridade de religação tem valor direto para elas | Negociação com grandes empresas e acordo formal de dados |
| Camada de risco para seguro e agro | Seguradoras, cooperativas (arroz, pêssego) | Mercado privado com dinheiro | Foge do foco público e pode desviar a equipe |

### Como a prefeitura contrataria

- **Marco Legal das Startups (LC 182/2021):** o Contrato Público de Solução Inovadora (CPSI) vai até cerca de R$ 1,6 milhão por 12 + 12 meses, e depois permite fornecimento sem nova licitação. Montes Claros (MG) já usou o modelo. Valores atualizados a confirmar.
- **Dispensa emergencial não serve de base:** vale 1 ano, sem prorrogação.

### De onde pode vir o dinheiro

- **Plano Rio Grande / FUNRIGS:** programa Rotas de Resiliência, até R$ 2,5 milhões por município.
- **BNDES Cidades Resilientes** e Fundo Clima.
- **Ministério das Cidades:** editais de adaptação climática.
- **FAPERGS:** R$ 30 milhões para pesquisa em clima, mais editais de startups da Metade Sul (R$ 1,9 milhão em 2025).

### Expansão

O produto serve para qualquer cidade com cheia lenta (Lagoa dos Patos, Guaíba, Vale do Taquari) ou com vendaval. A base de endereços vem do Censo, que é nacional, e o terreno pode vir de qualquer modelo digital disponível. Um consórcio público da zona sul poderia comprar em nome de todos os municípios.

## Riscos, LGPD e limites dos dados

O maior risco é o escopo: três perguntas e 36 horas. O segundo é parecer que estamos prometendo prever tornado ou substituir o alerta oficial.

| Risco | Impacto | Como reduzir |
| --- | --- | --- |
| Escopo grande demais | Protótipo pela metade, 15 pontos em jogo | Demo com dois fluxos completos (antes e depois) e o resto no pitch como roadmap |
| Duplicar o trabalho da Coinpel na triagem de WhatsApp | Banca vê como redundante | Perguntar ao mentor da Coinpel no sábado. Posicionar como fila e entrega, com a triagem como entrada |
| Competir com o alerta oficial (Cell Broadcast, 40199) | Perde credibilidade | A IA rascunha e a Defesa Civil publica no canal oficial |
| Dados pessoais e de saúde (eletrodependentes, CadÚnico) | Barreira legal e de confiança | Ver as regras de LGPD abaixo. Demo só com dados sintéticos |
| IA errar a classificação ou o endereço | Pedido urgente fica para trás | IA sugere e a pessoa confirma. Mostrar o nível de confiança e mandar casos de risco de vida direto para um humano |
| Terreno de 1,1 GB e de 2015 | Lento, desatualizado | Reamostrar para 2 a 5 m, recortar e avisar a data na tela |
| Integração externa cair durante o evento (ClimaRS, FURG) | Demo quebra no pitch | Dados em cache e entrada manual do nível |

### Regras de LGPD para o desenho

- **Dados de saúde são sensíveis** (art. 11). O poder público pode tratá-los para proteger a vida e executar política pública, com finalidade restrita, acesso por perfil e registro de quem viu.
- **CadÚnico** só sai pelo gestor municipal, com Termo de Uso. O sistema guarda só um sinal ("prioridade social: sim"), nunca a renda.
- **Painel público sem nomes:** posição por protocolo e totais por microrregião.
- **Drone:** no hackathon, usar imagens existentes. A Defesa Civil tem dispensas que uma empresa privada não tem.

### O que os dados do kit não dizem

- Os endereços do IBGE contam endereços, não pessoas, e não têm idade, renda nem mobilidade. Para contar moradias, filtrar COD\_ESPECI = "Domicílio particular" e deduplicar por COD\_UNICO\_.
- Apartamentos dividem a mesma coordenada: um ponto pode ser um prédio inteiro.
- As cotas não simulam cheia: não há vento, chuva nem falha do dique.
- As áreas alagadas de 2024 juntam fontes de precisão diferente, com polígonos amplos (Colônia Z3 tem 31,6 km²) e sobrepostos.
- Faltam creches, abrigos oficiais e estações de tratamento de água. As escolas estaduais estão só no mapa do link, não no kit.

## Plano das 36 horas

O plano segue as cinco fases da organização. O corte que importa: no sábado às 15h o escopo está fechado, e no domingo às 9h nada novo entra no código.

1. **Sáb 10h30–13h30 · Entender o problema:** escolher o conceito nesta página, validar com um mentor da Defesa Civil e um da Coinpel (a triagem de WhatsApp duplica o trabalho deles?), escrever o objetivo geral e os específicos e dividir os papéis.
2. **Sáb 13h30–15h · Desenhar a solução:** requisitos funcionais com IA, wireframe de baixa fidelidade das telas (simulador, fila do operador, consulta do cidadão) e stack definida. Criar o repositório Git.
3. **Sáb 15h – dom 9h · Construir:** pré-processar os dados (endereços × cotas × microrregiões × escolas), montar o mapa com o simulador, a fila com protocolo e rastreio, e a IA de classificação e endereço. Gerar 300 a 500 pedidos sintéticos realistas para a demo.
4. **Dom 9h–12h · Finalizar:** UX, modo offline, testes do roteiro da demo e materiais opcionais (SWOT, personas, fluxograma).
5. **Dom 12h–16h · Pitch:** slides, ensaio cronometrado de 5 minutos com um mentor antes das 18h e a demo gravada como reserva.

### Papéis sugeridos

| Papel | Entrega |
| --- | --- |
| Dados e geo | Cruzamento endereços × cotas × escolas, terreno reamostrado, GeoJSON e PMTiles |
| Backend e IA | API, fila, Ollama com classificação, extração de endereço e deduplicação |
| Front e UX | Mapa, simulador, telas do operador e do cidadão, PWA offline |
| Produto e pitch | Requisitos, wireframe, modelo de negócio, slides, contato com mentores, entregas parciais no sistema do evento |

### Roteiro da demo (cerca de 2 dos 5 minutos)

1. **Antes:** "A FURG prevê 3,0 m em 5 dias." O controle de nível sobe, o mapa enche e aparecem X domicílios, Y ruas, 7 UBS e as escolas-abrigo. O sistema imprime o plano de uma casa.
2. **Depois:** "Passou um vendaval às 19h30." Chegam 300 mensagens, a IA agrupa e localiza, e a fila se monta com critérios visíveis.
3. **Transparência:** a moradora consulta o protocolo pelo celular em modo avião e vê "você é a 12ª, entrega prevista amanhã". O painel público mostra as entregas por bairro.

## Fontes

Material do evento: slides do telão, apresentação "Desafio Pelotas Resiliente", transcrição dos áudios da Defesa Civil, kit de dados e o [mapa "Dados Enchente 2024"](https://www.google.com/maps/d/u/0/viewer?mid=1yyNXIpAe1lHcah1YvftbvThFo84f0EU). A pesquisa na web foi feita por dois agentes em 12/12/2026. Os números de 1.000 ocorrências e 2.000 mensagens vêm da fala do diretor e não foram achados em notícia; o Jornal do Comércio fala em cerca de 4 mil edificações danificadas no evento de agosto.

- [ANA, As enchentes no RS: lições, desafios e caminhos (2025)](https://a.storyblok.com/f/134103/x/f5489e3c14/as-enchentes-no-rs_final.pdf)
- [Gêmeo digital da Lagoa dos Patos (FURG), artigo](https://www.mdpi.com/2225-1154/14/2/34)
- [ClimaRS e rede de estações da Defesa Civil RS](https://www.estado.rs.gov.br/governo-do-estado-unifica-dados-climaticos-alertas-de-risco-e-situacao-dos-rios-em-tempo-real-com-plataforma-climars)
- [Radar de Alegrete; o de Pelotas é o próximo](https://estado.rs.gov.br/governo-do-estado-instala-novo-radar-meteorologico-em-alegrete-e-amplia-rede-de-monitoramento)
- [Defesa Civil Alerta (Anatel)](https://www.gov.br/anatel/pt-br/dados/utilidade-publica/alertas-de-desastres/defesa-civil-alerta)
- [Cadastro de alertas por SMS 40199](https://www.gov.br/pt-br/servicos/solicitar-cadastro-para-recebimento-de-avisos-e-alertas-de-desastres)
- [Open-Meteo, termos de uso](https://open-meteo.com/en/terms)
- [ANA, telemetria](https://telemetriaws1.ana.gov.br/ServiceANA.asmx)
- [Painéis de transparência da reconstrução (RS)](https://www.estado.rs.gov.br/paineis-garantem-transparencia-sobre-gastos-do-estado-na-reconstrucao)
- [Critérios do PIX SOS Rio Grande do Sul](https://www.estado.rs.gov.br/comite-gestor-do-pix-sos-rio-grande-do-sul-define-criterios-para-a-distribuicao-dos-recursos)
- [Aos Fatos, caminho das doações](https://www.aosfatos.org/noticias/caminho-doacoes-ate-vitimas-enchentes-rs/)
- [SOS RS, código aberto](https://awesome.ecosyste.ms/projects/github.com%2Fdanielhe4rt%2Fsos-rs)
- [OpenG2P](https://www.digitalpublicgoods.net/r/openg2p)
- [ODI sobre blockchain no WFP](https://cdn.odi.org/media/documents/12605.pdf)
- [Pelotas: cerca de 4 mil edificações com danos após o ciclone (JC, ago/2026)](https://www.jornaldocomercio.com/jornal-cidades/2026/08/1259354-pelotas-contabiliza-quase-4-mil-edificacoes-com-danos-apos-ciclone.html)
- [Temporal de setembro em Pelotas (JC)](https://www.jornaldocomercio.com/jornal-cidades/2026/09/1264209-temporal-atinge-toda-a-cidade-e-mantem-equipes-em-plantao-em-pelotas.html)
- [Tupanciretã após o temporal (JC, nov/2026)](https://www.jornaldocomercio.com/geral/2026/11/1271380-tupancireta-rs-tenta-retomar-fornecimento-de-energia-eletrica-tres-dias-apos-ser-devastada-por-temporal.html)
- [Porto Alegre 156 com IA no WhatsApp](https://prefeitura.poa.br/gp/noticias/prefeitura-lanca-atendimento-com-inteligencia-artificial-no-whatsapp-do-156)
- [Nota técnica MPRS/TCE sobre NUPDECs (2026)](https://www.mprs.mp.br/media/areas/atuacaomp/arquivos/notatecnica031126.pdf)
- [Meshtastic, estudo de alcance](https://arxiv.org/pdf/2509.22568)
- [LABRE: rádio amador na enchente de 2024](https://labre.org.br/wp-content/uploads/2024/05/Flooding-disaster-in-Rio-Grande-do-Sul-­_-Brazil-by-PY2BBQ.pdf)
- [OpenFreeMap](https://openfreemap.org) · [Mapbox GL deixou de ser livre](https://wptavern.com/mapbox-gl-js-is-no-longer-open-source)
- [Preços da WhatsApp Cloud API](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing) · [Telegram Bot FAQ](https://core.telegram.org/bots/faq)
- [Licença do Llama não é open source (OSI)](https://opensource.org/blog/metas-llama-2-license-is-not-open-source)
- [Catavento e Arvut em Porto Alegre](https://prefeitura.poa.br/smamus/noticias/definida-empresa-que-prestara-servicos-meteorologicos-em-porto-alegre)
- [CPSI no Marco Legal das Startups (Conjur)](https://www.conjur.com.br/2024-nov-06/os-contratos-publicos-com-startups-postos-a-prova//?print=1)
- [Rotas de Resiliência (RS)](https://estado.rs.gov.br/upload/arquivos/202512/2025-12-03-govrs-rotas-de-resiliencia-v3.pdf)
- [BNDES Cidades Resilientes](https://www.bndes.gov.br/wps/portal/site/home/financiamento/produto/bndes-cidades-resilientes)
- [Acesso a dados do CadÚnico (MDS)](https://www.gov.br/mds/pt-br/acesso-a-informacao/carta-de-servicos/avaliacao-e-gestao-da-informacao-e-cadastro-unico/cadastro-unico/legislacao-acesso-dados)
- [Dispensa emergencial (TCU)](https://licitacoesecontratos.tcu.gov.br/5-10-2-19-emergencia-ou-calamidade-publica-inciso-viii/)
