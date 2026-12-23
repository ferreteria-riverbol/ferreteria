/**
 * Jakthapiri — editor de una lista de importación.
 *
 * Los cambios se guardan en el navegador hasta pulsar "Guardar". Mientras tanto, cada cambio
 * se calcula al instante en el navegador con calculo.js, una copia generada automáticamente de
 * Calculo.gs (las mismas fórmulas). Al guardar, el servidor vuelve a calcular y guarda el resultado oficial.
 */
import { abrirDescarga } from '../exportar.js?v=20261222l';
import { calcularLista, compararMetodos } from '../calculo.js?v=20261222l';
import { api } from '../api.js?v=20261222l';
import { cargarProductos, buscarProductos, productosEnMemoria, alActualizarProductos } from '../productos.js?v=20261222l';
import {
  h, agregar, vaciar, fmt, fmtFecha, fmtFechaHora, parseNum, numEditable, campo, selector, entrada, entradaNumero, modal, confirmar,
  aviso, avisoError, etiqueta, NOMBRES_ESTADO, mensaje, botonAccion, conRetardo, NOMBRES_METODO, AYUDA_METODO, NOMBRES_MARGEN, AYUDA_MARGEN
} from '../ui.js?v=20261222l';

const OTRO = '__otro';

export async function vistaLista(contenedor, params, ctx) {
  const id = params[0];
  const datos = await api('listaObtener', { id });
  new EditorLista(contenedor, datos, ctx).dibujar();
}

class EditorLista {
  constructor(contenedor, datos, ctx) {
    this.contenedor = contenedor;
    this.ctx = ctx;
    this.secuencia = 0;
    this.recalcularLuego = conRetardo(() => this.recalcular(), 120);
    this.tasasDelDia = {};
    this.cargarDatos(datos);
    ctx.hayCambios = () => this.sucio;
    if (this.editable) {
      cargarProductos().catch(() => {});
      api('tipoCambioActual', {}, { silencioso: true }).then(r => {
        r.tasas.forEach(t => { if (t.tasa) this.tasasDelDia[t.moneda] = t.tasa; });
      }).catch(() => {});
    }
  }

  /* ---------- Estado ---------- */

  cargarDatos(d) {
    this.lista = d.lista;
    this.editable = !!d.lista.editable;
    this.sucio = false;
    const l = d.lista;
    this.cab = {
      nombre: l.nombre, proveedor: l.proveedor, pais_origen: l.pais_origen, fecha: l.fecha, moneda_compra: l.moneda_compra,
      metodo_reparto: l.metodo_reparto, margen_tipo: l.margen_tipo, margen_valor: numEditable(l.margen_valor), notas: l.notas,
      calculo_automatico: !!l.calculo_automatico
    };
    this.tasas = {};
    Object.keys(l.tasas || {}).forEach(m => { this.tasas[m] = numEditable(l.tasas[m].usada); });
    this.items = d.items.map(it => {
      // Una cantidad de cajas con decimales (guardada antes de existir "por unidades") se pasa a unidades.
      const unid = Number(it.unid_caja) || 1;
      let cantidadPor = it.cantidad_por || 'CAJA';
      let cantidad = it.cantidad !== undefined && it.cantidad !== '' ? Number(it.cantidad) : Number(it.cajas);
      if (cantidadPor === 'CAJA' && cantidad % 1 !== 0) {
        cantidadPor = 'UNIDAD';
        cantidad = Math.round(cantidad * unid);
        this.corregidos = (this.corregidos || 0) + 1;
      }
      return {
      id_producto: it.id_producto, codigo: it.codigo, nombre: it.nombre, marca: it.marca, unidad: it.unidad,
      cantidad_por: cantidadPor, cantidad: numEditable(cantidad),
      moneda_precio: it.moneda_precio || l.moneda_compra, unid_caja: numEditable(it.unid_caja),
      peso_caja_kg: numEditable(it.peso_caja_kg), volumen_caja_m3: numEditable(it.volumen_caja_m3),
      // El precio siempre es por unidad: un precio guardado por caja se convierte.
      precio: numEditable(it.precio_por === 'CAJA' && Number(it.unid_caja) > 0 ? Math.round(it.precio / it.unid_caja * 1e6) / 1e6 : it.precio),
      precio_por: 'UNIDAD',
      margen_tipo: it.margen_tipo || '', margen_valor: numEditable(it.margen_valor),
      precio_mercado_bob: numEditable(it.precio_mercado_bob)
      };
    });
    this.gastos = d.gastos.map(g => ({
      id: g.id, id_nombre_gasto: g.id_nombre_gasto || '', nombre: g.nombre, guardarEnSistema: false,
      descripcion: g.descripcion || '', moneda: g.moneda, monto: numEditable(g.monto), tasa: numEditable(g.tasa),
      aplica_a: g.aplica_a === 'TODOS' || !g.aplica_a ? 'TODOS' : [].concat(g.aplica_a),
      metodo_reparto: g.metodo_reparto || '', estado: g.estado || 'ESTIMADO',
      monto_estimado_anterior: g.monto_estimado_anterior, fecha_pago: g.fecha_pago || '',
      beneficiario: g.beneficiario || '', comprobante: g.comprobante || ''
    }));
    this.resItems = d.items.map(it => it.resultado);
    this.resGastos = d.gastos.map(g => ({ monto_bob: g.monto_bob, tasa: g.tasa_aplicada, error: g.error }));
    this.calculo = d.calculo;
    this.comparacion = d.comparacion;
    this.errorCalculo = '';
  }

  pedido() {
    const tasas = {};
    Object.keys(this.tasas).forEach(m => { tasas[m] = this.tasas[m]; });
    return {
      cabecera: Object.assign({}, this.cab),
      tasas: tasas,
      items: this.items.map(it => ({
        id_producto: it.id_producto, cantidad_por: it.cantidad_por, cantidad: it.cantidad, unid_caja: it.unid_caja,
        moneda_precio: it.moneda_precio, precio: it.precio, precio_por: it.precio_por,
        peso_caja_kg: it.peso_caja_kg, volumen_caja_m3: it.volumen_caja_m3,
        margen_tipo: it.margen_tipo, margen_valor: it.margen_tipo ? it.margen_valor : '', precio_mercado_bob: it.precio_mercado_bob
      })),
      gastos: this.gastos.map(g => ({
        id: g.id, id_nombre_gasto: g.id_nombre_gasto, nombre: g.nombre, guardarEnSistema: g.guardarEnSistema,
        descripcion: g.descripcion, moneda: g.moneda, monto: g.monto, tasa: g.tasa, aplica_a: g.aplica_a,
        metodo_reparto: g.metodo_reparto, estado: g.estado, fecha_pago: g.fecha_pago, beneficiario: g.beneficiario,
        comprobante: g.comprobante
      }))
    };
  }

  /** Marca cambios y pide un cálculo de vista previa. estructura = true vuelve a dibujar las tablas. */
  cambio(estructura) {
    this.sucio = true;
    this.actualizarIndicadorGuardado();
    if (estructura) { this.dibujarItems(); this.dibujarGastos(); }
    this.recalcularLuego();
  }

  /** Datos para las fórmulas, a partir de lo que hay en pantalla. */
  datosCalculo() {
    const num = v => { const n = parseNum(v); return isNaN(n) ? 0 : n; };
    const numOVacio = v => { const n = parseNum(v); return isNaN(n) ? '' : n; };
    const tasas = Object.assign({}, this.tasasDelDia);
    Object.keys(this.tasas).forEach(m => { const n = parseNum(this.tasas[m]); if (n > 0) tasas[m] = n; });
    const nombres = {};
    this.ctx.catalogos.nombresGasto.forEach(n => { nombres[n.id] = n.nombre; });
    return {
      cab: {
        moneda_compra: this.cab.moneda_compra, monedaBase: this.lista.monedaBase, tasas: tasas,
        metodo_reparto: this.cab.metodo_reparto, margen_tipo: this.cab.margen_tipo, margen_valor: num(this.cab.margen_valor)
      },
      items: this.items.map(it => {
        const cantidad = num(it.cantidad), unidCaja = num(it.unid_caja) || 1;
        return {
          codigo: it.codigo, nombre: it.nombre,
          cajas: it.cantidad_por === 'UNIDAD' ? cantidad / unidCaja : cantidad,
          unidades: it.cantidad_por === 'UNIDAD' ? cantidad : cantidad * unidCaja,
          unid_caja: unidCaja, moneda_precio: it.moneda_precio, precio: num(it.precio), precio_por: 'UNIDAD',
          peso_caja_kg: numOVacio(it.peso_caja_kg), volumen_caja_m3: numOVacio(it.volumen_caja_m3),
          margen_tipo: it.margen_tipo, margen_valor: it.margen_tipo ? numOVacio(it.margen_valor) : '',
          precio_mercado_bob: numOVacio(it.precio_mercado_bob)
        };
      }),
      gastos: this.gastos.map(g => ({
        id: g.id, nombre: g.id_nombre_gasto ? (nombres[g.id_nombre_gasto] || g.nombre) : (g.nombre || 'Gasto sin nombre'),
        moneda: g.moneda, monto: num(g.monto), tasa: numOVacio(g.tasa), aplica_a: g.aplica_a, metodo_reparto: g.metodo_reparto
      }))
    };
  }

