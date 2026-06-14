// ─── main.ts ──────────────────────────────────────────────────────────────────
// Ponto de entrada da aplicação.
// Conecta a interface HTML com a simulação:
//   - Lê os controles do painel e atualiza as configurações
//   - Controla o loop de animação (iniciar, pausar, reiniciar)
//   - Chama a simulação a cada tick e o renderizador a cada frame
// ──────────────────────────────────────────────────────────────────────────────

import { EstadoSimulacao, Configuracoes } from './tipos'
import { gerarTerreno, detectarPredios, COLUNAS, LINHAS, TAMANHO_CELULA } from './terreno'
import { gerarPessoas, suavizarPosicoes } from './pessoas'
import { proximaGeracao } from './automato'
import { renderizar } from './renderizador'

// ─── Canvas ───────────────────────────────────────────────────────────────────

const canvas = document.getElementById('canvas') as HTMLCanvasElement | null
if (!canvas) { alert('Canvas não encontrado.'); throw new Error('Canvas não encontrado') }
const ctx = canvas.getContext('2d')
if (!ctx) { alert('Canvas 2D não suportado neste navegador.'); throw new Error('Canvas 2D não suportado') }

canvas.width  = COLUNAS * TAMANHO_CELULA
canvas.height = LINHAS  * TAMANHO_CELULA

// Escala o canvas via CSS para preencher o espaço disponível sem pixelação
const canvasEl = canvas
function preencherTela(): void {
  const area = canvasEl.parentElement
  if (!area) return
  const escalaX = area.clientWidth  / canvasEl.width
  const escalaY = area.clientHeight / canvasEl.height
  const escala  = Math.max(escalaX, escalaY)  // fill: usa o maior fator e corta o excesso
  canvasEl.style.transform       = `scale(${escala})`
  canvasEl.style.transformOrigin = 'top left'
  canvasEl.style.imageRendering  = 'pixelated'
}
preencherTela()
window.addEventListener('resize', preencherTela)

// ─── Referências aos elementos HTML do painel ─────────────────────────────────

const badgeFase         = document.getElementById('fase-badge')!
const contadorGeracao   = document.getElementById('geracao')!
const contadorSeguras   = document.getElementById('seguras')!
const contadorFugindo   = document.getElementById('fugindo')!
const contadorIlhadas   = document.getElementById('ilhadas')!
const contadorAbrigadas = document.getElementById('abrigadas')!
const barraOnda         = document.getElementById('barra-onda')!
const textoPercentualOnda = document.getElementById('pct-onda')!

const btnIniciar       = document.getElementById('btn-iniciar')    as HTMLButtonElement
const btnReiniciar     = document.getElementById('btn-reiniciar')  as HTMLButtonElement
const controleVelAgua  = document.getElementById('vel-agua')       as HTMLInputElement
const controleVelSim   = document.getElementById('vel-sim')        as HTMLInputElement
const controleDensidade = document.getElementById('densidade')     as HTMLInputElement
const entradaCapacidade = document.getElementById('capacidade')    as HTMLInputElement
const rotuloVelAgua    = document.getElementById('label-vel-agua')!
const rotuloVelSim     = document.getElementById('label-vel-sim')!
const rotuloDensidade  = document.getElementById('label-densidade')!
const rotuloCapacidade = document.getElementById('label-capacidade')!

// ─── Áudio (Web Audio API) ────────────────────────────────────────────────────
// O AudioContext só pode ser criado após um gesto do usuário (política dos navegadores).

let contextoAudio: AudioContext | null = null

function garantirAudio(): AudioContext {
  if (!contextoAudio) contextoAudio = new AudioContext()
  if (contextoAudio.state === 'suspended') contextoAudio.resume()
  return contextoAudio
}

