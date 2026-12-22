/**
 * Jakthapiri — mi perfil: nombre, email y contraseña.
 */
import { api } from '../api.js?v=20261222b';
import { h, agregar, campo, entrada, aviso, botonAccion, NOMBRES_ROL } from '../ui.js?v=20261222b';

export async function vistaPerfil(contenedor, params, ctx) {
  const u = ctx.usuario;
  const nombre = entrada(u.nombre);
  const email = entrada(u.email || '', { type: 'email' });
  const actual = h('input', { type: 'password', autocomplete: 'current-password' });
  const nueva = h('input', { type: 'password', autocomplete: 'new-password' });
  const repetir = h('input', { type: 'password', autocomplete: 'new-password' });

  agregar(contenedor, 
    h('div', { class: 'barra-titulo' }, h('h1', null, 'Mi perfil')),
    h('div', { class: 'tarjeta', style: { maxWidth: '640px' } },
      h('h2', null, 'Mis datos'),
      h('p', { class: 'chico suave', style: { marginTop: 0 } }, 'Usuario: ', h('span', { class: 'mono' }, u.usuario), ' · ', NOMBRES_ROL[u.rol] || u.rol,
        '. El nombre de usuario solo lo cambia tu administrador.'),
      h('div', { class: 'rejilla' }, campo('Nombre completo', nombre), campo('Email', email)),
      h('div', { class: 'fila', style: { marginTop: '12px' } }, botonAccion('Guardar mis datos', 'primario', async () => {
        const r = await api('usuarioEditar', { id: u.id, nombre: nombre.value, email: email.value });
        ctx.usuario.nombre = r.nombre;
        ctx.usuario.email = r.email;
        aviso('Datos guardados.', 'exito');
      }))),
    h('div', { class: 'tarjeta', style: { maxWidth: '640px' } },
      h('h2', null, 'Cambiar mi contraseña'),
      h('div', { class: 'rejilla' }, campo('Contraseña actual', actual), campo('Contraseña nueva', nueva, 'Mínimo 8 caracteres.'), campo('Repite la nueva', repetir)),
      h('div', { class: 'fila', style: { marginTop: '12px' } }, botonAccion('Cambiar contraseña', 'primario', async () => {
        if (nueva.value !== repetir.value) throw new Error('Las contraseñas nuevas no coinciden.');
        const r = await api('cambiarMiClave', { claveActual: actual.value, claveNueva: nueva.value });
        actual.value = ''; nueva.value = ''; repetir.value = '';
        aviso(r.mensaje + ' Tus otras sesiones abiertas se cerraron.', 'exito');
      }))));
}
