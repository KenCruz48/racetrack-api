import { useState } from 'react'
import { api } from '../../api/axiosClient'
import CategoryForm from './CategoryForm'
import ConfirmDialog from './ConfirmDialog'
import { STATUS_LABEL } from './format'

// RACE-67: gestión de categorías (GET/POST /categories, PATCH /categories/:id
// y PATCH /categories/:id/deactivate). La desactivación es lógica: conserva
// inscripciones y resultados, y la API no ofrece reactivación.
export default function CategoriesSection({ resource }) {
  const { data: categories, loading, error, retry, reload, setData } = resource
  const [dialog, setDialog] = useState(null)
  const [message, setMessage] = useState('')
  const [refreshFailed, setRefreshFailed] = useState(false)

  async function applied(saved, text) {
    setDialog(null)
    setData((current) => {
      const list = current || []
      return list.some((item) => item._id === saved._id)
        ? list.map((item) => (item._id === saved._id ? saved : item))
        : [...list, saved].sort((a, b) => a.name.localeCompare(b.name, 'es'))
    })
    setMessage(text)
    setRefreshFailed(false)
    const ok = await reload()
    setRefreshFailed(!ok)
  }

  async function deactivate(category) {
    const { data } = await api.patch(`/categories/${category._id}/deactivate`)
    await applied(data.data, `La categoría «${category.name}» quedó inactiva.`)
  }

  const open = (next) => { setMessage(''); setDialog(next) }

  return (
    <section className="panel admin-section" aria-labelledby="categories-title">
      <div className="section-head">
        <h2 id="categories-title" className="section-title" tabIndex={-1}>Categorías</h2>
        <button type="button" id="category-create" onClick={() => open({ type: 'create' })}>Nueva categoría</button>
      </div>
      <p className="hint">Compartidas por todas las carreras. Los corredores solo pueden elegir categorías activas.</p>

      {message && <p role="status" id="categories-status" className="success">{message}</p>}
      {loading && <p role="status">Cargando categorías…</p>}
      {error && !categories && (
        <div>
          <p role="alert">{error}</p>
          <button type="button" onClick={retry}>Reintentar categorías</button>
        </div>
      )}
      {error && categories && refreshFailed && (
        <div className="notice">
          <p role="alert">Los cambios se guardaron, pero no pudimos actualizar las categorías: {error}</p>
          <button type="button" className="ghost" onClick={retry}>Actualizar categorías</button>
        </div>
      )}
      {!loading && categories?.length === 0 && <p id="categories-empty">Todavía no hay categorías.</p>}

      {!loading && categories?.length > 0 && (
        <div className="table-scroll">
          <table id="admin-categories">
            <caption className="visually-hidden">Categorías</caption>
            <thead>
              <tr>
                <th scope="col">Nombre</th>
                <th scope="col">Descripción</th>
                <th scope="col">Estado</th>
                <th scope="col">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => (
                <tr key={category._id} data-category-id={category._id}>
                  <td>{category.name}</td>
                  <td>{category.description || <span className="hint">Sin descripción</span>}</td>
                  <td><span className={`status status-${category.status}`}>{STATUS_LABEL[category.status]}</span></td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="ghost small" onClick={() => open({ type: 'edit', category })} aria-label={`Editar ${category.name}`}>
                        Editar
                      </button>
                      {category.status === 'active' && (
                        <button type="button" className="ghost small danger-text" onClick={() => open({ type: 'deactivate', category })} aria-label={`Desactivar ${category.name}`}>
                          Desactivar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {dialog?.type === 'create' && (
        <CategoryForm onClose={() => setDialog(null)} onSaved={(saved) => applied(saved, `Categoría «${saved.name}» creada.`)} />
      )}
      {dialog?.type === 'edit' && (
        <CategoryForm category={dialog.category} onClose={() => setDialog(null)} onSaved={(saved) => applied(saved, `Categoría «${saved.name}» actualizada.`)} />
      )}
      {dialog?.type === 'deactivate' && (
        <ConfirmDialog
          id="category-deactivate-dialog"
          title="¿Desactivar esta categoría?"
          confirmLabel="Sí, desactivar"
          onClose={() => setDialog(null)}
          onConfirm={() => deactivate(dialog.category)}
        >
          <p><strong>{dialog.category.name}</strong></p>
          <p>Los corredores ya no podrán elegirla en nuevas inscripciones. Las inscripciones y los resultados existentes se conservan.
            La API actual no permite reactivarla.</p>
        </ConfirmDialog>
      )}
    </section>
  )
}
