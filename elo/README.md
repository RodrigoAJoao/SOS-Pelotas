# Elo

App de informação em emergência climática para Pelotas (HackaPel 2026). O morador vê a situação da rua dele, com ou sem internet; a Defesa Civil vê quantas casas cada nível de água alcança e publica alertas.

## Rodar

Precisa só do Node 22. Não há dependências para instalar.

```
cd elo
npm start
```

- Abre em `http://127.0.0.1:8787`, direto no app do cidadão (formato celular ou computador conforme a largura da tela). O painel do gestor fica em `http://127.0.0.1:8787/?p=gestor`. Para forçar o formato: `?p=cidadao-app`, `?p=gestor-pc` etc.
- Sem `GESTOR_PIN`, o painel do gestor grava sem senha, mas só a partir do próprio computador (pedidos com cabeçalho de proxy ou de outro endereço são recusados).
- Na internet (ou em qualquer `HOST` que não seja 127.0.0.1), o servidor só abre com `GESTOR_PIN` de pelo menos 8 caracteres (use 12 ou mais, misturando letras e números). O painel pede o PIN na primeira publicação.
- Atrás da hospedagem (proxy), defina `TRUST_PROXY_HOPS` com o número de proxies na frente (1 no Render) para o limite de tentativas de PIN usar o endereço real de quem tenta. Sem isso, `X-Forwarded-For` é ignorado.
- `public/js/config.js` (`window.ELO_API`) diz ao app onde está o servidor. Vazio: o mesmo endereço do site. No APK, o endereço `https://` do servidor hospedado.
- A chave da IA vem de `../secret.env` (`OPENROUTER_API_KEY`, `AI_MODEL`). Sem chave, `npm run start:sem-ia`: o resumo sai de um texto-modelo.
- `HOST` e `PORT` mudam o endereço. `DCRS_ATIVO=1` liga a leitura da rede da Defesa Civil RS (só com autorização deles).
- Testes do servidor: `npm test`.

## Pastas

| Pasta | O que tem |
|---|---|
| `public/` | O app. `index.html` (escolha de perfil), `morador.html`, `gestor.html`, `js/` (módulos novos), `sw.js` (cópia offline), `dados/` (tabelas) |
| `server/` | Servidor: arquivos estáticos, estado compartilhado, fontes ao vivo (FURG, INMET), resumo por IA com conferência |
| `dados/` | `gerar_tabelas.py`: gera `public/dados/ruas.json` e `cenario.json` a partir do kit do evento |
| `data/` | Estado e cache do servidor (não vai para o git). Apagar `data/estado.json` zera alertas, abrigos e nível |

`public/index.html`, `morador.html` e `gestor.html` são gerados a partir do protótipo original:

```
node desmembrar-elo.mjs ../Elo-Seguranca.html public
```

Não edite esses três à mão: mude o protótipo ou o script e gere de novo. O código novo fica em `public/js/`.

## Regerar as tabelas

```
cd elo/dados
python -I gerar_tabelas.py
```

Lê o material de apoio do evento (pasta `HackaPel 2026 - Material de Apoio` na raiz, ou `--kit <pasta>`). Leva cerca de 30 segundos e usa só a biblioteca padrão do Python.

Postos de combustível, igrejas e mercados da aba Abrigo vêm do OpenStreetMap (© colaboradores do OpenStreetMap, licença ODbL), em `dados/locais_osm.json`. Para atualizar, rode a consulta Overpass descrita no topo de `dados/gerar_locais_osm.mjs`, salve a resposta e rode `node dados/gerar_locais_osm.mjs <resposta.json>` em `elo/`; depois gere as páginas de novo. São locais de referência, sem confirmação de que acolhem pessoas.

Os chamados de ajuda das abas Mapa e Info do gestor são fictícios, gerados por `node dados/gerar_chamados_exemplo.mjs` (rodar em `elo/`) em `public/dados/exemplo/chamados.json`. O formato (protocolo, bairro, tipo, prioridade, status, pessoas) é uma proposta para a integração com a triagem por WhatsApp; para usar dados reais, troque a origem em `public/js/chamados.js`.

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

