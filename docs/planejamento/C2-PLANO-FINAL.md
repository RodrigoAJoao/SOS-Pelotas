# C2 final: Elo com o fluxo de IA

> HackaPel 2026, Pelotas Resiliente. Versão de 12/12/2026, 22h. A versão das 19h ficou guardada em `C2-PLANO-FINAL-versao-anterior.md`. As partes 1 a 3 são o fluxo de IA escrito pelo grupo. **Medido** marca o que foi conferido hoje nos arquivos do kit. **Confirmar** marca o que depende de mentor, de teste ou de fonte que não foi aberta.

## Resumo

- **Produto:** o Elo tem dois lados. O morador abre o app, mesmo sem internet, e vê a situação da rua dele, o que fazer, para onde ir e quem chamar. A Defesa Civil vê no painel quantas casas, UBS e escolas cada nível da água atinge, por bairro.
- **Regra da IA:** o código faz as contas, a IA lê e escreve, e uma pessoa aprova o que vai para a população.
- **Fluxo:** dados preparados uma vez (parte 1), dados que entram durante o uso (parte 2) e quatro funções de IA (parte 3).
- **Ordem recomendada:** funções 1 e 2 primeiro; a 4 quando a tabela por endereço estiver pronta; a 3 como exemplo ou slide. As quatro continuam descritas aqui, e a decisão é do grupo.
- **Onde a IA roda:** num notebook da equipe ou hospedada. Só o servidor chama a IA, então trocar de lugar é mudar um endereço (seção 7).
- **Medido hoje no kit (seção 4):** o modelo de terreno já vem com versões reduzidas; o arquivo não declara a referência de altura, mas o terreno bate com a cheia de 2024 fora do dique; 1.360 endereços alagados em 2024 ficam acima de 5 m e não têm relação com o nível da lagoa.
- **Prazo:** entregas em 13/12 às 15h30, segundo o Notion. O evento termina às 20h.

## 1. O que mudou nesta versão

- **Entrou** o fluxo de IA em três partes, com as quatro funções (seções 3 a 6), e a hospedagem da IA (seção 7).
- **A previsão por IA continua fora.** O nível previsto vem do boletim da FURG; a IA só lê o boletim.
- **Voltou o mapa por nível**, feito com o modelo de terreno (MDT). A versão anterior deixava isso para depois por causa do tamanho do arquivo e da referência de altura. As medições da seção 4 reduzem os dois riscos.
- **O protótipo `Elo-Seguranca.html` (hoje `sos-pelotas/prototipo/prototipo.html`) é a base.** A seção 9 lista o que ele já tem e o que falta.
- **Saíram** o pedido de ajuda estruturado por IA e a comparação com o `PLANO-HACKAPEL.md` completo. Estão na versão anterior.

## 2. O produto

**Em uma frase:** o alerta oficial avisa; o Elo mostra a cada pessoa, mesmo sem internet, se a rua dela entra na área atingida, o que fazer e para onde ir, e mostra à Defesa Civil os números por bairro.

| Tipo de evento | O que o morador vê | De onde vem |
|---|---|---|
| Cheia | "Sua rua alaga a partir de X m; a previsão é Y m", ponto de apoio fora da área atingida, protocolo e telefones | Tabela por endereço (parte 1) e nível do boletim (função 1) |
| Alagamento por chuva | "Esta área alagou em 2024", protocolo e telefones. Sem estimativa por nível | Lista de endereços alagados do kit |
| Vendaval, tornado ou granizo | Aviso do INMET para a cidade, protocolo ("banheiro ou cômodo pequeno sem janela") e telefones. Sem mapa de risco | Feed do INMET |

Cuidados que valem para tudo:
- nunca dizer "você está seguro";
- toda informação mostra quando foi atualizada;
- o vermelho ("saia agora") só sai pela Defesa Civil;
- sem cadastro;
- "ponto de apoio sugerido" enquanto não houver lista oficial de abrigos.

## 3. Visão geral do fluxo

```
 PARTE 1 · PREPARAÇÃO (Python, roda 1 vez no notebook)
   planilha IBGE + mapa de altura + KMLs  ─▶  arquivos prontos (endereços, manchas, tabelas)
                                                  │
 PARTE 2 · DADOS AO VIVO (servidor)               ▼
   INMET (automático) · boletim FURG (upload)  ─▶  servidor (PocketBase)  ◀─▶  app e painel
   nível observado e abrigos (digitados)            │
                                                    ▼
 PARTE 3 · IA (Ollama + Qwen3, notebook da equipe ou hospedada)
   ler boletim · resumo da situação · relatório do gestor · relatório do morador
```

## 4. Parte 1: preparação dos dados

Cinco scripts em Python, numa pasta `dados/`. Rodam uma vez e geram arquivos que o app e o painel só leem.

