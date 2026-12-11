import { Alumno, Materia, materiasObjetos, TEXTO_ESTADO } from "./models.js";
import { guardarCambios, restaurarProgresoSimulado } from "./persistencia.js";
import { leerDatosInyectados } from "./datosInyectados.js";
import {
  actualizarResaltado,
  hayResaltado,
  iniciarResaltado,
  limpiarResaltado,
  materiaResaltada,
  resaltarHabilitables,
} from "./resaltado.js";
import { mostrarAviso } from "./avisos.js";

const WRAPPER = document.querySelector("#wrapper");
const contador = document.querySelector("#contador");
const alumnoInfo = document.querySelector("#alumnoInfo");
const estadoMensaje = document.querySelector("#estadoMensaje");
const SALTOS = document.querySelector("#saltos");

// En pantallas táctiles no hay hover ni clic derecho: tocar avanza el estado (igual que un
// clic) y mantener presionado resalta lo que habilitaría (ver configurarPulsacionLarga).
const tactil = window.matchMedia("(pointer: coarse)");
const conHover = window.matchMedia("(hover: hover)");
const sinAnimaciones = window.matchMedia("(prefers-reduced-motion: reduce)");

// Esto es una muy mala practica, pero por ahora nos va a servir para tener un acceso rapido a los divs de materias
const divMateria = document.getElementsByClassName("materia");

let cantidadDeMaterias = 0;
let legajoActual = null;
let estabaRecibido = false;
// Una entrada por fila del tablero (año o electivas), para la navegación por años.
let secciones = [];

function construirMaterias(pMaterias) {
  pMaterias.forEach((materia) => {
    materiasObjetos.push(new Materia(materia.idMateria, materia.nombre, materia.nivel));
  });
}

function construirCorrelativas(pMaterias) {
  for (const materia of pMaterias) {
    const materiaOBJ = materiasObjetos.find((mat) => mat.idMateria === materia.idMateria);
    if (!materiaOBJ) continue;

    const correlativasCursadas = materiasObjetos.filter((objeto) =>
      materia.cursadas.includes(objeto.idMateria),
    );
    const correlativasAprobadas = materiasObjetos.filter((objeto) =>
      materia.aprobadas.includes(objeto.idMateria),
    );
    materiaOBJ.añadir = [correlativasCursadas, correlativasAprobadas];
  }
}

// Agrupa el plan (array plano) por nivel: 1-5 son años de la carrera, 0 son electivas sin
// año fijo (se renderizan aparte, ver dibujarMaterias).
function agruparPorNivel(pMaterias) {
  const grupos = new Map();
  for (const materia of pMaterias) {
    const lista = grupos.get(materia.nivel) ?? [];
    lista.push(materia);
    grupos.set(materia.nivel, lista);
  }
  return grupos;
}

function dibujarSeccion(pContenedor, pMaterias, opciones) {
  const divSeccion = document.createElement("div");
  divSeccion.className = opciones.clase;
  divSeccion.id = `anio-${opciones.dataAnio ?? "electivas"}`;
  if (opciones.dataAnio) divSeccion.dataset.anio = opciones.dataAnio;
  divSeccion.style.setProperty("--indice-anio", String(opciones.indiceAnimacion));
  pContenedor.appendChild(divSeccion);

  pMaterias.forEach((materia, indice) => {
    const objetoMateria = materiasObjetos.find((mat) => mat.idMateria === materia.idMateria);
    if (!objetoMateria) return;

    const divMateriaEl = document.createElement("div");
    divMateriaEl.innerHTML = materia.nombre;
    divMateriaEl.classList.add("materia");
    divMateriaEl.dataset.idMateria = materia.idMateria;
    divMateriaEl.dataset.tag = `${opciones.dataAnio ?? "E"}.${indice + 1}`;
    divMateriaEl.setAttribute("role", "button");
    divMateriaEl.tabIndex = 0;

    if (objetoMateria.correlativas.every((correl) => correl.length === 0)) {
      divMateriaEl.classList.add("habilitada");
    } else {
      divMateriaEl.classList.add("bloqueada");
    }
    divSeccion.appendChild(divMateriaEl);
  });
}

