self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  const text = event.data?.text()
  const alert = text?.startsWith('{') ? JSON.parse(text) : null
  const renewal = alert?.renewal
  const monitoring = alert?.alert
  event.waitUntil(
    Promise.all([
      self.navigator.setAppBadge?.().catch(() => {}),
      fetch('/manifest.webmanifest', { cache: 'no-store' })
        .then((r) => r.json())
        .catch(() => null)
        .then((brand) =>
          self.registration.showNotification(brand?.name || 'Workspace', {
            body:
              renewal || monitoring
                ? alert.text
                : 'You have new notifications. Open your inbox to view them.',
            icon: brand?.icons?.[0]?.src || '/api/brand/icon.png',
            tag: renewal || monitoring ? alert.id : 'ops-inbox',
            data: { renewal, monitoring },
          }),
        ),
    ]),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const monitoring = event.notification.data?.monitoring
  const id = monitoring || event.notification.data?.renewal
  if (id && /^[a-f0-9-]{36}$/.test(id)) {
    event.waitUntil(self.clients.openWindow((monitoring ? '/alerts/' : '/renewals/') + id))
    return
  }
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(async (windows) => {
      const tab = windows.find((client) => new URL(client.url).origin === self.location.origin)
      if (!tab) return self.clients.openWindow('/notifications')
      await tab.focus()
      tab.postMessage('open-inbox')
    }),
  )
})
