# Elo

App de informação em emergência climática para Pelotas (HackaPel 2026). O morador vê a situação da rua dele, com ou sem internet; a Defesa Civil vê quantas casas cada nível de água alcança e publica alertas.

## Rodar

Precisa só do Node 22. Não há dependências para instalar.

```
cd elo
npm start
```

- Abre em `http://127.0.0.1:8787`. Link direto do morador: `http://127.0.0.1:8787/?p=cidadao-app`.
- O painel do gestor não tem senha: use o servidor só no próprio computador (127.0.0.1) ou numa rede de confiança.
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

A camada "Histórico de alagamento" do mapa está vazia de propósito: os dados dela serão definidos depois. Para preenchê-la, troque o `[]` de `geo.flood` no `desmembrar-elo.mjs` pela lista de caminhos SVG na projeção do mapa (`x=(lon+52.477)*4340`, `y=(-31.635-lat)*5100`). O script `dados/gerar_mapa_alagamento.py` gera uma opção a partir dos endereços alagados em 2024, mas não está ligado.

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
