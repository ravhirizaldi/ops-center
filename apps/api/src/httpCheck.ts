import { checkDestination } from '@ops/shared'

// Validate each hop before fetching; one timeout covers the entire redirect chain.
export async function httpStatus(address: string) {
  const signal = AbortSignal.timeout(8000)
  let url = URL.parse(address)
  const seen = new Set<string>()
  try {
    for (let hop = 0; hop <= 5; hop++) {
      if (!url || !checkDestination(url)) return 'Invalid or blocked destination'
      url.hash = ''
      if (seen.has(url.href)) return 'Redirect loop'
      seen.add(url.href)
      const response = await fetch(url.href, { redirect: 'manual', signal, cache: 'no-store' })
      await response.body?.cancel()
      const location = response.headers.get('Location')
      if (!location || ![301, 302, 303, 307, 308].includes(response.status))
        return `HTTP ${response.status}`
      url = URL.parse(location, url)
    }
    return 'More than 5 redirects'
  } catch {
    return signal.aborted ? 'Timed out after 8 seconds' : 'Connection failed'
  }
}
