// Base URL shown in every code sample and request bar on the site.
// Production API Worker on workers.dev (deployed 19 Dec 2026, spec deploy guide step 8).
// If a custom domain is added later, change these two lines and rebuild.
export const API_HOST = "https://esapi-api.esapi.workers.dev";
export const API_BASE = `${API_HOST}/v1`;
// WebSocket endpoints (/ws/*) use the same host as the API, per the spec's resource table.
export const WS_BASE = "wss://esapi-api.esapi.workers.dev/v1";
