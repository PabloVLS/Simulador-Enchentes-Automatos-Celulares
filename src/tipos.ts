// ─── tipos.ts ─────────────────────────────────────────────────────────────────
// Define as estruturas de dados usadas em todo o projeto.
// Altere aqui para mudar como as entidades são representadas.
// ──────────────────────────────────────────────────────────────────────────────

// Tipo de terreno de cada célula do mapa
export type EstadoTerreno = 'oceano' | 'baixo' | 'medio' | 'alto' | 'rua'

// Situação atual de cada pessoa na simulação
export type EstadoPessoa = 'segura' | 'fugindo' | 'ilhada' | 'abrigada'

// Representa um quadrado do mapa (cada célula do autômato celular)
export interface Celula {
  terreno:   EstadoTerreno
  nivelAgua: number   // 0 = seco, 1 = alagado
  elevacao:  number   // 0 = mar, 1 = baixo, 2 = médio, 3 = montanha
}

// Prédio que pode servir de abrigo para as pessoas
export interface Predio {
  linha:  number
  coluna: number
}

// Representa uma pessoa se movendo pelo mapa
export interface Pessoa {
  linha:  number
  coluna: number
  estado: EstadoPessoa

  // Posição visual suavizada — animada frame a frame para ficar fluida
  linhaPixel:  number
  colunaPixel: number

  // Destino atual da pessoa (um prédio ou a montanha); null = sem destino
  alvoLinha:  number | null
  alvoColuna: number | null

  // Contador regressivo: a pessoa só se move quando chega a zero
  ticksParaMover: number

  // Intervalo entre movimentos — cada pessoa tem o seu, criando velocidades variadas
  velocidadeBase: number

  // Célula de onde a pessoa veio — usada para evitar que ela fique indo e voltando
  linhaAnterior:  number
  colunaAnterior: number

  // Número único e estável por pessoa — usado para espalhá-las visualmente dentro do prédio
  semente: number
}

// Estado completo da simulação em um dado instante
export interface EstadoSimulacao {
  geracao:    number
  fase:       'calmaria' | 'alerta' | 'onda' | 'encerrado'
  frenteOnda: number       // coluna onde a frente da onda se encontra atualmente
  grid:       Celula[][]
  pessoas:    Pessoa[]
  predios:    Predio[]     // lista gerada uma única vez no início
}

// Parâmetros que o usuário pode ajustar pelo painel lateral
export interface Configuracoes {
  velocidadeAgua:      number   // quão rápido a água avança (1 a 10)
  velocidadeSimulacao: number   // velocidade geral da simulação (1 a 3)
  densidadePessoas:    number   // proporção de células com pessoas (0.05 a 1.0)
  capacidadePredio:    number   // máximo de pessoas que cabem em cada prédio
}
