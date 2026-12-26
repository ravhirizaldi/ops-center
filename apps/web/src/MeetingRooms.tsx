import { Button } from 'antd'
import { ExternalLink, X } from 'lucide-react'
import { meetingProvider } from '@ops/shared'
import './meeting.css'

const logos = {
  'Google Meet': (
    <>
      <path fill="#00832d" d="M20 12 24 9v14l-4-3z" />
      <path fill="#00ac47" d="m24 9 6-4q1-.7 1 1v20q0 1.7-1 1l-6-4z" />
      <path fill="#ea4335" d="M8 4h12v6H8z" />
      <path fill="#ffba00" d="M2 10 8 4v6z" />
      <path fill="#4285f4" d="M2 10h6v12H2z" />
      <path fill="#0066da" d="M2 22h6v6H5a3 3 0 0 1-3-3z" />
      <path fill="#00ac47" d="M8 22h10v-4l6 5v2a3 3 0 0 1-3 3H8z" />
      <path fill="#00832d" d="M18 4h3a3 3 0 0 1 3 3v2l-6 5z" />
      <path fill="#00832d" d="M18 14 24 9v14l-6-5z" />
    </>
  ),
  Zoom: (
    <>
      <circle cx="16" cy="16" r="15" fill="#2d8cff" />
      <path fill="white" d="M6 11h10a4 4 0 0 1 4 4v6H10a4 4 0 0 1-4-4zm15 3 5-3.5v11L21 18z" />
    </>
  ),
  'Microsoft Teams': (
    <>
      <circle cx="26" cy="8" r="3.5" fill="#5059c9" />
      <path fill="#5059c9" d="M19 13h12v8a6 6 0 0 1-12 0z" />
      <circle cx="17" cy="6.5" r="4.5" fill="#7b83eb" />
      <path fill="#7b83eb" d="M10 13h14v10a7 7 0 0 1-14 0z" />
      <rect x="1" y="9" width="16" height="16" rx="2" fill="#4b53bc" />
      <path fill="white" d="M5 12h8v2h-3v8H8v-8H5z" />
    </>
  ),
  Webex: (
    <g fill="none" strokeWidth="5" strokeLinecap="round">
      <path stroke="#00bceb" d="M25 25C12 34-4 13 8 7s10 16 19 15" />
      <path stroke="#00c991" d="M7 7c13-9 29 12 17 18S14 9 5 10" />
    </g>
  ),
}

export function MeetingRooms({
  value = [],
  onChange,
}: {
  value?: string[]
  onChange?: (links: string[]) => void
}) {
  if (!value.length) return null
  return (
    <section className="wide meetingRooms" aria-label="Online meeting" aria-live="polite">
      <strong>Online meeting</strong>
      {value.map((href) => {
        const provider = meetingProvider(href)
        if (!provider) return null
        return (
          <div key={href}>
            <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden>
              {logos[provider]}
            </svg>
            <span>{provider}</span>
            <Button
              type="primary"
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Join ${provider}`}
              icon={<ExternalLink />}
            >
              Join
            </Button>
            {onChange && (
              <Button
                type="text"
                icon={<X />}
                aria-label={`Remove ${provider} link`}
                onClick={() => onChange(value.filter((link) => link !== href))}
              />
            )}
          </div>
        )
      })}
    </section>
  )
}
