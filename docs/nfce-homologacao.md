# NFC-e de homologação

O Zoom PDV oferece emissão de teste de NFC-e pelo servidor da loja. A emissão fica restrita à URL de homologação da Focus NFe. O comprovante de venda continua disponível em Vendas.

1. Configure o emitente no ambiente de homologação da Focus NFe. Defina a variável `ZOOM_FOCUS_NFE_TOKEN_HOMOLOG` no ambiente do processo servidor.
2. Crie `fiscal-homologacao.json` na pasta de dados do servidor. Informe `cnpj` em formato de texto com 14 dígitos e um objeto `produtos`, indexado pelo ID interno de cada mercadoria.
3. Em cada mercadoria, informe `codigo_ncm`, `cfop`, `icms_origem`, `icms_situacao_tributaria`, `pis_situacao_tributaria`, `cofins_situacao_tributaria`, `unidade_comercial` e os demais campos de tributação aplicáveis ao emitente e à operação. Use a configuração validada pelo responsável fiscal.
4. Para pagamentos por cartão, configure `pagamentos.credito` e `pagamentos.debito` com os campos do meio de pagamento exigidos para a operação. A integração aceita vendas presenciais de mercadorias com dinheiro, Pix ou cartão.
5. Reinicie o servidor. Como administrador, abra uma venda concluída e clique em **Conferir situação fiscal**, depois em **Emitir teste**. A situação e a chave retornadas ficam vinculadas à venda.
6. Após a autorização de teste, use **Baixar XML** ou **Baixar DANFC-e** nessa mesma tela. O servidor consulta a referência da venda e baixa o arquivo do ambiente de homologação.

Guarde o token no ambiente do processo e o perfil na pasta local de dados. Confira as orientações do provedor sobre [ambientes de teste](https://doc.focusnfe.com.br/reference/ambiente) e [campos da NFC-e](https://doc.focusnfe.com.br/reference/emitir_nfce).
