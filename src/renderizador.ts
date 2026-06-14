// ─── renderizador.ts ──────────────────────────────────────────────────────────
// Responsável por desenhar tudo no canvas a cada frame.
// O desenho é feito em 7 passos sobrepostos (camadas), de baixo para cima:
//   1) Fundo do terreno
//   2) Árvores e ruas
//   3) Casas (cidade baixa) — somem sob a água
//   4) Água alagando o terreno
//   5) Prédios (cidade média) — ficam visíveis mesmo alagados
//   6) Crista da onda
//   7) Pessoas
// ──────────────────────────────────────────────────────────────────────────────

import { EstadoSimulacao, Configuracoes, Pessoa, Celula, EstadoTerreno } from './tipos'
import {
  TAMANHO_CELULA, LINHAS, COLUNAS, hashCelula,
  COL_PRAIA_FIM, MONTANHA_LINHA_FIM, MONTANHA_COL_INICIO
} from './terreno'

// Atalho para o tamanho de cada célula em pixels
const TAM = TAMANHO_CELULA

// Raio visual das pessoas em pixels
const RAIO_PESSOA = Math.max(9, Math.round(TAM * 0.46))

// Contador de frames — usado para animar o oceano, a onda e os efeitos pulsantes
let contadorFrame = 0

// ─── Paletas de cores dos edifícios ──────────────────────────────────────────
// Cada edifício recebe uma cor baseada no hash da sua posição, garantindo
// que a mesma célula tenha sempre a mesma cor.

const CORES_TELHADO = ['#c0392b', '#d35400', '#8e44ad', '#2471a3', '#1e8449', '#7d6608', '#922b21']
const CORES_PAREDE  = ['#e5d5c5', '#d9c9b5', '#cdbfa5', '#f0e8da', '#ddd0c0']
const CORES_PREDIO  = ['#6d7f8a', '#78909c', '#607d8b', '#8fa0aa', '#546e7a', '#4e6272']

function corDoTelhado(hash: number): string { return CORES_TELHADO[Math.floor(hash * CORES_TELHADO.length)] }
function corDaParede(hash: number): string  { return CORES_PAREDE [Math.floor(hash * CORES_PAREDE.length)]  }
function corDoPredio(hash: number): string  { return CORES_PREDIO [Math.floor(hash * CORES_PREDIO.length)]  }

// Retorna a cor de fundo padrão de cada tipo de terreno
function corDoTerreno(terreno: EstadoTerreno): string {
  switch (terreno) {
    case 'oceano': return '#0d4f7c'
    case 'baixo':  return '#c4905e'
    case 'medio':  return '#6a9e40'
    case 'alto':   return '#2d5e1a'
    case 'rua':    return '#3e3e50'
  }
}

// ─── Função principal de renderização ────────────────────────────────────────

export function renderizar(
  ctx:    CanvasRenderingContext2D,
  estado: EstadoSimulacao,
  config: Configuracoes
): void {
  contadorFrame++

  // Fundo preto antes de desenhar qualquer coisa
  ctx.fillStyle = '#060c14'
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)

  // Pré-calcula quantas pessoas estão abrigadas em cada prédio
  const ocupacaoPredios: Record<string, number> = {}
  for (const pessoa of estado.pessoas) {
    if (pessoa.estado === 'abrigada') {
      const chave = `${pessoa.linha},${pessoa.coluna}`
      ocupacaoPredios[chave] = (ocupacaoPredios[chave] ?? 0) + 1
    }
  }

  // Passo 1: fundo do terreno (oceano animado, praia, montanha, etc.)
  for (let linha = 0; linha < LINHAS; linha++) {
    for (let coluna = 0; coluna < COLUNAS; coluna++) {
      desenharFundo(ctx, linha, coluna, estado.grid[linha][coluna])
    }
  }

  // Passo 2: árvores esparsas e marcações de rua
  for (let linha = 0; linha < LINHAS; linha++) {
    for (let coluna = 0; coluna < COLUNAS; coluna++) {
      const celula = estado.grid[linha][coluna]
      if (celula.nivelAgua === 1) continue  // não desenha vegetação embaixo d'água

      const naMontanha = celula.terreno === 'alto' && linha < MONTANHA_LINHA_FIM && coluna >= MONTANHA_COL_INICIO
      if (celula.terreno === 'alto' && !naMontanha && hashCelula(linha, coluna) < 0.16) {
        desenharArvore(ctx, coluna * TAM, linha * TAM, hashCelula(linha, coluna))
      }
      if (celula.terreno === 'rua') {
        desenharRua(ctx, coluna * TAM, linha * TAM, linha, coluna)
      }
    }
  }

  // Passo 3: casas da cidade baixa (somem quando alagadas)
  desenharEdificiosPorBlocos(ctx, estado.grid, ocupacaoPredios, config.capacidadePredio, false)

  // Passo 4: água alagando o terreno
  for (let linha = 0; linha < LINHAS; linha++) {
    for (let coluna = 0; coluna < COLUNAS; coluna++) {
      const celula = estado.grid[linha][coluna]
      if (celula.nivelAgua === 1 && celula.terreno !== 'oceano') {
        desenharAguaAlagada(ctx, coluna * TAM, linha * TAM)
      }
    }
  }

  // Passo 5: prédios da cidade média (ficam visíveis mesmo com a água embaixo)
  desenharEdificiosPorBlocos(ctx, estado.grid, ocupacaoPredios, config.capacidadePredio, true)

  // Passo 6: crista animada da onda
  if (estado.fase === 'onda' || estado.fase === 'encerrado') {
    desenharFrenteOnda(ctx, estado)
  }

  // Passo 7: pessoas
  for (const pessoa of estado.pessoas) {
    if (pessoa.estado === 'abrigada') desenharPessoaNoPredio(ctx, pessoa)
    else                              desenharPessoa(ctx, pessoa)
  }

  // Grade sutil que evidencia as células do autômato celular
  desenharGrade(ctx)
}

