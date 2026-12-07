/**
 * columns: [{ key, header, render?(row), align?, mono?, nowrap?, width?, className?, headerClassName? }]
 */
export default function Table({ columns, rows, rowKey = 'id', empty = 'Nenhum registro encontrado.' }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            {columns.map((c) => {
              const thClass = [c.align === 'right' ? 'col-right' : '', c.headerClassName || '']
                .filter(Boolean)
                .join(' ')
              return (
                <th key={c.key} className={thClass || undefined} style={c.width ? { width: c.width } : undefined}>
                  {c.header}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="table-empty">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={row[rowKey]}>
                {columns.map((c) => {
                  const tdClass = [
                    c.mono ? 'col-mono' : '',
                    c.align === 'right' ? 'col-right' : '',
                    c.nowrap ? 'col-nowrap' : '',
                    c.className || '',
                  ]
                    .filter(Boolean)
                    .join(' ')
                  return (
                    <td key={c.key} className={tdClass || undefined}>
                      {c.render ? c.render(row) : row[c.key]}
                    </td>
                  )
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}
