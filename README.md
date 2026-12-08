# Zoom PDV Comunidade

Ponto de venda gratuito em português para pequenas lojas e oficinas. O programa guarda dados em SQLite no computador e funciona sem internet para as tarefas do caixa.

## Instalar no Windows

1. Baixe o instalador x64 em **Releases** no GitHub.
2. Instale e abra **Zoom PDV Comunidade** pelo menu Iniciar.
3. Entre com o PIN inicial `1234` e altere-o em **Configurações → Usuários**.

O catálogo, os clientes e o histórico começam vazios. O Windows guarda os dados em `%LOCALAPPDATA%\Zoom PDV Comunidade\Dados`. O programa continua rodando perto do relógio. Use **Fechar servidor** no ícone para encerrar.

## O que inclui

- Vendas com Pix, dinheiro, cartão e crediário.
- Estoque, clientes, caixa, orçamento e ordem de serviço.
- Fotos de entrada e saída, padrão de desbloqueio desenhado na OS, modo de diagnóstico e referências de reparo.
- Visor USB para microscópio, com zoom digital, rotação, captura de imagem e transmissão na rede local.

### Microscópio no celular

Feche a instância que estiver aberta e inicie pelo atalho **Microscópio em rede** no menu Iniciar. No aplicativo, abra **Microscópio → Ligar câmera → Ver no celular**. Escaneie o QR Code com o celular na rede do computador. O painel do caixa fica no computador. O QR compartilha apenas o visor durante a sessão.

O diagnóstico USB usa ferramentas opcionais. Para Android, instale [Android SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools) e disponibilize o ADB no PATH. Para iPhone no Windows, instale [libimobiledevice](https://libimobiledevice.org/) e defina `ZOOM_IPHONE_TOOLS` com a pasta que contém `idevice_id.exe`, `ideviceinfo.exe` e suas bibliotecas.

O código do Atende IA está em `atende-ia/`. Ele é um módulo separado e os serviços de WhatsApp e IA dependem da configuração e dos provedores escolhidos. Para rodar o módulo, use `npm ci` dentro da pasta, configure `PDV_URL=http://127.0.0.1:5270` em um arquivo `.env` local e execute `npm start`.

## Executar a partir do código

Use Node.js 22.13 ou mais recente com o módulo `node:sqlite`.

```powershell
npm start
```

Abra [o PDV no navegador](http://127.0.0.1:5270/). Use `ZOOM_DADOS` para escolher outra pasta de dados. Para testar o visor do microscópio pelo celular ao rodar pelo código, defina `$env:ZOOM_MICRO_LAN = '1'` antes de iniciar.

## Verificar e gerar o instalador

```powershell
npm test
& .\installer\Build.ps1 -Compiler 'C:\Program Files (x86)\Inno Setup 6\ISCC.exe'
```

O build Windows usa o Node.js x64 ativo, o compilador C# do .NET Framework e o Inno Setup 6. O instalador inclui o Node.js. Novas versões públicas ficam no GitHub Releases.

## Licença e créditos

O código do Zoom PDV Comunidade segue a [licença MIT](LICENSE). O mapa de identificadores de iPhone usa o [DeviceKit](https://github.com/devicekit/DeviceKit) sob a [licença MIT do DeviceKit](licenses/DeviceKit.txt). O runtime incluído no instalador segue as [licenças do Node.js](licenses/Node.txt). Os links de reparo apontam para seus fornecedores e mantenedores.