// ─── Passo 1: Fundo do terreno ────────────────────────────────────────────────

function desenharFundo(ctx: CanvasRenderingContext2D, linha: number, coluna: number, celula: Celula): void {
  const x    = coluna * TAM
  const y    = linha  * TAM
  const hash = hashCelula(linha, coluna)

  if (celula.terreno === 'oceano') {
    desenharOceano(ctx, x, y, hash)
    return
  }

  // Praia: zona de transição entre o oceano e a cidade
  if (celula.terreno === 'baixo' && coluna <= COL_PRAIA_FIM) {
    desenharPraia(ctx, x, y, coluna, linha, hash)
    return
  }

  // Montanha: canto superior-direito do mapa
  if (celula.terreno === 'alto' && linha < MONTANHA_LINHA_FIM && coluna >= MONTANHA_COL_INICIO) {
    desenharCelulaMontanha(ctx, x, y, hash)
    return
  }

  // Demais terrenos: cor sólida padrão
  ctx.fillStyle = corDoTerreno(celula.terreno)
  ctx.fillRect(x, y, TAM, TAM)
}

// ─── Oceano animado ───────────────────────────────────────────────────────────

function desenharOceano(ctx: CanvasRenderingContext2D, x: number, y: number, hash: number): void {
  // Base azul escura do oceano
  ctx.fillStyle = '#0d4f7c'
  ctx.fillRect(x, y, TAM, TAM)

  // Ondulação da superfície da água (senoide animada)
  const ondulacao = Math.sin(y * 0.25 + contadorFrame * 0.04 + hash * 2) * 0.18 + 0.08
  if (ondulacao > 0) {
    ctx.fillStyle = `rgba(30,140,210,${ondulacao})`
    ctx.fillRect(x, y, TAM, TAM)
  }

  // Crista branca animada no topo de algumas células
  const cristaOnda = Math.sin(y * 0.4 + contadorFrame * 0.06 + hash * 3 + 1.5) * 0.1
  if (cristaOnda > 0.04) {
    ctx.fillStyle = `rgba(180,230,255,${cristaOnda})`
    ctx.fillRect(x, y, TAM, 2)
  }
}

// ─── Praia animada ────────────────────────────────────────────────────────────

function desenharPraia(
  ctx:    CanvasRenderingContext2D,
  x:      number,
  y:      number,
  coluna: number,
  linha:  number,
  hash:   number
): void {
  // Quanto mais perto do oceano, mais úmida e escura a areia
  const umidade = Math.max(0, 1 - (coluna - 5) / 5)

  // Cor da areia variando de molhada a seca
  const vermelho = Math.round(180 + (1 - umidade) * 38)
  const verde    = Math.round(130 + (1 - umidade) * 22)
  const azul     = Math.round(80  + (1 - umidade) * 14)
  ctx.fillStyle = `rgb(${vermelho},${verde},${azul})`
  ctx.fillRect(x, y, TAM, TAM)

  // Espuma da onda chegando na beira da praia (coluna 5)
  if (coluna === 5) {
    const espuma = Math.sin(linha * 0.5 + contadorFrame * 0.07 + hash * 3) * 0.35 + 0.2
    if (espuma > 0) {
      const gradienteEspuma = ctx.createLinearGradient(x, 0, x + TAM, 0)
      gradienteEspuma.addColorStop(0, `rgba(160,220,255,${espuma})`)
      gradienteEspuma.addColorStop(1, 'rgba(160,220,255,0)')
      ctx.fillStyle = gradienteEspuma
      ctx.fillRect(x, y, TAM, TAM)
    }
  }

  // Grãos de areia esparsos (textura visual)
  if (hash < 0.28) {
    ctx.fillStyle = 'rgba(255,240,200,0.45)'
    ctx.fillRect(
      x + Math.round(hash * (TAM - 2)),
      y + Math.round((hash * 1.7 % 1) * (TAM - 2)),
      2, 2
    )
  }

  // Palmeiras esparsas na praia seca
  if (coluna >= 7 && hashCelula(linha, coluna) < 0.06) {
    desenharPalmeira(ctx, x, y)
  }
}