function dibujarMaterias(pContenedor, pMaterias) {
  const grupos = agruparPorNivel(pMaterias);
  const niveles = [...grupos.keys()].filter((nivel) => nivel > 0).sort((a, b) => a - b);

  niveles.forEach((nivel, indiceAnio) => {
    dibujarSeccion(pContenedor, grupos.get(nivel), {
      clase: "anio",
      dataAnio: String(nivel),
      indiceAnimacion: indiceAnio,
    });
  });

  const electivas = grupos.get(0);
  if (electivas && electivas.length > 0) {
    dibujarSeccion(pContenedor, electivas, {
      clase: "anio electivas",
      indiceAnimacion: niveles.length,
    });
  }
}

// Construye el tablero para el plan de estudios recibido de SySACAD.
function construirTablero(planEstudios) {
  materiasObjetos.length = 0;
  WRAPPER.innerHTML = "";

  construirMaterias(planEstudios.materias);
  construirCorrelativas(planEstudios.materias);
  dibujarMaterias(WRAPPER, planEstudios.materias);
  configurarHoverMaterias();
  construirSaltos();

  cantidadDeMaterias = materiasObjetos.length;
}

function obtenerValorObjeto(pElemento) {
  const idMateria = pElemento.dataset.idMateria;
  return materiasObjetos.find((materiaObjeto) => materiaObjeto.idMateria === idMateria);
}

function divDe(pMateria) {
  return WRAPPER.querySelector(`.materia[data-id-materia="${CSS.escape(pMateria.idMateria)}"]`);
}

function reseteoVisual() {
  const posibles = Alumno.materiasPosibles;
  const divs = document.querySelectorAll(".materia");
  divs.forEach((div) => {
    const mat = obtenerValorObjeto(div);
    const estado = mat ? Alumno.estadoDe(mat, posibles) : "bloqueada";
    div.className = `materia ${estado}`;
    if (mat) div.setAttribute("aria-label", `${mat.nombre}: ${TEXTO_ESTADO[estado]}`);
  });
  // className se reescribe arriba, pero el resaltado vive en data-*; se recalcula porque
  // el cambio de estado puede haber cumplido (o perdido) alguna correlativa.
  actualizarResaltado();
}

// Chips de navegación por año (visibles en mobile), con el avance de cada año.
function construirSaltos() {
  SALTOS.replaceChildren();
  secciones = [];

  WRAPPER.querySelectorAll(".anio").forEach((sec) => {
    const anio = sec.dataset.anio;
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "salto";

    const rotulo = document.createElement("span");
    rotulo.className = "salto-rotulo";
    rotulo.textContent = anio ? `${anio}º` : "Elect.";
    const cuenta = document.createElement("span");
    cuenta.className = "salto-cuenta";
    chip.append(rotulo, cuenta);

    chip.addEventListener("click", () => {
      sec.scrollIntoView({ behavior: sinAnimaciones.matches ? "auto" : "smooth", block: "start" });
    });
    SALTOS.append(chip);

    secciones.push({
      sec,
      chip,
      cuenta,
      nombre: anio ? `Año ${anio}` : "Electivas",
      materias: Array.from(sec.querySelectorAll(".materia")).map(obtenerValorObjeto).filter(Boolean),
    });
  });

  // Marca como activo el chip del año que se está viendo.
  if ("IntersectionObserver" in window) {
    const observador = new IntersectionObserver(
      (entradas) => {
        for (const entrada of entradas) {
          if (!entrada.isIntersecting) continue;
          const actual = secciones.find((s) => s.sec === entrada.target);
          if (!actual) continue;
          secciones.forEach((s) => s.chip.removeAttribute("aria-current"));
          actual.chip.setAttribute("aria-current", "true");
          SALTOS.scrollTo({
            left: actual.chip.offsetLeft - SALTOS.clientWidth / 2 + actual.chip.offsetWidth / 2,
            behavior: sinAnimaciones.matches ? "auto" : "smooth",
          });
        }
      },
      { rootMargin: "-30% 0px -60% 0px" },
    );
    secciones.forEach((s) => observador.observe(s.sec));
  }
}

