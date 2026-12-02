/**
 * Devuelve el texto de una nota solo cuando la pregunta ya se respondió.
 * @param {{nota?: string}|null|undefined} tarjeta Tarjeta asociada a la pregunta.
 * @param {boolean} respondida Indica si ya se reveló el resultado.
 * @returns {string|undefined} Texto visible o undefined.
 */
export function obtenerTextoNotaVisible(tarjeta, respondida) {
  if (!respondida || !tarjeta || typeof tarjeta.nota !== 'string' || !tarjeta.nota.trim()) {
    return undefined;
  }
  return tarjeta.nota;
}
