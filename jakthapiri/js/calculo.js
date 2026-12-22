/**
 * Jakthapiri — fórmulas de cálculo para la página.
 * ARCHIVO GENERADO AUTOMÁTICAMENTE desde apps-script/Calculo.gs con generar_calculo.py: no editar a mano.
 * La página calcula al instante con estas fórmulas; al guardar, el servidor calcula con las mismas y guarda.
 */
const METODOS_REPARTO = ['CAJA', 'VALOR', 'PESO', 'VOLUMEN'];

function parsearNumero_(valor) {
  if (typeof valor === 'number') return valor;
  let s = String(valor === null || valor === undefined ? '' : valor).trim().replace(/\s/g, '');
  if (s === '') return NaN;
  const coma = s.lastIndexOf(','), punto = s.lastIndexOf('.');
  if (coma !== -1 && punto !== -1) s = coma > punto ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (coma !== -1) s = s.replace(',', '.');
  if (!/^-?\d*\.?\d+$/.test(s)) return NaN;
  return Number(s);
}

/**
 * Jakthapiri — Etapa 6: fórmulas de cálculo (ver "Reparto de gastos y fórmulas de cálculo" en el documento).
 *
 * Todas las fórmulas viven aquí y no leen ni escriben la hoja: reciben datos y devuelven resultados.
 * Para cada ítem:
 *   1. Gasto asignado = G × w ÷ suma de w de los ítems a los que aplica el gasto.
 *   2. Gasto por unidad = gasto asignado ÷ unidades del ítem (cajas × unid. por caja).
 *   3. Compra por unidad en BOB = precio por unidad × tipo de cambio.
 *   4. Costo de adquisición por unidad = compra por unidad + gasto por unidad.
 *   5. Costo con margen mínimo según el tipo de margen.
 * Peso w por método: CAJA = cajas · VALOR = valor de compra en BOB · PESO = cajas × kg por caja ·
 * VOLUMEN = cajas × m³ por caja.
 *
 * Prueba de referencia (documento): G = 7.000 BOB, tasa 12,00, recargo 30 %.
 *   A: 10 cajas × 50 unid. a 2 USD · B: 4 cajas × 12 unid. a 30 USD
 *   Por caja:  A = 34,00 (con margen 44,20) · B = 401,67 (522,17)
 *   Por valor: A = 29,74 · B = 446,07
 */

const NOMBRES_METODO = { CAJA: 'por caja', VALOR: 'por valor', PESO: 'por peso', VOLUMEN: 'por volumen' };

/**
 * cab:    { moneda_compra, monedaBase, tasas: { USD: 11.74, ... } (tasa usada, BOB por unidad),
 *           metodo_reparto, margen_tipo, margen_valor }
 * items:  [ { codigo, nombre, cajas, unidades?, unid_caja, moneda_precio?, precio, precio_por ('UNIDAD'|'CAJA'),
 *             peso_caja_kg, volumen_caja_m3, margen_tipo, margen_valor, precio_mercado_bob } ]
 *         (cajas puede tener decimales si se compró por unidades; unidades vacías = cajas × unid_caja;
 *          moneda_precio vacía = moneda de compra de la lista; margen_tipo vacío = usa el de la lista)
 * gastos: [ { id, nombre, moneda, monto, tasa (vacía = la de la lista), aplica_a ('TODOS' o lista de códigos),
 *             metodo_reparto (vacío = el de la lista) } ]
 *
 * Devuelve { items, gastos, totales, errores, avisos }. Los montos no se redondean.
 */
