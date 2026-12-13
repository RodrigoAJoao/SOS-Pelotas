# Skills e agentes do grupo

Tudo nesta pasta vale para quem abrir o repositório no Claude Code. Não precisa instalar nada: as skills e os agentes são carregados sozinhos. Os dois plugins do `settings.json` são oferecidos para instalar quando você confiar na pasta.

## Plugins (instalação oferecida ao abrir o projeto)

| Plugin | Para quê |
|---|---|
| `impeccable` | Design de interface: `/impeccable critique`, `/impeccable audit`, `/impeccable polish` |
| `context7` | Documentação atual de bibliotecas (MapLibre, PocketBase, rasterio). Precisa autorizar uma vez pelo `/mcp` |

## Skills (`.claude/skills/`)

| Área | Skills |
|---|---|
| Frontend e UI | `frontend-patterns`, `frontend-design-direction`, `make-interfaces-feel-better`, `design-system`, `frontend-a11y` |
| Testar web e celular | `browser-qa`, `e2e-testing`, `click-path-audit` |
| Servidor e API | `api-design`, `backend-patterns`, `security-review`, `error-handling` |
| Hospedar | `deployment-patterns`, `docker-patterns` |
| Linguagens | `typescript-patterns`, `python-patterns` (scripts de dados) |
| Jeito de trabalhar | `search-first` (procurar pacote pronto antes de escrever), `verification-loop` (conferir antes de dizer pronto), `resolving-merge-conflicts`, `find-skills` |
| Documentos | `markitdown` (PDF do boletim e outros documentos para texto) |

O Claude escolhe a skill sozinho pela descrição. Também dá para pedir pelo nome: "use a skill browser-qa".

## Agentes (`.claude/agents/`)

| Agente | Quando usar |
|---|---|
| `planner` | Antes de uma parte grande |
| `code-reviewer` | Depois de terminar uma mudança |
| `typescript-reviewer` / `python-reviewer` | Revisão específica da linguagem |
| `security-reviewer` | Servidor, upload do boletim, chave da IA, dados do kit |
| `build-error-resolver` | Build quebrou |
| `e2e-runner` | Testar o fluxo do morador e do gestor de ponta a ponta |
| `a11y-architect` | Acessibilidade das telas |
| `performance-optimizer` | App lento no celular ou no mapa |

Exemplo: "use o agente code-reviewer no que eu mudei".

## Origem

As skills e os agentes vêm do ECC (github.com/affaan-m/ECC, licença MIT, ver `LICENSE-ECC`), exceto `markitdown` (MIT), `resolving-merge-conflicts` e `find-skills`. Foram copiados sem o plugin inteiro do ECC, que traz 26 hooks e regras de fluxo que atrasariam o hackathon.
