import type { ButtonHTMLAttributes } from 'react'
import { cx } from './cx'
import './ui.css'

// A capsule. `onGlass`: on the toolbar or sidebar glass, where the button is a tint with no fill of its own.
// `icon`: square, for a lone icon (give it an aria-label).
export function Button({
  variant = 'default',
  onGlass,
  icon,
  small,
  className,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary' | 'destructive'
  onGlass?: boolean
  icon?: boolean
  small?: boolean // 28 high, for a bar or a banner
}) {
  return (
    <button
      type={type}
      className={cx(
        'ui-btn',
        onGlass && 'ui-btn--glass',
        variant !== 'default' && `ui-btn--${variant}`,
        icon && 'ui-btn--icon',
        small && 'ui-btn--sm',
        className
      )}
      {...rest}
    />
  )
}
