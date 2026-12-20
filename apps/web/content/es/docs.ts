import { docsLabels, withSubNames } from "../shared";
import { docs as en } from "../en/docs";
import { docs as th } from "../th/docs";
import type { DocsContent } from "../types";

// API Docs copy: design PAGE.es in Docs.dc.html.
// Ported from the design's es tables; content/th holds the Thai source rows.
// The design shows the English catalog in this language, with its own names
// for three subcategories (PAGE.sub_*).
export const docs: DocsContent = {
  copy: {
    ...docsLabels,
    searchLabel: "Buscar en la documentación",
    searchPh: "Busca rutas, categorías o descripciones, p. ej. cache",
    clear: "Borrar búsqueda",
    resultsLabel: "Resultados de búsqueda",
    found: "{n} resultados",
    none: "Sin resultados",
    noneHint: "Sin coincidencias. Prueba users, cache o sse",
    kbd: "↑ ↓ elegir · Enter abrir · Esc cerrar",
    groupTag: "Grupo",
    subIn: "Subcategoría en {x}",
    gettingStarted: "Primeros pasos",
    categories: "Categorías",
    indexIntro: "Elige una categoría principal abajo y entra en la subcategoría y la ruta que necesitas. Cada ruta tiene descripción, Quick Guide y consola en vivo.",
    mainCats: "Categorías principales",
    mainCat: "Categoría principal",
    qs: [
      "Sin registro; llama desde el navegador o curl al instante. Límite: 20 peticiones por minuto y 1.000 al día por IP.",
      "Las listas paginadas responden JSON con forma { data, meta, links } y los errores siguen RFC 9457 (Problem Details).",
      "Añade los parámetros de control de abajo para simular retraso, errores o región en cualquier ruta.",
    ],
    ctrlP: "Funcionan en cualquier ruta. Envíalos como parámetros query que empiezan por _ o como cabeceras X-Mock-*; si van ambos, gana el parámetro query.",
    openSub: "Abrir {x} →",
    subOf: "Subcategoría de {x}",
    subTip: "Empieza por {x} y luego prueba las demás rutas. Todas comparten _seed.",
    descCol: "DESCRIPCIÓN",
    ctrlNote: "Los parámetros de control (_delay, _error, _region, _seed) también funcionan siempre.",
    respH: "Respuesta de ejemplo",
    siblingsH: "Otras rutas en {x}",
    send: "Enviar petición",
    sendHint: "Envía la petición para ver la respuesta del edge",
    sampleTag: "Valores de ejemplo",
  },
  // EFFECT column of the control-parameters table: Thai only in the design markup.
  controlEffects: th.controlEffects,
  catalog: withSubNames(en.catalog, {
    stocks: "Acciones y mercados",
    science: "Estadística científica",
    trading: "Trading",
  }),
};