function desenharPalmeira(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const centroX = x + TAM / 2

  // Tronco levemente inclinado
  ctx.strokeStyle = '#7a5520'
  ctx.lineWidth   = Math.max(1.5, TAM * 0.08)
  ctx.beginPath()
  ctx.moveTo(centroX, y + TAM - 1)
  ctx.quadraticCurveTo(centroX + TAM * 0.2, y + TAM * 0.5, centroX - TAM * 0.1, y + TAM * 0.1)
  ctx.stroke()

  // Folhas da copa
  ctx.fillStyle = '#1e6b0f'
  for (let i = 0; i < 5; i++) {
    const angulo = (i * Math.PI * 2) / 5
    ctx.beginPath()
    ctx.ellipse(
      centroX - TAM * 0.1 + Math.cos(angulo) * TAM * 0.35,
      y + TAM * 0.1 + Math.sin(angulo) * TAM * 0.2,
      TAM * 0.22, TAM * 0.1, angulo, 0, Math.PI * 2
    )
    ctx.fill()
  }
}

// ─── Montanha ─────────────────────────────────────────────────────────────────

function desenharCelulaMontanha(ctx: CanvasRenderingContext2D, x: number, y: number, hash: number): void {
  // Tom de marrom escuro e rochoso variando pelo hash
  const vermelho = Math.round(72 + hash * 30)
  const verde    = Math.round(44 + hash * 20)
  const azul     = Math.round(22 + hash * 18)
  ctx.fillStyle  = `rgb(${vermelho},${verde},${azul})`
  ctx.fillRect(x, y, TAM, TAM)

  // Textura de pedra: pontos escuros esparsos
  if (hash < 0.25) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)'
    ctx.fillRect(
      x + Math.round(hash * (TAM - 3)),
      y + Math.round(((hash * 2.3) % 1) * (TAM - 3)),
      3, 2
    )
  }
}

// ─── Passo 2: Natureza ────────────────────────────────────────────────────────

function desenharArvore(ctx: CanvasRenderingContext2D, x: number, y: number, hash: number): void {
  const centroX = x + TAM / 2
  const centroY = y + TAM / 2

  // Tronco
  ctx.fillStyle = '#5d3a1a'
  ctx.fillRect(centroX - 1, centroY + 1, 2, TAM / 2 - 1)

  // Copa inferior
  ctx.fillStyle = hash < 0.08 ? '#1a5010' : '#22641a'
  ctx.beginPath()
  ctx.moveTo(centroX, y + 1)
  ctx.lineTo(centroX - TAM * 0.38, centroY + TAM * 0.25)
  ctx.lineTo(centroX + TAM * 0.38, centroY + TAM * 0.25)
  ctx.closePath()
  ctx.fill()

  // Copa superior
  ctx.fillStyle = hash < 0.08 ? '#205e16' : '#287a1e'
  ctx.beginPath()
  ctx.moveTo(centroX, y - 1)
  ctx.lineTo(centroX - TAM * 0.28, centroY)
  ctx.lineTo(centroX + TAM * 0.28, centroY)
  ctx.closePath()
  ctx.fill()
}

function desenharRua(ctx: CanvasRenderingContext2D, x: number, y: number, linha: number, coluna: number): void {
  // Faixa central pontilhada nas ruas principais
  if (linha % 6 === 0 && coluna % 4 === 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.14)'
    ctx.fillRect(x + 2, y + TAM / 2 - 1, TAM - 4, 2)
  }
}

// ─── Passo 3 e 5: Edifícios por quarteirão ───────────────────────────────────
// Cada quarteirão de 6×6 células tem um edifício.
// 'somentePredios = false' → desenha as casas (cidade baixa)
// 'somentePredios = true'  → desenha os prédios (cidade média)
// Feito em duas passagens para que os prédios apareçam por cima da água.