// Sirene de alerta: frequência sobe e desce em 5 ciclos (~5,5 segundos)
function tocarSireneAlerta(): void {
  const ac  = garantirAudio()
  const now = ac.currentTime
  const oscilador = ac.createOscillator()
  const ganho     = ac.createGain()
  oscilador.connect(ganho); ganho.connect(ac.destination)

  oscilador.type = 'sawtooth'
  for (let ciclo = 0; ciclo < 5; ciclo++) {
    const t = now + ciclo * 1.1
    oscilador.frequency.setValueAtTime(380, t)
    oscilador.frequency.linearRampToValueAtTime(920, t + 0.55)
    oscilador.frequency.linearRampToValueAtTime(380, t + 1.1)
  }
  ganho.gain.setValueAtTime(0, now)
  ganho.gain.linearRampToValueAtTime(0.14, now + 0.05)
  ganho.gain.setValueAtTime(0.14, now + 5.3)
  ganho.gain.linearRampToValueAtTime(0, now + 5.5)
  oscilador.start(now); oscilador.stop(now + 5.6)
}

// Rugido grave do impacto da onda
function tocarSomOnda(): void {
  const ac  = garantirAudio()
  const now = ac.currentTime
  const oscilador = ac.createOscillator()
  const ganho     = ac.createGain()
  oscilador.connect(ganho); ganho.connect(ac.destination)

  oscilador.type = 'sine'
  oscilador.frequency.setValueAtTime(90, now)
  oscilador.frequency.linearRampToValueAtTime(35, now + 2.5)
  ganho.gain.setValueAtTime(0, now)
  ganho.gain.linearRampToValueAtTime(0.22, now + 0.3)
  ganho.gain.linearRampToValueAtTime(0.05, now + 2.4)
  ganho.gain.linearRampToValueAtTime(0, now + 2.6)
  oscilador.start(now); oscilador.stop(now + 2.7)
}

// ─── Configurações iniciais ───────────────────────────────────────────────────

let config: Configuracoes = {
  velocidadeAgua:      3,
  velocidadeSimulacao: 2,
  densidadePessoas:    0.2,
  capacidadePredio:    3,
}

// Intervalo entre ticks da simulação para cada velocidade (1=lento, 2=médio, 3=rápido)
const INTERVALOS_MS = [480, 170, 55]

// ─── Estado da simulação ──────────────────────────────────────────────────────

let estadoSimulacao: EstadoSimulacao
let simulacaoRodando = false
let idAnimacao: number | null = null
let tempoUltimoTick  = 0
let faseAnterior     = 'calmaria'
let sireneTocou      = false
let ondaTocou        = false

function inicializarEstado(): EstadoSimulacao {
  const grid    = gerarTerreno()
  const predios = detectarPredios(grid)
  const pessoas = gerarPessoas(grid, config.densidadePessoas)
  return { geracao: 0, fase: 'calmaria', frenteOnda: 4, grid, pessoas, predios }
}

// ─── Atualização do painel de estatísticas ────────────────────────────────────

const NOME_FASE: Record<string, string> = {
  calmaria:  'Calmaria',
  alerta:    '⚠ Alerta',
  onda:      '🌊 Onda',
  encerrado: '✓ Encerrado',
}

function atualizarPainel(): void {
  const { geracao, fase, frenteOnda, pessoas } = estadoSimulacao

  contadorGeracao.textContent   = String(geracao)
  contadorSeguras.textContent   = String(pessoas.filter(p => p.estado === 'segura').length)
  contadorFugindo.textContent   = String(pessoas.filter(p => p.estado === 'fugindo').length)
  contadorIlhadas.textContent   = String(pessoas.filter(p => p.estado === 'ilhada').length)
  contadorAbrigadas.textContent = String(pessoas.filter(p => p.estado === 'abrigada').length)

  badgeFase.textContent = NOME_FASE[fase] ?? fase
  badgeFase.className   = fase

  // Percentual de avanço da onda no mapa
  const percentual = Math.max(0, Math.min(100, Math.round(((frenteOnda - 4) / (COLUNAS - 5)) * 100)))
  barraOnda.style.width        = `${percentual}%`
  textoPercentualOnda.textContent = `${percentual}%`
}

// ─── Loop de animação ─────────────────────────────────────────────────────────
// Roda a ~60 fps. A cada frame:
//   - Suaviza as posições visuais das pessoas (animação fluida)
//   - Desenha tudo no canvas
//   - A cada N milissegundos (conforme a velocidade), avança um tick da simulação

