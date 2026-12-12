---
name: "Periféricos"
description: "Painel nativo do Windows para consultar e configurar periféricos."
colors:
  dark-primary: "#f4f4f1"
  dark-primary-foreground: "#141414"
  dark-primary-hover: "#ffffff"
  dark-primary-active: "#d9d9d5"
  dark-secondary: "#252a30"
  dark-secondary-foreground: "#f6f6f4"
  dark-secondary-hover: "#383838"
  dark-secondary-active: "#454545"
  dark-ring: "#ededeb"
  dark-selection: "#474745"
  dark-background: "#121212"
  dark-card: "#202020"
  dark-foreground: "#f5f7fa"
  dark-muted: "#323232"
  dark-muted-foreground: "#b5b4b1"
  dark-input: "#171717"
  dark-border: "#393939"
  dark-disabled: "#323232"
  dark-disabled-foreground: "#aab2ba"
  dark-placeholder: "#a4a4a0"
  dark-scrollbar: "#646461"
  dark-success: "#bcf48e"
  dark-destructive-text: "#ffabad"
  dark-battery-low: "#efba80"
  light-primary: "#1a1a1a"
  light-primary-foreground: "#ffffff"
  light-primary-hover: "#303030"
  light-primary-active: "#000000"
  light-secondary: "#e7e7e3"
  light-secondary-foreground: "#181818"
  light-secondary-hover: "#deded8"
  light-secondary-active: "#d4d4cd"
  light-ring: "#222222"
  light-selection: "#d7d7d1"
  light-background: "#faf9f6"
  light-card: "#ffffff"
  light-foreground: "#181818"
  light-muted: "#ebe9e4"
  light-muted-foreground: "#525e6c"
  light-input: "#f6f8fa"
  light-border: "#d9d7d1"
  light-disabled: "#e8edf1"
  light-disabled-foreground: "#606975"
  light-placeholder: "#666662"
  light-scrollbar: "#777774"
  light-success: "#127051"
  light-destructive-text: "#9d2c38"
  light-battery-low: "#8a4a17"
  dark-gallery-card: "#191a1b"
  dark-workspace: "#141515"
  light-workspace: "#f4f3ef"
  dark-nav-selected: "#303133"
  light-nav-selected: "#e4e4df"
typography:
  display:
    fontFamily: "system-ui"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.65px"
  title:
    fontFamily: "system-ui"
    fontSize: "29px"
    fontWeight: 690
    lineHeight: 1.18
    letterSpacing: "-0.6px"
  section:
    fontFamily: "system-ui"
    fontSize: "16px"
    fontWeight: 620
  body:
    fontFamily: "system-ui"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.5
  label:
    fontFamily: "system-ui"
    fontSize: "13px"
    fontWeight: 500
  reading:
    fontFamily: "system-ui"
    fontSize: "14px"
    fontWeight: 620
    fontFeature: "'tnum' 1"
  display-compact:
    fontFamily: "system-ui"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.55px"
  title-compact:
    fontFamily: "system-ui"
    fontSize: "19px"
    fontWeight: 690
    lineHeight: 1.15
    letterSpacing: "-0.65px"
  title-featured:
    fontFamily: "system-ui"
    fontSize: "24px"
    fontWeight: 690
    lineHeight: 1.15
    letterSpacing: "-0.65px"
rounded:
  tab: "8px"
  battery-track: "1px"
  connection-dot: "3px"
  segment: "6px"
  chrome-action: "6px"
  control: "8px"
  card: "14px"
  dialog: "8px"
  device-selector: "8px"
  apply-action: "8px"
spacing:
  half-step: "4px"
  step: "8px"
  switch-gap: "12px"
  card-inset: "16px"
  window-gutter: "24px"
  dialog-inset: "20px"
components:
  device-card:
    backgroundColor: "{colors.dark-gallery-card}"
    textColor: "{colors.dark-foreground}"
    rounded: "{rounded.card}"
    padding: "0px"
  device-card-light:
    backgroundColor: "{colors.light-card}"
    textColor: "{colors.light-foreground}"
    rounded: "{rounded.card}"
    padding: "0px"
  device-selector:
    backgroundColor: "{colors.dark-secondary}"
    textColor: "{colors.dark-foreground}"
    rounded: "{rounded.device-selector}"
    height: "56px"
  navigation-tab:
    rounded: "{rounded.tab}"
    height: "56px"
    padding: "0px"
  battery-track:
    backgroundColor: "{colors.dark-muted}"
    rounded: "{rounded.battery-track}"
    height: "3px"
  battery-track-light:
    backgroundColor: "{colors.light-muted}"
    rounded: "{rounded.battery-track}"
    height: "3px"
  button-primary:
    backgroundColor: "{colors.dark-primary}"
    textColor: "{colors.dark-primary-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.apply-action}"
    width: "112px"
    height: "40px"
  button-primary-light:
    backgroundColor: "{colors.light-primary}"
    textColor: "{colors.light-primary-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.apply-action}"
    width: "112px"
    height: "40px"
  button-outline:
    backgroundColor: "{colors.dark-input}"
    textColor: "{colors.dark-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    height: "38px"
    width: "80px"
    padding: "0px"
  dpi-input:
    backgroundColor: "{colors.dark-input}"
    textColor: "{colors.dark-foreground}"
    rounded: "{rounded.control}"
    width: "80px"
    height: "40px"
  polling-segment:
    backgroundColor: "{colors.dark-primary}"
    textColor: "{colors.dark-primary-foreground}"
    rounded: "{rounded.segment}"
    height: "32px"
    padding: "0px"
  dialog:
    rounded: "{rounded.dialog}"
    padding: "{spacing.window-gutter}"
    width: "400px"
  polling-segment-light:
    backgroundColor: "{colors.light-primary}"
    textColor: "{colors.light-primary-foreground}"
    rounded: "{rounded.segment}"
    height: "32px"
    padding: "0px"
  settings-dialog:
    rounded: "{rounded.dialog}"
    padding: "20px"
    width: "428px"