| Script | Entra | Faz | Sai |
|---|---|---|---|
| `1_enderecos.py` | `residenciais_totais_Pelotas_IBGE_2022.xlsx` | Limpa os dados, separa casas, comércio, saúde e ensino, e guarda o bairro | Arquivo de endereços com coordenadas |
| `2_manchas.py` | `mdt_50cm_2015_mosaico32bts.tif` | Reduz a resolução para 1 ou 2 m, para caber na memória. Para cada nível de 1,0 a 4,0 m (de 10 em 10 cm), marca o terreno abaixo do nível **ligado à lagoa ou ao canal** e transforma em polígono | Uma mancha por nível, empacotada para o mapa (tippecanoe → PMTiles) |
| `3_nivel_por_endereco.py` | Endereços e manchas | Guarda para cada endereço **um único número: "alaga a partir de X m"**. Faz o mesmo para UBS, escolas e hospitais | Tabela pequena, que o app leva offline |
| `4_tabela_bairros.py` | Resultado do 3 | Conta, para cada bairro e cada nível, quantas casas, UBS e escolas ficam na mancha | Tabela pronta para o painel responder na hora |
| `5_teste_2024.py` | Mancha de 2,88 m e mancha real de 2024 do kit (ver correções 5 e 6 abaixo) | Compara as duas | Uma porcentagem, por exemplo "cobrimos X% da área que alagou", e um mapa para o pitch |

O script 3 é o que deixa tudo leve. Como cada casa tem só o número "alaga a partir de X m", o grau de risco vira a comparação "nível previsto ≥ X", que roda no celular sem internet.

**Ferramentas:** rasterio, NumPy, SciPy, GeoPandas e tippecanoe. Todas são livres.

### Medido no kit (12/12, 21h40)

Leitura do cabeçalho do MDT e da altura do terreno em cada endereço das planilhas, em Python puro.

| Item | Resultado |
|---|---|
| Tamanho do MDT | 62.742 × 37.476 pixels de 0,5 m (31,4 × 18,7 km). Aberto inteiro ocupa 9,4 GB de memória |
| Versões reduzidas | O arquivo `.ovr` do kit (295 MB) traz 8 versões prontas: 1 m, 2 m, 4 m, 8 m e menores. A de 2 m ocupa 588 MB de memória; a de 1 m, 2,35 GB |
| Como foram reduzidas | Por amostragem (vizinho mais próximo), não por média |
| Água | A lagoa e o canal não têm altura: aparecem como "sem dado" (valor 3,4e38), junto com tudo o que ficou fora do levantamento. Cerca de dois terços do retângulo estão sem dado |
| Referência de altura | O arquivo declara a referência vertical como "unknown" |
| Projeção | MDT em WGS 84 / UTM 22S; cotas do decreto em SIRGAS 2000 / UTM 22S. Na prática coincidem |
| Cobertura | 155.542 dos 165.896 domicílios têm altura. 7.771 ficam fora da área do MDT e 2.583 caem em pixel sem dado |
| MDT × cota de 4 m do decreto | 38.447 domicílios com terreno até 4,00 m no MDT; 38.166 dentro dos polígonos do decreto |
| MDT × cota de 2 m do decreto | 10.547 no MDT; 7.410 nos polígonos |
| Alagados em 2024, fora do dique | 5.615 endereços. 98% têm terreno até 3,12 m; o 1% mais alto começa em 3,24 m |
| Alagados em 2024, atrás do dique | 4.659 endereços, 2.733 deles no Fragata. 99% têm terreno até 4,10 m |
| Alagados em 2024, acima de 5 m | 1.360 endereços, a maioria por volta de 19 m. Concentram-se na Vila Peres (443), em Três Vendas (610) e na Vila Jacob Brod (165) |
| Navegantes e Fátima | Terreno por volta de 2 m, atrás do dique. Navegantes tem 43 endereços na lista de alagados; Fátima, nenhum |
| Sem considerar o dique | 29.506 domicílios têm terreno até 3,12 m, 24.314 deles atrás do dique. A lista de alagados de 2024 tem 11.915 endereços |

Ressalvas da medição:
- A lista de alagados tem 11.915 endereços, dos quais 10.680 são domicílios. Não é o mesmo universo dos 165.896 domicílios do IBGE.
- O valor de 3,12 m vem da imprensa e é da régua do São Gonçalo.
- Se a lista de 2024 foi feita a partir do próprio MDT, o teste é circular. **Confirmar** com quem montou o kit.

### O que isso muda nos scripts