function loop(agora: number): void {
  if (!simulacaoRodando) return

  const intervaloTick = INTERVALOS_MS[config.velocidadeSimulacao - 1] ?? 170

  // Suavização visual (roda todo frame, independente do tick)
  estadoSimulacao = { ...estadoSimulacao, pessoas: suavizarPosicoes(estadoSimulacao.pessoas) }
  renderizar(ctx!, estadoSimulacao, config)
  atualizarPainel()

  // Tick da simulação (roda apenas quando o intervalo configurado passou)
  if (agora - tempoUltimoTick >= intervaloTick) {
    tempoUltimoTick = agora

    if (estadoSimulacao.fase !== 'encerrado') {
      estadoSimulacao = proximaGeracao(estadoSimulacao, config)

      // Detecta mudança de fase para tocar efeitos sonoros
      if (estadoSimulacao.fase !== faseAnterior) {
        if (estadoSimulacao.fase === 'alerta' && !sireneTocou) {
          tocarSireneAlerta()
          sireneTocou = true
        }
        if (estadoSimulacao.fase === 'onda' && !ondaTocou) {
          tocarSomOnda()
          ondaTocou = true
        }
        faseAnterior = estadoSimulacao.fase
      }

    } else {
      // Simulação encerrada: para o loop e bloqueia o botão
      pausar()
      btnIniciar.textContent = '✓ Simulação encerrada'
      btnIniciar.disabled    = true
    }
  }

  idAnimacao = requestAnimationFrame(loop)
}

function iniciar(): void {
  garantirAudio()  // precisa ser chamado dentro de um gesto do usuário
  simulacaoRodando   = true
  tempoUltimoTick    = 0
  btnIniciar.textContent    = '⏸ Pausar'
  controleDensidade.disabled = true
  entradaCapacidade.disabled = true
  idAnimacao = requestAnimationFrame(loop)
}

function pausar(): void {
  simulacaoRodando = false
  if (idAnimacao !== null) { cancelAnimationFrame(idAnimacao); idAnimacao = null }
  if (estadoSimulacao.fase !== 'encerrado') btnIniciar.textContent = '▶ Continuar'
  controleDensidade.disabled = false
  entradaCapacidade.disabled = false
}

function reiniciar(): void {
  pausar()
  sireneTocou  = false
  ondaTocou    = false
  faseAnterior = 'calmaria'
  estadoSimulacao       = inicializarEstado()
  btnIniciar.textContent = '▶ Iniciar simulação'
  btnIniciar.disabled    = false
  controleDensidade.disabled = false
  entradaCapacidade.disabled = false
  atualizarPainel()
  renderizar(ctx!, estadoSimulacao, config)
}

// ─── Eventos dos controles do painel ─────────────────────────────────────────

btnIniciar.addEventListener('click', () => {
  if (estadoSimulacao.fase === 'encerrado') return
  if (simulacaoRodando) pausar(); else iniciar()
})

btnReiniciar.addEventListener('click', reiniciar)

controleVelAgua.addEventListener('input', () => {
  config.velocidadeAgua = Number(controleVelAgua.value)
  rotuloVelAgua.textContent = controleVelAgua.value
})

controleVelSim.addEventListener('input', () => {
  config.velocidadeSimulacao = Number(controleVelSim.value)
  rotuloVelSim.textContent = (['Lento', 'Médio', 'Rápido'])[config.velocidadeSimulacao - 1] ?? 'Médio'
})

controleDensidade.addEventListener('input', () => {
  config.densidadePessoas = Number(controleDensidade.value)
  rotuloDensidade.textContent = (config.densidadePessoas * 100).toFixed(0) + '%'
})

entradaCapacidade.addEventListener('input', () => {
  const valor = parseInt(entradaCapacidade.value, 10)
  config.capacidadePredio = isNaN(valor) || valor < 1 ? 1 : Math.min(valor, 20)
  rotuloCapacidade.textContent = String(config.capacidadePredio)
})

// ─── Inicialização ────────────────────────────────────────────────────────────

estadoSimulacao = inicializarEstado()
atualizarPainel()
renderizar(ctx!, estadoSimulacao, config)
