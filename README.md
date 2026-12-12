# Periféricos

Veja seus headsets, mouses e teclados conectados em um só painel do Windows. Ajuste o microfone, a sensibilidade do mouse e a iluminação do teclado conforme os recursos de cada aparelho.

[Baixar para Windows x64](https://github.com/omarcosr/perifericos/releases/latest) · [Dispositivos compatíveis](#dispositivos-compatíveis) · [Desenvolvimento](#desenvolvimento)

![Visão geral com os cartões do Corsair HS80 MAX, Razer Viper V3 Pro e MCHOSE K7 Ultra](docs/media/overview.webp)

| Headset · tema escuro | Mouse · tema claro |
| --- | --- |
| ![Corsair HS80 v2 MAX com controles de LED, sons do microfone e desligamento automático](docs/media/headset.webp) | ![MCHOSE K7 Ultra carregando, com controles de DPI e polling](docs/media/mouse.webp) |

## Começar

1. Baixe o `Perifericos-Setup-<versão>-win32-x64.exe` na seção **Assets** da release mais recente.
2. Execute o instalador e abra **Periféricos** pelo menu Iniciar. A instalação é por usuário e pode ser removida em **Configurações do Windows → Aplicativos → Aplicativos instalados**.
3. Ligue o periférico compatível e conecte seu receptor ou cabo USB. A **Visão geral** mostra os dispositivos cuja conexão foi confirmada. Selecione um dispositivo para abrir seus ajustes.

Se você compilou o projeto localmente, abra `dist/Perifericos.exe`.

O ícone do headset aparece em **azul** na bandeja do sistema e o do mouse selecionado, em **verde**. Passe o cursor sobre o indicador para conferir o estado de carga. Se os ícones estiverem no menu oculto **^**, arraste-os para perto do relógio.

Em **Configurações → Bandeja**, selecione o headset ou o mouse para escolher o estilo, ajustar a cor e definir o tamanho do estilo **Número**. As faixas de cor e o campo HEX atualizam a prévia. Clique em **Aplicar** para salvar as alterações dos dispositivos. Em qualquer estilo, o percentual exato aparece ao passar o cursor sobre o ícone.

Para manter o controle em segundo plano ao entrar na conta, abra **Configurações → Geral** e ative **Iniciar com o Windows**. O app abre na bandeja cerca de 15 segundos após o login. Se a versão portátil já iniciava com o Windows, o instalador transfere essa configuração para o app instalado.

## Dispositivos compatíveis

### Headsets na versão 0.9.0

O Periféricos usa o [HeadsetControl 4.3.0](https://github.com/Sapd/HeadsetControl/releases/tag/4.3.0) para consultar bateria e oferecer os controles anunciados por cada modelo. O catálogo inclui 118 pares USB distintos. Um identificador pode representar uma família ou um receptor. A disponibilidade dos ajustes depende do firmware.

O auxiliar oficial para Windows x64 é baixado no primeiro uso em `%LOCALAPPDATA%\PerifericosTarve\HeadsetControl`. O app confere o SHA-256 antes de usá-lo e executa consultas pontuais. A primeira consulta requer acesso ao GitHub. O HS80 MAX e o HS80 v2 MAX mantêm a integração nativa. O HS80 MAX original usa o auxiliar para ajustar o retorno do microfone.

Fones sem integração específica podem aparecer como saídas de áudio do Windows. Nesse caso, é possível silenciar a saída quando o Windows oferece esse controle. Um receptor pode manter a saída disponível com o fone desligado.

### Controles por dispositivo

| Dispositivo | Conexão | Controles |
| --- | --- | --- |
| **Corsair HS80 MAX** | Receptor USB de 2,4 GHz | Bateria, estado de carga, LEDs dos logotipos e da ponta do microfone, mudo pela haste e sons ao ativar e silenciar. |
| **Corsair HS80 v2 MAX** | Receptor USB de 2,4 GHz | Bateria, estado de carga, controle dos LEDs, mudo pela haste, sons ao ativar e silenciar e desligamento por inatividade quando disponível. |
| **Razer Viper V3 Pro** | Cabo USB ou receptor de 2,4 GHz | Conexão, bateria, estado de carga, DPI e taxa de polling. |
| **MCHOSE K7 Ultra original** | Cabo USB ou receptor de 2,4 GHz | Conexão, bateria, estado de carga, DPI e taxa de polling. |
| **Mouses do OpenMouse** (experimental) | Interfaces HID no Windows | Bateria, DPI, etapa de DPI, polling e filtros do sensor conforme o driver. |
| **Teclados do OpenMouse** (experimental) | Interfaces HID no Windows | Bateria, brilho, efeito de luz, perfil, polling e informações de firmware ou VIA conforme o driver. |

**Headset.** Feche o iCUE para liberar o controle do headset. O app acompanha um headset por vez. Se estiver migrando do controlador antigo em C/CUI, encerre-o pela bandeja e desative a inicialização dele antes de ativar a do Periféricos.

**Mouse.** Escolha o modelo na barra lateral ou na visão geral. Na janela compacta, o menu superior permite alternar entre vários mouses. Ajuste a sensibilidade pelo slider ou pelo campo numérico e confirme em **Aplicar DPI**. Para mudar o polling, escolha a frequência e clique em **Aplicar taxa**. O painel relê os valores do mouse após cada ajuste.

### Fotos dos aparelhos

Os dois HS80, o Viper V3 Pro e o K7 Ultra usam fotos locais. Para os modelos adicionais, o app busca a foto pela internet ao abrir o painel, usando nomes de arquivo do [catálogo do OpenMouse](https://github.com/OpenMouse-Project/Desktop/blob/main/gpui/js/native-hid/device-images.ts). A consulta envia o nome da imagem ao servidor do OpenMouse ou ao GitHub. Sem correspondência ou conexão, o painel usa os dados do próprio aparelho.

### Integração com o OpenMouse

A versão 0.8.0 inclui os dois catálogos de drivers usados pelo [OpenMouse Desktop](https://github.com/OpenMouse-Project/Desktop/blob/main/package.json). São 123 entradas de [mouse-protocol](https://github.com/OpenMouse-Project/mouse-protocol) e 17 de [keyboard-protocol](https://github.com/OpenMouse-Project/keyboard-protocol). Um driver pode atender vários modelos. A contagem indica o tamanho dos catálogos. A compatibilidade física depende da versão do firmware, das interfaces HID acessíveis no Windows e dos recursos de cada driver.

O Periféricos prioriza os controles próprios do Viper V3 Pro e do K7 Ultra original. Nos outros modelos, o painel mostra **Ver detalhes** quando só há informações de leitura. O app confere o dispositivo e o valor antes de aplicar uma alteração e relê o estado depois. A edição de macros e o remapeamento de teclas ficam fora desta integração.

A leitura pelo novo adaptador foi verificada em um Viper V3 Pro físico. Os testes automatizados exercitam os drivers reais do SteelSeries Rival 100 e do VIA com respostas HID simuladas. As capturas acima usam dados de teste.

## Atualizações

O app consulta as releases públicas do GitHub ao iniciar e a cada seis horas. Quando encontra uma versão mais recente, exibe um ícone de download na barra de título e a opção **Atualização disponível** na bandeja. Abra o popup e clique em **Instalar e reiniciar** para acompanhar o download.

O atualizador verifica a assinatura do manifesto e o SHA-256 do arquivo. Quando o runtime é compatível, baixa apenas o pacote incremental. Atualizações que exigem uma base diferente baixam o executável completo.

Se você usa a versão 0.5.4 ou anterior, execute o instalador da versão atual uma vez para voltar a receber atualizações pelo app. [Release mais recente](https://github.com/omarcosr/perifericos/releases/latest)

## Desenvolvimento

O painel usa TypeScript, TSX e Tarve. A versão distribuída usa txiki.js com QuickJS-ng. A comunicação com os dispositivos e o microfone passa pelas APIs HID e Core Audio do Windows.

Com Bun instalado no Windows x64, execute os comandos abaixo na raiz do projeto.

```powershell
bun install --frozen-lockfile
bun run check
bun run test
bun run dev
```

Para gerar `dist/Perifericos.exe`, instale também o txiki.js 26.6.0 e deixe o `tjs` no PATH ou aponte `TARVE_TXIKI` para o executável. O build usa a chave de assinatura configurada na seção seguinte.

```powershell
bun run build
```

<details>
<summary>Testes visuais, argumentos e referências do código</summary>

O teste visual usa dados simulados e salva uma imagem do painel e as coordenadas dos controles.

```powershell
bun tests/panel.visual.tsx home-extra dark normal
bun tests/panel.visual.tsx headset dark normal
bun tests/panel.visual.tsx keyboard dark normal
bun tests/panel.visual.tsx updates light compact
```

O modo `bun run dev:node` usa Node.js 26.10 ou posterior com FFI experimental.

| Argumento | Efeito |
| --- | --- |
| `--run` | Inicia na bandeja. |
| `--headset` | Abre os controles do headset conectado. |
| `--mouse` | Abre os controles do mouse selecionado. |
| `--keyboard` | Abre o teclado quando reconhecido. |
| `--updates` | Abre o popup de atualizações. |
| `--hide` | Oculta a janela da instância em execução. |
| `--stop` | Encerra o app. |

As preferências ficam em `%LOCALAPPDATA%\PerifericosTarve\preferencias.ini`. Antes da primeira execução, `PERIFERICOS_IMPORT_INI` pode apontar para o `hs80.ini` do controlador em C/CUI e importar os ajustes de LEDs e sons.

O [catálogo HID nativo](src/devices/catalog.ts) concentra os modelos com controle próprio. Para os demais, o [controlador](src/devices/peripheral-controller.ts) reúne as interfaces do mesmo aparelho, o [adaptador WebHID](src/win/webhid.ts) transporta os relatórios pelo Windows e a [integração OpenMouse](src/devices/openmouse.ts) seleciona o driver e os ajustes. O K7 Ultra original usa `3837:1001` no receptor e `3837:4150` no cabo. A leitura foi testada nos dois modos com firmware 5.28.5.0. [Referência do protocolo do K7 Ultra](https://github.com/aipno/mchose-linux/blob/main/docs/PROTOCOL.md)

</details>

## Drivers de terceiros

Os pacotes `@openmouse/protocol` 0.79.0 e `@openmouse/keyboard-protocol` 1.20.2 usam a [AGPL-3.0-or-later](docs/OpenMouse-AGPL-3.0.txt). Os créditos e a licença também ficam em **Configurações → Sobre**. O Bun aplica o [patch local](patches/openmouse-protocol-0.79.0.patch) para compatibilidade do módulo Orbital com o runtime e para acelerar a consulta de botões Holtek. Antes de distribuir a compilação, revise a licença e a disponibilização do código-fonte correspondente, incluindo essas alterações.

## Publicação

Altere `version` no `package.json` e envie a mudança à `main`. O workflow **Publicar versão** roda os testes e envia o instalador, o executável, o pacote `.tarve` e o manifesto assinado `latest.json` à release antes de publicá-la. [Workflow de publicação](.github/workflows/release.yml)

Para publicar a versão atual, abra **Actions → Publicar versão → Run workflow** e escolha a `main`. Se um envio parar no meio, reexecute o workflow do commit original para concluir o rascunho.

<details>
<summary>Configurar a assinatura e gerar uma release local</summary>

O workflow precisa do secret `TARVE_UPDATE_PRIVATE_KEY` com a chave privada correspondente à chave pública do app. Cadastre-o uma vez na máquina que guarda a chave, com o GitHub CLI autenticado.

```powershell
$keyPath = Join-Path $env:LOCALAPPDATA 'PerifericosTarve\assinatura\tarve-update.key'
Get-Content -LiteralPath $keyPath -Raw | gh secret set TARVE_UPDATE_PRIVATE_KEY --repo omarcosr/perifericos
```

Guarde a chave privada fora do Git e reutilize-a nas próximas versões para que os apps instalados aceitem as atualizações. A consulta do app usa o endereço público das releases do repositório. [Secrets do GitHub Actions](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets)

Para gerar os arquivos em `releases/<versão>`, use a chave no caminho acima ou informe seu caminho ou valor em base64 na variável `TARVE_UPDATE_PRIVATE_KEY`. O instalador é gerado pelo próprio Tarve (`tarve package --format setup`) a partir do campo `tarve.installer` do `package.json`; não precisa de ferramentas externas. Para usar um checkout do Tarve, aponte `TARVE_CLI` para `packages/core/cli.ts`.

```powershell
bun run release --notes 'Resumo da versão'
```

Para testar com outro servidor, defina `PERIFERICOS_UPDATE_URL` com o endereço do manifesto. Sirva os arquivos no mesmo diretório ou informe o endereço dos artefatos com `--base-url` ao gerar a release.

</details>

Imagens dos dispositivos fornecidas pelos fabricantes. [Corsair](https://www.corsair.com/us/en/p/gaming-headsets/ca-9011295-na/hs80-max-wireless-gaming-headset-steel-gray-ca-9011295-na) · [Razer](https://www.razer.com/gaming-mice/razer-viper-v3-pro/RZ01-05120100-R3U1) · [MCHOSE](https://www.mchose.store/products/mchose-k7-ultra-lightweight-wireless-gaming-mouse)
