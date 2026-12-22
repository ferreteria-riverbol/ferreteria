/**
 * Jakthapiri — arranque, sesión, menú y rutas.
 *
 * Rutas (en la dirección después de #):
 *   #/listas · #/lista/IMP-2026-0001 · #/catalogo · #/usuarios · #/configuracion · #/tipo-cambio · #/perfil
 */
import { api, guardarToken, leerToken } from './api.js?v=20261222c';
import { h, agregar, vaciar, aviso, avisoError, confirmar, NOMBRES_ROL } from './ui.js?v=20261222c';
import { NOMBRE_SISTEMA } from './config.js?v=20261222c';
import { pantallaAcceso, pantallaCambiarClave } from './vistas/acceso.js?v=20261222c';
import { cargarProductos, olvidarProductos } from './productos.js?v=20261222c';
import { vistaListas } from './vistas/listas.js?v=20261222c';
import { vistaLista } from './vistas/lista.js?v=20261222c';
import { vistaCatalogo } from './vistas/catalogo.js?v=20261222c';
import { vistaUsuarios } from './vistas/usuarios.js?v=20261222c';
import { vistaConfiguracion } from './vistas/configuracion.js?v=20261222c';
import { vistaTipoCambio } from './vistas/tipocambio.js?v=20261222c';
import { vistaPerfil } from './vistas/perfil.js?v=20261222c';

/** Estado compartido por todas las vistas. */
export const ctx = {
  usuario: null,
  permisos: {},
  catalogos: null,
  /** Una vista puede poner aquí una función que devuelve true si hay cambios sin guardar. */
  hayCambios: null,
  async recargarCatalogos() {
    ctx.catalogos = await api('catalogosObtener', {}, { silencioso: true });
    return ctx.catalogos;
  }
};

const RUTAS = [
  { patron: /^\/listas$/, vista: vistaListas, menu: 'listas' },
  { patron: /^\/lista\/([A-Za-z0-9-]+)$/, vista: vistaLista, menu: 'listas' },
  { patron: /^\/catalogo$/, vista: vistaCatalogo, menu: 'catalogo' },
  { patron: /^\/usuarios$/, vista: vistaUsuarios, menu: 'usuarios', permiso: 'usuariosVer' },
  { patron: /^\/configuracion$/, vista: vistaConfiguracion, menu: 'configuracion' },
  { patron: /^\/tipo-cambio$/, vista: vistaTipoCambio, menu: 'tipo-cambio' },
  { patron: /^\/perfil$/, vista: vistaPerfil, menu: '' }
];

const raiz = document.getElementById('app');
let contenido = null;
let rutaActual = '';

/* ---------- Arranque ---------- */

async function iniciar() {
  window.addEventListener('jk:sesion-terminada', e => {
    if (!ctx.usuario) return;
    cerrarSesionLocal();
    aviso(e.detail || 'Tu sesión terminó. Inicia sesión de nuevo.', 'error');
  });
  window.addEventListener('jk:cambiar-clave', () => mostrarCambioObligatorio());
  window.addEventListener('beforeunload', e => {
    if (ctx.hayCambios && ctx.hayCambios()) { e.preventDefault(); e.returnValue = ''; }
  });

  if (!leerToken()) { mostrarAcceso(); return; }
  try {
    const sesion = await api('sesion');
    await entrar(sesion);
  } catch (err) {
    guardarToken(null);
    mostrarAcceso();
  }
}

/** Después del login o al recuperar una sesión guardada. */
export async function entrar(sesion) {
  ctx.usuario = sesion.usuario;
  ctx.permisos = sesion.permisos || {};
  if (sesion.debe_cambiar_clave) { mostrarCambioObligatorio(); return; }
  try {
    await ctx.recargarCatalogos();
  } catch (err) {
    avisoError(err);
    return;
  }
  document.title = ctx.catalogos.nombreSistema || NOMBRE_SISTEMA;
  cargarProductos().catch(() => {}); // en segundo plano, para que el buscador sea instantáneo
  dibujarMarco();
  rutaActual = '';
  window.removeEventListener('hashchange', alCambiarRuta);
  window.addEventListener('hashchange', alCambiarRuta);
  if (!location.hash || location.hash === '#/' || location.hash === '#') location.hash = '#/listas';
  else alCambiarRuta();
}

function mostrarAcceso() {
  ctx.usuario = null;
  vaciar(raiz).appendChild(pantallaAcceso(async sesion => {
    if (sesion.debe_cambiar_clave) {
      ctx.usuario = sesion.usuario;
      ctx.permisos = sesion.permisos;
      mostrarCambioObligatorio();
    } else {
      await entrar(sesion);
    }
  }));
}

function mostrarCambioObligatorio() {
  ctx.hayCambios = null;
  vaciar(raiz).appendChild(pantallaCambiarClave(ctx.usuario, async () => {
    const sesion = await api('sesion');
    await entrar(sesion);
  }, salir));
}

