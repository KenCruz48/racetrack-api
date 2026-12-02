// RACE-65: avatar del usuario con iniciales como alternativa.
function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] || '?').slice(0, 2)
  return letters.toUpperCase()
}

export default function Avatar({ user, size = 'small', decorative = false }) {
  const label = `Avatar de ${user?.name || 'usuario'}`
  const className = `avatar avatar-${size}`

  if (user?.avatar?.url) {
    return (
      <img
        className={className}
        src={user.avatar.url}
        alt={decorative ? '' : label}
        width={size === 'large' ? 128 : 36}
        height={size === 'large' ? 128 : 36}
        referrerPolicy="no-referrer"
      />
    )
  }

  return (
    <span
      className={`${className} avatar-initials`}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
    >
      {initials(user?.name)}
    </span>
  )
}