  /** Cálculo instantáneo en el navegador. */
  recalcular() {
    if (!this.editable) return;
    try {
      const d = this.datosCalculo();
      this.calculo = calcularLista(d.cab, d.items, d.gastos);
      this.comparacion = compararMetodos(d.cab, d.items, d.gastos);
      this.resItems = this.calculo.items;
      this.resGastos = this.calculo.gastos;
      this.errorCalculo = '';
    } catch (err) {
      this.errorCalculo = err.message;
    }
    this.actualizarResultados();
  }

  /* ---------- Dibujo general ---------- */

  dibujar() {
    const c = vaciar(this.contenedor);
    this.zonaCabecera = h('div', { class: 'tarjeta' });
    this.zonaTasas = h('div', { class: 'tarjeta' });
    this.zonaItems = h('div', { class: 'tarjeta' });
    this.zonaGastos = h('div', { class: 'tarjeta' });
    this.zonaResumen = h('div', { class: 'tarjeta' });
    this.zonaComparacion = h('div', { class: 'tarjeta' });
    agregar(c, this.barraSuperior(), this.zonaResumen, this.zonaCabecera, this.zonaTasas, this.zonaItems, this.zonaGastos, this.zonaComparacion);
    this.dibujarCabecera();
    this.dibujarTasas();
    this.dibujarItems();
    this.dibujarGastos();
    if (this.editable) this.recalcular(); else this.actualizarResultados();
    if (this.corregidos && this.editable) {
      aviso(this.corregidos + ' producto(s) tenían cajas con decimales: se pasaron a unidades. Revisa la cantidad y guarda.', 'info', 9000);
      this.corregidos = 0;
      this.cambio(false);
    }
  }

  barraSuperior() {
    const l = this.lista;
    const p = this.ctx.permisos;
    this.indicadorGuardado = h('span', { class: 'estado-guardado' });
    this.spinner = h('span', { class: 'chico suave oculto' }, h('span', { class: 'girando' }), ' calculando…');
    const botones = [];
    if (this.editable) {
      botones.push(botonAccion('Guardar', 'primario', () => this.guardar()));
      botones.push(botonAccion('Guardar y salir', '', () => this.guardarYSalir()));
      botones.push(botonAccion('Terminar lista', '', () => this.terminarLista()));
    }
    if (l.estado === 'CERRADA' && p.listasReabrir) botones.push(botonAccion('Reabrir', '', () => this.cambiarEstado('BORRADOR')));
    if (p.listasEditar) botones.push(botonAccion('Duplicar', '', () => this.duplicar()));
    botones.push(h('button', { class: 'boton', type: 'button', onclick: () => this.descargar() }, 'Descargar'));
    if (l.estado !== 'ANULADA' && p.listasEditar) botones.push(botonAccion('Anular', 'peligro', () => this.anular()));

    const barra = h('div', { class: 'barra-titulo barra-fija' },
      h('a', { href: '#/listas', class: 'boton chico no-imprimir' }, '← Listas'),
      h('h1', null, h('span', { class: 'mono' }, l.id), ' · ', l.nombre),
      etiqueta(NOMBRES_ESTADO[l.estado] || l.estado, l.estado),
      this.indicadorGuardado, this.spinner,
      h('div', { class: 'espacio' }),
      h('div', { class: 'fila no-imprimir' }, botones));
    this.actualizarIndicadorGuardado();
    return barra;
  }

  actualizarIndicadorGuardado() {
    if (!this.indicadorGuardado) return;
    const l = this.lista;
    if (this.sucio) {
      this.indicadorGuardado.textContent = '● Cambios sin guardar';
      this.indicadorGuardado.className = 'estado-guardado sucio';
    } else {
      this.indicadorGuardado.textContent = l.modificado_en ? 'Guardada ' + fmtFechaHora(l.modificado_en) + (l.modificado_por ? ' por ' + l.modificado_por : '') : 'Creada por ' + (l.creado_por || '—');
      this.indicadorGuardado.className = 'estado-guardado';
    }
  }

  indicadorCalculo(activo) {
    if (this.spinner) this.spinner.classList.toggle('oculto', !activo);
  }

  /* ---------- Cabecera ---------- */

  dibujarCabecera() {
    const c = this.ctx.catalogos;
    const dis = !this.editable;
    const enlazar = (control, campoCab, evento = 'input') => {
      control.addEventListener(evento, () => { this.cab[campoCab] = control.value; this.cambio(false); });
      return control;
    };
    const ayudaMetodo = h('span', { class: 'ayuda' }, AYUDA_METODO[this.cab.metodo_reparto]);
    const metodo = selector(c.metodosReparto.map(m => ({ valor: m, texto: NOMBRES_METODO[m] })), this.cab.metodo_reparto, { disabled: dis });
    metodo.addEventListener('change', () => {
      this.cab.metodo_reparto = metodo.value;
      ayudaMetodo.textContent = AYUDA_METODO[metodo.value];
      this.cambio(false);
    });
    const tipos = c.tiposMargen.filter(t => t !== 'MANUAL');
    const ayudaMargen = h('span', { class: 'ayuda' }, AYUDA_MARGEN[this.cab.margen_tipo]);
    const margenTipo = selector(tipos.map(t => ({ valor: t, texto: NOMBRES_MARGEN[t] })), this.cab.margen_tipo, { disabled: dis });
    margenTipo.addEventListener('change', () => {
      this.cab.margen_tipo = margenTipo.value;
      ayudaMargen.textContent = AYUDA_MARGEN[margenTipo.value];
      this.cambio(false);
    });
    const monedas = c.monedas.filter(m => m.codigo !== c.monedaBase || m.codigo === this.cab.moneda_compra);
    const moneda = selector(monedas.map(m => ({ valor: m.codigo, texto: m.codigo + ' — ' + m.nombre })), this.cab.moneda_compra, { disabled: dis });
    moneda.addEventListener('change', () => { this.cab.moneda_compra = moneda.value; this.cambio(true); this.dibujarTasas(); });

    agregar(vaciar(this.zonaCabecera), 
      h('div', { class: 'tarjeta-titulo' }, h('h2', null, 'Datos de la lista')),
      h('div', { class: 'rejilla' },
        campo('Nombre o referencia', enlazar(entrada(this.cab.nombre, { disabled: dis }), 'nombre'), null, 'ancho-2'),
        campo('Proveedor', enlazar(entrada(this.cab.proveedor, { disabled: dis }), 'proveedor')),
        campo('País de origen', enlazar(entrada(this.cab.pais_origen, { disabled: dis }), 'pais_origen')),
        campo('Fecha', enlazar(h('input', { type: 'date', value: this.cab.fecha, disabled: dis }), 'fecha', 'change')),
        campo('Moneda de compra', moneda, 'Moneda de los precios de los productos.'),
        h('label', { class: 'campo' }, h('span', null, 'Método de reparto'), metodo, ayudaMetodo),
        h('label', { class: 'campo' }, h('span', null, 'Margen sugerido de la lista'), margenTipo,
          enlazar(entradaNumero(this.cab.margen_valor, { disabled: dis }), 'margen_valor'), ayudaMargen,
          h('span', { class: 'ayuda' }, 'Solo sirve para el precio sugerido: no cambia el costo de adquisición.')),
        campo('Notas', enlazar(h('textarea', { disabled: dis, rows: 2 }, this.cab.notas || ''), 'notas'), null, 'ancho-2')));
  }

  /* ---------- Tipos de cambio ---------- */