1. **O script 2 não precisa reduzir o arquivo de 1,1 GB.** Pode abrir direto a versão de 2 m ou a de 1 m. Numa leitura reduzida, o rasterio usa essas versões sozinho. Não testado: não há rasterio na máquina onde a medição rodou.
2. **"Ligado à lagoa" vira "ligado a célula sem dado".** Conferir no mapa se alguma mancha entra pela borda do levantamento onde não há água.
3. **Conferir o dique na versão reduzida.** Como a redução foi por amostragem, um trecho estreito do dique pode sumir na versão de 2 m. Teste prático: se a mancha de 3,1 m cobrir o Navegantes e a Fátima inteiros, o dique sumiu; usar a versão de 1 m.
4. **A referência de altura parece compatível.** Fora do dique, os endereços alagados em 2024 chegam até cerca de 3,2 m de terreno, perto do pico de 3,12 m. Isso indica diferença de poucos decímetros entre a régua e o MDT. Não substitui a resposta dos mentores.
5. **O script 5 deve comparar com 3,1 m, não com 2,88 m, e por endereço.** 2,88 m foi a marca de 1941. O pico de 2024 foi de cerca de 3,12 m em 27/05 (uma fonte dá 3,06 m). Com 2,88 m ficam de fora 756 endereços a mais. O kit não traz a mancha de 2024 como polígono: traz a lista de 11.915 endereços, em pontos, e 28 polígonos de complementação.
6. **O teste de 2024 não chega a 100%, e isso não é erro do modelo.** Os 1.360 endereços acima de 5 m não podem ter alagado pelo nível da lagoa; o mais provável é chuva ou arroio. O teto de cobertura por nível é 89% dos endereços. Medir por bairro.
7. **Atrás do dique, o nível da lagoa não explica tudo.** No Fragata, um em cada dez endereços alagados tem terreno acima de 4,1 m, um metro acima do pico. Para esses bairros, o app mostra "esta área alagou em 2024" pela lista, sem estimar pelo nível.
8. **Postos de saúde e escolas:** usar os KMLs do kit (37 UBS, 6 hospitais, 102 escolas). A planilha do IBGE lista 651 "estabelecimentos de saúde" e 302 "de ensino", que incluem outros tipos.

**Plano B, sem mancha:** uma tabela com a altura do terreno de cada endereço, o rótulo "dentro ou fora do dique" dos polígonos do decreto e a marca "alagou em 2024". Fora do dique, "alaga a partir de X m" é a própria altura do terreno. Atrás do dique, o app mostra o histórico e o aviso da Defesa Civil. O script da medição já lê as alturas; a rodada inteira levou 9,5 minutos, quase tudo no teste de polígonos em Python puro.

**Atalho opcional para os scripts 2 e 3:** calcular de uma vez, para cada célula, o menor nível que a liga à água (preenchimento de depressões com a água como semente; no scikit-image, `reconstruction` com `method='erosion'`). O resultado já é o "alaga a partir de X m". Não testado.

### Números do kit para o pitch (conferidos)

- 165.896 domicílios particulares (IBGE 2022).
- 38.166 domicílios nos polígonos de cota até 4 m do decreto; 85% atrás do dique.
- 11.915 endereços na lista de alagados de 2024; 33.923 na área de risco de 07/05/2024.
- Para 64% dos domicílios abaixo de 4 m, a escola mais próxima também está abaixo de 4 m (24.340 de 38.166).
- 24 das 145 escolas, UBS e hospitais ficam abaixo da cota de 4 m.

## 5. Parte 2: dados ao vivo

| Dado | Como entra | Detalhe |
|---|---|---|
| **Avisos do INMET** | **Automático.** O servidor lê o feed a cada 15 minutos | Para cada aviso, verifica se Pelotas está na lista de municípios ou dentro do polígono. Se estiver, guarda o aviso e manda notificação para quem segue Pelotas |
| **Nível previsto** | O gestor **sobe o PDF do boletim da FURG** no painel | O servidor extrai o texto do PDF (pdftotext), a IA lê e o gestor confirma. É a função 1 |
| **Nível observado** | O gestor **digita** no painel | Mais tarde, leitura automática combinada com o SANEP ou o CIEX/FURG |
| **Abrigos** | Uma tela simples para a equipe do abrigo ("85 de 120 vagas") | A lista vem da Defesa Civil. Sem ela, a demo usa abrigos fictícios em escolas fora da cota |
| **Aparelhos por área** | Automático: quando alguém ativa os avisos, o celular se inscreve no bairro | O painel mostra só a contagem por bairro |
| **Avisos enviados** | Registrados automaticamente | Quem enviou, para qual área, quantos aparelhos alcançou |

