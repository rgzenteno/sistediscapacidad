import { jsPDF } from 'jspdf'

/**
 * Nota de entrega / devolución de dinero — UMADIS
 * Réplica del formulario físico. A4 horizontal, una sola página.
 *
 * modo: 'entrega' → el bloque derecho queda vacío (se llena a mano en la devolución)
 *       'cierre'  → ambos bloques impresos con datos
 */

const PAGE_W = 297
const MARGIN = 10

// ---- geometría horizontal (replica las proporciones de la hoja física) ----
const X0 = MARGIN
const W_DISTRITO = 44
const W_IZQ = 94
const W_DER = 139
const X_IZQ = X0 + W_DISTRITO          // 54
const X_MID = X_IZQ + W_IZQ            // 148  → línea divisoria entre bloques
const X_FIN = X_MID + W_DER            // 287
const W_BLOQUE_IZQ = X_MID - X0        // 138 (distrito + nota de entrega)

// columnas de la grilla izquierda
const GI = [X0, X0 + 68, X0 + 94, X_MID]
// columnas de la fila de totales izquierda
const TI = [X0, X0 + 37, X0 + 68, X0 + 94, X_MID]
// columnas de la grilla derecha
const GD = [X_MID, X_MID + 71, X_MID + 107, X_FIN]
// columnas de la fila de totales derecha
const TD = [X_MID, X_MID + 53, X_MID + 71, X_MID + 107, X_FIN]

// ---- geometría vertical ----
const HEAD_TOP = 10
const Y_TITULO = 40
const H_TITULO = 26
const Y_LINEAS = Y_TITULO + H_TITULO   // 66
const H_LINEA = 7
const Y_GRID = Y_LINEAS + H_LINEA * 3  // 87
const H_GRID_HEAD = 20
const Y_GRID_VAL = Y_GRID + H_GRID_HEAD // 107
const H_GRID_VAL = 24
const Y_TOTALES = Y_GRID_VAL + H_GRID_VAL // 131
const H_TOTALES = 12
const Y_FIN_TABLA = Y_TOTALES + H_TOTALES // 143
const Y_FIRMA = 180

const NEGRO = 0
const GRIS = 120
const SALMON = [250, 206, 170]

