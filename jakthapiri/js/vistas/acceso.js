/**
 * Jakthapiri — inicio de sesión y cambio obligatorio de contraseña.
 */
import { api, guardarToken } from '../api.js?v=20261222h';
import { h, campo } from '../ui.js?v=20261222h';
import { NOMBRE_SISTEMA } from '../config.js?v=20261222h';

export function pantallaAcceso(alEntrar) {
  const usuario = h('input', { type: 'text', autocomplete: 'username', autocapitalize: 'off', required: true });
  const clave = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const error = h('div', { class: 'mensaje error oculto' });
  const boton = h('button', { class: 'boton primario', type: 'submit' }, 'Iniciar sesión');

  const form = h('form', { class: 'tarjeta-acceso' },
    h('h1', null, NOMBRE_SISTEMA),
    h('p', { class: 'suave' }, 'Costos de importación por producto'),
    error,
    campo('Usuario', usuario),
    campo('Contraseña', clave),
    boton);

  form.addEventListener('submit', async e => {
    e.preventDefault();
    error.classList.add('oculto');
    boton.disabled = true;
    boton.textContent = 'Entrando…';
    try {
      const r = await api('login', { usuario: usuario.value, clave: clave.value });
      guardarToken(r.token);
      clave.value = '';
      await alEntrar(r);
    } catch (err) {
      error.textContent = err.message;
      error.classList.remove('oculto');
      clave.value = '';
      clave.focus();
    } finally {
      boton.disabled = false;
      boton.textContent = 'Iniciar sesión';
    }
  });
  setTimeout(() => usuario.focus(), 0);
  return h('div', { class: 'pantalla-acceso' }, form);
}

export function pantallaCambiarClave(usuario, alTerminar, alSalir) {
  const actual = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const nueva = h('input', { type: 'password', autocomplete: 'new-password', required: true, minlength: 8 });
  const repetir = h('input', { type: 'password', autocomplete: 'new-password', required: true });
  const error = h('div', { class: 'mensaje error oculto' });
  const boton = h('button', { class: 'boton primario', type: 'submit' }, 'Cambiar contraseña');

  const form = h('form', { class: 'tarjeta-acceso' },
    h('h1', null, 'Cambia tu contraseña'),
    h('p', { class: 'suave' }, 'Hola' + (usuario ? ' ' + usuario.nombre : '') + '. Tu contraseña fue creada o restablecida por otra persona; elige una nueva para continuar.'),
    error,
    campo('Contraseña actual (la que te dieron)', actual),
    campo('Contraseña nueva', nueva, 'Mínimo 8 caracteres.'),
    campo('Repite la contraseña nueva', repetir),
    boton,
    h('p', { style: { textAlign: 'center', margin: '14px 0 0' } },
      h('a', { href: '#', onclick: e => { e.preventDefault(); alSalir(); } }, 'Cerrar sesión')));

  form.addEventListener('submit', async e => {
    e.preventDefault();
    error.classList.add('oculto');
    if (nueva.value !== repetir.value) {
      error.textContent = 'Las contraseñas nuevas no coinciden.';
      error.classList.remove('oculto');
      return;
    }
    boton.disabled = true;
    try {
      await api('cambiarMiClave', { claveActual: actual.value, claveNueva: nueva.value });
      await alTerminar();
    } catch (err) {
      error.textContent = err.message;
      error.classList.remove('oculto');
    } finally {
      boton.disabled = false;
    }
  });
  setTimeout(() => actual.focus(), 0);
  return h('div', { class: 'pantalla-acceso' }, form);
}
