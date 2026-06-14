// automato.ts — regras do autômato celular (alagamento, fases, reação das pessoas)

import { Celula, EstadoSimulacao, Configuracoes } from './tipos'
import { LINHAS, COLUNAS } from './terreno'
import { moverPessoas } from './pessoas'

const GERACAO_ALERTA = 30  // geração em que a sirene dispara e as pessoas fogem
const GERACAO_ONDA   = 40  // geração em que a água começa a avançar

// Calcula o próximo estado da simulação sem modificar o estado atual
export function proximaGeracao(estado: EstadoSimulacao, config: Configuracoes): EstadoSimulacao {
  const { geracao, fase, frenteOnda, grid, pessoas, predios } = estado

  // Cópia rasa de cada célula — regras sempre leem o estado antigo, nunca o novo
  const novoGrid: Celula[][] = grid.map(linha => linha.map(celula => ({ ...celula })))

  let novaFase = fase

  // Transições de fase em ordem: calmaria → alerta → onda → encerrado
  if (geracao >= GERACAO_ALERTA && fase === 'calmaria') novaFase = 'alerta'
  if (geracao >= GERACAO_ONDA   && fase === 'alerta')   novaFase = 'onda'

  // Avança a régua da onda (velocidadeAgua/5 colunas por geração)
  let novaFrenteOnda = frenteOnda
  if (novaFase === 'onda') {
    novaFrenteOnda = Math.min(frenteOnda + config.velocidadeAgua / 5, COLUNAS - 1)
  }

  // Aplica as regras de alagamento célula a célula
  for (let linha = 0; linha < LINHAS; linha++) {
    for (let coluna = 0; coluna < COLUNAS; coluna++) {
      const celula = novoGrid[linha][coluna]

      // Regra 1: oceano sempre alagado
      if (celula.terreno === 'oceano') {
        celula.nivelAgua = 1
        continue
      }

      // Regra 2: montanha (elevação ≥ 3) nunca alaga
      if (celula.terreno === 'alto' && celula.elevacao >= 3) {
        celula.nivelAgua = 0
        continue
      }

      // Fora da fase onda, nenhuma outra regra se aplica
      if (novaFase !== 'onda') continue

      // Coluna ainda não alcançada pela frente da onda
      if (coluna > Math.floor(novaFrenteOnda)) continue

      // Regra 3: baixo/rua/alto alaga se o vizinho da esquerda já estiver alagado
      const ehTerreBaixo = celula.terreno === 'baixo'
                        || celula.terreno === 'rua'
                        || celula.terreno === 'alto'
      if (ehTerreBaixo) {
        const vizinhoEsquerda = coluna > 0 ? novoGrid[linha][coluna - 1] : null
        if (vizinhoEsquerda?.nivelAgua === 1 || coluna === 0) {
          celula.nivelAgua = 1
        }
      }

      // Regra 4: terreno médio (cidade) só alaga com ≥ 2 vizinhos alagados
      if (celula.terreno === 'medio') {
        if (contarVizinhosAlagados(novoGrid, linha, coluna) >= 2) {
          celula.nivelAgua = 1
        }
      }
    }
  }

  let novasPessoas = pessoas

  // Na transição calmaria→alerta todas as pessoas entram em fuga
  if (novaFase === 'alerta' && fase === 'calmaria') {
    novasPessoas = pessoas.map(pessoa => ({ ...pessoa, estado: 'fugindo' as const }))
  }

  // Durante alerta e onda as pessoas se movem a cada geração
  if (novaFase === 'alerta' || novaFase === 'onda') {
    novasPessoas = moverPessoas(novasPessoas, novoGrid, predios, config.capacidadePredio)
  }

  // Onda atravessou o mapa inteiro → encerra a simulação
  if (novaFase === 'onda' && novaFrenteOnda >= COLUNAS - 1) {
    novaFase = 'encerrado'
  }

  return {
    geracao:    geracao + 1,
    fase:       novaFase,
    frenteOnda: novaFrenteOnda,
    grid:       novoGrid,
    pessoas:    novasPessoas,
    predios,
  }
}

// Conta quantos dos 4 vizinhos ortogonais estão alagados (usado pela Regra 4)
function contarVizinhosAlagados(grid: Celula[][], linha: number, coluna: number): number {
  const direcoes = [[-1, 0], [1, 0], [0, -1], [0, 1]]  // cima, baixo, esq, dir

  let total = 0
  for (const [dl, dc] of direcoes) {
    const l = linha  + dl
    const c = coluna + dc
    // Ignora posições fora dos limites do mapa
    if (l >= 0 && l < LINHAS && c >= 0 && c < COLUNAS && grid[l][c].nivelAgua === 1) {
      total++
    }
  }
  return total
}
