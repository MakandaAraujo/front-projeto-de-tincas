export default function BarChart({ items, empty = 'sem dados.' }) {
  const max = Math.max(0, ...items.map((i) => i.value))
  const total = items.reduce((soma, i) => soma + i.value, 0)

  if (items.length === 0 || max === 0) return <p className="muted">{empty}</p>

  return (
    <div className="bar-chart">
      {items.map((i) => {
        const pct = total > 0 ? Math.round((i.value / total) * 100) : 0
        return (
          <div className="bar-row" key={i.key}>
            <span className="bar-label" title={i.label}>
              {i.label}
            </span>
            <div className="bar-track" aria-hidden="true">
              <div
                className={`bar-fill ${i.tone ? `tone-${i.tone}` : ''}`}
                style={{ width: `${(i.value / max) * 100}%` }}
              />
            </div>
            <span className="bar-value">{i.value}</span>
            <span className="bar-pct">{pct}%</span>
          </div>
        )
      })}
    </div>
  )
}
