import { configuration, log } from './core'
import { severityNames } from '@ops/shared'
import { LogLevel, WorkerMailer } from 'worker-mailer'

export type AlertEnv = Env & {
  TELEGRAM_BOT_TOKEN?: string
  TELEGRAM_WEBHOOK_SECRET?: string
  RESEND_API_KEY?: string
  SMTP_HOST?: string
  SMTP_USER?: string
  SMTP_PASSWORD?: string
  ALERT_FROM?: string
  ALERT_ORIGIN?: string
}
export const alertUrl = (env: AlertEnv, id: string) =>
  `${env.ALERT_ORIGIN || 'https://office.codifiedtech.id'}/alerts/${id}`
export async function telegram(env: AlertEnv, method: string, data: object) {
  const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  const reply = await res.json<{ ok: boolean; result?: { message_id: number }; description?: string }>()
  if (
    !reply.ok &&
    !(method === 'editMessageText' && reply.description?.includes('message is not modified'))
  )
    throw new Error('Telegram rejected request')
  return reply.result?.message_id
}
type Message = {
  id: string
  chat: string
  messageId: number | null
  severity: keyof typeof severityNames
  provider: string
  openedAt: string
  routedName: string | null
  deadline: string
  acknowledgedAt: string | null
  recoveredAt: string | null
  owner: string | null
  telegram: string | null
  stage: number
}
export const stamp = (value: string) => value.slice(0, 16).replace('T', ' ') + ' UTC'
const escape = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
function duration(start: string, end: string) {
  const minutes = Math.floor((Date.parse(end) - Date.parse(start)) / 60000)
  if (minutes < 1) return 'under a minute'
  return [minutes >= 60 ? `${Math.floor(minutes / 60)}h` : '', minutes % 60 ? `${minutes % 60}m` : '']
    .filter(Boolean)
    .join(' ')
}
export function telegramText(a: Message, timezone: string) {
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const time = (value: string) => clock.format(new Date(value))
  const kind = a.provider === 'HTTP' ? 'HTTP check' : a.provider === 'PRTG' ? 'PRTG' : 'Monitoring'
  const state = a.recoveredAt
    ? '🟢 Recovered'
    : a.acknowledgedAt
      ? '🟡 Acknowledged'
      : a.provider === 'HTTP'
        ? '🔴 Check failed'
        : '🔴 Active alert'
  const lines = [
    `<b>${state}</b> · ${a.severity} ${severityNames[a.severity]}`,
    `${kind} · <code>#${a.id.slice(0, 8)}</code>`,
    '',
    `Detected: ${time(a.openedAt)}`,
  ]
  if (a.acknowledgedAt)
    lines.push(`Claimed by <b>${escape(a.owner ?? 'Responder')}</b> at ${time(a.acknowledgedAt)}`)
  if (a.recoveredAt) {
    lines.push(
      `Recovered: ${time(a.recoveredAt)}`,
      `<b>${a.provider === 'HTTP' ? 'Downtime' : 'Duration'}: ${duration(a.openedAt, a.recoveredAt)}</b>`,
    )
  } else if (!a.acknowledgedAt) {
    const role =
      a.stage === 3 ? 'PM/PIC' : a.stage === 2 ? 'Backup' : a.routedName ? 'L1' : 'Project team'
    const name = escape(a.routedName ?? 'Responder')
    const responder = a.telegram
      ? `<a href="tg://user?id=${a.telegram}">${name}</a>`
      : a.routedName
        ? name
        : ''
    lines.push(
      `<b>Acknowledge by ${time(a.deadline)}</b>`,
      responder ? `${role}: ${responder}` : `Routed to: ${role}`,
    )
  } else lines.push('Awaiting recovery')
  lines.push(`<i>${timezone === 'Asia/Jakarta' ? 'WIB · Asia/Jakarta' : escape(timezone)}</i>`)
  return lines.join('\n')
}
async function postMessage(env: AlertEnv, a: Message, retry: number, timezone: string) {
  const open = !a.recoveredAt && !a.acknowledgedAt
  const db = env.DB
  try {
    const messageId = await telegram(env, a.messageId ? 'editMessageText' : 'sendMessage', {
      chat_id: a.chat,
      message_id: a.messageId ?? undefined,
      text: telegramText(a, timezone),
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [
            ...(open ? [{ text: 'Acknowledge', callback_data: a.id }] : []),
            { text: 'Open alert', url: alertUrl(env, a.id) },
          ],
        ],
      },
    })
    if (!messageId && !a.messageId) throw new Error('Missing message ID')
    await db.batch([
      db
        .prepare(
          `UPDATE alerts SET messageId=?,telegramDue=CASE WHEN telegramDue=? THEN NULL ELSE telegramDue END WHERE id=?`,
        )
        .bind(messageId ?? a.messageId, retry, a.id),
      log(db, null, 'Telegram updated', 'alerts', a.id, undefined, undefined, true),
    ])
  } catch {
    await log(db, null, 'Telegram delivery failed', 'alerts', a.id, undefined, undefined, true).run()
  }
}
export function emailTransport(env: AlertEnv) {
  if (!env.ALERT_FROM) return null
  if (env.SMTP_HOST) return env.SMTP_USER && env.SMTP_PASSWORD ? 'SMTP' : null
  return env.RESEND_API_KEY ? 'Resend' : null
}
type Mail = {
  id: string
  alert: string
  subject: string
  body: string | null
  html: string | null
  email: string
}
async function sendMail(env: AlertEnv, m: Mail) {
  try {
    const message = {
      from: env.ALERT_FROM!,
      to: [m.email],
      subject: m.subject,
      html: m.html ?? undefined,
      text: m.body ?? `${m.subject}\n${alertUrl(env, m.alert)}\n\nPowered by Orbitail`,
    }
    if (env.SMTP_HOST) {
      await WorkerMailer.send(
        {
          host: env.SMTP_HOST,
          port: 465,
          secure: true,
          startTls: false,
          authType: ['plain', 'login'],
          credentials: { username: env.SMTP_USER!, password: env.SMTP_PASSWORD! },
          socketTimeoutMs: 8000,
          responseTimeoutMs: 8000,
          logLevel: LogLevel.NONE,
        },
        message,
      )
    } else {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': m.id,
        },
        body: JSON.stringify(message),
      })
      await res.body?.cancel()
      if (!res.ok) throw new Error('Email rejected')
    }
    await env.DB.batch([
      env.DB.prepare('DELETE FROM alert_mail WHERE id=?').bind(m.id),
      log(env.DB, null, 'Alert email sent', 'alerts', m.alert, undefined, undefined, true),
    ])
  } catch {
    await log(env.DB, null, 'Alert email failed', 'alerts', m.alert, undefined, undefined, true).run()
  }
}
export async function deliverAlerts(env: AlertEnv) {
  const db = env.DB,
    now = Date.now(),
    retry = now + 120000,
    iso = new Date(now).toISOString()
  if (env.TELEGRAM_BOT_TOKEN) {
    const messages = await db
      .prepare(
        `UPDATE alerts SET telegramDue=?1 WHERE id IN (
      SELECT a.id FROM alerts a JOIN projects p ON p.id=a.project JOIN alert_policies g ON g.project=p.id
      JOIN alert_sources s ON s.id=a.integration
      WHERE a.telegramDue<=?2 AND a.chat IN (g.policy->>'officeGroup',g.policy->>'nightGroup')
      AND (a.messageId IS NOT NULL OR (a.recoveredAt IS NULL AND a.responder IS NULL AND p.archived=0))
      AND (a.recoveredAt IS NOT NULL OR a.responder IS NOT NULL OR (coalesce(g.policy->>'muteUntil','')<=?3 AND coalesce(s.muteUntil,'')<=?3))
      ORDER BY a.telegramDue LIMIT 10)
      RETURNING id,chat,messageId,severity,openedAt,deadline,acknowledgedAt,recoveredAt,stage,
      (SELECT provider FROM alert_sources WHERE id=alerts.integration) provider,
      (SELECT name FROM users WHERE id=alerts.routedTo) routedName,
      (SELECT name FROM users WHERE id=alerts.responder) owner,
      (SELECT telegram FROM alert_contacts WHERE user=alerts.mention) telegram`,
      )
      .bind(retry, now, iso)
      .all<Message>()
    if (messages.results.length) {
      const { timezone } = await configuration(db)
      await Promise.all(messages.results.map((a) => postMessage(env, a, retry, timezone)))
    }
  }
  if (emailTransport(env)) {
    const mail = await db
      .prepare(
        `UPDATE alert_mail SET retryAt=?1 WHERE id IN (
      SELECT m.id FROM alert_mail m JOIN alerts a ON a.id=m.alert JOIN projects p ON p.id=a.project
      JOIN alert_sources s ON s.id=a.integration AND coalesce(s.muteUntil,'')<=?3
      JOIN alert_policies g ON g.project=p.id JOIN users u ON u.id=m.user AND u.active=1
      JOIN alert_contacts c ON c.user=u.id AND c.email IS NOT NULL
      WHERE m.retryAt<=?2 AND p.archived=0 AND g.policy->>'email'=1 AND coalesce(g.policy->>'muteUntil','')<=?3
      AND (p.owner=u.id OR EXISTS(SELECT 1 FROM project_members WHERE project=p.id AND user=u.id))
      AND coalesce((SELECT value FROM app_settings WHERE key='notifications'),'true')='true'
      ORDER BY m.retryAt LIMIT ?4)
      RETURNING id,alert,subject,body,html,(SELECT email FROM alert_contacts WHERE user=alert_mail.user) email`,
      )
      .bind(retry, now, iso, env.SMTP_HOST ? 4 : 10)
      .all<Mail>()
    await Promise.all(mail.results.map((m) => sendMail(env, m)))
  }
}