function desenharEdificiosPorBlocos(
  ctx:           CanvasRenderingContext2D,
  grid:          Celula[][],
  ocupacaoPredios: Record<string, number>,
  capacidade:    number,
  somentePredios: boolean
): void {
  const blocosVisitados = new Set<string>()

  for (let linha = 0; linha < LINHAS; linha++) {
    for (let coluna = 0; coluna < COLUNAS; coluna++) {
      const celula = grid[linha][coluna]
      if (celula.terreno !== 'baixo' && celula.terreno !== 'medio') continue
      if (coluna <= COL_PRAIA_FIM) continue

      // Identifica o quarteirão desta célula para não redesenhá-lo
      const blocoLinha  = Math.floor(linha  / 6)
      const blocoColuna = Math.floor(coluna / 6)
      const chaveBloco  = `${blocoLinha},${blocoColuna}`
      if (blocosVisitados.has(chaveBloco)) continue
      blocosVisitados.add(chaveBloco)

      // Posição da célula âncora (primeiro pixel interno do quarteirão)
      const anchoraLinha  = blocoLinha  * 6 + 1
      const anchoraColuna = blocoColuna * 6 + 1
      if (anchoraLinha >= LINHAS || anchoraColuna >= COLUNAS) continue
      if (anchoraColuna <= COL_PRAIA_FIM) continue

      const celulaAncora = grid[anchoraLinha]?.[anchoraColuna]
      if (!celulaAncora || celulaAncora.terreno === 'rua') continue

      // Determina se este bloco tem um prédio (cidade média) ou casas (cidade baixa)
      const eUmPredio   = celulaAncora.terreno === 'medio'
      if (somentePredios !== eUmPredio) continue  // cada passagem desenha apenas seu tipo

      const estaAlagado = celulaAncora.nivelAgua === 1
      if (estaAlagado && !eUmPredio) continue  // casas somem quando alagadas

      // Dimensões reais do bloco interior (pode ser menor nas bordas do mapa)
      const fimLinha    = Math.min(LINHAS  - 1, blocoLinha  * 6 + 5)
      const fimColuna   = Math.min(COLUNAS - 1, blocoColuna * 6 + 5)
      const larguraBloco = (fimColuna   - anchoraColuna + 1) * TAM
      const alturaBloco  = (fimLinha    - anchoraLinha  + 1) * TAM
      const xBloco      = anchoraColuna * TAM
      const yBloco      = anchoraLinha  * TAM
      const hash        = hashCelula(anchoraLinha, anchoraColuna)
      const ocupantes   = ocupacaoPredios[`${anchoraLinha},${anchoraColuna}`] ?? 0

      if (eUmPredio) {
        // Prédio: ocupa 80% do bloco centralizado
        const larguraPredio = Math.round(larguraBloco * 0.80)
        const alturaPredio  = Math.round(alturaBloco  * 0.80)
        const xPredio       = xBloco + Math.round((larguraBloco - larguraPredio) / 2)
        const yPredio       = yBloco + Math.round((alturaBloco  - alturaPredio)  / 2)

        desenharPredioGrande(ctx, xPredio, yPredio, larguraPredio, alturaPredio, hash)

        // Efeito de água invadindo a base do prédio quando alagado
        if (estaAlagado) {
          const alturaAgua = Math.round(alturaPredio * 0.35)
          ctx.fillStyle = 'rgba(10,90,180,0.55)'
          ctx.fillRect(xPredio, yPredio + alturaPredio - alturaAgua, larguraPredio, alturaAgua)
          const yOnda  = yPredio + alturaPredio - alturaAgua
          const offset = Math.sin(contadorFrame * 0.09) * 3
          ctx.fillStyle = 'rgba(100,210,255,0.4)'
          ctx.fillRect(xPredio, yOnda + offset, larguraPredio, 3)
        }

      } else {
        // Casas distribuídas pelo quarteirão
        desenharCasasPorQuarteirao(ctx, xBloco, yBloco, larguraBloco, alturaBloco, hash)
      }

      // Indicador de ocupação se houver pessoas no prédio
      if (ocupantes > 0) {
        desenharOcupacaoBloco(ctx, xBloco, yBloco, larguraBloco, alturaBloco, ocupantes, capacidade)
      }
    }
  }
}

// ─── 8 casas por quarteirão (layout 3-2-3 escalonado) ────────────────────────

