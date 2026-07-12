export function HistorySkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="skel" role="status" aria-busy="true" aria-label="Loading history">
      {Array.from({ length: rows }).map((_, i) => (
        <div className="skel-row" key={i} aria-hidden="true">
          <span className="skel-gutter" />
          <span className="skel-line" style={{ width: `${45 + ((i * 13) % 40)}%` }} />
        </div>
      ))}
    </div>
  )
}
