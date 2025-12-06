// URL del WebApp de Google Apps Script
const WEBAPP_URL = 'https://script.google.com/macros/s/AKfycbzUpQqCTEKrI3Ern1-zRaBmCyR__9m2qSLUvrWbRuAmIWBEq0UENn-wAMbvAUVr-hOsfQ/exec';
// Constante con la URL pública de tu script de Google Apps Script, donde se enviarán los datos.

/* ------------------------------------------------------------------ */
/* Variables globales de estado                                       */
/* ------------------------------------------------------------------ */

// Variables globales para usar en el guardado
let volumenReal = 0;      // Guardará el volumen real calculado (∑ área basal × Δh)
let vComercial  = 0;      // Guardará el volumen según el método elegido (Huber, Smalian o Newton)
let factorForma = null;   // Guardará el factor de forma calculado (Vreal / Vmétodo)

/* ------------------------------------------------------------------ */
/* Generación dinámica de campos de medición                          */
/* ------------------------------------------------------------------ */

// Genera los inputs dinámicos para las medidas, según la altura total y distancia entre medidas
function generarMedidas() {
  const alturaTotal = parseFloat(document.getElementById('alturaTotal').value);     // Lee y convierte a número la altura total ingresada
  const distanciaMedida = parseFloat(document.getElementById('distanciaMedida').value); // Lee y convierte a número la distancia entre medidas

  // Valida que haya altura y distancia válidas
  if (!alturaTotal || !distanciaMedida || distanciaMedida <= 0) {
    alert('Ingresa altura total y distancia válida.'); // Muestra mensaje si falta algún dato
    return;                                            // Sale de la función si los datos no son correctos
  }

  // Calcula cuántas posiciones de medición se necesitan (altura en cm / distancia entre medidas en cm)
  const cantidad = Math.ceil((alturaTotal * 100) / distanciaMedida);
  const medidasForm = document.getElementById('medidasForm'); // Contenedor donde se agregarán los campos
  medidasForm.innerHTML = '';                                  // Limpia cualquier contenido previo

  // Bucle para crear cada bloque de medición
  for (let i = 0; i < cantidad; i++) {
    // Determina la etiqueta de la posición (inicial, central, final o genérica)
    const etiqueta = (i === 0) ? 'Inicial'
      : (i === Math.floor(cantidad / 2)) ? 'Central aproximada'
      : (i === cantidad - 1) ? 'Final'
      : `Medida ${i + 1}`;

    // Agrega al HTML un bloque de tarjeta con el input de diámetro y el lugar donde se mostrará el área basal
    medidasForm.innerHTML += `
      <div class="form-group card" style="margin-bottom:8px;">
        <label>Posición: ${etiqueta} (${((i + 1) * distanciaMedida / 100).toFixed(2)} m)</label><br>
        <label>Diámetro (cm): 
          <input type="text" id="diametro_${i}" placeholder="Ej: 32,7"
            oninput="calcularAreaBasal(${i})">
        </label>
        <div>Área basal (m²): <span id="areaBasal_${i}"></span></div>
      </div>
    `;
  }

  // Muestra el bloque donde se elige el método de cubicación (Huber/Smalian/Newton)
  const metodoSel = document.getElementById('metodoSeleccion');
  if (metodoSel) metodoSel.style.display = 'block';

  // Muestra el botón para calcular volúmenes
  document.getElementById('calcularBtn').style.display = 'block';
}

/* ------------------------------------------------------------------ */
/* Cálculo automático de área basal por sección                       */
/* ------------------------------------------------------------------ */

// Función global (asignada a window) para calcular área basal cuando se cambia el diámetro
window.calcularAreaBasal = function(idx) {
  // Toma el valor del diámetro en la posición idx y reemplaza coma por punto
  let d = document.getElementById(`diametro_${idx}`).value.replace(",", ".");
  if (d && !isNaN(parseFloat(d))) {                // Verifica que sea un número
    let diam = parseFloat(d) / 100;                // Convierte cm a metros
    let area = (Math.PI / 4) * Math.pow(diam, 2);  // Fórmula de área de un círculo (π·d²/4)
    document.getElementById(`areaBasal_${idx}`).textContent = area.toFixed(4); // Muestra el área redondeada a 4 decimales
  } else {
    // Si no hay número válido, limpia el área basal mostrada
    document.getElementById(`areaBasal_${idx}`).textContent = '';
  }
};

