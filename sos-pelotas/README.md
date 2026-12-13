# SOS Pelotas · guia técnico

App de informação em emergência climática para Pelotas (HackaPel 2026). O morador vê a situação da rua dele, com ou sem internet; a Defesa Civil vê quantas casas cada nível de água alcança e publica alertas. Visão geral do projeto: [README da raiz](../README.md).

O projeto começou com o nome **Elo**, e alguns nomes internos continuam assim de propósito: `window.eloApp`/`eloExt`, as chaves `elo-*` guardadas no aparelho (trocar apagaria a localização salva de quem já usa), o cache `elo-v*` do `sw.js`, o banco D1 `elo-pelotas`, a variável `ELO_API` e o id do APK `br.com.elopelotas.app` (trocar criaria outro app no Android).

O tema (cores azul-marinho e dourado, logo `public/sos.svg` e nome) veio da branch `interface`, do Jonas, e entra só pelo gerador: `gerar-paginas.mjs` troca as cores pela tabela `tema-sos.json`, põe o logo e o nome e liga `public/sos.css`. As cores dos alertas e das categorias de local não mudam.

## Rodar

Precisa só do Node 22. Não há dependências para instalar.

```
cd sos-pelotas
npm run start:sem-ia     # sem IA
npm start                # com IA: lê ../secret.env (OPENROUTER_API_KEY, AI_MODEL)
```

- Abre em `http://127.0.0.1:8787`, direto no app do cidadão. Painel do gestor: `http://127.0.0.1:8787/?p=gestor` (ou `gestor-pc` / `gestor-app` para forçar o formato).
- Sem `GESTOR_PIN`, o painel do gestor grava sem senha, mas só a partir do próprio computador (pedidos com cabeçalho de proxy ou de outro endereço são recusados).
- Em qualquer `HOST` que não seja 127.0.0.1, o servidor só abre com `GESTOR_PIN` de pelo menos 8 caracteres (use 12 ou mais). O painel pede o PIN na primeira publicação.
- Atrás de um proxy, defina `TRUST_PROXY_HOPS` com o número de proxies na frente, para o limite de tentativas de PIN usar o endereço real de quem tenta. Sem isso, `X-Forwarded-For` é ignorado.
- `public/js/config.js` (`window.ELO_API`) diz ao app onde está o servidor. Vazio: o mesmo endereço do site. No APK, o endereço `https://` do servidor hospedado.
- Sem chave de IA, o resumo e a análise de impacto saem de um texto-modelo.
- `HOST` e `PORT` mudam o endereço. `DCRS_ATIVO=1` liga a leitura da rede da Defesa Civil RS (só com autorização deles).
- Testes: `npm test`.

## Comandos (em `sos-pelotas/`)

| Comando | O que faz |
|---|---|
| `npm run start:sem-ia` / `npm start` | Servidor local em `http://127.0.0.1:8787` |
| `npm test` | Testes do servidor, do Worker e dos módulos do app |
| `npm run paginas` | Gera `public/index.html`, `morador.html` e `gestor.html` a partir do protótipo |
| `npm run deploy` | Gera as páginas e publica os dois Workers na Cloudflare (precisa de `npm install` e `npx wrangler login` em `cloudflare/`) |
| `npm run apk` | Gera as páginas e o APK `apk/SOS-Pelotas.apk`, apontando para `https://sos.pelotas.workers.dev` (precisa de `npm install` em `apk/` e do Android SDK) |

## Pastas

| Pasta | O que tem |
|---|---|
| `prototipo/` | `prototipo.html`, o protótipo original de uma página só: fonte das páginas geradas |
| `gerar-paginas.mjs` | O gerador: aplica ajustes no protótipo e grava as três páginas em `public/` |
| `public/` | O app. `index.html` (abre o perfil), `morador.html`, `gestor.html`, `js/` (módulos novos), `sw.js` (cópia offline), `manifest.webmanifest` e `icones/` (PWA), `dados/` (tabelas) |
| `public/mapa/`, `public/lib/` | Mapa de fundo de Pelotas (`pelotas.pmtiles`, 2,2 MB), fontes dos nomes de rua e as bibliotecas que o desenham (MapLibre, PMTiles, estilo Protomaps). Ver `public/mapa/LEIAME.txt` |
| `server/` | Servidor Node: rotas em `api.js` (as mesmas do Worker), estado compartilhado, fontes ao vivo (FURG, INMET), IA com conferência; testes em `server/test/` |
| `cloudflare/` | Worker da Cloudflare (`src/index.js`, banco D1 em `src/armazem-d1.js`, `wrangler.jsonc`) |
| `apk/` | Projeto Capacitor do APK Android (`preparar.mjs` monta `www/` a partir de `public/`) |
| `dados/` | Scripts que geram as tabelas de `public/dados/` a partir do kit do evento e do OpenStreetMap |
| `data/` | Estado e cache do servidor local (não vão para o git) e `fixtures/` dos testes. Apagar `data/estado.json` zera alertas, abrigos e nível |
| `tema-sos.json` | Cores do tema SOS Pelotas |

