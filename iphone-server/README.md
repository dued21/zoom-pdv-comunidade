# Zoom PDV no iPhone

O cliente Swift usa a interface do próprio servidor dentro de um WKWebView. Requer iOS 16.4 ou superior, um código de desbloqueio no aparelho e o Tailscale conectado à mesma conta do PC. O servidor precisa estar ligado. A ponte é opcional e não modifica o SQLite do PDV diretamente.

## Build

No Mac com Xcode instalado, execute `bash ios/build.sh` na raiz. No GitHub abra Actions, iPhone e Run workflow. O arquivo ZoomPDV.ipa fica no artefato Zoom-PDV-iPhone. O build não contém chaves nem um endereço da loja. Para instalar, assine o pacote com certificado Apple e perfil compatível com o aparelho. A assinatura precisa incluir o entitlement aps-environment para push nativo. Veja a [documentação Apple](https://developer.apple.com/documentation/usernotifications/registering-your-app-with-apns).

## Ponte HTTPS privada no Windows

1. Use Node 22.13 ou posterior com SQLite disponível. Copie a pasta iphone-server e rode `npm ci --ignore-scripts` nela.
2. Fora do repositório, crie uma pasta privada para config.json e push.json. No exemplo abaixo substitua os valores pelo nome DNS completo do PC no Tailscale, o login proprietário e a pasta que contém zoom-pdv.db e servidor.json. Guarde esse diretório somente no servidor.
3. Execute `node server.cjs "CAMINHO_DA_PASTA_PRIVADA"` dentro de iphone-server. O processo escuta em 127.0.0.1 na porta 5194. Mantenha esse processo ativo junto com o Zoom PDV da porta 5180.
4. Confira se 9443 está livre em `tailscale serve status`. Use `tailscale serve --bg --https=9443 http://127.0.0.1:5194`. Não use Funnel. Para remover apenas essa rota dedicada use `tailscale serve --https=9443 off`.
5. No iPhone conectado ao Tailscale, abra o endereço HTTPS privado e vincule o aparelho com o PIN do administrador. Use um PIN próprio. A autorização expira em 30 dias. Para revogar os vínculos, pare a ponte, mova push.json para um local seguro e reinicie a ponte. Será necessário reativar os avisos.

```json
{"host":"pc.exemplo.ts.net:9443","owner":"admin@example.org","data":"C:/Exemplo/dados"}
```

## Avisos

Pelo Safari, escolha Compartilhar e Adicionar à Tela de Início antes de vincular. Abra o ícone instalado. Dentro do PDV escolha Sincronização, Ativar avisos e permita as notificações. Os alertas Web Push funcionam no app da Tela de Início com iOS 16.4 ou posterior. [Referência do WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

No IPA, o sino registra um aparelho no APNs. Configure em config.json o objeto apns com teamId, keyId, keyFile (caminho privado da chave Apple .p8), bundle (identificador assinado) e sandbox (true apenas para certificados de desenvolvimento). Reinicie a ponte. No iPhone, após o vínculo, toque no sino e permita notificações. Use Sincronização e Desativar para interromper o envio. Após reinstalar ou renovar o vínculo, reative os avisos.

A ponte consulta as vendas a cada cinco segundos e ignora registros anteriores na primeira execução. Os alertas informam confirmação ou cancelamento sem valor, identificação de clientes ou itens. A entrega é de melhor esforço, sem garantia de reenvio quando há falha de rede. A referência financeira continua sendo o histórico no PDV.

## Teste

Na pasta iphone-server com dependências instaladas execute `node --test mobile.test.cjs`. Os testes usam dados fictícios e não enviam notificações.
