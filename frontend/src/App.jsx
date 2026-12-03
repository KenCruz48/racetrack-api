import { Link, Route, Routes } from 'react-router-dom'
import Navbar from './components/Navbar'
import ProtectedRoute from './components/ProtectedRoute'
import RouteFocus, { CONTENT_ID, SkipLink } from './components/RouteFocus'
import { PROTECTED_ROUTES } from './routes/access'
import Events from './pages/Events'
import Login from './pages/Login'
import Register from './pages/Register'
import Dashboard from './pages/Dashboard'
import Ranking from './pages/Ranking'
import Profile from './pages/Profile'
import AdminDashboard from './pages/AdminDashboard'

export default function App() {
  return (
    <>
      <SkipLink />
      <RouteFocus />
      <Navbar />

      <main id={CONTENT_ID} className="shell content" tabIndex={-1}>
        <Routes>
          <Route index element={<Events />} />

          <Route path="ingresar" element={<Login />} />

          <Route path="registro" element={<Register />} />

          <Route
            path="clasificacion/:id"
            element={<Ranking />}
          />

          {/* RACE-66: rutas protegidas por sesion y por rol. */}
          <Route element={<ProtectedRoute roles={PROTECTED_ROUTES['/mi-cuenta']} />}>
            <Route
              path="mi-cuenta"
              element={<Dashboard />}
            />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route
              path="mi-perfil"
              element={<Profile />}
            />
          </Route>

          <Route element={<ProtectedRoute roles={PROTECTED_ROUTES['/organizacion']} />}>
            <Route
              path="organizacion"
              element={<AdminDashboard />}
            />
          </Route>

          <Route
            path="*"
            element={
              <>
                <h1>Página no encontrada</h1>
                <Link to="/">Volver a carreras</Link>
              </>
            }
          />
        </Routes>
      </main>
    </>
  )
}
