import { FlaskConical, Settings } from 'lucide-react'
import { Link } from 'react-router'
import { Button, Tooltip, type MenuProps } from 'antd'
import { Dropdown } from './Pickers'
import { useOps } from './store'

export function RecordMenu({ href, items = [] }: { href: string; items?: MenuProps['items'] }) {
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      menu={{
        items: [
          {
            key: 'labs',
            icon: <FlaskConical />,
            label: <Link to={`/labs?linked=${encodeURIComponent(href)}`}>Engineering Labs</Link>,
          },
          ...items,
        ],
      }}
    >
      <Button aria-label="More actions" title="More actions" icon={<Settings />} />
    </Dropdown>
  )
}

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
