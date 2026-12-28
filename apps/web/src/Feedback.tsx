import { useEffect, type ReactNode } from 'react'
import { App, Button, Skeleton } from 'antd'
import { Check, TriangleAlert, RotateCw, type LucideIcon } from 'lucide-react'

export const discardChanges = {
  title: 'Discard changes?',
  content: 'Your unsaved edits will be lost.',
  icon: <TriangleAlert className="discardIcon" aria-hidden />,
  centered: true,
  cancelText: 'Keep editing',
  okText: 'Discard',
  okButtonProps: { danger: true },
  focusable: { autoFocusButton: 'cancel' as const },
}

export function useFeedback() {
  const { notification } = App.useApp()
  return {
    success: (title: string, key = title) =>
      notification.success({
        key,
        title,
        role: 'status',
        icon: <Check aria-hidden="true" />,
        duration: 3,
      }),
    error: (description: string, title = 'Could not complete action') =>
      notification.error({
        key: description,
        title,
        description,
        icon: <TriangleAlert aria-hidden="true" />,
        duration: 7,
      }),
  }
}
export function PageLoader({ label = 'Loading workspace…' }: { label?: string }) {
  return (
    <div className="pageLoader" role="status">
      {label}
    </div>
  )
}
export function Loading({ rows = 6 }: { rows?: number }) {
  return (
    <div className="loadingRows" role="status" aria-label="Loading" aria-busy="true">
      <Skeleton active title={{ width: '32%' }} paragraph={{ rows, width: '100%' }} />
    </div>
  )
}
export function EmptyWork({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon
  title: string
  children?: ReactNode
}) {
  return (
    <div className="emptyWork">
      <Icon aria-hidden />
      <strong>{title}</strong>
      {children}
    </div>
  )
}
export function Retry({ error, retry }: { error: Error; retry: () => unknown }) {
  const feedback = useFeedback()
  useEffect(() => {
    feedback.error(error.message, 'Could not load data')
  }, [error])
  return (
    <div className="retry">
      <Button icon={<RotateCw />} onClick={() => retry()}>
        Retry
      </Button>
    </div>
  )
}
