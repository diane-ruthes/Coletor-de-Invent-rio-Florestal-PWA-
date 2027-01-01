**Endereços:** app no Firebase Hosting https://inventario-florestal-f364b.web.app · painel no GitHub Pages https://diane-ruthes.github.io/Coletor-de-Invent-rio-Florestal-PWA-/admin.html (a rede da empresa bloqueia o .web.app). O GitHub Actions publica no Firebase a cada alteração no main.

# Coletor de Inventário Florestal (PWA)

App de coleta de inventário (parcelas e covas) que substitui o SIFMobile. Funciona sem internet, pode ser instalado no Android e roda em qualquer celular atual.

## Como publicar (uma vez só)
O app precisa estar num endereço **https**, porque sem isso o GPS e o modo offline não funcionam. Escolha uma das opções:

1. **Netlify Drop** (mais fácil): abra https://app.netlify.com/drop e arraste a pasta descompactada. Você recebe um link https.
2. **GitHub Pages**: crie um repositório, envie os arquivos e ative Settings → Pages.
3. **Servidor da empresa**: copie a pasta para qualquer servidor web com https.

## Como instalar no celular
1. Abra o link no Chrome do Android.
2. No menu ⋮, toque em **Instalar app** (ou "Adicionar à tela inicial").
3. Abra o app uma vez com internet. A partir daí ele funciona offline.

## Cadastro, equipes e códigos (atualização automática)
Três arquivos do repositório alimentam o app:
- **Cadastro de talhões:** fica no Firebase (coleção `cadastro`). Atualize pelo painel em Carregar programação → Cadastro de talhões (arquivo separado por TAB ou Excel, com as colunas Id Projeto, Chave, Projeto, Localidade, Talhão, Ciclo, Rotação, Tipo, …, Área (ha)). Só entram as linhas com Tipo = Plantio.
- `equipes.txt`: uma pessoa por linha (a primeira linha CD_EQUIPE é ignorada).
- `codigos.txt`: `código;descrição;S/N` (S = exige CAP).

Para atualizar, substitua o arquivo no GitHub mantendo o **mesmo nome**. Cada celular baixa a versão nova sozinho na próxima vez que abrir o app com internet. Sem internet, ele usa a última versão baixada.