/* ------------------------------------------------------------------ */
/* Cálculo de volúmenes y factor de forma                             */
/* ------------------------------------------------------------------ */

function calcularVolumenMedidas() {
  const contenedor   = document.getElementById('medidasForm');       // Contenedor con todos los bloques de medidas
  const cantidad     = contenedor.children.length;                   // Número de bloques generados
  const hTotal       = parseFloat(document.getElementById('alturaTotal').value);     // Altura total del árbol (m)
  const distanciaCm  = parseFloat(document.getElementById('distanciaMedida').value); // Distancia entre medidas (cm)
  const metodo       = document.getElementById('metodoFormula').value;               // Método elegido (smalian, huber o newton)

  // Valida que haya al menos una medida y datos de altura y distancia
  if (!cantidad || !hTotal || !distanciaCm) {
    alert('Faltan datos de altura o distancia entre medidas.');
    return;
  }

  const deltaH = distanciaCm / 100; // Distancia entre medidas en metros (pasamos de cm a m)

  // 1) Volumen real aproximado: sumatoria de g_i * Δh (Riemann en fuste)
  volumenReal = 0;                  // Reinicia el volumen real
  for (let i = 0; i < cantidad; i++) {
    const giStr = document.getElementById(`areaBasal_${i}`).textContent; // Lee el texto del área basal en la posición i
    if (!giStr) {                                                       // Si falta algún área basal
      alert('Faltan áreas basales en algunas medidas. Verifica todos los diámetros.');
      return;                                                           // Detiene el cálculo
    }
    const gi = parseFloat(giStr);        // Convierte el área basal a número
    volumenReal += gi * deltaH;          // Suma g_i * Δh al volumen real
  }

  // 2) Volumen por fórmula seleccionada usando primera, central y última medida
  const idxInicio = 0;                   // Índice de la primera medida
  const idxFin    = cantidad - 1;        // Índice de la última medida
  const idxCentro = Math.floor(cantidad / 2); // Índice aproximado de la medida central

  // Extrae las áreas basales de las posiciones clave
  const giStr0 = document.getElementById(`areaBasal_${idxInicio}`).textContent;  // Área basal inicial
  const gmStr0 = document.getElementById(`areaBasal_${idxCentro}`).textContent;  // Área basal central
  const gsStr0 = document.getElementById(`areaBasal_${idxFin}`).textContent;     // Área basal final

  // Convierte a números o NaN si no existe
  const gi0 = giStr0 ? parseFloat(giStr0) : NaN;
  const gm0 = gmStr0 ? parseFloat(gmStr0) : NaN;
  const gs0 = gsStr0 ? parseFloat(gsStr0) : NaN;

  vComercial = 0;              // Reinicia el volumen comercial
  let etiquetaMetodo = '';     // Texto legible para el método

  // Calcula volumen comercial según el método seleccionado
  if (metodo === 'smalian') {
    // Smalian usa solo áreas inicial y final
    if (isNaN(gi0) || isNaN(gs0)) {
      alert('Ingresa diámetros válidos en la primera y última medida para usar Smalian.');
      return;
    }
    vComercial = 0.5 * (gi0 + gs0) * hTotal; // Fórmula de Smalian
    etiquetaMetodo = 'Smalian';
  } else if (metodo === 'huber') {
    // Huber usa solo el área central
    if (isNaN(gm0)) {
      alert('Ingresa un diámetro válido en la medida central aproximada para usar Huber.');
      return;
    }
    vComercial = gm0 * hTotal;              // Fórmula de Huber
    etiquetaMetodo = 'Huber';
  } else if (metodo === 'newton') {
    // Newton combina inicial, central y final
    if (isNaN(gi0) || isNaN(gm0) || isNaN(gs0)) {
      alert('Ingresa diámetros válidos en primera, central aproximada y última medida para usar Newton.');
      return;
    }
    vComercial = (1 / 6) * (gi0 + 4 * gm0 + gs0) * hTotal; // Fórmula de Newton
    etiquetaMetodo = 'Newton';
  }

  // 3) Nuevo factor forma: Vreal / V(método)
  factorForma = null;                   // Reinicia el factor de forma
  if (vComercial > 0) {                 // Evita división por cero
    factorForma = volumenReal / vComercial; // Relación entre volumen real y volumen comercial
  }

  // 4) Preparar texto explicativo para el método
  let detalleMetodo = '';

  if (metodo === 'smalian') {
    detalleMetodo = 'usando solo las áreas basales inicial y final sobre la altura total';
  } else if (metodo === 'huber') {
    detalleMetodo = 'usando solo el área basal central sobre la altura total';
  } else if (metodo === 'newton') {
    detalleMetodo = 'usando las áreas basales inicial, central y final sobre la altura total';
  }

  // Construye el HTML con los resultados principales
  let html = `
    <b>Volumen real (∑ área basal × distancia entre medidas): ${volumenReal.toFixed(4)} m³</b><br>
    Volumen ${etiquetaMetodo} (${detalleMetodo}): ${vComercial.toFixed(4)} m³
  `;

  // Si hay factor de forma calculado, lo agrega al HTML
  if (factorForma !== null) {
    html += `<br>Factor de forma (Vreal / V${etiquetaMetodo}): ${factorForma.toFixed(3)}`;
  }

  // Inserta el HTML en el contenedor de resultados
  document.getElementById('resultados').innerHTML = html;

  // Actualiza la sección que muestra cuántos árboles están pendientes de sincronizar
  actualizarPendientesUI();
}

