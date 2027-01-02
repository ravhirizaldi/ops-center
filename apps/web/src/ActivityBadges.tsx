import { Tag } from 'antd'
import { FolderKanban, LayoutGrid, ListChecks, MapPin } from 'lucide-react'
import type { Entry } from './daily'
import './activityBadges.css'

export function ActivityBadges({ entry, inProject = false }: { entry: Entry; inProject?: boolean }) {
  return (
    <span className="activityBadges">
      <Tag color="cyan" icon={<LayoutGrid />}>
        {entry.category}
      </Tag>
      {!inProject && (
        <Tag color={entry.projectCode ? 'purple' : 'default'} icon={<FolderKanban />}>
          {entry.projectCode && <b>{entry.projectCode}</b>}
          {entry.projectTitle}
        </Tag>
      )}
      {entry.taskName && (
        <Tag color="blue" icon={<ListChecks />}>
          {entry.taskName}
        </Tag>
      )}
      {entry.location && (
        <Tag color="orange" icon={<MapPin />}>
          {entry.location}
        </Tag>
      )}
    </span>
  )
}
