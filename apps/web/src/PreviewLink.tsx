import { Link, type LinkProps } from 'react-router'
import { kinds } from '@ops/shared'
import { useOps } from './store'

export function PreviewLink({ to, ...props }: LinkProps) {
  const { open } = useOps()
  const [, key, id] =
    typeof to === 'string'
      ? (/^\/projects\/[^/?#]+\?tab=(milestones)&milestone=([^&#]+)$/.exec(to) ??
        /^\/([^/]+)\/([^/?#]+)$/.exec(to) ??
        [])
      : []
  const kind = kinds.find((k) => k === key)
  if (!kind || !id) return <Link to={to} {...props} />
  return (
    <Link
      {...props}
      to={to}
      onClick={(e) => {
        props.onClick?.(e)
        if (
          e.defaultPrevented ||
          e.button !== 0 ||
          e.metaKey ||
          e.ctrlKey ||
          e.altKey ||
          e.shiftKey ||
          props.target
        )
          return
        e.preventDefault()
        open(kind, id)
      }}
    />
  )
}