Observações:
- **Feed do INMET:** o autor do fluxo testou em 12/12 e o feed traz polígono, municípios, severidade, início e fim. Não foi conferido de novo. O Elo já importa um aviso em XML (padrão CAP) colado pelo gestor, o que serve de reserva.
- **Notificações:** no iPhone só funcionam com o app adicionado à tela de início.
- **Aparelhos por área:** o fluxo original diz que o servidor guarda só a contagem, sem saber quem é. Para enviar a notificação, ele precisa guardar também o endereço de notificação de cada aparelho junto com o bairro. Não é nome nem telefone, mas é um identificador do aparelho. O texto de privacidade precisa dizer isso.
- **Dados simulados:** aparelhos inscritos e lotação dos abrigos são simulados na demo e levam o rótulo "simulado" na tela.

## 6. Parte 3: as quatro funções de IA

O servidor chama o **Ollama com Qwen3 de 8B**, ou de 4B se o 8B estiver lento. O Ollama aceita um formato JSON obrigatório, então a resposta volta com os campos esperados. Desligar o modo de raciocínio do Qwen3, que multiplica o tempo de resposta.

### Função 1: ler o boletim da FURG

- **Entra:** o texto do PDF.
- **Sai:** um JSON com campos fixos:

```json
{ "data_emissao": "2025-07-04", "pico_m": 1.73, "incerteza_m": 0.12,
  "data_pico": "2025-07-04T08:00", "fim_previsao": "2025-07-08",
  "referencia": "Imbituba", "tendencia": "descida" }
```

- **Conferências do código:** o pico fica entre 0 e 5 m; as datas ficam dentro de 10 dias; o número aparece escrito no texto do boletim.
- **Pessoa aprova:** o painel mostra "Novo boletim: pico de 1,73 ± 0,12 m em 04/07. Aplicar?" e só vale depois do clique.
- **Ajustes:**
  - converter "1,73" em 1.73 antes de conferir se o número está no texto;
  - se o PDF for imagem e o texto vier vazio, o gestor digita o nível;
  - **confirmar** se a referência do boletim é a mesma da régua do São Gonçalo. Se não for, somar a diferença antes de comparar com "alaga a partir de X m".

### Função 2: resumo da situação (durante o evento)

1. O **código** monta uma lista de fatos:
   - nível atual, nível previsto e tendência;
   - casas na mancha prevista;
   - os três bairros mais afetados;
   - lotação dos abrigos;
   - avisos do INMET;
   - bairros com pouca cobertura (muitas casas na mancha e poucos aparelhos inscritos).
2. A **IA** escreve de 4 a 6 linhas e até 3 sugestões. Exemplo: "Fragata tem 1.200 casas na mancha e 40 aparelhos inscritos: considerar carro de som."
3. **Conferência:** todo número do texto precisa estar na lista de fatos. Se não estiver, a IA gera de novo. Se falhar outra vez, entra um texto de modelo fixo.
4. Atualiza a cada hora ou quando algum dado muda.

- **Ajuste:** o código decide quando cabe uma sugestão (por exemplo, cobertura abaixo de um limite) e a IA só redige. A conferência de números não pega uma sugestão errada.
- **Sem as manchas prontas:** a lista de fatos usa o plano B da seção 4, ou as cotas do decreto e a lista de 2024, que já estão cruzadas.

### Função 3: relatório pós-alerta do gestor

- **O código monta as tabelas:**
  - previsão × nível real;
  - casas, UBS, escolas e bens históricos atingidos, por bairro;
  - comparação com 2024;
  - abrigos: quantos abriram, pico de lotação e duração;
  - avisos enviados e alcance;
  - onde o aviso não chegou.
- **A IA escreve** a parte narrativa de cada seção (o que aconteceu, o que funcionou, o que melhorar), seguindo um roteiro fixo.
- Sai em PDF, com a mesma conferência de números da função 2.
- **Depois do hackathon:** rascunho dos campos do FIDE, o formulário do S2iD para pedir reconhecimento federal e recursos. **Confirmar** os campos com a Defesa Civil.
- **Para a demo:** usar a cheia de 2024 como evento, que tem dado real de nível e de endereços. Abrigos e avisos seriam simulados.

### Função 4: relatório pós-alerta do morador

- O texto **não é gerado para cada pessoa**. Por evento, a IA gera uns 10 textos-base, combinando a altura estimada da água (sem água, até 20 cm, 20–50 cm, 50–100 cm, mais de 1 m) com "estava ou não na mancha de 2024".
- Cada texto se apoia **só nos documentos oficiais** carregados (Defesa Civil, Ministério da Saúde, guia de volta para casa) e cita a fonte. No fluxo original, os documentos ficam indexados com `nomic-embed-text`.
- **O gestor revisa os 10 textos** antes de liberar.
- No celular, o app só preenche os números da pessoa: "Na sua rua, a água chegou a uns 40 cm (estimativa)."
- **Ajustes:**
  - para 10 textos, basta colar os trechos oficiais no pedido à IA, sem índice;
  - estimar a altura da água só fora do dique, onde o teste de 2024 sustenta a conta. No Fragata, em Três Vendas e na Vila Peres, mostrar apenas "esta área alagou";
  - a planilha do IBGE tem a coluna `NV_GEO_COO`, com a precisão da coordenada de cada endereço. Onde a posição for aproximada, não mostrar centímetros. Coluna ainda não analisada.