`public/index.html`, `morador.html` e `gestor.html` são gerados a partir do protótipo:

```
npm run paginas   # = node gerar-paginas.mjs (lê prototipo/prototipo.html, grava em public/)
```

Não edite esses três à mão: mude o protótipo ou o script e gere de novo. O código novo fica em `public/js/`.

## Regerar as tabelas

```
cd sos-pelotas/dados
python -I gerar_tabelas.py
```

Lê o material de apoio do evento (pasta `material-hackapel` na raiz, ou `--kit <pasta>`). Precisa do kit completo: o modelo de terreno (`.tif`) e as planilhas (`Dados planilhas/`, com endereços do Censo) não vão para o git; peça a pasta do evento a quem tem e ponha os arquivos em `material-hackapel/`. Leva cerca de 30 segundos e usa só a biblioteca padrão do Python.

Postos de combustível, igrejas e mercados da aba Abrigo vêm do OpenStreetMap (© colaboradores do OpenStreetMap, licença ODbL), em `dados/locais_osm.json`. Para atualizar, rode a consulta Overpass descrita no topo de `dados/gerar_locais_osm.mjs`, salve a resposta e rode `node dados/gerar_locais_osm.mjs <resposta.json>` em `sos-pelotas/`; depois gere as páginas de novo. São locais de referência, sem confirmação de que acolhem pessoas.

Abaixo do nome de cada local aparece a rua e o bairro. O bairro vem do mapa; a rua é a do endereço do Censo 2022 (IBGE) mais próximo do local, até 120 m, e pode sair a rua do lado num local de esquina. Os nomes ficam em `dados/ruas_locais.json` (só o nome da rua, sem número), gerado por `python -I gerar_ruas_locais.py` em `sos-pelotas/dados/` a partir de `dados/saida/domicilios.csv`; o gerador das páginas lê esse arquivo. Abrigos cadastrados pelo gestor mostram o endereço informado e o bairro.

Com alerta ativo para o local da pessoa, a aba Contatos destaca a orientação do evento em vigor (fundo claro na cor da gravidade). O botão do alerta que ficava acima das Orientações saiu; o alerta continua na aba Alertas.

A malha de ruas do guia até o local (`public/dados/malha_ruas.json`, cerca de 480 KB) vem do OpenStreetMap (© colaboradores do OpenStreetMap, licença ODbL). Para atualizar, rode a consulta Overpass descrita no topo de `dados/gerar_malha_ruas.mjs`, salve a resposta e rode `node dados/gerar_malha_ruas.mjs <resposta.json> [mais.json…]` em `sos-pelotas/` (aceita mais de um arquivo, por exemplo quando a resposta vem cortada e os pontos que faltaram são baixados à parte).

Os chamados de ajuda das abas Mapa e Info do gestor são fictícios, gerados por `node dados/gerar_chamados_exemplo.mjs` (rodar em `sos-pelotas/`) em `public/dados/exemplo/chamados.json`. O formato (protocolo, bairro, tipo, prioridade, status, pessoas) é uma proposta para a integração com a triagem por WhatsApp; para usar dados reais, troque a origem em `public/js/chamados.js`.

## Histórico de alagamentos (aba Mapa)

A camada "Histórico de alagamentos" pinta os bairros que alagaram desde 2024, no período escolhido na lista "Período do histórico" (último mês, últimos 6 meses, último ano, últimos 2 anos, desde 2024). Quanto mais eventos no período, mais forte o azul. Região citada sem bairro exato fica listrada. Cada opção do seletor mostra quantos registros tem; tocar num bairro mostra quantos registros ele tem no período. Data, lugares, ruas, chuva e link da fonte de cada evento ficam no arquivo de dados, não na tela.

Os eventos ficam em `public/dados/historico_alagamentos.json`, editado à mão. Cada evento tem:

