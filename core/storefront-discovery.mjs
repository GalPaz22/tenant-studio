// Public routing hints. Every suggested collection must also have merchant membership and a real navigation link.
export function collectionDiscoveryConfig(project) {
  const revision = project.revisions?.at(-1)?.profile || {};
  return { enabled: true, aliases: {
    'כלי בית': ['מטבח', 'כלי אוכל', 'כלי הגשה', 'נוי ועיצוב הבית', 'חדר שינה', 'חדר רחצה'],
    'מוצרים לבית': ['כלי בית'], 'אביזרים לבית': ['כלי בית'], 'דברים לבית': ['כלי בית'],
    'כלים': ['כלי בית'], 'מוצרים': ['כלי בית'], 'כל המוצרים': ['כלי בית'],
    'כלי נוי': ['נוי ועיצוב הבית'],
    'כלי מטבח': ['מטבח', 'כלי בישול', 'כלי מטבח', 'אביזרים משלימים למטבח'],
    'כלי אוכל': ['כלי אוכל', 'צלחות', 'קערות', 'סכו"ם', 'כוסות וקנקנים'],
    'כלי הגשה': ['כלי הגשה', 'צלחות הגשה', 'קערות הגשה', 'מגשים'],
    'טקסטיל לבית': ['מצעים', 'מגבות', 'שטיחים', 'שמיכות', 'כריות'],
    'עיצוב הבית': ['נוי ועיצוב הבית', 'תאורה ואווירה', 'אגרטלים', 'תמונות', 'עציצים'],
    'אחסון וארגון': ['אחסון וארגון המטבח', 'סלים וסלסלות', 'אחסוניות'],
    ...Object.fromEntries(Object.entries(revision.semanticAliases || {}).filter(([key, values]) =>
      key.split(/\s+/).length <= 3 && Array.isArray(values) && values.every(value => typeof value === 'string')))
  } };
}