/* ------------------------------------------------------------------ */
/* Construcción del objeto de datos de un árbol                       */
/* ------------------------------------------------------------------ */

function construirDatosArbol() {
  // Lee datos generales del formulario (usuario, nombre, alturas, método)
  const usuario      = document.getElementById('usuario').value || '';
  const nombreArbol  = document.getElementById('nombreArbol').value || '';
  const alturaTotal  = parseFloat(document.getElementById('alturaTotal').value) || 0;
  const distanciaCm  = parseFloat(document.getElementById('distanciaMedida').value) || 0;
  const metodo       = document.getElementById('metodoFormula').value;
  const distanciaMedida_m = distanciaCm / 100; // Pasa la distancia entre medidas de cm a m

  const contenedor = document.getElementById('medidasForm'); // Contenedor con todas las medidas
  const cantidad   = contenedor.children.length;             // Número de posiciones de medición
  const deltaH     = distanciaMedida_m;                      // Aquí Δh coincide con la distancia fija entre medidas

  const medidas = [];                                        // Array donde se guardarán todas las secciones del fuste

  // Recorre cada posición de medición y guarda sus datos
  for (let i = 0; i < cantidad; i++) {
    const altura_m   = (i + 1) * deltaH;                                         // Altura a la que está esa medida
    const diametro   = document.getElementById(`diametro_${i}`).value;           // Diámetro en cm (texto del input)
    const area_m2    = document.getElementById(`areaBasal_${i}`).textContent;    // Área basal calculada en m²
    medidas.push({ indice: i, altura_m, diametro_cm: diametro, area_m2 });       // Guarda un objeto con la info de esa sección
  }

  // Devuelve un objeto que representa todo el árbol, listo para guardar localmente o enviar a Sheets
  return {
    usuario,
    nombreArbol,
    alturaTotal,
    distanciaMedida_m,
    metodo,
    volumenReal,
    volumenMetodo: vComercial,
    factorForma,
    medidas
  };
}

/* ------------------------------------------------------------------ */
/* Guardar localmente usando localStorage                             */
/* ------------------------------------------------------------------ */

function guardarLocal() {
  const datosArbol = construirDatosArbol();                                   // Construye el objeto del árbol actual
  let pendientes = JSON.parse(localStorage.getItem('pendientesArboles') || '[]'); // Lee del almacenamiento local la lista de árboles pendientes
  pendientes.push(datosArbol);                                               // Agrega el árbol actual a la lista
  localStorage.setItem('pendientesArboles', JSON.stringify(pendientes));     // Vuelve a guardar la lista en localStorage
  actualizarPendientesUI();                                                  // Actualiza el mensaje y la lista de pendientes en la interfaz
  alert('Guardado localmente. Luego puedes sincronizar con Sheets.');       // Informa al usuario que se guardó localmente
}

/* ------------------------------------------------------------------ */
/* Sincronización de datos locales con Google Sheets                  */
/* ------------------------------------------------------------------ */

