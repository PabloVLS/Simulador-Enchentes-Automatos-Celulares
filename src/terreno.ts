// ─── terreno.ts ───────────────────────────────────────────────────────────────
// Gera o mapa inicial com todas as células do autômato celular.
// O mapa é dividido em zonas da esquerda para a direita:
//   Oceano → Praia → Cidade Baixa → Cidade Média → Floresta/Montanha
// ──────────────────────────────────────────────────────────────────────────────

import { Celula, EstadoTerreno, Predio } from './tipos'

export const LINHAS = 34

// Desconta o cabeçalho e o painel lateral para calcular o espaço disponível para o canvas
const ALTURA_RESERVADA  = 42    // cabeçalho em pixels
const LARGURA_RESERVADA = 220   // painel lateral em pixels

const alturaDisponivel  = window.innerHeight - ALTURA_RESERVADA
const larguraDisponivel = window.innerWidth  - LARGURA_RESERVADA

// Cada célula é um quadrado; preenchemos a altura disponível com LINHAS células
export const TAMANHO_CELULA = Math.max(13, Math.floor(alturaDisponivel / LINHAS))

// O número de colunas preenche a largura restante com células do mesmo tamanho
export const COLUNAS = Math.max(46, Math.floor(larguraDisponivel / TAMANHO_CELULA))

// ─── Limites de cada zona (em número de colunas) ──────────────────────────────

export const COL_PRAIA_FIM  = 9                          // a praia vai das colunas 0 até 9
const        COL_BAIXO_FIM  = Math.floor(COLUNAS * 0.38) // cidade baixa termina aqui
const        COL_MEDIO_FIM  = Math.floor(COLUNAS * 0.72) // cidade média termina aqui
export const INICIO_ALTO    = COL_MEDIO_FIM + 1          // zona alta começa aqui

// A montanha fica no canto superior-direito e é o principal refúgio quando os prédios enchem
export const MONTANHA_LINHA_FIM  = Math.floor(LINHAS * 0.33)
export const MONTANHA_COL_INICIO = COLUNAS - Math.max(10, Math.floor(COLUNAS * 0.12))

// ─── Função auxiliar: número pseudo-aleatório estável por posição ─────────────
// Retorna sempre o mesmo valor entre 0 e 1 para a mesma célula (linha, coluna).
// Isso garante que decorações visuais como árvores e cores não mudem a cada frame.
export function hashCelula(linha: number, coluna: number): number {
  return (((linha * 1317 + coluna * 5381) >>> 0) % 10000) / 10000
}

// ─── Detecção de edifícios ────────────────────────────────────────────────────
// O mapa é dividido em quarteirões de 6×6 células.
// As bordas de cada quarteirão são ruas; o interior (5×5) é o terreno do bloco.
// Cada quarteirão tem exatamente um prédio, identificado pela célula "âncora":
// a primeira célula interna do bloco (posição [bloco*6+1, bloco*6+1]).
export function ehEdificio(linha: number, coluna: number, terreno: EstadoTerreno): boolean {
  if (coluna <= COL_PRAIA_FIM) return false   // sem prédios na praia ou no oceano
  if (terreno !== 'medio')     return false   // apenas zona média tem prédios que servem de abrigo

  // A âncora de um quarteirão é a posição interna mais próxima do canto superior-esquerdo
  const anchoraLinha  = Math.floor(linha  / 6) * 6 + 1
  const anchoraColuna = Math.floor(coluna / 6) * 6 + 1

  return linha === anchoraLinha && coluna === anchoraColuna
}

// ─── Geração do grid completo ─────────────────────────────────────────────────

export function gerarTerreno(): Celula[][] {
  const grid: Celula[][] = []

  for (let linha = 0; linha < LINHAS; linha++) {
    grid[linha] = []
    for (let coluna = 0; coluna < COLUNAS; coluna++) {
      grid[linha][coluna] = criarCelula(linha, coluna)
    }
  }

  return grid
}

// Percorre o grid e retorna a lista de prédios (uma entrada por célula âncora encontrada)
export function detectarPredios(grid: Celula[][]): Predio[] {
  const predios: Predio[] = []

  for (let linha = 0; linha < LINHAS; linha++) {
    for (let coluna = 0; coluna < COLUNAS; coluna++) {
      if (ehEdificio(linha, coluna, grid[linha][coluna].terreno)) {
        predios.push({ linha, coluna })
      }
    }
  }

  return predios
}

// ─── Criação de uma célula individual ────────────────────────────────────────
// Define o tipo de terreno e a elevação de acordo com a posição no mapa.

function criarCelula(linha: number, coluna: number): Celula {
  let terreno:  EstadoTerreno
  let elevacao: number

  if (coluna <= 4) {
    // Oceano: primeiras colunas, sempre alagado
    terreno  = 'oceano'
    elevacao = 0

  } else if (coluna <= COL_PRAIA_FIM) {
    // Praia: faixa de areia entre o oceano e a cidade
    terreno  = 'baixo'
    elevacao = 1

  } else if (coluna <= COL_BAIXO_FIM) {
    // Cidade baixa: terreno plano, pode ter ruas
    terreno  = ehRua(linha, coluna) ? 'rua' : 'baixo'
    elevacao = 1

  } else if (coluna <= COL_MEDIO_FIM) {
    // Cidade média: onde ficam os prédios que servem de abrigo
    terreno  = ehRua(linha, coluna) ? 'rua' : 'medio'
    elevacao = 2

  } else {
    // Zona alta: pode ser floresta (elev. 1) ou montanha (elev. 3)
    terreno = 'alto'
    const naMontanha = linha < MONTANHA_LINHA_FIM && coluna >= MONTANHA_COL_INICIO
    // Só a montanha tem elevação 3 — alta o suficiente para resistir ao tsunami
    elevacao = naMontanha ? 3 : 1
  }

  return {
    terreno,
    elevacao,
    nivelAgua: terreno === 'oceano' ? 1 : 0,  // oceano começa alagado; o resto começa seco
  }
}

// Ruas aparecem a cada 6 células, criando um padrão de quarteirões no mapa
function ehRua(linha: number, coluna: number): boolean {
  return linha % 6 === 0 || coluna % 6 === 0
}
