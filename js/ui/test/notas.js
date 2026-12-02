import { NOTA_MAX } from '../../servicios/notas.js';
import { obtenerTextoNotaVisible } from './notas-puras.js';

/**
 * Crea el recuadro y el editor accesible para una nota de tarjeta existente.
 * @param {{tarjeta: {nota?: string}, claveTarjeta: string, guardarNotaTarjeta: (claveTarjeta: string, texto: string) => Promise<{nota: string|undefined}>}} datos Tarjeta, clave y guardado.
 * @returns {HTMLElement} Controles de la nota.
 */
export function crearControlNota({ tarjeta, claveTarjeta, guardarNotaTarjeta }) {
  let nota = obtenerTextoNotaVisible(tarjeta, true);
  const control = document.createElement('section');
  control.className = 'nota-tarjeta';

  const recuadro = document.createElement('aside');
  recuadro.className = 'nota-tarjeta-recuadro';
  recuadro.hidden = !nota;
  const texto = document.createElement('p');
  texto.className = 'nota-tarjeta-texto';
  texto.textContent = nota || '';
  recuadro.append(texto);

  const boton = document.createElement('button');
  boton.type = 'button';
  boton.className = 'btn btn--suave btn--xs nota-tarjeta-boton';
  boton.setAttribute('aria-expanded', 'false');

  const formulario = document.createElement('div');
  formulario.className = 'nota-tarjeta-editor';
  formulario.hidden = true;

  const etiqueta = document.createElement('label');
  etiqueta.className = 'campo-etiqueta';
  etiqueta.htmlFor = `nota-tarjeta-texto-${claveTarjeta}`;
  etiqueta.textContent = 'Nota personal';

  const textarea = document.createElement('textarea');
  textarea.className = 'textarea-texto';
  textarea.id = etiqueta.htmlFor;
  textarea.maxLength = NOTA_MAX;
  textarea.rows = 3;
  textarea.value = nota || '';

  const contador = document.createElement('span');
  contador.className = 'nota-tarjeta-contador';
  contador.setAttribute('aria-live', 'polite');

  const error = document.createElement('p');
  error.className = 'nota-tarjeta-error';
  error.setAttribute('role', 'alert');
  error.hidden = true;

  const acciones = document.createElement('div');
  acciones.className = 'nota-tarjeta-acciones';
  const guardar = document.createElement('button');
  guardar.type = 'button';
  guardar.className = 'btn btn--primario btn--xs';
  guardar.textContent = 'Guardar';
  const cancelar = document.createElement('button');
  cancelar.type = 'button';
  cancelar.className = 'btn btn--secundario btn--xs';
  cancelar.textContent = 'Cancelar';
  acciones.append(guardar, cancelar);
  formulario.append(etiqueta, textarea, contador, error, acciones);
  control.append(recuadro, boton, formulario);

  function actualizarContador() {
    contador.textContent = `${textarea.value.length}/${NOTA_MAX}`;
  }

  function actualizarBoton() {
    boton.textContent = nota ? 'Editar nota' : 'Añadir nota';
  }

  function cerrarEditor() {
    formulario.hidden = true;
    boton.setAttribute('aria-expanded', 'false');
    boton.focus();
  }

  actualizarContador();
  actualizarBoton();
  textarea.addEventListener('input', actualizarContador);
  boton.addEventListener('click', () => {
    formulario.hidden = false;
    boton.setAttribute('aria-expanded', 'true');
    error.hidden = true;
    textarea.value = nota || '';
    actualizarContador();
    textarea.focus();
  });
  cancelar.addEventListener('click', () => {
    textarea.value = nota || '';
    cerrarEditor();
  });
  guardar.addEventListener('click', async () => {
    guardar.disabled = true;
    error.hidden = true;
    try {
      const resultado = await guardarNotaTarjeta(claveTarjeta, textarea.value);
      nota = resultado.nota;
      texto.textContent = nota || '';
      recuadro.hidden = !nota;
      actualizarBoton();
      cerrarEditor();
    } catch (err) {
      console.error('Error guardando la nota de la tarjeta:', err);
      error.textContent = err instanceof Error ? err.message : 'No se pudo guardar la nota.';
      error.hidden = false;
    } finally {
      guardar.disabled = false;
    }
  });

  return control;
}