- `inicio` e `fim` (AAAA-MM-DD), `titulo`, `tipo` (`cheia` ou `chuva`) e `chuva` (texto, opcional);
- `zonas`: códigos dos bairros do mapa (lista em `dados/zonas_app.json`) que a fonte cita como alagados;
- `regioes`: regiões citadas sem bairro exato (`AR`, `BA`, `CE`, `FR`, `LA`, `SG`, `TV`);
- `citados_sem_mapa` e `ruas`: lugares citados que não viram desenho;
- `fontes`: pelo menos uma, com `nome` e `url` (só `https://`).

Só entram alagamentos que aconteceram, com data e lugar escritos numa fonte pública; alertas e previsões ficam de fora. Depois de editar, rode `npm test`: o teste recusa bairro inexistente, data errada e evento sem fonte. A base é incompleta (notícias e registros públicos), e o app diz isso na tela.

## Publicar na Cloudflare

O servidor roda de graça num Worker da Cloudflare (pasta `cloudflare/`), sempre ligado, em `https://sos.pelotas.workers.dev` (Worker `sos`; `pelotas` é o subdomínio da conta). As rotas são as mesmas do servidor Node (`server/api.js`); os arquivos do app (`public/`) saem direto da Cloudflare; alertas, abrigos, nível, cache das fontes e resumos à espera ficam num banco D1. A cada 10 minutos uma tarefa agendada lê FURG e INMET.

Primeira vez (dentro de `sos-pelotas/cloudflare`):

```
npm install
npx wrangler login                 # abre o navegador para entrar na conta Cloudflare
npm run criar-banco                # copie o database_id que aparecer para wrangler.jsonc
npx wrangler secret put GESTOR_PIN --env gestor   # PIN do gestor (12+ caracteres), só no Worker do gestor
npx wrangler secret put OPENROUTER_API_KEY --env gestor   # opcional, para o resumo por IA
npm run deploy:todos   # sos (cidadão) e sos-gestor
```

São dois Workers com o mesmo código e o mesmo banco: `sos` (cidadão, `https://sos.pelotas.workers.dev`, sem PIN: só lê, e o painel do gestor não abre nele) e `sos-gestor` (`https://sos-gestor.pelotas.workers.dev`, abre direto no painel; a tarefa de 10 minutos fica só no `sos`). Depois, a cada mudança: `npm run deploy:todos` (gere as páginas antes, se mexeu no protótipo). Para testar no computador com o motor da Cloudflare: `npm run dev` (PIN de teste em `.dev.vars`, que não vai para o git).

O app instalado (APK) usa esse endereço: `npm run apk` já aponta para ele.

Segurança na Cloudflare:
- Sem `GESTOR_PIN`, ou com PIN de menos de 8 caracteres, o Worker não grava nada. Use 12 ou mais, misturando letras e números.
- Gravações e tentativas de PIN: no máximo 20 por minuto por endereço (IPv6 conta pelo /64), contadas pela própria Cloudflare (`ratelimits` em `wrangler.jsonc`).
- `TRUST_PROXY_HOPS` não vale aqui: o endereço vem do `cf-connecting-ip`, posto pela Cloudflare.
- `public/_headers` põe cabeçalhos de segurança nas páginas (política de conteúdo, sem exibição dentro de outros sites).

Limites do plano grátis: 100 mil chamadas de API por dia e 100 mil gravações no D1 por dia (sobra para a demo).

## App instalado (PWA e APK)

- PWA: `public/manifest.webmanifest`, os ícones em `public/icones/` e o convite para instalar (`js/instalar.js`: passo a passo no iPhone, botão "Instalar" no Android). O site e o app instalado abrem direto no cidadão; o painel do gestor fica em `https://sos-gestor.pelotas.workers.dev`.
- APK (Android, com Capacitor, pasta `apk/`): `npm install` e depois `npm run apk`, que usa o servidor publicado (`https://sos.pelotas.workers.dev`). Outro servidor: `ELO_API=https://... npm run apk` (no PowerShell: `$env:ELO_API='https://...'; npm run apk`). Funciona no Linux e no Windows (`apk/gradle.mjs` chama `./gradlew` ou `gradlew.bat`). O `preparar.mjs` copia `public/` inteiro para dentro do APK, sem o `sw.js`, e grava `js/config.js` com o endereço do servidor e `window.ELO_APK = true`. Gere as páginas antes, se mexeu no protótipo.
- O APK conversa com o servidor hospedado: publique o servidor de novo (`npm run deploy:todos` em `cloudflare/`) antes de gerar o APK, para os dois estarem na mesma versão.
- Os ícones do Android (`apk/android/app/src/main/res/mipmap-*`) foram gerados a partir de `public/icones/icone.svg`: fundo azul-escuro (`values/ic_launcher_background.xml`) e o símbolo SOS na área segura do ícone adaptável. Se o símbolo mudar, gere-os de novo.

## Análise de impacto do alerta (IA)

Quando a Defesa Civil publica um alerta, o painel do gestor pede ao servidor (`POST /api/impacto`) a lista de regiões que podem ser mais afetadas. O código de `server/impacto.js` cruza:

- **o nível da água:** o previsto no alerta (campo "Nível previsto do canal") ou, sem ele, o pico provisório da estação Pelotas da FURG (explicado abaixo);
- **a altura do terreno:** `public/dados/cenario.json`, domicílios por bairro e por nível, dentro e fora do dique;
- **o histórico de alagamentos:** `public/dados/historico_alagamentos.json`, cheias e chuvas por bairro desde 2024.

Inundação lista os bairros com domicílios de terreno até o nível ou que alagaram na cheia de 2024, primeiro os que mais alagaram em 2024. Os que alagaram entram mesmo com o terreno acima do nível: Vila Peres, por exemplo, alagou a cerca de 19 m, por outro curso d'água. Chuva intensa lista bairros e regiões com alagamento por chuva registrado. Vendaval lista a área inteira do alerta, com os bairros de mais domicílios primeiro, e usa o vendaval de 06/08/2026 como referência (veja "Vendaval" abaixo). A IA só escreve a explicação a partir desses fatos; o código confere os números (se falhar duas vezes, entra um texto montado pelo sistema) e o gestor aprova (`POST /api/impacto/aprovar`). A análise aprovada fica em `estado.impactos` e aparece para o cidadão dentro do alerta, inclusive sem internet, com a indicação de se o local dele está ou não na lista.

**Pico provisório e leitura parada.** Sem nível previsto no alerta, a análise usa o maior nível medido pela FURG desde o início do alerta (a leitura de até 1 hora antes conta), não a leitura de agora, que oscila com vento e maré. Esse valor é um piso: o pico real pode ser maior, e o texto diz isso ao gestor e ao cidadão. O servidor guarda o pico de cada alerta de inundação em `estado.picos_furg`, porque a FURG só mantém 5 dias, e o atualiza a cada leitura nova. Se o pico subir a ponto de mudar a faixa de nível usada, o painel do gestor avisa para gerar a análise de novo; o cidadão continua vendo a versão aprovada até a nova ser aprovada. O nível previsto pela Defesa Civil sempre substitui o pico provisório.

O leitor da FURG também lê a série de 5 dias (`/dados/sensor_7/grafico`). Quando o mesmo valor se repete 4 vezes seguidas (2 horas), o sensor é marcado como parado: a API continua carimbando horários novos, então só a repetição mostra a parada. A leitura parada não entra na análise nem no pico, e o painel mostra "sensor parado" com o horário da última leitura real.


**Mapa de risco do cidadão:** a aba Mapa pinta cada bairro pelo risco de agora (`public/js/risco.js`): *risco alto agora* (o nível em vigor chega a casas fora do dique), *risco se o dique falhar* (só casas atrás do dique abaixo do nível) e *nível de agora não chega às casas*. Sem o toggle "Histórico de alagamentos", nada de histórico aparece no mapa nem no cartão. O nível em vigor de cada bairro é o previsto no alerta de inundação vigente que o cobre; sem nível no alerta, o pico provisório da FURG desde o início dele; sem alerta, o maior nível medido pela FURG nas últimas 24 horas (`/api/ao-vivo` → `furg.maximo_24h`). O cartão "Seu local" acima do mapa diz a classe do local da pessoa e de onde veio o nível; com GPS ou rua escolhida, o mapa centraliza no ponto azul. A camada "Histórico de alagamentos" do Diogo fica desligada no cidadão. Ligada, o mapa pinta o histórico dela (com o seletor de período), o risco de agora vira um contorno colorido por cima (alerta de inundação ou de vendaval) e o cartão acrescenta o histórico do local (cheia de 2024 e registros). Ela funciona junto com "Escolas, saúde e outros locais".

**Auditoria com a cheia de maio de 2024:** [AUDITORIA-CHEIA-2024.md](AUDITORIA-CHEIA-2024.md) mostra os resultados. `dados/auditar_cheia_2024.py` confere a tabela do cenário contra os dados brutos e testa a análise contra a lista oficial de alagados. `dados/replay_cheia_2024.mjs` roda o fluxo completo (alerta, IA, aprovação, cidadão) com o nível de 2024 e devolve a lista de alertas original no fim.

## Vendaval

