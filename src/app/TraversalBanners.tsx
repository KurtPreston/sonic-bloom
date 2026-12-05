import type { GameSessionSnapshot } from '../game'

interface TraversalBannersProps {
  readonly snapshot: GameSessionSnapshot
}

// Lightweight HTML/CSS overlay for Traversal boss call-response cues and phrase outcome banners
export function TraversalBanners({ snapshot }: TraversalBannersProps) {
  if (snapshot.mode !== 'traversal') {
    return null
  }

  const { bossPhase, outcomeBanner } = snapshot
  if (!bossPhase && !outcomeBanner) {
    return null
  }

  let outcomeTone: 'complete' | 'isolation' | 'pass' | 'retry' = 'retry'
  let headline = ''
  let detail = ''

  if (outcomeBanner) {
    const { outcome } = outcomeBanner
    const isPass = outcome.status === 'passed'
    const isComplete = outcome.status === 'song-complete'
    const isEnteringIsolation = outcome.isolationTransition === 'entered'

    outcomeTone = isComplete
      ? 'complete'
      : isEnteringIsolation
        ? 'isolation'
        : isPass
          ? 'pass'
          : 'retry'

    if (outcome.isolationTransition === 'entered' && outcome.nextIsolation) {
      const nextIso = outcome.nextIsolation
      headline = `FOCUS MODE · ${nextIso.label.toUpperCase()} (${nextIso.stepIndex + 1}/${nextIso.totalSteps})`
      detail = `Backing plays the rest · nail ${nextIso.label} to build back up`
    } else if (outcome.isolationTransition === 'step-advanced' && outcome.nextIsolation) {
      const nextIso = outcome.nextIsolation
      headline = `LAYER CLEARED → NEXT: ${nextIso.label.toUpperCase()} (${nextIso.stepIndex + 1}/${nextIso.totalSteps})`
      detail = `${outcome.hits}/${outcome.total} hits (${outcome.accuracyPct}%) · Adding the next piece`
    } else if (outcome.isolationTransition === 'weaving-back') {
      headline = `LAYERS READY → WEAVING BACK FULL ${outcome.sectionTitle.toUpperCase()}`
      detail = `${outcome.hits}/${outcome.total} hits (${outcome.accuracyPct}%) · Put it all together!`
    } else if (outcome.isolationTransition === 'retrying-step' && outcome.isolation) {
      const iso = outcome.isolation
      headline = `KEEP PRACTICING ${iso.label.toUpperCase()} · STEP ${iso.stepIndex + 1}/${iso.totalSteps}`
      detail = `${outcome.hits}/${outcome.total} hits (${outcome.accuracyPct}%) · Need ${outcome.requiredPct}% to add the next layer`
    } else if (isComplete) {
      headline = 'SONG COMPLETE · FULL BLOOM!'
      detail = `${outcome.hits}/${outcome.total} hits (${outcome.accuracyPct}%) · Keep grooving or hit Restart`
    } else if (isPass) {
      headline = `PHRASE PASSED → ADVANCING TO ${outcome.nextSectionTitle?.toUpperCase() ?? 'NEXT'} (${outcome.nextSectionMeasures ?? 0} BARS)`
      detail = `${outcome.sectionTitle} cleared · ${outcome.hits}/${outcome.total} hits (${outcome.accuracyPct}%)`
    } else {
      headline = `RETRYING ${outcome.sectionTitle.toUpperCase()} · ATTEMPT ${outcome.attemptNumber + 1}`
      detail = `${outcome.hits}/${outcome.total} hits (${outcome.accuracyPct}%) · Need ${outcome.requiredPct}% to advance`
    }
  }

  return (
    <div className="traversal-banners" aria-live="polite">
      {bossPhase && (
        <div
          className={`traversal-boss-pill ${bossPhase.phase === 'call' ? 'is-call' : 'is-response'}`}
        >
          {bossPhase.phase === 'call'
            ? `${bossPhase.bossName.toUpperCase()}'S CALL · LISTEN`
            : 'YOUR TURN · ECHO THE BEAT!'}
          {bossPhase.phaseBars > 1 ? ` · BAR ${bossPhase.barInPhase}/${bossPhase.phaseBars}` : ''}
        </div>
      )}

      {outcomeBanner && (
        <div className={`traversal-outcome-banner tone-${outcomeTone}`}>
          <div className="traversal-outcome-headline">{headline}</div>
          <div className="traversal-outcome-detail">{detail}</div>
        </div>
      )}
    </div>
  )
}
