/** What we probe, and which HTTP codes mean "up". The API answers 401 without credentials. */
export const CHECKS = [
  { id: "site", name: "Site", description: "hacksp.org", url: "https://hacksp.org", healthy: [200] },
  { id: "account", name: "Conta", description: "Inscrições e área do participante", url: "https://account.hacksp.org", healthy: [200] },
  { id: "api", name: "API", description: "api.hacksp.org", url: "https://api.hacksp.org/", healthy: [200, 401] },
  { id: "events", name: "Eventos", description: "Dados dos eventos no site", url: "https://raw.githubusercontent.com/hacksp-org/events/main/events.json", healthy: [200] },
  { id: "cdn", name: "CDN", description: "Imagens e arquivos", url: "https://cdn.hacksp.org/brand/logos/logo-stacked-white.png", healthy: [200] },
];
