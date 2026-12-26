import { z } from 'zod'

export function meetingProvider(href: string) {
  if (!/^https:\/\/[^\s\\]+$/i.test(href) || !URL.canParse(href)) return
  const url = new URL(href)
  if (url.username || url.password || url.port) return
  const { hostname: host, pathname: path } = url
  if (host === 'meet.google.com' && /^\/(?:[a-z]{3}-[a-z]{4}-[a-z]{3}|lookup\/[\w-]+)\/?$/i.test(path))
    return 'Google Meet'
  if (
    /(^|\.)zoom\.(us|com)$/.test(host) &&
    /^\/(?:(?:j|s|w|my|join|wc\/join)\/[^/]+|wc\/\d+\/join)\/?$/i.test(path)
  )
    return 'Zoom'
  if (
    ['teams.microsoft.com', 'teams.live.com', 'teams.cloud.microsoft'].includes(host) &&
    /^\/(?:l\/meetup-join|meet|join)\/[^/]+/i.test(path)
  )
    return 'Microsoft Teams'
  if (
    /(^|\.)webex\.com$/.test(host) &&
    (/^\/(?:meet|join)\/[^/]+/i.test(path) || (/\/j\.php$/i.test(path) && url.searchParams.has('MTID')))
  )
    return 'Webex'
}

export function splitMeeting(description = '', location = '', existing: string[] = []) {
  const rooms = new Set<string>()
  function addRoom(href: string) {
    const provider = meetingProvider(href)
    if (!provider) return false
    // Zoom's note-taking shortcut is another link to the same room.
    if (provider === 'Zoom')
      href = href.replace(/([?&])mynotes=on(&|$)/i, (_, separator, more) => (more ? separator : ''))
    rooms.add(href)
    return true
  }
  existing.forEach(addRoom)
  function clean(text: string) {
    let changed = false
    // Match Markdown destinations before bare URLs so a link's display text cannot redirect Join.
    const result = text.replace(
      /\[([^\]\n[]*)\]\((https?:\/\/[^\s)]+)\)|<?\bhttps?:\/\/[^\s<>"()[\]\\]+>?/gi,
      (match: string, label?: string, destination?: string) => {
        const target = destination ?? match.replace(/^<|>$/g, '').replace(/[.,;:!?]+$/, '')
        const href = target.replace(/^http:/i, 'https:').replaceAll('&amp;', '&')
        if (!addRoom(href)) return match
        changed = true
        if (destination) return label && !/^https?:\/\//i.test(label) ? label : ''
        return match.match(/[.,;:!?]+$/)?.[0] ?? ''
      },
    )
    if (!changed) return text
    const rich = result.startsWith('!md\n')
    const content = (rich ? result.slice(4) : result)
      .replace(
        /^[ \t]*(?:join zoom meeting|join and take notes|bergabung (?:ke |dengan |dalam )?rapat zoom|bergabung dan (?:buat|catat|membuat) catatan)[ \t]*:?[ \t]*\\?$/gim,
        '',
      )
      .replace(/\([ \t]*\)/g, '')
      .replace(/^[ \t]*(?:[-*]|[.,;:!?])[ \t]*$/gm, '')
      .replace(/(\S) {2,}(?=\S)/g, '$1 ')
      .replace(/[ \t]+([.,;:!?])/g, '$1')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
    return rich && content ? '!md\n' + content : content
  }
  return { description: clean(description), location: clean(location), meetingLinks: [...rooms] }
}
const months = [
  'jan january januari',
  'feb february februari',
  'mar march maret',
  'apr april',
  'may mei',
  'jun june juni',
  'jul july juli',
  'aug august agu agt ags agustus',
  'sep sept september',
  'oct october okt oktober',
  'nov november',
  'dec december des desember',
]
const zones = new Map([
  ['jakarta', 'Asia/Jakarta'],
  ['wib', 'Asia/Jakarta'],
  ['waktu indonesia barat', 'Asia/Jakarta'],
  ['makassar', 'Asia/Makassar'],
  ['bali', 'Asia/Makassar'],
  ['wita', 'Asia/Makassar'],
  ['waktu indonesia tengah', 'Asia/Makassar'],
  ['jayapura', 'Asia/Jayapura'],
  ['wit', 'Asia/Jayapura'],
  ['waktu indonesia timur', 'Asia/Jayapura'],
  ['utc', 'UTC'],
  ['gmt', 'UTC'],
  ['singapore', 'Asia/Singapore'],
  ['singapura', 'Asia/Singapore'],
])

// Only the editor uses these hints. Saving an edited event must respect the pickers.
export function zoomInvitation(text: string) {
  const lines = text.split(/\r?\n|<br\s*\/?>/i).map((line) => line.trim().replace(/\\$/, '').trim())
  const topic = lines
    .find((line) => /^(topic|topik)\s*:/i.test(line))
    ?.replace(/^[^:]+:/, '')
    .trim()
  const times = lines.filter((line) => /^(time|waktu)\s*:/i.test(line))
  if (times.length !== 1) return { topic }
  const match = times[0].match(
    /^(?:time|waktu)\s*:\s*(?:([a-z]+)\.?\s+(\d{1,2})|(\d{1,2})\s+([a-z]+)\.?),?\s+(\d{4}),?\s+(?:pukul\s+)?(\d{1,2})[:.]([0-5]\d)\s*(am|pm)?\s*(.*)$/i,
  )
  if (!match) return { topic }
  const [, monthFirst, dayLast, dayFirst, monthLast, year, hour, minute, period, zone] = match
  const month =
    months.findIndex((m) => m.split(' ').includes((monthFirst || monthLast).toLowerCase())) + 1
  const date = `${year}-${String(month).padStart(2, '0')}-${(dayFirst || dayLast).padStart(2, '0')}`
  const h = Number(hour)
  if (!z.iso.date().safeParse(date).success || (period ? h < 1 || h > 12 : h > 23)) return { topic }
  const hours = period ? (h % 12) + (period.toLowerCase() === 'pm' ? 12 : 0) : h
  const timezone = zones.get(zone.toLowerCase())
  if (zone && !timezone) return { topic }
  return { topic, start: `${date}T${String(hours).padStart(2, '0')}:${minute}`, timezone }
}
