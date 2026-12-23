/**
 * Jakthapiri — descargar una lista en PDF o Excel, eligiendo qué columnas y secciones incluir.
 *
 * columnasProducto() define cada columna de precios una sola vez: el PDF y el Excel usan la misma lista.
 */
import { h, modal, aviso, fmt, fmtFecha, NOMBRES_METODO } from './ui.js?v=20261222n';
import { descargarPdfLista } from './pdf.js?v=20261222n';

const CLAVE_PREFERENCIAS = 'jk_exportar_v1';

/** Columnas de precios que se pueden elegir. Las de identificación (código, producto, cantidad) van siempre. */
export const COLUMNAS = [
  { id: 'unidCaja', titulo: 'Unid./caja', ayuda: 'unidades por caja cerrada', defecto: true },
  { id: 'precio', titulo: 'Precio por unidad', ayuda: 'en la moneda de compra', defecto: true },
  { id: 'subtotal', titulo: 'Subtotal compra', ayuda: 'unidades × precio, sin otros costos', defecto: true },
  { id: 'margen', titulo: 'Margen sugerido', ayuda: 'el margen que usa cada producto', defecto: false },
  { id: 'compra', titulo: 'Compra/u (Bs)', ayuda: 'precio por unidad en bolivianos', defecto: true },
  { id: 'asignado', titulo: 'Gastos asignados (Bs)', ayuda: 'parte de los gastos que le toca al producto', defecto: true },
  { id: 'gastos', titulo: 'Gastos/u (Bs)', ayuda: 'gastos asignados ÷ unidades, y % de aumento', defecto: true },
  { id: 'costo', titulo: 'Costo/u (Bs)', ayuda: 'compra + gastos, por unidad', defecto: true },
  { id: 'sugerido', titulo: 'Precio sugerido/u (Bs)', ayuda: 'costo + margen sugerido', defecto: true },
  { id: 'costoTotal', titulo: 'Costo total sin margen (Bs)', ayuda: 'de toda la cantidad', defecto: true },
  { id: 'sugeridoTotal', titulo: 'Precio sugerido total (Bs)', ayuda: 'de toda la cantidad', defecto: true },
  { id: 'mercado', titulo: 'Mercado (Bs)', ayuda: 'precio de mercado, si lo cargaste', defecto: false }
];

export const SECCIONES = [
  { id: 'resumen', titulo: 'Resumen de totales', defecto: true },
  { id: 'gastos', titulo: 'Tabla de gastos y costos de importación', defecto: true },
  { id: 'notas', titulo: 'Notas explicativas al pie', defecto: true }
];

function leerPreferencias() {
  try {
    const p = JSON.parse(localStorage.getItem(CLAVE_PREFERENCIAS) || 'null');
    if (p && p.columnas && p.secciones) {
      COLUMNAS.forEach(c => { if (p.columnas[c.id] === undefined) p.columnas[c.id] = c.defecto; }); // columnas nuevas
      return p;
    }
  } catch (e) { /* sin almacenamiento */ }
  const columnas = {}, secciones = {};
  COLUMNAS.forEach(c => { columnas[c.id] = c.defecto; });
  SECCIONES.forEach(s => { secciones[s.id] = s.defecto; });
  return { columnas, secciones };
}

function guardarPreferencias(p) {
  try { localStorage.setItem(CLAVE_PREFERENCIAS, JSON.stringify(p)); } catch (e) { /* nada */ }
}

/**
 * Abre la ventana de descarga. obtenerDatos() devuelve los datos de la lista en el momento de descargar
 * (mismo formato que usa descargarPdfLista).
 */
