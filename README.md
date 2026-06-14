# Simulador de Tsunami — Autômato Celular

Simulação visual de um tsunami atingindo uma cidade litorânea, implementada como autômato celular com TypeScript, Vite e Canvas API puro.

## Como executar

```bash
npm install
npm run dev
```

Abra o navegador em `http://localhost:5173`.

## Como funciona

O mapa é um grid dinâmico (ajustado à resolução da tela) dividido em regiões da esquerda para a direita:

| Região | Elevação | Comportamento |
|--------|----------|---------------|
| Oceano (cols 0–4) | 0 | Sempre alagado — fonte permanente da onda |
| Praia (cols 5–9) | 1 | Alaga por contágio direto do vizinho |
| Cidade baixa | 1 | Alaga por contágio direto do vizinho |
| Cidade média | 2 | Só alaga com 2 ou mais vizinhos alagados |
| Morro / alto | 3 | Nunca alaga — refúgio final |

### Regras do autômato celular

1. **Oceano sempre tem água** — fonte permanente da onda.
2. **Terreno alto (elevação 3)** nunca alaga — é o refúgio das pessoas.
3. **Fase onda**: a frente avança N colunas por geração, controlada pelo slider de velocidade da água.
4. **Terreno baixo/rua** alaga se o vizinho à esquerda estiver alagado (contágio direto).
5. **Terreno médio** só alaga com 2 ou mais vizinhos alagados (maior resistência).

### Fases da simulação

| Geração | Fase | O que acontece |
|---------|------|----------------|
| 0–29 | Calmaria | Pessoas paradas, sem ameaça |
| 30 | Alerta | Sirene dispara, todas as pessoas começam a fugir |
| 40 | Onda | Frente de água começa a avançar pelo mapa |
| — | Encerrado | Onda atravessou o mapa inteiro |

### Estados das pessoas

- **Seguras** (amarelo): em repouso antes do alerta, ou que chegaram ao morro.
- **Fugindo** (vermelho): movem-se em direção ao prédio mais próximo com vaga ou ao morro.
- **Abrigadas** (verde): dentro de um prédio — permanecem lá até o fim.
- **Ilhadas** (azul): ficaram em célula alagada e não conseguiram escapar.

## Controles

| Controle | Descrição |
|----------|-----------|
| Velocidade da água | Quão rápido a frente da onda avança (1–10) |
| Velocidade da simulação | Intervalo entre gerações (Lento / Médio / Rápido) |
| Densidade de pessoas | Proporção de células habitáveis ocupadas (5%–100%) |
| Limite por prédio | Quantas pessoas cabem em cada prédio (1–20) |
| Iniciar / Pausar / Continuar | Controla o loop de animação |
| Reiniciar | Gera novo terreno e novas pessoas com as configurações atuais |
