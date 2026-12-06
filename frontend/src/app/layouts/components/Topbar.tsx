import { PaletaBusqueda } from '@features/busqueda'
import { Link } from 'react-router-dom'
import { InsigniaDemo } from '@app/demo/InsigniaDemo'
import { ROUTES } from '@app/routes/paths'
import { useAuth } from '@features/auth'
import { PanelNotificaciones } from '@features/notificaciones'
import { IconSalir } from '@shared/components/icons'
import { Avatar } from '@shared/components/ui'
import { nombreLegible } from '@shared/lib/format'

export function Topbar() {
  const { usuario, logout } = useAuth()

  return (
    <header className="no-imprimir vidrio relative z-30 mx-3 mt-3 flex h-[60px] flex-none items-center gap-3 rounded-[20px] border border-[var(--rvr-glass-borde)] px-3 sm:mx-4 sm:gap-4 sm:px-4 md:ml-3">
      <PaletaBusqueda />
      <div className="ml-auto flex items-center gap-2.5 sm:gap-3.5">
        <InsigniaDemo className="hidden sm:inline-flex" />
        <PanelNotificaciones />

        <div className="hidden h-[26px] w-px bg-border-base sm:block" />

        <Link
          to={ROUTES.perfil}
          title="Mi perfil"
          className="flex items-center gap-[9px] rounded-[10px] px-1 py-0.5 transition-colors hover:bg-surface-muted"
        >
          <Avatar nombre={usuario?.nombre ?? 'RvR'} />
          <div className="hidden lg:block">
            <div className="text-[13px] leading-tight font-semibold text-fg">
              {usuario?.nombre ?? nombreLegible(usuario?.nombreUsuario)}
            </div>
            <div className="text-[12px] text-fg-subtle">
              Rol: {usuario?.rol.nombre ?? '—'}
            </div>
          </div>
        </Link>

        <button
          type="button"
          onClick={() => void logout()}
          aria-label="Cerrar sesión"
          title="Cerrar sesión"
          className="flex size-[34px] flex-none cursor-pointer items-center justify-center rounded-[10px] border border-border-base text-fg-muted transition-[background-color,color,transform] duration-150 hover:-translate-y-px hover:bg-surface-muted hover:text-danger-fg"
        >
          <IconSalir />
        </button>
      </div>
    </header>
  )
}
