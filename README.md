# Mapa de Clientes Studio

Editor local para criar mapas pontilhados a partir de silhuetas e adicionar marcadores de clientes.

## Aplicativo para Windows

Baixe o instalador `.exe` para Windows x64 nas [versões do projeto](https://github.com/arturmesnerovicz/map-app/releases). Depois da instalação, abra **Mapa de Clientes Studio** pelo menu Iniciar ou pelo atalho na área de trabalho. O aplicativo usa uma janela própria e roda localmente.

## Usar o editor

1. Importe um SVG, PNG, JPG ou WebP com a silhueta. Imagens com fundo transparente funcionam melhor; para fundo branco, selecione **Áreas escuras** e ajuste o limiar.
2. Configure pontos, contorno, fundo e dimensões. Em **Divisões internas**, ajuste a distância dos pontos às divisas e o contraste mínimo. A espessura do contorno se aplica às bordas externas e às divisas detectadas. Se o mapa for feito de linhas sem preenchimento, selecione **Contornos fechados** em **Forma e pontos**. O arquivo precisa ter divisas visíveis, como linhas, vãos finos ou cores diferentes entre as regiões.
3. Clique em **Adicionar cliente** e no mapa. Selecione ou arraste marcadores para editar nome, serviços, cor e tamanho.
4. Salve o projeto JSON e exporte SVG ou PNG. No SVG, nome e descrição aparecem como título ao passar o mouse em navegadores compatíveis. PNG é uma imagem estática.

Os marcadores são posicionados manualmente. Cartões interativos no site exigem integração adicional. Para importar SVG, prefira arquivos autocontidos.

## Desenvolvimento

O editor também abre diretamente pelo `index.html` em um navegador. Para executar ou empacotar a versão de desktop em um PC Windows, use Node.js 22.12 ou superior:

```powershell
npm ci
npm start
npm run build:win
```

O instalador é gerado na pasta `dist/`.
