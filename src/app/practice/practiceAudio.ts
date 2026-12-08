import type { JamRuntime } from '../jamRuntime'
import type { PracticeAudio } from './practiceController'

const GUIDE_VELOCITY = 0.5

// Route guide notes through the AV synth (distinct from the player's piano) and clicks through the backing engine
export function createPracticeAudio(runtime: JamRuntime): PracticeAudio {
  return {
    startGuideNote(midiNote) {
      runtime.avSynth.noteOn({ midiNote, velocity: GUIDE_VELOCITY })
    },
    stopGuideNote(midiNote) {
      runtime.avSynth.noteOff(midiNote)
    },
    click(accented) {
      runtime.backing.scheduleClick({ timeSec: runtime.clock.now().audioTimeSec, accented })
    },
    stopAll() {
      runtime.avSynth.releaseAll()
    },
  }
}
