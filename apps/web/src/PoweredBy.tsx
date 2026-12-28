import './poweredBy.css'

export function PoweredBy({ compact = false }: { compact?: boolean }) {
  return (
    <span className="poweredBy">
      {!compact && 'Powered by'}
      <img src="/mark.svg" width="22" height="22" alt="" />
      {!compact && <strong>Orbitail</strong>}
    </span>
  )
}