O terreno não diz por onde o vento passa: em 06/08/2026 a faixa destruída teve cerca de 500 m de largura. Por isso o app nunca aponta bairros "fora de risco" num aviso de vendaval.

- **Aviso do INMET → alerta:** no card do INMET da aba Info do gestor, cada aviso vigente para Pelotas tem o botão "Publicar como alerta". Ele preenche o formulário (tipo, gravidade, validade, fonte com o número do aviso e orientação com a faixa de vento e o granizo do INMET); o gestor confere e publica. Tempestade, ciclone e tornado viram alerta de vendaval.
- **Protocolos de vendaval e de inundação:** `public/js/vendaval.js`, texto fixo em três partes (antes, durante, depois), com três frases curtas cada. O "fique no banheiro ou num corredor sem janela" do vendaval segue a orientação do Diego, da Defesa Civil de Pelotas. Aparecem no alerta (resumo) e na aba Contatos, em listas fechadas; a do evento em vigor tem fundo claro na cor do nível. **O texto precisa ser validado com a Defesa Civil.**
- **Mapa do cidadão:** com alerta de vendaval vigente, a aba Mapa pinta a área do aviso inteira na cor da gravidade (`public/js/risco.js`). O cartão "Seu local" diz se o local está na área do aviso, nunca por onde o vento vai passar. Com alerta de inundação e de vendaval ao mesmo tempo, aparece a escolha "Inundação | Vendaval"; sem escolha, vale o alerta mais recente.
- **Análise por IA:** a lista mostra os bairros com mais domicílios na área do alerta (onde mais casas podem ser atingidas) e quantos domicílios de cada um ficavam no corredor de 06/08/2026. Os fatos de referência são o corredor (12.631 domicílios), os danos contados pela prefeitura (3.905 edificações) e a logística com os números da Defesa Civil (1.000 atendimentos × 15 telhas × 30 kg = 450 t).
- **Corredor de 06/08/2026:** as contagens vêm de `public/dados/vendaval_2026-08-06.json`, gerado por `python -I dados/gerar_corredor_vendaval.py` (depois de `gerar_tabelas.py`), e entram na análise por IA.

## Avisos do INMET no app do cidadão

- Os avisos do INMET para Pelotas (lidos pelo servidor a cada 15 minutos) aparecem sozinhos no app do cidadão como alertas, com o texto do INMET, a fonte ("Aviso do INMET · Tempestade · laranja"), a validade e, se ainda não começou, a hora de início (`public/js/sync.js`, `inmetAlertas`). Grau do INMET: amarelo = gravidade moderada, laranja = severa, vermelho = extrema. "Tempestade" conta como vendaval.
- **Um cartão por tipo de evento:** o INMET emite avisos sobrepostos (um amarelo para a região toda e laranjas para o pior momento, um por janela de tempo). O app mostra o mais grave em vigor agora (ou, se nenhum começou, o próximo) e uma linha "Depois:" com os que continuam, em ordem de fim. A escolha é feita pelo código, sem IA, e vale sem internet.
- Valem para o mapa e o guia em destaque em Contatos, como os alertas publicados, e ficam guardados para uso sem internet até o fim da validade.
- Quando o gestor publica o aviso como alerta ("Publicar como alerta" na aba Info), o aviso automático sai e fica só o alerta da Defesa Civil, com a orientação escrita por ela.
- A janela do alerta mostra o texto do próprio alerta: "O que diz o INMET" ou "Orientação do alerta".

## Painel do gestor

Sete abas, focadas em criar, editar e enviar alertas ao cidadão (no menu, nesta ordem):

- **Alertas:** alertas em vigor, "Novo alerta" (formulário, modelos e arquivo CAP), atualizar e encerrar. No topo, "Avisos online": os avisos do INMET para Pelotas, a mesma fonte que o cidadão recebe, com "Publicar como alerta".
- **Histórico:** alertas encerrados e vencidos, com as versões anteriores.
- **Mapa:** o mapa do cidadão, mas a lista "Alerta no mapa" troca entre os alertas em vigor (inclusive os avisos do INMET): o mapa pinta só o alerta escolhido e aproxima na área dele. Os pontos de apoio aparecem sempre. Tocar num ponto mostra o cartão do local com "Gerenciar na aba Apoio", que abre a aba Apoio já filtrada naquele local.
- **Apoio:** tudo o que é cadastro e gestão de locais, fora do mapa: abrigos cadastrados e "Cadastrar local", e "Locais na lista do cidadão" (procurar por bairro ou nome, "Situação" e "Retirar da lista").
- **Análise:** o mesmo mapa de risco, com o histórico de alagamentos em liga/desliga, as leituras do nível do canal (FURG e Defesa Civil RS) e o resumo da situação.
- **Acompanhamento** ("Trajetos" no celular): quem está indo até um local pelo guia do app e ligou "Compartilhar minha localização". Lista com código da pessoa, destino, distância e tempo que faltam e última atualização; tocar abre o mapa com a posição, o caminho já feito (tracejado) e o que falta pelas ruas (azul). Atualiza a cada 15 segundos (`public/js/acompanhamento.js`).
- **Métricas:** comportamento de uso, anônimo, por período (24 horas, 7 ou 30 dias): cliques em cada contato (193, 192, 199, 190 e WhatsApp), contatos por bairro e por hora do dia, guias iniciados, chegadas, taxa de chegada, tempo médio e destinos mais procurados.

