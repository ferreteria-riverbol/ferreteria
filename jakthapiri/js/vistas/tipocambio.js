/**
 * Jakthapiri — tipo de cambio: tasas actuales, actualización desde el BCB, historial y tasa manual (admin general).
 */
import { api } from '../api.js?v=20261222d';
import { h, agregar, vaciar, fmt, fmtFecha, fmtFechaHora, campo, selector, entradaNumero, aviso, etiqueta, botonAccion, hoyTexto } from '../ui.js?v=20261222d';

export async function vistaTipoCambio(contenedor, params, ctx) {
  const zonaActual = h('div');
  const zonaHistorial = h('div');
  const monedaHist = selector(ctx.catalogos.monedas.filter(m => m.codigo !== ctx.catalogos.monedaBase).map(m => m.codigo), 'USD');
  const diasHist = selector([{ valor: 7, texto: '7 días' }, { valor: 30, texto: '30 días' }, { valor: 90, texto: '90 días' }, { valor: 365, texto: '1 año' }], 30);
  monedaHist.addEventListener('change', cargarHistorial);
  diasHist.addEventListener('change', cargarHistorial);

  agregar(contenedor, 
    h('div', { class: 'barra-titulo' },
      h('h1', null, 'Tipo de cambio'),
      h('div', { class: 'espacio' }),
      botonAccion('Consultar el BCB ahora', '', async () => {
        const r = await api('tipoCambioActualizar');
        aviso('Tipo de cambio consultado (' + r.origen + ', ' + fmtFecha(r.fecha_publicacion) + '). Tasas nuevas guardadas: ' + r.guardadas + '.', 'exito');
        await cargarActual();
        await cargarHistorial();
      })),
    h('div', { class: 'mensaje info' },
      'Fuente principal: tabla oficial del Banco Central de Bolivia, consultada automáticamente dos veces al día. ' +
      'El dólar es el tipo de cambio oficial; las demás monedas son indicativas. En cada lista puedes usar otra tasa a mano.'),
    h('div', { class: 'tarjeta' }, h('h2', null, 'Tasas actuales (bolivianos por 1 unidad)'), zonaActual),
    ctx.permisos.configEditar ? tarjetaManual() : null,
    h('div', { class: 'tarjeta' },
      h('div', { class: 'tarjeta-titulo' }, h('h2', null, 'Historial'), h('div', { class: 'espacio' }), monedaHist, diasHist),
      zonaHistorial));

  async function cargarActual() {
    const r = await api('tipoCambioActual');
    vaciar(zonaActual).appendChild(h('div', { class: 'tabla-contenedor' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Moneda'), h('th', null, 'Nombre'), h('th', { class: 'num' }, 'Bs por unidad'),
        h('th', null, 'Origen'), h('th', null, 'Fecha de la tasa'), h('th', null, 'Consultada'), h('th', null, 'Aviso'))),
      h('tbody', null, r.tasas.map(t => h('tr', null,
        h('td', { class: 'fuerte' }, t.moneda), h('td', null, t.nombre),
        h('td', { class: 'num fuerte' }, t.tasa === null ? '—' : fmt(t.tasa, t.tasa < 1 ? 5 : 4)),
        h('td', null, t.origen ? etiqueta(t.origen) : '—'),
        h('td', null, t.origen === 'BASE' ? '—' : fmtFecha(t.fecha_publicacion)),
        h('td', null, fmtFechaHora(t.fecha_consulta)),
        h('td', { class: 'chico suave' }, t.aviso || '')))))));
  }

  async function cargarHistorial() {
    const filas = await api('tipoCambioHistorial', { moneda: monedaHist.value, dias: Number(diasHist.value) });
    vaciar(zonaHistorial).appendChild(filas.length ? h('div', { class: 'tabla-contenedor', style: { maxHeight: '360px', overflowY: 'auto' } }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Fecha de la tasa'), h('th', { class: 'num' }, 'Bs por 1 ' + monedaHist.value), h('th', null, 'Origen'), h('th', null, 'Consultada'))),
      h('tbody', null, filas.map(t => h('tr', null,
        h('td', null, fmtFecha(t.fecha_publicacion)), h('td', { class: 'num' }, fmt(t.tasa, t.tasa < 1 ? 5 : 4)),
        h('td', null, etiqueta(t.origen)), h('td', null, fmtFechaHora(t.fecha_consulta)))))))
      : h('div', { class: 'tabla-vacia' }, 'No hay tasas guardadas para ' + monedaHist.value + ' en ese período.'));
  }

  function tarjetaManual() {
    const moneda = selector(ctx.catalogos.monedas.filter(m => m.codigo !== ctx.catalogos.monedaBase).map(m => ({ valor: m.codigo, texto: m.codigo + ' — ' + m.nombre })), 'USD');
    const tasa = entradaNumero('');
    const fecha = h('input', { type: 'date', value: hoyTexto() });
    return h('div', { class: 'tarjeta' },
      h('h2', null, 'Registrar una tasa manual de referencia'),
      h('p', { class: 'chico suave', style: { marginTop: 0 } },
        'Útil para monedas que el BCB no publica. Pasa a ser la tasa actual de esa moneda hasta la próxima consulta automática.'),
      h('div', { class: 'fila', style: { alignItems: 'flex-end' } },
        campo('Moneda', moneda), campo('Bs por 1 unidad', tasa), campo('Fecha', fecha),
        botonAccion('Registrar', 'primario', async () => {
          await api('tipoCambioRegistrarManual', { moneda: moneda.value, tasa: tasa.value, fecha: fecha.value });
          aviso('Tasa manual registrada.', 'exito');
          tasa.value = '';
          await cargarActual();
          await cargarHistorial();
        })));
  }

  await Promise.all([cargarActual(), cargarHistorial()]);
}
