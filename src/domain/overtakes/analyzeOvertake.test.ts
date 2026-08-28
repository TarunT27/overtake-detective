import { describe, expect, it } from 'vitest'
import { analyzeOvertake } from './analyzeOvertake'

describe('analyzeOvertake', () => {
  it('identifies a clean late-braking pass', () => {
    const analysis = analyzeOvertake({
      attacker: { brakingPointMeters: -88, apexSpeedKph: 164, exitTimeSeconds: 8.42 },
      defender: { brakingPointMeters: -100, apexSpeedKph: 156, exitTimeSeconds: 8.7 }
    })

    expect(analysis).toEqual({
      verdict: 'Clean overtake',
      brakingGainMeters: 12,
      apexSpeedGainKph: 8,
      exitGainSeconds: 0.28,
      summary: 'The pass was won under braking and completed with a stronger exit.'
    })
  })

  it('reports when the attacker did not create a measurable advantage', () => {
    const analysis = analyzeOvertake({
      attacker: { brakingPointMeters: -105, apexSpeedKph: 154, exitTimeSeconds: 8.9 },
      defender: { brakingPointMeters: -100, apexSpeedKph: 156, exitTimeSeconds: 8.7 }
    })

    expect(analysis.verdict).toBe('Position change')
    expect(analysis.summary).toBe('The pass depended on race context more than raw corner performance.')
  })
})