O mapa de chamados e a aba Info saíram. `public/js/chamados.js` continua no projeto, mas o gestor não o carrega.

- **Situação do ponto de apoio:** a janela "Situação do local" tem Situação (não é ponto de apoio, abrigo aberto, lotado ou fechado), Pessoas no local e "Itens e situação no local". Aberto ou lotado, vira um abrigo na mesma lista do cadastro (`seg-abrigos-v1`, enviada ao servidor pela sincronização), válido por 7 dias e ligado ao local pelo campo `origem`; o cidadão vê o abrigo, "Abrigo lotado" quando for o caso e a descrição no lugar do local padrão. O número de pessoas fica só para o gestor. Fechado ou "não é ponto de apoio", o local volta à lista padrão.
- **Guia no formulário do alerta:** abaixo de "Orientação recebida" aparece o guia fixo que o cidadão também vê para o fenômeno escolhido (`public/js/vendaval.js`), para a orientação escrita não repetir nem contradizer o guia.
- **Locais na lista do cidadão (aba Mapa):** o gestor retira da lista do cidadão qualquer local padrão (escola, saúde, posto, igreja, mercado), por exemplo uma escola alagada, e devolve depois. A lista fica no servidor (`PUT /api/locais-fora`, campo `locais_fora` do estado) e chega aos aparelhos junto com os alertas; cada local é identificado por nome, bairro e posição (`public/js/locais-fora.js`).
- **Nível ao vivo no cidadão:** o app do cidadão também lê `/api/ao-vivo` (a cada 5 minutos), para o mapa de risco usar a leitura da FURG sem depender do painel do gestor.

## Janela do alerta e localização

- **Leitura confirmada:** "Confirmar e fechar" fica só com contorno até a pessoa marcar "Li o alerta". Fechar ou ir aos guias ("Ver orientações completas") sem marcar não sai do alerta: a caixa fica vermelha com o aviso. Com a caixa marcada, ir aos guias também marca o alerta como lido.
- **Sem o texto do INMET:** a janela não mostra mais os riscos e instruções do INMET; ficam o mapa, a localização e o guia fixo do evento. A orientação escrita pela Defesa Civil continua.
- **Rua e bairro:** com GPS ou ponto no mapa, a barra de localização e a janela do alerta mostram a rua e o bairro como subtítulo. A rua vem de `public/dados/ruas_grade.json` (rua mais comum em quadrados de cerca de 45 m, pelos endereços do Censo 2022 do kit, sem números; `dados/gerar_ruas_grade.py`) e de `public/js/rua-local.js`. Perto de esquinas pode sair a rua do lado.
- **"Localização":** os textos que diziam "localidade" passaram a dizer "localização".

## Tela de computador

A partir de 1000 px de largura, as abas ficam no centro exato do cabeçalho, alinhado às bordas do conteúdo, e cada aba usa a largura em duas colunas: o mapa à esquerda e os controles à direita (Mapa do cidadão, Mapa e Análise do gestor); os alertas à esquerda e notificações e avisos anteriores à direita (Alertas do cidadão); os telefones ao lado dos alertas e das orientações (Contatos); os locais em grade (Abrigo); os alertas ao lado dos avisos online do INMET (Alertas do gestor); o histórico em grade; os abrigos cadastrados ao lado da lista de locais (Apoio do gestor); o mapa do guia ao lado do painel do trajeto (Guia do cidadão); as métricas em duas colunas. Entre 1000 e 1210 px o menu fica numa linha própria, abaixo do logo. Entre 761 e 999 px, uma coluna centralizada. No gestor, de 761 a 1279 px, o menu usa os rótulos curtos ("Trajetos" no lugar de "Acompanhamento"). No celular nada muda. As regras ficam no estilo `eloLayoutPc` do gerador; cada aba marca o seu número em `#content[data-page]`.

