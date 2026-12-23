/**
 * Jakthapiri — configuración: nombres de gasto, categorías, monedas, unidades y ajustes generales.
 * Cada sección aparece según los permisos del usuario.
 */
import { api } from '../api.js?v=20261222l';
import { h, agregar, vaciar, campo, entrada, modal, aviso, etiqueta, botonAccion, NOMBRES_METODO, NOMBRES_MARGEN } from '../ui.js?v=20261222l';

export async function vistaConfiguracion(contenedor, params, ctx) {
  const p = ctx.permisos;
  let cat = await api('catalogosObtener', { incluirInactivos: true });

  const zonas = {
    gastos: h('div', { class: 'tarjeta' }),
    categorias: h('div', { class: 'tarjeta' }),
    monedas: p.configEditar ? h('div', { class: 'tarjeta' }) : null,
    unidades: p.configEditar ? h('div', { class: 'tarjeta' }) : null,
    ajustes: p.configEditar ? h('div', { class: 'tarjeta' }) : null
  };
  agregar(contenedor, h('div', { class: 'barra-titulo' }, h('h1', null, 'Configuración')),
    zonas.gastos, zonas.categorias, zonas.monedas, zonas.unidades, zonas.ajustes);

  async function recargar() {
    cat = await api('catalogosObtener', { incluirInactivos: true });
    await ctx.recargarCatalogos();
    dibujarTodo();
  }

  /* ---------- Nombres de gasto ---------- */
  function dibujarGastos() {
    const nuevo = entrada('', { placeholder: 'Nuevo nombre de gasto' });
    agregar(vaciar(zonas.gastos), 
      h('div', { class: 'tarjeta-titulo' }, h('h2', null, 'Nombres de gasto'),
        h('span', { class: 'chico suave' }, 'Aparecen para elegir en todas las listas.')),
      p.nombresGastoAgregar ? h('div', { class: 'fila', style: { marginBottom: '12px' } }, nuevo, botonAccion('Agregar', 'primario', async () => {
        const r = await api('nombreGastoCrear', { nombre: nuevo.value });
        aviso(r.yaExistia ? 'Ese nombre ya existía: "' + r.nombre + '".' : 'Nombre agregado.', r.yaExistia ? 'info' : 'exito');
        await recargar();
      })) : null,
      tabla(['Nombre', 'Estado', ''], cat.nombresGasto.map(g => [
        g.nombre, etiqueta(g.activo ? 'ACTIVO' : 'INACTIVO'),
        p.nombresGastoEditar ? h('div', { class: 'fila', style: { flexWrap: 'nowrap' } },
          h('button', { class: 'boton chico', type: 'button', onclick: () => renombrar('Renombrar gasto', g.nombre, async n => { await api('nombreGastoGuardar', { id: g.id, nombre: n }); }) }, 'Renombrar'),
          botonAccion(g.activo ? 'Desactivar' : 'Activar', 'chico', async () => { await api('nombreGastoGuardar', { id: g.id, activo: !g.activo }); await recargar(); })) : null
      ])),
      p.nombresGastoEditar ? h('p', { class: 'chico suave', style: { margin: '8px 0 0' } }, 'Renombrar o desactivar un nombre no cambia las listas que ya lo usan.') : null);
  }

  /* ---------- Categorías ---------- */
  function dibujarCategorias() {
    agregar(vaciar(zonas.categorias), 
      h('div', { class: 'tarjeta-titulo' }, h('h2', null, 'Categorías de productos'),
        h('span', { class: 'chico suave' }, 'Se crean solas al guardar un producto con una categoría nueva.')),
      cat.categorias.length ? tabla(['Nombre', 'Estado', ''], cat.categorias.map(c => [
        c.nombre, etiqueta(c.activo ? 'ACTIVO' : 'INACTIVO'),
        p.catalogoEditar ? h('div', { class: 'fila', style: { flexWrap: 'nowrap' } },
          h('button', { class: 'boton chico', type: 'button', onclick: () => renombrar('Renombrar categoría', c.nombre, async n => {
            const r = await api('categoriaGuardar', { id: c.id, nombre: n });
            if (r.productosActualizados) aviso(r.productosActualizados + ' productos actualizados con el nombre nuevo.');
          }) }, 'Renombrar'),
          botonAccion(c.activo ? 'Desactivar' : 'Activar', 'chico', async () => { await api('categoriaGuardar', { id: c.id, activo: !c.activo }); await recargar(); })) : null
      ])) : h('div', { class: 'tabla-vacia' }, 'Todavía no hay categorías.'));
  }

  /* ---------- Monedas ---------- */
  function dibujarMonedas() {
    if (!zonas.monedas) return;
    agregar(vaciar(zonas.monedas), 
      h('div', { class: 'tarjeta-titulo' }, h('h2', null, 'Monedas'), h('div', { class: 'espacio' }),
        h('button', { class: 'boton chico primario', type: 'button', onclick: () => editarMoneda(null) }, '+ Moneda')),
      tabla(['Código', 'Nombre', 'Símbolo', 'Estado', ''], cat.monedas.map(m => [
        h('span', { class: 'mono fuerte' }, m.codigo), m.nombre, m.simbolo || '—', etiqueta(m.activo ? 'ACTIVO' : 'INACTIVO'),
        h('div', { class: 'fila', style: { flexWrap: 'nowrap' } },
          h('button', { class: 'boton chico', type: 'button', onclick: () => editarMoneda(m) }, 'Editar'),
          m.codigo === cat.monedaBase ? h('span', { class: 'chico suave' }, 'moneda base') :
            botonAccion(m.activo ? 'Desactivar' : 'Activar', 'chico', async () => { await api('monedaGuardar', { codigo: m.codigo, activo: !m.activo }); await recargar(); }))
      ])));
  }

  function editarMoneda(m) {
    const codigo = entrada(m ? m.codigo : '', { disabled: !!m, maxlength: 3, placeholder: 'USD', style: { textTransform: 'uppercase' } });
    const nombre = entrada(m ? m.nombre : '');
    const simbolo = entrada(m ? m.simbolo : '');
    modal({
      titulo: m ? 'Editar moneda ' + m.codigo : 'Nueva moneda',
      contenido: h('div', { class: 'rejilla' }, campo('Código ISO (3 letras)', codigo), campo('Nombre', nombre), campo('Símbolo', simbolo)),
      acciones: [{ texto: 'Cancelar' }, {
        texto: 'Guardar', clase: 'primario', onClick: async () => {
          await api('monedaGuardar', { codigo: codigo.value, nombre: nombre.value, simbolo: simbolo.value, activo: m ? m.activo : true });
          aviso('Moneda guardada.', 'exito');
          await recargar();
          return true;
        }
      }]
    });
  }

  /* ---------- Unidades ---------- */
  function dibujarUnidades() {
    if (!zonas.unidades) return;
    const texto = h('textarea', { rows: 3 }, cat.unidades.join(', '));
    agregar(vaciar(zonas.unidades), 
      h('div', { class: 'tarjeta-titulo' }, h('h2', null, 'Unidades de los productos')),
      campo('Unidades separadas por coma', texto, 'Se aceptan sin importar mayúsculas (SET, Set y set son la misma). No se puede quitar una unidad que usan productos.'),
      h('div', { class: 'fila', style: { marginTop: '10px' } }, botonAccion('Guardar unidades', 'primario', async () => {
        await api('unidadesGuardar', { unidades: texto.value.split(',') });
        aviso('Unidades guardadas.', 'exito');
        await recargar();
      })));
  }

  /* ---------- Ajustes generales ---------- */
  async function dibujarAjustes() {
    if (!zonas.ajustes) return;
    const filas = await api('configListar');
    const etiquetas = {
      nombre_sistema: 'Nombre del sistema',
      moneda_compra_defecto: 'Moneda de compra preseleccionada',
      horas_sesion: 'Horas que dura una sesión',
      metodo_reparto_defecto: 'Método de reparto por defecto',
      margen_tipo_defecto: 'Tipo de margen sugerido por defecto',
      margen_valor_defecto: 'Valor del margen sugerido por defecto',
      fuente_tc_principal: 'Fuente principal del tipo de cambio',
      url_pagina: 'Dirección de la página'
    };
    const opciones = {
      moneda_compra_defecto: cat.monedas.filter(m => m.activo && m.codigo !== cat.monedaBase).map(m => ({ valor: m.codigo, texto: m.codigo + ' — ' + m.nombre })),
      metodo_reparto_defecto: cat.metodosReparto.map(m => ({ valor: m, texto: NOMBRES_METODO[m] })),
      margen_tipo_defecto: cat.tiposMargen.filter(t => t !== 'MANUAL').map(t => ({ valor: t, texto: NOMBRES_MARGEN[t] })),
      fuente_tc_principal: [{ valor: 'BCB', texto: 'BCB (tabla oficial)' }, { valor: 'RESPALDO', texto: 'API de respaldo' }]
    };
    const editables = filas.filter(f => f.editable);
    agregar(vaciar(zonas.ajustes), 
      h('div', { class: 'tarjeta-titulo' }, h('h2', null, 'Ajustes generales')),
      h('div', { class: 'tabla-contenedor' }, h('table', null,
        h('tbody', null, editables.map(f => {
          let control;
          if (opciones[f.clave]) {
            control = h('select', null, opciones[f.clave].map(o => h('option', { value: o.valor, selected: o.valor === f.valor }, o.texto)));
          } else {
            control = entrada(f.valor);
          }
          return h('tr', null,
            h('td', { class: 'fuerte', style: { width: '32%' } }, etiquetas[f.clave] || f.clave, h('div', { class: 'chico suave' }, f.descripcion || '')),
            h('td', null, control),
            h('td', { style: { width: '1%' } }, botonAccion('Guardar', 'chico', async () => {
              await api('configGuardar', { clave: f.clave, valor: control.value });
              aviso('Ajuste guardado.', 'exito');
              await ctx.recargarCatalogos();
            })));
        })))));
  }

  function renombrar(titulo, actual, guardar) {
    const nombre = entrada(actual);
    modal({
      titulo,
      contenido: campo('Nombre nuevo', nombre),
      acciones: [{ texto: 'Cancelar' }, {
        texto: 'Guardar', clase: 'primario', onClick: async () => {
          await guardar(nombre.value);
          aviso('Nombre guardado.', 'exito');
          await recargar();
          return true;
        }
      }]
    });
  }

  function dibujarTodo() {
    dibujarGastos();
    dibujarCategorias();
    dibujarMonedas();
    dibujarUnidades();
  }

  dibujarTodo();
  await dibujarAjustes();
}

function tabla(encabezados, filas) {
  return h('div', { class: 'tabla-contenedor', style: { maxHeight: '420px', overflowY: 'auto' } }, h('table', null,
    h('thead', null, h('tr', null, encabezados.map(e => h('th', null, e)))),
    h('tbody', null, filas.map(celdas => h('tr', null, celdas.map(c => h('td', null, c)))))));
}
