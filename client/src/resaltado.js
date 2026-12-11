// Resaltado por pulsación larga (táctiles): equivalente al hover de escritorio. Marca con
// data-resalte la materia presionada ("origen") y las que habilitaría al avanzar un paso
// ("habilita"); el CSS atenúa el resto. Se usa data-* y no clases porque reseteoVisual()
// reescribe className en cada cambio de estado.

let wrapper = null;
let divDe = null;
let calcularHabilitables = null;
let origen = null;

// pCalcular(materia) devuelve las Materia que se habilitarían (ver materiasQueHabilitaria).
export function iniciarResaltado(pWrapper, pDivDe, pCalcular) {
  wrapper = pWrapper;
  divDe = pDivDe;
  calcularHabilitables = pCalcular;
}

export function hayResaltado() {
  return origen !== null;
}

export function materiaResaltada() {
  return origen;
}

function marcar(pMateria, pValor) {
  const div = divDe(pMateria);
  if (div) div.dataset.resalte = pValor;
}

// Recalcula las marcas; se llama también tras cada cambio de estado del tablero, porque
// avanzar una materia cambia lo que habilitaría. Devuelve cuántas se habilitarían.
export function actualizarResaltado() {
  if (!wrapper) return 0;
  wrapper.querySelectorAll("[data-resalte]").forEach((div) => delete div.dataset.resalte);

  if (!origen) {
    delete wrapper.dataset.resaltando;
    return 0;
  }

  wrapper.dataset.resaltando = "";
  marcar(origen, "origen");
  const habilitables = calcularHabilitables(origen);
  habilitables.forEach((m) => marcar(m, "habilita"));
  return habilitables.length;
}

export function resaltarHabilitables(pMateria) {
  origen = pMateria;
  return actualizarResaltado();
}

export function limpiarResaltado() {
  origen = null;
  actualizarResaltado();
}