function desenharCasasPorQuarteirao(
  ctx:          CanvasRenderingContext2D,
  xBloco:       number,
  yBloco:       number,
  larguraBloco: number,
  alturaBloco:  number,
  hash:         number
): void {
  const larguraCasa = Math.round(larguraBloco * 0.26)
  const alturaCasa  = Math.round(alturaBloco  * 0.26)
  const margemX     = larguraBloco - larguraCasa
  const margemY     = alturaBloco  - alturaCasa

  // Posições de cada casa dentro do quarteirão (offsetY, offsetX)
  const posicoes: [number, number][] = [
    [0,          0          ],  // topo esquerda
    [0,          margemX / 2],  // topo centro
    [0,          margemX    ],  // topo direita
    [margemY / 2, margemX / 4],  // meio esquerda-centro
    [margemY / 2, margemX * 3/4],// meio direita-centro
    [margemY,    0          ],  // base esquerda
    [margemY,    margemX / 2],  // base centro
    [margemY,    margemX    ],  // base direita
  ]

  posicoes.forEach(([offsetY, offsetX], indice) => {
    const hashCasa = hashCelula(Math.round(hash * 1000) + indice * 37, indice * 13)
    desenharCasaPequena(
      ctx,
      xBloco + Math.round(offsetX),
      yBloco + Math.round(offsetY),
      larguraCasa, alturaCasa, hashCasa
    )
  })
}

function desenharCasaPequena(
  ctx:          CanvasRenderingContext2D,
  x:            number,
  y:            number,
  larguraCasa:  number,
  alturaCasa:   number,
  hash:         number
): void {
  const alturaTelhado = Math.round(alturaCasa * 0.32)
  const alturaParede  = alturaCasa - alturaTelhado

  // Paredes
  ctx.fillStyle = corDaParede(hash)
  ctx.fillRect(x, y + alturaTelhado, larguraCasa, alturaParede)

  // Sombra lateral direita
  const larguraSombra = Math.max(2, Math.round(larguraCasa * 0.07))
  ctx.fillStyle = 'rgba(0,0,0,0.13)'
  ctx.fillRect(x + larguraCasa - larguraSombra, y + alturaTelhado, larguraSombra, alturaParede)

  // Contorno da parede
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'
  ctx.lineWidth   = 1
  ctx.strokeRect(x + 0.5, y + alturaTelhado, larguraCasa - 1, alturaParede)

  // Telhado triangular
  ctx.fillStyle = corDoTelhado(hash)
  ctx.beginPath()
  ctx.moveTo(x - 2,              y + alturaTelhado)
  ctx.lineTo(x + larguraCasa / 2, y + 1)
  ctx.lineTo(x + larguraCasa + 2, y + alturaTelhado)
  ctx.closePath()
  ctx.fill()

  // Janela centralizada
  const larguraJanela = Math.max(3, Math.round(larguraCasa * 0.22))
  const alturaJanela  = Math.max(3, Math.round(alturaParede * 0.28))
  const xJanela       = x + Math.round((larguraCasa - larguraJanela) / 2)
  const yJanela       = y + alturaTelhado + Math.round(alturaParede * 0.12)
  ctx.fillStyle = 'rgba(0,0,0,0.28)'
  ctx.fillRect(xJanela - 1, yJanela - 1, larguraJanela + 2, alturaJanela + 2)
  ctx.fillStyle = 'rgba(255,248,130,0.88)'
  ctx.fillRect(xJanela, yJanela, larguraJanela, alturaJanela)

  // Porta
  const larguraPorta = Math.max(3, Math.round(larguraCasa * 0.20))
  const alturaPorta  = Math.max(4, Math.round(alturaParede * 0.40))
  ctx.fillStyle = '#3d2005'
  ctx.fillRect(x + Math.round((larguraCasa - larguraPorta) / 2), y + alturaCasa - alturaPorta, larguraPorta, alturaPorta)
}

// ─── Prédio grande (quarteirão inteiro) ──────────────────────────────────────