function contar() {
  contador.textContent = `${Alumno.materiasAprobadas.length} / ${cantidadDeMaterias}`;
  document.documentElement.style.setProperty(
    "--progreso",
    `${(Alumno.materiasAprobadas.length / cantidadDeMaterias) * 100}%`,
  );

  for (const s of secciones) {
    const aprobadas = s.materias.filter((m) => Alumno.materiasAprobadas.includes(m)).length;
    s.cuenta.textContent = `${aprobadas}/${s.materias.length}`;
    s.chip.classList.toggle("completo", aprobadas === s.materias.length);
    s.chip.setAttribute(
      "aria-label",
      `Ir a ${s.nombre}: ${aprobadas} de ${s.materias.length} aprobadas`,
    );
  }

  const recibido =
    cantidadDeMaterias > 0 && Alumno.materiasAprobadas.length === cantidadDeMaterias;
  if (recibido && !estabaRecibido) mostrarAviso("Bien ahí wachin, ¡te recibiste! 🎓");
  estabaRecibido = recibido;
}

function eliminarMateriaYDependientes(pMateria) {
  Alumno.materiasAprobadas = Alumno.materiasAprobadas.filter((mat) => mat !== pMateria);
  Alumno.materiasCursadas = Alumno.materiasCursadas.filter((mat) => mat !== pMateria);

  for (const posible of materiasObjetos) {
    const dependeDeElla =
      posible.correlativas[0].includes(pMateria) || posible.correlativas[1].includes(pMateria);
    if (!dependeDeElla) continue;

    if (Alumno.materiasAprobadas.includes(posible) || Alumno.materiasCursadas.includes(posible)) {
      eliminarMateriaYDependientes(posible);
    }
  }
}

const estaAprobada = (pMateria) => Alumno.materiasAprobadas.includes(pMateria);
const estaCursada = (pMateria) => Alumno.materiasCursadas.includes(pMateria);

const puedeCursar = (pMateria) => {
  for (const div of Array.from(divMateria)) {
    if (div.dataset.idMateria === pMateria.idMateria) {
      return div.classList.contains("habilitada");
    }
  }
  return false;
};

// Guarda el progreso simulado solo si ya hay un tablero/legajo activo.
function persistirCambios() {
  if (legajoActual) guardarCambios(legajoActual, Alumno);
}

function tomarFoto() {
  return { cursadas: [...Alumno.materiasCursadas], aprobadas: [...Alumno.materiasAprobadas] };
}

function restaurarFoto(pFoto) {
  Alumno.materiasCursadas = [...pFoto.cursadas];
  Alumno.materiasAprobadas = [...pFoto.aprobadas];
}

function refrescar() {
  reseteoVisual();
  contar();
  persistirCambios();
}

// Aplica un cambio sobre Alumno, refresca el tablero y, si hay mensaje, ofrece deshacerlo.
function aplicarCambio(pMutar, pMensaje) {
  const foto = tomarFoto();
  pMutar();
  refrescar();
  if (pMensaje) {
    mostrarAviso(pMensaje, () => {
      restaurarFoto(foto);
      refrescar();
    });
  }
}

// Cuántas materias, además de pMateria, se perderían al quitarla (por depender de ella).
function contarDependientesAfectadas(pMateria) {
  const foto = tomarFoto();
  const antes = new Set([...foto.cursadas, ...foto.aprobadas]).size;
  eliminarMateriaYDependientes(pMateria);
  const despues = new Set([...Alumno.materiasCursadas, ...Alumno.materiasAprobadas]).size;
  restaurarFoto(foto);
  return Math.max(0, antes - despues - 1);
}

