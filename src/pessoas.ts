// ─── pessoas.ts ───────────────────────────────────────────────────────────────
// Controla o comportamento de cada pessoa na simulação.
// Cada pessoa age como um agente autônomo: escolhe um destino (prédio ou montanha)
// e se move um passo por vez em direção a ele, desviando de obstáculos e água.
// ──────────────────────────────────────────────────────────────────────────────

import { Celula, Pessoa, Predio } from './tipos'
import {
  LINHAS, COLUNAS, TAMANHO_CELULA, hashCelula,
  INICIO_ALTO, MONTANHA_LINHA_FIM, MONTANHA_COL_INICIO
} from './terreno'

// Atalho para o tamanho de cada célula em pixels
const TAM = TAMANHO_CELULA

// Fator de suavização da animação: quanto mais próximo de 1, mais rápida a transição visual
// (0.28 significa que a cada frame, a pessoa percorre 28% do caminho restante até o centro da célula)
const FATOR_SUAVIZACAO = 0.28

// ─── Geração das pessoas ──────────────────────────────────────────────────────
// Espalha pessoas pelo mapa de acordo com a densidade configurada pelo usuário.

export function gerarPessoas(grid: Celula[][], densidade: number): Pessoa[] {
  const pessoas: Pessoa[] = []

  for (let linha = 0; linha < LINHAS; linha++) {
    for (let coluna = 0; coluna < COLUNAS; coluna++) {
      const { terreno } = grid[linha][coluna]

      // Só nasce em terreno habitável (não no oceano nem na montanha)
      const ehHabitavel = terreno === 'baixo' || terreno === 'medio' || terreno === 'rua'
      if (!ehHabitavel) continue

      // Usa a densidade para decidir aleatoriamente se esta célula terá uma pessoa
      if (Math.random() >= densidade) continue

      // Não coloca pessoas no interior dos quarteirões da cidade média (são prédios por dentro)
      if (terreno === 'medio' && linha % 6 !== 0 && coluna % 6 !== 0) continue

      // Cada pessoa tem uma velocidade ligeiramente diferente (1, 2 ou 3 gerações por passo)
      const velocidadeInicial = 1 + Math.floor(hashCelula(linha, coluna) * 3)

      pessoas.push({
        linha,
        coluna,
        estado:        'segura',
        linhaPixel:    linha  * TAM + TAM / 2,
        colunaPixel:   coluna * TAM + TAM / 2,
        alvoLinha:     null,
        alvoColuna:    null,
        ticksParaMover:  velocidadeInicial,
        velocidadeBase:  velocidadeInicial,
        linhaAnterior:   linha,
        colunaAnterior:  coluna,
        semente:         Math.random(),
      })
    }
  }

  return pessoas
}

// ─── Movimento de todas as pessoas ───────────────────────────────────────────
// Processa cada pessoa uma por vez e retorna a lista atualizada.

export function moverPessoas(
  pessoas:    Pessoa[],
  grid:       Celula[][],
  predios:    Predio[],
  capacidade: number
): Pessoa[] {
  // Conta quantas pessoas já estão abrigadas em cada prédio
  // (usada para saber se ainda há vagas)
  const ocupacaoPredios: Record<string, number> = {}
  for (const pessoa of pessoas) {
    if (pessoa.estado === 'abrigada') {
      const chave = `${pessoa.linha},${pessoa.coluna}`
      ocupacaoPredios[chave] = (ocupacaoPredios[chave] ?? 0) + 1
    }
  }

  // Processa cada pessoa e coleta os resultados
  const resultado: Pessoa[] = []
  for (const pessoa of pessoas) {
    resultado.push(processarPessoa(pessoa, grid, predios, ocupacaoPredios, capacidade))
  }
  return resultado
}

// ─── Lógica de uma pessoa ─────────────────────────────────────────────────────
// Decide o que a pessoa faz nesta geração: ficar parada, se mover ou mudar de estado.

