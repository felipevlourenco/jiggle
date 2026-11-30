// For motion made in script. The same curve is `--ease-out` in tokens.css.
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'
export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches
