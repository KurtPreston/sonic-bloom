import type { SongClip, SongProject } from '../../song'
import { Button } from '../../ui'
import type { CustomClipKind } from './customClips'

interface ClipLibraryPanelProps {
  readonly project: SongProject
  readonly readOnly: boolean
  readonly armedClipId: string | null
  readonly onArmClip: (clipId: string) => void
  readonly onDragClip: (clipId: string | null) => void
  readonly onAddCustomClip: (kind: CustomClipKind) => void
}

const NEW_CLIP_BUTTONS: readonly { kind: CustomClipKind; label: string }[] = [
  { kind: 'drum-grid', label: '+ Drum' },
  { kind: 'arpeggiator', label: '+ Arp' },
  { kind: 'piano-roll', label: '+ Piano' },
  { kind: 'controller', label: '+ Ctrl' },
]

// Draggable list of the song's clips, grouped by kind, with buttons to add new ones
export function ClipLibraryPanel({
  project,
  readOnly,
  armedClipId,
  onArmClip,
  onDragClip,
  onAddCustomClip,
}: ClipLibraryPanelProps) {
  const groups: readonly { title: string; clips: readonly SongClip[] }[] = [
    { title: 'Drum Grid', clips: project.clips.filter((c) => c.kind === 'drum-grid') },
    {
      title: 'Arp & Piano',
      clips: project.clips.filter((c) => c.kind === 'arpeggiator' || c.kind === 'piano-roll'),
    },
    { title: 'Controller', clips: project.clips.filter((c) => c.kind === 'controller') },
  ]

  return (
    <aside className="studio-browser">
      <div className="studio-browser-head">
        <span className="studio-muted">
          {readOnly ? 'Read-only' : 'Tap to arm, then tap a lane (or drag)'}
        </span>
      </div>

      <div className="studio-browser-new">
        {NEW_CLIP_BUTTONS.map(({ kind, label }) => (
          <Button
            key={kind}
            size="xs"
            disabled={readOnly}
            onClick={() => onAddCustomClip(kind)}
          >
            {label}
          </Button>
        ))}
      </div>

      {/* One section per clip kind; each clip drags onto a lane or opens in the editor */}
      {groups.map((group) => (
        <div key={group.title} className="studio-browser-section">
          <h4>{group.title}</h4>
          {group.clips.map((clip) => (
            <button
              key={clip.id}
              type="button"
              draggable={!readOnly}
              aria-pressed={armedClipId === clip.id}
              className={`studio-browser-clip ${armedClipId === clip.id ? 'armed' : ''}`}
              style={{ borderLeftColor: clip.color }}
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', clip.id)
                e.dataTransfer.effectAllowed = 'copy'
                onDragClip(clip.id)
              }}
              onDragEnd={() => onDragClip(null)}
              onClick={() => onArmClip(clip.id)}
            >
              <span>{clip.name}</span>
              <span className="studio-muted">{clip.lengthMeasures}m</span>
            </button>
          ))}
        </div>
      ))}
    </aside>
  )
}
