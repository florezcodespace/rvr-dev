export function descargar(nombre: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre
  document.body.appendChild(enlace)
  enlace.click()
  document.body.removeChild(enlace)
  // Se libera en el siguiente cuadro: revocar antes cancela la descarga en Safari.
  requestAnimationFrame(() => URL.revokeObjectURL(url))
}

/** Anchos de Helvetica (AFM, 1/1000 em) para los caracteres 32–126. */
const ANCHO_HELV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584]
const ANCHO_HELV_B = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584]

const WIN_ANSI: Record<string, number> = {
  '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99,
}

/** Texto → bytes WinAnsi (latin-1 + comillas y guiones tipográficos). */
function aWinAnsi(s: string): string {
  let salida = ''
  for (const ch of s) {
    const c = ch.codePointAt(0)!
    if (WIN_ANSI[ch] !== undefined) salida += String.fromCharCode(WIN_ANSI[ch]!)
    else if (c < 256) salida += ch
    else if (ch === '✓') salida += 'Si'
    else if (ch === '·') salida += String.fromCharCode(0xb7)
    else salida += '?'
  }
  return salida
}

export function anchoTexto(s: string, tam: number, negrilla = false): number {
  const tabla = negrilla ? ANCHO_HELV_B : ANCHO_HELV
  let total = 0
  for (const ch of s.normalize('NFD').replace(/[̀-ͯ]/g, '')) {
    const c = ch.charCodeAt(0)
    total += c >= 32 && c <= 126 ? tabla[c - 32]! : 556
  }
  return (total * tam) / 1000
}

export const escPdf = (s: string) => aWinAnsi(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')

export function crearPdf(titulo: string, ancho: number, alto: number, paginas: string[][], imagen: {
  datos: string
  ancho: number
  alto: number
}): Blob {
  const objetos: string[] = []
  const agregar = (contenido: string) => {
    objetos.push(contenido)
    return objetos.length
  }
  const catalogo = agregar('')
  const raiz = agregar('')
  const f1 = agregar('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  const f2 = agregar('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
  const jpeg = atob(imagen.datos.split(',')[1]!)
  const marca = agregar(`<< /Type /XObject /Subtype /Image /Width ${imagen.ancho} /Height ${imagen.alto} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n${jpeg}\nendstream`)
  const kids: number[] = []
  for (const p of paginas) {
    const flujo = p.join('\n')
    const contenido = agregar(`<< /Length ${flujo.length} >>\nstream\n${flujo}\nendstream`)
    kids.push(agregar(`<< /Type /Page /Parent ${raiz} 0 R /MediaBox [0 0 ${ancho} ${alto}] /Resources << /XObject << /Marca ${marca} 0 R >> /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${contenido} 0 R >>`))
  }
  objetos[catalogo - 1] = `<< /Type /Catalog /Pages ${raiz} 0 R >>`
  objetos[raiz - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`
  const info = agregar(`<< /Title (${escPdf(titulo)}) /Producer (Portal RvR Tecnologias) >>`)

  let salida = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'
  const offsets: number[] = []
  objetos.forEach((o, i) => {
    offsets.push(salida.length)
    salida += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = salida.length
  salida += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`
  for (const o of offsets) salida += `${String(o).padStart(10, '0')} 00000 n \n`
  salida += `trailer\n<< /Size ${objetos.length + 1} /Root ${catalogo} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF`

  const bytes = new Uint8Array(salida.length)
  for (let i = 0; i < salida.length; i++) bytes[i] = salida.charCodeAt(i) & 0xff
  return new Blob([bytes], { type: 'application/pdf' })
}
