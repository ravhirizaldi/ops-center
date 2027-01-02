import { Link } from 'react-router'
import {
  BellRing,
  BookOpen,
  ClipboardCheck,
  ExternalLink,
  Globe,
  Mail,
  Route,
  Webhook,
} from 'lucide-react'
import { httpFailureThreshold, httpFlapMinutes, type AlertSource } from '@ops/shared'
import { Typography } from 'antd'
import { usePageURL } from './navigation'
import { useOps } from './store'

export function ProviderIcon({ provider }: { provider: AlertSource['provider'] | 'Telegram' }) {
  if (provider === 'HTTP') return <Globe aria-hidden />
  if (provider === 'JSON') return <Webhook aria-hidden />
  return (
    <svg className="alertProvider" viewBox="0 0 32 32" width="22" height="22" aria-hidden>
      {provider === 'Telegram' ? (
        <>
          <circle cx="16" cy="16" r="16" fill="#229ED9" />
          <path
            fill="white"
            d="M6 15.3 24 8c1.1-.4 1.7.1 1.5 1.5l-2.9 14c-.2 1.1-1 1.4-1.9.8l-6.8-4.9c-.8-.6-.7-1.2 0-1.9l7.2-6.4c.4-.4.2-.6-.3-.3l-9.4 5.9c-.8.5-1.5.6-2.3.3l-3-.9c-.7-.2-.7-.6-.1-.8Z"
          />
        </>
      ) : (
        <>
          <rect width="32" height="32" rx="7" fill="white" />
          <path d="M5 24A14 14 0 0 1 6 6.9L9 10A10 10 0 0 0 7 23Z" fill="#00aeef" />
          <path
            d="M6 6.9A14 14 0 0 1 26 7L22 11A10 10 0 0 0 9 10ZM6.5 12 17 21.4 19.2 19.4Z"
            fill="#050f34"
          />
          <path d="M26 7A14 14 0 0 1 28 24L23 21A10 10 0 0 0 22 11Z" fill="#e60060" />
        </>
      )}
    </svg>
  )
}
const topics = [
  { key: 'prtg', label: 'PRTG', icon: <ProviderIcon provider="PRTG" /> },
  { key: 'json', label: 'Generic webhook', icon: <ProviderIcon provider="JSON" /> },
  { key: 'http', label: 'HTTP status check', icon: <ProviderIcon provider="HTTP" /> },
  { key: 'telegram', label: 'Telegram', icon: <ProviderIcon provider="Telegram" /> },
  { key: 'routing', label: 'Routing & coverage', icon: <Route /> },
  { key: 'delivery', label: 'Email & Web Push', icon: <Mail /> },
  { key: 'verify', label: 'Test & troubleshoot', icon: <ClipboardCheck /> },
]
function Example({ label, text }: { label: string; text: string }) {
  return (
    <div className="alertExample">
      <Typography.Text copyable={{ text, tooltips: ['Copy ' + label, 'Copied'] }}>
        {label}
      </Typography.Text>
      <pre>
        {text.split('&').map((part, i) => (
          <span key={i}>
            {i > 0 && (
              <>
                <wbr />
                &amp;
              </>
            )}
            {part}
          </span>
        ))}
      </pre>
    </div>
  )
}
export function AlertGuide({ scope }: { scope?: string }) {
  const { settings, project } = useOps()
  const [topic, select] = usePageURL().field(
    'guide',
    'prtg',
    topics.map((t) => t.key),
  )
  const current = topics.find((t) => t.key === topic)!
  const target = scope ? `/projects/${scope}?tab=alerts&view=integrations` : '/alerts?view=integrations'
  const hooks = location.origin + '/api/hooks/'
  const json = {
    sensorId: 'wan-42',
    status: 'down',
    severity: 'P1',
    title: 'WAN link unavailable',
    message: 'No response from the gateway',
  }
  return (
    <section className="surface alertGuide">
      <nav aria-label="Documentation topics">
        <h2>
          <BookOpen />
          Setup guides
        </h2>
        {topics.map((t) => (
          <button
            className="plain"
            key={t.key}
            aria-current={topic === t.key ? 'page' : undefined}
            onClick={() => select(t.key)}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </nav>
      <article key={topic} tabIndex={0} aria-labelledby="alert-guide-topic">
        <h2 id="alert-guide-topic">
          {current.icon}
          {current.label}
        </h2>
        {(topic === 'prtg' || topic === 'json') && (
          <>
            <p>
              In <Link to={target}>Integrations</Link>,{' '}
              {scope ? `use ${project(scope)}` : 'choose the project or recurring service'}, then fill in{' '}
              <strong>Monitoring integrations</strong>. Only the owner or an administrator can add a
              source.
            </p>
            <dl>
              <dt>Integration name</dt>
              <dd>
                Identify the server and group, for example “Jakarta · Core network”. Use a separate
                integration for each contract.
              </dd>
              <dt>Integration type</dt>
              <dd>{topic === 'prtg' ? 'PRTG · form POST' : 'Generic · JSON POST'}</dd>
              <dt>Token</dt>
              <dd>
                Click <strong>Add integration</strong> and copy the token once. Replace YOUR_TOKEN below.
                If lost, rotate it and update both notification templates.
              </dd>
            </dl>
          </>
        )}
        {topic === 'http' && (
          <>
            <p>
              Orbitail checks a website or application directly. No monitoring server or webhook token is
              needed.
            </p>
            <h3>Add a check</h3>
            <p>
              As an administrator, open <Link to={target}>Integrations</Link> for the project or service.
              Under Monitoring integrations, choose <strong>HTTP status check</strong>.
            </p>
            <dl>
              <dt>Integration name</dt>
              <dd>
                Use a recognizable label such as “Customer portal”. This appears in the alert title.
              </dd>
              <dt>Website or health URL</dt>
              <dd>
                Enter a public HTTP or HTTPS address, for example{' '}
                <code>https://app.example.org/health</code>. Use the default port and omit credentials,
                queries and fragments.
              </dd>
              <dt>Failure severity</dt>
              <dd>
                Choose P1–P4. The project’s response target, standby, mute and escalation rules apply.
              </dd>
            </dl>
            <h3>How results work</h3>
            <p>
              Click <strong>Add HTTP check</strong>. The minute job sends a GET and follows up to five
              redirects within eight seconds. Integrations shows the latest result and time. A redirect
              to a login page that returns 200 also passes, so use a dedicated health endpoint when
              possible.
            </p>
            <p>
              A non-200 result, connection error, timeout or redirect error counts as a failure. P1 opens
              immediately. P2 needs {httpFailureThreshold.P2} consecutive failures and P3/P4 need{' '}
              {httpFailureThreshold.P3}. The response clock starts at the first failure. A final 200
              clears pending failures or moves an active alert to History and stops paging.
            </p>
            <p>
              If the same P2–P4 check fails again within {httpFlapMinutes} minutes of the original
              opening, confirmation reopens the same alert with its owner and deadline. Closing it
              manually ends that window. P1 always starts a new alert after recovery.
            </p>
            <p>
              Pause stops requests without clearing an incident. Resume to check again. Archived projects
              are skipped.
            </p>
          </>
        )}
        {topic === 'prtg' && (
          <>
            <h3>Set up two HTTP notifications</h3>
            <p>
              In PRTG, open Setup → Account Settings → Notification Templates. Create a problem template,
              enable <strong>Execute HTTP Action</strong> and select POST. Repeat for recovery. Use form
              data, not JSON.
            </p>
            <Example label="URL for both templates" text={hooks + 'prtg'} />
            <Example
              label="Problem payload"
              text="token=YOUR_TOKEN&sensorId=%sensorid&status=Down&severity=P1&title=%sensor&message=%message"
            />
            <Example label="Recovery payload" text="token=YOUR_TOKEN&sensorId=%sensorid&status=Up" />
            <p>
              Set severity for this group. Leave the % placeholders in place for PRTG to fill. On the
              sensor or group, add a state trigger: send the problem template on Down and the recovery
              template when the condition clears.
            </p>
            <a
              href="https://www.paessler.com/manuals/prtg/notification_templates"
              target="_blank"
              rel="noreferrer"
            >
              PRTG notification templates <ExternalLink />
            </a>
          </>
        )}
        {topic === 'json' && (
          <>
            <h3>Send a POST request</h3>
            <Example label="Endpoint" text={hooks + 'json'} />
            <Example
              label="Headers"
              text={'Authorization: Bearer YOUR_TOKEN\nContent-Type: application/json'}
            />
            <Example label="Problem body" text={JSON.stringify(json, null, 2)} />
            <Example
              label="Recovery body"
              text={JSON.stringify({ sensorId: json.sensorId, status: 'up' }, null, 2)}
            />
          </>
        )}
        {(topic === 'json' || topic === 'prtg') && (
          <>
            <h3>Event fields</h3>
            <dl>
              <dt>sensorId</dt>
              <dd>Required. Stable ID within this integration. Use the same ID on recovery.</dd>
              <dt>status</dt>
              <dd>
                Required. Down, Warning or Problem opens or repeats an alert. Up or Recovery ends paging.
              </dd>
              <dt>severity</dt>
              <dd>
                P1 Critical, P2 High (default), P3 Medium or P4 Low. The first event sets the response
                clock.
              </dd>
              <dt>title / message</dt>
              <dd>
                Optional. A short title (250 characters) and diagnostic text (4,000 characters) for the
                authenticated app.
              </dd>
            </dl>
          </>
        )}
        {topic === 'telegram' && (
          <>
            <h3>Connect the company bot</h3>
            <p>
              Ask the administrator to create a bot with{' '}
              <a href="https://t.me/BotFather" target="_blank" rel="noreferrer">
                @BotFather
              </a>{' '}
              using /newbot. Add it to the project and L1 groups with permission to post messages.
            </p>
            <p>
              Before registering the webhook, send a command to the bot in each group. In the bot’s
              private <strong>getUpdates</strong> response, read <code>message.chat.id</code> for the
              group and <code>message.from.id</code> for the verified sender. Have each responder send a
              command. For an existing webhook, ask the bot administrator for the IDs.
            </p>
            <h3>Fill in the IDs</h3>
            <dl>
              <dt>Telegram user ID</dt>
              <dd>
                In <Link to="/alerts?view=integrations">Responder accounts</Link>, select the engineer,
                enter the positive numeric ID (e.g. 123456789), then save. Do not enter an @username.
              </dd>
              <dt>Office group ID</dt>
              <dd>
                In <Link to={target}>project routing</Link>, enter the negative ID of the project group
                (e.g. <code>-1001234567890</code>).
              </dd>
              <dt>L1 group ID</dt>
              <dd>
                Enter the night group’s negative ID and save routing. Everyone in that group can see the
                mention.
              </dd>
            </dl>
            <h3>Register the webhook</h3>
            <p>
              Set Worker secrets TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET. Use the bot token only
              with the Telegram API. Call{' '}
              <a href="https://core.telegram.org/bots/api#setwebhook" target="_blank" rel="noreferrer">
                setWebhook
              </a>{' '}
              with this JSON, replacing YOUR_SECRET with the webhook secret. Use the public HTTPS
              address.
            </p>
            <Example
              label="Telegram webhook settings"
              text={JSON.stringify(
                {
                  url: hooks + 'telegram',
                  secret_token: 'YOUR_SECRET',
                  allowed_updates: ['callback_query'],
                },
                null,
                2,
              )}
            />
            <p>
              Use <strong>Acknowledge</strong> in the original group message to take ownership.{' '}
              <strong>Open alert</strong> shows the private details after sign-in.
            </p>
          </>
        )}
        {topic === 'routing' && (
          <>
            <p>
              Open <Link to={target}>Routing & coverage</Link> for the contract. Add responders to the
              project team before assigning them. Save routing after changes.
            </p>
            <dl>
              <dt>Office recipients</dt>
              <dd>
                Choose who gets direct notifications during working days, {settings.hours.start}–
                {settings.hours.end} ({settings.timezone}). Leave empty for the full team and owner.
              </dd>
              <dt>L1 standby</dt>
              <dd>
                Use Add standby assignment to set the member, project, times and backup. Choose the
                matching category or allow any project shift. The latest starting active shift wins.
              </dd>
              <dt>Fallback backup</dt>
              <dd>
                Used if the shift has no eligible backup. Without L1 coverage, the backup is paged
                immediately, or the PM/PIC if there is no backup.
              </dd>
              <dt>PM / PIC</dt>
              <dd>Final escalation contact. Defaults to the project owner.</dd>
              <dt>Targets</dt>
              <dd>
                Elapsed time to claim: P1 15 min, P2 30 min, P3 3 hr, P4 6 or 12 hr. At 60%, backup is
                paged 9 minutes into a 15-minute target. The PM/PIC is due by the deadline.
              </dd>
              <dt>Mute notifications</dt>
              <dd>
                Mute one integration for 1 hour, 4 hours, 24 hours or 7 days. Checks continue. Muted
                incidents stay visible but do not count toward active badges. If the project is also
                muted, the later expiry applies.
              </dd>
              <dt>Project mute until</dt>
              <dd>
                Enter the maintenance end in {settings.timezone}. Events still count. At expiry,
                unresolved alerts resume paging. Clear the field and save to end early.
              </dd>
            </dl>
          </>
        )}
        {topic === 'delivery' && (
          <>
            <h3>
              <Mail />
              Email
            </h3>
            <p>
              An administrator enters each engineer’s email under{' '}
              <Link to="/alerts?view=integrations">Responder accounts</Link>. In{' '}
              <Link to={target}>project routing</Link>, check “Email linked recipients”. Edit the subject
              and plain-text message, review the sample and click <strong>Save routing</strong>.
            </p>
            <dl>
              <dt>SMTP</dt>
              <dd>
                Set Worker secrets SMTP_HOST (hostname only), SMTP_USER, SMTP_PASSWORD and ALERT_FROM
                (verified sender address). Use a relay that accepts implicit TLS on port 465.
              </dd>
              <dt>Resend</dt>
              <dd>Set RESEND_API_KEY and ALERT_FROM instead. SMTP_HOST takes priority when set.</dd>
            </dl>
            <h3>Customize the template</h3>
            <p>
              Use <code>{'{{event}}'}</code> for the incident title and <code>{'{{id}}'}</code> for its
              short ID. Format the body with bold, italics, links and lists. Use{' '}
              <code>{'{{link}}'}</code> in the body only. Never enter credentials in a template.
            </p>
            <Example label="Example subject" text="[{{severity}}] {{route}} · Alert #{{id}}" />
            <Example
              label="Example message"
              text={'Please acknowledge by {{deadline}}.\n\nOpen alert: {{link}}'}
            />
            <p>
              The route is Project team, L1, Backup or PM/PIC. Deadlines are in UTC. The link opens the
              authenticated alert. Changes apply to new notifications, including escalations.
            </p>
            <h3>
              <BellRing />
              Web Push
            </h3>
            <p>
              Enable workspace notifications and configure VAPID keys. Each responder must sign in on
              their device, enable push in Notifications and allow browser permission. At night the
              scheduled responder receives a direct notification.
            </p>
            <p>
              Any active workspace member can acknowledge an alert in the app or through a linked
              Telegram account. The first claim wins. Only the project team can add notes or confirm
              closure.
            </p>
          </>
        )}
        {topic === 'verify' && (
          <>
            <h3>Verify the complete workflow</h3>
            <ol>
              <li>
                Use a test project and test recipients. Send Down twice for the same sensor. Expect one
                active alert with two occurrences and one deadline.
              </li>
              <li>
                Claim it from the assigned engineer’s linked Telegram account. Verify the owner in the
                project and Alert Center.
              </li>
              <li>
                Send Up with the same integration and sensor ID. Check History, add a work note and
                confirm closure.
              </li>
            </ol>
            <h3>Common problems</h3>
            <dl>
              <dt>400 response</dt>
              <dd>
                Check the content type, sensorId, status and P1–P4 severity. Send form values
                URL-encoded.
              </dd>
              <dt>401 or 403</dt>
              <dd>
                Check the integration is active, the token matches the format and both templates use the
                current token.
              </dd>
              <dt>No notification</dt>
              <dd>
                Check the mute expiry, timezone, assigned team, standby and channel settings.
                Administrators can check delivery failures in the audit log.
              </dd>
              <dt>Cannot claim</dt>
              <dd>
                Check the original chat, linked ID and active workspace account. An alert already claimed
                or recovered cannot be claimed again.
              </dd>
            </dl>
          </>
        )}
      </article>
    </section>
  )
}
