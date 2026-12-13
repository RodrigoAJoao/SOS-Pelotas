# Demo ao vivo: celular Android espelhado nos slides

O [scrcpy](https://github.com/Genymobile/scrcpy) mostra a tela do celular numa janela do notebook, pelo cabo USB. O cabo não depende de rede, então o espelho continua funcionando com o celular em modo avião, que é a prova do pitch. É software livre (Apache 2.0) e não instala nada no celular.

A janela abre dentro da moldura de celular do slide 6, no centro da tela, por cima da apresentação em tela cheia. Abre e fecha com atalhos de teclado.

Há também um modo em que o espelho fica aberto atrás dos slides e aparece com **Alt+Tab** (seção 5).

## O que tem nesta pasta

| Arquivo | Para quê |
|---|---|
| `instalar.bat` | Uma vez, com internet: instala o scrcpy (com o adb junto) e cria os atalhos de teclado |
| `abrir-espelho.bat` | Abre o espelho (o mesmo que **Ctrl+Alt+E**) |
| `fechar-espelho.bat` | Fecha o espelho (o mesmo que **Ctrl+Alt+F**) |
| `abrir-espelho-alt-tab.bat` | Abre o espelho como janela comum, para alternar com **Alt+Tab** (seção 5) |
| `servidor-pelo-cabo-ligar.bat` / `-desligar.bat` | Plano B se o Wi-Fi do evento falhar (ver abaixo) |
| `*.ps1` | Os scripts que os `.bat` chamam |

## 1. Preparar o celular (uma vez)

1. **Opções do desenvolvedor:** Configurações > Sobre o telefone e toque 7 vezes em **Número da versão**. No Samsung: Configurações > Sobre o telefone > Informações do software > **Número de compilação**.
2. Em Configurações > Opções do desenvolvedor, ative:
   - **Depuração USB**;
   - **Permanecer ativo** (a tela não apaga enquanto carrega, então o celular não bloqueia antes da demo).
3. **Xiaomi:** ative também **Depuração USB (configurações de segurança)** e reinicie o celular.
4. **O app:** instale o APK ou abra https://sos.pelotas.workers.dev no Chrome e instale pelo botão do app. Abra uma vez com internet e escolha o local da persona (Laranjal).
5. Trave a rotação em retrato.

## 2. Preparar o notebook (uma vez, com internet)

1. Dê dois cliques em `instalar.bat`. Ele:
   - instala o scrcpy 5.1 pelo WinGet, ou baixa o zip oficial e confere o SHA-256 publicado se o WinGet não existir;
   - cria os atalhos **Ctrl+Alt+E** (abrir) e **Ctrl+Alt+F** (fechar) no Menu Iniciar, em "SOS Pelotas - demo";
   - confere se o celular está conectado.
2. Ligue o celular no cabo. Ele pergunta **"Permitir depuração USB?"**: marque "Sempre permitir neste computador" e toque em **Permitir**.

Se mover esta pasta de lugar, rode `instalar.bat` de novo, porque os atalhos apontam para ela.

## 3. Ensaiar no projetor do evento

1. **Win+P > Duplicar.** O espelho abre no monitor principal; em "Estender", ele não aparece no telão.
2. Abra o PowerPoint no slide 6, o da moldura de celular, em tela cheia (Shift+F5 começa no slide atual) e aperte **Ctrl+Alt+E**. O celular aparece dentro da moldura em 2 ou 3 segundos.
3. O celular inteiro é encaixado na tela da moldura. Se o celular da demo for mais largo ou mais estreito que ela, sobra uma faixa escura dos lados ou em cima e embaixo, da cor da moldura.
4. Se a posição não ficar boa, ajuste e teste de novo:

   ```
   fechar-espelho.bat
   abrir-espelho.bat -TamanhoPct 96              (um pouco menor que a tela da moldura)
   abrir-espelho.bat -DeslocaX 4 -DeslocaY -6    (ajuste fino em pixels: para a direita e para cima)
   abrir-espelho.bat -ComBorda                   (janela com borda, para ver onde ela está)
   abrir-espelho.bat -X 745 -Y 75 -Altura 930    (posição fixa, em pixels: a moldura numa tela de 1920 x 1080)
   ```

   Achando o ajuste certo, troque os valores padrão no topo de `espelhar.ps1` (`$TamanhoPct = 100`, `$DeslocaX = 0`, `$DeslocaY = 0`) para o atalho usar os mesmos.
5. Para um deck sem o slide da moldura, `abrir-espelho.bat -NaDireita` abre o celular no lado direito da tela.
6. Com o espelho aberto, ligue o modo avião no celular e confira que a imagem continua.

## 4. Na hora do pitch

1. **Antes de subir:** cabo ligado, celular desbloqueado com o app aberto na tela de Alertas, Não Perturbe ligado, PowerPoint em tela cheia.
2. Slides 1 a 5 normalmente.
3. **Slide 6 (moldura de celular):** **Ctrl+Alt+E**. O celular aparece dentro da moldura; quem apresenta mexe no próprio celular e o telão mostra os toques.
4. **Fim da demo:** **Ctrl+Alt+F**. Clique uma vez no slide antes de avançar: se o foco ficou no espelho, o passador de slides manda as teclas para o celular.

O espelho fica por cima de qualquer janela, no centro da tela. Para mostrar o painel do gestor no navegador, façam isso antes de abrir o espelho ou fechem-no com Ctrl+Alt+F.

### Roteiro com o app

1. **Com internet** (celular no Wi-Fi ou 4G): no notebook, o gestor publica o alerta em https://sos-gestor.pelotas.workers.dev e aprova a análise de impacto.
2. **No celular espelhado:** o alerta chega. Mostrem a área no mapa, as orientações, os contatos e o ponto de apoio.
3. **Ao vivo:** puxem a barra e liguem o **modo avião** (o ícone aparece no telão). Naveguem de novo: está tudo lá.

Publiquem o alerta antes do modo avião: depois dele, o celular não recebe nada novo, e é isso que a demo prova.

## 5. Alternativa: alternar com Alt+Tab

Em vez de abrir e fechar o espelho no meio do pitch, dá para deixá-lo aberto atrás dos slides e trazê-lo com **Alt+Tab**. O celular aparece na hora, sem a espera de 2 ou 3 segundos, e ao voltar o foco já está nos slides.

Este modo não foi testado com o PowerPoint em tela cheia. Ensaiem no projetor antes de escolher entre ele e os atalhos da seção 4.

1. Feche o espelho, se estiver aberto (Ctrl+Alt+F), e feche as janelas que não vão ser usadas.
2. Dê dois cliques em `abrir-espelho-alt-tab.bat`. O celular abre na posição da moldura, como janela comum. Os ajustes de posição da seção 3 valem aqui também, por exemplo `abrir-espelho-alt-tab.bat -DeslocaX 4`.
3. Inicie a apresentação em tela cheia (F5). Ela cobre o celular.
4. **Acerte a ordem do Alt+Tab, uma vez:** segure Alt e aperte Tab até a janela "SOS Pelotas" ficar selecionada, e solte. O celular aparece dentro da moldura. Aperte Alt+Tab de novo para voltar aos slides.
5. **No slide 6:** Alt+Tab traz o celular. **No fim da demo:** Alt+Tab volta para os slides.

Cuidados:
- **Depois do passo 4, não abram outra janela.** O Alt+Tab troca para a última janela usada; se for outra, é ela que aparece no telão.
- **Não cliquem no slide durante a demo.** O clique traz o PowerPoint para a frente, esconde o celular e avança o slide. Mexam só no celular.
- **Painel do gestor no navegador:** com três janelas, segurem Alt e apertem Tab até a janela certa, olhando as miniaturas.
- **Miniaturas no telão:** enquanto o Alt está apertado, o Windows mostra as miniaturas das janelas abertas. Apertem e soltem rápido.
- **Barra de tarefas:** se ela aparecer no telão enquanto o celular está na frente, ative Configurações > Personalização > Barra de tarefas > Comportamentos da barra de tarefas > Ocultar automaticamente a barra de tarefas.
- **Se o Alt+Tab trouxer a janela errada no palco:** Ctrl+Alt+F e depois Ctrl+Alt+E abrem o celular por cima dos slides, como na seção 4.

Para voltar ao modo normal, feche o espelho (Ctrl+Alt+F) e abra com Ctrl+Alt+E.

## Plano B: sem Wi-Fi no evento

Tudo pelo cabo, sem internet nenhuma:

1. No notebook, num terminal: `cd sos-pelotas` e `npm run start:sem-ia`.
2. Dois cliques em `servidor-pelo-cabo-ligar.bat`.
3. No Chrome do celular, abra **http://localhost:8787**. O painel do gestor fica em http://127.0.0.1:8787/?p=gestor, no notebook.
4. **Antes do modo avião:** `servidor-pelo-cabo-desligar.bat`. Sem isso, o celular continua falando com o notebook pelo cabo, mesmo em modo avião, e a prova não vale.

Limites do plano B:
- O APK aponta para o servidor hospedado; aqui a demo usa o site no Chrome.
- Abram http://localhost:8787 uma vez no ensaio, para o celular guardar a cópia offline. Os dados dele são separados dos do APK e do site hospedado.
- Sem internet, a análise de impacto sai do texto-modelo, não da IA.

## Checklist antes de subir ao palco

- [ ] Cabo ligado, celular desbloqueado, "Permanecer ativo" ligado
- [ ] App aberto na tela de Alertas, com o local escolhido
- [ ] Não Perturbe ligado e rotação travada
- [ ] Projetor em **Duplicar**
- [ ] Ctrl+Alt+E e Ctrl+Alt+F testados com o PowerPoint em tela cheia
- [ ] Se for usar o modo Alt+Tab: espelho aberto, ordem acertada (seção 5, passo 4) e nenhuma outra janela aberta
- [ ] Modo avião testado com o espelho aberto
- [ ] Vídeo de reserva pronto

## Problemas comuns

| O que acontece | O que fazer |
|---|---|
| "Nenhum celular encontrado" | Use um cabo de dados (alguns só carregam), troque a porta USB e desbloqueie o celular. No Windows, alguns celulares precisam do driver USB do fabricante (Samsung: "Samsung Android USB Driver") |
| "O celular ainda não autorizou este computador" | Desbloqueie e toque em Permitir. Se a pergunta não aparecer: Opções do desenvolvedor > Revogar autorizações de depuração USB, e ligue o cabo de novo |
| Erro com `INJECT_EVENTS` (Xiaomi) | Passo 3 da preparação do celular |
| O espelho ficou atrás do PowerPoint | Ctrl+Alt+F e Ctrl+Alt+E de novo, com a apresentação já em tela cheia. No modo Alt+Tab ele fica atrás de propósito: Alt+Tab traz |
| No modo Alt+Tab, aparece outra janela | Segure Alt e aperte Tab até "SOS Pelotas". Para não depender da ordem: Ctrl+Alt+F e Ctrl+Alt+E |
| No modo Alt+Tab, o celular some | Alguém clicou no slide ou em outra janela: Alt+Tab traz de volta |
| O celular fica fora da moldura | Confira Win+P > Duplicar e se o slide 6 está em tela cheia. O script mede a tela em pixels reais, então a escala do Windows (125% ou 150%) não muda a posição. Se ainda ficar fora, ajuste com `-DeslocaX`, `-DeslocaY` e `-TamanhoPct`, ou fixe com `-X`, `-Y` e `-Altura` |
| O atalho não responde | Rode `instalar.bat` de novo (a pasta pode ter mudado) ou use `abrir-espelho.bat` |
| O passador de slides mexe no celular | O foco ficou no espelho: clique uma vez no slide |
| O espelho fecha logo depois de abrir | A mensagem mostra o fim do log. Log completo: `%TEMP%\sos-pelotas-espelho.log` |
