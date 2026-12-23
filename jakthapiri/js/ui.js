/**
 * Jakthapiri — utilidades de interfaz: creación de elementos, formatos de número y fecha,
 * avisos, ventanas y formularios.
 * Todo el texto se inserta con textContent, nunca como HTML, para evitar inyección de código.
 */

/**
 * h('div', { class: 'x', onclick: fn }, 'texto', otroNodo, [lista], null)
 * Atributos especiales: class, style (objeto o texto), dataset (objeto), on* (eventos),
 * value, checked, disabled, selected (propiedades).
 */
export function h(etiqueta, atributos, ...hijos) {
  const el = document.createElement(etiqueta);
  const attrs = atributos || {};
  Object.keys(attrs).forEach(k => {
    const v = attrs[k];
    if (v === undefined || v === null || v === false) return;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  });
  agregarHijos(el, hijos);
  return el;
}

function agregarHijos(el, hijos) {
  hijos.forEach(hijo => {
    if (hijo === null || hijo === undefined || hijo === false) return;
    if (Array.isArray(hijo)) agregarHijos(el, hijo);
    else if (hijo instanceof Node) el.appendChild(hijo);
    else el.appendChild(document.createTextNode(String(hijo)));
  });
}

/** Como el.append(), pero ignora null, undefined y false, y acepta listas. */
export function agregar(el, ...hijos) {
  agregarHijos(el, hijos);
  return el;
}

export function vaciar(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/* ---------- Números ---------- */

/** 1234.5 → "1.234,50". Punto de miles y coma decimal. null/NaN → "—". */
export function fmt(n, decimales = 2) {
  if (n === null || n === undefined || n === '' || isNaN(Number(n))) return '—';
  const v = Number(n);
  const signo = v < 0 ? '-' : '';
  const fijo = Math.abs(v).toFixed(decimales);
  const [entero, dec] = fijo.split('.');
  const conMiles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return signo + conMiles + (dec ? ',' + dec : '');
}

/** Número para un campo editable: 1234.5 → "1234,5" (sin miles). */
export function numEditable(n) {
  if (n === null || n === undefined || n === '') return '';
  return String(n).replace('.', ',');
}

/** "1.234,5" → 1234.5 · "1,5" → 1.5 · "1234.5" → 1234.5 · "" → NaN */
export function parseNum(valor) {
  if (typeof valor === 'number') return valor;
  let s = String(valor === null || valor === undefined ? '' : valor).trim().replace(/\s/g, '');
  if (s === '') return NaN;
  const coma = s.lastIndexOf(','), punto = s.lastIndexOf('.');
  if (coma !== -1 && punto !== -1) s = coma > punto ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (coma !== -1) s = s.replace(',', '.');
  if (!/^-?\d*\.?\d+$/.test(s)) return NaN;
  return Number(s);
}

/* ---------- Fechas ---------- */

export function hoyTexto() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/** "2026-12-21" → "21/12/2026" */
export function fmtFecha(texto) {
  if (!texto) return '—';
  const s = String(texto).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4);
}

