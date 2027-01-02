import { Pause, Play } from 'lucide-react'
import { useState } from 'react'

type PilotProps = { look: number; rejections: number }

function Pilot({ look, rejections }: PilotProps) {
  return (
    <svg className="loginPilot" viewBox="0 0 520 500" fill="none" aria-hidden="true">
      <defs>
        <clipPath id="pilotVisor">
          <circle cx="250" cy="159" r="122" />
        </clipPath>
      </defs>
      <g stroke="#281c46" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
        <use href="/orbi.svg#suit" />
        <g transform="translate(5 218) rotate(36)" strokeWidth="5">
          <path d="M-19-6h-14m14 12h-14" stroke="#ffe3a4" />
          <rect x="-20" y="-13" width="23" height="26" rx="6" fill="#af9bed" />
        </g>
        <g transform="rotate(-11 255 250)">
          <g key={rejections} className={rejections ? 'pilotHead denied' : 'pilotHead'}>
            <use href="/orbi.svg#helmet" />
            <g className="pilotSignal" stroke="#7bf0cf" strokeWidth="6">
              <path d="M50 72q6-19 24-19" />
              <path d="M32 66q10-31 40-31" />
              <path d="M14 60q13-41 55-44" />
            </g>
            <g clipPath="url(#pilotVisor)">
              <g className="pilotGaze" style={{ translate: `${look}px 0` }}>
                <path className="pilotEyes" d="M208 163v10m88-10v10" strokeWidth="14" />
                <path className="pilotSquint" d="m198 160 19 9-19 8m108-17-19 9 19 8" strokeWidth="7" />
              </g>
              {[1, -1].map((side) => (
                <g key={side} transform={`translate(252 0) scale(${side} 1)`}>
                  <g className="pilotPaw" strokeWidth="5">
                    <path
                      d="M-105 270l20-84q-9-33 3-39 7-4 14 6-2-18 10-20 8-2 13 11 5-18 15-13 10 4 5 25 15-10 19 2 5 19-27 45l-12 83"
                      fill="#ffad50"
                    />
                    <g fill="#ff806d" stroke="none">
                      <ellipse cx="-75" cy="163" rx="5" ry="7" />
                      <ellipse cx="-56" cy="151" rx="6" ry="8" />
                      <ellipse cx="-36" cy="148" rx="6" ry="8" />
                      <ellipse cx="-19" cy="166" rx="5" ry="7" />
                      <path d="M-67 181q17-38 35-3 4 12-13 8-22 10-22-5" />
                    </g>
                    <path d="M-94 203l21 11-21 1m-4 6 22 10-24 2" fill="#db5833" stroke="none" />
                  </g>
                </g>
              ))}
            </g>
          </g>
          <use href="/orbi.svg#computer" />
        </g>
      </g>
    </svg>
  )
}

export function LoginScene(props: PilotProps) {
  const [paused, setPaused] = useState(false)
  return (
    <div className="loginScene" data-paused={paused}>
      <div className="loginWordmark">
        <img src="/mark.svg" alt="" width="40" height="40" />
        <span>
          Orbitail <small>Enterprise</small>
        </span>
      </div>
      <button
        type="button"
        className="loginMotion"
        aria-label={paused ? 'Play animation' : 'Pause animation'}
        onClick={() => setPaused(!paused)}
      >
        {paused ? <Play /> : <Pause />}
      </button>
      <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
        <clipPath id="orbitEdge" clipPathUnits="objectBoundingBox">
          <path d="M0 0H.94C1.04 .23 .8 .29 .922 .535S.975 .84 .926 1H0Z" />
        </clipPath>
        <clipPath id="orbitEdgePhone" clipPathUnits="objectBoundingBox">
          <path d="M0 0H1V.8C.7 1 .47 .76 .3 .92Q.14 1.04 0 .92Z" />
        </clipPath>
      </svg>
      <div className="loginBackdrop" aria-hidden="true">
        <div className="loginSpace">
          <i className="loginMeteor" />
        </div>
      </div>
      <svg className="loginRelay" viewBox="0 0 136 96" fill="none" aria-hidden="true">
        <g transform="rotate(-19 68 48)" stroke="#281c46" strokeWidth="3" strokeLinejoin="round">
          <rect x="7" y="33" width="122" height="32" rx="4" fill="#8570de" />
          <path d="M20 35v28m13-28v28m70-28v28m13-28v28M9 49h117" stroke="#cfc3ff" strokeWidth="2" />
          <rect x="44" y="27" width="48" height="47" rx="8" fill="#b39cea" />
          <rect x="48" y="27" width="38" height="40" rx="5" fill="#fff1df" />
          <circle cx="67" cy="47" r="11" fill="#5e50a5" />
          <circle cx="70" cy="44" r="4" stroke="none" fill="#85f0cd" />
          <path d="M68 29V11" />
          <circle cx="68" cy="10" r="5" fill="#ffa44e" />
          <path d="M58 74h20l6 9H52Z" fill="#ffab5b" />
        </g>
      </svg>
      <div className="loginSpace" aria-hidden="true">
        <div className="loginFlight">
          <Pilot {...props} />
        </div>
      </div>
      <p className="loginTagline">
        <span>Keep IT</span> <span>in orbit.</span>
      </p>
    </div>
  )
}