O servidor roda de graça num Worker da Cloudflare (pasta `cloudflare/`), sempre ligado, em `https://elo-pelotas.<sua-conta>.workers.dev`. As rotas são as mesmas do servidor Node (`server/api.js`); os arquivos do app (`public/`) saem direto da Cloudflare; alertas, abrigos, nível, cache das fontes e resumos à espera ficam num banco D1. A cada 10 minutos uma tarefa agendada lê FURG e INMET.

Primeira vez (dentro de `elo/cloudflare`):

```
npm install
npx wrangler login                 # abre o navegador para entrar na conta Cloudflare
npm run criar-banco                # copie o database_id que aparecer para wrangler.jsonc
npx wrangler secret put GESTOR_PIN # digite o PIN do gestor (12+ caracteres); ele fica só na Cloudflare
npx wrangler secret put OPENROUTER_API_KEY   # opcional, para o resumo por IA
npm run deploy
```

Depois, a cada mudança: `npm run deploy` (gere as páginas antes, se mexeu no protótipo). Para testar no computador com o motor da Cloudflare: `npm run dev` (PIN de teste em `.dev.vars`, que não vai para o git).

O app instalado (APK) usa esse endereço: em `apk/`, `ELO_API=https://elo-pelotas.<sua-conta>.workers.dev npm run apk`.

Segurança na Cloudflare:
- Sem `GESTOR_PIN`, ou com PIN de menos de 8 caracteres, o Worker não grava nada. Use 12 ou mais, misturando letras e números.
- Gravações e tentativas de PIN: no máximo 20 por minuto por endereço (IPv6 conta pelo /64), contadas pela própria Cloudflare (`ratelimits` em `wrangler.jsonc`).
- `TRUST_PROXY_HOPS` não vale aqui: o endereço vem do `cf-connecting-ip`, posto pela Cloudflare.
- `public/_headers` põe cabeçalhos de segurança nas páginas (política de conteúdo, sem exibição dentro de outros sites).

Limites do plano grátis: 100 mil chamadas de API por dia e 100 mil gravações no D1 por dia (sobra para a demo).

## Análise de impacto do alerta (IA)

Quando a Defesa Civil publica um alerta, o painel do gestor pede ao servidor (`POST /api/impacto`) a lista de regiões que podem ser mais afetadas. O código de `server/impacto.js` cruza:

- **o nível da água:** o previsto no alerta (campo "Nível previsto do canal") ou, sem ele, o pico provisório da estação Pelotas da FURG (explicado abaixo);
- **a altura do terreno:** `public/dados/cenario.json`, domicílios por bairro e por nível, dentro e fora do dique;
- **o histórico de alagamentos:** `public/dados/historico_alagamentos.json`, cheias e chuvas por bairro desde 2024.

Inundação lista os bairros com domicílios de terreno até o nível ou que alagaram na cheia de 2024, primeiro os que mais alagaram em 2024. Os que alagaram entram mesmo com o terreno acima do nível: Vila Peres, por exemplo, alagou a cerca de 19 m, por outro curso d'água. Chuva intensa lista bairros e regiões com alagamento por chuva registrado. Vendaval não tem histórico por bairro, e a análise diz isso. A IA só escreve a explicação a partir desses fatos; o código confere os números (se falhar duas vezes, entra um texto montado pelo sistema) e o gestor aprova (`POST /api/impacto/aprovar`). A análise aprovada fica em `estado.impactos` e aparece para o cidadão dentro do alerta, inclusive sem internet, com a indicação de se o local dele está ou não na lista.