Vantagens desse desenho:
- uma pessoa revisa tudo antes de chegar à população;
- não importa se mil pessoas abrem o app ao mesmo tempo;
- depois de baixado, funciona sem internet;
- nenhum dado pessoal vai para a IA.

### Ordem recomendada

| Função | Depende de | Recomendação |
|---|---|---|
| 1. Ler o boletim | Só do PDF de exemplo | **Fazer primeiro.** É independente, fácil de conferir e rende 20 segundos de demo |
| 2. Resumo da situação | Tabela por bairro, abrigos e aparelhos inscritos | **Fazer.** É a que mais atende o tema do edital (gestão pública). Tem reserva de dados |
| 4. Relatório do morador | Tabela "alaga a partir de X m" e um evento | **Fazer se a tabela por endereço ficar pronta**, com a cheia de 2024 como evento |
| 3. Relatório do gestor | Dados de um evento inteiro | **Um exemplo ou slide.** PDF, roteiro de seções e dados simulados de abrigo custam muito para a demo |

## 7. Onde a IA roda

Dá para hospedar. Quem chama a IA é o servidor, nunca o celular, e são poucas chamadas por hora.

| Opção | Custo | Item 7.4 do edital (software livre) | Observação |
|---|---|---|---|
| **A. Mesma pilha numa placa de vídeo alugada** (Ollama e Qwen num servidor) | US$ 0,27 a 0,89 por hora para 24 GB, segundo comparativos de terceiros | É o mesmo software livre em outra máquina | Pede cartão e cerca de 1 hora de alguém à vontade com terminal Linux |
| **B. Serviço que hospeda o Qwen aberto** (Groq, OpenRouter) | Plano gratuito no Groq, segundo levantamentos de terceiros | Defensável, mas é serviço de terceiro: perguntar à organização antes | Minutos para ligar. O JSON obrigatório varia por modelo: testar |
| **C. Notebook da equipe com túnel** | Zero | Limpo | Depende do notebook e do Wi-Fi do evento |
| **D. Coinpel hospeda** | — | Limpo | É a resposta para "quem mantém" no pitch |

**Recomendação:** A para a demo, com C funcionando como prova de que tudo roda local. O que é lento sem placa de vídeo é a leitura de texto longo, como o PDF do boletim e os documentos oficiais.

Para trocar de lugar sem mexer no código, usar o formato compatível com OpenAI, que o Ollama, o llama.cpp e os serviços hospedados aceitam:

```
LLM_URL=http://127.0.0.1:11434/v1     # notebook
LLM_URL=https://<servidor>/v1         # hospedado
LLM_MODEL=qwen3:8b
LLM_KEY=...                           # só no servidor, nunca no app
```

Cuidados:
- **Não expor a porta do Ollama na internet.** Ele não tem senha própria: deixar a IA na mesma máquina do servidor ou liberar só o IP dele. **Confirmar** na documentação.
- **Manter a conferência do JSON no código.** O Ollama local garante o formato; serviços hospedados nem sempre.
- **Continuar sem mandar dado pessoal à IA.** É isso que torna a hospedagem aceitável.
- **Conferir a licença do modelo** no cartão dele antes do pitch.

## 8. Garantias

| Risco | Proteção |
|---|---|
| A IA inventa um número | Os números vêm do código e o texto é conferido contra eles |
| A IA inventa uma orientação ou um direito | Ela só usa os documentos oficiais carregados e cita a fonte |
| O alerta sai errado | O texto do alerta vem de modelo fixo, e o vermelho só sai pela Defesa Civil |
| A IA lê o boletim errado | Três conferências do código, e o gestor confirma antes de aplicar |
| A IA não responde na demo | Textos-modelo e respostas já geradas, guardadas como reserva |
| Dados pessoais do kit aparecem | A descrição do KMZ de complementação traz o CPF e o telefone de um servidor e o nome e o endereço de uma moradora. Não usar esse campo. O Elo atual não o inclui |

## 9. O que o Elo já tem e o que falta

