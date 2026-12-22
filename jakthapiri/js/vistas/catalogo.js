/**
 * Jakthapiri — catálogo general de productos: búsqueda, alta, edición y carga masiva desde Excel o CSV.
 */
import { api } from '../api.js?v=20261222b';
import { cargarProductos } from '../productos.js?v=20261222b';
import { h, agregar, vaciar, fmt, campo, selector, entrada, entradaNumero, modal, aviso, avisoError, etiqueta, botonAccion, conRetardo } from '../ui.js?v=20261222b';

const CAMPOS = [
  ['codigo', 'Código', 'texto'], ['nombre', 'Nombre', 'texto'], ['marca', 'Marca', 'texto'], ['categoria', 'Categoría', 'categoria'],
  ['usos', 'Usos / profesiones', 'texto'], ['unidad', 'Unidad', 'unidad'], ['unid_paquete', 'Unid. por paquete', 'num'],
  ['unid_caja', 'Unid. por caja', 'num'], ['barras_unidad', 'Cód. barras unidad', 'texto'], ['barras_paquete', 'Cód. barras paquete', 'texto'],
  ['barras_caja', 'Cód. barras caja', 'texto'], ['caja_ancho_cm', 'Caja ancho (cm)', 'num'], ['caja_alto_cm', 'Caja alto (cm)', 'num'],
  ['caja_prof_cm', 'Caja profundidad (cm)', 'num'], ['peso_caja_kg', 'Peso caja (kg)', 'num'], ['descripcion', 'Descripción', 'largo'],
  ['caracteristicas', 'Características', 'largo'], ['ficha_tecnica', 'Ficha técnica (enlace)', 'texto']
];
const OBLIGATORIOS = ['codigo', 'nombre', 'marca', 'unidad', 'unid_caja'];

export async function vistaCatalogo(contenedor, params, ctx) {
  const p = ctx.permisos;
  const estado = { texto: '', categoria: '', incluirInactivos: false, pagina: 1 };
  const cuerpo = h('div');
  const paginacion = h('div', { class: 'paginacion' });

  const texto = entrada('', { placeholder: 'Buscar por código, nombre, marca, categoría o código de barras', style: { minWidth: '200px', flex: '1' } });
  const categoria = selector([{ valor: '', texto: 'Todas las categorías' }].concat(ctx.catalogos.categorias.map(c => ({ valor: c.nombre, texto: c.nombre }))), '');
  const inactivos = h('input', { type: 'checkbox' });
  texto.addEventListener('input', conRetardo(() => { estado.texto = texto.value; estado.pagina = 1; cargar(); }, 350));
  categoria.addEventListener('change', () => { estado.categoria = categoria.value; estado.pagina = 1; cargar(); });
  inactivos.addEventListener('change', () => { estado.incluirInactivos = inactivos.checked; estado.pagina = 1; cargar(); });

  agregar(contenedor, 
    h('div', { class: 'barra-titulo' },
      h('h1', null, 'Catálogo de productos'),
      h('div', { class: 'espacio' }),
      p.catalogoImportar ? h('button', { class: 'boton', type: 'button', onclick: () => importar(ctx, cargar) }, 'Importar desde Excel o CSV') : null,
      p.catalogoAgregar ? h('button', { class: 'boton primario', type: 'button', onclick: () => formularioProducto(ctx, null, cargar) }, '+ Nuevo producto') : null),
    h('div', { class: 'tarjeta' },
      h('div', { class: 'fila', style: { marginBottom: '12px' } }, texto, categoria,
        p.catalogoEditar ? h('label', { class: 'check' }, inactivos, 'Incluir desactivados') : null),
      cuerpo, paginacion));

  async function cargar() {
    vaciar(cuerpo).appendChild(h('div', { class: 'tabla-vacia' }, 'Cargando…'));
    const r = await api('productosListar', Object.assign({ porPagina: 50 }, estado));
    vaciar(cuerpo);
    vaciar(paginacion);
    if (!r.productos.length) {
      cuerpo.appendChild(h('div', { class: 'tabla-vacia' }, estado.texto || estado.categoria ? 'No hay productos con esos filtros.' : 'El catálogo está vacío. Agrega productos uno a uno o impórtalos desde Excel.'));
      return;
    }
    cuerpo.appendChild(h('div', { class: 'tabla-contenedor' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Código'), h('th', null, 'Nombre'), h('th', null, 'Marca'), h('th', null, 'Categoría'),
        h('th', null, 'Unidad'), h('th', { class: 'num' }, 'Unid./caja'), h('th', { class: 'num' }, 'Peso caja (kg)'), h('th', { class: 'num' }, 'Vol. caja (m³)'),
        h('th', null, 'Estado'), h('th'))),
      h('tbody', null, r.productos.map(prod => h('tr', null,
        h('td', { class: 'mono fuerte' }, prod.codigo), h('td', null, prod.nombre), h('td', null, prod.marca || '—'),
        h('td', null, prod.categoria || '—'), h('td', null, prod.unidad), h('td', { class: 'num' }, fmt(prod.unid_caja, 0)),
        h('td', { class: 'num' }, prod.peso_caja_kg === '' ? '—' : fmt(prod.peso_caja_kg, 2)),
        h('td', { class: 'num' }, prod.volumen_caja_m3 === '' ? '—' : fmt(prod.volumen_caja_m3, 4)),
        h('td', null, etiqueta(prod.activo ? 'ACTIVO' : 'INACTIVO')),
        h('td', null, h('div', { class: 'fila', style: { flexWrap: 'nowrap' } },
          h('button', { class: 'boton chico', type: 'button', onclick: () => formularioProducto(ctx, prod, cargar) }, p.catalogoEditar ? 'Editar' : 'Ver'),
          p.catalogoEditar ? botonAccion(prod.activo ? 'Desactivar' : 'Activar', 'chico', async () => {
            const res = await api('productoCambiarEstado', { id: prod.id, activo: !prod.activo });
            aviso(res.mensaje, 'exito');
            cargarProductos(true).catch(() => {});
            await cargar();
          }) : null))))))));
    agregar(paginacion, 
      h('span', { class: 'chico suave' }, r.total + ' productos · página ' + r.pagina + ' de ' + r.paginas),
      h('button', { class: 'boton chico', type: 'button', disabled: r.pagina <= 1, onclick: () => { estado.pagina--; cargar(); } }, '← Anterior'),
      h('button', { class: 'boton chico', type: 'button', disabled: r.pagina >= r.paginas, onclick: () => { estado.pagina++; cargar(); } }, 'Siguiente →'));
  }

  await cargar();
}

