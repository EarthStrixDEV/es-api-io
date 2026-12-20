import type { HomeContent } from "../types";

// Home page copy: design PAGE.fr in Main.dc.html.
// Ported from the design's fr tables; content/th holds the Thai source rows.
export const home: HomeContent = {
  copy: {
    heroH1: "Une API mock qui peut être lente, échouer et être loin",
    heroSub: "Une API mock publique pour tester REST et GraphQL avec JSON, images, vidéo, audio et streaming, et simuler cache, load balancers, CDN et latence entre régions. Sans inscription, utilisable tout de suite.",
    btnStartDocs: "Commencer par la doc",
    btnPlayground: "Essayer la simulation d'infra",
    typesH2: "Six types de données, les mêmes paramètres",
    latH2: "Voyez la latence inter-régions avant la production",
    latP: "Choisissez une région source et chaque requête reçoit un délai selon la distance réelle. Server-Timing sépare le délai simulé de la latence réelle de l'edge.",
    latNote: "Les valeurs sont des exemples simulés depuis Bangkok (ap-southeast-7)",
    pgH2: "Suivez une requête à travers CDN, load balancer et nœuds",
    pgP: "Changez le TTL ou l'algorithme du LB, coupez un nœud ou une région entière et voyez l'effet immédiatement dans les en-têtes",
    pgBtn: "Essayer la simulation d'infra",
    qsH2: "Sans inscription. Copiez une requête et lancez-la.",
    qsP: "Tous les endpoints acceptent _delay, _error, _region et _seed en paramètres query ou en en-têtes X-Mock-*.",
    qsLink: "Voir tous les paramètres de contrôle →",
    footerNote: "Tous les médias sont CC0 ou faits maison",
  },
  typeDescs: {
    json: "Données factices liées avec CRUD simulé, pagination et générateur de schéma",
    image: "Placeholders de toute taille, photos CC0 par seed, images progressives et cassées",
    video: "MP4 avec Range 206, HLS multi-débit et MPEG-DASH",
    audio: "Tons générés par fréquence, fichiers mp3/ogg/wav/flac et HLS",
    stream: "SSE, NDJSON, chunked, WebSocket et flux de tokens façon chat IA",
    gql: "User, Post, Product et Order avec abonnements et erreurs partielles",
  },
};
