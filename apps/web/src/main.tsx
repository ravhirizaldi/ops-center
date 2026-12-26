import './zodConfig'
import { StrictMode, lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { Alert, App, Button, ConfigProvider, Form, Input, Result, theme } from 'antd'
import { PageLoader, Retry, useFeedback } from './Feedback'
import en from 'antd/locale/en_US'
import id from 'antd/locale/id_ID'
import { ArrowRight, LockKeyhole, UserRound, X } from 'lucide-react'
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { Turnstile } from './Turnstile'
import { PushGate, requiresPush } from './PushPreference'
import { api, client, drafts, useSession, useUI, workspaceQuery } from './store'
import './login.css'
import './mobile.css'
import '@fontsource-variable/inter'
const loadShell = () => import('./Shell')
const Shell = lazy(loadShell)

function useBrand(brand?: { appName: string; logo: string }) {
  const { appName, logo } = brand ?? {}
  useEffect(() => {
    if (!appName) return
    document.title = appName
    document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', appName)
    const icon = logo ? `/api/brand/icon.png?v=${encodeURIComponent(logo)}` : '/icon-512.png'
    document
      .querySelectorAll<HTMLLinkElement>('link[rel="icon"],link[rel="apple-touch-icon"]')
      .forEach((el) => {
        el.href = icon
      })
    document.documentElement.style.setProperty('--brand-icon', `url("${logo ? icon : '/mark.svg'}")`)
    document
      .querySelector('link[rel="manifest"]')
      ?.setAttribute('href', `/manifest.webmanifest?v=${encodeURIComponent(appName)}-${logo ?? ''}`)
  }, [appName, logo])
}

function Login() {
  const [busy, set] = useState(false)
  const [token, setToken] = useState('')
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const dark = useUI((s) => s.dark)
  const config = useQuery<{ sitekey: string; appName: string; logo: string }>({
    queryKey: ['login-config'],
    queryFn: () => api('login/config'),
    refetchInterval: false,
  })
  useBrand(config.data)
  const checkFailed = useCallback(() => {
    setToken('')
    setFailed(true)
  }, [])
  function retry() {
    setToken('')
    setFailed(false)
    setAttempt((value) => value + 1)
  }
  const message = useFeedback()
  async function submit(data: { username: string; password: string }) {
    if (!config.data || busy || (config.data.sitekey && !token)) return
    set(true)
    try {
      await api('login', 'POST', { ...data, 'cf-turnstile-response': token })
      void loadShell().catch(() => {})
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' })
      await client.invalidateQueries({ queryKey: ['me'] })
      message.success('Signed in', 'session')
    } catch (e) {
      message.error((e as Error).message, 'Sign-in failed')
    } finally {
      retry()
      set(false)
    }
  }
  return (
    <main className="login">
      <div className="loginScene" aria-hidden="true" />
      <section className="signin">
        <Form layout="vertical" onFinish={submit} requiredMark={false}>
          <div className="loginBrand">
            <img
              src={config.data?.logo ? `/api/brand/icon.png?v=${config.data.logo}` : '/mark.svg'}
              alt=""
              width="34"
              height="34"
            />
            {config.data?.appName}
          </div>
          <h1>Sign in</h1>
          <p>Check your schedule, tasks and daily log.</p>
          <Form.Item
            label="Username"
            name="username"
            rules={[{ required: true, message: 'Enter your username.' }]}
          >
            <Input
              size="large"
              prefix={<UserRound />}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              autoFocus={matchMedia('(pointer: fine)').matches}
            />
          </Form.Item>
          <Form.Item
            label="Password"
            name="password"
            rules={[{ required: true, message: 'Enter your password.' }]}
          >
            <Input.Password
              size="large"
              prefix={<LockKeyhole />}
              autoComplete="current-password"
              enterKeyHint="go"
            />
          </Form.Item>
          {config.isPending && <div className="loginChallenge" aria-hidden="true" />}
          {config.isError && (
            <Alert
              type="error"
              title="Sign-in configuration unavailable"
              action={<Button onClick={() => void config.refetch()}>Retry</Button>}
            />
          )}
          {config.data?.sitekey &&
            (failed ? (
              <Alert
                type="error"
                title="Security check unavailable"
                action={<Button onClick={retry}>Retry</Button>}
              />
            ) : (
              <Turnstile
                key={attempt}
                sitekey={config.data.sitekey}
                dark={dark}
                onToken={setToken}
                onError={checkFailed}
              />
            ))}
          <Button
            block
            type="primary"
            htmlType="submit"
            size="large"
            loading={busy}
            disabled={!config.data || (!!config.data.sitekey && !token)}
            icon={<ArrowRight />}
            iconPlacement="end"
          >
            Sign in
          </Button>
        </Form>
      </section>
    </main>
  )
}
function Session({ width }: { width: number }) {
  const { data, isPending, error, refetch } = useSession()
  const userId = data?.me.id
  const required = requiresPush(width < 700)
  useBrand(data?.settings)
  useEffect(() => {
    // Fetch the workspace while the browser loads the signed-in UI.
    if (userId && !required) void client.prefetchQuery(workspaceQuery(userId))
  }, [userId, required])
  return (
    <Suspense fallback={<PageLoader />}>
      {isPending ? (
        <PageLoader />
      ) : error && !data ? (
        <Retry error={error} retry={refetch} />
      ) : data ? (
        <PushGate
          key={data.me.id}
          required={required}
          member={data.me.id}
          appName={data.settings.appName}
          notifications={data.settings.notifications}
        >
          <Shell width={width} {...data} />
        </PushGate>
      ) : (
        <Login />
      )}
    </Suspense>
  )
}
function Root() {
  const dark = useUI((s) => s.dark)
  const [width, resize] = useState(innerWidth)
  const mobile = width < 700
  useEffect(() => {
    const size = () => resize(innerWidth)
    window.addEventListener('resize', size)
    return () => window.removeEventListener('resize', size)
  }, [])
  useEffect(() => {
    const color = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (color) color.content = dark ? '#21151f' : '#fbf6f5'
  }, [dark])
  return (
    <ConfigProvider
      locale={{ ...en, DatePicker: id.DatePicker, TimePicker: id.TimePicker }}
      theme={{
        algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          borderRadius: mobile ? 13 : 10,
          controlHeight: mobile ? 42 : 36,
          fontSize: 14,
          fontFamily: '"Inter Variable", "Segoe UI", system-ui, sans-serif',
          colorPrimary: dark ? '#c54f82' : '#85234e',
          colorInfo: dark ? '#d86b9c' : '#85234e',
          colorLink: dark ? '#f6a6ca' : '#85234e',
          colorBgLayout: dark ? '#21151f' : '#fbf6f5',
          colorBgContainer: dark ? '#31212e' : '#ffffff',
          colorBgElevated: dark ? '#382634' : '#ffffff',
          colorBorder: dark ? '#66475c' : '#dfcfd6',
          colorText: dark ? '#fff2f7' : '#32182c',
          colorTextPlaceholder: dark ? '#c9acbc' : '#806877',
          colorBorderSecondary: dark ? '#50374a' : '#ecdee4',
          colorTextSecondary: dark ? '#ceb6c4' : '#725967',
        },
        components: {
          Notification: { width: 352, marginLG: 16, margin: 10 },
          Table: {
            cellPaddingBlockMD: 15,
            cellPaddingInlineMD: 16,
            headerSplitColor: 'transparent',
            rowHoverBg: dark ? '#47283d' : '#fcf0f5',
            headerBg: dark ? '#392635' : '#faf3f6',
          },
          Menu: {
            itemHeight: 39,
            darkItemBg: '#35152d',
            darkItemSelectedBg: '#902952',
            darkItemHoverBg: '#52203e',
          },
          Segmented: { itemSelectedColor: dark ? '#ffb7d3' : '#85234e' },
          Button: { primaryShadow: 'none', fontWeight: 550 },
          ...(dark && {
            Tabs: { itemSelectedColor: '#ffb7d3', inkBarColor: '#ff97c1', itemHoverColor: '#ffd8e8' },
          }),
        },
      }}
    >
      <App
        className={dark ? 'dark' : ''}
        notification={{ placement: 'top', maxCount: 3, top: 16, closeIcon: <X aria-hidden="true" /> }}
      >
        <Session width={width} />
      </App>
    </ConfigProvider>
  )
}
// A tab can request a previous release's chunks after a deployment.
if (import.meta.env.PROD) {
  window.addEventListener('vite:preloadError', () => {
    if (drafts.size || !navigator.onLine) return
    const key = 'ops:module-reload'
    try {
      const now = Date.now()
      if (now - Number(sessionStorage.getItem(key)) < 60_000) return
      sessionStorage.setItem(key, String(now))
    } catch {
      return
    }
    window.location.reload()
  })
}
function PageError() {
  return (
    <Result
      status="warning"
      title="This page couldn’t load"
      subTitle="Check your connection and reload the workspace."
      extra={
        <Button type="primary" onClick={() => window.location.reload()}>
          Reload page
        </Button>
      }
    />
  )
}
const router = createBrowserRouter([{ path: '*', element: <Root />, errorElement: <PageError /> }])
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.source === navigator.serviceWorker.controller && event.data === 'open-inbox') {
      void client.invalidateQueries({ queryKey: ['notices'] })
      void router.navigate('/notifications')
    }
  })
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      {/* Search fields use URL state and need synchronous input updates. */}
      <RouterProvider router={router} useTransitions={false} />
    </QueryClientProvider>
  </StrictMode>,
)