/** Formulario de alta (prod = null) o edición. Si no puede editar, se muestra solo para ver. */
function formularioProducto(ctx, prod, alGuardar) {
  const c = ctx.catalogos;
  const soloVer = prod && !ctx.permisos.catalogoEditar;
  const controles = {};
  const unidades = c.unidades.slice();
  if (prod && prod.unidad && unidades.indexOf(prod.unidad) === -1) unidades.push(prod.unidad);

  const campos = CAMPOS.map(([clave, rotulo, tipo]) => {
    const valor = prod ? prod[clave] : '';
    let control;
    if (tipo === 'unidad') control = selector([{ valor: '', texto: '— Elige —' }].concat(unidades), valor || '');
    else if (tipo === 'categoria') control = entrada(valor, { list: 'jk-cat-catalogo' });
    else if (tipo === 'num') control = entradaNumero(valor);
    else if (tipo === 'largo') control = h('textarea', { rows: 2 }, valor || '');
    else control = entrada(valor);
    if (soloVer) control.disabled = true;
    controles[clave] = control;
    return campo(rotulo + (OBLIGATORIOS.indexOf(clave) !== -1 ? ' *' : ''), control, null, tipo === 'largo' || clave === 'nombre' ? 'ancho-2' : '');
  });

  modal({
    titulo: prod ? (soloVer ? 'Producto ' : 'Editar producto ') + prod.codigo : 'Nuevo producto',
    ancho: true,
    contenido: h('div', null,
      h('datalist', { id: 'jk-cat-catalogo' }, c.categorias.map(x => h('option', { value: x.nombre }))),
      h('p', { class: 'chico suave', style: { marginTop: 0 } },
        'Obligatorios: código, nombre, marca, unidad y unidades por caja. El volumen se calcula solo con las medidas de la caja.' +
        (prod && prod.volumen_caja_m3 !== '' ? ' Volumen actual: ' + fmt(prod.volumen_caja_m3, 6) + ' m³.' : '')),
      h('div', { class: 'rejilla' }, campos)),
    acciones: soloVer ? [{ texto: 'Cerrar' }] : [
      { texto: 'Cancelar' },
      {
        texto: prod ? 'Guardar cambios' : 'Crear producto', clase: 'primario', onClick: async () => {
          const datos = {};
          Object.keys(controles).forEach(k => { datos[k] = controles[k].value; });
          const r = prod ? await api('productoEditar', Object.assign({ id: prod.id }, datos)) : await api('productoCrear', datos);
          aviso((prod ? 'Producto guardado: ' : 'Producto creado: ') + r.codigo, 'exito');
          if (r.avisos && r.avisos.length) aviso(r.avisos.join(' '));
          await ctx.recargarCatalogos();
          cargarProductos(true).catch(() => {});
          await alGuardar();
          return true;
        }
      }
    ]
  });
}

/* ---------- Importación ---------- */