---

# Periféricos

## Overview

A visão geral reúne os aparelhos conectados. Cada cartão mostra a marca, o modelo, a conexão e as leituras disponíveis. Configurar abre os controles no painel. Ver detalhes identifica aparelhos que permitem apenas consulta.

- A barra de título reúne a marca, os atalhos de modelo, as configurações e os controles da janela.
- Na composição com três aparelhos, o primeiro ocupa o cartão claro à esquerda. Os dois seguintes ficam empilhados à direita. Alinhe o topo e a base das duas colunas.
- Com um aparelho, os dados ficam ao lado da foto. Com dois, use um cartão vertical para cada aparelho.

## Colors

O painel acompanha o tema do Windows. Use verde sobre fundo tonal para indicar o modelo ativo e contraste alto para a ação principal. Os estados de carga usam raio e verde, a bateria baixa usa o tom de aviso e erros recebem texto explicativo em vermelho. Mantenha o foco de teclado visível. O usuário escolhe as cores da bandeja independentemente do tema.

## Typography

O Tarve usa `system-ui`. O título da visão geral mede 27 px. O título de um aparelho mede 29 px ou 21 px na composição compacta. Os cartões exibem a marca em caixa alta e o nome do modelo com até 36 px. Use algarismos tabulares para comparar percentuais, DPI e polling.

## Layout

As medidas usam pixels lógicos antes da escala do Windows. A janela abre em 944 × 584 px e tem mínimo de 464 × 504 px. O conteúdo centralizado tem largura máxima de 1.280 px. Use o ritmo de 8 px com meios passos de 4 px. O recuo externo cai de 24 para 16 px abaixo de 660 px de largura.

A barra de título de 48 px compartilha o fundo e a margem esquerda do painel. A partir de 880 px, exiba os nomes de até três modelos nos atalhos. Use o seletor quando houver categorias repetidas sem espaço para os nomes. Preserve o espaço livre para arrastar a janela.

Ao abrir os ajustes, a imagem e a bateria ocupam a coluna esquerda. Abaixo de 632 px úteis, esse resumo ocupa uma linha de 64 px acima dos ajustes. Em janelas baixas, reduza os recuos verticais antes de recorrer à rolagem. Preserve a proporção da foto. Quando faltar a foto exata do modelo, use as leituras do aparelho e amplie a área dos controles.

## Elevation & Depth

As fotos compartilham o fundo do respectivo cartão. Reserve as divisórias para separar controles.

## Shapes

Use raio de 10 px na ação Configurar e de 12 px no painel de controles. Use a fonte do sistema nos textos e percentuais.

## Components

- **Navegação**. A seleção usa uma transição de fundo de 160 ms. Os atalhos ficam no topo enquanto o painel rola.
- **Bateria**. Quando o aparelho recebe carga, o raio e o rótulo Carregando substituem o símbolo e o rótulo Bateria. O medidor usa uma linha contínua com 3 px de altura e mantém o preenchimento proporcional. Quando faltar a leitura, preserve a posição do percentual e use um travessão.
- **Controles**. O headset reúne áudio e energia. O mouse organiza DPI, polling e opções do sensor. O teclado apresenta iluminação, perfis e informações disponíveis. O formulário usa limites informados pelo dispositivo e confirma ajustes com uma nova leitura.
- **Configurações**. O diálogo de 428 px agrupa Bandeja, Geral e Sobre. O corpo rola independentemente dos botões. A atualização usa diálogo de 400 px.

## Movimento

A entrada do painel usa apenas opacidade por 120 ms. A área de foto mantém a altura durante novas leituras e a grade recalcula suas colunas quando a lista de aparelhos conectados muda. O headset tem prioridade na primeira posição, mesmo se responder depois do mouse. Respeite a preferência de redução de movimento do Windows. A mão indica apenas ações disponíveis.

## Do's and Don'ts

### Do

- **Do** manter o modelo selecionado visível na navegação.
- **Do** mostrar somente dados disponíveis e controles aceitos pelo driver.
- **Do** sinalizar a carga por texto e símbolo.
- **Do** manter a cor da bandeja independente da seleção do painel.

### Don't

- **Don't** aplicar a grade às superfícies de controles.
- **Don't** mostrar dispositivos desconectados.
- **Don't** atribuir a um modelo a foto de outro.
