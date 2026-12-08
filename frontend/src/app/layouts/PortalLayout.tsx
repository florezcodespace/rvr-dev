import { useRef, useState } from 'react'
import { useClickAfuera } from '@shared/hooks/useClickAfuera'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@features/auth'
import { PanelNotificaciones } from '@features/notificaciones'
import { InsigniaDemo } from '@app/demo/InsigniaDemo'
import { ROUTES } from '@app/routes/paths'
import { IconoMarca } from '@shared/components/marca/IconoMarca'
import { useCarrito } from '@shared/hooks/useCarrito'
import { cn } from '@shared/lib/cn'

const ENLACES = [
  { to: ROUTES.portal, label: 'Inicio', fin: true },
  { to: ROUTES.portalCatalogo, label: 'Catálogo' },
  { to: ROUTES.portalCotizaciones, label: 'Cotizaciones' },
  { to: ROUTES.portalOrdenes, label: 'Órdenes' },
]

/**
 * Portal del cliente: navegación superior adaptable,
 * el carrito de servicios por solicitar y los avisos de RvR.
 */
export function PortalLayout() {
  const { key } = useLocation()
  return (
    <div className="flex min-h-dvh flex-col text-fg">
      <BarraPortal key={key} />
      <main className="w-full min-w-0 flex-1 px-4 py-5 sm:px-6 lg:py-7 xl:px-9">
        <Outlet />
      </main>
    </div>
  )
}

function BarraPortal() {
  const { logout } = useAuth()
  const { unidades } = useCarrito()
  const [abierto, setAbierto] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  const botonMenu = useRef<HTMLButtonElement>(null)
  useClickAfuera(menu, () => setAbierto(false), abierto)
  const enlaces = ENLACES.map((e) => (
    <NavLink key={e.to} to={e.to} end={e.fin} onClick={() => setAbierto(false)} className={({ isActive }) =>
      cn('inline-flex min-h-11 items-center whitespace-nowrap rounded-xl px-3.5 text-sm font-semibold transition-colors',
        isActive ? 'bg-primary-soft text-primary-on-soft' : 'text-fg-muted hover:bg-primary-soft hover:text-fg')
    }>{e.label}</NavLink>
  ))
  return (
    <header className="no-imprimir sticky top-0 z-40 px-2 pt-2 sm:px-5 sm:pt-4" onKeyDown={(e) => {
      if (abierto && e.key === 'Escape') { setAbierto(false); botonMenu.current?.focus() }
    }}>
      <div className="nav-cristal relative mx-auto flex h-16 max-w-[1350px] items-center justify-between gap-1 rounded-[22px] border px-2 sm:gap-4 sm:px-4">
        <Link to={ROUTES.portal} aria-label="Inicio del portal RvR" className="flex items-center gap-2.5 rounded-[14px]">
          <IconoMarca tamano={38} radio="28%" alt="" />
          <span className="hidden leading-tight sm:block">
            <span className="block text-[15px] font-bold tracking-[-0.3px]">RvR Tecnologías</span>
            <span className="block text-xs font-medium text-fg-subtle">Soluciones a su alcance</span>
          </span>
        </Link>
        <nav aria-label="Portal del cliente" className="hidden items-center gap-0.5 lg:flex">{enlaces}</nav>
        <div className="flex items-center gap-1 whitespace-nowrap text-[13.5px] font-semibold sm:gap-2">
          <PanelNotificaciones textual />
          <div ref={menu}>
            <button ref={botonMenu} type="button" aria-expanded={abierto} aria-controls="menu-portal" onClick={() => setAbierto(!abierto)}
              className="inline-flex h-11 cursor-pointer items-center rounded-xl px-2 text-fg-muted hover:bg-primary-soft aria-expanded:bg-primary-soft sm:px-3">
              <span className="lg:hidden">Menú</span><span className="hidden lg:inline">Mi cuenta</span>
            </button>
            <nav id="menu-portal" aria-label="Más opciones del portal" className={cn('vidrio-denso absolute inset-x-0 top-full mt-2 gap-1 rounded-[20px] border border-border-base p-2 shadow-lg sm:right-4 sm:left-auto sm:w-60', abierto ? 'grid' : 'hidden')}>
              <div className="grid border-b border-border-base pb-1 lg:hidden">{enlaces}</div>
              <NavLink to={ROUTES.portalPerfil} className="rounded-xl px-3.5 py-3 hover:bg-primary-soft aria-[current=page]:bg-primary-soft">Mi perfil</NavLink>
              <NavLink to={ROUTES.portalPresentacion} className="rounded-xl px-3.5 py-3 hover:bg-primary-soft aria-[current=page]:bg-primary-soft">Conoce RvR</NavLink>
              <div className="flex items-center justify-between border-t border-border-base pt-1">
                <button onClick={() => void logout()} className="cursor-pointer rounded-xl px-3.5 py-3 text-fg-muted hover:bg-surface-muted">Cerrar sesión</button>
                <InsigniaDemo />
              </div>
            </nav>
          </div>
          <Link to={ROUTES.portalSolicitar} className="pintura-boton boton-liquido inline-flex h-11 items-center gap-1 rounded-[14px] px-2.5 text-on-primary sm:px-4">
            Mi cotización{unidades > 0 && <span className="rounded-full bg-white/20 px-1.5 text-xs tabular-nums">{unidades}</span>}
          </Link>
        </div>
      </div>
    </header>
  )
}
