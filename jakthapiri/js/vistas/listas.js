/**
 * Jakthapiri — listado de listas de importación y creación de una lista nueva.
 */
import { api } from '../api.js?v=20261222c';
import { h, agregar, vaciar, fmt, fmtFecha, campo, selector, entrada, entradaNumero, modal, etiqueta, botonAccion, conRetardo,
  NOMBRES_METODO, NOMBRES_MARGEN, AYUDA_MARGEN, hoyTexto, parseNum } from '../ui.js?v=20261222c';

export async function vistaListas(contenedor, params, ctx) {
  const filtros = { texto: '', estado: '' };
  const cuerpo = h('div');

  const texto = entrada('', { placeholder: 'Buscar por ID, nombre, proveedor o país', style: { minWidth: '200px', flex: '1', maxWidth: '420px' } });
  const estado = selector([{ valor: '', texto: 'Todos los estados' }, { valor: 'BORRADOR', texto: 'Borrador' },
    { valor: 'CERRADA', texto: 'Cerrada' }, { valor: 'ANULADA', texto: 'Anulada' }], '');
  const buscar = conRetardo(() => { filtros.texto = texto.value; cargar(); }, 400);
  texto.addEventListener('input', buscar);
  estado.addEventListener('change', () => { filtros.estado = estado.value; cargar(); });

  agregar(contenedor, 
    h('div', { class: 'barra-titulo' },
      h('h1', null, 'Listas de importación'),
      h('div', { class: 'espacio' }),
      ctx.permisos.listasEditar ? h('button', { class: 'boton primario', type: 'button', onclick: () => nuevaLista(ctx) }, '+ Nueva lista') : null),
    h('div', { class: 'tarjeta' },
      h('div', { class: 'fila', style: { marginBottom: '12px' } }, texto, estado),
      cuerpo));

  async function cargar() {
    vaciar(cuerpo).appendChild(h('div', { class: 'tabla-vacia' }, 'Cargando…'));
    const listas = await api('listasListar', filtros);
    vaciar(cuerpo);
    if (!listas.length) {
      cuerpo.appendChild(h('div', { class: 'tabla-vacia' },
        filtros.texto || filtros.estado ? 'No hay listas con esos filtros.' : 'Todavía no hay listas. Crea la primera con "Nueva lista".'));
      return;
    }
    const verGrupo = ctx.usuario.rol === 'ADMIN_GENERAL';
    cuerpo.appendChild(h('div', { class: 'tabla-contenedor' }, h('table', null,
      h('thead', null, h('tr', null,
        h('th', null, 'ID'), h('th', null, 'Nombre'), h('th', null, 'Proveedor'), h('th', null, 'Fecha'), h('th', null, 'Estado'),
        h('th', { class: 'num' }, 'Ítems'), h('th', { class: 'num' }, 'Cajas'), h('th', { class: 'num' }, 'Compra (Bs)'),
        h('th', { class: 'num' }, 'Gastos (Bs)'), h('th', { class: 'num' }, 'Costo total (Bs)'),
        verGrupo ? h('th', null, 'Grupo') : null, h('th', null, 'Creada por'))),
      h('tbody', null, listas.map(l => h('tr', { class: 'clic', onclick: () => { location.hash = '#/lista/' + l.id; } },
        h('td', { class: 'mono fuerte' }, l.id),
        h('td', null, l.nombre),
        h('td', null, l.proveedor || '—'),
        h('td', null, fmtFecha(l.fecha)),
        h('td', null, etiqueta(l.estado)),
        h('td', { class: 'num' }, l.total_items),
        h('td', { class: 'num' }, fmt(l.total_cajas, 0)),
        h('td', { class: 'num' }, fmt(l.total_compra_bob)),
        h('td', { class: 'num' }, fmt(l.total_gastos_bob)),
        h('td', { class: 'num fuerte' }, fmt(l.total_costo_bob)),
        verGrupo ? h('td', null, l.grupo) : null,
        h('td', null, l.creado_por)))))));
  }

  await cargar();
}

/** Ventana para crear una lista. Al crearla, abre el editor. */
async function nuevaLista(ctx) {
  const c = ctx.catalogos;
  const d = c.defectos;
  const nombre = entrada('', { placeholder: 'Ej.: Proveedor X — proforma 123' });
  const proveedor = entrada('');
  const pais = entrada('');
  const fecha = h('input', { type: 'date', value: hoyTexto() });
  const moneda = selector(c.monedas.filter(m => m.codigo !== c.monedaBase).map(m => ({ valor: m.codigo, texto: m.codigo + ' — ' + m.nombre })), d.moneda_compra);
  const metodo = selector(c.metodosReparto.map(m => ({ valor: m, texto: NOMBRES_METODO[m] })), d.metodo_reparto);
  const tiposLista = c.tiposMargen.filter(t => t !== 'MANUAL');
  const margenTipo = selector(tiposLista.map(t => ({ valor: t, texto: NOMBRES_MARGEN[t] })), tiposLista.indexOf(d.margen_tipo) >= 0 ? d.margen_tipo : 'RECARGO');
  const margenValor = entradaNumero(d.margen_valor);
  const ayudaMargen = h('span', { class: 'ayuda' }, AYUDA_MARGEN[margenTipo.value]);
  margenTipo.addEventListener('change', () => { ayudaMargen.textContent = AYUDA_MARGEN[margenTipo.value]; });

  let grupo = null;
  if (ctx.usuario.rol === 'ADMIN_GENERAL') {
    const usuarios = await api('usuariosListar', { incluirInactivos: false });
    const grupos = [{ valor: 'GENERAL', texto: 'General (admin general)' }]
      .concat(usuarios.filter(u => u.rol === 'ADMINISTRADOR').map(u => ({ valor: u.id_grupo, texto: 'Grupo de ' + u.nombre })));
    grupo = selector(grupos, 'GENERAL');
  }

  const campoMargen = h('label', { class: 'campo' }, h('span', null, 'Margen mínimo por defecto'), margenTipo, margenValor, ayudaMargen);
  const automatico = h('input', { type: 'checkbox' });
  modal({
    titulo: 'Nueva lista de importación',
    contenido: h('div', { class: 'rejilla' },
      campo('Nombre o referencia *', nombre, null, 'ancho-2'),
      campo('Proveedor', proveedor),
      campo('País de origen', pais),
      campo('Fecha', fecha),
      campo('Moneda de compra', moneda, 'Moneda de los precios de los productos.'),
      campo('Método de reparto', metodo),
      campoMargen,
      grupo ? campo('Grupo', grupo, 'La lista la verá ese grupo.') : null,
      h('label', { class: 'campo' }, h('span', null, 'Cálculo'), h('label', { class: 'check' }, automatico, 'Calcular automáticamente al cambiar datos'),
        h('span', { class: 'ayuda' }, 'Si no, se calcula con el botón "Calcular". Se puede cambiar después.'))),
    acciones: [
      { texto: 'Cancelar' },
      {
        texto: 'Crear lista', clase: 'primario', onClick: async () => {
          const valor = parseNum(margenValor.value);
          const r = await api('listaCrear', {
            nombre: nombre.value, proveedor: proveedor.value, pais_origen: pais.value, fecha: fecha.value,
            moneda_compra: moneda.value, metodo_reparto: metodo.value, margen_tipo: margenTipo.value,
            margen_valor: isNaN(valor) ? 0 : valor, calculo_automatico: automatico.checked, id_grupo: grupo ? grupo.value : undefined
          });
          location.hash = '#/lista/' + r.lista.id;
          return true;
        }
      }
    ]
  });
}
