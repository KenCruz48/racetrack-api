import { useCallback, useState } from 'react'
import { api } from '../../api/axiosClient'
import { useAuth } from '../../store/useAuth'
import Avatar from '../Avatar'
import UserForm from './UserForm'
import { ROLE_LABEL } from './roles'
import { useResource } from './useResource'

export const USERS_PAGE_SIZE = 20

// RACE-68: administración de usuarios y roles (GET /users, PATCH /users/:id).
// La búsqueda, el filtro y la paginación se resuelven en el servidor. Ocultar
// esta sección es solo experiencia de usuario: el backend exige el rol
// organizador vigente en cada petición.
export default function UsersSection() {
  const { user: current, syncUser } = useAuth()
  const [page, setPage] = useState(1)
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const [editing, setEditing] = useState(null)
  const [message, setMessage] = useState('')
  const [refreshFailed, setRefreshFailed] = useState(false)

  const key = `${page}|${search}|${role}`
  const load = useCallback((signal) => {
    const params = new URLSearchParams({ limit: String(USERS_PAGE_SIZE), page: String(page) })
    if (search) params.set('search', search)
    if (role) params.set('role', role)
    return api.get(`/users?${params}`, { signal }).then(({ data }) => ({ ...data.data, key }))
  }, [page, search, role, key])
  const { data, setData, error, loading, reload, retry } = useResource(load)

  const stale = !data || data.key !== key
  const users = data?.users || []
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1

  function applySearch(event) {
    event.preventDefault()
    setMessage('')
    setPage(1)
    setSearch(draft.trim())
  }

  async function saved(updated, text) {
    setEditing(null)
    setData((list) => (list ? { ...list, users: list.users.map((item) => (item.id === updated.id ? updated : item)) } : list))
    if (updated.id === current.id) syncUser(updated)
    setMessage(`${text || 'Usuario actualizado.'} ${updated.name}: ${ROLE_LABEL[updated.role]}.`)
    setRefreshFailed(false)
    const ok = await reload()
    setRefreshFailed(!ok)
  }

  return (
    <section className="panel admin-section" aria-labelledby="users-title" id="users">
      <div className="section-head">
        <h2 id="users-title" className="section-title" tabIndex={-1}>Usuarios y roles</h2>
      </div>
      <p className="hint">
        Cambiar el rol modifica los permisos de la persona desde su próxima solicitud. Un organizador no puede cambiar su propio rol.
      </p>

      <form className="toolbar" role="search" aria-label="Buscar usuarios" onSubmit={applySearch}>
        <div className="field">
          <label htmlFor="user-search">Buscar por nombre o correo</label>
          <input id="user-search" type="search" value={draft} maxLength={100} onChange={(change) => setDraft(change.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="user-role-filter">Rol</label>
          <select id="user-role-filter" value={role} onChange={(change) => { setMessage(''); setPage(1); setRole(change.target.value) }}>
            <option value="">Todos</option>
            <option value="corredor">Corredores</option>
            <option value="organizador">Organizadores</option>
          </select>
        </div>
        <button type="submit" id="user-search-submit" className="ghost">Buscar</button>
      </form>

      {message && <p role="status" id="users-status" className="success">{message}</p>}
      {(loading || (stale && !error)) && <p role="status" id="users-loading">Cargando usuarios…</p>}

      {error && stale && (
        <div>
          <p role="alert">{error}</p>
          <button type="button" id="users-retry" onClick={retry}>Reintentar usuarios</button>
        </div>
      )}
      {error && !stale && refreshFailed && (
        <div className="notice">
          <p role="alert">Los cambios se guardaron, pero no pudimos actualizar el listado de usuarios: {error}</p>
          <button type="button" className="ghost" onClick={retry}>Actualizar usuarios</button>
        </div>
      )}

      {!stale && users.length === 0 && (
        <p id="users-empty">{search || role ? 'Ningún usuario coincide con la búsqueda.' : 'Todavía no hay usuarios registrados.'}</p>
      )}

      {!stale && users.length > 0 && (
        <>
          <p className="hint" aria-live="polite" id="users-count">{data.total} {data.total === 1 ? 'usuario' : 'usuarios'}</p>
          <div className="table-scroll">
            <table id="admin-users">
              <caption className="visually-hidden">Usuarios de RaceTrack</caption>
              <thead>
                <tr>
                  <th scope="col">Usuario</th>
                  <th scope="col">Correo</th>
                  <th scope="col">Rol</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {users.map((item) => (
                  <tr key={item.id} data-user-id={item.id}>
                    <td>
                      <span className="user-cell">
                        <Avatar user={item} decorative />
                        <span>{item.name}{item.id === current.id && <span className="cell-meta">Tu cuenta</span>}</span>
                      </span>
                    </td>
                    <td className="email-cell">{item.email}</td>
                    <td><span className={`status role-${item.role}`}>{ROLE_LABEL[item.role]}</span></td>
                    <td>{item.active ? 'Activa' : <span className="status status-inactive">Inactiva</span>}</td>
                    <td>
                      {item.active ? (
                        <button type="button" className="ghost small" onClick={() => { setMessage(''); setEditing(item) }} aria-label={`Editar usuario ${item.name}`}>
                          Editar
                        </button>
                      ) : (
                        <span className="hint">No editable</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {data && pages > 1 && (
        <nav className="actions pagination" aria-label="Páginas de usuarios">
          <button type="button" className="ghost" id="users-prev" disabled={page === 1 || stale} onClick={() => setPage(page - 1)}>Anterior</button>
          <span>Página {page} de {pages}</span>
          <button type="button" className="ghost" id="users-next" disabled={page >= pages || stale} onClick={() => setPage(page + 1)}>Siguiente</button>
        </nav>
      )}

      {editing && (
        <UserForm
          target={editing}
          isSelf={editing.id === current.id}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
    </section>
  )
}
