import { Activity, useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Modal, Switch, Tag } from 'antd'
import { BellRing, KeyRound } from 'lucide-react'
import { demoHostname } from '@ops/shared'
import { api, clearSession, useOps } from './store'
import { PageLoader, useFeedback } from './Feedback'
import { phoneDevice } from './navigation'

const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const preference = 'ops-push-member'
export const requiresPush = (mobile: boolean) =>
  location.hostname !== demoHostname && (mobile || phoneDevice)

async function subscribe(member: string, publicKey: string, subscription?: PushSubscription | null) {
  const key = subscription?.options?.applicationServerKey
  if (
    key &&
    btoa(String.fromCharCode(...new Uint8Array(key)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '') !== publicKey
  ) {
    await subscription?.unsubscribe()
    subscription = null
  }
  if (!subscription) {
    await navigator.serviceWorker.register('/sw.js')
    const registration = await navigator.serviceWorker.ready
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: publicKey,
    })
  }
  await api('push', 'PUT', { ...subscription.toJSON(), member })
  return subscription
}

async function pushSettings(member: string, restore: boolean) {
  const config: { enabled: boolean; publicKey: string | null } = await api('push')
  if (!supported) return { ...config, subscription: null, permission: undefined }
  const registration = await navigator.serviceWorker.getRegistration()
  let subscription = await registration?.pushManager.getSubscription()
  // A new session needs its own registration even when the browser kept the subscription.
  if (
    restore &&
    config.publicKey &&
    Notification.permission === 'granted' &&
    (!config.enabled || !subscription)
  ) {
    subscription = await subscribe(member, config.publicKey, subscription)
    config.enabled = true
  }
  return { ...config, subscription, permission: Notification.permission }
}

export async function restorePush(member: string) {
  if (!supported || Notification.permission !== 'granted' || localStorage.getItem(preference) !== member)
    return
  await pushSettings(member, true)
}

function usePushSettings(member: string, enabled: boolean, restore = false) {
  return useQuery({
    queryKey: ['push', member, restore],
    queryFn: () => pushSettings(member, restore),
    enabled,
    refetchInterval: false,
  })
}

export function PushGate({
  required,
  member,
  notifications,
  appName,
  children,
}: {
  required: boolean
  member: string
  notifications: boolean
  appName: string
  children: ReactNode
}) {
  const navigate = useNavigate()
  const feedback = useFeedback()
  const ios =
    /iPhone|iPod|iPad/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const install =
    ios &&
    !matchMedia('(display-mode: standalone)').matches &&
    !(navigator as Navigator & { standalone?: boolean }).standalone
  const check = required && supported && !install && notifications
  const { data, error, isFetching, refetch } = usePushSettings(member, check, true)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const granted = check && Notification.permission === 'granted'
  const ready =
    !required ||
    !!(granted && data?.publicKey && data.enabled && data.subscription && data.permission === 'granted')
  const [entered, setEntered] = useState(ready)
  useEffect(() => {
    if (ready) setEntered(true)
  }, [ready])
  useEffect(() => {
    if (!check) return
    const controller = new AbortController()
    const { signal } = controller
    const refresh = () => {
      if (!document.hidden) void refetch({ cancelRefetch: false })
    }
    window.addEventListener('focus', refresh, { signal })
    window.addEventListener('pageshow', refresh, { signal })
    document.addEventListener('visibilitychange', refresh, { signal })
    void navigator.permissions
      ?.query({ name: 'notifications' })
      .then((status) => {
        status.addEventListener('change', refresh, { signal })
      })
      .catch(() => {})
    return () => controller.abort()
  }, [check, refetch])

  async function enable() {
    if (!data?.publicKey || busy) return
    setBusy(true)
    setFailed(false)
    try {
      if (
        Notification.permission !== 'granted' &&
        (await Notification.requestPermission()) !== 'granted'
      )
        return
      localStorage.setItem(preference, member)
    } catch {
      setFailed(true)
    } finally {
      await refetch({ cancelRefetch: false })
      setBusy(false)
    }
  }
  async function signOut() {
    setBusy(true)
    try {
      await api('logout', 'POST')
      clearSession()
      navigate('/', { replace: true })
    } catch (e) {
      feedback.error((e as Error).message, 'Sign-out failed')
    } finally {
      setBusy(false)
    }
  }
  const denied = check && Notification.permission === 'denied'
  const reason = install
    ? `In Safari, tap Share → Add to Home Screen. Open ${appName} from its icon, then allow notifications.`
    : !supported
      ? ios
        ? 'Update to iOS or iPadOS 16.4 or later and open this app from the Home Screen.'
        : 'Open this site over HTTPS in a browser that supports Web Push, such as Chrome on Android.'
      : !notifications
        ? 'Workspace notifications are off. Ask an administrator to turn them on from desktop settings.'
        : error
          ? 'Could not connect notifications. Check your connection and try again.'
          : !data?.publicKey
            ? 'Ask an administrator to configure Web Push in desktop settings.'
            : denied
              ? ios
                ? `In Settings → Notifications → ${appName}, turn on Allow Notifications, then return here.`
                : 'Open site settings in your browser, set Notifications to Allow, then return here.'
              : ''
  return (
    <>
      {(entered || ready) && <Activity mode={ready ? 'visible' : 'hidden'}>{children}</Activity>}
      {!ready &&
        (check && isFetching ? (
          <PageLoader label="Checking notifications…" />
        ) : (
          <main className="pushGate">
            <section aria-labelledby="pushTitle">
              <BellRing aria-hidden />
              <h1 id="pushTitle">{granted ? 'Reconnect notifications' : 'Notifications required'}</h1>
              <p>
                {granted
                  ? `Notifications are allowed on this phone. Reconnect to receive updates from ${appName}.`
                  : `Allow notifications to use ${appName} on this phone and receive task and schedule updates.`}
              </p>
              {reason && <p role="status">{reason}</p>}
              {failed && !reason && (
                <p role="alert">
                  Could not connect notifications. Check your connection and browser settings, then
                  retry.
                </p>
              )}
              <Button
                block
                type="primary"
                size="large"
                loading={busy}
                onClick={reason || granted ? () => (check ? void refetch() : location.reload()) : enable}
              >
                {reason || granted ? 'Check again' : 'Allow notifications'}
              </Button>
              <Button block type="text" disabled={busy} onClick={signOut}>
                Sign out
              </Button>
            </section>
          </main>
        ))}
    </>
  )
}