function cerrarSesionLocal() {
  guardarToken(null);
  olvidarProductos();
  rutaActual = '';
  ctx.usuario = null;
  ctx.hayCambios = null;
  window.removeEventListener('hashchange', alCambiarRuta);
  mostrarAcceso();
}

export async function salir() {
  if (ctx.hayCambios && ctx.hayCambios()) {
    const ok = await confirmar('Cambios sin guardar', 'Hay cambios sin guardar. ¿Cerrar sesión de todos modos?', 'Cerrar sesión', true);
    if (!ok) return;
  }
  try { await api('logout', {}, { silencioso: true }); } catch (e) { /* igual se cierra */ }
  cerrarSesionLocal();
}

/* ---------- Marco: encabezado y menú ---------- */

function dibujarMarco() {
  const nombre = (ctx.catalogos && ctx.catalogos.nombreSistema) || NOMBRE_SISTEMA;
  const enlaces = [
    { id: 'listas', texto: 'Listas', href: '#/listas' },
    { id: 'catalogo', texto: 'Catálogo', href: '#/catalogo' },
    { id: 'tipo-cambio', texto: 'Tipo de cambio', href: '#/tipo-cambio' },
    ctx.permisos.usuariosVer ? { id: 'usuarios', texto: 'Usuarios', href: '#/usuarios' } : null,
    { id: 'configuracion', texto: 'Configuración', href: '#/configuracion' }
  ].filter(Boolean);

  const menu = h('nav', { class: 'menu', id: 'menu-principal' },
    enlaces.map(e => h('a', { href: e.href, dataset: { menu: e.id } }, e.texto)));
  menu.addEventListener('click', () => menu.classList.remove('abierto'));

  const desplegable = h('div', { class: 'desplegable oculto' },
    h('div', { class: 'chico suave', style: { padding: '6px 10px' } }, ctx.usuario.usuario + ' · ' + (NOMBRES_ROL[ctx.usuario.rol] || ctx.usuario.rol)),
    h('a', { href: '#/perfil' }, 'Mi perfil y contraseña'),
    h('button', { type: 'button', onclick: salir }, 'Cerrar sesión'));
  const botonUsuario = h('button', { class: 'usuario-boton', type: 'button', 'aria-haspopup': 'true' },
    h('span', null, ctx.usuario.nombre), h('small', null, NOMBRES_ROL[ctx.usuario.rol] || ''), '▾');
  botonUsuario.addEventListener('click', e => { e.stopPropagation(); desplegable.classList.toggle('oculto'); });
  document.addEventListener('click', () => desplegable.classList.add('oculto'));

  contenido = h('main', { class: 'contenido', id: 'contenido' });
  agregar(vaciar(raiz), 
    h('header', { class: 'encabezado' },
      h('div', { class: 'encabezado-interior' },
        h('button', { class: 'boton-menu-movil', type: 'button', 'aria-label': 'Menú', onclick: () => menu.classList.toggle('abierto') }, '☰'),
        h('a', { class: 'marca', href: '#/listas' }, nombre),
        menu,
        h('div', { class: 'usuario-menu' }, botonUsuario, desplegable))),
    contenido);
}

/* ---------- Rutas ---------- */

async function alCambiarRuta() {
  if (!ctx.usuario || !contenido) return;
  const ruta = (location.hash || '#/listas').slice(1);
  if (ruta === rutaActual) return;

  if (ctx.hayCambios && ctx.hayCambios()) {
    const ok = await confirmar('Cambios sin guardar', 'Hay cambios sin guardar en esta pantalla. ¿Salir sin guardar?', 'Salir sin guardar', true);
    if (!ok) {
      history.replaceState(null, '', '#' + rutaActual);
      return;
    }
  }
  ctx.hayCambios = null;
  rutaActual = ruta;

  let destino = null, params = [];
  for (const r of RUTAS) {
    const m = r.patron.exec(ruta);
    if (m) { destino = r; params = m.slice(1); break; }
  }
  document.querySelectorAll('#menu-principal a').forEach(a => a.classList.toggle('activo', destino && a.dataset.menu === destino.menu));

  vaciar(contenido);
  window.scrollTo(0, 0);
  if (!destino) { location.hash = '#/listas'; return; }
  if (destino.permiso && !ctx.permisos[destino.permiso]) {
    location.hash = '#/listas';
    return;
  }
  try {
    await destino.vista(contenido, params, ctx);
  } catch (err) {
    contenido.appendChild(h('div', { class: 'mensaje error' }, err.message || String(err)));
  }
}

/** Vuelve a dibujar la ruta actual (por ejemplo, después de guardar). */
export function recargarRuta() {
  rutaActual = '';
  alCambiarRuta();
}

ctx.recargarRuta = recargarRuta;
ctx.salir = salir;
iniciar();