## Listas de seleção

As listas de escolha (bairro, fenômeno, gravidade e filtros) usam um componente próprio, `public/js/seletor.js`, no lugar da lista nativa do sistema: botão branco com cantos arredondados, seta e ✓ dourados, opção em foco em azul-claro. O `<select>` original continua escondido na página com o mesmo id e valor, então o código do app não mudou. Funciona com teclado (setas, Home/End, Enter, Esc e letras para buscar) e com leitor de tela (botão com `aria-haspopup="listbox"` e lista `role="listbox"`).

## Sem conexão (celular semanas sem uso)

- **Nível velho não vale como "agora":** a leitura da FURG só entra no mapa se o servidor a leu há no máximo 6 horas (`RECENTE_MS` em `public/js/risco.js`). Mais velha que isso, os bairros sem nível de alerta ficam cinza, "Sem leitura recente do nível do canal", e o cartão mostra a data da última leitura. O nível previsto no alerta não depende disso.
- **Aba Alertas sem servidor:** diz que alertas novos não chegam e quando o aparelho conferiu pela última vez.
- **Baixo risco:** num bairro sem registro de alagamento (nem em 2024, nem nos registros desde 2024) e fora da área do nível em vigor, o cartão do mapa e a aba Alertas dizem para ficar em casa se a Defesa Civil não pedir para sair, acompanhar o rádio e deixar as ruas livres. Com aviso de vendaval vigente, a mensagem não aparece.
- **GPS:** espera até 1 minuto e aceita uma posição dos últimos 10 minutos; a mensagem diz de quando é a posição se ela não for de agora.
- **Armazenamento:** o app instalado (PWA ou APK) pede ao navegador para não apagar os dados guardados quando faltar espaço.
- **WhatsApp sem internet:** sem conexão (`navigator.onLine` falso), o botão do WhatsApp fica riscado, com o aviso para ligar se houver sinal de celular.
- **Chuva intensa:** tem guia fixo em três partes, como inundação e vendaval (`public/js/vendaval.js`).
- **Os textos de baixo risco e dos três guias precisam ser validados com a Defesa Civil.**

## Caso de apresentação: cheia de maio de 2024 (gestor)

Aba **Análise** → "Caso real · cheia de maio de 2024" → **Abrir o caso** (`public/js/caso2024.js`). Mostra o fluxo do app com os dados da época, sem gravar nada no servidor nem enviar nada ao cidadão: alerta do dia, nível do canal, cruzamento com o terreno (o mesmo cálculo de `public/js/risco.js` para um alerta real), conferência com a lista oficial de alagados de 2024 (contada por bairro) e o cartão que o morador vê. Dias: Hoje (FURG ao vivo), 07/05, 12/05, 16/05 e 27/05 (pico). A previsão não usa a lista de 2024; o histórico do mapa é desligado ao abrir o caso. Roteiro e respostas para a banca em [CASO-APRESENTACAO-CHEIA-2024.md](CASO-APRESENTACAO-CHEIA-2024.md); os números são conferidos em `server/test/caso2024.test.js`.

## Guia até o local (cidadão)

Aba **Guia**: escolher um abrigo ou ponto de apoio (a lista mostra os 12 mais próximos, abrigos primeiro) ou tocar em "Ir até o local" no cartão de um local no mapa ou num abrigo da aba Abrigo. O app desenha o caminho pelas ruas, mostra a próxima instrução no topo ("Em 120 m · Vire à direita na Rua X"), a distância e o tempo, e acompanha a pessoa pelo GPS.

- **Sem internet:** o caminho é calculado no próprio aparelho, com a malha de ruas do OpenStreetMap (`public/dados/malha_ruas.json`) e o mapa de fundo guardados na cópia offline e no APK (`public/js/rotas.js`). Testado com o servidor desligado.
- **A pé ou de carro:** a pé por padrão; de carro respeita mão única e avisa para não entrar em rua alagada (a malha não sabe quais ruas estão alagadas).
- **Fora do caminho:** a mais de 45 m da rota por duas leituras seguidas, o caminho é refeito a partir da posição atual.
- **Chegada:** a menos de 35 a 60 m do local (conforme a precisão do GPS), o app mostra "Você chegou" e registra a chegada nas métricas.
- **Sem GPS:** depois de 15 segundos sem sinal, ou com o GPS negado, parte do local escolhido no app e avisa.
- **Compartilhar minha localização:** desligado por padrão. Ligado, a posição vai ao servidor a cada 20 segundos, só enquanto o guia estiver aberto, com um código anônimo; some ao desligar, ao encerrar o guia, 2 horas depois da chegada ou 6 horas sem notícias.

