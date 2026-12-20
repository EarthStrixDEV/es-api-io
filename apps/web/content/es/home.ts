import type { HomeContent } from "../types";

// Home page copy: design PAGE.es in Main.dc.html.
// Ported from the design's es tables; content/th holds the Thai source rows.
export const home: HomeContent = {
  copy: {
    heroH1: "Una API mock que puede ser lenta, fallar y estar lejos",
    heroSub: "Una API mock pública para probar REST y GraphQL con JSON, imágenes, video, audio y streaming, además de simular caché, balanceadores de carga, CDN y latencia entre regiones. Sin registro, úsala al instante.",
    btnStartDocs: "Empezar por la documentación",
    btnPlayground: "Probar la simulación de infra",
    typesH2: "Seis tipos de datos, los mismos parámetros",
    latH2: "Ve la latencia entre regiones antes de producción",
    latP: "Elige una región de origen y cada petición recibe un retraso según la distancia real. Server-Timing separa el retraso simulado de la latencia real del edge.",
    latNote: "Las cifras son ejemplos simulados desde Bangkok (ap-southeast-7)",
    pgH2: "Mira una petición pasar por CDN, balanceador y nodos",
    pgP: "Cambia el TTL o el algoritmo del LB, apaga un nodo o una región entera y mira el efecto en las cabeceras al instante",
    pgBtn: "Probar la simulación de infra",
    qsH2: "Sin registro. Copia una petición y ejecútala.",
    qsP: "Todos los endpoints aceptan _delay, _error, _region y _seed como parámetros query o cabeceras X-Mock-*.",
    qsLink: "Ver todos los parámetros de control →",
    footerNote: "Todo el contenido multimedia es CC0 o propio",
  },
  typeDescs: {
    json: "Datos falsos relacionados con CRUD simulado, paginación y generador de esquemas",
    image: "Placeholders de cualquier tamaño, fotos CC0 por seed, imágenes progresivas y rotas",
    video: "MP4 con Range 206, HLS multibitrate y MPEG-DASH",
    audio: "Tonos generados por frecuencia, archivos mp3/ogg/wav/flac y HLS",
    stream: "SSE, NDJSON, chunked, WebSocket y streams de tokens estilo chat de IA",
    gql: "User, Post, Product y Order con suscripciones y errores parciales",
  },
};
