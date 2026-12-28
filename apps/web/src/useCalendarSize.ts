import type FullCalendar from '@fullcalendar/react'
import { useRef, useEffect } from 'react'

// Sidebar transitions change the available space without resizing the window.
export function useCalendarSize() {
  const container = useRef<HTMLDivElement>(null)
  const calendar = useRef<FullCalendar>(null)
  useEffect(() => {
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => calendar.current?.getApi().updateSize())
    })
    observer.observe(container.current!)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [])
  return { container, calendar }
}