| Peça do fluxo | No `Elo-Seguranca.html` hoje | Falta |
|---|---|---|
| Avisos do INMET | Importa XML (padrão CAP) colado pelo gestor | Leitor automático no servidor |
| Nível previsto | Não tem | Upload do PDF, função 1 e campo de nível |
| Mancha por nível | 28 polígonos históricos do KMZ, desligados por padrão | Tabela por endereço, mancha no mapa e busca por endereço ou GPS |
| Painel do gestor | Abas Sinais, Alertas e Apoio | Cenário por nível e resumo da situação (função 2). Esconder "Sinais" na demo |
| Abrigos | Cadastro pelo gestor, ordenado por distância | Lotação e aviso quando o local fica na área em alerta. Hoje o cadastro aceita abrigo dentro da área |
| Orientação no alerta | Fica em Contatos → Orientações | Mostrar dentro da janela do alerta |
| Servidor | Não tem: gestor e morador só se falam no mesmo navegador | PocketBase ou equivalente |
| Offline no celular | Arquivo único, que não se instala | Hospedar com cache offline (service worker) |
| IA | Nenhuma | Funções 1 e 2, no mínimo |

## 10. Ordem de trabalho até as 15h30

Pelo relógio do fluxo, H0 é sábado às 8h, e agora (22h) é H14. Este documento não registra o que já está pronto: marquem na tabela.

| Bloco | Horário | Dados e geo | IA | Servidor e painel |
|---|---|---|---|---|
| H0–H4 | sáb 8h–12h | Perguntar a referência de altura e a lista de abrigos. Script 1 | Instalar o Ollama e medir o Qwen3 de 4B e de 8B | Esqueleto do PocketBase |
| H4–H12 | sáb 12h–20h | Scripts 2 e 3 | Função 1, testada com o Boletim 04/2025 | Leitor do INMET, upload do boletim e telas de abrigo |
| H12–H24 | sáb 20h–dom 8h | Scripts 4 e 5 | Funções 2 e 4, com os documentos oficiais | Painel com cenário e resumo |
| H24–H30 | dom 8h–14h | Dados simulados rotulados | Função 3, com o PDF | Juntar tudo e testar em celular de verdade |

Pontos de corte:

| Até | Precisa estar pronto | Se não estiver |
|---|---|---|
| sáb 23h30 | IA respondendo, com o tempo medido. Função 1 lendo o boletim. Servidor guardando um aviso | Passar a IA para a hospedagem (seção 7). Sem servidor, manter o Elo em arquivo único e demonstrar num só notebook |
| dom 2h | Tabela "alaga a partir de X m" e teste de 2024 por bairro | Plano B da seção 4. Se nem ele sair, usar as cotas do decreto e a lista de 2024 |
| dom 8h | Função 2 no painel. App lendo a tabela sem internet | Cortar as funções 3 e 4 |
| dom 12h | Tudo junto num celular real, em modo avião. Vídeo de reserva gravado | Congelar: só correção de erro |
| dom 15h30 | Entregas da seção 14 | — |

## 11. Stress test pela skill (hackathon-idea-evaluator)

"Caminho curto" é: funções 1 e 2, tabela por endereço (ou plano B) e o Elo ligado a um servidor.

| Dimensão | Caminho curto | Fluxo inteiro | Por quê |
|---|---|---|---|
| Inovação | 6 | 7 | Ler o boletim, contar casas por nível e redigir o resumo com conferência é integração nova para Pelotas. A tecnologia existe, então a skill limita a 7. O "alaga a partir de X m" por endereço e a cobertura de avisos por bairro levam o fluxo inteiro ao teto |
| Viabilidade | 6 | 4 | Caminho curto: três peças novas sobre um protótipo que já funciona. Fluxo inteiro: cinco scripts, servidor, leitor do INMET, notificações, quatro funções, PDF e índice de documentos em 17 horas |
| Escala | 7 | 6 | O INMET é nacional, mas cada região tem o seu boletim. O fluxo inteiro pede modelo de terreno de alta resolução, que poucas cidades têm |
| Impacto | 6 | 7 | O gestor ganha números por bairro e o morador, a situação da rua. A adoção depende de a Defesa Civil usar o painel e de a pessoa abrir o link antes |
| Demo | 8 | 6 | Caminho curto: boletim real lido ao vivo, números por bairro mudando e celular em modo avião. Fluxo inteiro: mais peças que podem falhar, com aparelhos e lotação simulados (−1 pela regra da skill) |
| Encaixe no tema | 9 | 10 | IA para a gestão pública, que é o tema central do edital |
| **Total** | **42/60** | **40/60** | O Elo como está tem 38 |

**Veredito: construir o caminho curto e subir para o fluxo inteiro só nos pontos de corte.** O fluxo inteiro tem teto mais alto, mas acende um alerta da skill: viabilidade abaixo de 5. Os dois ficam abaixo da meta de 48.

Para subir sem funcionalidade nova:
- **+2 em impacto:** uma frase da Defesa Civil dizendo que usaria o painel e divulgaria o link no alerta.
- **+1 em viabilidade:** IA medida e servidor de pé ainda hoje.
- **+1 em inovação:** abrir o pitch com os números medidos (seção 15).

## 12. Cenários de falha

