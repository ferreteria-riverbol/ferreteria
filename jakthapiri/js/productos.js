/**
 * Jakthapiri — catálogo de productos guardado en el navegador para buscar al instante.
 *
 * - Se carga al iniciar sesión y se guarda también en el almacenamiento del navegador,
 *   así la próxima vez la búsqueda funciona desde el primer momento.
 * - Se actualiza solo en segundo plano (si tiene más de 3 minutos) y cada vez que se crea,
 *   edita o importa un producto.
 */
import { api } from './api.js?v=20261222j';

const CLAVE = 'jk_productos_v1';
const MINUTOS_VIGENCIA = 3;

let productos = null;      // lista en memoria
let cargadoEn = 0;         // fecha de la última carga (ms)
let cargando = null;       // promesa de la carga en curso
const oyentes = new Set(); // funciones a avisar cuando cambia la lista

/** Productos en memoria (puede ser null si todavía no se cargaron). */
export function productosEnMemoria() {
  if (!productos) leerDelNavegador();
  return productos;
}

/** Avisa cada vez que la lista se actualiza. Devuelve una función para dejar de escuchar. */
export function alActualizarProductos(fn) {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

/**
 * Carga el catálogo desde el servidor. Si ya hay una carga en curso, espera esa.
 * forzar = true ignora la vigencia (después de crear o importar productos).
 */
export function cargarProductos(forzar) {
  if (!productos) leerDelNavegador();
  const vigente = productos && Date.now() - cargadoEn < MINUTOS_VIGENCIA * 60000;
  if (vigente && !forzar) return Promise.resolve(productos);
  if (cargando) return cargando;
  cargando = (async () => {
    try {
      let pagina = 1, todos = [], r;
      do {
        r = await api('productosListar', { pagina, porPagina: 500, incluirInactivos: true }, { silencioso: true });
        todos = todos.concat(r.productos);
        pagina++;
      } while (pagina <= r.paginas);
      productos = todos.map(preparar);
      cargadoEn = Date.now();
      guardarEnNavegador(todos);
      oyentes.forEach(fn => { try { fn(productos); } catch (e) { /* nada */ } });
      return productos;
    } finally {
      cargando = null;
    }
  })();
  return cargando;
}

/** Vacía lo guardado (al cerrar sesión). */
export function olvidarProductos() {
  productos = null;
  cargadoEn = 0;
  try { localStorage.removeItem(CLAVE); } catch (e) { /* nada */ }
}

/**
 * Busca en la lista en memoria. Las palabras se separan con espacios o comas ("taladro, total")
 * y todas deben aparecer en el código, nombre, marca, categoría, usos o códigos de barras,
 * sin importar acentos ni mayúsculas. Un código se encuentra también sin guiones ("km1351").
 * Primero salen los que empiezan con lo escrito. maximo = 0 devuelve todos.
 * opciones.incluirInactivos: incluye productos desactivados.
 */
export function buscarProductos(texto, maximo = 20, opciones = {}) {
  const lista = productosEnMemoria();
  if (!lista) return null;
  const palabras = normalizar(texto).split(/[\s,;]+/).filter(Boolean);
  const compacto = compactar(texto);
  const encontrados = [];
  for (const p of lista) {
    if (p.activo === false && !opciones.incluirInactivos) continue;
    if (opciones.categoria && normalizar(p.categoria) !== normalizar(opciones.categoria)) continue;
    if (!palabras.length) { encontrados.push({ p, puntos: 3 }); continue; }
    const coincide = palabras.every(w => p._texto.indexOf(w) !== -1 || p._compacto.indexOf(compactar(w)) !== -1) ||
      (!/[,;]/.test(texto) && compacto.length >= 3 && p._compacto.indexOf(compacto) !== -1);
    if (!coincide) continue;
    let puntos = 3;
    const primera = compactar(palabras[0]);
    if (p._codigo.startsWith(primera)) puntos = 0;
    else if (p._codigo.indexOf(primera) !== -1) puntos = 1;
    else if (normalizar(p.nombre).startsWith(palabras[0])) puntos = 2;
    encontrados.push({ p, puntos });
  }
  encontrados.sort((a, b) => a.puntos - b.puntos || String(a.p.nombre).localeCompare(String(b.p.nombre)));
  return (maximo ? encontrados.slice(0, maximo) : encontrados).map(x => x.p);
}

/* ---------- Internos ---------- */

function preparar(p) {
  const campos = [p.codigo, p.nombre, p.marca, p.categoria, p.usos, p.barras_unidad, p.barras_paquete, p.barras_caja];
  return Object.assign({}, p, {
    _texto: normalizar(campos.join(' ')),
    _compacto: compactar(campos.join(' ')),
    _codigo: compactar(p.codigo)
  });
}

function leerDelNavegador() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE) || 'null');
    if (guardado && Array.isArray(guardado.productos)) {
      productos = guardado.productos.map(preparar);
      cargadoEn = guardado.cargadoEn || 0;
    }
  } catch (e) { /* almacenamiento no disponible */ }
}

function guardarEnNavegador(lista) {
  try {
    // Solo los campos que usa la búsqueda y la lista, para ocupar poco espacio.
    const livianos = lista.map(p => ({
      id: p.id, codigo: p.codigo, nombre: p.nombre, marca: p.marca, categoria: p.categoria, usos: p.usos,
      unidad: p.unidad, unid_caja: p.unid_caja, peso_caja_kg: p.peso_caja_kg, volumen_caja_m3: p.volumen_caja_m3,
      barras_unidad: p.barras_unidad, barras_paquete: p.barras_paquete, barras_caja: p.barras_caja, activo: p.activo
    }));
    localStorage.setItem(CLAVE, JSON.stringify({ cargadoEn: Date.now(), productos: livianos }));
  } catch (e) { /* lleno o no disponible: queda solo en memoria */ }
}

export function normalizar(texto) {
  return String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Sin acentos, en minúsculas y solo letras y números: "KM-1351" → "km1351". */
function compactar(texto) {
  return normalizar(texto).replace(/[^a-z0-9]/g, '');
}
