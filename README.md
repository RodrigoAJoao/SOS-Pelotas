# SOS Pelotas

App de informação para emergências climáticas em Pelotas (RS): enchente e vendaval. O morador vê os alertas e a situação do lugar onde mora, com ou sem internet; a Defesa Civil publica alertas, vê quantas casas cada nível de água alcança e organiza os pontos de apoio.

Feito pela equipe **Pastel de Santa Clara** no **HackaPel 2026**, desafio *Pelotas Resiliente*.

| | Endereço |
|---|---|
| App do cidadão (site e PWA) | **https://sos.pelotas.workers.dev** |
| Painel da Defesa Civil (gestor) | **https://sos-gestor.pelotas.workers.dev** (gravar exige o PIN do gestor) |
| APK Android | gerado por `npm run apk` (ver [Gerar o APK](#gerar-o-apk-android)) |

---

## O que o app faz

**Cidadão** (abas Alertas, Mapa, Contatos e Abrigo)
- Alertas da Defesa Civil para o local escolhido, com a hora da última atualização e notificações.
- "Minha localização": escolher o bairro ou marcar o ponto no mapa (arrastar, zoom de pinça, GPS); a rua e o bairro do ponto aparecem na tela. A localização fica só no aparelho.
- Mapa com a área do alerta em vigor, o histórico de alagamentos desde 2024 (com seletor de período) e os locais de apoio.
- Orientações fixas de inundação e vendaval (antes, durante e depois) e telefones de emergência.
- Funciona sem internet depois da primeira abertura (cópia offline no PWA e no APK).

**Gestor / Defesa Civil** (abas Situação, Mapa, Apoio, Histórico e Info)
- Publica, atualiza e encerra alertas de inundação e vendaval; aviso do INMET vira alerta com um botão.
- Nível do canal ao vivo (estação da FURG) e avisos do INMET para Pelotas, lidos a cada 10 minutos.
- Análise de impacto de cada alerta: bairros e domicílios ao alcance do nível previsto, com texto escrito por IA, conferido pelo código e aprovado por uma pessoa antes de publicar.
- Pontos de apoio e abrigos, chamados de ajuda (dados de exemplo) e histórico de alagamentos.

**Regras do produto**
- O código faz as contas, a IA só escreve, o código confere cada número e uma pessoa aprova.
- O app nunca diz que alguém ou algum lugar está seguro.
- Toda informação mostra quando foi atualizada.
- A rua e a localização do morador ficam só no aparelho.

---

## Como funciona

```
 prototipo/prototipo.html ──(npm run paginas)──▶ public/ (index, morador, gestor + js/)
                                                     │
                     ┌───────────────────────────────┼──────────────────────────────┐
                     ▼                               ▼                              ▼
          Site e PWA (navegador)            APK Android (Capacitor)        Servidor local (Node)
                     │                               │                              │
                     └──────────────┬────────────────┘                              │
                                    ▼                                               │
     Cloudflare Workers: sos (cidadão, só lê) e sos-gestor (painel, com PIN)        │
                                    │        mesmas rotas: server/api.js ◀──────────┘
                                    ▼
             Banco D1 (alertas, abrigos, nível, cache das fontes, análises)
                                    ▲
               a cada 10 min: FURG (nível do canal) e INMET (avisos)
```

- **Sem build e sem dependências** no app e no servidor: JavaScript puro e Node 22.
- As três páginas do app são **geradas** a partir do protótipo original por `gerar-paginas.mjs`, que aplica os ajustes (tema, módulos novos, correções). Não edite `public/index.html`, `morador.html` e `gestor.html` à mão.
- O servidor Node (`server/`) e o Worker da Cloudflare (`cloudflare/`) usam o mesmo módulo de rotas, `server/api.js`.

**Fontes de dados**
- Nível do canal: estação Pelotas da FURG (ao vivo).
- Avisos meteorológicos: INMET.
- Altura do terreno, áreas baixas e domicílios: material de apoio do HackaPel (modelo de terreno de 2015, áreas do Decreto 25) e Censo 2022 (IBGE).
- Locais de referência (postos, igrejas, mercados): OpenStreetMap (© colaboradores do OpenStreetMap, licença ODbL).
- Histórico de alagamentos: notícias e registros públicos, cada evento com fonte.

---

## Estrutura do repositório

```
.
├── sos-pelotas/            o app (guia técnico: sos-pelotas/README.md)
│   ├── prototipo/          protótipo original: fonte das páginas geradas
│   ├── gerar-paginas.mjs   gerador das páginas
│   ├── public/             o app servido (páginas, js/, dados/, PWA)
│   ├── server/             servidor Node, rotas (api.js), IA e testes
│   ├── cloudflare/         Worker da Cloudflare e banco D1
│   ├── apk/                projeto Android (Capacitor)
│   ├── dados/              scripts que geram as tabelas de public/dados/ (precisam do kit completo do evento)
│   └── data/               estado local do servidor e fixtures dos testes
├── docs/
│   ├── planejamento/       brainstorm, plano final, wireframe e imagens
│   └── prototipos/         provas de conceito em HTML
├── pitch/                  apresentação (PDF, PPTX e script que gera os slides)
└── material-hackapel/      material de apoio do evento (dados SHP, MDT, áudios)
```

---

## Rodar no computador

Precisa só do [Node.js 22](https://nodejs.org) ou mais novo. Não há nada para instalar.

```bash
cd sos-pelotas
npm run start:sem-ia
```

Abra **http://127.0.0.1:8787** (app do cidadão) ou **http://127.0.0.1:8787/?p=gestor** (painel do gestor).

- No próprio computador, o gestor grava sem PIN. Para testar com PIN: `GESTOR_PIN=um-pin-de-12-caracteres npm run start:sem-ia`.
- Com IA: crie `secret.env` na raiz do repositório com `OPENROUTER_API_KEY=...` (e, se quiser, `AI_MODEL=...`) e rode `npm start`. Sem chave, os textos saem de um modelo fixo. O `secret.env` não vai para o git.
- Para abrir no celular na mesma rede, use `HOST=0.0.0.0` com `GESTOR_PIN` de 8 ou mais caracteres; fora do `127.0.0.1` o modo offline precisa de HTTPS.
- Os exemplos com variável (`GESTOR_PIN=... npm run ...`) são para Linux e macOS. No PowerShell (Windows): `$env:GESTOR_PIN='...'; npm run start:sem-ia`.

### Testes

```bash
cd sos-pelotas
npm test
```

### Mudar o app

1. O código novo fica em `sos-pelotas/public/js/` e os ajustes das páginas em `sos-pelotas/gerar-paginas.mjs`.
2. Gere as páginas de novo: `npm run paginas` (em `sos-pelotas/`).
3. Rode `npm test` e confira no navegador.

---

## Publicar na Cloudflare

São dois Workers com o mesmo código e o mesmo banco D1, de graça:

| Worker | Endereço | Papel |
|---|---|---|
| `sos` | https://sos.pelotas.workers.dev | Cidadão. Sem PIN, só lê; o painel do gestor não abre nele. Lê FURG e INMET a cada 10 minutos. |
| `sos-gestor` | https://sos-gestor.pelotas.workers.dev | Painel do gestor. Grava com o PIN. |

Primeira vez (em `sos-pelotas/cloudflare/`):

```bash
npm install
npx wrangler login
npx wrangler secret put GESTOR_PIN --env gestor          # 12 caracteres ou mais
npx wrangler secret put OPENROUTER_API_KEY --env gestor  # opcional, para a IA
```

Depois, a cada mudança (em `sos-pelotas/`):

```bash
npm run deploy
```

Isso gera as páginas e publica os dois Workers. O banco D1 e os detalhes de segurança estão no [guia técnico](sos-pelotas/README.md#publicar-na-cloudflare).

---

## Gerar o APK (Android)

Precisa do [Android SDK](https://developer.android.com/studio) (variável `ANDROID_HOME`) e de Java 21. Na primeira vez, `npm install` em `sos-pelotas/apk/`. Depois, em `sos-pelotas/`:

```bash
npm run apk
```

Funciona no Linux e no Windows. O APK sai em **`sos-pelotas/apk/SOS-Pelotas.apk`** (é esse arquivo que vai para os celulares) e conversa com `https://sos.pelotas.workers.dev`. Publique o servidor antes (`npm run deploy`) para os dois estarem na mesma versão. No iPhone, o caminho é o PWA: abrir o site no Safari e "Adicionar à Tela de Início".

---

## Limites conhecidos

- As alturas vêm do modelo de terreno de 2015 do kit; a referência vertical não foi confirmada.
- A contagem por nível é por altura do terreno, não uma mancha de inundação.
- Pontos de apoio sugeridos são escolas fora da área baixa, não abrigos oficiais.
- O histórico de alagamentos é incompleto (só eventos com fonte pública), e o app diz isso na tela.
- Os chamados de ajuda do painel do gestor são fictícios.
- O APK é de teste (debug, sem assinatura de loja).

---

## Equipe

Diogo Pereira Ribeiro, Jonas Roy, Lucas Kayser Vincensi e Rodrigo João.
