import type { InputHTMLAttributes } from 'react'

export type SliderProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>

// Shared range slider with touch-friendly hit area and enlarged thumb on coarse pointers
export function Slider({ className, ...rest }: SliderProps) {
  const classes = ['ui-slider', className ?? ''].filter(Boolean).join(' ')
  return <input type="range" className={classes} {...rest} />
}
