# Películas Compatíveis · Zoom PDV Comunidade 1.3.5

## Instalar

1. Confirme a edição Comunidade. Faça um backup completo pelo PDV e guarde os anexos. Encerre o aplicativo pela bandeja e execute o instalador Windows x64. Não aponte uma instalação de testes para a pasta de produção.
2. Para executar pelo código em Windows ou Linux, use Node.js 22.13 ou superior com SQLite, rode `npm start` na raiz e abra http://127.0.0.1:5270/. A variável `ZOOM_DADOS` define a pasta de dados.
3. Entre como administrador. Em **Películas Compatíveis → Importar**, selecione juntos os três arquivos originais. O catálogo é particular e fica fora do código e do instalador.

## Conferir antes de cadastrar

O importador aceita o layout Zoom dos arquivos `Zoom_Peliculas_Modelos.pdf` (ReportLab ASCII85/Flate), `Zoom_Peliculas_PDV.csv` (UTF-8 separado por ponto e vírgula) e `Zoom_Relacoes.zip` (um arquivo relacoes.csv). Não converta o PDF nem altere os títulos das colunas. A prévia cruza os códigos ZP do PDF com o CSV e valida destinos e duplicatas do ZIP. Confira contagens, páginas e referências. Uma nova prévia no mesmo servidor substitui a anterior.

- **Importar somente a base** atualiza as sugestões sem criar mercadorias. Para aproveitar um produto existente, edite-o, abra **Película de tela**, informe o tipo, a referência ZP, a localização e o modelo principal, e salve.
- **Cadastrar selecionados** atualiza a base e cria apenas as linhas marcadas. Filtre por modelo ou código e informe o tipo do lote quando ele não vier identificado. SKUs, referências, códigos de barras já usados e nomes coincidentes são preservados. As quantidades nunca se somam por reimportação.
- Os cadastros importados começam inativos, sem saldo e com custo pendente. O importador não lança valores financeiros. Confira nome, marca, código de barras, observações, custo unitário, preço ou preço na venda, estoque mínimo e localização. Registre a entrada física no estoque e ative após a conferência.
- Use **+ Nova película** para itens avulsos e outras variantes. Cada tipo tem cadastro e código próprios. É possível digitar um tipo personalizado. Uma referência pode orientar tipos diferentes quando a base não restringir o tipo. Nunca crie outro saldo apenas para adicionar um aparelho compatível.

## Balcão e testes

Em **Consultar**, escolha uma família e toque no modelo ou use os atalhos das últimas consultas. Confira **Outras versões** antes de aplicar. Para voltar, use **Trocar aparelho**.

O **Guia de encaixe** exibe referências que ainda não foram vinculadas ao estoque. Filtre pela classificação. Só aparecem filtros com resultados. A busca dentro do guia aceita o modelo da película e o SKU. Abra um cartão para conferir tipo e página no PDF. O administrador pode abrir **Cadastrar película** com os dados da referência preenchidos. Confira o tipo, o custo e o preço antes de salvar. Produtos já vinculados ficam na seção de estoque, onde **Somente disponíveis** filtra pelo saldo do balcão.

Pesquise o modelo em **Consultar** ou **Vender**. Experimente IP15, IP 13 PM, RN13, RM NOTE 13, G22, A15 ou PC F3. Especifique 4G, 5G, Pro, Plus, Ultra ou Pro Max conforme o aparelho. As siglas são normalizadas e a correspondência de compatibilidade exige a versão exata. A leitura de um código de barras tem prioridade no caixa.

Confira o estoque disponível, o tipo e a gaveta. Verde identifica o modelo original ou o mesmo bloco da tabela A3. Azul indica uma alternativa para o aparelho pesquisado. Dourado marca a confirmação da loja. O asterisco de lista parcial aparece no cabeçalho. Um par explícito no mesmo bloco continua verde mesmo em uma lista parcial. Amarelo sinaliza indicações parciais de outros blocos, ambiguidade, ressalvas ou teste pendente. Vermelho mostra rejeição. Cinza indica falta de informação. A lista de referências é apenas para consulta. Use **Adicionar ao carrinho** no produto físico disponível com caixa aberto. Qualquer aparelho que use aquele item reduz o mesmo saldo ao concluir a venda.

Abra **Compatibilidades**, informe o aparelho e registre o resultado. **Adicionar compatibilidade** inclui uma indicação pendente. **Serviu perfeitamente**, **Serviu com ressalvas** e **Não serviu** registram a avaliação. Descreva problemas com sensor ou borda na observação. **Remover compatibilidade** suprime a sugestão inclusive após nova importação. Para reativar, avalie novamente. O histórico reúne cadastros, testes e movimentos.

A última decisão local prevalece para aquele produto, tipo e aparelho, inclusive sobre o modelo principal. Uma relação A → B não cria B → A nem relações com terceiros. Trocar o tipo de um cadastro muda a chave dos testes. Para um novo item físico prefira outro SKU.

