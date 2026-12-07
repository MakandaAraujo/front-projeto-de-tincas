export function Input({ label, error, id, counter, className = '', ...rest }) {
  const inputId = id || rest.name
  const errorId = error && inputId ? `${inputId}-error` : undefined

  return (
    <div className={`field ${className}`.trim()}>
      {(label || counter) && (
        <div className="field-label-row">
          {label && <label htmlFor={inputId}>{label}</label>}
          {counter && <span className="field-counter">{counter}</span>}
        </div>
      )}
      <input
        id={inputId}
        className={error ? 'has-error' : ''}
        aria-invalid={error ? true : undefined}
        aria-describedby={errorId}
        {...rest}
      />
      {error && (
        <span id={errorId} className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

export function Select({ label, error, id, options = [], placeholder, className = '', ...rest }) {
  const inputId = id || rest.name
  const errorId = error && inputId ? `${inputId}-error` : undefined

  return (
    <div className={`field ${className}`.trim()}>
      {label && (
        <div className="field-label-row">
          <label htmlFor={inputId}>{label}</label>
        </div>
      )}
      <select
        id={inputId}
        className={error ? 'has-error' : ''}
        aria-invalid={error ? true : undefined}
        aria-describedby={errorId}
        {...rest}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error && (
        <span id={errorId} className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

export function Textarea({ label, error, id, counter, className = '', ...rest }) {
  const inputId = id || rest.name
  const errorId = error && inputId ? `${inputId}-error` : undefined

  return (
    <div className={`field ${className}`.trim()}>
      {(label || counter) && (
        <div className="field-label-row">
          {label && <label htmlFor={inputId}>{label}</label>}
          {counter && <span className="field-counter">{counter}</span>}
        </div>
      )}
      <textarea
        id={inputId}
        rows={4}
        className={error ? 'has-error' : ''}
        aria-invalid={error ? true : undefined}
        aria-describedby={errorId}
        {...rest}
      />
      {error && (
        <span id={errorId} className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}
