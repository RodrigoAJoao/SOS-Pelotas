<p align="center">
  <img src="sos-pelotas/public/icones/icone-512.png" alt="Ícone do SOS Pelotas" width="120">
</p>

<h1 align="center">SOS Pelotas</h1>

<p align="center"><b>Equipe Pastel de Santa Clara</b> · HackaPel 2026</p>

<p align="center">
  Alertas de enchente e vendaval, guia até o abrigo e painel da Defesa Civil para Pelotas (RS).<br>
  Funciona sem internet depois da primeira abertura.
</p>

<p align="center">
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=000">
  <img alt="HTML5" src="https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=fff">
  <img alt="CSS3" src="https://img.shields.io/badge/CSS3-1572B6?logo=css&logoColor=fff">
  <img alt="Node.js 22" src="https://img.shields.io/badge/Node.js-22-5FA04E?logo=nodedotjs&logoColor=fff">
  <img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare_Workers-F38020?logo=cloudflareworkers&logoColor=fff">
  <img alt="Cloudflare D1" src="https://img.shields.io/badge/Cloudflare_D1-F38020?logo=cloudflare&logoColor=fff">
  <img alt="PWA" src="https://img.shields.io/badge/PWA-5A0FC8?logo=pwa&logoColor=fff">
  <img alt="Capacitor" src="https://img.shields.io/badge/Capacitor-119EFF?logo=capacitor&logoColor=fff">
  <img alt="Android" src="https://img.shields.io/badge/Android-34A853?logo=android&logoColor=fff">
  <img alt="MapLibre GL" src="https://img.shields.io/badge/MapLibre_GL-396CB2?logo=maplibre&logoColor=fff">
  <img alt="OpenStreetMap" src="https://img.shields.io/badge/OpenStreetMap-7EBC6F?logo=openstreetmap&logoColor=fff">
  <img alt="Python" src="https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=fff">
</p>

<p align="center">
  <a href="https://sos.pelotas.workers.dev"><b>App do cidadão</b></a> ·
  <a href="https://sos-gestor.pelotas.workers.dev"><b>Painel da Defesa Civil</b></a> ·
  <a href="sos-pelotas/README.md">Guia técnico</a> ·
  <a href="pitch/SOS-Pelotas-pitch-HackaPel-2026.pdf">Pitch</a>
</p>

---

Projeto da equipe **Pastel de Santa Clara** no **HackaPel 2026**, desafio *Pelotas Resiliente*.

## Funcionalidades

**Cidadão** — Alertas, Mapa, Contatos e Abrigo
- Alertas da Defesa Civil e avisos do INMET para o local da pessoa, com a hora da última atualização.
- Mapa offline de Pelotas com a área do aviso em vigor, o histórico de alagamentos desde 2024 e os locais de apoio.
- Guia até o local de apoio mais perto, a pé ou de carro, com o caminho pelas ruas calculado no aparelho.
- Compartilhamento opcional da posição com a Defesa Civil durante o trajeto.
- Orientações de inundação e vendaval (antes, durante e depois) e telefones de emergência.

**Defesa Civil** — Alertas, Histórico, Mapa, Análise, Trajetos, Métricas e Apoio
- Publica, atualiza e encerra alertas; um aviso do INMET vira alerta com um botão.
- Nível do canal ao vivo (FURG) e avisos do INMET, lidos a cada 10 minutos.
- Análise de impacto de cada alerta: bairros e domicílios ao alcance do nível previsto, com texto da IA conferido pelo código e aprovado por uma pessoa.
- Trajetos de quem compartilhou a posição, com o retorno de chegada ou encerramento, e métricas de uso anônimas.

**Princípios**
- O código faz as contas, a IA só escreve, o código confere e uma pessoa aprova.
- O app nunca diz que alguém ou algum lugar está seguro.
- A localização do morador fica no aparelho; só sai se ele ligar o compartilhamento.

## Arquitetura

```
prototipo/prototipo.html ──npm run paginas──▶ public/  (site, PWA e conteúdo do APK)
                                                  │
                       ┌──────────────────────────┴──────────────────────────┐
              Cloudflare Worker "sos"                        Cloudflare Worker "sos-gestor"
              cidadão · só leitura · cron 10 min             painel · gravação com PIN
                       └──────────────┬──────────────────────────────────────┘
                                      ▼
                    Cloudflare D1 · alertas, abrigos, nível, trajetos
```

- Sem etapa de build: JavaScript puro no navegador e Node 22 no servidor, sem dependências de execução.
- As rotas da API (`server/api.js`) são as mesmas no servidor Node local e nos Workers.
- O APK (Capacitor) leva o app inteiro dentro e conversa com `https://sos.pelotas.workers.dev`.

**Fontes de dados:** FURG (nível do canal), INMET (avisos), material do HackaPel (modelo de terreno e áreas baixas), Censo 2022 do IBGE (domicílios e endereços), OpenStreetMap (ruas e locais, licença ODbL) e notícias públicas (histórico de alagamentos).

## Como usar

Requer [Node.js 22](https://nodejs.org). Todos os comandos rodam em `sos-pelotas/`.

| Comando | O que faz |
|---|---|
| `npm run start:sem-ia` | Servidor local em http://127.0.0.1:8787 (gestor em `/?p=gestor`) |
| `npm start` | O mesmo, com IA (lê `OPENROUTER_API_KEY` de `secret.env` na raiz) |
| `npm test` | Testes do servidor, do Worker e dos módulos do app |
| `npm run paginas` | Gera `public/index.html`, `morador.html` e `gestor.html` a partir do protótipo |
| `npm run deploy` | Gera as páginas e publica os dois Workers na Cloudflare |
| `npm run apk` | Gera o APK em `apk/SOS-Pelotas.apk` |

- **Publicar:** na primeira vez, em `sos-pelotas/cloudflare/`: `npm install`, `npx wrangler login` e `npx wrangler secret put GESTOR_PIN --env gestor` (12 caracteres ou mais).
- **APK:** precisa do Android SDK (`ANDROID_HOME`), Java 21 e `npm install` em `sos-pelotas/apk/`. No iPhone, use o PWA: Safari → "Adicionar à Tela de Início".
- **Mudar o app:** o código fica em `public/js/` e os ajustes das páginas em `gerar-paginas.mjs`. Não edite as três páginas geradas à mão.

Detalhes de segurança, dados e cada módulo estão no [guia técnico](sos-pelotas/README.md).

## Estrutura

```
sos-pelotas/          o app
├── prototipo/        protótipo original, fonte das páginas
├── gerar-paginas.mjs gerador das páginas
├── public/           páginas, módulos (js/), dados e mapa offline
├── server/           servidor Node, rotas, IA e testes
├── cloudflare/       Workers e banco D1
├── apk/              projeto Android (Capacitor)
└── dados/            scripts que geram as tabelas de public/dados/
docs/                 planejamento, wireframe e provas de conceito
pitch/                slides e kit da demo no Android
material-hackapel/    material de apoio do evento
```

## Limitações

- As alturas vêm do modelo de terreno de 2015 do kit, e a contagem por nível é por altura do terreno, não uma mancha de inundação.
- Locais de apoio sugeridos não são abrigos oficiais; o histórico de alagamentos cobre só eventos com fonte pública.
- Os chamados de ajuda do painel são dados de exemplo.
- O APK é uma versão de teste, sem assinatura de loja.

## Equipe Pastel de Santa Clara

- Diogo Pereira Ribeiro
- Jonas Manfroi Roy
- Lucas Kayser Vincensi
- Marcos Vinícius Martins Cardoso
- Rodrigo Aschidamini João
