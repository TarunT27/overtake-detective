import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Sidebar } from './Sidebar'

describe('Sidebar', () => {
  it('turns the approved moment strip into replay navigation', async () => {
    const user = userEvent.setup()
    const onSeek = vi.fn()
    render(<Sidebar playheadMs={16_619} onSeek={onSeek} />)

    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Apex/i })).toHaveAttribute('aria-current', 'step')

    await user.click(screen.getByRole('button', { name: /Braking/i }))

    expect(onSeek).toHaveBeenCalledWith(14_215)

    await user.click(screen.getByRole('button', { name: /Approach/i }))

    expect(onSeek).toHaveBeenLastCalledWith(0)
  })
})