function reiniciarSimulacion() {
  if (!legajoActual) return;
  aplicarCambio(() => Alumno.reiniciarMaterias(), "Simulación reiniciada");
}

// Materias hoy bloqueadas que pasarían a poder cursarse si pMateria avanza un paso
// (si está habilitada: al cursarla; si está cursada: al aprobarla). Lo usan el hover en
// escritorio y la pulsación larga en táctiles.
function materiasQueHabilitaria(pMateria) {
  if (estaAprobada(pMateria)) return [];
  const resultado = [];

  const podriaCursarCandidatas = materiasObjetos.filter((materia) =>
    materia.correlativas.some((array) => array.includes(pMateria)),
  );
  const materiaActual = pMateria;
  const aprobadasMasMateriaActual = [...Alumno.materiasAprobadas, materiaActual];
  const cursadasMasMateriaActual = [...Alumno.materiasCursadas, materiaActual];

  for (const podriaCursar of podriaCursarCandidatas) {
    const leFaltabaAprobarla =
      podriaCursar.correlativas[1].every((mat) => aprobadasMasMateriaActual.includes(mat)) &&
      podriaCursar.correlativas[0].every((mat) => Alumno.materiasCursadas.includes(mat)) &&
      estaCursada(materiaActual);

    const leFaltabaCursarla =
      podriaCursar.correlativas[0].every((mat) => cursadasMasMateriaActual.includes(mat)) &&
      podriaCursar.correlativas[1].every((mat) => Alumno.materiasAprobadas.includes(mat)) &&
      puedeCursar(materiaActual);

    // Solo interesan las que hoy están bloqueadas (mismo criterio que el hover original).
    const bloqueada = divDe(podriaCursar)?.classList.contains("bloqueada");
    if ((leFaltabaCursarla || leFaltabaAprobarla) && bloqueada) resultado.push(podriaCursar);
  }
  return resultado;
}

// Los listeners de hover se atan directamente a cada div ".materia" (no están delegados en
// WRAPPER), así que hay que re-atarlos cada vez que el tablero se reconstruye.
function configurarHoverMaterias() {
  Array.from(divMateria).forEach((div) => {
    div.addEventListener("mouseover", () => {
      // En táctiles el navegador emula mouseover al tocar y el resaltado quedaría "pegado".
      if (!conHover.matches) return;
      const materiaActual = obtenerValorObjeto(div);
      if (!materiaActual) return;
      for (const materia of materiasQueHabilitaria(materiaActual)) {
        divDe(materia)?.classList.add("podriaCursar");
      }
    });

    div.addEventListener("mouseout", () => {
      Array.from(divMateria).forEach((divMat) => divMat.classList.remove("podriaCursar"));
    });
  });
}