## Programação das equipes (administração)
Página só para o escritório: `admin.html`, organizada num menu lateral: **Programação** (subir cronograma e ver parcelas), **Retornos das equipes**, **Produtividade** e **Publicar**. O botão laranja "Publicar alterações" aparece no topo sempre que houver mudança não publicada (ex.: https://diane-ruthes.github.io/Coletor-de-Invent-rio-Florestal-PWA-/admin.html). Ela não aparece no app.
1. Suba o cronograma do mês (.xlsx com a aba de talhões, que tem a coluna Mês, e a aba PARCELAS_xxx, que tem Chave, NM_PARCELA, POINT_X e POINT_Y em UTM 22S). O tipo (IPC/IFC/IFQ6/IFQ12/Auditoria) vem do nome da aba.
2. Confira a lista (mês → fazenda → talhão) e o mapa e clique em **Adicionar à programação**. Se o mês e o tipo já existem, a página pergunta: **Somar** (entram só as parcelas novas, as já programadas ficam; padrão para IPC, que cresce ao longo do mês) ou **Substituir** (padrão para IFC/IFQ). Cada tipo é independente: subir IPC não mexe no IFC. Cada envio fica registrado no mês e pode ser desfeito.
3. Clique em **Publicar programação**: a página copia a programação e abre o arquivo no GitHub; lá é só Ctrl+A, Ctrl+V e **Commit changes**. Sem token. (Opcional, em Opções avançadas: com um token do GitHub a publicação é feita com um clique.)
4. **Retornos:** arraste na página os Excel que as equipes enviaram. Ela mostra programadas, recebidas e pendentes por mês, fazenda, talhão e equipe (verde = recebida). Ao publicar, os celulares passam a mostrar essas parcelas em cinza (já medidas) e avisam antes de medir de novo.
5. **Equipes no dia** (`admin.html#equipes`): só visualização, para qualquer pessoa com o link: mapa com as parcelas de cada equipe no dia (cheia = medida, laranja = em coleta agora, tracejada = auditoria), a etiqueta com o nome da equipe onde ela está e um cartão por equipe com o andamento. Atualiza sozinho.
6. **Distribuição do dia:** escolha o dia, toque na equipe e depois nas parcelas (no mapa ou na lista) ou em "Talhão → equipe". Salva sozinho no banco; no celular, em Iniciar coleta, a equipe vê "Minhas parcelas de hoje" (e continua podendo medir qualquer outra). Os cartões mostram o andamento de cada equipe e onde ela está (parcela em coleta ou a última finalizada), e o mapa marca a posição. Chave **Coleta | Auditoria**: no modo Auditoria aparecem só as parcelas já medidas; a equipe escolhida recebe a parcela como Auditoria (a equipe que mediu não pode auditar a própria). "Trazer pendentes do dia anterior" repete o que não foi feito; "Copiar texto para WhatsApp" gera a lista do dia.
7. **Produtividade:** a aba "Produtividade das equipes" mostra realizado x pendente da programação (com gráfico percentual geral e por tipo: IFC, IPC, Auditoria…), parcelas por equipe/dia, tempo médio por parcela, ranking das equipes por tipo, gráfico de parcelas por dia e andamento por fazenda e tipo. Filtros de mês, tipo, fazenda, equipe e período; exportação para Excel.

Nos celulares: **Iniciar coleta** → equipe → mês → fazenda → toque no número da parcela. A parcela abre já com a seta até o ponto programado. Todas as equipes veem todas as parcelas.

## Uso no campo
- **Menu inicial:** ao abrir o app aparecem **Iniciar coleta** (pergunta a equipe, que fica automática nas parcelas) e **Enviar dados** (gera um Excel por fazenda e abre o envio por WhatsApp, e-mail ou Drive). Só vão as parcelas novas ou alteradas desde o último envio; o que já foi enviado em outro dia não é reenviado. A lista "Envios anteriores" permite reenviar um envio, se precisar. O botão **Enviar por e-mail** salva os arquivos em Downloads e abre o e-mail já com destinatário, assunto e texto; a equipe só anexa os arquivos. O e-mail de destino é definido na página de administração (vale para todos os celulares) ou em Configurações.
- **Escolher a área:** busque a fazenda pelo nome ou código (ou a chave do talhão, ex.: 6196005-01) → toque no talhão → **+ Nova parcela** (número, equipe e tipo: IPC, IFC, IFQ6, IFQ12 ou Auditoria).
- **Dados:** área (400 m² por padrão), Dec. largura e GPS.
- **Covas:** depois de salvar, a cova avança e a "Nova fila" continua a numeração das covas. Ao corrigir ou medir a altura de uma cova, Enter/Salvar leva para a próxima cova da sequência da fila. **Finalizar CAPs e identificar dominantes** marca os 4 maiores CAPs como D e lista as alturas pendentes (dominantes e quebradas), que podem ser medidas em qualquer ordem.
- **Exportar:** botão "Exportar Excel" dentro da fazenda ou no Menu. O arquivo sai no modelo da planilha de inventário (aba Planilha1, colunas CD_FAZENDA … DC_MAT_GEN, uma linha por fuste), com o nome `AAAAMMDD_UA_<TIPO>_NOME_DA_FAZENDA.xlsx` e o material genético (DC_MAT_GEN) preenchido pelo cadastro.
- **Backup:** Menu → Backup (.json) ao fim de cada dia. As coletas ficam só no aparelho.
## Parâmetros (Menu)
Nº do coletor, CAP ou DAP no campo, alturas normais (10) e dominantes (4) por parcela, área padrão (400 m²) e nome do inventário (IPC) usado no arquivo exportado.

## Arquivos
- `index.html`, `app.js`: o app
- `sw.js`: modo offline e cache do mapa
- `manifest.webmanifest`, `icon-*.png`: instalação
- `equipes.txt`, `codigos.txt`: dados atualizáveis (o cadastro e a programação ficam no Firebase)
- `vendor/`: Leaflet (mapa) e SheetJS (Excel), incluídos para funcionar offline


## Cubagem
- **Painel → Cubagem:** suba o Excel de recomendação (abas `Recomendacao_Cubagem` e `Coordenadas`). Talhões que já existem são substituídos. Escolha as equipes de cada talhão, acompanhe as classes cubadas × meta e baixe o Excel no modelo `dados` (`AAAAMMDD_CUB_FAZENDA.xlsx`, um por fazenda).
- **Celular → Cubagem:** talhões da equipe primeiro; grade de classes em **CAP** × HT; nova árvore com CAP, HT, clone, GPS gravado em UTM 22S; seções 0,1 · 0,3 · 0,7 · 1,3 · 2 m e de 1 em 1 m até abaixo da HT (seção 0 opcional); d1 e d2 em cm, casca em mm; perfil do fuste e avisos na hora; aviso e confirmação para árvore fora da classe ou classe já completa.
- Banco: programação em `config/cubagem`; árvores na coleção `cubagem` (exige as regras atualizadas de `firestore.rules`).


## Jornada da equipe
- **Celular:** cartão "Iniciar jornada" na tela inicial; Deslocamento, Em parcela e Parada (com motivo); muda sozinho para Em parcela ao abrir uma parcela e volta para Deslocamento ao finalizar. Grava em `jornada`.
- **Painel → Indicadores e Desempenho → Jornadas e perdas:** tempo em parcela pelo horário real de início e fim de cada parcela; deslocamento e paradas pela jornada; Pareto das perdas, horas por equipe, linha do tempo do dia, motivos editáveis (`config/jornada`) e Excel.

## Painel por módulos
- **Gestão da Programação de Inventário:** Distribuição do dia, Equipes no dia, Retornos das equipes, Carregar programação (com o e-mail das equipes e o botão Publicar).
- **Indicadores e Desempenho:** Entrega de Inventários (IFC e IPC: % de entrega, vencidas, auditoria por bloco de IPC, DAP × HT com filtro de códigos, Excel das parcelas, distribuição de cubagem com as regras do cubagem_engine.py), Produtividade, Jornadas e perdas.
- **Cubagem.**

## Auditorias (Indicadores e Desempenho)
- Pareia automaticamente cada auditoria (coleta tipo Auditoria) com a parcela da equipe (mesmo talhão, parcela e tipo original) e roda as regras do script de auditoria (app.R v5.1 / auditoria_florestal.py), nos níveis árvore e parcela.
- Parâmetros: IFC/IPC altura árvore ±2,00 m, média ≤15/15–25/>25 m: ±0,50/1,00/1,50 m, DAP árvore ±3,0 cm, média ±1,5 cm; IFQ12 ±0,50 m, ≤6/6–7/>7 m: ±0,25/0,50/0,75 m, diâmetro ±0,5 / ±1,5 cm; IFQ6 ±0,15 m, diâmetro não avaliado.
- Mesma equipe na auditora e na auditada: descartada. Remedição: vale a mais recente. Lógica em `auditoria-comum.js`.
