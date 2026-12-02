/**
 * @module presentacion-test
 * @remarks Etiquetas, teclas y recursos de presentación del test y el repaso.
 */

export const letras = ['a', 'b', 'c', 'd'];
export const TECLA_A_NIVEL = { '1': 'hard', '2': 'medium', '3': 'easy', '4': 'again' };
export const NIVELES = [
  { nivel: 'hard', tecla: '1', etiqueta: 'Hard' },
  { nivel: 'medium', tecla: '2', etiqueta: 'Medium' },
  { nivel: 'easy', tecla: '3', etiqueta: 'Easy' },
  { nivel: 'again', tecla: '4', etiqueta: 'Again' }
];
export const ETIQUETA_MADUREZ = { nueva: 'Nueva', aprendiendo: 'Aprendiendo', joven: 'Joven', madura: 'Madura' };
export const ETIQUETA_NIVEL = { hard: 'Hard', medium: 'Medium', easy: 'Easy', again: 'Again' };
export const MS_SALIDA = 120;       // duración de la animación de salida de la tarjeta (debe coincidir con .repaso-stage.saliendo en test.css)

export const SVG_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
export const ICONO_CHECK = `<svg ${SVG_ATTRS}><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
export const ICONO_BANDERA = `<svg ${SVG_ATTRS}><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg>`;
export const ICONO_ASPA = `<svg ${SVG_ATTRS}><path d="M6 6l12 12M18 6L6 18"/></svg>`;
