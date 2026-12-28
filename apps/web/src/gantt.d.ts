declare module 'frappe-gantt' {
  export default class Gantt {
    $container: HTMLElement
    $current_highlight: HTMLElement
    $current_ball_highlight: HTMLElement
    lowerTexts: HTMLElement[]
    config: { column_width: number }
    gantt_start: Date
    gantt_end: Date
    setup_gantt_dates(refresh: boolean): void
    x_of(date: Date): number
    date_at(x: number): Date
    get_closest_date(): [Date, HTMLElement] | null
    scroll_current(): void
    update_current_upper(): void
    constructor(
      el: HTMLElement,
      tasks: {
        id: string
        name: string
        start: string
        end: string
        progress: number
        dependencies: string[]
        custom_class: string
      }[],
      options: {
        signal: AbortSignal
        view_mode: string
        readonly_progress: boolean
        move_dependencies: boolean
        popup: () => false
        scroll_to: string
        on_date_change: (task: { id: string }, start: Date, end: Date) => void
        on_click: (task: { id: string }) => void
      },
    )
  }
}
