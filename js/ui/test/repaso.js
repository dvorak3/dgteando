/**
 * @module
 * @remarks
 * Composición de vistas, flujo y listeners de la experiencia de repaso Anki.
 */

import { el } from '../comun/dom.js';
import { nuevoEstadoTarjeta } from '../../datos/estado-tarjeta.js';
import { TECLA_A_NIVEL } from './presentacion.js';
import { crearRepasoVistas } from './repaso-vistas.js';
import { crearRepasoFlujo } from './repaso-flujo.js';

/**
 * Inicializa la experiencia de repaso Anki y coordina su sesión, tarjetas y vistas.
 * @param {Object} deps Dependencias de casos de uso y datos.
 * @returns {() => void} Inicializador de la experiencia.
 */
export function crearRepaso(deps) {
  const { MODO, form, modalCorreccion, mensajeErrorSincronizacion,
    sincronizarFlagsSesion, esperarGuardadoProgreso } = deps;

  function iniciarRepaso() {
    const cont = document.getElementById('repasoContainer');
    if (!cont) return;

    document.documentElement.classList.add(`modo-${MODO}`);
    form.style.display = 'none';
    cont.style.display = 'flex';
    document.title = MODO === 'falladas' ? 'Repaso de falladas · dgt-eando' : 'Repaso · dgt-eando';

    const cacheTests = new Map();
    let sesion = null;
    let fase = 'carga';
    const estadoTarjeta = nuevoEstadoTarjeta();
    const tiemposSesion = [];

    const vistas = crearRepasoVistas({
      ...deps,
      cont,
      getSesion: () => sesion,
      setFase: (valor) => { fase = valor; },
      estadoTarjeta,
      getSeleccionarOpcion: () => flujo.seleccionarOpcion,
      getCalificar: () => flujo.calificar
    });
    const flujo = crearRepasoFlujo({
      ...deps,
      cont,
      cacheTests,
      estadoTarjeta,
      tiemposSesion,
      getSesion: () => sesion,
      setSesion: (valor) => { sesion = valor; },
      getFase: () => fase,
      setFase: (valor) => { fase = valor; },
      vistas
    });

    cont.addEventListener('click', (event) => {
      const botonBandera = event.target.closest && event.target.closest('#btnBandera');
      if (botonBandera) {
        flujo.abrirCorreccionActual();
        return;
      }

      const botonContinuar = event.target.closest && event.target.closest('#btnContinuarBloque');
      if (botonContinuar) {
        flujo.continuarBloque(botonContinuar);
        return;
      }

      const salir = event.target.closest && event.target.closest('a[href="index.html"]');
      if (salir) {
        if (salir.getAttribute('aria-disabled') === 'true') return;
        event.preventDefault();
        salir.setAttribute('aria-disabled', 'true');
        Promise.all([sincronizarFlagsSesion(), esperarGuardadoProgreso()])
        .then(([resultadoFlags, progresoOk]) => {
          if (!resultadoFlags.ok) throw new Error('Supabase no confirmó el envío de las correcciones.');
          if (!progresoOk) throw new Error('El progreso pendiente no se pudo guardar en la nube.');
          window.location.assign(salir.href);
        })
        .catch((err) => {
          console.error('Error guardando los cambios antes de salir:', err);
          salir.removeAttribute('aria-disabled');
          let aviso = el('repasoAvisoNube');
          if (!aviso) {
            aviso = document.createElement('p');
            aviso.id = 'repasoAvisoNube';
            aviso.className = 'repaso-aviso-nube';
            aviso.setAttribute('role', 'status');
            cont.prepend(aviso);
          }
          aviso.textContent = 'No se pudieron enviar los cambios a la nube. Siguen guardados en este dispositivo; pulsa salir para reintentar.';
          aviso.textContent += mensajeErrorSincronizacion(err);
          aviso.hidden = false;
        });
      }
    });

    document.addEventListener('keydown', (e) => {
      if (modalCorreccion.estaAbierto()) return;
      if (e.target instanceof HTMLTextAreaElement) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;

      if (fase === 'pregunta') {
        const i = ['1', '2', '3'].indexOf(e.key);
        if (i >= 0 && i < estadoTarjeta.numOpciones) { e.preventDefault(); flujo.seleccionarOpcion(i); }
      } else if (fase === 'confianza') {
        const nivel = TECLA_A_NIVEL[e.key];
        if (nivel) { e.preventDefault(); flujo.calificar(nivel); }
        else if ((e.key === ' ' || e.key === 'Enter') && estadoTarjeta.nivelSugerido) { e.preventDefault(); flujo.calificar(estadoTarjeta.nivelSugerido); }
      } else if (fase === 'resumen-bloque' && e.key === 'Enter') {
        const boton = el('btnContinuarBloque');
        if (boton) { e.preventDefault(); flujo.continuarBloque(boton); }
      } else if (fase === 'final' && e.key === 'Enter') {
        const salir = cont.querySelector('a[href="index.html"]');
        if (salir) { e.preventDefault(); salir.click(); }
      }
    });

    flujo.arrancar();
  }

  return iniciarRepaso;
}
