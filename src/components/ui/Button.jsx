export default function Button({ variant = 'primary', size, loading, disabled, className = '', children, ...rest }) {
  const classes = ['btn', `btn-${variant}`, size ? `btn-${size}` : '', className].filter(Boolean).join(' ')

  return (
    <button className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? 'Aguarde...' : children}
    </button>
  )
}
