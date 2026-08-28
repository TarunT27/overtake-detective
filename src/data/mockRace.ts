export const selectedOvertake = {
  session: 'Dutch Grand Prix',
  lap: 47,
  turn: 4,
  attacker: { number: 16, color: '#ff3038', label: 'Car 16' },
  defender: { number: 63, color: '#e5e7eb', label: 'Car 63' },
  comparison: {
    attacker: { brakingPointMeters: -88, apexSpeedKph: 164, exitTimeSeconds: 8.42 },
    defender: { brakingPointMeters: -100, apexSpeedKph: 156, exitTimeSeconds: 8.7 }
  },
  confidence: 'Likely on-track',
  tyre: 'Medium · 19 laps',
  weather: 'Dry · 24°C'
} as const

export const positionFrames = [
  {
    lapNumber: 46,
    timestamp: '2026-08-22T14:31:00Z',
    positions: [
      { driverNumber: 63, position: 2, intervalToAheadSeconds: 0.8 },
      { driverNumber: 16, position: 3, intervalToAheadSeconds: 0.3 },
      { driverNumber: 44, position: 4, intervalToAheadSeconds: 2.4 }
    ]
  },
  {
    lapNumber: 47,
    timestamp: '2026-08-22T14:32:00Z',
    positions: [
      { driverNumber: 16, position: 2, intervalToAheadSeconds: 0.4 },
      { driverNumber: 63, position: 3, intervalToAheadSeconds: 0.6 },
      { driverNumber: 44, position: 4, intervalToAheadSeconds: 2.8 }
    ]
  },
  {
    lapNumber: 58,
    timestamp: '2026-08-22T14:45:00Z',
    positions: [
      { driverNumber: 16, position: 2, intervalToAheadSeconds: 1.1 },
      { driverNumber: 63, position: 3, intervalToAheadSeconds: 0.8 },
      { driverNumber: 44, position: 4, intervalToAheadSeconds: 2.1 }
    ]
  }
] as const

export const raceEvents = [
  { lap: 32, title: 'DRS enabled', kind: 'drs' },
  { lap: 41, title: 'Pit stop', kind: 'pit' },
  { lap: 47, title: 'Overtake · Turn 4', kind: 'overtake' },
  { lap: 58, title: 'Virtual safety car', kind: 'control' },
  { lap: 66, title: 'Finish', kind: 'finish' }
] as const

export const speedTrace = {
  attacker: 'M0,8 C44,10 77,30 104,69 C123,89 150,80 184,47 C218,22 252,11 294,8',
  defender: 'M0,10 C38,13 74,37 105,83 C127,103 154,89 185,58 C220,32 258,19 294,14'
} as const
