/**
 * Jakthapiri — conexión con la API de Apps Script.
 *
 * api('accion', datos) devuelve "data" o lanza un ErrorApi { codigo, mensaje }.
 * Se envía como text/plain para que el navegador no haga la consulta previa (CORS).
 */
import { API_URL } from './config.js?v=20261222l';

const CLAVE_TOKEN = 'jk_token';
let tokenEnMemoria = null;
let pendientes = 0;

export class ErrorApi extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.codigo = codigo;
  }
}

export function guardarToken(token) {
  tokenEnMemoria = token;
  try {
    if (token) localStorage.setItem(CLAVE_TOKEN, token);
    else localStorage.removeItem(CLAVE_TOKEN);
  } catch (e) { /* sin almacenamiento: queda en memoria */ }
}

export function leerToken() {
  if (tokenEnMemoria) return tokenEnMemoria;
  try { tokenEnMemoria = localStorage.getItem(CLAVE_TOKEN); } catch (e) { /* nada */ }
  return tokenEnMemoria;
}

function indicarCarga(delta) {
  pendientes = Math.max(0, pendientes + delta);
  const barra = document.getElementById('cargando-global');
  if (barra) barra.classList.toggle('oculto', pendientes === 0);
}

/**
 * Llama a una acción. Opciones: { silencioso: true } no muestra la barra de carga.
 */
export async function api(accion, datos = {}, opciones = {}) {
  if (API_URL.indexOf('PEGA_AQUI') !== -1) {
    throw new ErrorApi('CONFIGURACION', 'Falta poner la URL de la API en el archivo js/config.js (la URL de la aplicación web de Apps Script, terminada en /exec).');
  }
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(API_URL) && !/^\/|^http:\/\/localhost/.test(API_URL)) {
    throw new ErrorApi('CONFIGURACION', 'La dirección de la API en js/config.js no es válida: debe ser la URL de la aplicación web de Apps Script, terminada en /exec.');
  }
  if (!opciones.silencioso) indicarCarga(1);
  let respuesta;
  try {
    let resp;
    try {
      resp = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ accion, token: leerToken(), datos })
      });
    } catch (err) {
      throw new ErrorApi('SIN_CONEXION', 'No se pudo conectar con el servidor. Revisa tu conexión a internet e intenta de nuevo.');
    }
    const texto = await resp.text();
    try {
      respuesta = JSON.parse(texto);
    } catch (err) {
      throw new ErrorApi('RESPUESTA_INVALIDA', 'El servidor no respondió como se esperaba (código ' + resp.status + '). ' +
        'Revisa que la URL de js/config.js sea la de la aplicación web publicada para "Cualquier persona".');
    }
  } finally {
    if (!opciones.silencioso) indicarCarga(-1);
  }

  if (respuesta && respuesta.ok) return respuesta.data;
  const error = (respuesta && respuesta.error) || { codigo: 'ERROR_INTERNO', mensaje: 'Respuesta inesperada del servidor.' };
  if (error.codigo === 'NO_AUTENTICADO' || error.codigo === 'INACTIVO') {
    if (accion !== 'login') window.dispatchEvent(new CustomEvent('jk:sesion-terminada', { detail: error.mensaje }));
  }
  if (error.codigo === 'CAMBIAR_CLAVE') window.dispatchEvent(new CustomEvent('jk:cambiar-clave'));
  throw new ErrorApi(error.codigo, error.mensaje);
}