function processarPessoa(
  pessoa:          Pessoa,
  grid:            Celula[][],
  predios:         Predio[],
  ocupacaoPredios: Record<string, number>,
  capacidade:      number
): Pessoa {

  // Ilhada: presa pela água, não se move mais
  if (pessoa.estado === 'ilhada') {
    return atualizarVisual(pessoa)
  }

  // Abrigada: está dentro de um prédio, permanece lá para sempre
  if (pessoa.estado === 'abrigada') {
    return atualizarVisual(pessoa)
  }

  // Segura: chegou à montanha; só sai se de alguma forma sair da zona da montanha
  if (pessoa.estado === 'segura') {
    const estaNaMontanha = pessoa.linha < MONTANHA_LINHA_FIM && pessoa.coluna >= MONTANHA_COL_INICIO
    if (estaNaMontanha) {
      return atualizarVisual(pessoa)
    }
    // Saiu da zona da montanha — volta a fugir
    return { ...atualizarVisual(pessoa), estado: 'fugindo', alvoLinha: null, alvoColuna: null }
  }

  // Se a célula atual foi alagada, a pessoa fica ilhada (perdida)
  if (grid[pessoa.linha]?.[pessoa.coluna]?.nivelAgua === 1) {
    return { ...atualizarVisual(pessoa), estado: 'ilhada', alvoLinha: null, alvoColuna: null }
  }

  // Ainda não é hora de se mover — decrementa o contador e aguarda
  if (pessoa.ticksParaMover > 1) {
    return { ...atualizarVisual(pessoa), ticksParaMover: pessoa.ticksParaMover - 1 }
  }

  // ─── Hora de dar um passo ───

  const alvo = escolherAlvo(pessoa, grid, predios, ocupacaoPredios, capacidade)

  // Sem destino disponível — fica parada por mais uma rodada
  if (alvo === null) {
    return {
      ...atualizarVisual(pessoa),
      alvoLinha:      null,
      alvoColuna:     null,
      ticksParaMover: pessoa.velocidadeBase,
    }
  }

  // Verifica se a pessoa já chegou ao destino
  if (pessoa.linha === alvo.linha && pessoa.coluna === alvo.coluna) {
    const celulaDestino = grid[alvo.linha][alvo.coluna]
    const chavePrediO   = `${alvo.linha},${alvo.coluna}`

    // Entra no prédio se houver vaga disponível
    const temVagaNoPrediO = ehPredioNaPosicao(alvo.linha, alvo.coluna, predios)
                          && (ocupacaoPredios[chavePrediO] ?? 0) < capacidade

    if (temVagaNoPrediO) {
      ocupacaoPredios[chavePrediO] = (ocupacaoPredios[chavePrediO] ?? 0) + 1
      return {
        ...atualizarVisual(pessoa),
        estado:         'abrigada',
        alvoLinha:      null,
        alvoColuna:     null,
        ticksParaMover: pessoa.velocidadeBase,
      }
    }

    // Chegou à montanha — está segura
    if (celulaDestino.terreno === 'alto') {
      const chegouNaMontanha = alvo.linha < MONTANHA_LINHA_FIM && alvo.coluna >= MONTANHA_COL_INICIO
      if (chegouNaMontanha) {
        return {
          ...atualizarVisual(pessoa),
          estado:         'segura',
          alvoLinha:      null,
          alvoColuna:     null,
          ticksParaMover: pessoa.velocidadeBase,
        }
      }
      // Chegou em floresta (não é refúgio) — escolhe novo destino na próxima geração
      return {
        ...atualizarVisual(pessoa),
        alvoLinha:      null,
        alvoColuna:     null,
        ticksParaMover: pessoa.velocidadeBase,
      }
    }

    // Destino inválido — redefine e tenta novamente na próxima geração
    return {
      ...atualizarVisual(pessoa),
      alvoLinha:      null,
      alvoColuna:     null,
      ticksParaMover: pessoa.velocidadeBase,
    }
  }

  // Move um passo em direção ao destino escolhido
  const novaPosicao = darUmPasso(
    pessoa.linha,         pessoa.coluna,
    alvo.linha,           alvo.coluna,
    grid,
    pessoa.linhaAnterior, pessoa.colunaAnterior
  )

  return {
    ...pessoa,
    linha:          novaPosicao.linha,
    coluna:         novaPosicao.coluna,
    linhaAnterior:  pessoa.linha,
    colunaAnterior: pessoa.coluna,
    alvoLinha:      alvo.linha,
    alvoColuna:     alvo.coluna,
    ticksParaMover: pessoa.velocidadeBase,
    linhaPixel:     pessoa.linhaPixel,
    colunaPixel:    pessoa.colunaPixel,
  }
}

// ─── Escolha do destino ───────────────────────────────────────────────────────
// Decide para onde a pessoa deve ir: prédio mais próximo com vaga, ou a montanha.