export function abrirDescarga(obtenerDatos, alTerminar) {
  const pref = leerPreferencias();
  const casillas = {};
  const casilla = (grupo, item) => {
    const cb = h('input', { type: 'checkbox', checked: !!pref[grupo][item.id] });
    casillas[grupo + ':' + item.id] = cb;
    return h('label', { class: 'check', style: { display: 'flex', alignItems: 'flex-start', padding: '3px 0' } }, cb,
      h('span', null, item.titulo, item.ayuda ? h('span', { class: 'chico suave' }, ' — ' + item.ayuda) : null));
  };
  const marcarTodas = valor => COLUMNAS.forEach(c => { casillas['columnas:' + c.id].checked = valor; });

  const leerSeleccion = () => {
    const p = { columnas: {}, secciones: {} };
    COLUMNAS.forEach(c => { p.columnas[c.id] = casillas['columnas:' + c.id].checked; });
    SECCIONES.forEach(s => { p.secciones[s.id] = casillas['secciones:' + s.id].checked; });
    guardarPreferencias(p);
    return p;
  };

  const descargar = async formato => {
    const seleccion = leerSeleccion();
    const datos = obtenerDatos();
    if (formato === 'pdf') await descargarPdfLista(datos, seleccion);
    else descargarExcelLista(datos, seleccion);
    if (alTerminar) alTerminar();
    return true;
  };

  modal({
    titulo: 'Descargar lista',
    ancho: true,
    contenido: h('div', { class: 'rejilla', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' } },
      h('div', null,
        h('h3', null, 'Columnas de precios'),
        h('p', { class: 'chico suave', style: { margin: '0 0 6px' } }, 'Código, producto y cantidad se incluyen siempre.'),
        COLUMNAS.map(c => casilla('columnas', c)),
        h('div', { class: 'fila', style: { marginTop: '8px' } },
          h('button', { class: 'boton chico', type: 'button', onclick: () => marcarTodas(true) }, 'Marcar todas'),
          h('button', { class: 'boton chico', type: 'button', onclick: () => marcarTodas(false) }, 'Desmarcar todas'),
          h('button', {
            class: 'boton chico', type: 'button', title: 'Solo los costos, sin precios sugeridos',
            onclick: () => COLUMNAS.forEach(c => { casillas['columnas:' + c.id].checked = ['unidCaja', 'precio', 'subtotal', 'compra', 'asignado', 'gastos', 'costo', 'costoTotal'].indexOf(c.id) !== -1; })
          }, 'Solo costos'))),
      h('div', null,
        h('h3', null, 'Secciones'),
        SECCIONES.map(s => casilla('secciones', s)),
        h('p', { class: 'chico suave' }, 'El PDF sale en tamaño carta horizontal. El Excel trae lo mismo que el PDF, en una hoja, con las columnas en el mismo orden que en el sistema y los números como números (listos para sumar o filtrar).'))),
    acciones: [
      { texto: 'Cancelar' },
      { texto: 'Descargar Excel', onClick: () => descargar('excel') },
      { texto: 'Descargar PDF', clase: 'primario', onClick: () => descargar('pdf') }
    ]
  });
}

/* ---------- Excel ---------- */

const BORDE = { style: 'thin', color: { rgb: 'D5DEE3' } };
const E = {
  titulo: { font: { bold: true, sz: 15, color: { rgb: '0A4652' } } },
  subtitulo: { font: { bold: true, sz: 12, color: { rgb: '1E2733' } } },
  etiqueta: { font: { bold: true, color: { rgb: '5B6878' } } },
  seccion: { font: { bold: true, sz: 12, color: { rgb: '0A4652' } } },
  encabezado: {
    font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '0A4652' } },
    alignment: { vertical: 'center', horizontal: 'center', wrapText: true }, border: { top: BORDE, bottom: BORDE, left: BORDE, right: BORDE }
  },
  celda: { alignment: { vertical: 'center' }, border: { top: BORDE, bottom: BORDE, left: BORDE, right: BORDE } },
  alterna: { fill: { fgColor: { rgb: 'F6F8FA' } } },
  destacado: { font: { bold: true }, fill: { fgColor: { rgb: 'E3F1F3' } } },
  total: { font: { bold: true }, fill: { fgColor: { rgb: 'E8EEF0' } }, border: { top: { style: 'medium', color: { rgb: '0A4652' } }, bottom: BORDE } },
  nota: { font: { italic: true, sz: 9, color: { rgb: '5B6878' } } }
};

const FORMATO_NUMERO = '#,##0.00';
const FORMATO_TASA = '#,##0.0000';
const FORMATO_ENTERO = '#,##0';
const FORMATO_PORCENTAJE = '0.0"%"';

/**
 * Excel igual al PDF: una sola hoja con los datos de la lista, el resumen, los gastos y la tabla de productos,
 * con las columnas elegidas en el mismo orden que en el sistema. Los números quedan como números.
 */
