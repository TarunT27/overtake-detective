import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { App } from './App'

describe('Overtake Detective app shell', () => {
  it('shows the selected overtake and its evidence', () => {
    render(<App />)

    expect(screen.getByText(/40-second recorded moment/i)).toBeVisible()
    expect(screen.getByText(/not a full-race replay/i)).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Lap 20 — Turn 1' })).toBeVisible()
    expect(screen.getByText('Likely on-track overtake')).toBeVisible()
    expect(screen.getByText('341 km/h')).toBeVisible()
    expect(screen.getByText('322 km/h')).toBeVisible()
    expect(screen.getByText(/same first registered braking timestamp/i)).toBeVisible()
    expect(screen.getByLabelText('Overtake breakdown')).toBeVisible()
    expect(screen.getByText('78 / 100')).toBeVisible()
    expect(screen.getByText(/0\.777s faster/i)).toBeVisible()
    expect(screen.getByText(/sample-derived deceleration/i)).toBeVisible()
    expect(screen.queryByText(/braked 12m later/i)).not.toBeInTheDocument()
    expect(screen.getByText('Case queue')).toBeVisible()
    expect(screen.getByText(/Piastri moved from P2 to P1/i)).toBeVisible()
  })

  it('replays the overtake from the beginning', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Replay overtake' }))

    expect(screen.getByRole('button', { name: 'Pause replay' })).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Lap 20 — Turn 1' })).toBeVisible()
  })

  it('contains no stale Zandvoort demonstration copy', () => {
    render(<App />)

    expect(screen.queryByText(/Zandvoort|Dutch Grand Prix|Lap 47|Car 63|Turn 4/i)).not.toBeInTheDocument()
  })

  it('marks the unfinished full-lap comparison as unavailable', () => {
    render(<App />)

    expect(screen.getByRole('button', { name: 'Compare full laps' })).toBeDisabled()
  })

  it('seeks every investigation beat to its named timestamp while telemetry remains synchronized', async () => {
    const user = userEvent.setup()
    render(<App />)

    const checkpoints = [
      { button: 'Jump to approach', timestamp: '0.000s', caption: 'Paused · Wide tracking' },
      { button: /^1 Approach/, timestamp: '0.000s', caption: 'Paused · Wide tracking' },
      { button: 'Jump to braking', timestamp: '14.215s', caption: 'Paused · Braking' },
      { button: 'Jump to pass', timestamp: '16.619s', caption: 'Paused · Apex · position change' },
      { button: 'Jump to exit', timestamp: '18.000s', caption: 'Paused · Exit' },
      { button: 'Jump to wide view', timestamp: '23.000s', caption: 'Paused · Returning wide' },
    ] as const

    for (const checkpoint of checkpoints) {
      await user.click(screen.getByRole('button', { name: checkpoint.button }))
      expect(screen.getByText(checkpoint.timestamp)).toBeVisible()
      expect(screen.getByText(checkpoint.caption)).toBeVisible()
    }

    await user.click(screen.getByRole('button', { name: 'Jump to braking' }))
    expect(screen.getByLabelText('Synchronized telemetry')).toHaveTextContent('337')
    expect(screen.getByLabelText('Synchronized telemetry')).toHaveTextContent('298')
  })
})