// Eventos delegados en WRAPPER/document: no dependen de que el tablero ya exista,
// así que se atan una sola vez al arrancar.
function configurarEventosGlobales() {
  WRAPPER.addEventListener("click", (e) => {
    const materiaDIV = e.target;
    if (!materiaDIV.classList || !materiaDIV.classList.contains("materia")) return;

    const materiaObjeto = obtenerValorObjeto(materiaDIV);
    if (!materiaObjeto) return;

    // El clic que sigue a una pulsación larga no debe cambiar el estado.
    if (suprimirClick) {
      suprimirClick = false;
      return;
    }

    if (estaAprobada(materiaObjeto)) {
      // Quitar una aprobada arrastra a las que dependen de ella: si arrastra alguna, se
      // ofrece deshacer (un toque accidental mientras se scrollea no debe costar caro).
      const afectadas = contarDependientesAfectadas(materiaObjeto);
      if (afectadas > 0) {
        aplicarCambio(
          () => eliminarMateriaYDependientes(materiaObjeto),
          `Se quitó ${materiaObjeto.nombre} y ${afectadas === 1 ? "1 materia que depende" : `${afectadas} materias que dependen`} de ella`,
        );
        return;
      }
      eliminarMateriaYDependientes(materiaObjeto);
      contar();
    } else if (puedeCursar(materiaObjeto)) {
      Alumno.aproboCursada = materiaObjeto;
    } else if (estaCursada(materiaObjeto)) {
      Alumno.aproboMateria = materiaObjeto;
      contar();
    } else {
      return;
    }

    reseteoVisual();
    persistirCambios();
  });

  WRAPPER.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    // En táctiles, mantener presionado dispara contextmenu: ahí la pulsación larga
    // resalta lo que habilitaría, no retrocede.
    if (tactil.matches) return;
    const materiaDIV = e.target;
    if (!materiaDIV.classList || !materiaDIV.classList.contains("materia")) return;
    if (materiaDIV.classList.contains("bloqueada")) return;

    const materiaObjeto = obtenerValorObjeto(materiaDIV);
    if (!materiaObjeto) return;

    if (estaAprobada(materiaObjeto)) {
      eliminarMateriaYDependientes(materiaObjeto);
      contar();
    } else if (estaCursada(materiaObjeto)) {
      Alumno.eliminarMateriaCursada(materiaObjeto);
    }

    reseteoVisual();
    persistirCambios();
  });

  // Las fichas son role="button": Enter/Espacio equivalen a un clic.
  WRAPPER.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (!e.target.classList?.contains("materia")) return;
    e.preventDefault();
    e.target.click();
  });

  document.addEventListener("keypress", (e) => {
    if (e.key === "r" || e.key === "R") reiniciarSimulacion();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") limpiarResaltado();
  });

  document.querySelector("#botonReiniciar").addEventListener("click", reiniciarSimulacion);

  iniciarResaltado(WRAPPER, divDe, materiasQueHabilitaria);
  configurarPulsacionLarga();
  configurarToqueParaLimpiar();
}

// El resaltado se quita al tocar un espacio vacío u otra materia (no un botón ni un
// chip). Se detecta con pointerdown/pointerup y no con "click": iOS no dispara click sobre
// zonas sin elementos interactivos. Un scroll termina en pointercancel o con el dedo lejos
// del punto inicial, así que no borra el resaltado.
function configurarToqueParaLimpiar() {
  let inicio = null;

  document.addEventListener("pointerdown", (e) => {
    inicio = { x: e.clientX, y: e.clientY, target: e.target };
  });
  document.addEventListener("pointercancel", () => {
    inicio = null;
  });
  document.addEventListener("pointerup", (e) => {
    const toque = inicio;
    inicio = null;
    if (!toque || !hayResaltado()) return;
    if (Math.hypot(e.clientX - toque.x, e.clientY - toque.y) > TOLERANCIA_MOVIMIENTO_PX) return;
    // Tocar otra materia también lo quita (y además avanza su estado, vía el click).
    // Se mantiene solo al tocar la misma materia resaltada, para ver cómo cambia lo que
    // habilitaría, o al terminar la pulsación larga (que ya la dejó como origen).
    const materiaTocada = toque.target.closest?.(".materia");
    if (materiaTocada) {
      if (obtenerValorObjeto(materiaTocada) === materiaResaltada()) return;
    } else if (toque.target.closest?.("button, a")) {
      return;
    }
    limpiarResaltado();
  });
}

// Pulsación larga (solo táctil): resalta las correlativas de la materia presionada.
const DEMORA_PULSACION_MS = 450;
const TOLERANCIA_MOVIMIENTO_PX = 10;
let suprimirClick = false;