  dibujarTasas() {
    const l = this.lista;
    const base = l.monedaBase;
    const usadas = {};
    usadas[this.cab.moneda_compra] = true;
    this.gastos.forEach(g => { usadas[g.moneda] = true; });
    this.items.forEach(it => { usadas[it.moneda_precio] = true; });
    Object.keys(l.tasas || {}).forEach(m => {
      const t = l.tasas[m];
      if (Math.abs(parseNum(this.tasas[m]) - t.sugerida) > 1e-9) usadas[m] = true;
    });
    const todas = Object.keys(l.tasas || {}).sort((a, b) => (a === this.cab.moneda_compra ? -1 : b === this.cab.moneda_compra ? 1 : a.localeCompare(b)));
    const monedas = this.verTodasTasas ? todas : todas.filter(m => usadas[m]);
    const ocultas = todas.length - monedas.length;
    const filas = monedas.map(m => {
      const t = l.tasas[m];
      const input = entradaNumero(this.tasas[m], { disabled: !this.editable, style: { maxWidth: '130px' } });
      const marca = h('span');
      const pintarMarca = () => {
        const usada = parseNum(input.value);
        const manual = !isNaN(usada) && Math.abs(usada - t.sugerida) > 1e-9;
        vaciar(marca).appendChild(etiqueta(manual ? 'MANUAL' : (t.origen_sugerida || t.origen || '—'), manual ? 'MANUAL' : (t.origen_sugerida || t.origen)));
      };
      input.addEventListener('input', () => { this.tasas[m] = input.value; pintarMarca(); this.cambio(false); });
      pintarMarca();
      return h('tr', null,
        h('td', { class: 'fuerte' }, m, m === this.cab.moneda_compra ? h('span', { class: 'chico suave' }, ' (compra)') : null),
        h('td', { class: 'num' }, fmt(t.sugerida, 4)),
        h('td', null, fmtFecha(t.fecha)),
        h('td', null, input),
        h('td', null, marca));
    });

    agregar(vaciar(this.zonaTasas), 
      h('div', { class: 'tarjeta-titulo' },
        h('h2', null, 'Tipos de cambio de la lista'),
        h('span', { class: 'chico suave' }, 'Bolivianos por 1 unidad de cada moneda. 1 ' + base + ' = 1.'),
        h('div', { class: 'espacio' }),
        this.editable ? botonAccion('Actualizar tipo de cambio', 'chico no-imprimir', () => this.actualizarTasas()) : null),
      filas.length ? h('div', { class: 'tabla-contenedor' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Moneda'), h('th', { class: 'num' }, 'Sugerida'), h('th', null, 'Fecha'),
          h('th', null, 'Usada en la lista'), h('th', null, 'Origen'))),
        h('tbody', null, filas)))
        : h('div', { class: 'mensaje aviso' }, 'La lista no tiene tipos de cambio guardados. Registra la tasa en "Tipo de cambio" o escríbela en cada gasto.'),
      h('p', { class: 'chico suave', style: { margin: '8px 0 0' } },
        'Si cambias una tasa, queda marcada como MANUAL. Se muestran las monedas que usa la lista. ',
        ocultas > 0 || this.verTodasTasas ? h('a', { href: '#', class: 'no-imprimir', onclick: e => { e.preventDefault(); this.verTodasTasas = !this.verTodasTasas; this.dibujarTasas(); } },
          this.verTodasTasas ? 'Ver solo las que usa la lista' : 'Ver las ' + todas.length + ' monedas') : null));
  }

  async actualizarTasas() {
    if (this.sucio) {
      const ok = await confirmar('Guardar antes', 'Para actualizar el tipo de cambio primero se guardan tus cambios. ¿Continuar?', 'Guardar y actualizar');
      if (!ok) return;
      await this.guardar(true);
    }
    const ok = await confirmar('Actualizar tipo de cambio',
      'Se tomarán las tasas guardadas más recientes para todas las monedas y se recalculará la lista. Las tasas escritas a mano en un gasto se conservan.', 'Actualizar');
    if (!ok) return;
    const r = await api('listaActualizarTasas', { id: this.lista.id });
    this.cargarDatos(r);
    this.dibujar();
    aviso('Tipo de cambio actualizado.', 'exito');
  }

  /* ---------- Ítems ---------- */

  dibujarItems() {
    const dis = !this.editable;
    this.refsItems = [];
    const c = this.ctx.catalogos;
    const mostrarCaja = this.mostrarCaja || false;
    const monedas = c.monedas.map(m => ({ valor: m.codigo, texto: m.codigo }));
    const corto = { RECARGO: 'Recargo %', MARGEN: 'Margen %', MONTO: 'Monto Bs', MANUAL: 'Manual' };

    const filas = this.items.map((it, i) => {
      const enlazar = (control, campoItem, evento = 'input', despues) => {
        control.addEventListener(evento, () => { it[campoItem] = control.value; if (despues) despues(); this.cambio(false); });
        return control;
      };
      const refs = {
        conversion: h('div', { class: 'chico suave' }), unidCaja: h('td', { class: 'num' }),
        subtotal: h('td', { class: 'num col-res' }),
        compra: h('td', { class: 'num col-res' }), asignado: h('td', { class: 'num col-res' }), gasto: h('td', { class: 'num col-res' }),
        costo: h('td', { class: 'num col-res col-destacada' }), margen: h('td', { class: 'num col-res' }),
        caja: h('td', { class: 'num col-res fuerte' }), sugeridoTotal: h('td', { class: 'num col-res' }), mercado: h('div', { class: 'chico suave' }), error: h('span')
      };
      const unidCaja = parseNum(it.unid_caja);
      const pintarCantidad = () => {
        const n = parseNum(it.cantidad);
        // Unid./caja se muestra solo al comprar por caja cerrada.
        refs.unidCaja.textContent = it.cantidad_por === 'CAJA' ? fmt(unidCaja, 0) : '—';
        if (isNaN(n) || !(unidCaja > 0)) { refs.conversion.textContent = ''; return; }
        refs.conversion.textContent = it.cantidad_por === 'UNIDAD'
          ? '= ' + fmtCorto(n / unidCaja) + ' cajas de ' + fmt(unidCaja, 0)
          : '= ' + fmt(n * unidCaja, 0) + ' unidades';
      };
      const cantidadPor = selector([
        { valor: 'CAJA', texto: 'Cajas (' + fmt(unidCaja, 0) + ' unid.)' },
        { valor: 'UNIDAD', texto: 'Unidades' }
      ], it.cantidad_por, { disabled: dis });
      const cantidad = entradaNumero(it.cantidad, { disabled: dis, style: { width: '70px' } });
      cantidadPor.addEventListener('change', () => {
        // Al cambiar entre cajas y unidades se convierte la cantidad escrita.
        const n = parseNum(it.cantidad);
        if (!isNaN(n) && unidCaja > 0) {
          const nuevo = cantidadPor.value === 'UNIDAD' ? n * unidCaja : Math.max(1, Math.round(n / unidCaja));
          it.cantidad = numEditable(nuevo);
          cantidad.value = it.cantidad;
        }
        it.cantidad_por = cantidadPor.value;
        pintarCantidad();
        this.cambio(false);
      });
      enlazar(cantidad, 'cantidad', 'input', pintarCantidad);
      pintarCantidad();

      const monedaPrecio = selector(monedas, it.moneda_precio, { disabled: dis, title: 'Moneda del precio. En BOB no se convierte.' });
      enlazar(monedaPrecio, 'moneda_precio', 'change', () => this.dibujarTasas());

      const margenValor = entradaNumero(it.margen_valor, { disabled: dis, style: { width: '64px' }, class: 'num' + (it.margen_tipo ? '' : ' oculto') });
      enlazar(margenValor, 'margen_valor');
      const margenTipo = selector([{ valor: '', texto: 'De la lista' }].concat(c.tiposMargen.map(t => ({ valor: t, texto: corto[t] || NOMBRES_MARGEN[t] }))),
        it.margen_tipo, { disabled: dis, style: { minWidth: '110px' }, title: it.margen_tipo ? AYUDA_MARGEN[it.margen_tipo] : 'Usa el margen de la lista' });
      margenTipo.addEventListener('change', () => {
        it.margen_tipo = margenTipo.value;
        margenTipo.title = it.margen_tipo ? AYUDA_MARGEN[it.margen_tipo] : 'Usa el margen de la lista';
        margenValor.classList.toggle('oculto', !it.margen_tipo);
        if (it.margen_tipo) margenValor.focus();
        this.cambio(false);
      });

      const fila = h('tr', null,
        h('td', { class: 'suave' }, String(i + 1), ' ', refs.error),
        h('td', { class: 'mono' }, it.codigo),
        h('td', null, h('div', null, it.nombre), h('div', { class: 'chico suave' }, [it.marca, it.unidad].filter(Boolean).join(' · '))),
        h('td', null, h('div', { class: 'fila', style: { flexWrap: 'nowrap', gap: '4px' } }, cantidad, cantidadPor), refs.conversion),
        refs.unidCaja,
        h('td', null, h('div', { class: 'fila', style: { flexWrap: 'nowrap', gap: '4px' } },
          enlazar(entradaNumero(it.precio, { disabled: dis, style: { width: '84px' }, placeholder: '0,00' }), 'precio'), monedaPrecio)),
        refs.subtotal,
        mostrarCaja ? h('td', null, enlazar(entradaNumero(it.peso_caja_kg, { disabled: dis, style: { width: '70px' } }), 'peso_caja_kg')) : null,
        mostrarCaja ? h('td', null, enlazar(entradaNumero(it.volumen_caja_m3, { disabled: dis, style: { width: '80px' } }), 'volumen_caja_m3')) : null,
        h('td', null, h('div', { class: 'fila', style: { flexWrap: 'nowrap', gap: '4px' } }, margenTipo, margenValor)),
        refs.compra, refs.asignado, refs.gasto, refs.costo, refs.margen, refs.caja, refs.sugeridoTotal,
        h('td', null, enlazar(entradaNumero(it.precio_mercado_bob, { disabled: dis, style: { width: '84px' }, placeholder: 'opcional',
          title: 'Precio de venta por unidad en el mercado local, para comparar' }), 'precio_mercado_bob'), refs.mercado),
        h('td', { class: 'no-imprimir' }, h('div', { class: 'fila', style: { flexWrap: 'nowrap', gap: '4px' } },
          h('button', { class: 'boton chico', type: 'button', title: 'Ver cómo se calculó', onclick: () => this.verDesglose(i) }, 'Ver'),
          this.editable ? h('button', { class: 'boton chico peligro icono', type: 'button', title: 'Quitar de la lista', onclick: () => this.quitarItem(i) }, '✕') : null)));
      this.refsItems.push(Object.assign(refs, { fila }));
      return fila;
    });

    this.pieItems = {
      unidades: h('td', { class: 'num' }), subtotal: h('td', { class: 'num' }), gasto: h('td', { class: 'num' }),
      costo: h('td', { class: 'num fuerte' }), sugerido: h('td', { class: 'num' })
    };
    const p = this.pieItems;
    const pie = h('tfoot', null, h('tr', null,
      h('td', { colspan: 3 }, 'Totales del pedido'),
      p.unidades, h('td'), h('td'), p.subtotal,
      mostrarCaja ? h('td') : null, mostrarCaja ? h('td') : null, h('td'),
      h('td'), p.gasto, h('td'), h('td', { class: 'col-destacada' }), h('td'), p.costo, p.sugerido, h('td'), h('td', { class: 'no-imprimir' })));

    const buscador = this.editable ? this.crearBuscador() : null;
    const toggleCaja = h('label', { class: 'check no-imprimir' },
      h('input', { type: 'checkbox', checked: mostrarCaja, onchange: e => { this.mostrarCaja = e.target.checked; this.dibujarItems(); this.actualizarResultados(); } }),
      'Mostrar peso y volumen de la caja');

    agregar(vaciar(this.zonaItems),
      h('div', { class: 'tarjeta-titulo' },
        h('h2', null, 'Productos (' + this.items.length + ')'),
        buscador,
        this.editable ? h('button', { class: 'boton chico no-imprimir', type: 'button', onclick: () => this.crearProductoRapido() }, '+ Producto nuevo') : null,
        h('div', { class: 'espacio' }),
        toggleCaja),
      this.items.length ? h('div', { class: 'tabla-contenedor' }, h('table', null,
        h('thead', null, h('tr', null,
          h('th', null, '#'), h('th', null, 'Código'), h('th', null, 'Producto'), h('th', null, 'Cantidad'),
          h('th', { class: 'num', title: 'Unidades por caja cerrada (del catálogo)' }, 'Unid./caja'),
          h('th', null, 'Precio por unidad'), h('th', { class: 'num col-res', title: 'Unidades × precio por unidad, sin otros costos' }, 'Subtotal compra'),
          mostrarCaja ? h('th', null, 'Peso caja (kg)') : null, mostrarCaja ? h('th', null, 'Vol. caja (m³)') : null,
          h('th', { title: 'Solo para el precio sugerido: no cambia el costo' }, 'Margen sugerido'),
          h('th', { class: 'num col-res' }, 'Compra/u (Bs)'),
          h('th', { class: 'num col-res', title: 'Parte de los gastos de importación que le toca a este producto. La columna suma el total de gastos.' }, 'Gastos asignados (Bs)'),
          h('th', { class: 'num col-res', title: 'Gastos asignados ÷ unidades del producto' }, 'Gastos/u (Bs)'),
          h('th', { class: 'num col-res col-destacada' }, 'Costo/u (Bs)'), h('th', { class: 'num col-res', title: 'Costo por unidad + margen sugerido. No cambia el costo de adquisición.' }, 'Precio sugerido/u (Bs)'),
          h('th', { class: 'num col-res', title: 'Costo real de toda la cantidad: (compra + gastos de importación) × unidades. Sin margen.' }, 'Costo total sin margen (Bs)'),
          h('th', { class: 'num col-res', title: 'Precio sugerido por unidad × unidades' }, 'Precio sugerido total (Bs)'),
          h('th', null, 'Mercado (Bs)'), h('th', { class: 'no-imprimir' }))),
        h('tbody', null, filas), pie))
        : h('div', { class: 'tabla-vacia' }, this.editable ? 'Busca un producto del catálogo para agregarlo a la lista.' : 'La lista no tiene productos.'),
      this.items.length ? h('p', { class: 'chico suave', style: { margin: '8px 0 0' } },
        'Subtotal compra: unidades × precio por unidad, sin otros costos. Gastos asignados: la parte de los gastos de importación que le toca a cada producto según el método de reparto (la columna suma el total de gastos). ' +
        'Gastos/u: gastos asignados ÷ unidades; el % es cuánto aumenta el precio de compra. Costo/u = compra/u + gastos/u. "Ver" muestra el detalle de cada producto.') : null);
  }

  crearBuscador() {
    const input = entrada('', { autocomplete: 'off', placeholder: 'Agregar producto: escribe código, nombre o marca…' });
    const resultados = h('div', { class: 'resultados oculto' });
    let enfocado = -1;
    let botones = [];
    const ponerMarcador = () => {
      const lista = productosEnMemoria();
      input.placeholder = lista ? 'Agregar producto: busca entre ' + lista.length + ' productos (código, nombre, marca; separa con coma)…' : 'Cargando catálogo…';
    };
    ponerMarcador();
    const cerrar = () => { resultados.classList.add('oculto'); enfocado = -1; };
    const mostrar = lista => {
      const yaEstan = {};
      this.items.forEach(it => { yaEstan[it.id_producto] = true; });
      botones = lista.map(p => h('button', {
        type: 'button', disabled: yaEstan[p.id],
        onmousedown: e => e.preventDefault(),
        onclick: () => { this.agregarItem(p); input.value = ''; cerrar(); }
      }, h('span', { class: 'mono fuerte' }, p.codigo), ' — ', p.nombre,
        h('span', { class: 'chico suave' }, ' · ' + [p.marca, p.unid_caja + ' unid./caja'].filter(Boolean).join(' · ') + (yaEstan[p.id] ? ' · ya está en la lista' : ''))));
      agregar(vaciar(resultados), botones.length ? botones
        : h('div', { class: 'tabla-vacia' }, 'Sin resultados para "' + input.value.trim() + '". Puedes crearlo con "+ Producto nuevo".'));
      resultados.classList.remove('oculto');
      enfocado = -1;
    };
    const buscar = () => {
      const texto = input.value.trim();
      if (!texto) { cerrar(); return; }
      const lista = buscarProductos(texto, 20);
      if (lista) { mostrar(lista); return; }
      // Primera vez en este navegador: se espera a que llegue el catálogo.
      agregar(vaciar(resultados), h('div', { class: 'tabla-vacia' }, h('span', { class: 'girando' }), ' Cargando el catálogo…'));
      resultados.classList.remove('oculto');
      cargarProductos().then(() => { ponerMarcador(); if (input.value.trim() && document.activeElement === input) buscar(); })
        .catch(err => avisoError(err));
    };
    // Si el catálogo se actualiza mientras se escribe, se repite la búsqueda.
    const dejar = alActualizarProductos(() => {
      if (!input.isConnected) { dejar(); return; }
      ponerMarcador();
      if (input.value.trim() && document.activeElement === input) buscar();
    });
    input.addEventListener('input', buscar);
    input.addEventListener('focus', () => { cargarProductos().catch(() => {}); if (input.value.trim()) buscar(); });
    input.addEventListener('keydown', e => {
      const disponibles = botones.filter(b => !b.disabled);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!disponibles.length) return;
        enfocado = (enfocado + (e.key === 'ArrowDown' ? 1 : -1) + disponibles.length) % disponibles.length;
        disponibles.forEach((b, i) => b.classList.toggle('enfocado', i === enfocado));
        disponibles[enfocado].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (disponibles[enfocado]) disponibles[enfocado].click();
        else if (disponibles.length >= 1 && !resultados.classList.contains('oculto')) disponibles[0].click();
      } else if (e.key === 'Escape') cerrar();
    });
    input.addEventListener('blur', () => setTimeout(cerrar, 150));
    return h('div', { class: 'buscador no-imprimir' }, input, resultados);
  }

  agregarItem(p) {
    this.items.push({
      id_producto: p.id, codigo: p.codigo, nombre: p.nombre, marca: p.marca, unidad: p.unidad,
      cantidad_por: 'CAJA', cantidad: '1', unid_caja: numEditable(p.unid_caja),
      peso_caja_kg: numEditable(p.peso_caja_kg), volumen_caja_m3: numEditable(p.volumen_caja_m3),
      moneda_precio: this.cab.moneda_compra, precio: '', precio_por: 'UNIDAD', margen_tipo: '', margen_valor: '', precio_mercado_bob: ''
    });
    this.resItems.push(null);
    this.cambio(true);
    const ultima = this.refsItems[this.refsItems.length - 1];
    if (ultima) {
      const campos = ultima.fila.querySelectorAll('input');
      if (campos[0]) campos[0].select();
      ultima.fila.scrollIntoView({ block: 'nearest' });
    }
  }

  async quitarItem(i) {
    const it = this.items[i];
    const usadoEnGastos = this.gastos.filter(g => Array.isArray(g.aplica_a) && g.aplica_a.indexOf(it.codigo) !== -1);
    const texto = 'Se quitará ' + it.codigo + ' — ' + it.nombre + ' de la lista.' +
      (usadoEnGastos.length ? ' También se quitará de los gastos que aplican solo a algunos ítems.' : '');
    if (!(await confirmar('Quitar producto', texto, 'Quitar', true))) return;
    this.items.splice(i, 1);
    this.resItems.splice(i, 1);
    usadoEnGastos.forEach(g => {
      g.aplica_a = g.aplica_a.filter(c => c !== it.codigo);
      if (!g.aplica_a.length) g.aplica_a = 'TODOS';
    });
    this.cambio(true);
  }

  async crearProductoRapido() {
    const c = this.ctx.catalogos;
    const f = {
      codigo: entrada(''), nombre: entrada(''), marca: entrada(''),
      unidad: selector(c.unidades, c.unidades[0]), unid_caja: entradaNumero(''),
      categoria: entrada('', { list: 'jk-categorias' }), peso_caja_kg: entradaNumero(''),
      caja_ancho_cm: entradaNumero(''), caja_alto_cm: entradaNumero(''), caja_prof_cm: entradaNumero('')
    };
    modal({
      titulo: 'Producto nuevo',
      contenido: h('div', null,
        h('p', { class: 'chico suave', style: { marginTop: 0 } }, 'Se agrega al catálogo general y a esta lista.'),
        h('datalist', { id: 'jk-categorias' }, c.categorias.map(x => h('option', { value: x.nombre }))),
        h('div', { class: 'rejilla' },
          campo('Código *', f.codigo), campo('Nombre *', f.nombre, null, 'ancho-2'), campo('Marca *', f.marca),
          campo('Unidad *', f.unidad), campo('Unid. por caja *', f.unid_caja), campo('Categoría', f.categoria),
          campo('Peso caja (kg)', f.peso_caja_kg), campo('Caja ancho (cm)', f.caja_ancho_cm),
          campo('Caja alto (cm)', f.caja_alto_cm), campo('Caja profundidad (cm)', f.caja_prof_cm))),
      acciones: [
        { texto: 'Cancelar' },
        {
          texto: 'Crear y agregar', clase: 'primario', onClick: async () => {
            const datos = {};
            Object.keys(f).forEach(k => { datos[k] = f[k].value; });
            const p = await api('productoCrear', datos);
            if (p.avisos && p.avisos.length) aviso(p.avisos.join(' '));
            this.agregarItem(p);
            this.ctx.recargarCatalogos().catch(() => {});
            cargarProductos(true).catch(() => {});
            return true;
          }
        }
      ]
    });
  }

  /* ---------- Gastos ---------- */

  dibujarGastos() {
    const dis = !this.editable;
    const c = this.ctx.catalogos;
    this.refsGastos = [];
    const nombresActivos = c.nombresGasto;

    const filas = this.gastos.map((g, i) => {
      const nombreSelect = selector(
        [{ valor: '', texto: '— Elige —' }].concat(nombresActivos.map(n => ({ valor: n.id, texto: n.nombre })), [{ valor: OTRO, texto: 'Otro (escribir)…' }]),
        g.id_nombre_gasto || (g.nombre ? OTRO : ''), { disabled: dis, style: { minWidth: '170px' } });
      if (g.id_nombre_gasto && !nombresActivos.some(n => n.id === g.id_nombre_gasto)) {
        nombreSelect.insertBefore(h('option', { value: g.id_nombre_gasto, selected: true }, g.nombre), nombreSelect.lastChild);
      }
      const nombreLibre = entrada(g.id_nombre_gasto ? '' : g.nombre, { disabled: dis, placeholder: 'Nombre del gasto' });
      const guardar = h('input', { type: 'checkbox', checked: g.guardarEnSistema, disabled: dis });
      const zonaLibre = h('div', { class: (nombreSelect.value === OTRO ? '' : 'oculto'), style: { marginTop: '4px' } },
        nombreLibre, h('label', { class: 'check chico' }, guardar, 'Agregar al sistema'));
      nombreSelect.addEventListener('change', () => {
        if (nombreSelect.value === OTRO) {
          g.id_nombre_gasto = '';
          g.nombre = nombreLibre.value;
          zonaLibre.classList.remove('oculto');
          nombreLibre.focus();
        } else {
          g.id_nombre_gasto = nombreSelect.value;
          const n = nombresActivos.find(x => x.id === nombreSelect.value);
          g.nombre = n ? n.nombre : '';
          zonaLibre.classList.add('oculto');
        }
        this.cambio(false);
      });
      nombreLibre.addEventListener('input', () => { g.nombre = nombreLibre.value; this.cambio(false); });
      guardar.addEventListener('change', () => { g.guardarEnSistema = guardar.checked; this.cambio(false); });

      const enlazar = (control, campoGasto, evento = 'input') => {
        control.addEventListener(evento, () => { g[campoGasto] = control.value; this.cambio(false); });
        return control;
      };
      const moneda = selector(c.monedas.map(m => ({ valor: m.codigo, texto: m.codigo })), g.moneda, { disabled: dis });
      const tasa = entradaNumero(g.tasa, { disabled: dis, style: { width: '90px' } });
      const ponerMarcadorTasa = () => {
        const t = this.lista.tasas && this.lista.tasas[g.moneda];
        tasa.placeholder = g.moneda === this.lista.monedaBase ? '1' : (t ? 'lista: ' + fmt(parseNum(this.tasas[g.moneda]) || t.usada, 4) : 'escribe la tasa');
      };
      ponerMarcadorTasa();
      moneda.addEventListener('change', () => { g.moneda = moneda.value; ponerMarcadorTasa(); this.cambio(false); this.dibujarTasas(); });
      enlazar(tasa, 'tasa');

      const textoAplica = () => (g.aplica_a === 'TODOS' ? 'Todos los ítems' : g.aplica_a.length + ' ítem' + (g.aplica_a.length === 1 ? '' : 's'));
      const botonAplica = h('button', { class: 'boton chico', type: 'button', disabled: dis && false }, textoAplica());
      botonAplica.addEventListener('click', () => this.elegirAplicaA(g, () => { botonAplica.textContent = textoAplica(); }));

      const metodo = selector([{ valor: '', texto: 'De la lista' }].concat(c.metodosReparto.map(m => ({ valor: m, texto: NOMBRES_METODO[m] }))), g.metodo_reparto, { disabled: dis });
      enlazar(metodo, 'metodo_reparto', 'change');
      const estado = selector([{ valor: 'ESTIMADO', texto: 'Estimado' }, { valor: 'PAGADO', texto: 'Pagado' }], g.estado, { disabled: dis });
      enlazar(estado, 'estado', 'change');

      const refs = { montoBob: h('td', { class: 'num col-res fuerte' }), error: h('div', { class: 'chico', style: { color: 'var(--peligro)' } }) };
      const fila = h('tr', null,
        h('td', null, nombreSelect, zonaLibre, refs.error),
        h('td', null, enlazar(entrada(g.descripcion, { disabled: dis, placeholder: 'opcional' }), 'descripcion')),
        h('td', null, moneda),
        h('td', null, enlazar(entradaNumero(g.monto, { disabled: dis, style: { width: '110px' } }), 'monto')),
        h('td', null, tasa),
        refs.montoBob,
        h('td', null, botonAplica),
        h('td', null, metodo),
        h('td', null, estado, g.monto_estimado_anterior !== '' && g.monto_estimado_anterior !== null && g.monto_estimado_anterior !== undefined
          ? h('div', { class: 'chico suave' }, 'Estimado antes: ' + fmt(g.monto_estimado_anterior)) : null),
        h('td', { class: 'no-imprimir' }, h('div', { class: 'fila', style: { flexWrap: 'nowrap' } },
          h('button', { class: 'boton chico', type: 'button', title: 'Fecha de pago, beneficiario y comprobante', onclick: () => this.detallesGasto(g) }, 'Detalles'),
          this.editable ? h('button', { class: 'boton chico peligro icono', type: 'button', title: 'Quitar gasto', onclick: () => this.quitarGasto(i) }, '✕') : null)));
      this.refsGastos.push(refs);
      return fila;
    });

    agregar(vaciar(this.zonaGastos), 
      h('div', { class: 'tarjeta-titulo' },
        h('h2', null, 'Gastos y costos de importación (' + this.gastos.length + ')'),
        h('div', { class: 'espacio' }),
        this.editable ? h('button', { class: 'boton primario chico no-imprimir', type: 'button', onclick: () => this.agregarGasto() }, '+ Agregar gasto') : null),
      this.gastos.length ? h('div', { class: 'tabla-contenedor' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Gasto'), h('th', null, 'Descripción'), h('th', null, 'Moneda'), h('th', null, 'Monto'),
          h('th', null, 'Tipo de cambio'), h('th', { class: 'num col-res' }, 'Monto (Bs)'), h('th', null, 'Aplica a'), h('th', null, 'Reparto'),
          h('th', null, 'Estado'), h('th', { class: 'no-imprimir' }))),
        h('tbody', null, filas),
        h('tfoot', null, h('tr', null, h('td', { colspan: 5 }, 'Total de gastos de importación'),
          this.pieGastos = h('td', { class: 'num' }), h('td', { colspan: 4 })))))
        : h('div', { class: 'tabla-vacia' }, 'Sin gastos todavía: flete, seguro, despachante, aranceles, transporte, etc.'),
      h('p', { class: 'chico suave', style: { margin: '8px 0 0' } },
        'El tipo de cambio vacío usa el de la lista. Los impuestos y aranceles se registran como un gasto más.'));
  }

  agregarGasto() {
    this.gastos.push({
      id: '', id_nombre_gasto: '', nombre: '', guardarEnSistema: false, descripcion: '',
      moneda: this.ctx.catalogos.defectos.moneda_compra || 'USD', monto: '', tasa: '', aplica_a: 'TODOS',
      metodo_reparto: '', estado: 'ESTIMADO', monto_estimado_anterior: '', fecha_pago: '', beneficiario: '', comprobante: ''
    });
    this.resGastos.push(null);
    this.cambio(true);
    const filas = this.zonaGastos.querySelectorAll('tbody tr');
    const ultima = filas[filas.length - 1];
    if (ultima) { const s = ultima.querySelector('select'); if (s) s.focus(); ultima.scrollIntoView({ block: 'nearest' }); }
  }

  async quitarGasto(i) {
    const g = this.gastos[i];
    if (!(await confirmar('Quitar gasto', 'Se quitará el gasto "' + (g.nombre || 'sin nombre') + '".', 'Quitar', true))) return;
    this.gastos.splice(i, 1);
    this.resGastos.splice(i, 1);
    this.cambio(true);
  }

  elegirAplicaA(g, alTerminar) {
    const dis = !this.editable;
    const todos = h('input', { type: 'radio', name: 'aplica', checked: g.aplica_a === 'TODOS', disabled: dis });
    const algunos = h('input', { type: 'radio', name: 'aplica', checked: g.aplica_a !== 'TODOS', disabled: dis });
    const marcados = {};
    (g.aplica_a === 'TODOS' ? [] : g.aplica_a).forEach(c => { marcados[c] = true; });
    const checks = this.items.map(it => {
      const cb = h('input', { type: 'checkbox', checked: !!marcados[it.codigo], disabled: dis });
      cb.addEventListener('change', () => { algunos.checked = true; });
      return { it, cb };
    });
    modal({
      titulo: 'Aplicar gasto "' + (g.nombre || 'sin nombre') + '"',
      contenido: h('div', null,
        h('label', { class: 'check', style: { marginBottom: '6px' } }, todos, 'A todos los ítems de la lista'),
        h('label', { class: 'check', style: { marginBottom: '8px' } }, algunos, 'Solo a estos ítems:'),
        h('div', { style: { maxHeight: '320px', overflowY: 'auto', border: '1px solid var(--borde)', borderRadius: '6px', padding: '8px' } },
          checks.length ? checks.map(x => h('label', { class: 'check', style: { display: 'flex', padding: '3px 0' } }, x.cb,
            h('span', { class: 'mono' }, x.it.codigo), ' — ', x.it.nombre)) : h('span', { class: 'suave' }, 'La lista no tiene productos.'))),
      acciones: dis ? [{ texto: 'Cerrar' }] : [
        { texto: 'Cancelar' },
        {
          texto: 'Aplicar', clase: 'primario', onClick: () => {
            if (todos.checked) g.aplica_a = 'TODOS';
            else {
              const elegidos = checks.filter(x => x.cb.checked).map(x => x.it.codigo);
              if (!elegidos.length) { aviso('Marca al menos un ítem o elige "A todos".', 'error'); return false; }
              g.aplica_a = elegidos;
            }
            alTerminar();
            this.cambio(false);
            return true;
          }
        }
      ]
    });
  }

  detallesGasto(g) {
    const dis = !this.editable;
    const fecha = h('input', { type: 'date', value: g.fecha_pago, disabled: dis });
    const beneficiario = entrada(g.beneficiario, { disabled: dis });
    const comprobante = entrada(g.comprobante, { disabled: dis, placeholder: 'https://…' });
    modal({
      titulo: 'Detalles del gasto "' + (g.nombre || 'sin nombre') + '"',
      contenido: h('div', { class: 'rejilla' },
        campo('Fecha de pago', fecha), campo('Beneficiario', beneficiario),
        campo('Comprobante (enlace)', comprobante, 'Enlace a la factura o recibo, por ejemplo en Google Drive.', 'ancho-2'),
        g.comprobante ? h('a', { href: g.comprobante, target: '_blank', rel: 'noopener' }, 'Abrir comprobante') : null),
      acciones: dis ? [{ texto: 'Cerrar' }] : [
        { texto: 'Cancelar' },
        {
          texto: 'Aceptar', clase: 'primario', onClick: () => {
            g.fecha_pago = fecha.value; g.beneficiario = beneficiario.value; g.comprobante = comprobante.value;
            this.cambio(false);
            return true;
          }
        }
      ]
    });
  }

  /* ---------- Resultados ---------- */

  actualizarResultados() {
    let totCompra = 0, totGasto = 0, totCosto = 0, totMargen = 0, totUnid = 0, completo = true;
    (this.refsItems || []).forEach((refs, i) => {
      const r = this.resItems[i];
      const poner = (celda, principal, secundaria) => { agregar(vaciar(celda), principal, secundaria || null); };
      const chico = texto => h('div', { class: 'chico suave' }, texto);
      if (!r) {
        completo = false;
        ['subtotal', 'compra', 'asignado', 'gasto', 'costo', 'margen', 'caja', 'sugeridoTotal'].forEach(k => poner(refs[k], '…'));
        vaciar(refs.error);
        refs.fila.classList.remove('con-error');
        return;
      }
      const moneda = r.moneda_precio;
      poner(refs.subtotal, fmt(r.precio_unit_moneda * r.unidades) + ' ' + moneda,
        moneda !== this.lista.monedaBase ? chico(fmt(r.valor_compra_bob) + ' Bs') : null);
      poner(refs.compra, fmt(r.compra_unit_bob), moneda && moneda !== this.lista.monedaBase && r.tasa_precio
        ? chico(fmt(r.precio_unit_moneda) + ' ' + moneda + ' × ' + fmt(r.tasa_precio, 4)) : chico('sin conversión'));
      const totalGastosLista = (this.calculo && this.calculo.totales && this.calculo.totales.gastos_bob) || 0;
      poner(refs.asignado, fmt(r.gasto_asignado_bob),
        totalGastosLista > 0 ? chico(fmt(r.gasto_asignado_bob / totalGastosLista * 100, 1) + ' % de los gastos') : null);
      poner(refs.gasto, fmt(r.gasto_unit_bob),
        chico(fmt(r.gasto_asignado_bob) + ' ÷ ' + fmt(r.unidades, 0) + ' u.' +
          (r.aumento_pct === null || r.aumento_pct === undefined ? '' : ' · +' + fmt(r.aumento_pct, 1) + ' %')));
      poner(refs.costo, fmt(r.costo_unit_bob), moneda && moneda !== this.lista.monedaBase && r.costo_unit_moneda !== null ? chico(fmt(r.costo_unit_moneda) + ' ' + moneda) : null);
      poner(refs.margen, fmt(r.costo_margen_bob),
        r.margen_tipo === 'MANUAL' && r.recargo_equivalente !== null ? chico('= ' + fmt(r.recargo_equivalente, 1) + ' %')
          : chico(etiquetaMargen(r)));
      // Costo total sin margen = compra de toda la cantidad + todos los gastos que le tocan.
      poner(refs.caja, fmt(r.costo_total_bob),
        chico('compra ' + fmt(r.valor_compra_bob) + ' + gastos ' + fmt(r.gasto_asignado_bob)));
      poner(refs.sugeridoTotal, r.costo_margen_total_bob === null || r.costo_margen_total_bob === undefined ? '—' : fmt(r.costo_margen_total_bob),
        chico(fmt(r.unidades, 0) + ' unid. × ' + fmt(r.costo_margen_bob)));
      if (r.diferencia_mercado_bob === null || r.diferencia_mercado_bob === undefined) refs.mercado.textContent = '';
      else {
        const d = r.diferencia_mercado_bob;
        refs.mercado.textContent = (d >= 0 ? 'queda ' + fmt(d) + ' Bs bajo el mercado' : 'supera al mercado por ' + fmt(-d) + ' Bs');
        refs.mercado.style.color = d >= 0 ? 'var(--exito)' : 'var(--peligro)';
      }
      const errores = r.errores || [];
      agregar(vaciar(refs.error), errores.length ? h('span', { class: 'icono-error', title: errores.join('\n') }, '⚠') : null);
      refs.fila.classList.toggle('con-error', errores.length > 0);
      totUnid += r.unidades || 0;
      totCompra += (r.compra_unit_bob || 0) * (r.unidades || 0);
      totGasto += r.gasto_asignado_bob || 0;
      totCosto += (r.costo_unit_bob || 0) * (r.unidades || 0);
      totMargen += (r.costo_margen_bob || 0) * (r.unidades || 0);
    });
    if (this.pieItems && this.items.length) {
      const p = this.pieItems;
      const total = (celda, v, nota) => agregar(vaciar(celda), completo ? fmt(v) : '…', h('div', { class: 'chico suave' }, nota));
      agregar(vaciar(p.unidades), completo ? fmt(totUnid, 0) : '…', h('div', { class: 'chico suave' }, 'unidades'));
      total(p.subtotal, totCompra, 'total compra (Bs)');
      total(p.gasto, totGasto, 'total de gastos (100 %)');
      total(p.costo, totCosto, 'costo total sin margen');
      total(p.sugerido, totMargen, 'precio sugerido total');
    }
    let totalGastos = 0, gastosCompletos = true;
    (this.refsGastos || []).forEach((refs, i) => {
      const r = this.resGastos[i];
      refs.montoBob.textContent = r ? fmt(r.monto_bob) : '…';
      refs.error.textContent = r && r.error ? r.error : '';
      if (r) totalGastos += r.monto_bob || 0; else gastosCompletos = false;
    });
    if (this.pieGastos) this.pieGastos.textContent = gastosCompletos ? fmt(totalGastos) : '…';
    this.dibujarResumen();
    this.dibujarComparacion();
  }

  /** Ventana con el detalle del cálculo de un producto. */
  verDesglose(i) {
    const it = this.items[i];
    const r = this.resItems[i];
    if (!r) { aviso('Completa la cantidad y el precio del producto.', 'error'); return; }
    const moneda = r.moneda_precio;
    const base = this.lista.monedaBase;
    const linea = (rotulo, valor, fuerte) => h('tr', null, h('td', null, rotulo), h('td', { class: 'num' + (fuerte ? ' fuerte' : '') }, valor));
    const filasGastos = (r.desglose || []).map(d => h('tr', null,
      h('td', null, d.gasto, d.aplica_a_todos ? null : h('div', { class: 'chico suave' }, 'solo a algunos productos')),
      h('td', null, NOMBRES_METODO[d.metodo]),
      h('td', { class: 'num' }, fmt(d.monto_gasto_bob)),
      h('td', { class: 'num' }, explicarPeso(d, r) ),
      h('td', { class: 'num' }, fmt(d.proporcion * 100, 2) + ' %'),
      h('td', { class: 'num fuerte' }, fmt(d.asignado_bob)),
      h('td', { class: 'num' }, fmt(d.por_unidad_bob))));
    modal({
      titulo: it.codigo + ' — ' + it.nombre,
      ancho: true,
      contenido: h('div', null,
        h('h3', null, '1. Cantidad y precio de compra'),
        h('table', { class: 'tabla-contenedor', style: { marginBottom: '14px' } }, h('tbody', null,
          linea('Cantidad', fmtCorto(r.cajas) + ' cajas × ' + fmt(r.unid_caja, 0) + ' unid./caja = ' + fmt(r.unidades, 0) + ' unidades'),
          linea('Precio por unidad', fmt(r.precio_unit_moneda) + ' ' + moneda),
          linea('Subtotal de compra (sin otros costos)', fmt(r.unidades, 0) + ' × ' + fmt(r.precio_unit_moneda) + ' = ' + fmt(r.precio_unit_moneda * r.unidades) + ' ' + moneda),
          moneda !== base ? linea('Tipo de cambio', fmt(r.tasa_precio, 4) + ' Bs por 1 ' + moneda) : linea('Tipo de cambio', 'no se convierte (precio en ' + base + ')'),
          linea('Compra por unidad', fmt(r.compra_unit_bob) + ' Bs', true),
          linea('Valor de compra del producto', fmt(r.valor_compra_bob) + ' Bs'))),
        h('h3', null, '2. Gastos que le tocan a este producto'),
        filasGastos.length ? h('div', { class: 'tabla-contenedor', style: { marginBottom: '6px' } }, h('table', null,
          h('thead', null, h('tr', null, h('th', null, 'Gasto'), h('th', null, 'Reparto'), h('th', { class: 'num' }, 'Gasto total (Bs)'),
            h('th', { class: 'num' }, 'Este producto / total'), h('th', { class: 'num' }, 'Le toca'), h('th', { class: 'num' }, 'Bs'), h('th', { class: 'num' }, 'Bs por unidad'))),
          h('tbody', null, filasGastos),
          h('tfoot', null, h('tr', null, h('td', { colspan: 5 }, 'Total de gastos de este producto'),
            h('td', { class: 'num' }, fmt(r.gasto_asignado_bob)), h('td', { class: 'num' }, fmt(r.gasto_unit_bob))))))
          : h('p', { class: 'suave' }, 'No le toca ningún gasto.'),
        h('p', { class: 'chico suave', style: { marginTop: 0 } }, 'Cada gasto se reparte en proporción a lo que el producto representa del total: sus cajas, su valor de compra, su peso o su volumen, según el método.'),
        h('h3', null, '3. Resultado'),
        h('table', { class: 'tabla-contenedor' }, h('tbody', null,
          linea('Compra por unidad', fmt(r.compra_unit_bob) + ' Bs'),
          linea('+ Gastos por unidad', fmt(r.gasto_unit_bob) + ' Bs' + (r.aumento_pct !== null ? ' (+' + fmt(r.aumento_pct, 1) + ' %)' : '')),
          linea('= Costo de adquisición por unidad', fmt(r.costo_unit_bob) + ' Bs', true),
          linea('Costo total sin margen (' + fmt(r.unidades, 0) + ' unidades)', fmt(r.valor_compra_bob) + ' compra + ' + fmt(r.gasto_asignado_bob) + ' gastos = ' + fmt(r.costo_total_bob) + ' Bs', true),
          linea('Margen sugerido (no cambia el costo)', etiquetaMargen(r)),
          linea('Precio sugerido por unidad', fmt(r.costo_margen_bob) + ' Bs', true),
          linea('Precio sugerido de la cantidad', fmt(r.costo_margen_total_bob) + ' Bs'),
          r.precio_mercado_bob !== null ? linea('Precio de mercado por unidad', fmt(r.precio_mercado_bob) + ' Bs (diferencia con el precio sugerido: ' + fmt(r.diferencia_mercado_bob) + ' Bs)') : null))),
      acciones: [{ texto: 'Cerrar' }]
    });
  }

  dibujarResumen() {
    const t = (this.calculo && this.calculo.totales) || {};
    const moneda = this.cab.moneda_compra;
    const ind = (rotulo, valor, sub) => h('div', { class: 'indicador' }, h('div', { class: 'rotulo' }, rotulo), h('div', { class: 'valor' }, valor),
      sub ? h('div', { class: 'chico suave' }, sub) : null);
    const tasa = t.tasa_compra;
    agregar(vaciar(this.zonaResumen), 
      h('div', { class: 'tarjeta-titulo' }, h('h2', null, 'Resumen'),
        this.sucio ? h('span', { class: 'chico suave' }, 'Vista previa con los cambios sin guardar') : null),
      this.errorCalculo ? h('div', { class: 'mensaje error' }, h('strong', null, 'No se puede calcular todavía: '), this.errorCalculo) : null,
      h('div', { class: 'indicadores' },
        ind('Productos', fmt(t.items, 0), fmt(t.cajas, 0) + ' cajas · ' + fmt(t.unidades, 0) + ' unidades'),
        ind('Compra (Bs)', fmt(t.compra_bob), tasa ? fmt(t.compra_bob / tasa) + ' ' + moneda : null),
        ind('Gastos de importación (Bs)', fmt(t.gastos_bob), tasa ? fmt(t.gastos_bob / tasa) + ' ' + moneda : null),
        ind('Costo total sin margen (Bs)', fmt(t.costo_bob), 'compra + gastos' + (tasa ? ' · ' + fmt(t.costo_bob / tasa) + ' ' + moneda : '')),
        ind('Precio sugerido total (Bs)', fmt((this.resItems || []).reduce((a, r) => a + (r && r.costo_margen_total_bob ? r.costo_margen_total_bob : 0), 0)), 'con el margen sugerido'),
        ind('Factor de importación', t.factor_importacion ? fmt(t.factor_importacion, 3) : '—', 'Costo ÷ compra'),
        ind('Tipo de cambio de compra', tasa ? fmt(tasa, 4) : '—', tasa ? 'Bs por 1 ' + moneda : 'falta la tasa')),
      mensaje('error', this.editable ? 'Para terminar la lista corrige:' : 'Problemas:', this.calculo && this.calculo.errores),
      mensaje('aviso', 'Avisos:', this.calculo && this.calculo.avisos));
  }

  dibujarComparacion() {
    const comp = this.comparacion;
    if (!comp || !this.items.length) { vaciar(this.zonaComparacion).classList.add('oculto'); return; }
    this.zonaComparacion.classList.remove('oculto');
    const metodos = ['CAJA', 'VALOR', 'PESO', 'VOLUMEN'];
    const actual = this.cab.metodo_reparto;
    agregar(vaciar(this.zonaComparacion), 
      h('div', { class: 'tarjeta-titulo' }, h('h2', null, 'Comparación de métodos de reparto'),
        h('span', { class: 'chico suave' }, 'Costo de adquisición por unidad (Bs) si todos los gastos se repartieran con cada método.')),
      h('div', { class: 'tabla-contenedor' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Código'), h('th', null, 'Producto'),
          metodos.map(m => h('th', { class: 'num' + (m === actual ? ' col-destacada' : '') }, NOMBRES_METODO[m] + (m === actual ? ' (actual)' : ''))))),
        h('tbody', null, this.items.map(it => h('tr', null,
          h('td', { class: 'mono' }, it.codigo), h('td', null, it.nombre),
          metodos.map(m => {
            const v = comp[m] ? comp[m][it.codigo] : null;
            return h('td', { class: 'num' + (m === actual ? ' col-destacada' : '') }, v === null || v === undefined ? h('span', { class: 'chico suave' }, 'falta dato') : fmt(v));
          })))))),
      h('p', { class: 'chico suave', style: { margin: '8px 0 0' } }, '"Falta dato": algún producto no tiene el peso o el volumen de la caja.'));
  }

  /* ---------- Acciones ---------- */

  /** Abre la ventana para elegir columnas y descargar en PDF o Excel. */
  descargar() {
    if (this.editable) this.recalcular();
    abrirDescarga(() => this.datosExportar(), () => {
      if (this.sucio) aviso('La descarga incluye los cambios que todavía no guardaste.');
    });
  }

  datosExportar() {
    const d = this.datosCalculo();
    return {
      sistema: this.ctx.catalogos.nombreSistema || 'Jakthapiri',
      usuario: this.ctx.usuario.nombre,
      lista: this.lista,
      cab: Object.assign({}, this.cab, { margen_valor: d.cab.margen_valor }),
      tasas: d.cab.tasas,
      items: this.items,
      resultados: this.resItems,
      gastos: this.gastos.map((g, i) => Object.assign({}, g, { nombre: d.gastos[i].nombre, monto: d.gastos[i].monto })),
      resGastos: this.resGastos,
      totales: this.calculo && this.calculo.totales,
      errores: this.calculo && this.calculo.errores
    };
  }

  async guardar(silencioso) {
    this.recalcularLuego.cancelar();
    const r = await api('listaGuardar', Object.assign({ id: this.lista.id }, this.pedido()));
    this.cargarDatos(r);
    this.dibujar();
    if (this.gastos.some(g => g.id_nombre_gasto)) this.ctx.recargarCatalogos().catch(() => {});
    if (!silencioso) aviso('Lista guardada.', 'exito');
  }

  async guardarYSalir() {
    await this.guardar(true);
    aviso('Lista ' + this.lista.id + ' guardada.', 'exito');
    location.hash = '#/listas';
  }

  /** Guarda y termina la lista en un solo pedido al servidor. */
  async terminarLista() {
    const ok = await confirmar('Terminar lista',
      (this.sucio ? 'Se guardarán tus cambios y la lista ' : 'La lista ') + this.lista.id +
      ' quedará terminada: fija como historial y sin poder editarse. Solo un administrador puede reabrirla. ¿Terminar?', 'Terminar lista');
    if (!ok) return;
    this.recalcularLuego.cancelar();
    const r = await api('listaGuardar', Object.assign({ id: this.lista.id, terminar: true }, this.pedido()));
    this.cargarDatos(r);
    this.dibujar();
    if (r.terminada) aviso('Lista terminada.', 'exito');
    else aviso('Se guardó, pero no se pudo terminar. ' + (r.motivo || ''), 'error');
  }

  async cambiarEstado(estado, sinPreguntar) {
    if (!sinPreguntar && estado === 'BORRADOR') {
      const ok = await confirmar('Reabrir lista', 'La lista volverá a borrador y se podrá editar. ¿Continuar?', 'Reabrir');
      if (!ok) return;
    }
    const r = await api('listaCambiarEstado', { id: this.lista.id, estado });
    this.cargarDatos(r);
    this.dibujar();
    aviso('Lista ' + (estado === 'CERRADA' ? 'terminada' : estado === 'BORRADOR' ? 'reabierta' : 'anulada') + '.', 'exito');
  }

  async anular() {
    const ok = await confirmar('Anular lista', 'La lista quedará anulada: se conserva visible, pero no se podrá editar ni reabrir. ¿Anular ' + this.lista.id + '?', 'Anular', true);
    if (!ok) return;
    this.sucio = false;
    await this.cambiarEstado('ANULADA', true);
  }

  async duplicar() {
    if (this.sucio) {
      const ok = await confirmar('Cambios sin guardar', 'La copia se hace con lo guardado. ¿Guardar primero tus cambios?', 'Guardar y duplicar');
      if (!ok) return;
      await this.guardar(true);
    }
    const nombre = entrada('Copia de ' + this.lista.nombre);
    modal({
      titulo: 'Duplicar ' + this.lista.id,
      contenido: h('div', null,
        h('p', { class: 'chico suave', style: { marginTop: 0 } }, 'Se crea una lista nueva con los mismos productos y gastos, el tipo de cambio de hoy y los gastos como estimados.'),
        campo('Nombre de la lista nueva', nombre)),
      acciones: [
        { texto: 'Cancelar' },
        {
          texto: 'Duplicar', clase: 'primario', onClick: async () => {
            const r = await api('listaDuplicar', { id: this.lista.id, nombre: nombre.value });
            this.sucio = false;
            location.hash = '#/lista/' + r.lista.id;
            aviso('Lista duplicada: ' + r.lista.id, 'exito');
            return true;
          }
        }
      ]
    });
  }
}