export function useNotaEntregaDevolucionPDF() {
  // ---------- formato ----------

  const fmtBs = (valor) => {
    if (valor === null || valor === undefined || valor === '') return ''
    const n = Number(valor)
    if (Number.isNaN(n)) return ''
    return n.toLocaleString('es-BO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
  }

  const fmtFecha = (fecha) => {
    if (!fecha) return ''
    const d = fecha instanceof Date ? fecha : new Date(fecha)
    if (Number.isNaN(d.getTime())) return String(fecha)
    const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
      'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
    return `${d.getDate()} de ${meses[d.getMonth()]} del ${d.getFullYear()}`
  }

  // ---------- primitivas ----------

  const texto = (doc, str, x, y, { size = 9, style = 'normal', align = 'left', color = NEGRO } = {}) => {
    doc.setFont('helvetica', style)
    doc.setFontSize(size)
    doc.setTextColor(color)
    doc.text(String(str ?? ''), x, y, { align })
  }

  /** Texto centrado y ajustado dentro de una celda, con salto de línea automático. */
  const textoEnCelda = (doc, str, x, y, w, h, { size = 9, style = 'bold', lineH = 4.4, color = NEGRO } = {}) => {
    doc.setFont('helvetica', style)
    doc.setFontSize(size)
    doc.setTextColor(color)
    const lineas = doc.splitTextToSize(String(str ?? ''), w - 5)
    let yy = y + (h - lineas.length * lineH) / 2 + lineH * 0.75
    lineas.forEach((linea) => {
      doc.text(linea, x + w / 2, yy, { align: 'center' })
      yy += lineH
    })
  }

  const celda = (doc, x, y, w, h, relleno = null) => {
    doc.setDrawColor(NEGRO)
    doc.setLineWidth(0.3)
    if (relleno) {
      doc.setFillColor(...relleno)
      doc.rect(x, y, w, h, 'FD')
    } else {
      doc.rect(x, y, w, h)
    }
  }

  /** Fila de celdas a partir de un arreglo de cortes en x. */
  const filaCeldas = (doc, cortes, y, h, contenidos, opciones = []) => {
    contenidos.forEach((contenido, i) => {
      const x = cortes[i]
      const w = cortes[i + 1] - cortes[i]
      const op = opciones[i] || {}
      celda(doc, x, y, w, h, op.relleno || null)
      if (contenido !== '' && contenido !== null && contenido !== undefined) {
        textoEnCelda(doc, contenido, x, y, w, h, op)
      }
    })
  }

  // ---------- secciones ----------

  const dibujarEncabezado = (doc, datos) => {
    try { doc.addImage('/images/sacaba.png', 'PNG', X0 + 2, HEAD_TOP, 26, 24) } catch (e) { /* logo opcional */ }
    try { doc.addImage('/images/sigamos.png', 'PNG', X_FIN - 30, HEAD_TOP, 28, 24) } catch (e) { /* logo opcional */ }

    const centro = (X0 + X_FIN) / 2
    texto(doc, 'GOBIERNO AUTÓNOMO MUNICIPAL DE SACABA', centro, HEAD_TOP + 7, { size: 15, style: 'bold', align: 'center' })
    texto(doc, 'SMDHI / DDHI / JEFATURA DE GÉNERO GENERACIONAL Y FAMILIA', centro, HEAD_TOP + 13.5, { size: 9, align: 'center' })
    texto(doc, 'UNIDAD MUNICIPAL DE ATENCIÓN A PERSONAS CON DISCAPACIDAD (UMADIS)', centro, HEAD_TOP + 19, { size: 9, align: 'center' })
    texto(doc, datos.subtitulo || 'Ayuda Económica para Personas con Discapacidad', centro, HEAD_TOP + 25, { size: 10, style: 'italic', align: 'center' })

    if (datos.correlativo) {
      texto(doc, `N.º ${datos.correlativo}`, X_FIN, HEAD_TOP - 2, { size: 7, align: 'right', color: GRIS })
    }
  }

  const dibujarFilaTitulos = (doc, datos) => {
    const mes = String(datos.mes || '').toUpperCase()
    const gestion = datos.gestion || ''

    // columna DISTRITO, partida en etiqueta y valor
    celda(doc, X0, Y_TITULO, W_DISTRITO, H_TITULO)
    doc.line(X0, Y_TITULO + 9, X0 + W_DISTRITO, Y_TITULO + 9)
    textoEnCelda(doc, 'DISTRITO', X0, Y_TITULO, W_DISTRITO, 9, { size: 11, style: 'bold' })
    textoEnCelda(doc, datos.distrito ?? '', X0, Y_TITULO + 9, W_DISTRITO, H_TITULO - 9, { size: 13, style: 'bold' })

    celda(doc, X_IZQ, Y_TITULO, W_IZQ, H_TITULO)
    textoEnCelda(doc, `NOTA ENTREGA DE DINERO ECONÓMICO PARA PERSONAS CON DISCAPACIDAD MES DE ${mes} ${gestion}`,
      X_IZQ, Y_TITULO, W_IZQ, H_TITULO, { size: 10, style: 'bold', lineH: 5 })

    celda(doc, X_MID, Y_TITULO, W_DER, H_TITULO)
    textoEnCelda(doc, `NOTA DE DEVOLUCIÓN DE DINERO ECONÓMICO PARA PERSONAS CON DISCAPACIDAD MES DE ${mes} ${gestion}`,
      X_MID, Y_TITULO, W_DER, H_TITULO, { size: 10, style: 'bold', lineH: 5 })
  }

  /** Renglón en cursiva con etiqueta y valor sobre la misma línea, como en la hoja física. */
  const renglon = (doc, x, y, w, etiqueta, valor) => {
    celda(doc, x, y, w, H_LINEA)
    doc.setFont('helvetica', 'italic')
    doc.setFontSize(9)
    doc.setTextColor(NEGRO)
    const et = `${etiqueta} `
    doc.text(et, x + 3, y + 4.8)
    if (valor) {
      const ancho = doc.getTextWidth(et)
      doc.setFont('helvetica', 'bolditalic')
      doc.text(String(valor), x + 3 + ancho, y + 4.8)
    }
  }

  const dibujarRenglones = (doc, datos, esCierre) => {
    const e = datos.entrega || {}
    const d = datos.devolucion || {}
    const nom = (p) => (p && p.nombre) || ''

    renglon(doc, X0, Y_LINEAS, W_BLOQUE_IZQ, 'Fecha de Entrega:', fmtFecha(e.fecha))
    renglon(doc, X0, Y_LINEAS + H_LINEA, W_BLOQUE_IZQ, 'Nombre Entrega:', nom(e.entregadoPor))
    renglon(doc, X0, Y_LINEAS + H_LINEA * 2, W_BLOQUE_IZQ, 'Nombre Recibí (cajero)a:', nom(e.recibidoPor))

    renglon(doc, X_MID, Y_LINEAS, W_DER, 'Fecha de Devolución:', esCierre ? fmtFecha(d.fecha) : '')
    renglon(doc, X_MID, Y_LINEAS + H_LINEA, W_DER, 'Nombre Entrega (cajero)a:', esCierre ? nom(d.entregadoPor) : '')
    renglon(doc, X_MID, Y_LINEAS + H_LINEA * 2, W_DER, 'Nombre Recibí:', nom(d.recibidoPor))
  }

  const dibujarGrillaIzquierda = (doc, entrega) => {
    filaCeldas(doc, GI, Y_GRID, H_GRID_HEAD,
      ['CANTIDAD DE DINERO EN CAJA', 'Monto a pagar', 'TOTAL BOLETAS A PAGAR'],
      [{ size: 12 }, { size: 10, style: 'normal' }, { size: 11 }])

    filaCeldas(doc, GI, Y_GRID_VAL, H_GRID_VAL,
      [fmtBs(entrega.monto), fmtBs(entrega.montoPorBoleta), entrega.cantidadBoletas ?? ''],
      [{ size: 20, relleno: SALMON }, { size: 12, style: 'normal' }, { size: 12, style: 'normal' }])

    filaCeldas(doc, TI, Y_TOTALES, H_TOTALES,
      ['TOTAL BOLETAS', entrega.cantidadBoletas ?? '', 'MONTO Bs', fmtBs(entrega.monto)],
      [{ size: 11 }, { size: 12 }, { size: 11 }, { size: 12 }])
  }

  const dibujarGrillaDerecha = (doc, entrega, devolucion, esCierre) => {
    const v = (valor) => (esCierre ? valor : '')
    const altoDoble = H_GRID_HEAD + H_GRID_VAL
    const medio = Y_GRID + altoDoble / 2

    // celda grande combinada: cantidad de boletas pagadas
    const wGrande = GD[1] - GD[0]
    celda(doc, GD[0], Y_GRID, wGrande, altoDoble)
    textoEnCelda(doc, 'Cantidad de boletas pagados', GD[0], Y_GRID, wGrande, altoDoble * 0.55, { size: 11, style: 'normal' })
    if (esCierre) {
      textoEnCelda(doc, devolucion.boletasPagadas ?? '', GD[0], medio, wGrande, altoDoble / 2, { size: 18 })
    }

    // etiquetas y montos, dos filas
    const wEtiqueta = GD[2] - GD[1]
    const wValor = GD[3] - GD[2]
    const alturaFila = altoDoble / 2

    celda(doc, GD[1], Y_GRID, wEtiqueta, alturaFila)
    textoEnCelda(doc, 'Monto Bs Pagados', GD[1], Y_GRID, wEtiqueta, alturaFila, { size: 11, style: 'normal' })
    celda(doc, GD[2], Y_GRID, wValor, alturaFila)
    textoEnCelda(doc, v(fmtBs(devolucion.montoPagado)), GD[2], Y_GRID, wValor, alturaFila, { size: 15 })

    celda(doc, GD[1], medio, wEtiqueta, alturaFila)
    textoEnCelda(doc, 'Monto Bs no Pagados', GD[1], medio, wEtiqueta, alturaFila, { size: 11, style: 'normal' })
    celda(doc, GD[2], medio, wValor, alturaFila)
    textoEnCelda(doc, v(fmtBs(devolucion.montoNoPagado)), GD[2], medio, wValor, alturaFila, { size: 15 })

    filaCeldas(doc, TD, Y_TOTALES, H_TOTALES,
      ['TOTAL BOLETAS', v(devolucion.boletasPagadas ?? ''), 'TOTAL MONTO Bs', fmtBs(entrega.monto)],
      [{ size: 11 }, { size: 12 }, { size: 11 }, { size: 12 }])
  }

  const dibujarFirmas = (doc, firmas) => {
    const anchoLinea = 58
    const centros = [
      X0 + W_BLOQUE_IZQ * 0.27,
      X0 + W_BLOQUE_IZQ * 0.75,
      X_MID + W_DER * 0.27,
      X_MID + W_DER * 0.75,
    ]

    firmas.forEach((firma, i) => {
      const cx = centros[i]
      doc.setDrawColor(NEGRO)
      doc.setLineWidth(0.3)
      doc.setLineDashPattern([1, 1], 0)
      doc.line(cx - anchoLinea / 2, Y_FIRMA, cx + anchoLinea / 2, Y_FIRMA)
      doc.setLineDashPattern([], 0)

      texto(doc, firma.nombre || '', cx, Y_FIRMA + 4.5, { size: 8.5, style: 'bold', align: 'center' })
      texto(doc, firma.cargo || '', cx, Y_FIRMA + 8.5, { size: 7, align: 'center', color: 90 })
      texto(doc, firma.leyenda, cx, Y_FIRMA + 14, { size: 10, style: 'bold', align: 'center' })
      texto(doc, 'SELLO Y FIRMA', cx, Y_FIRMA + 18.5, { size: 7.5, align: 'center', color: GRIS })
    })
  }

  // ---------- construcción ----------

  const construir = (datos) => {
    const esCierre = (datos.modo || 'entrega') === 'cierre'
    const entrega = datos.entrega || {}
    const devolucion = datos.devolucion || {}

    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })

    dibujarEncabezado(doc, datos)
    dibujarFilaTitulos(doc, datos)
    dibujarRenglones(doc, datos, esCierre)
    dibujarGrillaIzquierda(doc, entrega)
    dibujarGrillaDerecha(doc, entrega, devolucion, esCierre)

    // división vertical continua entre los dos bloques
    doc.setDrawColor(NEGRO)
    doc.setLineWidth(0.6)
    doc.line(X_MID, Y_TITULO, X_MID, Y_FIN_TABLA)

    dibujarFirmas(doc, [
      { ...(entrega.entregadoPor || {}), leyenda: 'ENTREGUÉ CONFORME' },
      { ...(entrega.recibidoPor || {}), leyenda: 'RECIBÍ CONFORME' },
      { ...(devolucion.entregadoPor || {}), leyenda: 'ENTREGUÉ CONFORME' },
      { ...(devolucion.recibidoPor || {}), leyenda: 'RECIBÍ CONFORME' },
    ])

    return doc
  }

  // ---------- API pública ----------

  /** Verifica que entregado = pagado + devuelto. No lanza: la vista decide qué hacer. */
  const validarCuadre = ({ entrega = {}, devolucion = {} }) => {
    const entregado = Number(entrega.monto) || 0
    const pagado = Number(devolucion.montoPagado) || 0
    const devuelto = Number(devolucion.montoNoPagado) || 0
    const diferencia = Number((entregado - pagado - devuelto).toFixed(2))
    return { cuadra: diferencia === 0, diferencia }
  }

  const nombreArchivo = (datos) =>
    `nota-${datos.modo === 'cierre' ? 'cierre' : 'entrega'}-${datos.distrito || 'SD'}-${datos.mes || ''}-${datos.gestion || ''}`
      .toLowerCase().replace(/\s+/g, '-') + '.pdf'

  const generar = (datos) => construir(datos)

  const descargar = (datos) => {
    const doc = construir(datos)
    doc.save(nombreArchivo(datos))
    return doc
  }

  const imprimir = (datos) => {
    const doc = construir(datos)
    doc.autoPrint()
    window.open(doc.output('bloburl'), '_blank')
    return doc
  }

  const obtenerBlob = (datos) => construir(datos).output('blob')

  return { generar, descargar, imprimir, obtenerBlob, validarCuadre, fmtBs }
}

export default useNotaEntregaDevolucionPDF
