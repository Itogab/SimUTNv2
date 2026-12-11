// Avisos breves ("toasts") con opción de deshacer. Reemplazan al alert(), que en mobile
// bloquea la pantalla, y hacen reversibles las acciones destructivas (reiniciar, quitar).

const aviso = document.querySelector("#aviso");
let temporizador = null;

function ocultarAviso() {
  clearTimeout(temporizador);
  aviso.classList.remove("visible");
}

export function mostrarAviso(pTexto, pDeshacer) {
  clearTimeout(temporizador);

  const texto = document.createElement("span");
  texto.className = "aviso-texto";
  texto.textContent = pTexto;
  aviso.replaceChildren(texto);

  if (pDeshacer) {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "aviso-deshacer";
    boton.textContent = "Deshacer";
    boton.addEventListener("click", () => {
      pDeshacer();
      ocultarAviso();
    });
    aviso.append(boton);
  }

  aviso.classList.add("visible");
  temporizador = setTimeout(ocultarAviso, pDeshacer ? 6000 : 4000);
}