function escolherAlvo(
  pessoa:          Pessoa,
  grid:            Celula[][],
  predios:         Predio[],
  ocupacaoPredios: Record<string, number>,
  capacidade:      number
): { linha: number; coluna: number } | null {

  // Mantém o destino atual se ele ainda for válido (não alagou e ainda tem vaga)
  if (pessoa.alvoLinha !== null && pessoa.alvoColuna !== null) {
    const celulaAlvo = grid[pessoa.alvoLinha]?.[pessoa.alvoColuna]
    if (celulaAlvo && celulaAlvo.nivelAgua === 0) {
      const destinoEhAlto = celulaAlvo.terreno === 'alto'
      const destinoTemVaga = (ocupacaoPredios[`${pessoa.alvoLinha},${pessoa.alvoColuna}`] ?? 0) < capacidade
      if (destinoEhAlto || destinoTemVaga) {
        return { linha: pessoa.alvoLinha, coluna: pessoa.alvoColuna }
      }
    }
  }

  // Tenta o prédio mais próximo com pelo menos uma vaga disponível
  const predioAlvo = predioMaisProximo(pessoa, predios, grid, ocupacaoPredios, capacidade)
  if (predioAlvo) {
    return { linha: predioAlvo.linha, coluna: predioAlvo.coluna }
  }

  // Prédios lotados ou inacessíveis → corre em direção à montanha
  return montanhaMaisProxima(pessoa, grid)
}

// ─── Prédio mais próximo com vaga ────────────────────────────────────────────

function predioMaisProximo(
  pessoa:          Pessoa,
  predios:         Predio[],
  grid:            Celula[][],
  ocupacaoPredios: Record<string, number>,
  capacidade:      number
): Predio | null {
  let melhorPrediO:  Predio | null = null
  let menorDistancia = Infinity

  for (const predio of predios) {
    const celula = grid[predio.linha]?.[predio.coluna]

    // Pula prédios alagados
    if (!celula || celula.nivelAgua === 1) continue

    // Pula prédios lotados
    const ocupantes = ocupacaoPredios[`${predio.linha},${predio.coluna}`] ?? 0
    if (ocupantes >= capacidade) continue

    // Distância de Manhattan: soma das diferenças absolutas de linha e coluna
    const distancia = Math.abs(predio.linha - pessoa.linha) + Math.abs(predio.coluna - pessoa.coluna)

    if (distancia < menorDistancia) {
      menorDistancia = distancia
      melhorPrediO   = predio
    }
  }

  return melhorPrediO
}

// ─── Refúgio na montanha ──────────────────────────────────────────────────────
// Cada pessoa mira em um ponto diferente da montanha para não se empilharem.
// O destino é determinístico (baseado na posição da pessoa), então sempre o mesmo.

function montanhaMaisProxima(
  pessoa: Pessoa,
  grid:   Celula[][]
): { linha: number; coluna: number } | null {
  const alturaZonaMontanha  = MONTANHA_LINHA_FIM
  const larguraZonaMontanha = COLUNAS - MONTANHA_COL_INICIO

  // Gera um alvo único para esta pessoa dentro da zona da montanha
  const alvoLinha  = Math.floor(hashCelula(pessoa.linha * 13, pessoa.coluna * 7)  * alturaZonaMontanha)
  const alvoColuna = MONTANHA_COL_INICIO
                   + Math.floor(hashCelula(pessoa.coluna * 11, pessoa.linha * 5)  * larguraZonaMontanha)

  const celulaAlvo = grid[alvoLinha]?.[alvoColuna]
  if (celulaAlvo?.terreno === 'alto' && celulaAlvo.nivelAgua === 0) {
    return { linha: alvoLinha, coluna: alvoColuna }
  }

  // Alternativa 1: primeira célula disponível na zona da montanha
  for (let l = 0; l < MONTANHA_LINHA_FIM; l++) {
    for (let c = MONTANHA_COL_INICIO; c < COLUNAS; c++) {
      const cel = grid[l]?.[c]
      if (cel?.terreno === 'alto' && cel.nivelAgua === 0) {
        return { linha: l, coluna: c }
      }
    }
  }

  // Alternativa 2: qualquer célula alta disponível no mapa
  for (let l = 0; l < LINHAS; l++) {
    for (let c = INICIO_ALTO; c < COLUNAS; c++) {
      const cel = grid[l]?.[c]
      if (cel?.terreno === 'alto' && cel.nivelAgua === 0) {
        return { linha: l, coluna: c }
      }
    }
  }

  return null  // não há refúgio disponível
}

// Verifica se existe um prédio registrado nessa posição exata
function ehPredioNaPosicao(linha: number, coluna: number, predios: Predio[]): boolean {
  return predios.some(predio => predio.linha === linha && predio.coluna === coluna)
}

