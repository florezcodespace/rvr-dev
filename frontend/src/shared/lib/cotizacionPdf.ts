import { anchoTexto, crearPdf, descargar, escPdf } from './pdfBase'
import cabecera from './rvr-cabecera-cotizacion.jpg?inline'

interface CotizacionPdf {
  titulo: string
  numero?: string
  fecha: string
  cliente: string
  documento?: string
  telefono?: string
  direccion?: string
  items: { nombre: string; comentario?: string; cantidad: number; precioUnitario: number; subtotal: number }[]
  total: number
  datos: { etiqueta: string; valor: string }[]
}

const ANCHO = 595
const ALTO = 842
const IZQUIERDA = 60
const DERECHA = 537
const AZUL = '0.034 0.107 0.189'
const TINTA = '0.09 0.12 0.15'
const CLARO = '0.76 0.90 0.98'
const dinero = (valor: number) => '$ ' + valor.toLocaleString('es-CO', { maximumFractionDigits: 2 })

function lineasDe(valor: string, ancho: number, tam: number) {
  return valor.split(/\r?\n/).flatMap(parrafo => {
    const lineas: string[] = []
    let linea = ''
    for (const caracter of parrafo) {
      if (linea && anchoTexto(linea + caracter, tam) > ancho) {
        const corte = linea.lastIndexOf(' ')
        lineas.push(corte > 0 ? linea.slice(0, corte) : linea)
        linea = corte > 0 ? linea.slice(corte + 1) : ''
      }
      if (linea || caracter !== ' ') linea += caracter
    }
    return [...lineas, linea.trimEnd()]
  })
}

export function descargarCotizacionPdf(nombre: string, cot: CotizacionPdf) {
  const paginas: string[][] = []
  let ops: string[] = []
  let y = 0
  const texto = (x: number, yy: number, valor: string, tam = 10, negrita = false, color = TINTA) =>
    ops.push(`BT ${color} rg /${negrita ? 'F2' : 'F1'} ${tam} Tf ${x.toFixed(2)} ${yy} Td (${escPdf(valor)}) Tj ET`)
  const derecha = (x: number, yy: number, valor: string, tam = 10, negrita = false, color = TINTA) =>
    texto(x - anchoTexto(valor, tam, negrita), yy, valor, tam, negrita, color)
  const recuadro = (x: number, yy: number, ancho: number, alto: number, color: string) =>
    ops.push(`${color} rg ${x} ${yy} ${ancho} ${alto} re f`)

  const titulos = () => {
    recuadro(IZQUIERDA, y - 27, DERECHA - IZQUIERDA, 27, AZUL)
    texto(68, y - 18, 'DESCRIPCIÓN', 11, true, '1 1 1')
    derecha(324, y - 18, 'PRECIO', 10, true, '1 1 1')
    derecha(421, y - 18, 'CANTIDAD', 10, true, '1 1 1')
    derecha(529, y - 18, 'TOTAL', 11, true, '1 1 1')
    y -= 27
  }

  const pagina = (primera: boolean, tabla = false) => {
    ops = []
    paginas.push(ops)
    const base = primera ? 674 : 748
    const alto = ALTO - base
    const anchoMarca = alto * 450 / 318
    recuadro(0, base, ANCHO, alto, '0.036 0.112 0.191')
    ops.push(`q ${anchoMarca} ${base} ${ANCHO - anchoMarca} ${alto} re W n 0.10 0.20 0.31 RG 0.60 w`)
    for (let i = -6; i < 63; i++) {
      const inicio = base + i * alto / 47
      const caida = alto * (0.99 - i * 0.012)
      ops.push(`${anchoMarca} ${inicio} m ${ANCHO} ${inicio - caida} l S`)
    }
    ops.push('Q', `q ${anchoMarca} 0 0 ${alto} 0 ${base} cm /Marca Do Q`)
    const titulo = cot.titulo.toUpperCase()
    derecha(DERECHA, primera ? 744 : 795, titulo, primera ? (cot.numero ? 42 : 26) : 27, true, CLARO)
    if (cot.numero) derecha(DERECHA, primera ? 715 : 774, cot.numero, 10, true, CLARO)
    derecha(DERECHA, primera ? 699 : 758, cot.fecha, 10, false, CLARO)
    y = primera ? 613 : 718
    if (tabla) titulos()
  }

  pagina(true)
  texto(IZQUIERDA, y, 'INFORMACIÓN DEL CLIENTE', 16, true, '0.04 0.18 0.24')
  y -= 30
  const campos = [
    { etiqueta: 'NOMBRE', valor: cot.cliente },
    { etiqueta: 'DOCUMENTO', valor: cot.documento },
    { etiqueta: 'TELÉFONO', valor: cot.telefono },
    { etiqueta: 'DIRECCIÓN', valor: cot.direccion },
  ]
  for (const campo of campos) {
    if (!campo.valor) continue
    texto(IZQUIERDA, y, campo.etiqueta, 10, true)
    for (const linea of lineasDe(campo.valor, DERECHA - 145, 10)) {
      texto(145, y, linea)
      y -= 15
    }
  }

  y = Math.min(486, y - 22)
  titulos()
  for (const item of cot.items) {
    const descripcion = lineasDe(item.nombre, 171, 10)
    const comentario = item.comentario ? lineasDe(item.comentario, 171, 9) : []
    const alto = Math.max(33, 14 + (descripcion.length + comentario.length) * 12)
    if (y - alto < 64) pagina(false, true)
    descripcion.forEach((linea, i) => texto(68, y - 19 - i * 12, linea))
    comentario.forEach((linea, i) => texto(68, y - 19 - (i + descripcion.length) * 12, linea, 9, false, '0.29 0.34 0.39'))
    derecha(324, y - 19, dinero(item.precioUnitario))
    derecha(421, y - 19, String(item.cantidad))
    derecha(529, y - 19, dinero(item.subtotal))
    y -= alto
    ops.push(`0.24 0.30 0.36 RG 0.65 w ${IZQUIERDA} ${y} m ${DERECHA} ${y} l S`)
  }

  if (y < 134) pagina(false)
  texto(68, y - 18, 'Subtotal')
  derecha(529, y - 18, dinero(cot.total))
  y -= 35
  recuadro(IZQUIERDA, y - 25, DERECHA - IZQUIERDA, 25, AZUL)
  texto(68, y - 17, 'TOTAL COP', 11, true, '1 1 1')
  derecha(529, y - 17, dinero(cot.total), 11, true, '1 1 1')
  y -= 48

  for (const dato of cot.datos) {
    if (!dato.valor) continue
    if (y < 76) pagina(false)
    texto(IZQUIERDA, y, dato.etiqueta, 10, true)
    y -= 15
    for (const linea of lineasDe(dato.valor, DERECHA - IZQUIERDA, 9.5)) {
      if (y < 62) pagina(false)
      texto(IZQUIERDA, y, linea, 9.5)
      y -= 13
    }
    y -= 8
  }

  paginas.forEach((p, i) => {
    ops = p
    derecha(DERECHA, 32, `Página ${i + 1} de ${paginas.length}`, 8)
  })

  descargar(nombre, crearPdf(cot.titulo, ANCHO, ALTO, paginas, { datos: cabecera, ancho: 450, alto: 318 }))
}
