import { useState } from 'react'

const boton = 'size-9 shrink-0 cursor-pointer rounded-lg text-lg font-semibold text-fg-muted hover:bg-surface-muted disabled:cursor-default disabled:opacity-40'

export function CantidadServicio({ nombre, valor, cambiar }: { nombre: string; valor: number; cambiar: (n: number) => void }) {
  const [borrador, setBorrador] = useState<string | null>(null)

  function confirmar() {
    if (borrador) {
      const cantidad = Math.max(1, Math.min(50, Number(borrador)))
      if (cantidad !== valor) cambiar(cantidad)
    }
    setBorrador(null)
  }

  return (
    <div role="group" aria-label={`Unidades de ${nombre}`} className="inline-flex shrink-0 items-center rounded-xl border border-border-base bg-surface-raised p-0.5">
      <button type="button" aria-label={`Restar una unidad de ${nombre}`} className={boton} disabled={valor <= 1} onClick={() => cambiar(valor - 1)}>−</button>
      <input type="text" inputMode="numeric" pattern="[0-9]*" aria-label={`Cantidad de ${nombre}`} title="Escribe de 1 a 50 unidades"
        className="h-9 w-12 rounded-lg border border-border-base bg-surface text-center font-semibold tabular-nums text-fg focus:border-primary focus:outline-primary"
        value={borrador ?? String(valor)} onFocus={e => e.currentTarget.select()}
        onChange={e => {
          const texto = e.currentTarget.value
          if (!/^\d*$/.test(texto)) return
          setBorrador(texto)
          const cantidad = Number(texto)
          if (cantidad >= 1 && cantidad <= 50 && cantidad !== valor) cambiar(cantidad)
        }}
        onBlur={confirmar} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      <button type="button" aria-label={`Sumar una unidad de ${nombre}`} className={boton} disabled={valor >= 50} onClick={() => cambiar(valor + 1)}>+</button>
    </div>
  )
}
