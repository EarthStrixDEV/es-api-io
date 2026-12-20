import { docsLabels, withSubNames } from "../shared";
import { docs as en } from "../en/docs";
import { docs as th } from "../th/docs";
import type { DocsContent } from "../types";

// API Docs copy: design PAGE.fr in Docs.dc.html.
// Ported from the design's fr tables; content/th holds the Thai source rows.
// The design shows the English catalog in this language, with its own names
// for three subcategories (PAGE.sub_*).
export const docs: DocsContent = {
  copy: {
    ...docsLabels,
    searchLabel: "Rechercher dans la doc",
    searchPh: "Rechercher chemins, catégories ou descriptions, ex. cache",
    clear: "Effacer la recherche",
    resultsLabel: "Résultats de recherche",
    found: "{n} résultats",
    none: "Aucun résultat",
    noneHint: "Aucun résultat. Essayez users, cache ou sse",
    kbd: "↑ ↓ choisir · Entrée ouvrir · Échap fermer",
    groupTag: "Groupe",
    subIn: "Sous-catégorie de {x}",
    gettingStarted: "Bien démarrer",
    categories: "Catégories",
    indexIntro: "Choisissez une catégorie principale ci-dessous, puis une sous-catégorie et le chemin voulu. Chaque chemin a une description, un Quick Guide et une console en direct.",
    mainCats: "Catégories principales",
    mainCat: "Catégorie principale",
    qs: [
      "Sans inscription : appelez directement depuis le navigateur ou curl. Limite : 20 requêtes par minute et 1 000 par jour par IP.",
      "Les listes paginées répondent en JSON { data, meta, links } et les erreurs suivent la RFC 9457 (Problem Details).",
      "Ajoutez les paramètres de contrôle ci-dessous pour simuler délai, erreurs ou région sur n'importe quel chemin.",
    ],
    ctrlP: "Valables sur tous les chemins. Envoyez-les en paramètres query commençant par _ ou en en-têtes X-Mock-* ; le paramètre query l'emporte si les deux sont présents.",
    openSub: "Ouvrir {x} →",
    subOf: "Sous-catégorie de {x}",
    subTip: "Commencez par {x}, puis essayez les autres chemins. Ils partagent tous _seed.",
    descCol: "DESCRIPTION",
    ctrlNote: "Les paramètres de contrôle (_delay, _error, _region, _seed) fonctionnent toujours aussi.",
    respH: "Exemple de réponse",
    siblingsH: "Autres chemins dans {x}",
    send: "Envoyer la requête",
    sendHint: "Envoyez la requête pour voir la réponse de l'edge",
    sampleTag: "Valeurs d'exemple",
  },
  // EFFECT column of the control-parameters table: Thai only in the design markup.
  controlEffects: th.controlEffects,
  catalog: withSubNames(en.catalog, {
    stocks: "Actions et marchés",
    science: "Statistiques scientifiques",
    trading: "Trading",
  }),
};
