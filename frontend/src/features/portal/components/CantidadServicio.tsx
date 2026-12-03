import { useState } from 'react'

export function CantidadServicio({ nombre, valor, cambiar }: { nombre: string; valor: number; cambiar: (n: number) => void }) {
  const [borrador, setBorrador] = useState<string | null>(null)
  return <input type="number" min={1} max={50} step={1} inputMode="numeric" aria-label={`Cantidad de ${nombre}`}
    className="h-9 w-16 rounded-lg border border-border-base bg-surface text-center font-semibold text-fg"
    value={borrador ?? valor} onFocus={e => e.target.select()}
    onChange={e => {
      setBorrador(e.target.value)
      const n = e.target.valueAsNumber
      if (Number.isInteger(n) && n >= 1 && n <= 50) cambiar(n)
    }}
    onBlur={() => {
      if (borrador && Number.isFinite(Number(borrador))) cambiar(Math.max(1, Math.min(50, Math.round(Number(borrador)))))
      setBorrador(null)
    }} />
}
