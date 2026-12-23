/**
 * Jakthapiri — PDF de una lista de importación (tamaño carta, horizontal), con jsPDF y jsPDF-AutoTable.
 * Las bibliotecas se cargan solo la primera vez que se pide un PDF.
 */
import { fmt, fmtFecha, NOMBRES_METODO } from './ui.js?v=20261222n';

const URL_JSPDF = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js';
const URL_AUTOTABLE = 'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js';
const COLOR = [10, 70, 82];
const GRIS = [91, 104, 120];

function cargarScript(url) {
  return new Promise((resolver, rechazar) => {
    if (document.querySelector('script[src="' + url + '"]')) { resolver(); return; }
    const s = document.createElement('script');
    s.src = url;
    s.onload = resolver;
    s.onerror = () => rechazar(new Error('No se pudo cargar la biblioteca de PDF. Revisa tu conexión a internet.'));
    document.head.appendChild(s);
  });
}

async function cargarBibliotecas() {
  if (!(window.jspdf && window.jspdf.jsPDF)) await cargarScript(URL_JSPDF);
  const prueba = new window.jspdf.jsPDF();
  if (typeof prueba.autoTable !== 'function') await cargarScript(URL_AUTOTABLE);
  return window.jspdf.jsPDF;
}

/** Texto seguro para las fuentes estándar del PDF. */
function t(v) {
  return String(v === null || v === undefined ? '' : v).replace(/[—–]/g, '-').replace(/[“”]/g, '"').replace(/…/g, '...');
}

const TEXTO_MARGEN = { RECARGO: 'Recargo sobre el costo', MARGEN: 'Margen sobre el resultado', MONTO: 'Monto fijo por unidad', MANUAL: 'Manual' };

function textoMargen(tipo, valor) {
  const v = fmt(valor, 2).replace(/,00$/, '');
  if (tipo === 'MONTO') return TEXTO_MARGEN[tipo] + ': ' + v + ' Bs';
  if (tipo === 'MANUAL') return 'Manual: ' + fmt(valor) + ' Bs';
  return (TEXTO_MARGEN[tipo] || tipo) + ': ' + v + ' %';
}

/**
 * datos: { sistema, usuario, lista, cab, tasas: {MON: usada}, items: [{codigo, nombre, marca, cantidad_por, cantidad, moneda_precio, margen_tipo, margen_valor}],
 *          resultados: [...calculo.items], gastos: [{nombre, descripcion, moneda, monto, tasa, aplica_a, metodo_reparto, estado}],
 *          resGastos: [...calculo.gastos], totales, errores }
 * seleccion: { columnas: { precio, subtotal, compra, gastos, costo, sugerido, costoTotal, sugeridoTotal, mercado },
 *              secciones: { resumen, gastos, notas } } (ver exportar.js). Sin selección se incluye todo.
 */
