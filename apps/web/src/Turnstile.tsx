import { useEffect, useRef } from 'react'

type Widget = {
  render: (
    host: HTMLElement,
    options: {
      sitekey: string
      action: string
      size: 'flexible'
      theme: 'light' | 'dark'
      callback: (token: string) => void
      'expired-callback': () => void
      'error-callback': () => void
    },
  ) => string
  remove: (id: string) => void
}

let loading: Promise<Widget> | undefined
function load() {
  return (loading ??= new Promise<Widget>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    script.onload = () => {
      const widget = (window as Window & { turnstile?: Widget }).turnstile
      if (widget) resolve(widget)
      else reject()
    }
    script.onerror = reject
    document.head.append(script)
  }).catch(() => {
    loading = undefined
    throw new Error('Unable to load the security check.')
  }))
}

export function Turnstile({
  sitekey,
  dark,
  onToken,
  onError,
}: {
  sitekey: string
  dark: boolean
  onToken: (token: string) => void
  onError: () => void
}) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let remove: (() => void) | undefined
    let disposed = false
    onToken('')
    void load()
      .then((widget) => {
        if (disposed || !host.current) return
        const id = widget.render(host.current, {
          sitekey,
          action: 'login',
          size: 'flexible',
          theme: dark ? 'dark' : 'light',
          callback: onToken,
          'expired-callback': () => onToken(''),
          'error-callback': onError,
        })
        remove = () => widget.remove(id)
      })
      .catch(() => {
        if (!disposed) onError()
      })
    return () => {
      disposed = true
      remove?.()
    }
  }, [sitekey, dark, onToken, onError])
  return <div className="loginChallengeWidget" ref={host} />
}
