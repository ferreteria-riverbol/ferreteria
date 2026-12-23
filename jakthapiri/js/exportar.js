/**
 * Jakthapiri — descargar una lista en PDF o Excel, eligiendo qué columnas y secciones incluir.
 *
 * columnasProducto() define cada columna de precios una sola vez: el PDF y el Excel usan la misma lista.
 */
import { h, modal, aviso, fmt, fmtFecha, NOMBRES_METODO } from './ui.js?v=20261222l';
import { descargarPdfLista } from './pdf.js?v=20261222l';

const CLAVE_PREFERENCIAS = 'jk_exportar_v1';

/** Columnas de precios que se pueden elegir. Las de identificación (código, producto, cantidad) van siempre. */
export const COLUMNAS = [
  { id: 'precio', titulo: 'Precio por unidad', ayuda: 'en la moneda de compra', defecto: true },
  { id: 'subtotal', titulo: 'Subtotal compra', ayuda: 'unidades × precio, sin otros costos', defecto: true },
  { id: 'compra', titulo: 'Compra/u (Bs)', ayuda: 'precio por unidad en bolivianos', defecto: true },
  { id: 'asignado', titulo: 'Gastos asignados (Bs)', ayuda: 'parte de los gastos que le toca al producto', defecto: true },
  { id: 'gastos', titulo: 'Gastos/u (Bs)', ayuda: 'gastos asignados ÷ unidades, y % de aumento', defecto: true },
  { id: 'costo', titulo: 'Costo/u (Bs)', ayuda: 'compra + gastos, por unidad', defecto: true },
  { id: 'sugerido', titulo: 'Precio sugerido/u (Bs)', ayuda: 'costo + margen sugerido', defecto: true },
  { id: 'costoTotal', titulo: 'Costo total sin margen (Bs)', ayuda: 'de toda la cantidad', defecto: true },
  { id: 'sugeridoTotal', titulo: 'Precio sugerido total (Bs)', ayuda: 'de toda la cantidad', defecto: true },
  { id: 'mercado', titulo: 'Precio de mercado (Bs)', ayuda: 'si lo cargaste', defecto: false }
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
            onclick: () => COLUMNAS.forEach(c => { casillas['columnas:' + c.id].checked = ['precio', 'subtotal', 'compra', 'asignado', 'gastos', 'costo', 'costoTotal'].indexOf(c.id) !== -1; })
          }, 'Solo costos'))),
      h('div', null,
        h('h3', null, 'Secciones'),
        SECCIONES.map(s => casilla('secciones', s)),
        h('p', { class: 'chico suave' }, 'El PDF sale en tamaño carta horizontal. El Excel trae los números como números, listos para sumar o filtrar.'))),
    acciones: [
      { texto: 'Cancelar' },
      { texto: 'Descargar Excel', onClick: () => descargar('excel') },
      { texto: 'Descargar PDF', clase: 'primario', onClick: () => descargar('pdf') }
    ]
  });
}

/* ---------- Excel ---------- */

const FORMATO_NUMERO = '#,##0.00';
const FORMATO_TASA = '#,##0.0000';
const FORMATO_ENTERO = '#,##0';

/** Hoja de cálculo a partir de filas; formatos: { columna: formato } aplicado a las filas de datos. */
function hojaDesdeFilas(XLSX, filas, formatos, anchos) {
  const hoja = XLSX.utils.aoa_to_sheet(filas);
  const rango = XLSX.utils.decode_range(hoja['!ref']);
  for (let r = 1; r <= rango.e.r; r++) {
    Object.keys(formatos).forEach(c => {
      const celda = hoja[XLSX.utils.encode_cell({ r, c: Number(c) })];
      if (celda && celda.t === 'n') celda.z = formatos[c];
    });
  }
  hoja['!cols'] = anchos.map(w => ({ wch: w }));
  return hoja;
}