function importar(ctx, alTerminar) {
  const archivo = h('input', { type: 'file', accept: '.xlsx,.xls,.csv' });
  const actualizar = h('input', { type: 'checkbox' });
  const resultado = h('div');
  let filas = null;
  let revisado = null;

  const botonConfirmar = h('button', { class: 'boton primario', type: 'button', disabled: true }, 'Confirmar importación');
  archivo.addEventListener('change', () => { filas = null; revisado = null; botonConfirmar.disabled = true; vaciar(resultado); });
  actualizar.addEventListener('change', () => { if (revisado) pintar(revisado); });

  async function leer() {
    if (!window.XLSX) throw new Error('No se pudo cargar el lector de Excel. Revisa tu conexión y recarga la página.');
    const f = archivo.files[0];
    if (!f) throw new Error('Elige un archivo primero.');
    const libro = XLSX.read(await f.arrayBuffer(), { type: 'array', raw: true });
    const hoja = libro.Sheets[libro.SheetNames[0]];
    return XLSX.utils.sheet_to_json(hoja, { defval: '', raw: true });
  }

  function pintar(r) {
    const n = r.conteo;
    const seGuardaran = n.nuevas + (actualizar.checked ? n.actualizaciones : 0);
    agregar(vaciar(resultado), 
      h('div', { class: 'indicadores' },
        [['Nuevas', n.nuevas], ['Actualizan un producto', n.actualizaciones], ['Con error', n.errores], ['Omitidas', n.omitidas]]
          .map(([t, v]) => h('div', { class: 'indicador' }, h('div', { class: 'rotulo' }, t), h('div', { class: 'valor' }, String(v))))),
      r.columnasDesconocidas && r.columnasDesconocidas.length
        ? h('div', { class: 'mensaje aviso' }, 'Columnas que no se importan: ' + r.columnasDesconocidas.join(', ') + '.') : null,
      r.vistaPrevia
        ? h('div', { class: 'mensaje info' }, 'Vista previa: todavía no se guardó nada. Al confirmar se guardarán ' + seGuardaran + ' filas' +
          (n.errores ? '; las filas con error se omiten (corrígelas en el archivo y vuelve a importarlo).' : '.'))
        : h('div', { class: 'mensaje exito' }, 'Importación terminada.'),
      h('div', { class: 'tabla-contenedor', style: { maxHeight: '360px', overflowY: 'auto' } }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Fila'), h('th', null, 'Estado'), h('th', null, 'Código'), h('th', null, 'Nombre'), h('th', null, 'Detalle'))),
        h('tbody', null, r.filas.map(f => h('tr', null,
          h('td', { class: 'num' }, f.fila), h('td', null, etiqueta(f.estado)), h('td', { class: 'mono' }, f.codigo || '—'), h('td', null, f.nombre || '—'),
          h('td', { class: 'chico' },
            f.errores.map(e => h('div', { style: { color: 'var(--peligro)' } }, e)),
            f.avisos.map(a => h('div', { class: 'suave' }, a)))))))));
    botonConfirmar.disabled = !r.vistaPrevia || seGuardaran === 0;
  }

  const botonRevisar = botonAccion('Revisar archivo', '', async () => {
    filas = await leer();
    revisado = await api('productosImportarRevisar', { filas });
    pintar(revisado);
  });

  botonConfirmar.addEventListener('click', async () => {
    botonConfirmar.disabled = true;
    try {
      const r = await api('productosImportarConfirmar', { filas, actualizarExistentes: actualizar.checked });
      revisado = null;
      pintar(r);
      aviso('Importación terminada: ' + r.conteo.nuevas + ' nuevas, ' + r.conteo.actualizaciones + ' actualizadas.', 'exito');
      await ctx.recargarCatalogos();
          cargarProductos(true).catch(() => {});
      await alTerminar();
    } catch (err) {
      avisoError(err);
      botonConfirmar.disabled = false;
    }
  });

  const botonPlantilla = botonAccion('Descargar plantilla', '', async () => {
    if (!window.XLSX) throw new Error('No se pudo cargar el lector de Excel. Revisa tu conexión y recarga la página.');
    const r = await api('productosPlantilla');
    const hoja = XLSX.utils.json_to_sheet([r.ejemplo], { header: r.columnas.map(c => c.etiqueta) });
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'Productos');
    XLSX.writeFile(libro, 'plantilla-productos-jakthapiri.xlsx');
  });

  modal({
    titulo: 'Importar productos desde Excel o CSV',
    ancho: true,
    contenido: h('div', null,
      h('ol', { class: 'chico', style: { marginTop: 0, paddingLeft: '18px' } },
        h('li', null, 'Descarga la plantilla y llénala (la primera fila son los títulos; borra la fila de ejemplo).'),
        h('li', null, 'Elige el archivo y pulsa "Revisar archivo": verás qué filas son nuevas, cuáles actualizan un producto y cuáles tienen error.'),
        h('li', null, 'Si todo está bien, pulsa "Confirmar importación".')),
      h('div', { class: 'fila', style: { marginBottom: '12px' } }, botonPlantilla, archivo, botonRevisar),
      h('label', { class: 'check', style: { marginBottom: '12px' } }, actualizar,
        'Actualizar los productos cuyo código ya existe (las celdas vacías no borran datos)'),
      resultado),
    acciones: [{ texto: 'Cerrar' }, { elemento: botonConfirmar }]
  });
}