| # | Cenário | Gravidade | Resposta |
|---|---|---|---|
| 1 | A mancha ignora o dique e marca 29,5 mil casas no nível de 2024 | Alta | Só terreno ligado à água. Teste do Navegantes e da Fátima (seção 4) |
| 2 | A mancha diz que atrás do dique não alaga, e 4.659 endereços alagaram lá em 2024 | Alta | Mostrar "esta área alagou em 2024" pela lista. Nunca dizer "seguro" |
| 3 | Boletim, régua e terreno em referências de altura diferentes | Alta | Perguntar aos mentores. Guardar a referência lida do boletim. Somar a diferença antes de comparar |
| 4 | A IA lê o pico errado | Alta | Três conferências do código e confirmação do gestor |
| 5 | A IA inventa número no resumo | Alta | Conferência contra os fatos, nova geração e texto fixo |
| 6 | A IA não responde na demo | Média-alta | IA hospedada, respostas guardadas e vídeo de reserva |
| 7 | Abrigo dentro da área atingida | Alta | Sugerir só locais fora da mancha. Avisar o gestor no cadastro |
| 8 | O morador nunca abriu o link | Alta | Link no alerta e no SMS 40199, QR em escolas e UBS. Na cheia há de 7 a 10 dias de aviso |
| 9 | Alagamento por chuva fica fora do modelo de nível | Média | Camada histórica de 2024. Dizer no pitch o que o modelo cobre |
| 10 | Dado simulado passa por real | Média | Rótulo "simulado" em aparelhos e lotação |
| 11 | Escopo: cinco scripts, servidor e quatro funções em 17 horas | Alta | Pontos de corte da seção 10 |

## 13. Stress test pela tabela do edital (Anexo II)

| Critério | Peso | Elo como está | Caminho curto | Fluxo inteiro funcionando | Fluxo inteiro tentado, metade funciona |
|---|---|---|---|---|---|
| Solução para o problema | 20 | 12 | 15 | 17 | 13 |
| Inovação | 20 | 9 | 13 | 15 | 11 |
| Protótipo usual e testável | 15 | 13 | 12 | 13 | 6 |
| Expansão para outras áreas e regiões | 15 | 9 | 10 | 10 | 9 |
| Pitch | 15 | 10 | 12 | 12 | 9 |
| Modelo de negócio | 10 | 5 | 7 | 8 | 6 |
| Título | 4 | 3 | 3 | 3 | 3 |
| Mulher presente | 1 | ? | ? | ? | ? |
| **Total** | **100** | **61** | **72** | **78** | **57** |

Leitura:
- **O fluxo inteiro vale 6 pontos a mais que o caminho curto se tudo funcionar, e 15 a menos se chegar pela metade.** O critério de protótipo fala em completude funcional.
- **O caminho curto fica no mesmo patamar das correções simples no arquivo único** (cerca de 71, na análise anterior). O ganho dele está em atender a gestão pública, não no total.
- **Sem IA nenhuma, o Elo descumpre uma entrega obrigatória.** O item 11.1 permite desclassificar.

Estas notas são estimativa de como a banca leria o projeto, não uma medida.

## 14. Entregas obrigatórias do edital

| Entrega | Situação |
|---|---|
| Objetivo geral e objetivos específicos | Proposta abaixo |
| Requisitos funcionais com IA agregada | Proposta abaixo |
| Uso de IA no desenvolvimento | Registrar no README como a IA ajudou a construir |
| Wireframe de baixa fidelidade e UX/design | Faltam |
| Software livre | MapLibre, PMTiles, PocketBase, Ollama com Qwen, rasterio, NumPy, SciPy, GeoPandas, tippecanoe e pdftotext |
| Apresentação | Até 5 minutos. O edital não recomenda texto nos slides |
| Repositório | Estava vazio na última conferência, em 12/12 |

**Objetivo geral:** informar cada morador de Pelotas, com ou sem internet, sobre a situação da rua dele durante um alerta, e dar à Defesa Civil os números por bairro para decidir.

**Objetivos específicos:**
1. Calcular, para cada endereço, a partir de que nível da água ele alaga, usando o modelo de terreno do kit.
2. Extrair do boletim de previsão, com um modelo de linguagem aberto, o nível de pico e as datas, com confirmação do gestor.
3. Redigir com IA o resumo da situação por bairro, a partir de fatos calculados e conferidos por código.
4. Mostrar ao morador, sem internet, a situação do endereço, o ponto de apoio fora da área atingida, os protocolos e os telefones.
5. Importar os avisos do INMET que atingem Pelotas.

**Requisitos funcionais com IA:**
- **RF-IA-01:** o sistema extrai do boletim em PDF o pico, a incerteza e as datas, com um modelo de linguagem aberto, e só aplica o valor depois da confirmação do gestor.
- **RF-IA-02:** o sistema redige o resumo da situação a partir de fatos calculados por código e bloqueia o texto que tiver número fora desses fatos.
- **RF-IA-03 e RF-IA-04 (se entrarem):** textos-base do relatório do morador e parte narrativa do relatório do gestor, ambos revisados por uma pessoa.