export function descargarExcelLista(d, seleccion) {
  const XLSX = window.XLSX;
  if (!XLSX) throw new Error('No se pudo cargar la biblioteca de Excel. Revisa tu conexión y recarga la página.');
  const col = seleccion.columnas;
  const sec = seleccion.secciones;
  const l = d.lista;
  const base = l.monedaBase || 'BOB';
  const tot = d.totales || {};
  const libro = XLSX.utils.book_new();

  // ---------- Hoja "Lista" ----------
  const monedas = {};
  monedas[d.cab.moneda_compra] = true;
  d.items.forEach(it => { monedas[it.moneda_precio] = true; });
  d.gastos.forEach(g => { monedas[g.moneda] = true; });
  const filasLista = [
    ['Lista de importación', l.id],
    ['Nombre', d.cab.nombre || ''],
    ['Estado', ({ BORRADOR: 'Borrador', CERRADA: 'Terminada', ANULADA: 'Anulada' })[l.estado] || l.estado],
    ['Proveedor', d.cab.proveedor || ''],
    ['País de origen', d.cab.pais_origen || ''],
    ['Fecha de la lista', fmtFecha(d.cab.fecha)],
    ['Moneda de compra', d.cab.moneda_compra],
    ['Método de reparto', NOMBRES_METODO[d.cab.metodo_reparto] || d.cab.metodo_reparto],
    ['Margen sugerido', textoMargenCorto(d.cab.margen_tipo, d.cab.margen_valor)],
    ['Notas', d.cab.notas || '']
  ];
  Object.keys(monedas).filter(m => m && m !== base).forEach(m => filasLista.push(['Tipo de cambio ' + m + ' (Bs por 1 ' + m + ')', Number(d.tasas[m]) || '']));
  if (sec.resumen) {
    filasLista.push([], ['Resumen', '']);
    filasLista.push(['Productos', tot.items], ['Unidades', tot.unidades], ['Cajas', Math.round((tot.cajas || 0) * 100) / 100]);
    if (col.subtotal || col.compra) filasLista.push(['Total compra (Bs)', tot.compra_bob]);
    if (col.asignado || col.gastos || col.costo || col.costoTotal) filasLista.push(['Gastos de importación (Bs)', tot.gastos_bob]);
    if (col.costo || col.costoTotal) filasLista.push(['Costo total sin margen (Bs)', tot.costo_bob], ['Factor de importación', tot.factor_importacion || '']);
    if (col.sugerido || col.sugeridoTotal) filasLista.push(['Precio sugerido total (Bs)', d.resultados.reduce((a, r) => a + (r && r.costo_margen_total_bob ? r.costo_margen_total_bob : 0), 0)]);
  }
  filasLista.push([], ['Generado', new Date().toLocaleString('es-BO') + (d.usuario ? ' por ' + d.usuario : '')]);
  const hojaLista = XLSX.utils.aoa_to_sheet(filasLista);
  Object.keys(hojaLista).forEach(k => { if (k[0] !== '!' && k[0] === 'B' && hojaLista[k].t === 'n') hojaLista[k].z = FORMATO_NUMERO; });
  hojaLista['!cols'] = [{ wch: 34 }, { wch: 48 }];
  XLSX.utils.book_append_sheet(libro, hojaLista, 'Lista');

  // ---------- Hoja "Productos" ----------
  const enc = ['N°', 'Código', 'Producto', 'Marca', 'Cantidad', 'Por', 'Unidades', 'Unid./caja', 'Cajas'];
  const anchos = [5, 14, 36, 14, 10, 10, 10, 10, 8];
  const formatos = { 4: '#,##0.##', 6: FORMATO_ENTERO, 7: FORMATO_ENTERO, 8: '#,##0.##' };
  const agregarCol = (titulo, ancho, formato) => { if (formato) formatos[enc.length] = formato; enc.push(titulo); anchos.push(ancho); };
  if (col.precio) { agregarCol('Precio por unidad', 14, FORMATO_NUMERO); agregarCol('Moneda del precio', 10); }
  if (col.subtotal) { agregarCol('Subtotal compra (moneda)', 16, FORMATO_NUMERO); agregarCol('Subtotal compra (Bs)', 16, FORMATO_NUMERO); }
  if (col.compra) agregarCol('Compra/u (Bs)', 13, FORMATO_NUMERO);
  if (col.asignado) agregarCol('Gastos asignados (Bs)', 16, FORMATO_NUMERO);
  if (col.gastos) { agregarCol('Gastos/u (Bs)', 13, FORMATO_NUMERO); agregarCol('Aumento (%)', 11, FORMATO_NUMERO); }
  if (col.costo) agregarCol('Costo/u (Bs)', 13, FORMATO_NUMERO);
  if (col.sugerido) agregarCol('Precio sugerido/u (Bs)', 16, FORMATO_NUMERO);
  if (col.costoTotal) agregarCol('Costo total sin margen (Bs)', 18, FORMATO_NUMERO);
  if (col.sugeridoTotal) agregarCol('Precio sugerido total (Bs)', 18, FORMATO_NUMERO);
  if (col.mercado) agregarCol('Precio de mercado (Bs)', 15, FORMATO_NUMERO);

  const sumas = {};
  const filas = d.items.map((it, i) => {
    const r = d.resultados[i] || {};
    const fila = [i + 1, it.codigo, it.nombre, it.marca || '', Number(String(it.cantidad).replace(',', '.')) || 0,
      it.cantidad_por === 'UNIDAD' ? 'Unidades' : 'Cajas', r.unidades || 0, r.unid_caja || 0, Math.round((r.cajas || 0) * 100) / 100];
    const poner = (valor, clave) => { fila.push(valor === null || valor === undefined ? '' : valor); if (clave && typeof valor === 'number') sumas[fila.length - 1] = (sumas[fila.length - 1] || 0) + valor; };
    if (col.precio) { poner(r.precio_unit_moneda); poner(r.moneda_precio); }
    if (col.subtotal) { poner(r.precio_unit_moneda * r.unidades); poner(r.valor_compra_bob, true); }
    if (col.compra) poner(r.compra_unit_bob);
    if (col.asignado) poner(r.gasto_asignado_bob, true);
    if (col.gastos) { poner(r.gasto_unit_bob); poner(r.aumento_pct); }
    if (col.costo) poner(r.costo_unit_bob);
    if (col.sugerido) poner(r.costo_margen_bob);
    if (col.costoTotal) poner(r.costo_total_bob, true);
    if (col.sugeridoTotal) poner(r.costo_margen_total_bob, true);
    if (col.mercado) poner(r.precio_mercado_bob);
    return fila;
  });
  const total = enc.map((_, c) => (c === 2 ? 'Totales' : c === 6 ? (tot.unidades || 0) : (sumas[c] !== undefined ? sumas[c] : '')));
  const hojaProd = hojaDesdeFilas(XLSX, [enc].concat(filas, [total]), formatos, anchos);
  hojaProd['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: filas.length, c: enc.length - 1 } }) };
  XLSX.utils.book_append_sheet(libro, hojaProd, 'Productos');

  // ---------- Hoja "Gastos" ----------
  if (sec.gastos) {
    const filasG = d.gastos.map((g, i) => {
      const r = d.resGastos[i] || {};
      return [g.nombre, g.descripcion || '', g.moneda, Number(g.monto) || 0, g.moneda === base ? 1 : (r.tasa || ''), r.monto_bob || 0,
        g.aplica_a === 'TODOS' || !g.aplica_a || !g.aplica_a.length ? 'Todos' : [].concat(g.aplica_a).join(', '),
        NOMBRES_METODO[r.metodo_reparto] || '', g.estado === 'PAGADO' ? 'Pagado' : 'Estimado'];
    });
    const totalG = ['Total de gastos', '', '', '', '', filasG.reduce((a, f) => a + (Number(f[5]) || 0), 0), '', '', ''];
    const hojaG = hojaDesdeFilas(XLSX,
      [['Gasto', 'Descripción', 'Moneda', 'Monto', 'Tipo de cambio', 'Monto (Bs)', 'Aplica a', 'Reparto', 'Estado']].concat(filasG, [totalG]),
      { 3: FORMATO_NUMERO, 4: FORMATO_TASA, 5: FORMATO_NUMERO }, [30, 24, 9, 13, 13, 14, 20, 12, 10]);
    XLSX.utils.book_append_sheet(libro, hojaG, 'Gastos');
  }

  XLSX.writeFile(libro, l.id + '.xlsx');
  aviso('Excel descargado: ' + l.id + '.xlsx', 'exito');
}

function textoMargenCorto(tipo, valor) {
  const v = fmt(valor, 2).replace(/,00$/, '');
  return ({ RECARGO: 'Recargo ' + v + ' %', MARGEN: 'Margen ' + v + ' %', MONTO: 'Monto ' + v + ' Bs por unidad' })[tipo] || tipo;
}