export function VapidSettings() {
  const { me } = useOps()
  const { data, isPending, error, refetch } = usePushSettings(me.id, true)
  const feedback = useFeedback()
  const client = useQueryClient()
  const generate = useMutation({
    mutationFn: () => api('push/generate', 'POST'),
    onSuccess: () => feedback.success('VAPID keys generated and saved'),
    onError: (e) => feedback.error(e.message, 'Could not generate VAPID keys'),
    onSettled: () => client.invalidateQueries({ queryKey: ['push'] }),
  })
  return (
    <div className="preferenceRow vapidSettings">
      <KeyRound />
      <span>
        Web Push · VAPID
        <small>
          {error
            ? 'Could not check key status.'
            : isPending
              ? 'Checking key status…'
              : data.publicKey
                ? 'The private key stays on the server. Members can enable alerts on their devices.'
                : 'Generate and save a key pair for this workspace. This takes effect immediately.'}
        </small>
      </span>
      {error ? (
        <Button onClick={() => void refetch()}>Retry</Button>
      ) : data?.publicKey ? (
        <Tag color="green">Configured</Tag>
      ) : (
        <Button disabled={isPending} loading={generate.isPending} onClick={() => generate.mutate()}>
          Generate VAPID keys
        </Button>
      )}
    </div>
  )
}

export function PushPreference({ prompt = false }: { prompt?: boolean } = {}) {
  const { me, settings, mobile } = useOps()
  const required = requiresPush(mobile)
  const feedback = useFeedback()
  const [busy, setBusy] = useState(false)
  const promptKey = `ops-push-asked:${me.id}`
  const [dismissed, dismiss] = useState(() => prompt && !!localStorage.getItem(promptKey))
  const { data, isPending, error, refetch } = usePushSettings(
    me.id,
    !required &&
      supported &&
      (!prompt || (!dismissed && Notification.permission === 'default' && settings.notifications)),
  )
  if (required) return null
  const enabled = !!(data?.enabled && data.subscription && data.permission === 'granted')
  const reason = !supported
    ? `Use a supported browser. On iPhone or iPad, add ${settings.appName} to your Home Screen first.`
    : error
      ? 'Could not load device settings.'
      : isPending || !data
        ? 'Checking this device…'
        : data.permission === 'denied'
          ? 'Allow notifications in your browser’s site settings.'
          : !settings.notifications
            ? 'Workspace notifications are off.'
            : !data.publicKey
              ? 'Web Push has not been configured yet.'
              : ''
  async function toggle(on: boolean) {
    setBusy(true)
    try {
      if (on && data?.publicKey) {
        if ((await Notification.requestPermission()) !== 'granted') {
          feedback.error(
            'You can enable alerts later in your browser’s site settings.',
            'Notifications not enabled',
          )
          return
        }
        await subscribe(me.id, data.publicKey, data.subscription)
        localStorage.setItem(preference, me.id)
      } else {
        localStorage.removeItem(preference)
        await api('push', 'DELETE')
        await data?.subscription?.unsubscribe()
      }
      feedback.success(on ? 'Push notifications enabled' : 'Push notifications disabled')
    } catch {
      feedback.error('Check browser permissions and try again.', 'Could not update push notifications')
    } finally {
      await refetch()
      setBusy(false)
    }
  }
  if (prompt) {
    if (dismissed || reason || data?.permission !== 'default') return null
    function close() {
      localStorage.setItem(promptKey, '1')
      dismiss(true)
    }
    return (
      <Modal
        open
        centered
        width={380}
        title="Get work notifications?"
        okText="Allow notifications"
        cancelText="Not now"
        onCancel={close}
        onOk={() => {
          void toggle(true)
          close()
        }}
      >
        <p>
          {settings.appName} can send updates about your tasks, events and assignments, even when the app
          is closed.
        </p>
      </Modal>
    )
  }
  return (
    <div className="preferenceRow pushPreference">
      <BellRing />
      <span>
        Push notifications
        <small>{reason || `Get alerts on this device even when ${settings.appName} is closed.`}</small>
      </span>
      <Switch
        aria-label="Push notifications"
        checked={enabled}
        loading={busy}
        disabled={!!reason && !enabled}
        onChange={toggle}
      />
    </div>
  )
}
