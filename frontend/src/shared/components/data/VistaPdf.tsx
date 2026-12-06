import { useEffect, useRef, useState } from 'react'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export default function VistaPdf({ url, nombre }: { url: string; nombre: string }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [pagina, setPagina] = useState(1)
  const [error, setError] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let vigente = true
    const carga = getDocument({ url })
    carga.promise.then(pdf => { if (vigente) setDoc(pdf) }).catch(() => { if (vigente) setError(true) })
    return () => { vigente = false; void carga.destroy() }
  }, [url])
  useEffect(() => {
    if (!doc) return
    let vigente = true
    let dibujo: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | undefined
    doc.getPage(pagina).then(async hoja => {
      if (!vigente || !canvas.current) return
      const base = hoja.getViewport({ scale: 1 })
      const viewport = hoja.getViewport({ scale: Math.min(1500 / base.width, 2200 / base.height) })
      canvas.current.width = Math.ceil(viewport.width)
      canvas.current.height = Math.ceil(viewport.height)
      dibujo = hoja.render({ canvas: canvas.current, viewport })
      await dibujo.promise
    }).catch(() => { if (vigente) setError(true) })
    return () => { vigente = false; dibujo?.cancel() }
  }, [doc, pagina])
  if (error) return <p role="alert">No se pudo mostrar este PDF. Revisa el archivo original.</p>
  return <div className="w-full min-w-0">
    {!doc && <p role="status">Cargando PDF…</p>}
    {doc && doc.numPages > 1 && <div className="flex items-center justify-center gap-4 py-2">
      <button disabled={pagina === 1} onClick={() => setPagina(p => p - 1)}>Anterior</button>
      <span>{pagina} / {doc.numPages}</span>
      <button disabled={pagina === doc.numPages} onClick={() => setPagina(p => p + 1)}>Siguiente</button>
    </div>}
    <canvas ref={canvas} aria-label={`${nombre}, página ${pagina}`} className="mx-auto h-auto max-w-full bg-white" />
  </div>
}