function sincronizarSheets() {
  let pendientes = JSON.parse(localStorage.getItem('pendientesArboles') || '[]'); // Obtiene la lista de árboles guardados localmente
  if (!pendientes.length) {                                                      // Si no hay nada que enviar
    alert('No hay árboles pendientes de enviar.');
    return;
  }

  let exitos = 0, errores = 0;         // Contadores de resultados de envío
  const total = pendientes.length;     // Número total de árboles a intentar sincronizar

  // Recorre cada árbol pendiente y lo envía al WebApp
  pendientes.forEach((datos) => {
    fetch(WEBAPP_URL, {                        // Llama al endpoint de Apps Script
      method: 'POST',                          // Usa método POST
      body: JSON.stringify(datos)              // Envía el objeto del árbol como JSON
    })
      .then(r => r.text())                     // Convierte la respuesta a texto
      .then(txt => {
        if (txt.includes('Guardado')) {        // Si la respuesta contiene "Guardado", se asume éxito
          exitos++;                            // Incrementa contador de éxitos
          let actuales = JSON.parse(localStorage.getItem('pendientesArboles') || '[]'); // Vuelve a leer la lista actual desde localStorage
          actuales.splice(0, 1);               // Elimina el primer árbol (el que se acaba de enviar)
          localStorage.setItem('pendientesArboles', JSON.stringify(actuales)); // Guarda la lista actualizada
          actualizarPendientesUI();            // Refresca la UI de pendientes
        } else {
          errores++;                           // Si la respuesta no es "Guardado", cuenta como error
        }
        if (exitos + errores === total) {      // Cuando ya se procesaron todos (éxitos + errores = total)
          alert(`Sincronización terminada.\nÉxitos: ${exitos}\nErrores: ${errores}`); // Muestra resumen al usuario
        }
      })
      .catch(() => {                            // Si ocurre un error de red u otro en el fetch
        errores++;                              // Incrementa errores
        if (exitos + errores === total) {       // Si ya se intentaron todos
          alert(`Sincronización terminada.\nÉxitos: ${exitos}\nErrores: ${errores}`); // Muestra resumen final
        }
      });
  });
}

/* ------------------------------------------------------------------ */
/* Actualización visual de pendientes en la interfaz                  */
/* ------------------------------------------------------------------ */

function actualizarPendientesUI() {
  const pendientes = JSON.parse(localStorage.getItem('pendientesArboles') || '[]'); // Lista de árboles que aún no se han enviado
  const msg = document.getElementById('msgPendientes');                             // Elemento donde se muestra el mensaje de pendientes
  const btnSync = document.getElementById('btnSincronizar');                        // Botón de sincronizar
  const resultadosDiv = document.getElementById('resultados');                      // Contenedor de resultados

  // Muestra mensaje y visibilidad del botón según si hay pendientes o no
  if (pendientes.length) {
    msg.textContent = `Hay ${pendientes.length} árboles pendientes de sincronizar.`; // Mensaje con número de pendientes
    btnSync.style.display = '';                                                     // Muestra el botón de sincronizar
  } else {
    msg.textContent = 'No hay árboles pendientes de sincronizar.';                  // Mensaje cuando no hay nada pendiente
    btnSync.style.display = 'none';                                                 // Oculta el botón de sincronizar
  }

  let listaHtml = '';                                                               // HTML para listar los árboles pendientes
  if (pendientes.length) {
    listaHtml += '<div class="card" style="margin-top:10px;"><strong>Árboles pendientes:</strong><ul style="margin-left:20px;">';
    pendientes.forEach((p) => {                                                    // Recorre cada árbol pendiente
      const volR = typeof p.volumenReal === 'number' ? p.volumenReal.toFixed(4) : p.volumenReal; // Asegura formato numérico en volumenReal
      // Construye un <li> con información resumida de cada árbol
      listaHtml += `<li><b>${p.nombreArbol || 'Sin nombre'}</b>` +
        (p.usuario ? ` | Usuario: ${p.usuario}` : '') +
        (p.metodo ? ` | Método: ${p.metodo}` : '') +
        (volR ? ` | Vol.real: ${volR} m³` : '') +
        `</li>`;
    });
    listaHtml += '</ul></div>';
  }

  // Evita duplicar la sección de "Árboles pendientes" cortando lo que hubiera a partir de esa marca
  const baseHtml = resultadosDiv.innerHTML.split('<div class="card" style="margin-top:10px;"><strong>Árboles pendientes:')[0];
  // Combina la parte base (resultados de volumen) con la nueva lista de pendientes
  resultadosDiv.innerHTML = baseHtml + listaHtml;
}

/* ------------------------------------------------------------------ */
/* Inicialización al cargar la página                                 */
/* ------------------------------------------------------------------ */

// Cuando la ventana termina de cargar, actualiza la UI de pendientes
window.onload = function() {
  actualizarPendientesUI();
};