**Pico provisório e leitura parada.** Sem nível previsto no alerta, a análise usa o maior nível medido pela FURG desde o início do alerta (a leitura de até 1 hora antes conta), não a leitura de agora, que oscila com vento e maré. Esse valor é um piso: o pico real pode ser maior, e o texto diz isso ao gestor e ao cidadão. O servidor guarda o pico de cada alerta de inundação em `estado.picos_furg`, porque a FURG só mantém 5 dias, e o atualiza a cada leitura nova. Se o pico subir a ponto de mudar a faixa de nível usada, o painel do gestor avisa para gerar a análise de novo; o cidadão continua vendo a versão aprovada até a nova ser aprovada. O nível previsto pela Defesa Civil sempre substitui o pico provisório.

O leitor da FURG também lê a série de 5 dias (`/dados/sensor_7/grafico`). Quando o mesmo valor se repete 4 vezes seguidas (2 horas), o sensor é marcado como parado: a API continua carimbando horários novos, então só a repetição mostra a parada. A leitura parada não entra na análise nem no pico, e o painel mostra "sensor parado" com o horário da última leitura real.

O botão "Receber alerta simulado (CAP)" na aba Situação do gestor gera um alerta no formato CAP, o padrão dos alertas públicos, marcado como exercício (`status=Exercise`), com nível previsto de 2,8 m.

**Mapa de risco do cidadão:** a aba Mapa pinta cada bairro numa escala única de risco de alagamento (`public/js/risco.js`): *risco alto agora* (o nível em vigor chega a casas fora do dique), *risco se o dique falhar* (só casas atrás do dique abaixo do nível), *já alagou antes* (alagou em 2024 ou tem registro no histórico) e *sem histórico de alagamento*. O nível em vigor de cada bairro é o previsto no alerta de inundação vigente que o cobre; sem nível no alerta, o pico provisório da FURG desde o início dele; sem alerta, o maior nível medido pela FURG nas últimas 24 horas (`/api/ao-vivo` → `furg.maximo_24h`). O cartão "Seu local" acima do mapa diz a classe do local da pessoa e de onde veio o nível; com GPS ou rua escolhida, o mapa centraliza no ponto azul. A camada "Histórico de alagamentos" do Diogo fica desligada no cidadão; ligada, ela substitui a escala de risco no mapa.

**Caso de teste para a apresentação:** na aba Info do gestor, o bloco "Caso de teste: hoje e a cheia de 2024" (`public/js/casoteste.js`, `server/casoteste.js`, rota `GET /api/caso-teste?data=hoje|AAAA-MM-DD`) roda a mesma análise dos alertas de inundação, só com o nível do canal, a altura do terreno e o dique. "Hoje" usa o maior nível válido medido pela FURG nas últimas 24 horas (com o canal baixo, a área de risco fica vazia); "Cheia de 2024" usa o nível publicado num dia da cheia e compara a área de risco com a lista oficial de áreas alagadas, num mapa e numa tabela por bairro. Roteiro e números em [CASO-TESTE-CHEIA-2024.md](CASO-TESTE-CHEIA-2024.md).

**Auditoria com a cheia de maio de 2024:** [AUDITORIA-CHEIA-2024.md](AUDITORIA-CHEIA-2024.md) mostra os resultados. `dados/auditar_cheia_2024.py` confere a tabela do cenário contra os dados brutos e testa a análise contra a lista oficial de alagados. `dados/replay_cheia_2024.mjs` roda o fluxo completo (alerta, IA, aprovação, cidadão) com o nível de 2024 e devolve a lista de alertas original no fim.

## Regras do produto

- O código faz as contas, a IA só escreve, o código confere cada número e uma pessoa aprova.
- O app nunca diz que alguém ou algum lugar está seguro.
- Toda informação mostra quando foi atualizada.
- A rua e a localização do morador ficam só no aparelho.
- Os níveis das estações têm referências diferentes e não são comparados entre si.

## Limites conhecidos

- As alturas vêm do modelo de terreno de 2015 do kit; a referência vertical não foi confirmada.
- A contagem por nível é por altura do terreno, não uma mancha de inundação.
- Pontos de apoio sugeridos são escolas fora da área baixa, não abrigos oficiais.
- Fora de `127.0.0.1` o app precisa de HTTPS para funcionar offline no celular.