/** 2.5 → "2,5" · 2 → "2" */
function fmtCorto(n) {
  const v = Math.round(Number(n) * 100) / 100;
  return Number.isInteger(v) ? String(v) : String(v).replace('.', ',');
}

function etiquetaMargen(r) {
  const v = fmtCorto(r.margen_valor);
  const tipo = { RECARGO: 'recargo ' + v + ' %', MARGEN: 'margen ' + v + ' %', MONTO: '+ ' + v + ' Bs', MANUAL: 'manual' }[r.margen_tipo] || '';
  return tipo + (r.margen_propio ? ' (propio)' : ' (de la lista)');
}

/** Qué cuenta el producto en el reparto: cajas, valor, kg o m³. */
function explicarPeso(d, r) {
  if (d.metodo === 'CAJA') return fmtCorto(d.peso_item) + ' de ' + fmtCorto(d.suma_pesos) + ' cajas';
  if (d.metodo === 'VALOR') return fmt(d.peso_item) + ' de ' + fmt(d.suma_pesos) + ' Bs';
  if (d.metodo === 'PESO') return fmtCorto(d.peso_item) + ' de ' + fmtCorto(d.suma_pesos) + ' kg';
  return fmt(d.peso_item, 3) + ' de ' + fmt(d.suma_pesos, 3) + ' m³';
}
