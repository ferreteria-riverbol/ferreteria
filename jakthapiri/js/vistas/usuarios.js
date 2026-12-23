/**
 * Jakthapiri — administración de usuarios.
 * Admin general: ve a todos y crea administradores o usuarios hijos de cualquier administrador.
 * Administrador: ve y gestiona solo a sus usuarios hijos.
 */
import { api } from '../api.js?v=20261222i';
import { h, agregar, vaciar, fmtFechaHora, campo, selector, entrada, modal, aviso, etiqueta, botonAccion, confirmar, NOMBRES_ROL } from '../ui.js?v=20261222i';

export async function vistaUsuarios(contenedor, params, ctx) {
  const esGeneral = ctx.usuario.rol === 'ADMIN_GENERAL';
  const cuerpo = h('div');
  let usuarios = [];

  agregar(contenedor, 
    h('div', { class: 'barra-titulo' },
      h('h1', null, 'Usuarios'),
      h('div', { class: 'espacio' }),
      ctx.permisos.usuariosCrear ? h('button', { class: 'boton primario', type: 'button', onclick: () => crear() }, esGeneral ? '+ Nuevo usuario' : '+ Nuevo usuario hijo') : null),
    h('div', { class: 'mensaje info' }, esGeneral
      ? 'Cada administrador tiene su propio grupo: sus usuarios hijos ven solo las listas de ese grupo.'
      : 'Aquí ves y gestionas a tus usuarios hijos. Ellos ven y editan las listas de tu grupo.'),
    h('div', { class: 'tarjeta' }, cuerpo));

  async function cargar() {
    usuarios = await api('usuariosListar', { incluirInactivos: true });
    vaciar(cuerpo).appendChild(h('div', { class: 'tabla-contenedor' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Nombre'), h('th', null, 'Usuario'), h('th', null, 'Rol'), h('th', null, 'Administrador'),
        h('th', null, 'Email'), h('th', null, 'Estado'), h('th', null, 'Último acceso'), h('th'))),
      h('tbody', null, usuarios.map(u => {
        const propio = u.id === ctx.usuario.id;
        const gestionable = !propio && (esGeneral || (u.rol === 'USUARIO' && u.id_admin_padre === ctx.usuario.id));
        return h('tr', null,
          h('td', { class: 'fuerte' }, u.nombre, propio ? h('span', { class: 'chico suave' }, ' (tú)') : null),
          h('td', { class: 'mono' }, u.usuario),
          h('td', null, NOMBRES_ROL[u.rol] || u.rol),
          h('td', null, u.nombre_admin_padre || '—'),
          h('td', null, u.email || '—'),
          h('td', null, etiqueta(u.activo ? 'ACTIVO' : 'INACTIVO'),
            u.debe_cambiar_clave ? h('div', { class: 'chico suave' }, 'Debe cambiar su contraseña') : null),
          h('td', null, fmtFechaHora(u.ultimo_acceso)),
          h('td', null, gestionable ? h('div', { class: 'fila', style: { flexWrap: 'nowrap' } },
            h('button', { class: 'boton chico', type: 'button', onclick: () => editar(u) }, 'Editar'),
            h('button', { class: 'boton chico', type: 'button', onclick: () => restablecer(u) }, 'Restablecer contraseña'),
            botonAccion(u.activo ? 'Desactivar' : 'Activar', 'chico' + (u.activo ? ' peligro' : ''), async () => {
              if (u.activo) {
                const hijos = usuarios.filter(x => x.id_admin_padre === u.id).length;
                const ok = await confirmar('Desactivar usuario', 'El usuario ' + u.usuario + ' no podrá iniciar sesión' +
                  (hijos ? ', y tampoco sus ' + hijos + ' usuarios hijos' : '') + '. Sus listas se conservan.', 'Desactivar', true);
                if (!ok) return;
              }
              const r = await api('usuarioCambiarEstado', { id: u.id, activo: !u.activo });
              aviso(r.mensaje, 'exito');
              await cargar();
            })) : (propio ? h('a', { href: '#/perfil', class: 'chico' }, 'Mi perfil') : null)));
      })))));
  }

  function crear() {
    const nombre = entrada('');
    const usuario = entrada('', { autocapitalize: 'off', placeholder: 'ej.: juan.perez' });
    const email = entrada('', { type: 'email' });
    const clave = entrada(claveTemporal());
    const admins = usuarios.filter(u => u.rol === 'ADMINISTRADOR' && u.activo);
    const rol = esGeneral ? selector([{ valor: 'ADMINISTRADOR', texto: 'Administrador (con su propio grupo)' }, { valor: 'USUARIO', texto: 'Usuario hijo de un administrador' }], 'ADMINISTRADOR') : null;
    const padre = esGeneral ? selector(admins.map(a => ({ valor: a.id, texto: a.nombre + ' (' + a.usuario + ')' })), admins[0] ? admins[0].id : '') : null;
    const campoPadre = padre ? campo('Administrador', padre) : null;
    if (rol) {
      campoPadre.classList.add('oculto');
      rol.addEventListener('change', () => campoPadre.classList.toggle('oculto', rol.value !== 'USUARIO'));
    }
    modal({
      titulo: esGeneral ? 'Nuevo usuario' : 'Nuevo usuario hijo',
      contenido: h('div', { class: 'rejilla' },
        rol ? campo('Tipo de usuario', rol, null, 'ancho-2') : null,
        campoPadre,
        campo('Nombre completo *', nombre),
        campo('Usuario *', usuario, '3 a 30 caracteres: letras sin acentos, números, punto, guion.'),
        campo('Email', email),
        campo('Contraseña temporal *', clave, 'Dásela a la persona: al entrar deberá cambiarla.')),
      acciones: [
        { texto: 'Cancelar' },
        {
          texto: 'Crear usuario', clase: 'primario', onClick: async () => {
            if (rol && rol.value === 'USUARIO' && !admins.length) throw new Error('Primero crea un administrador.');
            const r = await api('usuarioCrear', {
              nombre: nombre.value, usuario: usuario.value, email: email.value, clave: clave.value,
              rol: rol ? rol.value : 'USUARIO', id_admin_padre: padre && rol.value === 'USUARIO' ? padre.value : undefined
            });
            aviso('Usuario ' + r.usuario + ' creado. Contraseña temporal: ' + clave.value, 'exito', 12000);
            await cargar();
            return true;
          }
        }
      ]
    });
  }

  function editar(u) {
    const nombre = entrada(u.nombre);
    const usuario = entrada(u.usuario, { autocapitalize: 'off' });
    const email = entrada(u.email || '', { type: 'email' });
    modal({
      titulo: 'Editar ' + u.usuario,
      contenido: h('div', { class: 'rejilla' }, campo('Nombre completo', nombre), campo('Usuario', usuario), campo('Email', email)),
      acciones: [
        { texto: 'Cancelar' },
        {
          texto: 'Guardar', clase: 'primario', onClick: async () => {
            await api('usuarioEditar', { id: u.id, nombre: nombre.value, usuario: usuario.value, email: email.value });
            aviso('Usuario guardado.', 'exito');
            await cargar();
            return true;
          }
        }
      ]
    });
  }

  function restablecer(u) {
    const clave = entrada(claveTemporal());
    modal({
      titulo: 'Restablecer contraseña de ' + u.usuario,
      contenido: h('div', null,
        h('p', { style: { marginTop: 0 } }, 'Se cerrarán sus sesiones abiertas y deberá cambiar la contraseña al entrar.'),
        campo('Contraseña temporal', clave, 'Mínimo 8 caracteres.')),
      acciones: [
        { texto: 'Cancelar' },
        {
          texto: 'Restablecer', clase: 'primario', onClick: async () => {
            const r = await api('usuarioRestablecerClave', { id: u.id, claveNueva: clave.value });
            aviso(r.mensaje + ' Contraseña temporal: ' + clave.value, 'exito', 12000);
            await cargar();
            return true;
          }
        }
      ]
    });
  }

  await cargar();
}

/** Contraseña temporal legible de 10 caracteres (sin letras que se confunden). */
function claveTemporal() {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  (window.crypto || window.msCrypto).getRandomValues(bytes);
  return Array.from(bytes, b => letras[b % letras.length]).join('');
}
