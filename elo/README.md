# Elo

App de informação em emergência climática para Pelotas (HackaPel 2026). O morador vê a situação da rua dele, com ou sem internet; a Defesa Civil vê quantas casas cada nível de água alcança e publica alertas.

## Rodar

Precisa só do Node 22. Não há dependências para instalar.

```
cd elo
npm start
```

- Abre em `http://127.0.0.1:8787`. Link direto do morador: `http://127.0.0.1:8787/?p=cidadao-app`.
- O PIN do gestor aparece no console ao iniciar. Para fixar um: variável `GESTOR_PIN`.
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

Depois, a camada "Alagou em 2024" do mapa (células de cerca de 44 m com endereços da lista oficial de alagados, só dentro dos bairros):

```
python -I gerar_mapa_alagamento.py
cd .. && node desmembrar-elo.mjs ../Elo-Seguranca.html public
```

Ela substitui os 28 polígonos desenhados à mão do KMZ de complementação, que avançavam sobre a Laguna e o Canal São Gonçalo.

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
