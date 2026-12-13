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