function calcularLista_(cab, items, gastos) {
  const errores = [];
  const avisos = [];
  const base = cab.monedaBase || 'BOB';
  const tasaDe = m => (m === base ? 1 : Number((cab.tasas || {})[m]));

  const t = tasaDe(cab.moneda_compra);
  if (!(t > 0)) errores.push('Falta el tipo de cambio de ' + cab.moneda_compra + ', la moneda de compra.');

  // Paso 3 y datos base del reparto. Cada ítem puede tener su propia moneda de precio.
  const res = items.map(it => {
    const unidades = vacio_(it.unidades) ? num_(it.cajas) * num_(it.unid_caja) : num_(it.unidades);
    const monedaPrecio = it.moneda_precio || cab.moneda_compra;
    const tPrecio = tasaDe(monedaPrecio);
    const precioUnit = it.precio_por === 'CAJA' ? num_(it.precio) / num_(it.unid_caja) : num_(it.precio);
    const compraUnit = tPrecio > 0 ? precioUnit * tPrecio : 0;
    const r = {
      codigo: it.codigo,
      nombre: it.nombre,
      cajas: num_(it.cajas),
      unid_caja: num_(it.unid_caja),
      unidades: unidades,
      moneda_precio: monedaPrecio,
      tasa_precio: tPrecio > 0 ? tPrecio : null,
      precio_unit_moneda: precioUnit,
      compra_unit_bob: compraUnit,
      valor_compra_bob: compraUnit * unidades,
      peso_total_kg: vacio_(it.peso_caja_kg) ? null : num_(it.cajas) * num_(it.peso_caja_kg),
      volumen_total_m3: vacio_(it.volumen_caja_m3) ? null : num_(it.cajas) * num_(it.volumen_caja_m3),
      gasto_asignado_bob: 0,
      desglose: [],
      errores: []
    };
    if (!(tPrecio > 0)) r.errores.push('Falta el tipo de cambio de ' + monedaPrecio + ' (moneda del precio).');
    return r;
  });
  const porCodigo = {};
  res.forEach(r => { porCodigo[r.codigo] = r; });

  // Pasos 1 y 2: reparto de cada gasto.
  let totalGastos = 0;
  let totalRepartido = 0;
  const gastosRes = gastos.map(g => {
    const tasa = !vacio_(g.tasa) && num_(g.tasa) > 0 ? num_(g.tasa) : tasaDe(g.moneda);
    const metodo = g.metodo_reparto || cab.metodo_reparto || 'CAJA';
    const salida = { id: g.id, nombre: g.nombre, moneda: g.moneda, monto: num_(g.monto), tasa: tasa, metodo_reparto: metodo,
      monto_bob: 0, repartido: false, error: '' };

    if (!(tasa > 0)) {
      salida.error = 'Falta el tipo de cambio de ' + g.moneda + '.';
      errores.push('Gasto "' + g.nombre + '": ' + salida.error);
      return salida;
    }
    salida.monto_bob = num_(g.monto) * tasa;
    totalGastos += salida.monto_bob;

    const aplicables = aplicaATodos_(g.aplica_a) ? res : listaCodigos_(g.aplica_a).map(c => porCodigo[c]).filter(Boolean);
    if (!aplicables.length) {
      salida.error = 'No aplica a ningún ítem de la lista.';
      errores.push('Gasto "' + g.nombre + '": ' + salida.error);
      return salida;
    }

    const pesos = aplicables.map(r => pesoReparto_(r, metodo));
    const sinDato = aplicables.filter((r, i) => pesos[i] === null);
    if (sinDato.length) {
      const dato = metodo === 'PESO' ? 'el peso de la caja' : 'el volumen de la caja';
      salida.error = 'Para repartir ' + NOMBRES_METODO[metodo] + ' falta ' + dato + ' en: ' + sinDato.map(r => r.codigo).join(', ') + '.';
      errores.push('Gasto "' + g.nombre + '": ' + salida.error);
      sinDato.forEach(r => r.errores.push('Falta ' + dato + ' (lo pide el gasto "' + g.nombre + '").'));
      return salida;
    }
    const suma = pesos.reduce((a, b) => a + b, 0);
    if (!(suma > 0)) {
      salida.error = 'No se puede repartir ' + NOMBRES_METODO[metodo] + ': la suma de los pesos de reparto es cero.';
      errores.push('Gasto "' + g.nombre + '": ' + salida.error);
      return salida;
    }
    aplicables.forEach((r, i) => {
      const asignado = salida.monto_bob * pesos[i] / suma;
      r.gasto_asignado_bob += asignado;
      r.desglose.push({
        gasto: g.nombre, metodo: metodo, monto_gasto_bob: salida.monto_bob, peso_item: pesos[i], suma_pesos: suma,
        proporcion: pesos[i] / suma, asignado_bob: asignado, por_unidad_bob: r.unidades > 0 ? asignado / r.unidades : 0,
        aplica_a_todos: aplicaATodos_(g.aplica_a)
      });
    });
    totalRepartido += salida.monto_bob;
    salida.repartido = true;
    return salida;
  });

  // Pasos 4 y 5.
  let totalCompra = 0, totalCosto = 0, totalCajas = 0, totalUnidades = 0;
  res.forEach((r, i) => {
    const it = items[i];
    r.gasto_unit_bob = r.unidades > 0 ? r.gasto_asignado_bob / r.unidades : 0;
    r.costo_unit_bob = r.compra_unit_bob + r.gasto_unit_bob;
    r.costo_caja_bob = r.costo_unit_bob * r.unid_caja;
    r.factor_importacion = r.compra_unit_bob > 0 ? r.costo_unit_bob / r.compra_unit_bob : null;
    r.aumento_pct = r.compra_unit_bob > 0 ? r.gasto_unit_bob / r.compra_unit_bob * 100 : null;

    const propio = !vacio_(it.margen_tipo);
    const tipo = propio ? it.margen_tipo : (cab.margen_tipo || 'RECARGO');
    const valor = propio ? it.margen_valor : cab.margen_valor;
    const m = aplicarMargen_(r.costo_unit_bob, tipo, valor);
    r.margen_tipo = tipo;
    r.margen_valor = vacio_(valor) ? 0 : num_(valor);
    r.margen_propio = propio;
    r.costo_margen_bob = m.valor;
    r.costo_margen_caja_bob = m.valor === null ? null : m.valor * r.unid_caja;
    // Costo de toda la cantidad comprada del ítem (las unidades ingresadas, o cajas × unid. por caja).
    r.costo_total_bob = r.costo_unit_bob * r.unidades;
    r.costo_margen_total_bob = m.valor === null ? null : m.valor * r.unidades;
    r.recargo_equivalente = m.recargo;
    if (m.error) r.errores.push(m.error);
    if (m.aviso) avisos.push(r.codigo + ': ' + m.aviso);

    r.precio_mercado_bob = vacio_(it.precio_mercado_bob) ? null : num_(it.precio_mercado_bob);
    r.diferencia_mercado_bob = r.precio_mercado_bob === null || r.costo_margen_bob === null ? null : r.precio_mercado_bob - r.costo_margen_bob;

    // Los mismos valores en la moneda del precio del ítem.
    const tp = r.tasa_precio;
    r.compra_unit_moneda = tp ? r.compra_unit_bob / tp : null;
    r.costo_unit_moneda = tp ? r.costo_unit_bob / tp : null;
    r.costo_margen_moneda = tp && r.costo_margen_bob !== null ? r.costo_margen_bob / tp : null;

    if (r.unidades <= 0) r.errores.push('El ítem no tiene unidades.');
    if (num_(it.precio) <= 0) avisos.push(r.codigo + ': el precio de compra es cero.');
    if (r.cajas % 1 !== 0) avisos.push(r.codigo + ': ' + fmtCorto_(r.unidades) + ' unidades no completan cajas (' + fmtCorto_(r.cajas) + ' cajas de ' + r.unid_caja + '); el reparto por caja cuenta la fracción.');
    r.errores.forEach(e => errores.push(r.codigo + ': ' + e));

    totalCompra += r.valor_compra_bob;
    totalCosto += r.costo_unit_bob * r.unidades;
    totalCajas += r.cajas;
    totalUnidades += r.unidades;
  });

  // Verificación: lo repartido debe ser igual al total de gastos.
  const asignado = res.reduce((a, r) => a + r.gasto_asignado_bob, 0);
  const diferencia = totalGastos - asignado;
  if (Math.abs(diferencia) > 0.005 && !errores.length) {
    errores.push('La suma de los gastos asignados no coincide con el total de gastos (diferencia ' + diferencia.toFixed(2) + ' BOB).');
  }

  return {
    items: res,
    gastos: gastosRes,
    totales: {
      items: res.length,
      cajas: totalCajas,
      unidades: totalUnidades,
      compra_bob: totalCompra,
      gastos_bob: totalGastos,
      gastos_repartidos_bob: asignado,
      diferencia_reparto_bob: diferencia,
      costo_bob: totalCosto,
      factor_importacion: totalCompra > 0 ? totalCosto / totalCompra : null,
      tasa_compra: t > 0 ? t : null
    },
    errores: errores,
    avisos: avisos
  };
}

