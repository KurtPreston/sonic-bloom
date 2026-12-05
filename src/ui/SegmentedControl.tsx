export interface SegmentedOption<T extends string> {
  readonly value: T
  readonly label: string
}

export interface SegmentedControlProps<T extends string> {
  readonly options: readonly SegmentedOption<T>[]
  readonly value: T
  readonly onChange: (value: T) => void
  readonly ariaLabel: string
  readonly size?: 'sm' | 'md'
  readonly role?: 'tablist' | 'group'
  readonly className?: string
}

// Pill-shaped group of mutually exclusive options (mode switchers, dock tabs, synth selectors)
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  role = 'group',
  className,
}: SegmentedControlProps<T>) {
  const groupClasses = [
    'ui-segmented',
    size === 'sm' ? 'ui-segmented-sm' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={groupClasses} role={role} aria-label={ariaLabel}>
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role={role === 'tablist' ? 'tab' : undefined}
            aria-selected={role === 'tablist' ? selected : undefined}
            aria-pressed={role === 'group' ? selected : undefined}
            className={`ui-segment ui-segment-${size}${selected ? ' is-selected' : ''}`}
            onClick={() => {
              onChange(option.value)
            }}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