export function storefrontDiscoveryRuntime() {
  // Semantix model-assisted fallback v7
  let discoveryCatalogPromise = null;
  let discoveryIndex = null;
  const autocompleteBadgeJobs = new Map();
  let lastCollectionRoute = null;

  function collectionDiscoveryEnabled() {
    return detectPlatform() === 'shopify' && cfg.replace?.discovery?.enabled === true;
  }

  function discoveryKey(value) {
    return String(value || '').normalize('NFKC').replace(/[\u0591-\u05bd\u05bf-\u05c7"'״׳]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function discoveryTokens(value) {
    return discoveryKey(value).split(' ').filter(Boolean).map(word => {
      if (word.length > 4 && /^(?:ה|ל|ו)/.test(word)) word = word.slice(1);
      return word.length > 4 ? word.replace(/(?:ים|ות)$/, '') : word;
    });
  }

  function discoveryIntentKey(query) {
    return discoveryKey(query).replace(/^(?:אני (?:מחפש|מחפשת|רוצה)|מחפש|מחפשת|תראה לי|תראי לי|אפשר)\s+/, '');
  }

  function discoveryAliases() {
    return new Map(Object.entries(cfg.replace?.discovery?.aliases || {}).map(([key, values]) => [discoveryKey(key), values]));
  }

  function realCollectionLinks() {
    const links = new Map();
    for (const link of document.querySelectorAll('a[href*="/collections/"]')) {
      if (link.closest('[data-sx-collection-options],[data-semantix-ac]')) continue;
      try {
        const url = new URL(link.getAttribute('href'), location.href);
        if (url.origin !== location.origin || !/^\/collections\/[^/]+\/?$/.test(url.pathname)) continue;
        const label = String(link.getAttribute('data-collection-title') || link.textContent || link.getAttribute('aria-label') || '').replace(/[›»<>→←]/g, '').trim().replace(/\s+/g, ' ');
        if (label && label.length <= 70) links.set(discoveryKey(label), { label, url: url.pathname });
      } catch {}
    }
    return links;
  }

  async function loadDiscoveryCatalog() {
    if (resultsRefinementState.catalog) return resultsRefinementState.catalog;
    if (!discoveryCatalogPromise) discoveryCatalogPromise = (async () => {
      if (!S.refinementSrc) throw new Error('Collection metadata unavailable');
      const response = await fetch(S.refinementSrc);
      if (!response.ok) throw new Error('Collection metadata HTTP ' + response.status);
      const catalog = await response.json();
      resultsRefinementState.catalog = catalog;
      return catalog;
    })().catch(error => { discoveryCatalogPromise = null; throw error; });
    return discoveryCatalogPromise;
  }

  function buildDiscoveryIndex(catalog) {
    const groups = new Map();
    for (const [id, product] of Object.entries(catalog)) {
      const terms = [...new Set([...(product.tags || []), ...(product.categories || []), ...(product.collections || [])].map(discoveryKey))];
      for (const value of product.collections || []) {
        const label = refinementLabel(value), key = discoveryKey(label);
        if (!label) continue;
        const group = groups.get(key) || { label, key, ids: new Set(), terms: new Map() };
        group.ids.add(id);
        for (const term of terms) group.terms.set(term, (group.terms.get(term) || 0) + 1);
        groups.set(key, group);
      }
    }
    return [...groups.values()];
  }

  function isCollectionDiscoveryQuery(query) {
    if (!collectionDiscoveryEnabled()) return false;
    const key = discoveryIntentKey(query);
    if (!key || key.split(' ').length > 3 || /\d/.test(key)) return false;
    if (discoveryAliases().has(key)) return true;
    // Exact collection names are browse intents. Qualified product requests retain normal search.
    const links = realCollectionLinks();
    return links.has(key) && !!refinementLabel(links.get(key).label);
  }

  function rankCollectionDiscovery(query, groups, links) {
    const key = discoveryIntentKey(query), aliases = discoveryAliases();
    const expand = (text, seen = new Set()) => {
      const normalized = discoveryKey(text);
      if (seen.has(normalized)) return [];
      seen.add(normalized);
      return [text, ...(aliases.get(normalized) || []).flatMap(value => expand(value, seen))];
    };
    const hints = [...new Set(expand(key).map(discoveryKey))];
    const tokenOverlap = (a, b) => {
      const left = discoveryTokens(a), right = new Set(discoveryTokens(b));
      return left.length ? left.filter(word => right.has(word)).length / left.length : 0;
    };
    return groups.map(group => {
      const link = links.get(group.key);
      if (!link) return null;
      let score = 0;
      for (const hint of hints) {
        score = Math.max(score, group.key === hint ? 100 : tokenOverlap(hint, group.key) * 40);
        let matched = 0;
        for (const [term, count] of group.terms) if (term === hint || tokenOverlap(hint, term) === 1) matched = Math.max(matched, count);
        if (matched) score = Math.max(score, 20 * matched / group.ids.size);
      }
      return score > 0 ? { label: link.label, url: link.url, count: group.ids.size, score } : null;
    }).filter(Boolean).sort((a, b) => b.score - a.score || b.count - a.count || a.label.localeCompare(b.label, 'he')).slice(0, 8);
  }

  function selectedCollectionContext() {
    const selected = new URL(location.href).searchParams.get('sx_collection');
    if (!selected) return null;
    const url = new URL(selected, location.href);
    if (url.origin !== location.origin || url.search || url.hash) throw new Error('Invalid collection selection');
    const link = [...realCollectionLinks().values()].find(item => item.url === url.pathname);
    if (!link) throw new Error('Collection is not in the store navigation');
    return { label: link.label, url: link.url };
  }

  function collectionResultsUrl(query, collectionUrl = null) {
    const url = new URL(location.href);
    if (!onResultsPath()) url.pathname = '/search';
    for (const key of [...url.searchParams.keys()]) {
      if (key.startsWith('filter.') || ['page', 'sort_by', 'section_id', 'sections', 'sx_collection', ...cfg.queryParams].includes(key)) url.searchParams.delete(key);
    }
    url.searchParams.set(cfg.queryParams?.[0] || 'q', query);
    if (collectionUrl) url.searchParams.set('sx_collection', collectionUrl);
    url.hash = '';
    return url;
  }

  function chooseCollectionResults(query, collectionUrl) {
    resultsRefinementState.search?.controller.abort();
    const request = beginResultsSearch(query);
    showResultsSearchBusy(q1('[data-semantix-head]'), request);
    resultsRefinementState.focus = true;
    LAST_Q = '';
    const url = collectionResultsUrl(query, collectionUrl);
    if (url.href !== location.href) history.pushState(history.state, '', url.href);
    run();
  }

  function syncCollectionResultsRoute() {
    if (!collectionDiscoveryEnabled()) return;
    const route = (getQuery() || '') + '\n' + (new URL(location.href).searchParams.get('sx_collection') || '');
    if (route === lastCollectionRoute) return;
    if (lastCollectionRoute != null) {
      LAST_Q = '';
      const pending = resultsRefinementState.search;
      if (pending?.started || pending?.query !== getQuery()) pending?.controller.abort();
      resultsRefinementState.active?.controller?.abort();
    }
    lastCollectionRoute = route;
  }

  function collectionPrice(node) {
    if (!node) return null;
    const copy = node.cloneNode(true);
    copy.querySelectorAll('.visually-hidden,script,style').forEach(child => child.remove());
    const value = copy.textContent.match(/\d[\d,]*(?:\.\d{1,2})?/);
    return value ? Number(value[0].replace(/,/g, '')) : null;
  }

  function collectionProductsFromDocument(doc, context) {
    const main = doc.querySelector('main,#main') || doc;
    const grid = main.querySelector(asList(cfg.selectors?.resultsGrid).join(',') || '.product-list__inner');
    if (!grid) {
      if (main.querySelector('.collection--empty,.empty-state,[data-empty-collection]')) return [];
      throw new Error('Collection product grid unavailable');
    }
    const selector = asList(cfg.selectors?.productCard).join(',') || 'product-item';
    const products = [], seen = new Set();
    for (const card of grid.querySelectorAll(selector)) {
      const link = card.querySelector('a[href*="/products/"]');
      if (!link) continue;
      const url = new URL(link.getAttribute('href'), location.origin);
      if (url.origin !== location.origin || !url.pathname.includes('/products/')) continue;
      const id = card.getAttribute('data-infinator-id') || card.getAttribute('data-product-id') ||
        card.querySelector('[data-product-id]')?.getAttribute('data-product-id') || productHandle(url.href);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const metadata = resultsRefinementState.catalog?.[id] || {};
      const title = card.querySelector('.product-item-meta__title,[data-product-title]')?.textContent.trim() || link.textContent.trim();
      const image = card.querySelector('img');
      const price = collectionPrice(card.querySelector('.price--highlight,.price:not(.price--compare)'));
      const regularPrice = collectionPrice(card.querySelector('.price--compare'));
      const section = card.closest('.shopify-section');
      const product = { id, name: title, title, url: url.href,
        image: image ? new URL(image.getAttribute('src') || image.getAttribute('data-src'), location.origin).href : '',
        price, regularPrice, tags: metadata.tags || [], categories: metadata.categories || [],
        collections: [...new Set([...(metadata.collections || []), context.label])],
        stockStatus: /אזל מהמלאי|out of stock|sold out/i.test(card.textContent) ? 'outofstock' : 'instock' };
      // Reuse the store's exact card, with its prices, offers, quick-buy controls and swatches.
      storeCards.set(String(id), card);
      products.push(product);
    }
    return products;
  }

  async function readCollectionResultsPage(context, pageUrl, signal) {
    const url = new URL(pageUrl, location.origin);
    if (url.origin !== location.origin || url.pathname !== context.url) throw new Error('Invalid collection page');
    const response = await fetch(url.pathname + url.search, { credentials: 'same-origin', signal });
    if (!response.ok) throw new Error('Collection HTTP ' + response.status);
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    const products = collectionProductsFromDocument(doc, context);
    let nextUrl = null;
    const page = Number(url.searchParams.get('page')) || 1;
    const candidates = [...doc.querySelectorAll('link[rel="next"],a[rel="next"],page-pagination a[href]')];
    for (const link of candidates) {
      const next = new URL(link.getAttribute('href'), url);
      const number = Number(next.searchParams.get('page'));
      if (next.origin !== location.origin || next.pathname !== context.url || number <= page || !Number.isInteger(number)) continue;
      if (!nextUrl || number < Number(new URL(nextUrl, location.origin).searchParams.get('page'))) nextUrl = next.pathname + next.search;
    }
    return { products, collectionContext: context,
      pagination: { hasMore: !!nextUrl, collectionContext: context, collectionNextUrl: nextUrl },
      metadata: { mode: 'collection-results', llmUsed: false, llmCalls: 0 } };
  }

  function nextLocalResultPage(pagination) {
    if (collectionDiscoveryEnabled() && pagination?.browseSources) return pagination.browseSources[0]?.nextUrl || null;
    if (collectionDiscoveryEnabled() && pagination?.collectionContext) return pagination.hasMore === false ? null : pagination.collectionNextUrl || null;
    return nextPage(pagination);
  }

  async function readLocalResultPage(pagination, path, signal) {
    if (collectionDiscoveryEnabled() && pagination?.browseSources) {
      const [source, ...remaining] = pagination.browseSources;
      if (!source || source.nextUrl !== path) throw new Error('Invalid browse page');
      const page = await readCollectionResultsPage(source, path, signal);
      if (page.pagination.collectionNextUrl) remaining.push({ ...source, nextUrl: page.pagination.collectionNextUrl });
      return { products: page.products, pagination: { hasMore: remaining.length > 0, browseSources: remaining } };
    }
    if (collectionDiscoveryEnabled() && pagination?.collectionContext) return readCollectionResultsPage(pagination.collectionContext, path, signal);
    const response = await fetch(S.apiBase + path, { headers: headers(), signal });
    if (!response.ok) throw new Error('Pagination HTTP ' + response.status);
    return response.json();
  }

  function interleaveCollectionProducts(pages) {
    const products = [], seen = new Set();
    for (let index = 0; index < Math.max(0, ...pages.map(page => page.products.length)); index++) {
      for (const page of pages) {
        const product = page.products[index];
        if (!product || seen.has(productKey(product))) continue;
        seen.add(productKey(product)); products.push(product);
      }
    }
    return products;
  }

  async function broadCollectionProductResults(query, suggestions, signal) {
    // Product cards are the default response; collection suggestions only refine that response.
    const contexts = [...new Map(suggestions.map(item => [item.url, { label: item.label, url: item.url }])).values()];
    if (!contexts.length) return { products: [], collectionBrowse: { query }, pagination: { hasMore: false }, metadata: { llmUsed: false, llmCalls: 0 } };
    const first = contexts.slice(0, 3);
    const settled = await Promise.allSettled(first.map(context => readCollectionResultsPage(context, context.url, signal)));
    if (signal?.aborted) throw new DOMException('Search cancelled', 'AbortError');
    const pages = [], browseSources = contexts.slice(first.length).map(context => ({ ...context, nextUrl: context.url }));
    settled.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        pages.push(result.value);
        const nextUrl = result.value.pagination.collectionNextUrl;
        if (nextUrl) browseSources.push({ ...first[index], nextUrl });
      } else browseSources.push({ ...first[index], nextUrl: first[index].url });
    });
    if (!pages.length) throw settled[0].reason;
    // Empty first collections must not hide products belonging to another matched collection.
    while (!pages.some(page => page.products.length) && browseSources.length) {
      const source = browseSources.shift();
      const page = await readCollectionResultsPage(source, source.nextUrl, signal);
      pages.push(page);
      if (page.pagination.collectionNextUrl) browseSources.push({ ...source, nextUrl: page.pagination.collectionNextUrl });
    }
    return { products: interleaveCollectionProducts(pages), collectionBrowse: { query },
      pagination: { hasMore: browseSources.length > 0, browseSources },
      metadata: { mode: 'collection-browse-products', llmUsed: false, llmCalls: 0 } };
  }

  async function collectionDiscoveryResponse(query, { includeSelection = false, signal } = {}) {
    if (!isCollectionDiscoveryQuery(query)) return null;
    const catalog = await loadDiscoveryCatalog();
    discoveryIndex ||= buildDiscoveryIndex(catalog);
    const selected = includeSelection ? selectedCollectionContext() : null;
    if (selected) return readCollectionResultsPage(selected, selected.url, signal);
    const collectionSuggestions = rankCollectionDiscovery(query, discoveryIndex, realCollectionLinks());
    if (includeSelection || cfg.autocomplete?.productsOnly === true) {
      const exact = realCollectionLinks().get(discoveryIntentKey(query));
      if (exact && !discoveryAliases().has(discoveryIntentKey(query))) return readCollectionResultsPage(exact, exact.url, signal);
      return broadCollectionProductResults(query, collectionSuggestions, signal);
    }
    return { products: [], collectionSuggestions, pagination: { hasMore: false, totalAvailable: 0 },
      metadata: { mode: 'collection-suggestions', llmUsed: false, llmCalls: 0 } };
  }

  async function ensureSearchProducts(data, query, signal, autocomplete = false, modelAttempted = false) {
    if (!collectionDiscoveryEnabled() || (autocomplete && cfg.autocomplete?.productsOnly !== true)) return data;
    const rows = Array.isArray(data) ? data : [...(data?.products || []), ...(autocomplete ? data?.suggestions || [] : [])];
    const productRows = rows.filter(row => isAutocompleteProductRow(row, row?.url || row?.link));
    const unverifiedSuggestions = autocomplete && productRows.length && productRows.every(row => row.matchQuality === 'alternative');
    if (productRows.length && !unverifiedSuggestions) {
      if (data?.metadata?.closestFallback || productRows.some(row => row.matchQuality === 'alternative')) {
        const response = Array.isArray(data) ? { products: productRows } : data;
        return { ...response, searchFallback: { kind: data?.metadata?.rankedByModel ? 'model' : 'related',
          message: data?.message || 'לא נמצאה התאמה מדויקת. הנה מוצרים חלופיים מתוך הקטלוג' } };
      }
      return data;
    }
    // An empty autocomplete or native collection must reach full search (and its LLM) before catalog suggestions.
    if (!modelAttempted && (autocomplete || /^collection-/.test(data?.metadata?.mode || ''))) {
      try {
        const response = await fetch(S.apiBase + S.endpoints.search, {
          method: 'POST', headers: headers(), body: JSON.stringify({ query, modern: true, limit: Number(cfg.autocomplete?.limit) || 12 }), signal
        });
        if (response.ok) return ensureSearchProducts(await response.json(), query, signal, false, true);
      } catch (error) { if (signal?.aborted || error?.name === 'AbortError') throw error; }
    }
    if (signal?.aborted) throw new DOMException('Search cancelled', 'AbortError');
    let related = [], defaults = [];
    try {
      const catalog = await loadDiscoveryCatalog();
      discoveryIndex ||= buildDiscoveryIndex(catalog);
      const links = realCollectionLinks();
      related = rankCollectionDiscovery(query, discoveryIndex, links);
      defaults = rankCollectionDiscovery('כלי בית', discoveryIndex, links);
    } catch (error) { if (signal?.aborted) throw error; }
    // /collections/all is Shopify's native catalog route, including when the theme has no navigation links.
    const candidates = [...new Map([...related, ...defaults, { label: 'מוצרים מהקטלוג', url: '/collections/all' }].map(item => [item.url, item])).values()];
    for (const context of candidates) {
      let path = context.url;
      const visited = new Set();
      try {
        while (path && !visited.has(path)) {
          visited.add(path);
          const page = await readCollectionResultsPage(context, path, signal);
          const products = page.products.filter(p => p.stockStatus !== 'outofstock' && !p.hidden && isAutocompleteProductRow(p, p.url));
          if (products.length) return { ...page, products, total: products.length,
            collectionContext: undefined, collectionBrowse: { query },
            searchFallback: { kind: related.some(item => item.url === context.url) ? 'related' : 'catalog',
              message: related.some(item => item.url === context.url) ? 'לא נמצאה התאמה מדויקת. הנה מוצרים קרובים לחיפוש' : 'לא נמצאה התאמה מדויקת. הנה מוצרים נוספים מהקטלוג' },
            metadata: { ...page.metadata, mode: 'search-fallback', originalQuery: query, llmUsed: false, llmCalls: 0 } };
          path = page.pagination?.collectionNextUrl;
        }
      } catch (error) { if (signal?.aborted || error?.name === 'AbortError') throw error; }
    }
    return data;
  }

  function showSearchFallback(head, fallback) {
    head.querySelector('[data-sx-search-fallback]')?.remove();
    if (!fallback?.message) return;
    const message = document.createElement('p');
    message.setAttribute('data-sx-search-fallback', '');
    message.setAttribute('role', 'status');
    message.textContent = fallback.message;
    message.style.cssText = 'text-align:center;margin:16px auto;direction:rtl';
    head.appendChild(message);
  }

  function waitForCollectionDiscovery(query, signal) {
    if (!isCollectionDiscoveryQuery(query)) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      const abort = () => reject(new DOMException('Search cancelled', 'AbortError'));
      if (signal.aborted) { abort(); return; }
      signal.addEventListener('abort', abort, { once: true });
      collectionDiscoveryResponse(query, { includeSelection: true, signal }).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    });
  }

  function collectionSuggestionNodes(suggestions, autocomplete = false, query = getQuery() || '') {
    const wrap = document.createElement('div');
    wrap.setAttribute('data-sx-collection-options', '');
    const title = document.createElement('p');
    title.textContent = suggestions.length ? 'בחרו קולקציה להצגת המוצרים כאן' : 'לא נמצאה קולקציה מתאימה. נסו למקד את החיפוש.';
    wrap.appendChild(title);
    for (const suggestion of suggestions) {
      const link = document.createElement('a');
      link.href = collectionResultsUrl(query, suggestion.url).href;
      link.setAttribute('data-sx-collection-url', suggestion.url);
      link.setAttribute('aria-label', suggestion.label + ' — להצגת המוצרים בתוצאות החיפוש');
      link.setAttribute('data-sx-collection', '');
      link.setAttribute('data-sx-opt', '1');
      if (autocomplete) link.setAttribute('role', 'option');
      const label = document.createElement('span'); label.textContent = suggestion.label;
      const count = document.createElement('small'); count.textContent = 'להצגת המוצרים';
      link.addEventListener('click', event => {
        if (!onResultsPath() || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const panel = link.closest('[data-semantix-ac]'); if (panel) panel.hidden = true;
        chooseCollectionResults(query, suggestion.url);
      });
      link.append(label, count); wrap.appendChild(link);
    }
    return wrap;
  }

  function showCollectionDiscovery(head, grid, suggestions) {
    addStorefrontDiscoveryStyles();
    grid.replaceChildren();
    qa('[data-semantix-load-more]').forEach(node => node.remove());
    head.querySelector('[data-sx-refinements]')?.setAttribute('hidden', '');
    head.querySelector('[data-sx-results-controls]').appendChild(collectionSuggestionNodes(suggestions));
    const count = head.querySelector('[data-semantix-count]');
    if (count) count.textContent = '';
  }

  function showSelectedCollectionContext(head, context, query) {
    localResultState(head).collectionContext = context;
    head.querySelectorAll('[data-sx-collection-options],[data-sx-collection-context]').forEach(node => node.remove());
    if (resultsRefinementsEnabled()) {
      // The result pool already supplies collection and tag chips. Keep one menu,
      // whose clicks filter these products locally rather than starting another browse.
      if (context.url && new URL(location.href).searchParams.has('sx_collection')) {
        const summary = document.createElement('p');
        summary.setAttribute('data-sx-collection-context', '');
        const label = document.createElement('span'); label.textContent = 'מוצרים מתוך ״' + context.label + '״';
        const reset = document.createElement('button'); reset.type = 'button';
        reset.setAttribute('data-sx-collection-reset', ''); reset.textContent = 'חזרה לכל תוצאות החיפוש';
        reset.addEventListener('click', () => chooseCollectionResults(query, null));
        summary.append(label, reset);
        head.querySelector('[data-sx-results-controls]').insertBefore(summary, head.querySelector('[data-sx-refinements]'));
      }
      paintResultRefinements(head, localResultState(head).products, query);
      return;
    }
    const suggestions = rankCollectionDiscovery(query, discoveryIndex || [], realCollectionLinks());
    if (context.url && !suggestions.some(item => item.url === context.url)) suggestions.unshift(context);
    const options = collectionSuggestionNodes(suggestions, false, query);
    options.classList.add('sx-collection-compact');
    options.querySelector('p').textContent = context.browse ? 'מיקוד התוצאות לפי קולקציה' : 'מוצרים מתוך ״' + context.label + '״';
    for (const link of options.querySelectorAll('[data-sx-collection]')) link.setAttribute('aria-current', link.getAttribute('data-sx-collection-url') === context.url ? 'true' : 'false');
    const reset = document.createElement('button'); reset.type = 'button';
    reset.setAttribute('data-sx-collection-reset', ''); reset.textContent = 'כל התוצאות';
    if (context.browse) reset.setAttribute('aria-current', 'true');
    reset.addEventListener('click', () => chooseCollectionResults(query, null));
    options.appendChild(reset);
    const switches = document.createElement('div'); switches.className = 'sx-collection-switches';
    for (const node of [...options.children]) if (node.tagName !== 'P') switches.appendChild(node);
    options.appendChild(switches);
    head.querySelector('[data-sx-results-controls]').insertBefore(options, head.querySelector('[data-sx-refinements]'));
    paintResultRefinements(head, localResultState(head).products, query);
  }

  function autocompleteOfferLabels(product, nativeCard = null) {
    const labels = new Set();
    for (const badge of product.badges || []) {
      const text = String(typeof badge === 'string' ? badge : badge?.text || badge?.label || '').trim();
      if (text && text.length <= 70) labels.add(text);
    }
    nativeCard?.querySelectorAll('.product-item__label-list .label,[data-product-badge],.product-badge').forEach(node => {
      const text = node.textContent.trim();
      if (text && text.length <= 70) labels.add(text);
    });
    const price = product.price, regular = product.regularPrice;
    const verifiedDiscount = price != null && price !== '' && regular != null && regular !== '' &&
      Number.isFinite(Number(price)) && Number.isFinite(Number(regular)) && Number(price) >= 0 && Number(regular) > Number(price);
    if (verifiedDiscount && ![...labels].some(text => /%|הנחה|OFF/i.test(text))) {
      const percent = Math.floor((1 - Number(price) / Number(regular)) * 100 + 1e-6);
      if (percent > 0) labels.add(percent + '% הנחה');
    }
    return [...labels].slice(0, 4);
  }

  function isAutocompleteProductRow(row, url) {
    if (!row || typeof row !== 'object' || !url || ['queries', 'filter-match', 'collection', 'collections', 'category', 'categories'].includes(row.source)) return false;
    try {
      const path = new URL(url, location.href).pathname;
      if (detectPlatform() === 'shopify') return /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:collections\/[^/]+\/)?products\/[^/]+\/?$/i.test(path);
      return row.source === 'products' || row.id != null || row.product_id != null;
    } catch { return false; }
  }

  function paintAutocompleteOffers(row, product) {
    row.querySelector('[data-sx-ac-offers]')?.remove();
    const labels = autocompleteOfferLabels(product, storeCards.get(String(product.id)));
    if (!labels.length) return;
    const badges = document.createElement('span'); badges.setAttribute('data-sx-ac-offers', '');
    for (const text of labels) { const badge = document.createElement('span'); badge.textContent = text; badges.appendChild(badge); }
    const name = row.querySelector('.sx-ac-name');
    if (name) name.insertAdjacentElement('afterend', badges); else row.appendChild(badges);
  }

  function hydrateAutocompleteOffers(panel, products, query) {
    if (!collectionDiscoveryEnabled() || !products.length) return;
    const key = products.map(product => String(product.id)).sort().join(',');
    let job = autocompleteBadgeJobs.get(key);
    if (!job) {
      job = loadStoreCards(null, products).finally(() => autocompleteBadgeJobs.delete(key));
      autocompleteBadgeJobs.set(key, job);
    }
    job.then(() => {
      if (!panel.isConnected || panel.hidden || panel.getAttribute('data-sx-query') !== query) return;
      for (const product of products) {
        const option = [...panel.querySelectorAll('[data-sx-product]')].find(node => node.getAttribute('data-sx-product') === String(product.id));
        if (option) paintAutocompleteOffers(option.closest('li') || option, product);
      }
    }).catch(() => {});
  }

  function addStorefrontDiscoveryStyles() {
    if (!collectionDiscoveryEnabled() || document.getElementById('sx-collection-discovery-style')) return;
    const style = document.createElement('style'); style.id = 'sx-collection-discovery-style';
    style.textContent = `
      [data-sx-collection-options]{max-width:760px;margin:16px auto;direction:rtl;text-align:start}
      [data-sx-collection-options]>p{font-size:15px;margin:0 0 12px}
      [data-sx-collection-context]{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px;margin:16px 0;font-size:14px}
      [data-sx-collection]{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 16px;margin:8px 0;border:1px solid #ddd;border-radius:6px;color:inherit;background:#fff;text-decoration:none;font:inherit}
      [data-sx-collection]:hover,[data-sx-collection].sx-active{background:#f5f3f0;border-color:#222}
      [data-sx-collection] small{opacity:.65;font-size:12px;white-space:nowrap}
      [data-sx-collection-options].sx-collection-compact{display:block}
      .sx-collection-compact>p{width:100%;text-align:center}
      .sx-collection-switches{display:flex;gap:8px;overflow-x:auto;max-width:100%;padding:4px 0;scrollbar-width:thin}
      .sx-collection-switches>*{flex:none;white-space:nowrap}
      .sx-collection-compact [data-sx-collection], [data-sx-collection-reset]{margin:0;padding:8px 14px;border:1px solid #ccc;border-radius:999px;background:#fff;color:inherit;font:inherit;font-size:14px;cursor:pointer}
      .sx-collection-compact [data-sx-collection] small{display:none}
      .sx-collection-compact [data-sx-collection][aria-current="true"]{background:#222;color:#fff;border-color:#222}
      [data-sx-ac-offers]{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px;font-size:11px;line-height:1.5}
      [data-sx-ac-offers]>span{display:inline-block;padding:2px 7px;background:#222;color:#fff;border-radius:3px}
      [data-semantix-ac] .sx-ac-copy{flex:1;min-width:0}
    `;
    document.head.appendChild(style);
    window.addEventListener('resize', () => {
      const head = q1('[data-semantix-head]');
      if (head?._sxLocalResults?.collectionContext) paintResultRefinements(head, head._sxLocalResults.products, getQuery());
    });
    loadDiscoveryCatalog().then(catalog => { discoveryIndex ||= buildDiscoveryIndex(catalog); }).catch(() => {});
  }
}

