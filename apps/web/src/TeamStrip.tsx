import type { ReactNode } from 'react'

export function TeamStrip({
  journal = false,
  personal = false,
  title,
  caption,
  children,
}: {
  journal?: boolean
  personal?: boolean
  title: string
  caption: string
  children: ReactNode
}) {
  return (
    <section
      className={
        personal ? 'teamStrip myJournal dailyCounts' : journal ? 'teamStrip journalStrip' : 'teamStrip'
      }
    >
      <div className="crewLead">
        <svg
          viewBox="0 0 140 122"
          aria-hidden="true"
          fill="none"
          stroke="#302048"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path stroke="#d5bdff" d="M14 35v12m-6-6h12m99-27v16m-8-8h16M28 12v6m-3-3h6" />
          <g transform={journal ? 'rotate(9 70 62)' : 'rotate(-6 70 62)'}>
            <rect x="29" y="73" width="82" height="64" rx="32" fill="#fdf8ff" />
            <circle cx="70" cy="55" r="46" fill="#fff9ef" />
            <circle cx="70" cy="55" r="40" fill="#bfeafa" />
            <path
              fill="#ffac50"
              d="M35 66 38 33Q38 27 45 30L58 37Q70 34 82 37L95 30Q102 27 102 33L105 66Q102 86 70 86T35 66Z"
            />
            <path
              fill="#d65b34"
              stroke="none"
              d="M58 38l6 10 2-11 5 12 3-12 4 10 4-9M37 58l13 4-13 3m66-7-13 4 13 3"
            />
            <path
              fill="#fff1d2"
              stroke="none"
              d="M46 78Q50 66 61 68Q70 56 79 68Q90 66 94 78Q70 90 46 78"
            />
            <path strokeWidth="5" d={journal ? 'M52 59q4-6 8 0m20 0q4-6 8 0' : 'M57 54v4m29-4v4'} />
            <path d="M68 66h4l-2 2zM63 71q4 4 7-1 3 5 7 1" />
            {personal ? (
              <>
                <path fill="#bda9ff" d="M24 112q-5-23 19-27l21 19-11 25H24Z" />
                <circle cx="85" cy="103" r="30" fill="#ffbd67" />
                <circle cx="85" cy="103" r="24" fill="#fff5d9" />
                <path d="M85 86v17l13 5" strokeWidth="4" />
                <circle cx="85" cy="103" r="3" fill="#ef7555" />
                <circle cx="53" cy="105" r="11" fill="#fff" />
                <circle cx="115" cy="110" r="11" fill="#fff" />
              </>
            ) : journal ? (
              <>
                <path fill="#a491ff" d="M24 85q24-6 46 7 22-13 46-7v43H24Z" />
                <path stroke="#fff" d="M70 96v28M34 95l24 5m-24 4 16 3m34-7 20-5" />
                <path fill="#ffb33c" d="M89 108l5-14 29-33 8 7-29 33Z" />
                <circle cx="32" cy="111" r="12" fill="#fff" />
                <circle cx="110" cy="102" r="12" fill="#fff" />
              </>
            ) : (
              <>
                <rect x="14" y="46" width="20" height="30" rx="9" fill="#80eed4" />
                <rect x="106" y="46" width="20" height="30" rx="9" fill="#80eed4" />
                <path d="M116 72q0 15-30 9" strokeWidth="5" />
                <rect x="76" y="75" width="16" height="10" rx="5" fill="#6950bb" />
                <path d="M43 123 33 97h76l-8 26" fill="#7660bd" />
                <circle cx="71" cy="111" r="5" fill="#8dffdc" />
              </>
            )}
          </g>
        </svg>
        <div>
          <strong>{title}</strong>
          <span>{caption}</span>
        </div>
      </div>
      <div className="crewStats">{children}</div>
    </section>
  )
}
