declare const __HIRLO_INDEPENDENT_HOSTING__: boolean;

export const usesSitesIdentity =
  typeof __HIRLO_INDEPENDENT_HOSTING__ === "undefined" || !__HIRLO_INDEPENDENT_HOSTING__;