/** Costo por unidad de cada ítem con los cuatro métodos, para compararlos. { CAJA: { codigo: costo|null }, ... } */
function compararMetodos_(cab, items, gastos) {
  const res = {};
  METODOS_REPARTO.forEach(metodo => {
    const gastosForzados = gastos.map(g => Object.assign({}, g, { metodo_reparto: metodo }));
    const c = calcularLista_(Object.assign({}, cab, { metodo_reparto: metodo }), items, gastosForzados);
    const fallo = c.gastos.some(g => !g.repartido && g.error);
    res[metodo] = {};
    c.items.forEach(r => { res[metodo][r.codigo] = fallo ? null : r.costo_unit_bob; });
  });
  return res;
}

/**
 * RECARGO: costo × (1 + % ÷ 100) · MARGEN: costo ÷ (1 − % ÷ 100) · MONTO: costo + monto ·
 * MANUAL: el valor escrito. Devuelve { valor, recargo (equivalente, %), error, aviso }.
 */
function aplicarMargen_(costo, tipo, valorCrudo) {
  const v = vacio_(valorCrudo) ? 0 : num_(valorCrudo);
  let valor = null, error = '', aviso = '';
  if (tipo === 'RECARGO') valor = costo * (1 + v / 100);
  else if (tipo === 'MARGEN') {
    if (v >= 100) error = 'El margen sobre el resultado debe ser menor que 100 %.';
    else valor = costo / (1 - v / 100);
  } else if (tipo === 'MONTO') valor = costo + v;
  else if (tipo === 'MANUAL') {
    if (vacio_(valorCrudo)) error = 'Escribe el valor con margen (tipo manual).';
    else {
      valor = v;
      if (v < costo) aviso = 'el valor manual es menor que el costo de adquisición.';
    }
  } else error = 'Tipo de margen no válido: ' + tipo + '.';
  if (v < 0) error = 'El margen no puede ser negativo.';
  const recargo = valor !== null && costo > 0 ? (valor / costo - 1) * 100 : null;
  return { valor: error ? null : valor, recargo: error ? null : recargo, error: error, aviso: aviso };
}

