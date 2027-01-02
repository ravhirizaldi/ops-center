import { useRef, useState, type ReactNode } from 'react'
import { Button, Drawer, Grid } from 'antd'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useUI } from './store'
import { drawerSize } from './Feedback'
import './workOrbit.css'

export function useWorkSidebar(page: string) {
  const wide = Grid.useBreakpoint().xl
  const expanded = useUI((s) => s.filterPanels?.[page] ?? false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [drawer, show] = useState(false)
  const visible = wide ? expanded : drawer
  function toggle() {
    if (wide) useUI.setState((s) => ({ filterPanels: { ...s.filterPanels, [page]: !expanded } }))
    else show(!drawer)
  }
  function sidebar(title: string, body: ReactNode, footer: ReactNode) {
    if (!wide)
      return (
        <Drawer
          title={title}
          placement="left"
          open={drawer}
          onClose={() => show(false)}
          size={drawerSize.filters}
          footer={
            <div className="row">
              {footer}
              <div className="spacer" />
              <Button type="primary" onClick={() => show(false)}>
                Done
              </Button>
            </div>
          }
        >
          {body}
        </Drawer>
      )
    return (
      <aside className="workSidebar" aria-label={title} inert={!visible}>
        <div className="filterHeading">
          <strong>{title}</strong>
          <Button
            type="text"
            aria-label={`Close ${title.toLowerCase()}`}
            icon={<PanelLeftClose />}
            onClick={() => {
              toggle()
              triggerRef.current?.focus()
            }}
          />
        </div>
        <div className="sideContent">{body}</div>
        <footer>{footer}</footer>
      </aside>
    )
  }
  function trigger(title: string, count: number) {
    return (
      <Button
        ref={triggerRef}
        type="text"
        className="workFilterToggle"
        aria-label={title}
        aria-expanded={visible}
        icon={visible ? <PanelLeftClose /> : <PanelLeftOpen />}
        onClick={toggle}
      >
        <span>Filters</span>
        {count > 0 && <span>({count})</span>}
      </Button>
    )
  }
  return { sidebar, trigger }
}
