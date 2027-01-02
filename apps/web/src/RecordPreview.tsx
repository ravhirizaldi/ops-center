import { lazy, Suspense } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Button, Drawer } from 'antd'
import { PanelsTopLeft } from 'lucide-react'
import { labels, type Kind, type Row } from '@ops/shared'
import { Actions } from './Collection'
import { DrawerLoader, drawerSize } from './Feedback'
import { useOps } from './store'
import { milestonePath } from './navigation'

const PreviewBody = lazy(() => import('./Details').then((m) => ({ default: m.PreviewBody })))

export function RecordPreview({
  kind,
  id,
  close,
  dismiss,
}: {
  kind: Kind
  id: string
  close: () => void
  dismiss: () => void
}) {
  const { data } = useOps()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const row: Row | undefined = data[kind].find((r) => r.id === id)
  const milestone = kind === 'milestones'
  const inMilestones =
    milestone &&
    pathname === `/projects/${row?.project}` &&
    new URLSearchParams(search).get('tab') === 'milestones'
  return (
    <Drawer
      open
      size={drawerSize.preview}
      title={
        kind === 'projects'
          ? row?.deliveryModel === 'Recurring service'
            ? 'Service preview'
            : 'Project preview'
          : labels[kind]
      }
      onClose={close}
      footer={
        row && (
          <div className="row">
            <Actions compact kind={kind} row={row} />
            <div className="spacer" />
            {!inMilestones && (
              <Button
                type="primary"
                icon={<PanelsTopLeft />}
                onClick={() => {
                  dismiss()
                  navigate(milestone ? milestonePath(row.project) : `/${kind}/${id}`)
                }}
              >
                {milestone ? 'Project milestones' : 'Open full page'}
              </Button>
            )}
          </div>
        )
      }
    >
      <Suspense fallback={<DrawerLoader />}>
        <PreviewBody kind={kind} row={row} dismiss={dismiss} />
      </Suspense>
    </Drawer>
  )
}