function pesoReparto_(r, metodo) {
  if (metodo === 'CAJA') return r.cajas;
  if (metodo === 'VALOR') return r.valor_compra_bob;
  if (metodo === 'PESO') return r.peso_total_kg === null || !(r.peso_total_kg > 0) ? null : r.peso_total_kg;
  if (metodo === 'VOLUMEN') return r.volumen_total_m3 === null || !(r.volumen_total_m3 > 0) ? null : r.volumen_total_m3;
  return null;
}

function aplicaATodos_(aplicaA) {
  return vacio_(aplicaA) || aplicaA === 'TODOS' || (Array.isArray(aplicaA) && !aplicaA.length);
}

/** 'A,B' o ['A','B'] → ['A','B'] */
function listaCodigos_(aplicaA) {
  const lista = Array.isArray(aplicaA) ? aplicaA : String(aplicaA).split(',');
  return lista.map(c => String(c).trim()).filter(Boolean);
}

function fmtCorto_(n) {
  return String(Math.round(n * 100) / 100).replace('.', ',');
}

function vacio_(v) {
  return v === undefined || v === null || String(v).trim() === '';
}

function num_(v) {
  if (typeof v === 'number') return v;
  const n = parsearNumero_(v);
  return isNaN(n) ? 0 : n;
}


export { calcularLista_ as calcularLista, compararMetodos_ as compararMetodos, aplicarMargen_ as aplicarMargen };