// ─── Passo de movimento ───────────────────────────────────────────────────────
// A pessoa se move um passo por vez em direção ao alvo.
// Primeiro tenta ir direto; se bloqueado, desvia pelos lados.

function darUmPasso(
  linhaAtual:     number,
  colunaAtual:    number,
  alvoLinha:      number,
  alvoColuna:     number,
  grid:           Celula[][],
  linhaAnterior:  number,
  colunaAnterior: number
): { linha: number; coluna: number } {

  // Direção geral para o alvo: -1, 0 ou +1 em cada eixo
  const direcaoLinha  = Math.sign(alvoLinha  - linhaAtual)
  const direcaoColuna = Math.sign(alvoColuna - colunaAtual)

  // Lista de posições candidatas em ordem de preferência:
  //   1) Direto ao alvo (horizontal e vertical)
  //   2) Perpendicular (contorna obstáculos sem retroceder)
  //   3) Retroceder (último recurso, para não travar)
  const candidatos: Array<[number, number]> = []

  if (direcaoColuna !== 0) candidatos.push([linhaAtual,               colunaAtual + direcaoColuna])
  if (direcaoLinha  !== 0) candidatos.push([linhaAtual + direcaoLinha, colunaAtual               ])

  candidatos.push(
    [linhaAtual + 1, colunaAtual    ],
    [linhaAtual - 1, colunaAtual    ],
    [linhaAtual,     colunaAtual + 1],
    [linhaAtual,     colunaAtual - 1],
  )

  if (direcaoColuna !== 0) candidatos.push([linhaAtual,               colunaAtual - direcaoColuna])
  if (direcaoLinha  !== 0) candidatos.push([linhaAtual - direcaoLinha, colunaAtual               ])

  // Verifica se uma posição é segura e acessível para caminhar
  const ePosicaoValida = (novaLinha: number, novaColuna: number): boolean => {
    if (novaLinha < 0 || novaLinha >= LINHAS || novaColuna < 0 || novaColuna >= COLUNAS) return false
    const celula = grid[novaLinha][novaColuna]
    if (celula.nivelAgua === 1)      return false  // não entra em água
    if (celula.terreno === 'oceano') return false  // não entra no oceano

    // Não atravessa o interior de quarteirões com prédio (só anda pela rua ou vai ao destino exato)
    const interiorDePredio = celula.terreno === 'medio'
                          && novaLinha % 6 !== 0
                          && novaColuna % 6 !== 0
    if (interiorDePredio && !(novaLinha === alvoLinha && novaColuna === alvoColuna)) return false

    return true
  }

  // 1ª tentativa: qualquer candidato válido, exceto a célula de onde veio (evita vai-e-vem)
  for (const [novaLinha, novaColuna] of candidatos) {
    if (!ePosicaoValida(novaLinha, novaColuna)) continue
    if (novaLinha === linhaAnterior && novaColuna === colunaAnterior) continue
    return { linha: novaLinha, coluna: novaColuna }
  }

  // 2ª tentativa: se completamente bloqueada, permite voltar para não travar
  for (const [novaLinha, novaColuna] of candidatos) {
    if (!ePosicaoValida(novaLinha, novaColuna)) continue
    return { linha: novaLinha, coluna: novaColuna }
  }

  // Não tem para onde ir — fica parada
  return { linha: linhaAtual, coluna: colunaAtual }
}

// ─── Suavização visual ────────────────────────────────────────────────────────
// Chamada a cada frame para animar o deslocamento entre células de forma fluida.

export function suavizarPosicoes(pessoas: Pessoa[]): Pessoa[] {
  return pessoas.map(atualizarVisual)
}

function atualizarVisual(pessoa: Pessoa): Pessoa {
  // Destino visual: centro da célula lógica onde a pessoa está
  const destinoLinhaPixel  = pessoa.linha  * TAM + TAM / 2
  const destinoColunaPixel = pessoa.coluna * TAM + TAM / 2

  return {
    ...pessoa,
    linhaPixel:  interpolar(pessoa.linhaPixel,  destinoLinhaPixel,  FATOR_SUAVIZACAO),
    colunaPixel: interpolar(pessoa.colunaPixel, destinoColunaPixel, FATOR_SUAVIZACAO),
  }
}

// Interpolação linear: move 'origem' em direção a 'destino' pelo fator t
// t = 0 → não move;  t = 1 → teleporta direto ao destino
function interpolar(origem: number, destino: number, t: number): number {
  return origem + (destino - origem) * t
}
