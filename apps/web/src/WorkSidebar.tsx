import { useState, type ReactNode } from 'react'
import { Button, Drawer, Grid } from 'antd'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import './workOrbit.css'

export function useWorkSidebar() {
  const wide = Grid.useBreakpoint().xl
  const [expanded, expand] = useState(false)
  const [drawer, show] = useState(false)
  const visible = wide ? expanded : drawer
  function toggle() {
    if (wide) expand(!expanded)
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
          size={320}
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
        <div className="sideContent">{body}</div>
        <footer>{footer}</footer>
      </aside>
    )
  }
  function trigger(title: string, count: number) {
    return (
      <Button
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
