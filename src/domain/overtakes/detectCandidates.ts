export interface DriverPosition {
  driverNumber: number
  position: number
  intervalToAheadSeconds?: number | null
  inPit?: boolean
}

export interface PositionFrame {
  lapNumber: number
  timestamp: string
  positions: readonly DriverPosition[]
}

export type OvertakeClassification = 'Likely on-track overtake' | 'Pit cycle position change'
export type OvertakeConfidence = 'high' | 'medium' | 'low'

export interface OvertakeCandidate {
  id: string
  attackerDriverNumber: number
  defenderDriverNumber: number
  lapNumber: number
  timestamp: string
  fromPosition: number
  toPosition: number
  positionGained: number
  classification: OvertakeClassification
  confidence: OvertakeConfidence
  score: number
  evidence: string[]
}

const HIGH_CONFIDENCE_INTERVAL_SECONDS = 1.0

const byTime = (left: PositionFrame, right: PositionFrame) => (
  new Date(left.timestamp).getTime() - new Date(right.timestamp).getTime()
)

const createPositionMap = (positions: readonly DriverPosition[]) => new Map(
  positions.map((position) => [position.driverNumber, position])
)

const getScore = (confidence: OvertakeConfidence) => {
  if (confidence === 'high') return 0.88
  if (confidence === 'medium') return 0.66
  return 0.35
}

const getEvidence = (
  beforeAttacker: DriverPosition,
  beforeDefender: DriverPosition,
  afterAttacker: DriverPosition,
  afterDefender: DriverPosition,
  classification: OvertakeClassification
) => {
  const interval = beforeAttacker.intervalToAheadSeconds
  const baseEvidence = [
    `Position changed from P${beforeAttacker.position} to P${afterAttacker.position}`,
    `Defender moved from P${beforeDefender.position} to P${afterDefender.position}`
  ]

  if (classification === 'Pit cycle position change') {
    return [...baseEvidence, 'Pit lane context affected the position swap']
  }

  if (typeof interval === 'number') {
    return [...baseEvidence, `Attacker was within ${interval}s before the move`]
  }

  return [...baseEvidence, 'Position frames show a direct order swap']
}

export function detectOvertakeCandidates(frames: readonly PositionFrame[]): OvertakeCandidate[] {
  const orderedFrames = [...frames].sort(byTime)

  return orderedFrames.flatMap((beforeFrame, frameIndex) => {
    const afterFrame = orderedFrames[frameIndex + 1]
    if (!afterFrame) return []

    const beforeByDriver = createPositionMap(beforeFrame.positions)
    const afterByDriver = createPositionMap(afterFrame.positions)

    return afterFrame.positions.flatMap((afterAttacker) => {
      const beforeAttacker = beforeByDriver.get(afterAttacker.driverNumber)
      if (!beforeAttacker || afterAttacker.position >= beforeAttacker.position) return []

      const passedDrivers = beforeFrame.positions.filter((beforeDefender) => {
        const afterDefender = afterByDriver.get(beforeDefender.driverNumber)
        return (
          afterDefender !== undefined &&
          beforeAttacker.position > beforeDefender.position &&
          afterAttacker.position < afterDefender.position
        )
      })

      return passedDrivers.map((beforeDefender) => {
        const afterDefender = afterByDriver.get(beforeDefender.driverNumber)
        if (!afterDefender) {
          throw new Error('Expected defender to exist after filtering candidate positions.')
        }

        const classification: OvertakeClassification = beforeDefender.inPit || afterDefender.inPit || beforeAttacker.inPit || afterAttacker.inPit
          ? 'Pit cycle position change'
          : 'Likely on-track overtake'

        const confidence: OvertakeConfidence = classification === 'Pit cycle position change'
          ? 'low'
          : typeof beforeAttacker.intervalToAheadSeconds === 'number' && beforeAttacker.intervalToAheadSeconds <= HIGH_CONFIDENCE_INTERVAL_SECONDS
            ? 'high'
            : 'medium'

        const evidence = getEvidence(beforeAttacker, beforeDefender, afterAttacker, afterDefender, classification)

        return {
          id: `${afterFrame.timestamp}-${afterAttacker.driverNumber}-${beforeDefender.driverNumber}`,
          attackerDriverNumber: afterAttacker.driverNumber,
          defenderDriverNumber: beforeDefender.driverNumber,
          lapNumber: afterFrame.lapNumber,
          timestamp: afterFrame.timestamp,
          fromPosition: beforeAttacker.position,
          toPosition: afterAttacker.position,
          positionGained: beforeAttacker.position - afterAttacker.position,
          classification,
          confidence,
          score: getScore(confidence),
          evidence
        }
      })
    })
  })
}
