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

## Uso no campo
- **Cadastro:** Menu → Importar cadastro (.xlsx ou .csv). Use "Modelo .xlsx" para ver as colunas. Cada linha é uma parcela, com os dados do talhão.
- **Mapa offline:** antes de ir a campo, com internet, abra o talhão e toque em "Baixar mapa offline".
- **Parcela:** a aba Dados tem forma, raio/dimensões, equipe e o botão "Gravar posição GPS". Na aba Navegar ficam a seta, a distância e o rumo até a parcela, o mapa e a rota no Google Maps.
- **Covas:** fila/cova/fuste avançam sozinhos. Para cada cova, informe o CAP ou o DAP e, se for medida, a altura, e marque os códigos (até 3). Um código sem DAP, como F (falha) ou M (morta), bloqueia o campo de diâmetro. Toque numa linha da tabela para corrigir ou excluir (dá para desfazer).
- **Resumo:** mostra DAP médio, Dg, altura média, área basal/ha, fustes/ha, % de falhas e a checagem de alturas e dominantes antes de concluir.
- **Exportar:** Menu → Exportar Excel (abas PARCELAS, COVAS, RESUMO, com colunas no padrão sif_: cd_lc1, cd_talhao, nm_parcela, nm_fila, nm_cova, nm_fuste, nm_dap, nm_altura, cd_01…). Também dá para exportar CSV e compartilhar por WhatsApp/e-mail.
- **Backup:** Menu → Backup (.json). Faça backup ao fim de cada dia. Os dados ficam só no aparelho.
- **Modo sol:** o ícone ☀ no topo ativa o alto contraste.

## Parâmetros (Menu)
Nº do coletor, CAP ou DAP no campo, DAP mínimo, alturas e dominantes por parcela, equipes e tabela de códigos (código;descrição;S/N exige DAP).

## Arquivos
- `index.html`, `app.js`: o app
- `sw.js`: modo offline e cache do mapa
- `manifest.webmanifest`, `icon-*.png`: instalação
- `vendor/`: Leaflet (mapa) e SheetJS (Excel), incluídos para funcionar offline
