import './zodConfig'
import { workspaceTitle } from '@ops/shared'
import { StrictMode, lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider, useRouteError } from 'react-router'
import { Alert, App, Button, ConfigProvider, Form, Input, Result, theme } from 'antd'
import { PageLoader, Retry, useFeedback } from './Feedback'
import en from 'antd/locale/en_US'
import id from 'antd/locale/id_ID'
import { ArrowRight, LockKeyhole, Moon, ShieldCheck, Sun, UserRound, X } from 'lucide-react'
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { Turnstile } from './Turnstile'
import { LoginScene } from './LoginScene'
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
    document.title = workspaceTitle(appName)
    document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', appName)
    const icon = logo ? `/api/brand/icon.png?v=${encodeURIComponent(logo)}` : '/icon-512.png'
    document
      .querySelectorAll<HTMLLinkElement>('link[rel="icon"],link[rel="apple-touch-icon"]')
      .forEach((el) => {
        el.href = icon
      })
    document
      .querySelector('link[rel="manifest"]')
      ?.setAttribute('href', `/manifest.webmanifest?v=${encodeURIComponent(appName)}-${logo ?? ''}`)
  }, [appName, logo])
}

function Login() {
  const [busy, set] = useState(false)
  const [look, setLook] = useState(0)
  const [rejections, setRejections] = useState(0)
  const [signInError, setSignInError] = useState('')
  const shake = () => setRejections((count) => count + 1)
  const [token, setToken] = useState('')
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const dark = useUI((s) => s.dark)
  const setUI = useUI((s) => s.set)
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
      shake()
      setSignInError((e as Error).message || 'Sign-in failed')
    } finally {
      retry()
      set(false)
    }
  }
  return (
    <main className="login">
      <LoginScene look={look} rejections={rejections} />
      <section className="signin" aria-labelledby="signin-heading">
        <Form
          layout="vertical"
          onFinish={submit}
          onFinishFailed={shake}
          onValuesChange={() => setSignInError('')}
          requiredMark={false}
        >
          <div className="loginConsole">
            <div className="loginBrand">
              <img
                src={
                  config.data?.logo
                    ? `/api/brand/icon.png?v=${encodeURIComponent(config.data.logo)}`
                    : '/mark.svg'
                }
                alt=""
                width="32"
                height="32"
              />
              {config.data?.appName || 'Workspace'}
            </div>
            <Button
              type="text"
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              icon={dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
              onClick={() => setUI({ dark: !dark })}
            />
          </div>
          <h1 id="signin-heading">Sign in</h1>
          <p className="loginIntro">Your schedule, tasks and daily log.</p>
          <Form.Item
            label="Username"
            name="username"
            rules={[{ required: true, message: 'Enter your username.' }]}
          >
            <Input
              size="large"
              prefix={<UserRound />}
              autoComplete="username"
              onChange={(event) => setLook(Math.min(13, event.target.value.length))}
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
          {signInError && (
            <div className="loginError" role="alert" key={rejections}>
              {signInError}
            </div>
          )}
          {config.isError && (
            <Alert
              type="error"
              title="Sign-in configuration unavailable"
              action={<Button onClick={() => void config.refetch()}>Retry</Button>}
            />
          )}
          {(config.isPending || config.data?.sitekey) && (
            <div className="loginChallenge">
              {failed ? (
                <Alert
                  type="error"
                  title="Security check unavailable"
                  action={<Button onClick={retry}>Retry</Button>}
                />
              ) : (
                <>
                  {config.data?.sitekey && (
                    <Turnstile
                      key={attempt}
                      sitekey={config.data.sitekey}
                      dark={dark}
                      onToken={setToken}
                      onError={checkFailed}
                    />
                  )}
                  <span className="loginCheckPending" role="status">
                    <ShieldCheck aria-hidden /> Loading security check…
                  </span>
                </>
              )}
            </div>
          )}
          <Button
            className="loginSubmit"
            block
            type="primary"
            htmlType="submit"
            size="large"
            loading={busy}
            aria-busy={busy}
            disabled={!config.data || (!!config.data.sitekey && !token)}
            icon={<ArrowRight aria-hidden />}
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
    if (color) color.content = dark ? '#171429' : '#f7f6fc'
  }, [dark])
  return (
    <ConfigProvider
      popupMatchSelectWidth={false}
      spin={{ indicator: <span className="orbiSpin" aria-hidden /> }}
      locale={{ ...en, DatePicker: id.DatePicker, TimePicker: id.TimePicker }}
      theme={{
        algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          borderRadius: mobile ? 13 : 10,
          controlHeight: mobile ? 42 : 36,
          fontSize: 14,
          fontFamily: '"Inter Variable", "Segoe UI", system-ui, sans-serif',
          colorPrimary: dark ? '#8465de' : '#5941b1',
          colorInfo: dark ? '#ad98fc' : '#5941b1',
          colorLink: dark ? '#c8baff' : '#5941b1',
          colorBgLayout: dark ? '#171429' : '#f7f6fc',
          colorBgContainer: dark ? '#241f39' : '#ffffff',
          colorBgElevated: dark ? '#2d2646' : '#ffffff',
          colorBorder: dark ? '#5d5379' : '#d5cfe6',
          colorText: dark ? '#f7f5ff' : '#241e3e',
          colorTextPlaceholder: dark ? '#c1b9d9' : '#746c86',
          colorBorderSecondary: dark ? '#423957' : '#e4e0f0',
          colorTextSecondary: dark ? '#c5bedc' : '#615a76',
        },
        components: {
          Dropdown: {
            borderRadiusLG: 16,
            borderRadiusSM: 9,
            controlHeight: 38,
            controlItemBgHover: dark ? '#453968' : '#f1edff',
          },
          Select: {
            borderRadiusLG: 16,
            optionHeight: mobile ? 44 : 36,
            optionSelectedBg: dark ? '#514080' : '#e8e1ff',
            optionSelectedColor: dark ? '#faf7ff' : '#412882',
            optionActiveBg: dark ? '#403560' : '#f5f2ff',
          },
          Popover: { borderRadiusLG: 16 },
          DatePicker: { borderRadiusLG: 16 },
          Notification: { width: 352, marginLG: 16, margin: 10 },
          Table: {
            headerBorderRadius: 0,
            cellPaddingBlockMD: 15,
            cellPaddingInlineMD: 16,
            headerSplitColor: 'transparent',
            rowHoverBg: dark ? '#403561' : '#f2efff',
            headerBg: dark ? '#31294c' : '#f6f4fc',
          },
          Menu: { itemHeight: 39 },
          Segmented: { itemSelectedColor: dark ? '#cfc4ff' : '#5941b1' },
          Button: {
            primaryShadow: 'none',
            defaultShadow: 'none',
            dangerShadow: 'none',
            fontWeight: 550,
            borderRadius: mobile ? 12 : 9,
            borderRadiusSM: 6,
            borderRadiusLG: 12,
            controlHeight: mobile ? 44 : 36,
            iconGap: 6,
          },
          ...(dark && {
            Tabs: { itemSelectedColor: '#cfc4ff', inkBarColor: '#b6a0ff', itemHoverColor: '#e7deff' },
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
  window.addEventListener('vite:preloadError', async ({ payload }) => {
    if (drafts.size || !navigator.onLine) return
    const key = 'ops:module-reload'
    try {
      const now = Date.now()
      if (now - Number(sessionStorage.getItem(key)) < 60_000) return
      sessionStorage.setItem(key, String(now))
    } catch {
      return
    }
    // Refresh a bad immutable cache entry before the browser retries the import.
    const asset = payload?.message?.match(/\/assets\/[\w.-]+\.(?:js|css)\b/)?.[0]
    if (asset) {
      await fetch(asset, { cache: 'reload', signal: AbortSignal.timeout(4000) })
        .then((res) => res.arrayBuffer())
        .catch(() => {})
    }
    if (!drafts.size && navigator.onLine) window.location.reload()
  })
}
function PageError() {
  const error = useRouteError()
  // Identify the failing build and location without exposing workspace data.
  const source =
    error instanceof Error
      ? (error.message + '\n' + error.stack).match(/\/assets\/([\w.-]+\.js(?::\d+:\d+)?)/)?.[1]
      : undefined
  const code =
    error instanceof TypeError
      ? 'TYPE'
      : error instanceof RangeError
        ? 'RANGE'
        : error instanceof ReferenceError
          ? 'REF'
          : 'APP'
  function retry() {
    const url = new URL(location.href)
    url.searchParams.set('_retry', String(Date.now()))
    location.replace(url)
  }
  return (
    <Result
      status="warning"
      title="This page couldn’t load"
      subTitle={
        <code>
          {code} · {source ?? 'startup'}
        </code>
      }
      extra={
        <Button type="primary" onClick={retry}>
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