function textoPulsacion(pMateria, pCantidad) {
  if (estaAprobada(pMateria)) return `${pMateria.nombre} ya está aprobada`;
  const accion = estaCursada(pMateria) ? "Aprobar" : "Cursar";
  if (!estaCursada(pMateria) && !puedeCursar(pMateria)) {
    return `${pMateria.nombre} todavía está bloqueada`;
  }
  if (pCantidad === 0) return `${accion} ${pMateria.nombre} no habilita materias nuevas`;
  return `${accion} ${pMateria.nombre} habilita ${pCantidad === 1 ? "1 materia" : `${pCantidad} materias`}`;
}

function configurarPulsacionLarga() {
  let temporizador = null;
  let inicio = null;

  const cancelar = () => {
    clearTimeout(temporizador);
    temporizador = null;
    inicio = null;
  };

  WRAPPER.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch") return;
    suprimirClick = false;
    const div = e.target.closest(".materia");
    if (!div) return;

    cancelar();
    inicio = { x: e.clientX, y: e.clientY };
    temporizador = setTimeout(() => {
      temporizador = null;
      const materia = obtenerValorObjeto(div);
      if (!materia) return;
      suprimirClick = true;
      navigator.vibrate?.(12);
      const cantidad = resaltarHabilitables(materia);
      mostrarAviso(textoPulsacion(materia, cantidad));
    }, DEMORA_PULSACION_MS);
  });

  // Si el dedo se mueve, es un scroll: no es pulsación larga.
  WRAPPER.addEventListener("pointermove", (e) => {
    if (!temporizador || !inicio) return;
    if (Math.hypot(e.clientX - inicio.x, e.clientY - inicio.y) > TOLERANCIA_MOVIMIENTO_PX) {
      cancelar();
    }
  });
  WRAPPER.addEventListener("pointerup", cancelar);
  WRAPPER.addEventListener("pointercancel", cancelar);
}

// En dev (npm run dev, fuera de SySACAD) no hay quien inyecte window.SIMUTN_DATA, así que se
// pide al servidor de desarrollo de Vite (ver vite.config.js) los datos de ejemplo de ./data.
// Este fetch nunca ocurre en producción: la rama solo se toma en modo dev y el endpoint no
// existe en el build final.
async function cargarDatosDeDesarrollo() {
  const res = await fetch("/__demo-data/simutn-data.json");
  if (!res.ok) return null;
  window.SIMUTN_DATA = await res.json();
  return true;
}

async function iniciar() {
  configurarEventosGlobales();

  let datos = leerDatosInyectados();
  let esDemo = false;

  if (!datos && import.meta.env.DEV) {
    esDemo = await cargarDatosDeDesarrollo().catch(() => null);
    datos = leerDatosInyectados();
  }

  if (!datos) {
    estadoMensaje.textContent =
      "No se recibieron datos académicos. SimUTN debe abrirse desde el menú de SySACAD.";
    return;
  }

  legajoActual = datos.alumno.legajo;

  alumnoInfo.textContent = `${datos.alumno.nombre} · Legajo ${datos.alumno.legajo} · ${datos.planEstudios.nombre}`;

  construirTablero(datos.planEstudios);
  Alumno.reiniciarMaterias();

  // 1) Estado real inyectado por SySACAD (fuente de verdad, siempre fresco en esta carga).
  for (const idMateria of datos.materiasCursadas) {
    const materia = materiasObjetos.find((m) => m.idMateria === idMateria);
    if (materia) Alumno.aproboCursada = materia;
  }
  for (const idMateria of datos.materiasAprobadas) {
    const materia = materiasObjetos.find((m) => m.idMateria === idMateria);
    if (materia) Alumno.aproboMateria = materia;
  }

  // 2) Progreso simulado por el alumno más allá de lo real, guardado en visitas anteriores.
  restaurarProgresoSimulado(legajoActual, Alumno, materiasObjetos);

  reseteoVisual();
  contar();
  persistirCambios();
  estadoMensaje.textContent = esDemo ? "Modo demo local (datos de ejemplo de ./data)." : "";
}

iniciar().catch((err) => {
  console.error(err);
  WRAPPER.textContent = "No se pudo cargar el plan de estudios.";
});
