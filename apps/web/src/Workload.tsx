import { useEffect, useRef } from 'react'
import { init, use } from 'echarts/core'
import { BarChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { people } from '@ops/shared'
import { pending, useOps, useUI } from './store'
use([BarChart, GridComponent, TooltipComponent, CanvasRenderer])
export default function Workload() {
  const ref = useRef<HTMLDivElement>(null),
    { data } = useOps(),
    dark = useUI((s) => s.dark)
  const users = data.users.filter((u) => u.active)
  useEffect(() => {
    const assignments = data.tasks.filter(pending).map(people)
    const el = ref.current!,
      chart = init(el, dark ? 'dark' : undefined)
    chart.setOption({
      backgroundColor: 'transparent',
      grid: { left: 144, right: 40, top: 6, bottom: 25 },
      tooltip: { renderMode: 'richText' },
      yAxis: { type: 'category', data: users.map((u) => u.name) },
      xAxis: { type: 'value', minInterval: 1 },
      series: [
        {
          type: 'bar',
          barMaxWidth: 15,
          color: '#3386fa',
          label: { show: true, position: 'right' },
          data: users.map((u) => assignments.filter((ids) => ids.includes(u.id)).length),
        },
      ],
    })
    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(el)
    return () => {
      observer.disconnect()
      chart.dispose()
    }
  }, [data, dark])
  return <div ref={ref} style={{ height: Math.max(180, users.length * 32) }} />
}
