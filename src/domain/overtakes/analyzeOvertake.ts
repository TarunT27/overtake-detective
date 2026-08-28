export interface CornerPerformance {
  brakingPointMeters: number
  apexSpeedKph: number
  exitTimeSeconds: number
}

export interface OvertakeComparison {
  attacker: CornerPerformance
  defender: CornerPerformance
}

export interface OvertakeAnalysis {
  verdict: 'Clean overtake' | 'Position change'
  brakingGainMeters: number
  apexSpeedGainKph: number
  exitGainSeconds: number
  summary: string
}

const roundToTwoDecimals = (value: number) => Math.round(value * 100) / 100

export function analyzeOvertake(comparison: OvertakeComparison): OvertakeAnalysis {
  const brakingGainMeters = comparison.attacker.brakingPointMeters - comparison.defender.brakingPointMeters
  const apexSpeedGainKph = comparison.attacker.apexSpeedKph - comparison.defender.apexSpeedKph
  const exitGainSeconds = comparison.defender.exitTimeSeconds - comparison.attacker.exitTimeSeconds
  const hasMeasurableAdvantage = brakingGainMeters > 0 && apexSpeedGainKph > 0 && exitGainSeconds > 0

  return {
    verdict: hasMeasurableAdvantage ? 'Clean overtake' : 'Position change',
    brakingGainMeters: roundToTwoDecimals(brakingGainMeters),
    apexSpeedGainKph: roundToTwoDecimals(apexSpeedGainKph),
    exitGainSeconds: roundToTwoDecimals(exitGainSeconds),
    summary: hasMeasurableAdvantage
      ? 'The pass was won under braking and completed with a stronger exit.'
      : 'The pass depended on race context more than raw corner performance.'
  }
}