function desenharPredioGrande(
  ctx:          CanvasRenderingContext2D,
  x:            number,
  y:            number,
  larguraPredio: number,
  alturaPredio:  number,
  hash:         number
): void {
  // Corpo principal do prédio
  ctx.fillStyle = corDoPredio(hash)
  ctx.fillRect(x, y, larguraPredio, alturaPredio)

  // Contorno estrutural
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'
  ctx.lineWidth   = 2
  ctx.strokeRect(x + 1, y + 1, larguraPredio - 2, alturaPredio - 2)

  // Cobertura escura no topo
  const alturaCoberta = Math.max(4, Math.round(alturaPredio * 0.07))
  ctx.fillStyle = 'rgba(0,0,0,0.32)'
  ctx.fillRect(x, y, larguraPredio, alturaCoberta)

  // Faixas horizontais entre andares
  const totalAndares = 3
  const alturaAndar  = (alturaPredio - alturaCoberta) / totalAndares
  for (let andar = 1; andar < totalAndares; andar++) {
    ctx.fillStyle = 'rgba(0,0,0,0.12)'
    ctx.fillRect(x, y + alturaCoberta + andar * alturaAndar - 1, larguraPredio, 2)
  }

  // Grade de janelas (4 colunas × 4 linhas)
  const colunasJanelas = 4
  const linhasJanelas  = 4
  const larguraJanela  = Math.max(4, Math.round(larguraPredio * 0.1))
  const alturaJanela   = Math.max(4, Math.round(alturaPredio  * 0.08))
  const margemX        = Math.round(larguraPredio * 0.09)
  const margemY        = Math.round(alturaPredio  * 0.14)
  const espacoX        = colunasJanelas > 1 ? (larguraPredio - 2 * margemX - colunasJanelas * larguraJanela) / (colunasJanelas - 1) : 0
  const espacoY        = linhasJanelas  > 1 ? (alturaPredio  - 2 * margemY - linhasJanelas  * alturaJanela)  / (linhasJanelas  - 1) : 0

  for (let linhaJ = 0; linhaJ < linhasJanelas; linhaJ++) {
    for (let colunaJ = 0; colunaJ < colunasJanelas; colunaJ++) {
      // Moldura escura ao redor da janela
      ctx.fillStyle = 'rgba(0,0,0,0.28)'
      ctx.fillRect(
        x + margemX + colunaJ * (larguraJanela + espacoX) - 1,
        y + margemY + linhaJ  * (alturaJanela  + espacoY) - 1,
        larguraJanela + 2, alturaJanela + 2
      )
      // Janela amarelada
      ctx.fillStyle = 'rgba(255,252,130,0.82)'
      ctx.fillRect(
        x + margemX + colunaJ * (larguraJanela + espacoX),
        y + margemY + linhaJ  * (alturaJanela  + espacoY),
        larguraJanela, alturaJanela
      )
    }
  }

  // Térreo escuro na base
  const alturaTerrao = Math.round(alturaPredio * 0.12)
  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  ctx.fillRect(x, y + alturaPredio - alturaTerrao, larguraPredio, alturaTerrao)

  // Entrada principal
  const larguraEntrada = Math.max(8,  Math.round(larguraPredio * 0.18))
  const alturaEntrada  = Math.max(6,  Math.round(alturaPredio  * 0.1))
  ctx.fillStyle = '#1a1a2a'
  ctx.fillRect(x + Math.round((larguraPredio - larguraEntrada) / 2), y + alturaPredio - alturaEntrada, larguraEntrada, alturaEntrada)
}

// ─── Indicador de ocupação do prédio ─────────────────────────────────────────
// Mostra borda colorida e contagem de pessoas abrigadas no prédio.

function desenharOcupacaoBloco(
  ctx:          CanvasRenderingContext2D,
  x:            number,
  y:            number,
  larguraBloco: number,
  alturaBloco:  number,
  ocupantes:    number,
  capacidade:   number
): void {
  const predioLotado = ocupantes >= capacidade
  const corStatus    = predioLotado ? '#e74c3c' : '#2ecc71'  // vermelho = lotado, verde = com vaga

  // Borda colorida ao redor do bloco
  ctx.strokeStyle = predioLotado ? 'rgba(231,76,60,0.92)' : 'rgba(46,204,113,0.92)'
  ctx.lineWidth   = Math.max(3, Math.round(Math.min(larguraBloco, alturaBloco) * 0.04))
  ctx.strokeRect(x + 2, y + 2, larguraBloco - 4, alturaBloco - 4)

  // Quadradinhos representando pessoas abrigadas
  const tamanhoQuadrado  = Math.max(4, Math.round(Math.min(larguraBloco, alturaBloco) * 0.08))
  const maximoQuadrados  = Math.min(ocupantes, 8)
  const espacamento      = (larguraBloco - 8) / Math.max(maximoQuadrados, 1)

  for (let i = 0; i < maximoQuadrados; i++) {
    const xQuadrado = x + 4 + espacamento * i + (espacamento - tamanhoQuadrado) / 2
    const yQuadrado = y + alturaBloco - tamanhoQuadrado - 4
    // Sombra
    ctx.fillStyle = 'rgba(0,0,0,0.35)'
    ctx.fillRect(xQuadrado + 1, yQuadrado + 1, tamanhoQuadrado, tamanhoQuadrado)
    // Quadrado colorido
    ctx.fillStyle = corStatus
    ctx.fillRect(xQuadrado, yQuadrado, tamanhoQuadrado, tamanhoQuadrado)
  }

  // Texto com contagem no canto superior esquerdo do bloco
  const textoContagem = `${ocupantes}/${capacidade}`
  const tamanhoFonte  = Math.max(9, Math.round(Math.min(larguraBloco, alturaBloco) * 0.14))
  ctx.font         = `bold ${tamanhoFonte}px sans-serif`
  ctx.textAlign    = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle    = 'rgba(0,0,0,0.5)'
  ctx.fillText(textoContagem, x + 6, y + 6)
  ctx.fillStyle    = corStatus
  ctx.fillText(textoContagem, x + 5, y + 5)
}

