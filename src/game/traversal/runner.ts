import type { GameSession } from '../gameSession'
import { renderBunnyHero } from './hero'
import { renderHeroProps } from './heroProps'

// Draw the bunny hero with its drum props; returns the body-center y for callouts
export function renderRunner({
  ctx,
  session,
  runnerX,
  groundY,
  pixelsPerBeat,
}: {
  ctx: CanvasRenderingContext2D
  session: GameSession
  runnerX: number
  groundY: number
  pixelsPerBeat: number
}): number {
  const center = renderBunnyHero({
    ctx,
    hero: session.hero,
    x: runnerX,
    groundY,
    scrollPxPerSec: (session.transport.getBpm() / 60) * pixelsPerBeat,
  })
  renderHeroProps({ ctx, hero: session.hero, x: center.x, y: center.y, groundY })
  return center.y
}
