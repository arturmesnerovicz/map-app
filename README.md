# Mapa de Clientes Studio

Editor local para criar mapas pontilhados a partir de silhuetas e adicionar marcadores de clientes.

## Abrir no Windows

Abra `index.html` em um navegador moderno. O aplicativo roda localmente, sem servidor ou envio de imagens à internet.

1. Importe um SVG, PNG, JPG ou WebP com a silhueta. Imagens com fundo transparente funcionam melhor; para fundo branco, selecione **Áreas escuras** e ajuste o limiar.
2. Configure pontos, contorno, fundo e dimensões. Em **Divisões internas**, ajuste a distância dos pontos às divisas e o contraste mínimo. A espessura do contorno se aplica às bordas externas e às divisas detectadas. Se o mapa for feito de linhas sem preenchimento, selecione **Contornos fechados** em **Forma e pontos**. O arquivo precisa ter divisas visíveis, como linhas, vãos finos ou cores diferentes entre as regiões.
3. Clique em **Adicionar cliente** e no mapa. Selecione ou arraste marcadores para editar nome, serviços, cor e tamanho.
4. Salve o projeto JSON e exporte SVG ou PNG. No SVG, nome e descrição aparecem como título ao passar o mouse em navegadores compatíveis. PNG é uma imagem estática.

Os marcadores são posicionados manualmente, não por endereço ou coordenadas. Cartões interativos no site exigem integração adicional. Este é um editor local para computador, não um instalador nativo. SVGs com recursos externos podem não funcionar; prefira arquivos autocontidos.

## Desenvolvimento

HTML, CSS e JavaScript sem dependências. Abra `index.html` diretamente.