### Métricas e privacidade

- **Eventos:** cliques em telefones e no WhatsApp, guia iniciado, chegada e guia encerrado. Cada aparelho tem um número aleatório (`elo-dispositivo`), sem nome, telefone ou posição; vai junto só o bairro escolhido no app. Sem internet, os eventos ficam numa fila no aparelho e são enviados quando a conexão volta (`public/js/guia.js`).
- **Servidor:** `POST /api/eventos`, `POST /api/trajeto` e `POST /api/trajeto/parar` aceitam envios do app sem PIN (no máximo 30 por minuto por endereço). Ficam num armazenamento à parte do estado público (`data/registros.json` no Node; tabela `dados` do D1 na Cloudflare): eventos por 30 dias. `GET /api/trajetos` e `GET /api/metricas` são só do gestor, com PIN, e sem CORS. Nada disso aparece em `GET /api/estado` (`server/acompanhamento.js`, testes em `server/test/acompanhamento.test.js`).
- **Cloudflare:** o Worker do cidadão (`sos`, sem PIN) aceita só essas três rotas de envio; o resto continua recusado. Elas têm limite próprio, `LIMITE_CIDADAO` (60 por minuto por endereço), separado das gravações do gestor. Publique os dois Workers de novo (`npm run deploy:todos`) para valer.

## Regras do produto

- O código faz as contas, a IA só escreve, o código confere cada número e uma pessoa aprova.
- Avisos oficiais do INMET chegam ao cidadão como o INMET emitiu, com a fonte; texto da IA nunca chega sem aprovação.
- O app nunca diz que alguém ou algum lugar está seguro.
- Toda informação mostra quando foi atualizada.
- A rua e a localização do morador ficam só no aparelho, a não ser que a pessoa ligue "Compartilhar minha localização" no guia; aí só o gestor vê, com PIN, até a chegada.
- Os níveis das estações têm referências diferentes e não são comparados entre si.

## Mapa de fundo (ruas, água e nomes)

Todos os mapas do app (Mapa e alerta do cidadão, escolha de local, Mapa de chamados e Histórico do gestor) têm por baixo o mapa real de Pelotas, do OpenStreetMap: ruas com nome, Lagoa dos Patos, Canal São Gonçalo e arroios.

- **Como funciona:** `public/js/mapa-base.js` acompanha a área visível de cada desenho e desenha o mapa real alinhado por baixo. O desenho continua por cima com tudo o que já fazia: cores de risco, toques, zoom, arrasto, histórico, pinos e locais. As áreas coloridas ficam semitransparentes para as ruas aparecerem.
- **Sem internet:** o mapa vem do próprio app (`public/mapa/pelotas.pmtiles`, 2,2 MB, lido inteiro de uma vez) e entra na cópia offline (`sw.js`) e no APK. Nenhum pedido sai para fora do servidor.
- **Área:** de -52,52/-31,84 a -52,15/-31,60 (zona urbana, Laranjal e São Gonçalo), zoom até 15. A zona rural e a Colônia Z3 ficam de fora.
- **Atualizar as ruas:** rodar o recorte de novo com o programa `pmtiles` (comando no `LEIAME.txt`).
- **Atribuição obrigatória:** "© OpenStreetMap" aparece no canto de cada mapa (licença ODbL).
- **Sem WebGL:** o mapa real não aparece e o desenho continua como antes.

## Limites conhecidos

- As alturas vêm do modelo de terreno de 2015 do kit; a referência vertical não foi confirmada.
- A contagem por nível é por altura do terreno, não uma mancha de inundação.
- Pontos de apoio sugeridos são escolas fora da área baixa, não abrigos oficiais.
- Fora de `127.0.0.1` o app precisa de HTTPS para funcionar offline no celular.
- O mapa de fundo precisa de WebGL; não foi testado num celular real nem no iPhone.
- O guia foi testado com GPS simulado no navegador, não andando com um celular de verdade. A malha de ruas é a do OpenStreetMap e não sabe quais ruas estão alagadas ou bloqueadas.
- Atrás de uma mesma rede de celular (CGNAT) muitos aparelhos dividem o mesmo endereço; o limite de envios por endereço pode atrasar métricas (elas ficam na fila do aparelho e são reenviadas).
- O corredor do vendaval de 06/08/2026 é uma linha reta pelo relato da Defesa Civil; o traçado real não foi publicado.