/** ISO completo → "21/12/2026 14:05" en hora local. */
export function fmtFechaHora(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear() +
    ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

/* ---------- Avisos ---------- */

export function aviso(mensaje, tipo = 'info', ms = 4500) {
  let caja = document.getElementById('avisos-flotantes');
  if (!caja) { caja = h('div', { id: 'avisos-flotantes', class: 'avisos-flotantes', role: 'status' }); document.body.appendChild(caja); }
  const el = h('div', { class: 'aviso-flotante ' + tipo }, mensaje);
  caja.appendChild(el);
  setTimeout(() => el.remove(), tipo === 'error' ? Math.max(ms, 7000) : ms);
}

export function avisoError(err) {
  aviso(err && err.message ? err.message : String(err), 'error');
}

/* ---------- Ventanas ---------- */

/**
 * modal({ titulo, contenido: Node, acciones: [{ texto, clase, onClick: async () => true|false } | { elemento: Node }], ancho })
 * Si onClick devuelve false, la ventana sigue abierta. Devuelve { cerrar, cuerpo }.
 */
export function modal({ titulo, contenido, acciones = [], ancho = false, alCerrar }) {
  const anterior = document.activeElement;
  const fondo = h('div', { class: 'fondo-modal', role: 'dialog', 'aria-modal': 'true' });
  const cerrar = () => {
    fondo.remove();
    document.removeEventListener('keydown', porTecla);
    if (alCerrar) alCerrar();
    if (anterior && anterior.focus) anterior.focus();
  };
  const porTecla = e => { if (e.key === 'Escape') cerrar(); };
  const cuerpo = h('div', { class: 'modal-cuerpo' }, contenido);
  const pie = h('div', { class: 'modal-pie' }, acciones.map(a => {
    if (a.elemento) return a.elemento;
    const b = h('button', { class: 'boton ' + (a.clase || ''), type: 'button' }, a.texto);
    b.addEventListener('click', async () => {
      if (!a.onClick) { cerrar(); return; }
      b.disabled = true;
      try {
        const seguir = await a.onClick();
        if (seguir !== false) cerrar();
      } catch (err) {
        avisoError(err);
      } finally {
        b.disabled = false;
      }
    });
    return b;
  }));
  fondo.appendChild(h('div', { class: 'modal' + (ancho ? ' ancho' : '') },
    h('div', { class: 'modal-cabecera' }, h('h2', null, titulo),
      h('button', { class: 'modal-cerrar', type: 'button', 'aria-label': 'Cerrar', onclick: cerrar }, '×')),
    cuerpo,
    acciones.length ? pie : null));
  fondo.addEventListener('mousedown', e => { if (e.target === fondo) cerrar(); });
  document.addEventListener('keydown', porTecla);
  document.body.appendChild(fondo);
  const primero = cuerpo.querySelector('input, select, textarea');
  if (primero) setTimeout(() => primero.focus(), 0);
  return { cerrar, cuerpo };
}

/** Pregunta sí/no. Devuelve una promesa con true o false. */
export function confirmar(titulo, mensaje, textoSi = 'Aceptar', peligro = false) {
  return new Promise(resolver => {
    let respondido = false;
    modal({
      titulo,
      contenido: h('p', { style: { margin: 0 } }, mensaje),
      acciones: [
        { texto: 'Cancelar', onClick: () => { respondido = true; resolver(false); } },
        { texto: textoSi, clase: peligro ? 'peligro' : 'primario', onClick: () => { respondido = true; resolver(true); } }
      ],
      alCerrar: () => { if (!respondido) resolver(false); }
    });
  });
}

/* ---------- Formularios ---------- */

/** Campo con etiqueta: campo('Nombre', input, 'texto de ayuda') */
export function campo(etiqueta, control, ayuda, clase) {
  return h('label', { class: 'campo' + (clase ? ' ' + clase : '') },
    h('span', null, etiqueta),
    control,
    ayuda ? h('span', { class: 'ayuda' }, ayuda) : null);
}

/** opciones: [{ valor, texto }] o ['A', 'B'] */
export function selector(opciones, valor, atributos) {
  return h('select', atributos || {}, opciones.map(o => {
    const op = typeof o === 'object' ? o : { valor: o, texto: o };
    return h('option', { value: op.valor, selected: String(op.valor) === String(valor) }, op.texto);
  }));
}

export function entrada(valor, atributos) {
  return h('input', Object.assign({ type: 'text', value: valor === undefined || valor === null ? '' : valor }, atributos || {}));
}

export function entradaNumero(valor, atributos) {
  return h('input', Object.assign({ type: 'text', inputmode: 'decimal', class: 'num', value: numEditable(valor) }, atributos || {}));
}

/** Botón que muestra un indicador mientras corre la acción. */
export function botonAccion(texto, clase, accion) {
  const b = h('button', { class: 'boton ' + (clase || ''), type: 'button' }, texto);
  b.addEventListener('click', async () => {
    if (b.disabled) return;
    const original = b.textContent;
    b.disabled = true;
    vaciar(b).appendChild(h('span', { class: 'girando' }));
    b.appendChild(document.createTextNode(' ' + original));
    try { await accion(); } catch (err) { avisoError(err); } finally {
      if (b.isConnected) { b.disabled = false; vaciar(b).appendChild(document.createTextNode(original)); }
    }
  });
  return b;
}

export function etiqueta(texto, clase) {
  return h('span', { class: 'etiqueta ' + (clase || texto) }, texto);
}

export function mensaje(tipo, titulo, lista) {
  if (!lista || !lista.length) return null;
  return h('div', { class: 'mensaje ' + tipo }, h('strong', null, titulo), h('ul', null, lista.map(t => h('li', null, t))));
}

/** Espera ms desde la última llamada antes de ejecutar fn. */
export function conRetardo(fn, ms) {
  let id = null;
  const envuelta = (...args) => { clearTimeout(id); id = setTimeout(() => fn(...args), ms); };
  envuelta.cancelar = () => clearTimeout(id);
  return envuelta;
}

/** Cómo se muestra cada estado de lista (CERRADA se muestra como Terminada). */
export const NOMBRES_ESTADO = { BORRADOR: 'BORRADOR', CERRADA: 'TERMINADA', ANULADA: 'ANULADA' };

export const NOMBRES_ROL = { ADMIN_GENERAL: 'Admin general', ADMINISTRADOR: 'Administrador', USUARIO: 'Usuario' };
export const NOMBRES_METODO = { CAJA: 'Por caja', VALOR: 'Por valor', PESO: 'Por peso', VOLUMEN: 'Por volumen' };
export const AYUDA_METODO = {
  CAJA: 'Cada caja carga la misma parte de los gastos.',
  VALOR: 'Cada ítem carga gastos en proporción a su valor de compra.',
  PESO: 'Cada ítem carga gastos en proporción a su peso (necesita el peso de la caja).',
  VOLUMEN: 'Cada ítem carga gastos en proporción a su volumen (necesita el volumen de la caja).'
};
export const NOMBRES_MARGEN = {
  RECARGO: 'Recargo sobre el costo (%)',
  MARGEN: 'Margen sobre el resultado (%)',
  MONTO: 'Monto fijo (Bs por unidad)',
  MANUAL: 'Manual (valor final)'
};
export const AYUDA_MARGEN = {
  RECARGO: 'Suma un porcentaje al costo. Ej.: 30 % sobre 34,00 = 44,20.',
  MARGEN: 'El porcentaje es la parte del valor final que queda como ganancia. Ej.: 30 % sobre 34,00 = 48,57.',
  MONTO: 'Suma un monto fijo en bolivianos por unidad.',
  MANUAL: 'Escribe el valor final; se muestra a qué recargo equivale.'
};