export function descargarExcelLista(d, seleccion) {
  const XLSX = window.XLSX;
  if (!XLSX) throw new Error('No se pudo cargar la biblioteca de Excel. Revisa tu conexión y recarga la página.');
  const col = seleccion.columnas;
  const sec = seleccion.secciones;
  const l = d.lista;
  const base = l.monedaBase || 'BOB';
  const tot = d.totales || {};

  const filas = [];       // filas de la hoja
  const formatos = {};    // 'fila,col' → formato de número
  const estilos = {};     // 'fila,col' → estilo (colores, negrita)
  const anchos = [];      // ancho de cada columna
  // Redondea como se ve en el sistema, así las sumas de Excel dan lo mismo que la pantalla.
  const redondear = (v, f) => {
    if (typeof v !== 'number' || !f) return v;
    const dec = f === FORMATO_TASA ? 4 : f === FORMATO_PORCENTAJE ? 1 : f === FORMATO_ENTERO ? 0 : f === '0.000' ? 3 : f === '#,##0.##' ? 2 : 2;
    const m = Math.pow(10, dec);
    return Math.round(v * m) / m;
  };
  const estilo = (r, s, desde, hasta) => {
    const fin = hasta === undefined ? Math.max(filas[r].length - 1, desde || 0) : hasta;
    for (let c = desde || 0; c <= fin; c++) estilos[r + ',' + c] = Object.assign({}, estilos[r + ',' + c] || {}, s);
  };
  const fila = (valores, formatosFila) => {
    const r = filas.length;
    valores = valores.map((v, c) => redondear(v, (formatosFila || [])[c]));
    filas.push(valores);
    (formatosFila || []).forEach((f, c) => { if (f) formatos[r + ',' + c] = f; });
    if (valores.filter(v => v !== '' && v !== null && v !== undefined).length > 1) valores.forEach((v, c) => {
      const largo = String(v === null || v === undefined ? '' : (typeof v === 'number' ? fmt(v) : v)).split('\n')[0].length;
      anchos[c] = Math.min(Math.max(anchos[c] || 6, largo + 2), 48);
    });
    return r;
  };

  // ---------- Encabezado (como el PDF) ----------
  estilo(fila(['Lista de importación ' + l.id]), E.titulo);
  estilo(fila([d.cab.nombre || '']), E.subtitulo);
  fila(['Estado: ' + (({ BORRADOR: 'Borrador', CERRADA: 'Terminada', ANULADA: 'Anulada' })[l.estado] || l.estado) +
    ' · Generado el ' + new Date().toLocaleString('es-BO') + (d.usuario ? ' por ' + d.usuario : '')]);
  fila([]);
  const monedas = {};
  monedas[d.cab.moneda_compra] = true;
  d.items.forEach(it => { monedas[it.moneda_precio] = true; });
  d.gastos.forEach(g => { monedas[g.moneda] = true; });
  const textoTasas = Object.keys(monedas).filter(m => m && m !== base).map(m => '1 ' + m + ' = ' + fmt(d.tasas[m], 4) + ' Bs').join('   ') || 'Sin conversión';
  [
    ['Proveedor', d.cab.proveedor || '-', '', 'Fecha de la lista', fmtFecha(d.cab.fecha)],
    ['País de origen', d.cab.pais_origen || '-', '', 'Moneda de compra', d.cab.moneda_compra],
    ['Tipo de cambio', textoTasas, '', 'Método de reparto', NOMBRES_METODO[d.cab.metodo_reparto] || d.cab.metodo_reparto],
    ['Margen sugerido', textoMargenCorto(d.cab.margen_tipo, d.cab.margen_valor), '', 'Notas', d.cab.notas || '-']
  ].forEach(v => { const r = fila(v); estilo(r, E.etiqueta, 0, 0); estilo(r, E.etiqueta, 3, 3); });

  // ---------- Resumen ----------
  if (sec.resumen) {
    fila([]);
    const titulos = ['Productos', 'Unidades', 'Cajas'], valores = [tot.items, tot.unidades, Math.round((tot.cajas || 0) * 100) / 100], fmts = [FORMATO_ENTERO, FORMATO_ENTERO, '#,##0.##'];
    if (col.subtotal || col.compra) { titulos.push('Total compra (Bs)'); valores.push(tot.compra_bob); fmts.push(FORMATO_NUMERO); }
    if (col.asignado || col.gastos || col.costo || col.costoTotal) { titulos.push('Gastos de importación (Bs)'); valores.push(tot.gastos_bob); fmts.push(FORMATO_NUMERO); }
    if (col.costo || col.costoTotal) {
      titulos.push('Costo total sin margen (Bs)', 'Factor de importación'); valores.push(tot.costo_bob, tot.factor_importacion || ''); fmts.push(FORMATO_NUMERO, '0.000');
    }
    if (col.sugerido || col.sugeridoTotal) {
      titulos.push('Precio sugerido total (Bs)');
      valores.push(d.resultados.reduce((a, r) => a + (r && r.costo_margen_total_bob ? r.costo_margen_total_bob : 0), 0));
      fmts.push(FORMATO_NUMERO);
    }
    estilo(fila(['Resumen']), E.seccion);
    estilo(fila(titulos), E.encabezado);
    estilo(fila(valores, fmts), E.total);
  }

  // ---------- Gastos ----------
  if (sec.gastos) {
    fila([]);
    estilo(fila(['Gastos y costos de importación']), E.seccion);
    estilo(fila(['Gasto', 'Descripción', 'Moneda', 'Monto', 'Tipo de cambio', 'Monto (Bs)', 'Aplica a', 'Reparto', 'Estado']), E.encabezado);
    d.gastos.forEach((g, i) => {
      const r = d.resGastos[i] || {};
      fila([g.nombre, g.descripcion || '', g.moneda, Number(g.monto) || 0, g.moneda === base ? 1 : (r.tasa || ''), r.monto_bob || 0,
        g.aplica_a === 'TODOS' || !g.aplica_a || !g.aplica_a.length ? 'Todos' : [].concat(g.aplica_a).join(', '),
        NOMBRES_METODO[r.metodo_reparto] || '', g.estado === 'PAGADO' ? 'Pagado' : 'Estimado'],
        [null, null, null, FORMATO_NUMERO, FORMATO_TASA, FORMATO_NUMERO]);
    });
    estilo(fila(['Total de gastos', '', '', '', '', '', '', '', ''], []), E.total);
    filas[filas.length - 1][5] = redondear(tot.gastos_bob || 0, FORMATO_NUMERO); formatos[(filas.length - 1) + ',5'] = FORMATO_NUMERO;
  }

  // ---------- Productos: mismas columnas y orden que en el sistema ----------
  fila([]);
  estilo(fila(['Productos: costo de adquisición']), E.seccion);
  // [id, título, valor(it, r), formato, total del pie (r) ]
  const defs = [
    ['unidCaja', 'Unid./caja', (it, r) => r.unid_caja, FORMATO_ENTERO],
    ['precio', 'Precio por unidad', (it, r) => r.precio_unit_moneda, null],
    ['subtotal', 'Subtotal compra', (it, r) => r.precio_unit_moneda * r.unidades, null],
    ['subtotal', 'Subtotal compra (Bs)', (it, r) => r.valor_compra_bob, FORMATO_NUMERO, r => r.valor_compra_bob],
    ['margen', 'Margen sugerido', (it, r) => etiquetaMargenItem(r), null],
    ['compra', 'Compra/u (Bs)', (it, r) => r.compra_unit_bob, FORMATO_NUMERO],
    ['asignado', 'Gastos asignados (Bs)', (it, r) => r.gasto_asignado_bob, FORMATO_NUMERO, r => r.gasto_asignado_bob],
    ['gastos', 'Gastos/u (Bs)', (it, r) => r.gasto_unit_bob, FORMATO_NUMERO],
    ['gastos', 'Aumento %', (it, r) => (r.aumento_pct === null || r.aumento_pct === undefined ? '' : r.aumento_pct), FORMATO_PORCENTAJE],
    ['costo', 'Costo/u (Bs)', (it, r) => r.costo_unit_bob, FORMATO_NUMERO],
    ['sugerido', 'Precio sugerido/u (Bs)', (it, r) => r.costo_margen_bob, FORMATO_NUMERO],
    ['costoTotal', 'Costo total sin margen (Bs)', (it, r) => r.costo_total_bob, FORMATO_NUMERO, r => r.costo_total_bob],
    ['sugeridoTotal', 'Precio sugerido total (Bs)', (it, r) => r.costo_margen_total_bob, FORMATO_NUMERO, r => r.costo_margen_total_bob || 0],
    ['mercado', 'Mercado (Bs)', (it, r) => (r.precio_mercado_bob === null || r.precio_mercado_bob === undefined ? '' : r.precio_mercado_bob), FORMATO_NUMERO]
  ].filter(c => col[c[0]]);

  const filaEncabezado = fila(['#', 'Código', 'Producto', 'Marca', 'Cantidad', 'Unidades'].concat(defs.map(c => c[1])));
  estilo(filaEncabezado, E.encabezado);
  const colCosto = defs.findIndex(c => c[1] === 'Costo/u (Bs)');
  const sumas = defs.map(() => 0);
  d.items.forEach((it, i) => {
    const r = d.resultados[i] || {};
    const cajas = Math.round((r.cajas || 0) * 100) / 100;
    const cantidad = it.cantidad_por === 'UNIDAD'
      ? fmt(r.unidades, 0) + ' unidades (' + String(cajas).replace('.', ',') + ' cajas)'
      : String(cajas).replace('.', ',') + ' caja' + (cajas === 1 ? '' : 's') + ' × ' + fmt(r.unid_caja, 0) + ' = ' + fmt(r.unidades, 0) + ' u.';
    const valores = [i + 1, it.codigo, it.nombre, it.marca || '', cantidad, r.unidades || 0];
    const fmts = [null, null, null, null, null, FORMATO_ENTERO];
    defs.forEach((c, k) => {
      let v = c[2](it, r);
      if (v === null || v === undefined || (typeof v === 'number' && isNaN(v))) v = '';
      valores.push(v);
      // Precio y subtotal en la moneda del producto llevan la moneda en el formato (ej. 2,30 USD).
      fmts.push(c[3] || (typeof v === 'number' ? '#,##0.00 "' + r.moneda_precio + '"' : null));
      if (c[4]) sumas[k] += c[4](r) || 0;
    });
    const rf = fila(valores, fmts);
    estilo(rf, Object.assign({}, E.celda, i % 2 ? E.alterna : {}));
    if (colCosto !== -1) estilo(rf, E.destacado, 6 + colCosto, 6 + colCosto);
  });
  const filaTotales = ['', '', 'Totales del pedido', '', '', tot.unidades || 0].concat(defs.map((c, k) => (c[4] ? sumas[k] : '')));
  estilo(fila(filaTotales, [null, null, null, null, null, FORMATO_ENTERO].concat(defs.map(c => (c[4] ? FORMATO_NUMERO : null)))), E.total);

  // ---------- Notas ----------
  if (sec.notas) {
    fila([]);
    estilo(fila(['Subtotal compra = unidades × precio por unidad, sin otros costos. Gastos asignados = parte de los gastos de importación que le toca a cada producto (suman el total de gastos). Gastos/u = gastos asignados ÷ unidades.']), E.nota);
    estilo(fila(['Costo/u = compra/u + gastos/u. Costo total sin margen = costo/u × unidades.' +
      (col.sugerido || col.sugeridoTotal ? ' Precio sugerido = costo/u + margen sugerido; el margen no cambia el costo.' : '')]), E.nota);
  }

  // ---------- Armar la hoja ----------
  const hoja = XLSX.utils.aoa_to_sheet(filas);
  Object.keys(formatos).forEach(k => {
    const [r, c] = k.split(',').map(Number);
    const celda = hoja[XLSX.utils.encode_cell({ r, c })];
    if (celda && celda.t === 'n') celda.z = formatos[k];
  });
  Object.keys(estilos).forEach(k => {
    const [r, c] = k.split(',').map(Number);
    const ref = XLSX.utils.encode_cell({ r, c });
    if (!hoja[ref]) hoja[ref] = { t: 's', v: '' };
    hoja[ref].s = estilos[k];
  });
  hoja['!rows'] = filas.map((f, r) => (r === filaEncabezado ? { hpt: 32 } : null));
  hoja['!rows'] = hoja['!rows'].map(x => x || {});
  anchos[2] = Math.max(anchos[2] || 0, 30);
  hoja['!cols'] = anchos.map(w => ({ wch: w }));
  const ultimaCol = 5 + defs.length;
  hoja['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: filaEncabezado, c: 0 }, e: { r: filaEncabezado + d.items.length, c: ultimaCol } }) };
  hoja['!freeze'] = { xSplit: 0, ySplit: filaEncabezado + 1 };

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, l.id);
  XLSX.writeFile(libro, l.id + '.xlsx');
  aviso('Excel descargado: ' + l.id + '.xlsx', 'exito');
}

function etiquetaMargenItem(r) {
  if (!r || !r.margen_tipo) return '';
  return textoMargenCorto(r.margen_tipo, r.margen_valor) + (r.margen_propio ? ' (propio)' : ' (de la lista)');
}

function textoMargenCorto(tipo, valor) {
  const v = fmt(valor, 2).replace(/,00$/, '');
  return ({ RECARGO: 'Recargo ' + v + ' %', MARGEN: 'Margen ' + v + ' %', MONTO: 'Monto ' + v + ' Bs por unidad', MANUAL: 'Manual ' + fmt(valor) + ' Bs' })[tipo] || tipo;
}