// ─── Passo 4: Água alagando o terreno ────────────────────────────────────────

function desenharAguaAlagada(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  // Camada azul semitransparente sobre o terreno original
  ctx.fillStyle = 'rgba(10,90,180,0.87)'
  ctx.fillRect(x, y, TAM, TAM)

  // Reflexo animado na superfície da água
  const variacaoOnda = Math.sin((x + y) * 0.35 + contadorFrame * 0.07) * 0.13
  if (variacaoOnda > 0) {
    ctx.fillStyle = `rgba(100,210,255,${variacaoOnda})`
    ctx.fillRect(x, y, TAM, 3)
  }
}

// ─── Passo 6: Crista da frente de onda ───────────────────────────────────────

function desenharFrenteOnda(ctx: CanvasRenderingContext2D, estado: EstadoSimulacao): void {
  const xFrente  = estado.frenteOnda * TAM
  const alturaMapa = LINHAS * TAM

  // Gradiente suave à esquerda da onda (sombra da água chegando)
  const gradienteEsquerdo = ctx.createLinearGradient(xFrente - 30, 0, xFrente, 0)
  gradienteEsquerdo.addColorStop(0, 'rgba(0,120,200,0)')
  gradienteEsquerdo.addColorStop(1, 'rgba(0,160,240,0.3)')
  ctx.fillStyle = gradienteEsquerdo
  ctx.fillRect(xFrente - 30, 0, 30, alturaMapa)

  // Crista principal da onda (gradiente branco brilhante)
  const gradienteFrente = ctx.createLinearGradient(xFrente - 6, 0, xFrente + 22, 0)
  gradienteFrente.addColorStop(0,    'rgba(80,190,255,0.35)')
  gradienteFrente.addColorStop(0.3,  'rgba(210,245,255,0.88)')
  gradienteFrente.addColorStop(0.55, 'rgba(255,255,255,0.97)')
  gradienteFrente.addColorStop(0.75, 'rgba(190,240,255,0.6)')
  gradienteFrente.addColorStop(1,    'rgba(80,160,220,0)')
  ctx.fillStyle = gradienteFrente
  ctx.fillRect(xFrente - 6, 0, 28, alturaMapa)

  // Linha branca ondulada da frente de onda
  ctx.beginPath()
  for (let linha = 0; linha <= LINHAS; linha++) {
    const ondulacao = Math.sin(linha * 0.65 + contadorFrame * 0.09) * 4
    if (linha === 0) ctx.moveTo(xFrente + ondulacao, linha * TAM)
    else             ctx.lineTo(xFrente + ondulacao, linha * TAM)
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.92)'
  ctx.lineWidth   = 3
  ctx.stroke()

  // Espumas secundárias atrás da crista
  for (let linha = 0; linha < LINHAS; linha++) {
    const ondulacaoSecundaria = Math.sin(linha * 1.2 + contadorFrame * 0.13 + 2.1) * 3
    ctx.fillStyle = 'rgba(255,255,255,0.28)'
    ctx.fillRect(xFrente + ondulacaoSecundaria + 7, linha * TAM + 2, 4, TAM - 4)
  }
}

// ─── Passo 7: Pessoas ─────────────────────────────────────────────────────────

// Desenha uma pessoa que está dentro de um prédio (posição visual espalhada no interior do bloco)
function desenharPessoaNoPredio(ctx: CanvasRenderingContext2D, pessoa: Pessoa): void {
  // Calcula os limites do prédio onde esta pessoa está
  const blocoLinha    = Math.floor(pessoa.linha  / 6)
  const blocoColuna   = Math.floor(pessoa.coluna / 6)
  const anchoraLinha  = blocoLinha  * 6 + 1
  const anchoraColuna = blocoColuna * 6 + 1
  const fimLinha      = Math.min(LINHAS  - 1, blocoLinha  * 6 + 5)
  const fimColuna     = Math.min(COLUNAS - 1, blocoColuna * 6 + 5)
  const larguraBloco  = (fimColuna   - anchoraColuna + 1) * TAM
  const alturaBloco   = (fimLinha    - anchoraLinha  + 1) * TAM
  const larguraPredio = Math.round(larguraBloco * 0.80)
  const alturaPredio  = Math.round(alturaBloco  * 0.80)
  const xPredio       = anchoraColuna * TAM + Math.round((larguraBloco - larguraPredio) / 2)
  const yPredio       = anchoraLinha  * TAM + Math.round((alturaBloco  - alturaPredio)  / 2)

  // Posição única por pessoa dentro do prédio — derivada da semente individual
  // para evitar que todas se empilhem no mesmo ponto
  const margem = RAIO_PESSOA + 2
  const hashX  = (pessoa.semente * 9301  + 49297) % 1
  const hashY  = (pessoa.semente * 233280 + 12345) % 1
  const xPessoa = xPredio + margem + hashX * Math.max(0, larguraPredio - 2 * margem)
  const yPessoa = yPredio + margem + hashY * Math.max(0, alturaPredio  - 2 * margem)

  desenharPessoa(ctx, { ...pessoa, colunaPixel: xPessoa, linhaPixel: yPessoa })
}