export async function descargarPdfLista(d, seleccion) {
  const todo = { columnas: { unidCaja: true, margen: false, precio: true, subtotal: true, compra: true, asignado: true, gastos: true, costo: true, sugerido: true, costoTotal: true, sugeridoTotal: true, mercado: false },
    secciones: { resumen: true, gastos: true, notas: true } };
  const col = (seleccion || todo).columnas;
  const sec = (seleccion || todo).secciones;
  const JsPDF = await cargarBibliotecas();
  const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  const ancho = doc.internal.pageSize.getWidth();
  const margen = 12;
  const l = d.lista;
  const base = l.monedaBase || 'BOB';
  const tot = d.totales || {};

  // ---------- Encabezado ----------
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...COLOR);
  doc.text(t('Lista de importación ' + l.id), margen, 16);
  doc.setFontSize(11);
  doc.setTextColor(30, 39, 51);
  doc.text(t(d.cab.nombre || ''), margen, 22.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...GRIS);
  doc.text(t(d.sistema + ' · Estado: ' + ({ BORRADOR: 'Borrador', CERRADA: 'Terminada', ANULADA: 'Anulada' }[l.estado] || l.estado) + ' · Generado el ' + new Date().toLocaleString('es-BO') + (d.usuario ? ' por ' + d.usuario : '')), ancho - margen, 16, { align: 'right' });

  const monedasUsadas = {};
  monedasUsadas[d.cab.moneda_compra] = true;
  d.items.forEach(it => { monedasUsadas[it.moneda_precio] = true; });
  d.gastos.forEach(g => { monedasUsadas[g.moneda] = true; });
  const textoTasas = Object.keys(monedasUsadas).filter(m => m && m !== base)
    .map(m => '1 ' + m + ' = ' + fmt(d.tasas[m], 4) + ' Bs' + (l.tasas && l.tasas[m] && l.tasas[m].origen === 'MANUAL' ? ' (manual)' : '')).join('   ') || 'Sin conversión (todo en Bs)';

  const datosCabecera = [
    ['Proveedor', d.cab.proveedor || '-', 'Fecha de la lista', fmtFecha(d.cab.fecha)],
    ['País de origen', d.cab.pais_origen || '-', 'Moneda de compra', d.cab.moneda_compra],
    ['Tipo de cambio', textoTasas, 'Método de reparto', NOMBRES_METODO[d.cab.metodo_reparto] || d.cab.metodo_reparto],
    ['Margen sugerido', textoMargen(d.cab.margen_tipo, d.cab.margen_valor), 'Notas', d.cab.notas || '-']
  ];
  doc.autoTable({
    startY: 27, margin: { left: margen, right: margen }, theme: 'plain',
    body: datosCabecera.map(f => f.map(t)),
    styles: { fontSize: 8.5, cellPadding: { top: 0.8, bottom: 0.8, left: 1, right: 2 }, textColor: [30, 39, 51] },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 32, textColor: GRIS }, 1: { cellWidth: 95 }, 2: { fontStyle: 'bold', cellWidth: 32, textColor: GRIS } }
  });

  // ---------- Resumen ----------
  const tasaCompra = tot.tasa_compra;
  const enMoneda = v => (tasaCompra && d.cab.moneda_compra !== base ? ' (' + fmt(v / tasaCompra) + ' ' + d.cab.moneda_compra + ')' : '');
  const totalMargen = d.resultados.reduce((a, r) => a + (r && r.costo_margen_bob ? r.costo_margen_bob * r.unidades : 0), 0);
  if (sec.resumen) {
    const resumen = [['Productos', fmt(tot.items, 0) + ' ítems · ' + fmt(tot.unidades, 0) + ' unidades · ' + String(Math.round((tot.cajas || 0) * 100) / 100).replace('.', ',') + ' cajas']];
    if (col.subtotal || col.compra) resumen.push(['Total compra', fmt(tot.compra_bob) + ' Bs' + enMoneda(tot.compra_bob)]);
    if (col.asignado || col.gastos || col.costo || col.costoTotal) resumen.push(['Gastos de importación', fmt(tot.gastos_bob) + ' Bs' + enMoneda(tot.gastos_bob)]);
    if (col.costo || col.costoTotal) {
      resumen.push(['Costo total sin margen (compra + gastos)', fmt(tot.costo_bob) + ' Bs' + enMoneda(tot.costo_bob)]);
      resumen.push(['Factor de importación', tot.factor_importacion ? fmt(tot.factor_importacion, 3) : '-']);
    }
    if (col.sugerido || col.sugeridoTotal) resumen.push(['Precio sugerido total', fmt(totalMargen) + ' Bs']);
    doc.autoTable({
      startY: doc.lastAutoTable.finalY + 3, margin: { left: margen, right: margen }, theme: 'grid',
      head: [resumen.map(x => t(x[0]))],
      body: [resumen.map(x => t(x[1]))],
      headStyles: { fillColor: COLOR, fontSize: 8, halign: 'center' },
      styles: { fontSize: 9, halign: 'center', fontStyle: 'bold' }
    });
  }

  // ---------- Gastos ----------
  if (sec.gastos) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...COLOR);
    doc.text('Gastos y costos de importación', margen, doc.lastAutoTable.finalY + 8);
    const codigosTexto = g => (g.aplica_a === 'TODOS' || !g.aplica_a || !g.aplica_a.length ? 'Todos' : [].concat(g.aplica_a).join(', '));
    doc.autoTable({
      startY: doc.lastAutoTable.finalY + 10, margin: { left: margen, right: margen }, theme: 'striped',
      head: [['Gasto', 'Descripción', 'Moneda', 'Monto', 'Tipo de cambio', 'Monto (Bs)', 'Aplica a', 'Reparto', 'Estado']],
      body: d.gastos.map((g, i) => {
        const r = d.resGastos[i] || {};
        return [g.nombre, g.descripcion || '', g.moneda, fmt(g.monto), g.moneda === base ? '1' : fmt(r.tasa, 4), fmt(r.monto_bob),
          codigosTexto(g), NOMBRES_METODO[r.metodo_reparto] || '', g.estado === 'PAGADO' ? 'Pagado' : 'Estimado'].map(t);
      }),
      foot: [['Total de gastos', '', '', '', '', fmt(tot.gastos_bob), '', '', ''].map(t)],
      headStyles: { fillColor: COLOR, fontSize: 8 }, footStyles: { fillColor: [232, 238, 240], textColor: [30, 39, 51], fontSize: 8.5 },
      styles: { fontSize: 8, cellPadding: 1.4 },
      columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right', fontStyle: 'bold' } },
      didParseCell: c => { if (c.section === 'foot' && c.column.index === 5) c.cell.styles.halign = 'right'; }
    });
  }

  // ---------- Productos ----------
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLOR);
  let y = doc.lastAutoTable.finalY + 8;
  if (y > doc.internal.pageSize.getHeight() - 30) { doc.addPage(); y = 16; }
  doc.text('Productos: costo de adquisición', margen, y);
  // Columnas elegidas: [id, título, valor de la celda, total del pie, estilo]
  const textoMargenItem = r => (r.margen_tipo ? textoMargen(r.margen_tipo, r.margen_valor).replace('Recargo sobre el costo', 'Recargo').replace('Margen sobre el resultado', 'Margen').replace('Monto fijo por unidad', 'Monto') + (r.margen_propio ? '\n(propio)' : '\n(de la lista)') : '');
  const defs = [
    ['unidCaja', 'Unid./caja', r => fmt(r.unid_caja, 0), null],
    ['precio', 'Precio/u', r => fmt(r.precio_unit_moneda) + ' ' + r.moneda_precio, null],
    ['subtotal', 'Subtotal compra', r => fmt(r.precio_unit_moneda * r.unidades) + ' ' + r.moneda_precio + (r.moneda_precio !== base ? '\n' + fmt(r.valor_compra_bob) + ' Bs' : ''), r => r.valor_compra_bob, ' Bs'],
    ['margen', 'Margen sugerido', r => textoMargenItem(r), null],
    ['compra', 'Compra/u (Bs)', r => fmt(r.compra_unit_bob), null],
    ['asignado', 'Gastos asignados (Bs)', r => fmt(r.gasto_asignado_bob) + (tot.gastos_bob > 0 ? '\n' + fmt(r.gasto_asignado_bob / tot.gastos_bob * 100, 1) + ' %' : ''), r => r.gasto_asignado_bob],
    ['gastos', 'Gastos/u (Bs)', r => fmt(r.gasto_unit_bob) + (r.aumento_pct !== null && r.aumento_pct !== undefined ? '\n+' + fmt(r.aumento_pct, 1) + ' %' : ''), null],
    ['costo', 'Costo/u (Bs)', r => fmt(r.costo_unit_bob), null],
    ['sugerido', 'Precio sugerido/u (Bs)', r => fmt(r.costo_margen_bob), null],
    ['costoTotal', 'Costo total sin margen (Bs)', r => fmt(r.costo_total_bob), r => r.costo_total_bob],
    ['sugeridoTotal', 'Precio sugerido total (Bs)', r => fmt(r.costo_margen_total_bob), r => r.costo_margen_total_bob || 0],
    ['mercado', 'Mercado (Bs)', r => (r.precio_mercado_bob === null || r.precio_mercado_bob === undefined ? '-' : fmt(r.precio_mercado_bob)), null]
  ].filter(c => col[c[0]]);
  const sumas = defs.map(() => 0);
  const filas = d.items.map((it, i) => {
    const r = d.resultados[i];
    const fijas = [String(i + 1), it.codigo, it.nombre + (it.marca ? '\n' + it.marca : '')];
    if (!r) return fijas.concat([''], defs.map(() => '')).map(t);
    const cajas = String(Math.round(r.cajas * 100) / 100).replace('.', ',');
    const cantidad = it.cantidad_por === 'UNIDAD'
      ? fmt(r.unidades, 0) + ' u. (' + cajas + ' cajas)'
      : cajas + ' caja' + (r.cajas === 1 ? '' : 's') + ' x ' + fmt(r.unid_caja, 0) + ' = ' + fmt(r.unidades, 0) + ' u.';
    defs.forEach((c, k) => { if (c[3]) sumas[k] += c[3](r) || 0; });
    return fijas.concat([cantidad], defs.map(c => c[2](r))).map(t);
  });
  const estilos = { 0: { cellWidth: 6 }, 1: { cellWidth: 20 }, 2: { cellWidth: defs.length > 6 ? 44 : 62 }, 3: { cellWidth: 28 } };
  defs.forEach((c, k) => {
    estilos[4 + k] = { halign: 'right' };
    if (c[0] === 'costo') Object.assign(estilos[4 + k], { fontStyle: 'bold', fillColor: [227, 241, 243] });
    if (c[0] === 'costoTotal') estilos[4 + k].fontStyle = 'bold';
  });
  doc.autoTable({
    startY: y + 2, margin: { left: margen, right: margen }, theme: 'striped',
    head: [['#', 'Código', 'Producto', 'Cantidad'].concat(defs.map(c => c[1]))],
    body: filas,
    foot: [['', '', 'Totales', fmt(tot.unidades, 0) + ' u.'].concat(defs.map((c, k) => (c[3] ? fmt(sumas[k]) + (c[4] || '') : ''))).map(t)],
    headStyles: { fillColor: COLOR, fontSize: 7.5, valign: 'middle' },
    footStyles: { fillColor: [232, 238, 240], textColor: [30, 39, 51], fontSize: 8 },
    styles: { fontSize: defs.length > 6 ? 7.8 : 8.5, cellPadding: 1.3, valign: 'middle' },
    columnStyles: estilos,
    didParseCell: c => { if (c.section === 'foot' && c.column.index >= 4) c.cell.styles.halign = 'right'; }
  });

  y = doc.lastAutoTable.finalY + 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...GRIS);
  const notas = [
    'Subtotal compra = unidades x precio por unidad, sin otros costos. Gastos asignados = parte de los gastos de importación que le toca a cada producto según el método de reparto (suman el total de gastos). Gastos/u = gastos asignados / unidades (el % es el aumento sobre el precio de compra).',
    'Costo/u = compra/u + gastos/u. Costo total sin margen = (compra + gastos) de toda la cantidad = costo/u x unidades.' +
      (col.sugerido || col.sugeridoTotal ? ' Precio sugerido = costo/u + margen sugerido (el de la lista, salvo que el producto tenga uno propio); el margen no cambia el costo.' : '')
  ];
  if (!sec.notas) notas.length = 0;
  if (d.errores && d.errores.length) notas.push('ATENCIÓN - problemas en la lista: ' + d.errores.slice(0, 5).join(' '));
  notas.forEach(n => {
    const lineas = doc.splitTextToSize(t(n), ancho - margen * 2);
    if (y + lineas.length * 3.4 > doc.internal.pageSize.getHeight() - 10) { doc.addPage(); y = 16; }
    doc.text(lineas, margen, y);
    y += lineas.length * 3.4 + 1;
  });

  // ---------- Pie de página ----------
  const paginas = doc.internal.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(...GRIS);
    const alto = doc.internal.pageSize.getHeight();
    doc.text(t(d.sistema + ' · ' + l.id), margen, alto - 6);
    doc.text('Página ' + p + ' de ' + paginas, ancho - margen, alto - 6, { align: 'right' });
  }
  doc.save(l.id + '.pdf');
}