export const DISCOVERY_RUNTIME = storefrontDiscoveryRuntime.toString().replace(/^function storefrontDiscoveryRuntime\(\) \{\n|\n\}$/g, '');

export function patchStorefrontDiscovery(source) {
  if (source.includes('// Semantix model-assisted fallback v7')) return source;
  const nonemptyInstalled = source.includes('// Semantix nonempty product search v6');
  const productsInstalled = nonemptyInstalled || source.includes('// Semantix product-only autocomplete v5');
  const unifiedInstalled = productsInstalled || source.includes('// Semantix unified result refinements v4');
  const broadInstalled = unifiedInstalled || source.includes('// Semantix automatic broad product results v3');
  const inlineInstalled = broadInstalled || source.includes('// Semantix inline collection results v2');
  const installed = inlineInstalled || source.includes('// Semantix collection discovery and autocomplete badges v1');
  if (installed) {
    const marker = source.indexOf(nonemptyInstalled ? '// Semantix nonempty product search v6' : productsInstalled ? '// Semantix product-only autocomplete v5' : unifiedInstalled ? '// Semantix unified result refinements v4' : broadInstalled ? '// Semantix automatic broad product results v3' : inlineInstalled ? '// Semantix inline collection results v2' : '// Semantix collection discovery and autocomplete badges v1');
    const from = source.lastIndexOf('\n', marker) + 1, to = source.indexOf('  function resultsRefinementsEnabled()', marker);
    if (to <= from) throw new Error('Cannot locate existing collection runtime');
    source = source.slice(0, from) + DISCOVERY_RUNTIME + '\n\n' + source.slice(to);
  }
  if (!source.includes('  function resultsRefinementsEnabled()')) return source;
  if (!installed) {
  source = source.replace('  function resultsRefinementsEnabled()', DISCOVERY_RUNTIME + '\n\n  function resultsRefinementsEnabled()');
  source = source.replace('  async function fetchResultsSearch(payload, request) {', '  async function fetchResultsSearch(payload, request) {\n    const discovery = await waitForCollectionDiscovery(payload.query, request.controller.signal);\n    if (discovery) return discovery;');
  source = source.replace('      const products = Array.isArray(data?.products) ? data.products : [];\n      LAST_SEARCH_RESULTS', '      const products = Array.isArray(data?.products) ? data.products : [];\n      LAST_SEARCH_RESULTS');
  const start = source.indexOf('  async function runMainTakeover(q, found) {');
  const end = source.indexOf('\n  /* ------------------------', start);
  let main = source.slice(start, end);
  main = main.replace('      const products = Array.isArray(data?.products)', '      if (Array.isArray(data?.collectionSuggestions)) {\n        showCollectionDiscovery(head, grid, data.collectionSuggestions);\n        ok = true; return true;\n      }\n      const products = Array.isArray(data?.products)');
  source = source.slice(0, start) + main + source.slice(end);
  source = source.replace('    const ac = { ...DEFAULTS.autocomplete, ...(cfg.autocomplete || {}) };', '    const ac = { ...DEFAULTS.autocomplete, ...(cfg.autocomplete || {}) };\n    addStorefrontDiscoveryStyles();');
  source = source.replace('regularPrice: r.regularPrice ?? r.regular_price ?? r.compareAtPrice ?? r.compare_at_price ?? null });', 'regularPrice: r.regularPrice ?? r.regular_price ?? r.compareAtPrice ?? r.compare_at_price ?? null, badges: Array.isArray(r.badges) ? r.badges : [] });');
  source = source.replace('      return row;\n    }\n\n    function render(input, q, data)', '      if (collectionDiscoveryEnabled()) paintAutocompleteOffers(row, prod);\n      return row;\n    }\n\n    function render(input, q, data)');
  source = source.replace('      const p = ensurePanel(input);\n      const { products, queries }', '      const p = ensurePanel(input);\n      if (Array.isArray(data?.collectionSuggestions)) {\n        p.replaceChildren(collectionSuggestionNodes(data.collectionSuggestions, true));\n        p.hidden = false; p.setAttribute("data-sx-query", q); shownFor = q; active = -1; place(); return;\n      }\n      const { products, queries }');
  source = source.replace('name.textContent = prod.name; a.appendChild(name);', 'name.textContent = prod.name; if (collectionDiscoveryEnabled()) { const copy = document.createElement("span"); copy.className = "sx-ac-copy"; copy.appendChild(name); a.appendChild(copy); } else a.appendChild(name);');
  source = source.replace('          kids.push(a);\n        }\n      } else {', '          if (collectionDiscoveryEnabled()) paintAutocompleteOffers(a, prod);\n          kids.push(a);\n        }\n      } else {');
  source = source.replace('      shownFor = q;\n      active = -1;', '      shownFor = q;\n      if (collectionDiscoveryEnabled()) hydrateAutocompleteOffers(p, products, q);\n      active = -1;');
  source = source.replace('      field = input;\n      if (cache.has(q))', '      field = input;\n      if (isCollectionDiscoveryQuery(q)) {\n        try { ctrl?.abort(); } catch {}\n        const pending = ensurePanel(input); pending.replaceChildren(note("מחפש קולקציות…")); pending.hidden = false; place();\n        try { const discovery = await collectionDiscoveryResponse(q); if (mine === seq) render(input, q, discovery); }\n        catch { if (mine === seq) { pending.replaceChildren(note("לא ניתן לטעון את הקולקציות כרגע. נסו שוב.")); pending.hidden = false; place(); } }\n        return;\n      }\n      if (cache.has(q))');
  }
  if (!inlineInstalled) {
  source = source.replace('  async function run() {', '  async function run() {\n    syncCollectionResultsRoute();');
  source = source.replace('["page", "sort_by", "section_id", "sections", ...cfg.queryParams]', '["page", "sort_by", "section_id", "sections", "sx_collection", ...cfg.queryParams]');
  source = source.replace('collectionSuggestionNodes(data.collectionSuggestions, true)', 'collectionSuggestionNodes(data.collectionSuggestions, true, q)');
  const poolStart = source.indexOf('  function setupLocalResultPool(head, grid, pagination) {');
  const poolEnd = source.indexOf('\n  function resultsSearchUrl(', poolStart);
  let pool = source.slice(poolStart, poolEnd);
  pool = pool.replaceAll('nextPage(', 'nextLocalResultPage(');
  pool = pool.replace("          const response = await fetch(S.apiBase + path, { headers: headers(), signal: state.controller.signal });\n          if (!response.ok) throw new Error('Pagination HTTP ' + response.status);\n          const data = await response.json();", '          const data = await readLocalResultPage(state.pagination, path, state.controller.signal);');
  source = source.slice(0, poolStart) + pool + source.slice(poolEnd);
  const paintStart = source.indexOf('  function paintResultRefinements(head, products, query) {');
  const paintEnd = source.indexOf('\n  function updateResultRefinements(', paintStart);
  let paint = source.slice(paintStart, paintEnd);
  paint = paint.replace('    const state = localResultState(head);', '    const state = localResultState(head);\n    const optionLimit = state.collectionContext && window.matchMedia?.("(max-width:600px)")?.matches ? 4 : 10;');
  paint = paint.replaceAll('index >= 10', 'index >= optionLimit').replaceAll('options.length > 10', 'options.length > optionLimit').replaceAll('options.length - 10', 'options.length - optionLimit');
  source = source.slice(0, paintStart) + paint + source.slice(paintEnd);
  const mainStart = source.indexOf('  async function runMainTakeover(q, found) {');
  const mainEnd = source.indexOf('\n  /* ------------------------', mainStart);
  let main = source.slice(mainStart, mainEnd);
  main = main.replace('      updateResultRefinements(head, products, q);', '      updateResultRefinements(head, products, q);\n      if (data?.collectionContext) showSelectedCollectionContext(head, data.collectionContext, q);');
  source = source.slice(0, mainStart) + main + source.slice(mainEnd);
  }
  if (!broadInstalled) {
    source = source.replace('      if (data?.collectionContext) showSelectedCollectionContext(head, data.collectionContext, q);', '      if (data?.collectionContext) showSelectedCollectionContext(head, data.collectionContext, q);\n      if (data?.collectionBrowse) showSelectedCollectionContext(head, { label: q, url: null, browse: true }, q);');
    source = source.replace('          path = more.length ? nextLocalResultPage(state.pagination) : null;', '          path = more.length || state.pagination?.browseSources ? nextLocalResultPage(state.pagination) : null;');
  }
  const previousAutocomplete = `      if (isCollectionDiscoveryQuery(q)) {
        try { ctrl?.abort(); } catch {}
        const pending = ensurePanel(input); pending.replaceChildren(note("מחפש קולקציות…")); pending.hidden = false; place();
        try { const discovery = await collectionDiscoveryResponse(q); if (mine === seq) render(input, q, discovery); }
        catch { if (mine === seq) { pending.replaceChildren(note("לא ניתן לטעון את הקולקציות כרגע. נסו שוב.")); pending.hidden = false; place(); } }
        return;
      }`;
  const productAutocomplete = `      if (isCollectionDiscoveryQuery(q)) {
        try { ctrl?.abort(); } catch {}
        ctrl = window.AbortController ? new AbortController() : null;
        const pending = ensurePanel(input); pending.replaceChildren(note(ac.productsOnly ? "מחפש מוצרים…" : "מחפש קולקציות…")); pending.hidden = false; place();
        try {
          const discovery = await collectionDiscoveryResponse(q, { signal: ctrl?.signal });
          if (mine === seq && input.value.trim() === q) render(input, q, discovery);
        } catch (error) {
          if (error?.name === "AbortError" || mine !== seq || input.value.trim() !== q) return;
          pending.replaceChildren(note(ac.productsOnly ? "לא ניתן לטעון את המוצרים כרגע. נסו שוב." : "לא ניתן לטעון את הקולקציות כרגע. נסו שוב.")); pending.hidden = false; place();
        }
        return;
      }`;
  source = source.replace(previousAutocomplete, productAutocomplete);
  source = source.replace('        const isQuery = isString || !url || r.source === "queries" || r.source === "filter-match" || (!r.image && r.price == null);', '        if (ac.productsOnly === true && !isAutocompleteProductRow(r, url)) continue;\n        const isQuery = ac.productsOnly !== true && (isString || !url || r.source === "queries" || r.source === "filter-match" || (!r.image && r.price == null));');
  const renderStart = source.indexOf('    function render(input, q, data) {');
  const renderEnd = source.indexOf('\n    async function suggest(input, q)', renderStart);
  if (renderStart >= 0 && renderEnd > renderStart) {
    const render = source.slice(renderStart, renderEnd).replace('if (Array.isArray(data?.collectionSuggestions))', 'if (ac.productsOnly !== true && Array.isArray(data?.collectionSuggestions))');
    source = source.slice(0, renderStart) + render + source.slice(renderEnd);
  }
  if (!nonemptyInstalled) {
  // Cover both direct page loads and same-page submissions before any rendering/cache write.
  const fetchStart = source.indexOf('  async function fetchResultsSearch(payload, request) {');
  const fetchEnd = source.indexOf('  function submitResultsSearch(', fetchStart);
  let fetchBlock = source.slice(fetchStart, fetchEnd);
  fetchBlock = fetchBlock.replace('if (discovery) return discovery;', 'if (discovery) return ensureSearchProducts(discovery, payload.query, request.controller.signal);');
  fetchBlock = fetchBlock.replace('return response.json();', 'return ensureSearchProducts(await response.json(), payload.query, request.controller.signal);');
  source = source.slice(0, fetchStart) + fetchBlock + source.slice(fetchEnd);
  source = source.replace('      updateResultRefinements(head, products, q);', '      showSearchFallback(head, data?.searchFallback);\n      updateResultRefinements(head, products, q);');
  source = source.replace('      const kids = [];\n      const title = text =>', '      const kids = [];\n      if (data?.searchFallback?.message) kids.push(note(data.searchFallback.message));\n      const title = text =>');
  source = source.replace('const discovery = await collectionDiscoveryResponse(q, { signal: ctrl?.signal });', 'const discovery = await ensureSearchProducts(await collectionDiscoveryResponse(q, { signal: ctrl?.signal }), q, ctrl?.signal, true);');
  const suggestStart = source.indexOf('    async function suggest(input, q) {');
  const suggestEnd = source.indexOf('    function onType(', suggestStart);
  let suggest = source.slice(suggestStart, suggestEnd);
  suggest = suggest.replace('const data = await r.json();', 'const data = await ensureSearchProducts(await r.json(), q, ctrl?.signal, true);');
  suggest = suggest.replace('if (mine === seq) render(input, q, data);', 'if (mine === seq && input.value.trim() === q) render(input, q, data);');
  source = source.slice(0, suggestStart) + suggest + source.slice(suggestEnd);
  }
  return source;
}