## 15. Roteiro da demo (5 min)

1. **O problema (40 s):** no pico de 2024, 29,5 mil casas tinham o terreno abaixo do nível da água, e cerca de 12 mil endereços alagaram. Boa parte da diferença é o dique. Nenhum canal diz isso por rua.
2. **O gestor (1 min 30):** sobe o PDF do boletim da FURG → a IA extrai o pico → o gestor confirma → o mapa e a contagem por bairro mudam → aparece o resumo da situação.
3. **O morador (1 min 30):** um jurado escolhe um endereço → modo avião → "sua rua alaga a partir de X m; a previsão é Y m" → ponto de apoio fora da área atingida (para 64% das casas em risco, a escola mais próxima também alaga) → protocolo e telefones.
4. **Por que é seguro (30 s):** o código faz a conta, a IA escreve, o gestor aprova. Vermelho só da Defesa Civil.
5. **Negócio e expansão (40 s):** software livre, a Coinpel hospeda, o INMET é nacional, e qualquer cidade com modelo de terreno ou cotas gera o seu.

## 16. Perguntas para os mentores

**Defesa Civil**
1. Em que referência de altura estão o MDT e a régua do São Gonçalo? O boletim da FURG usa a mesma?
2. A lista de endereços alagados de 2024 veio de mapeamento em campo ou do modelo de terreno? De que data é?
3. Existe lista oficial de abrigos, com capacidade?
4. Usariam o painel e divulgariam o link no alerta e no SMS 40199?
5. O telefone (53) 99700-7575 está certo?

**Coinpel e organização**
1. A Coinpel hospedaria o servidor e a IA?
2. Usar o mesmo modelo aberto num serviço hospedado, só na demo, fere o item 7.4?

## 17. Ainda não testado

- A velocidade do Qwen3 nos notebooks da equipe. O notebook onde a medição rodou tem 15,7 GB de memória, não tem placa de vídeo e não tem o Ollama instalado.
- O tempo do script 2 e o comportamento do dique na versão reduzida.
- O feed do INMET, depois do teste do autor do fluxo.
- A diferença entre as referências do boletim, da régua e do MDT.
- Preços e planos gratuitos de hospedagem, que vêm de comparativos de terceiros.
- O JSON obrigatório nos serviços hospedados.
- Notificações no iPhone, GPS e SMS num celular real.

Os scripts da medição estão em `C:\Users\rodri\AppData\Local\Temp\claude\s\790594249330\scratchpad\mdt_probe.py` e `C:\Users\rodri\AppData\Local\Temp\claude\s\790594249330\scratchpad\tiff_info.py`. A pasta é temporária: copiar para o repositório se forem usados.

## Fontes

- [Ollama: saídas estruturadas](https://docs.ollama.com/capabilities/structured-outputs)
- [Groq: saídas estruturadas](https://console.groq.com/docs/structured-outputs)
- [APIs gratuitas e baratas de modelos abertos em 2026](https://hashnode.com/blog/free-open-weight-model-apis)
- [APIs gratuitas: limites reais](https://scriptrun.ai/blog/free-llm-api-providers-limits-and-real-catches)
- [Placa de vídeo na nuvem mais barata em dezembro de 2026](https://dev.to/wayne_lay_957709c8ebac47a/cheapest-cloud-gpu-for-ai-in-december-2026-the-027-059-floor-44om)
- [Vast.ai, Runpod e Lambda: comparação de preços](https://aliteq.com/runpod-vs-vast-vs-lambda-cheapest-gpu-cloud)
- [Defesa Civil Alerta (Anatel)](https://www.gov.br/anatel/pt-br/dados/utilidade-publica/alertas-de-desastres/defesa-civil-alerta)
- [São Gonçalo atinge 3,12 m (ICL Notícias)](https://iclnoticias.com.br/pelotas-canal-sao-goncalo-atinge-312-metros/)
- [São Gonçalo sobe e novas áreas são alagadas (Correio da Manhã)](https://www.correiodamanha.com.br/nacional/sul/2024/05/135060-nivel-do-sao-goncalo-sobe-e-novas-areas-sao-alagadas.html)
- [Nível do São Gonçalo pode superar 3 m (Jornal do Comércio)](https://www.jornaldocomercio.com/jornal-cidades/2024/05/1154431-nivel-do-canal-sao-goncalo-em-pelotas-pode-superar-3-metros.html)
- [Web Push em apps da tela de início no iOS (WebKit)](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
- Edital 001/2026 do HackaPel (PDF local) e `PLANO-HACKAPEL.md` do grupo.