## Tabela A3 opcional

O cabeçalho exibe o número do bloco e a página A3. Abra **Ver outros aparelhos do grupo** para trocar o aparelho pesquisado. O guia confere o sentido da indicação e dá prioridade às decisões manuais. Uma alternativa azul serve como indicação apenas para o alvo pesquisado. Teste o encaixe antes de colar. A página indicada dentro de cada cartão continua sendo a do PDF de referências.

Para instalar os grupos em um servidor com catálogo já importado, use Python 3 com o pacote pypdf e o PDF Zoom com anotações de bloco. A tabela e o banco são particulares. Feche o servidor antes de gravar.

```sh
python installer/GruposA3.py tabela-a3.pdf zoom-pdv.db
python installer/GruposA3.py tabela-a3.pdf zoom-pdv.db --gravar
```

O primeiro comando confere nomes e relações sem gravar. O segundo guarda uma cópia SQLite verificada e atualiza somente os grupos do catálogo correspondente. Reabra o servidor e recarregue as telas. Ao mudar o catálogo, use a tabela correspondente. Se o navegador já tiver carregado essa versão sem os grupos, limpe somente a chave de cache do catálogo ou use um navegador novo para consultar, preservando os dados offline.

## Fichas complementares

Em servidores com complemento, a busca também mostra o modelo, as indicações específicas do fornecedor e as ressalvas do documento. Abra a fonte para conferir a variante. A ficha diferencia fabricante, catálogo, teste e pendência. Um modelo pendente pode ser pesquisado sem receber uma equivalência automática. As indicações têm direção e não recebem a marca de aprovação da loja.

Se houver estoque de um modelo candidato, use **Registrar teste de encaixe** para avaliar a variante antes de usar a sugestão na venda. **Cadastrar película própria** abre o cadastro do modelo pesquisado. Os dados complementares ficam na tabela local `_zp_complemento` e acompanham a cópia completa do SQLite. O instalador não inclui os documentos internos.

## Venda por unidade

Nos produtos com a marcação interna de película unitária, use **Modelo (opcional)** no carrinho para identificar o aparelho. É possível fechar a venda sem escolher. Para aparelhos diferentes, adicione uma linha por modelo. O saldo continua compartilhado pelo tipo de película. A seleção não confirma a compatibilidade.

O aviso **Saldo provisório** identifica quantidades ainda sem contagem física. Após ajustar o saldo no estoque, desmarque o aviso na edição do produto. O custo precisa ser informado para calcular a margem corretamente.

## Relatórios

Em **Relatórios**, escolha uma das sete consultas e exporte a tabela atual em PDF, CSV ou Excel (.xlsx). As vendas líquidas descontam devoluções. A procura agrupa consultas por modelo, inclusive sem venda, e ignora repetições imediatas. Sem estoque inclui inativos. A reposição considera ativos no mínimo ou abaixo dele e sugere atingir o dobro do mínimo, com pelo menos uma unidade. Cobertura separa originais e confirmadas de opções a testar. Confirmadas e rejeitadas mostram a decisão vigente.

## Continuidade e reversão

A importação exige o servidor local SQLite disponível. Depois de carregar a base, a consulta usa o índice em memória e tenta guardar uma cópia no IndexedDB do navegador. Sem servidor, aplicam-se os limites do modo offline do caixa. Após trocar de navegador ou restaurar apenas o estado JSON pode ser necessário reimportar a base.

Antes de uma importação que altera o banco, o servidor cria `antes-peliculas-*.db` na pasta de backups. A transação substitui o catálogo e grava os produtos selecionados em conjunto. Preserve uma cópia completa com anexos. Valide a restauração numa pasta separada antes de substituir qualquer banco. Restaurar uma cópia antiga perde os movimentos posteriores se não houver reconciliação.

Para recuar o esquema usando o código do projeto, encerre o PDV e rode `node installer/ReverterPeliculas.cjs origem.db copia-anterior.db`. O destino precisa ser novo. A ferramenta abre a origem somente para leitura, cria uma cópia, remove o catálogo, seus índices, a visão de variantes e a chave de versão nessa cópia e verifica a integridade SQLite. Produtos, históricos, decisões, vendas e movimentações são preservados. Uma versão antiga pode ignorar campos novos. Valide a cópia com a versão de destino antes de usar. Para reconstruir o catálogo na 1.3.4, importe somente a base.

Rode `npm test` para validar o código com dados fictícios. Para conferir o fluxo completo, use uma pasta temporária, importe somente a base, selecione uma referência, confira o produto, lance dez unidades e venda uma por um modelo compatível. Pesquise ambos os modelos e confira nove unidades no mesmo SKU. Reimporte e confira que uma rejeição manual continua valendo.
