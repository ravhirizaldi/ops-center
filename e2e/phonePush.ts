import type { Page } from '@playwright/test'

// Keep browser specs independent of real push services and workspace keys.
export async function phonePush(page: Page) {
  await page.route('**/api/push', (route) =>
    route.fulfill({ json: { enabled: true, publicKey: 'test' } }),
  )
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', {
      get: () => sessionStorage.getItem('testPermission') ?? 'granted',
    })
    Object.defineProperty(navigator.serviceWorker, 'getRegistration', {
      value: async () => ({ pushManager: { getSubscription: async () => ({ endpoint: 'test' }) } }),
    })
  })
}
