// multpl.gs
// v22 - from fintools v22 and later.
// v50 baseline.
// v68 - updated table processing as the site HTML changed a bit for the table.

/**
 * Returns the latest S&P 500 CAPE (a dimensionless ratio), using the script cache.
 * Source: History of Market (https://historyofmarket.com), data licensed CC BY 4.0.
 * Feed: https://historyofmarket.com/api/sp500/pe.json
 * Uses the newest CAPE observation, including price-scaled estimates when supplied.
 * The legacy multpl function name is retained for compatibility.
 * No header. Retrieval failures propagate. Example: =multplGetCachedCAPE()
 * @param {boolean} [forceRefresh=false] Bypass the cached result.
 * @return {Array<Array<Date|number>>} One row: [[reportDate, CAPE]].
 * @customfunction
 */
function multplGetCachedCAPE(forceRefresh = false) {
  const cacheKey = "historyofmarket.com-CAPE-Recent-1";
  const cache = CacheService.getScriptCache();

  // retrieve a previously cached CAPE value if it has not timed out or forced quote by caller.
  if (!forceRefresh) {
    const cacheVal = cache.get(cacheKey);
    if (cacheVal != null) {
      let cacheArray = JSON.parse(cacheVal);
      cacheArray[0][0] = new Date(cacheArray[0][0]);
      return cacheArray;
    }
  }

  const resp = multplGetCAPE_();
  const tradetime = resp[0][0];
  const ttl = cacheCalcTTL_(tradetime);
  cacheLogTTL_(cacheKey, tradetime, ttl);
  cache.put(cacheKey, JSON.stringify(resp), ttl);
  return resp;
}

/**
 * Get most recent S&P 500 CAPE10 value from History of Market.
 * Returns [[reportDate, CAPE]]
 */
function multplGetCAPE_() {
  const url = "https://historyofmarket.com/api/sp500/pe.json";
  const data = JSON.parse(UrlFetchApp.fetch(url).getContentText());
  if (!Array.isArray(data?.cape) || data.cape.length === 0) {
    throw new Error("No CAPE observations from History of Market");
  }

  let latest;
  for (const row of data.cape) {
    if (!row || typeof row.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
        !Number.isFinite(row.value) || row.value <= 0) {
      throw new Error("Invalid CAPE observation from History of Market");
    }
    const date = new Date(row.date + "T00:00:00");
    if (Number.isNaN(date.getTime()) || date.getDate() !== Number(row.date.slice(-2))) {
      throw new Error("Invalid CAPE date from History of Market: " + row.date);
    }
    if (!latest || date > latest[0]) {
      latest = [date, row.value];
    }
  }
  return [latest];
}