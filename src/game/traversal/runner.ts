import type { GameSession } from '../gameSession'
import { renderBunnyHero } from './hero'
import { renderHeroProps } from './heroProps'

// Draw the bunny hero with its drum props; returns the body-center y for callouts
export function renderRunner({
  ctx,
  session,
  runnerX,
  groundY,
}: {
  ctx: CanvasRenderingContext2D
  session: GameSession
  runnerX: number
  groundY: number
}): number {
  const center = renderBunnyHero({ ctx, hero: session.hero, x: runnerX, groundY })
  renderHeroProps({ ctx, hero: session.hero, x: center.x, y: center.y, groundY })
  return center.y
}
