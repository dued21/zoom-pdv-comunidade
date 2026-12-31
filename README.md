# 🧾 Zoom PDV Comunidade

**Caixa, estoque e assistência técnica em um só aplicativo.**

[Películas Compatíveis · instalação, consulta, importação e relatórios](docs/peliculas.md)

O Zoom PDV Comunidade é gratuito, em português e de código aberto. Foi feito para pequenas lojas e oficinas que precisam registrar vendas, acompanhar o estoque e organizar reparos. As tarefas do caixa funcionam sem internet, com os dados salvos no computador em SQLite.

[![Baixar para Windows x64](https://img.shields.io/badge/Baixar_para_Windows-x64-0677E8?style=for-the-badge)](https://github.com/dued21/zoom-pdv-comunidade/releases/latest)
[![Licença MIT](https://img.shields.io/badge/Licen%C3%A7a-MIT-278650?style=for-the-badge)](LICENSE)

[📄 Apresentação em PDF](docs/Apresentacao-Zoom-PDV.pdf) · [📦 Ver todas as versões](https://github.com/dued21/zoom-pdv-comunidade/releases) · [📸 Conhecer as telas](#telas) · [🛠️ Executar pelo código](#executar-pelo-codigo)

![Painel inicial do Zoom PDV com faturamento, gráfico de vendas e atalhos para caixa e assistência](docs/imagens/painel.png)

*As capturas foram feitas no aplicativo com dados fictícios.*

## ✨ Recursos

- 🛒 **Frente de caixa** com busca por nome ou código de barras, atalhos de teclado e vendas com Pix, dinheiro, cartão ou crediário.
- 📦 **Gestão da loja** com estoque, alertas de estoque baixo, clientes, orçamentos, caixa e relatórios.
- 🔧 **Assistência técnica** com ordens de serviço, fotos de entrada e saída, registro de padrão de desbloqueio desenhado na tela e acompanhamento até a retirada.
- 🩺 **Bancada de reparo** com diagnóstico, identificação por USB com ferramentas opcionais e uma central de referências de reparo.
- 🔬 **Microscópio USB** com zoom digital, rotação, captura de imagem e visor no celular por QR Code na rede local.

### Operações da loja

- **Vendas** permite marcar acessórios como brindes, baixar as unidades do estoque e registrar o desconto integral no comprovante.
- **Vendas → Devolver itens** permite registrar um estorno parcial, escolher quais unidades retornam ao estoque e lançar uma venda vinculada quando houver troca.
- **Caixa → Conciliar Pix e cartões** registra os recebimentos líquidos, as taxas, os valores pendentes e as diferenças. A conferência pode ser concluída depois do fechamento.
- **Relatórios → Histórico de alterações** mostra quem registrou mudanças de preço, custo ou estoque, descontos, cancelamentos e devoluções, com valores antes e depois quando disponíveis.
- **Estoque → Contagem de inventário** aceita leitor de código de barras, entrada pelo nome e revisão das diferenças antes do ajuste. Se o produto se mover durante a contagem, o sistema pede que ele seja contado novamente.
- **Compras** reúne fornecedores, tabelas de preços com importação CSV, sugestões para estoque baixo, pedidos e entregas parciais. A entrada atualiza a média ponderada do custo das unidades em estoque. Cada venda guarda o custo aplicado aos seus itens.
- **Sincronização** mostra as operações desse navegador, a revisão confirmada pelo servidor e os envios que aguardam conexão ou conferência.
- **Configurações → Usuários → Permissões por função** define quais operações cada perfil pode fazer e o limite por venda ou devolução. Acima do limite, o servidor exige o PIN de um responsável. Para ativar, troque o PIN inicial do administrador.

<a id="telas"></a>

## 📸 Por dentro do aplicativo

### 🛒 Frente de caixa

Selecione produtos do catálogo, ajuste as quantidades e confira o total antes de finalizar a venda ou salvar o orçamento.

![Frente de caixa com catálogo de produtos, carrinho e botão de finalizar venda](docs/imagens/vendas.png)

### 🔧 Assistência técnica

Busque ordens de serviço por cliente, aparelho, IMEI ou número de série. Os filtros mostram quais estão aguardando aprovação, peça, teste ou retirada.

![Lista de ordens de serviço com aparelho, defeito, status e previsão de entrega](docs/imagens/assistencia.png)

## 🚀 Instalação no Windows

1. Abra a [versão mais recente](https://github.com/dued21/zoom-pdv-comunidade/releases/latest) e baixe o arquivo Windows-x64.exe na seção Assets.
2. Instale e abra **Zoom PDV Comunidade** pelo menu Iniciar.
3. Entre com o PIN inicial `1234` e altere-o em **Configurações → Usuários**.

Escolha **Português** ou **English** na tela de entrada ou no cabeçalho. A escolha fica salva no computador ou navegador em que foi feita.

O catálogo, os clientes e o histórico começam vazios. Os dados ficam em `%LOCALAPPDATA%\Zoom PDV Comunidade\Dados`. Para encerrar o programa, use **Fechar servidor** no ícone perto do relógio.

## 🧰 Configurações opcionais

### 🔬 Microscópio no celular

Feche a instância aberta e inicie pelo atalho **Microscópio em rede** no menu Iniciar. No aplicativo, abra **Microscópio → Ligar câmera → Ver no celular**. Com o celular na mesma rede do computador, escaneie o QR Code para abrir o visor durante a sessão.

### 🔌 Diagnóstico USB

O diagnóstico USB usa ferramentas opcionais. Para Android, instale [Android SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools) e disponibilize o ADB no PATH. Para iPhone no Windows, instale [libimobiledevice](https://libimobiledevice.org/) e defina `ZOOM_IPHONE_TOOLS` com a pasta que contém `idevice_id.exe`, `ideviceinfo.exe` e suas bibliotecas.

### 🔗 Link de acompanhamento da assistência

Abra uma ordem de serviço salva e escolha **Link do cliente**. O link permite acompanhar a OS e responder ao orçamento quando a situação for **Aguardando aprovação**. Ele expira em 30 dias e pode ser revogado no mesmo menu.

No modo padrão, o link funciona neste computador. Para usar na rede da loja, rode o servidor com `ZOOM_PORTAL_LAN=1` ou abra pelo atalho **Microscópio em rede**. Para compartilhar pela internet, configure `ZOOM_PORTAL_PORTA` com uma porta local livre e `ZOOM_PORTAL_URL` com a origem HTTPS do portal. Encaminhe o acesso público para a porta exclusiva do portal, vinculada a `127.0.0.1`. Ela atende apenas links de acompanhamento e aprovação.

### 💬 Atende IA

O código do Atende IA está em `atende-ia/`. Ele é um módulo separado e os serviços de WhatsApp e IA dependem da configuração e dos provedores escolhidos. Para rodar o módulo, use `npm ci` dentro da pasta, configure `PDV_URL=http://127.0.0.1:5270` em um arquivo `.env` local e execute `npm start`.

### 💠 Pix com confirmação pelo Mercado Pago

No Windows, abra **Configurações → Mercado Pago · Pix** como administrador no PC servidor. Cole o Access Token e clique em **Validar**. A consulta verifica a disponibilidade do Pix sem criar uma cobrança. Confirme a conta e o ambiente de produção no painel do Mercado Pago antes de usar **Salvar e ativar**. A chave fica protegida pelo Windows (DPAPI) para o usuário do servidor, fora do banco. Ao trocar de computador, configure novamente. **Remover chave** volta a usar a variável de ambiente se ela estiver configurada.

**QR presencial sem e-mail ou CPF** — Em **Configurações → Mercado Pago · Pix**, clique em **Buscar caixas do Mercado Pago**. Selecione um caixa integrado ativo ou, quando houver uma única loja identificada e nenhum caixa integrado, confirme a criação de um caixa separado. O administrador também pode configurar `ZOOM_MP_POS_ID` com o identificador externo do caixa no servidor. A aplicação precisa de acesso à API de pedidos presenciais.

No balcão, selecione **Pix → Gerar cobrança Pix**. Oriente o cliente a usar Pix. Somente o Pix confirmado para a mesma venda, caixa e valor libera o vínculo automático. Se aparecer um aviso de conferência, verifique o recebimento no Mercado Pago antes de tentar cobrar novamente. O botão **Desativar QR presencial** preserva o caixa no provedor e retorna ao fluxo anterior.

Como alternativa ou no Linux, configure a variável `ZOOM_MP_ACCESS_TOKEN` no ambiente do **servidor** e reinicie o Zoom PDV. Guarde a credencial no perfil da máquina que roda o servidor. No pagamento, escolha **Pix → Gerar cobrança Pix**. O servidor consulta o Mercado Pago e libera o vínculo à venda quando a confirmação, o valor e a referência conferem. As cobranças ainda sem venda podem ser recuperadas em **Cobranças pendentes** ao abrir novamente o carrinho correspondente.

Sem integração configurada, o caixa pode usar a chave Pix manual. A confirmação automática requer internet e uma conta habilitada no Mercado Pago. [Documentação do Pix no Mercado Pago](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-payments/integration-configuration/integrate-pix)

<a id="executar-pelo-codigo"></a>

## 🛠️ Executar a partir do código

Use Node.js 22.13 ou mais recente com o módulo `node:sqlite`.

```powershell
npm start
```

Abra [o PDV no navegador](http://127.0.0.1:5270/). Use `ZOOM_DADOS` para escolher outra pasta de dados. Para testar o visor do microscópio pelo celular ao rodar pelo código, defina `$env:ZOOM_MICRO_LAN = '1'` antes de iniciar.

## 📦 Verificar e gerar o instalador

```powershell
npm test
& .\installer\Build.ps1 -Compiler 'C:\Program Files (x86)\Inno Setup 6\ISCC.exe'
```

O build Windows usa o Node.js x64 ativo, o compilador C# do .NET Framework e o Inno Setup 6. O instalador inclui o Node.js. Novas versões públicas ficam no GitHub Releases.

## 📄 Licença e créditos

O código do Zoom PDV Comunidade segue a [licença MIT](LICENSE). O mapa de identificadores de iPhone usa o [DeviceKit](https://github.com/devicekit/DeviceKit) sob a [licença MIT do DeviceKit](licenses/DeviceKit.txt). O runtime incluído no instalador segue as [licenças do Node.js](licenses/Node.txt). Os links de reparo apontam para seus fornecedores e mantenedores.

### Assistente flutuante opcional

No Windows, instale o Codex CLI e faça login no perfil que executa o servidor. Defina `ZOOM_CHAT_CODEX=1` no ambiente do servidor antes de iniciá-lo. A versão comunitária mantém a integração desligada por padrão. Se ativar, operadores autenticados poderão consumir a cota da conta do servidor. Avise a equipe antes de usar.

O botão IA abre uma conversa de orientação. Arraste o botão ou o cabeçalho para mover. O servidor chama uma ferramenta MCP privada por entrada e saída padrão. O texto digitado e parte da troca anterior são enviados ao Codex. Nunca envie chaves, senhas ou dados de clientes. Limpar remove a conversa da interface local. A ferramenta não recebe o banco de dados e não tem operações de venda ou edição.

Se aparecer o aviso de conexão, mantenha a aba aberta, confira o aplicativo local e a rede e clique em **Tentar sincronizar**. Antes de repetir uma operação, confira o histórico.