// Desenha uma pessoa individual com o ícone correspondente ao seu estado
function desenharPessoa(ctx: CanvasRenderingContext2D, pessoa: Pessoa): void {
  const x    = pessoa.colunaPixel
  const y    = pessoa.linhaPixel
  const raio = pessoa.estado === 'fugindo' ? RAIO_PESSOA : RAIO_PESSOA - 1

  // Aura pulsante para quem está fugindo (chama atenção visual)
  if (pessoa.estado === 'fugindo') {
    const pulso = Math.abs(Math.sin(contadorFrame * 0.14)) * (RAIO_PESSOA * 1.2)
    ctx.beginPath()
    ctx.arc(x, y, raio + pulso, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(231,76,60,0.22)'
    ctx.fill()
  }

  // Sombra
  ctx.beginPath()
  ctx.arc(x + 1.5, y + 1.5, raio, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(0,0,0,0.5)'
  ctx.fill()

  // Círculo da pessoa
  ctx.beginPath()
  ctx.arc(x, y, raio, 0, Math.PI * 2)
  ctx.fillStyle = corDaPessoa(pessoa.estado)
  ctx.fill()
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth   = 2.5
  ctx.stroke()

  // Ícone interno: seta (fugindo), triângulo (abrigada) ou X (ilhada)
  const tamanho = Math.max(2, raio * 0.55)

  if (pessoa.estado === 'fugindo') {
    // Seta →
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'
    ctx.lineWidth   = 1.8
    ctx.beginPath()
    ctx.moveTo(x - tamanho, y)
    ctx.lineTo(x + tamanho, y)
    ctx.moveTo(x + tamanho * 0.4, y - tamanho * 0.6)
    ctx.lineTo(x + tamanho,       y)
    ctx.lineTo(x + tamanho * 0.4, y + tamanho * 0.6)
    ctx.stroke()

  } else if (pessoa.estado === 'abrigada') {
    // Triângulo ▲
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    ctx.beginPath()
    ctx.moveTo(x,          y - tamanho)
    ctx.lineTo(x - tamanho, y + tamanho * 0.5)
    ctx.lineTo(x + tamanho, y + tamanho * 0.5)
    ctx.closePath()
    ctx.fill()

  } else if (pessoa.estado === 'ilhada') {
    // X ✕
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'
    ctx.lineWidth   = 2
    ctx.beginPath()
    ctx.moveTo(x - tamanho, y - tamanho)
    ctx.lineTo(x + tamanho, y + tamanho)
    ctx.moveTo(x + tamanho, y - tamanho)
    ctx.lineTo(x - tamanho, y + tamanho)
    ctx.stroke()
  }
  // 'segura': sem ícone — o círculo amarelo na montanha já é autoexplicativo
}

// Retorna a cor do círculo de acordo com o estado da pessoa
function corDaPessoa(estado: Pessoa['estado']): string {
  switch (estado) {
    case 'segura':   return '#f1c40f'  // amarelo — chegou à montanha
    case 'fugindo':  return '#e74c3c'  // vermelho — em fuga
    case 'ilhada':   return '#3498db'  // azul     — presa pela água
    case 'abrigada': return '#2ecc71'  // verde    — dentro de um prédio
  }
}

// ─── Grade do autômato celular ────────────────────────────────────────────────

function desenharGrade(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = 'rgba(0,0,0,0.06)'
  ctx.lineWidth   = 0.5

  for (let coluna = 0; coluna <= COLUNAS; coluna++) {
    ctx.beginPath()
    ctx.moveTo(coluna * TAM, 0)
    ctx.lineTo(coluna * TAM, LINHAS * TAM)
    ctx.stroke()
  }
  for (let linha = 0; linha <= LINHAS; linha++) {
    ctx.beginPath()
    ctx.moveTo(0,          linha * TAM)
    ctx.lineTo(COLUNAS * TAM, linha * TAM)
    ctx.stroke()
  }
}
