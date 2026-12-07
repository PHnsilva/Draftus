# Comparação real de tokens: com e sem o organizador

Em 2026-12-06, a ferramenta consumiu menos tokens nos quatro pares válidos da matriz executada. Isso demonstra economia observada nestes recortes, sem exigir a meta de 50%. A matriz planejada não terminou e não fornece uma estimativa geral do produto.

| Cenário | Pares válidos | Sem organizador | Com organizador | Redução |
| --- | --- | --- | --- | --- |
| 5 issues, backlog simples | 3 | 560.822 | 366.436 | 34,66% |
| 20 issues, sprints e dependências | 1 | 128.826 | 126.957 | 1,45% |

No cenário simples, o ganho variou de 1,85% a 52,60%. O agregado de 34,66% inclui as correções necessárias na rota sem organizador. Nos dois pares em que a rota genérica passou sem correções, a redução observada foi pequena: 1,85% e 1,45%. Não se deve prometer economia de 34,66% para qualquer tarefa.

## Método e igualdade do resultado

Usamos gpt-6-luna, esforço medium, Codex CLI 0.174.0, sessões independentes e ordem alternada. Fatos e critérios foram congelados antes das repetições; hashes dos arquivos do experimento estão em cada protocolo. A proposta previa três pares por cenário de 5, 20 e 50 issues.

A rota sem organizador recebeu um padrão conciso e reutilizável e um importador genérico em lote. Esse importador resolve IDs e referências @key; não aplica metodologia, recomendações nem gera Markdown. Não obrigamos uma chamada por issue ou cópia manual de cada ID. A rota com organizador dispunha da mesma interface e de project_organize, que executou o núcleo real compile/sync. Ambas puderam agrupar chamadas pelo cliente; nenhum shell ou GitHub real foi usado.

O GitHub foi simulado em memória. Um verificador fora da sessão do modelo releu o estado final e conferiu títulos, fatos, checklists, tipos, rótulos, Status, prioridade, tamanho, funcionalidades, campos, calendário, datas no texto, dependências nativas/URLs, layouts, filtros e agrupamentos. As duas rotas tiveram o mesmo conjunto de verificações. O verificador rejeita checklists extras; não usa julgamento de outro modelo.

Tokens são os valores nativos de turn.completed.usage, não estimativas por tamanho de texto. Total = input_tokens + output_tokens. Entrada em cache já faz parte da entrada; raciocínio já faz parte da saída e não foi somado novamente. Código/texto produzido, schemas, retornos, erros e correções durante a sessão integram esses totais. A preparação deste runner pelo chat controlador não é atribuída artificialmente a nenhuma rota. A medição é de tokens, não de dinheiro ou desconto de cache. A relação entre essas parcelas está descrita nas fontes oficiais de [raciocínio](https://developers.openai.com/api/docs/guides/reasoning) e [cache](https://developers.openai.com/api/docs/guides/prompt-caching).

## Todos os pares da matriz que chegaram a executar

| Issues / perfil | Par | Sem organizador | Com organizador | Redução |
| --- | --- | --- | --- | --- |
| 5 / simple | 1 | 124.761 | 122.454 | 1,85% |
| 5 / simple | 2 | 179.295 | 122.281 | 31,80% |
| 5 / simple | 3 | 256.766 | 121.701 | 52,60% |
| 20 / sprints | 1 | 128.826 | 126.957 | 1,45% |
| 20 / sprints | 2 | 273.886 | 126.984 | Inválido |

O segundo par de sprints ficou inválido. A rota genérica forneceu columns como array e depois group como objeto. O importador original não permitia atualizar uma view já criada, dificultando a correção. Esse resultado não é evidência de economia nem de superioridade de qualidade da ferramenta. O schema e o importador foram corrigidos depois do experimento e ganharam teste local; essa versão corrigida ainda não foi medida com modelo. As fontes anteriores foram preservadas em fontes-congeladas.json.

O par restante de sprints e os três pares de 50 issues não começaram: o guard interrompeu novas amostras quando a utilização da franquia passou do limite preventivo de 85%; a consulta seguinte mostrou 87%. Não compramos nem usamos créditos adicionais. Foram executados 5 dos 9 pares planejados: quatro válidos e um inválido. Não calculamos economia para a matriz incompleta.

## Parcelas de uso, sem dupla contagem

As linhas incluem também as duas amostras do par inválido. Cache e raciocínio são detalhes dos totais, não descontos aplicados à comparação.

| Issues/par/rota | Entrada | Cache na entrada | Saída | Raciocínio na saída |
| --- | --- | --- | --- | --- |
| 5/1/manual | 123.587 | 104.320 | 1.174 | 63 |
| 5/1/tool | 122.167 | 96.512 | 287 | 77 |
| 5/2/tool | 122.047 | 119.808 | 234 | 30 |
| 5/2/manual | 177.063 | 172.544 | 2.232 | 140 |
| 5/3/manual | 254.560 | 225.920 | 2.206 | 272 |
| 5/3/tool | 121.475 | 72.576 | 226 | 8 |
| 20/1/tool | 126.730 | 122.880 | 227 | 15 |
| 20/1/manual | 127.842 | 123.392 | 984 | 122 |
| 20/2/manual | 271.347 | 231.552 | 2.539 | 616 |
| 20/2/tool | 126.750 | 99.584 | 234 | 35 |

Um piloto exploratório anterior, separado da matriz congelada, também concluiu o cenário de 5 issues: 178.129 versus 122.257, redução de 31,37%. Ele não substitui as repetições e não foi incorporado ao agregado principal. O consumo de todas as novas sessões, incluindo piloto e par inválido, foi 1.884.297 tokens; nenhum resultado negativo ou inválido foi apagado.

## Evidências e reprodução

Em docs/evidencias/comparacao-mcp estão a matriz planejada, inputs, protocolos, respostas/chamadas MCP, eventos nativos JSONL, estados finais, veredictos e auditorias. Não há credenciais ou conteúdo corporativo nos fixtures. As fontes congeladas em base64 são somente evidência: o auditor verifica seus hashes e não executa esse conteúdo.

Recalcular e conferir os eventos/estados arquivados, sem IA nem rede:

```powershell
node scripts/report-comparison.js
node scripts/audit-comparison.js docs/evidencias/comparacao-mcp/simple-5 - docs/evidencias/comparacao-mcp/fontes-congeladas.json
```

Para novas medições, após verificar franquia disponível, escolha o executável em GHPO_CODEX_PATH se necessário:

```powershell
node scripts/benchmark-mcp.js 5 3 simple --model gpt-6-luna --effort medium --first manual --run
```

## Alcance da conclusão

Há evidência de economia observada na criação dos casos válidos por MCP. Não foram medidos manutenção, autorização ou respostas reais do GitHub, preparação inicial dos fatos, scripts arbitrários via shell nem outro modelo. As amostras são pequenas, os perfis variam junto com o tamanho e não há garantia estatística para outros projetos. A organização real no Project 13 foi validada funcionalmente antes, mas não é a fonte desta comparação de tokens. O requisito original de 50% continua sem aceite.
