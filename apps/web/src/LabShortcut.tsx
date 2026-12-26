import { FlaskConical } from 'lucide-react'
import { Link } from 'react-router'
import { Tooltip } from 'antd'
import { useOps } from './store'

export function LabShortcut({ href }: { href: string }) {
  if (useOps().phone) return null
  return (
    <Tooltip title="Linked calculations and commands">
      <Link
        className="labShortcut"
        aria-label="Engineering Labs"
        to={`/labs?linked=${encodeURIComponent(href)}`}
      >
        <FlaskConical />
      </Link>
    </Tooltip>
  )
}
