// Included inside the engine closure, so search, history and attribution use its normal pipeline.
export function resultsRefinementsRuntime() {
  // Semantix results search feedback v3
  // Semantix local refinements v2
  const resultsRefinementState = { focus: false, catalog: null, loading: null, active: null, search: null };

  function resultsRefinementsEnabled() {
    return cfg.replace?.refinements?.enabled === true && mainScopeEnabled();
  }

  function refinementLabel(value) {
    const text = String(typeof value === "string" ? value : value?.title || value?.name || "").trim().replace(/\s+/g, " ");
    // Shopify operational tags, campaign codes and catch-all collections are not shopper filters.
    if (text.length < 2 || text.length > 70 || !/[\u0590-\u05ff]/.test(text) ||
        /[_<>:{}]|https?:|\d{3,}|%|הנחה|מבצע|מועדון|מעקב|לא למחוק|כל המוצרים|לפי חומר|עוברים דירה|מתנות עד|יום העצמאות/i.test(text)) return "";
    return text;
  }

  function refinementKey(value) {
    return String(value).normalize("NFKC").replace(/[״׳"']/g, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("he");
  }

  function resultRefinementOptions(products, query, catalog) {
    const options = new Map(), current = refinementKey(query);
    for (const product of products) {
      const id = String(product?.id || "").split(":").pop();
      const fallback = catalog?.[id] || {};
      const seen = new Set();
      for (const kind of ["collections", "categories", "tags"]) {
        const values = Array.isArray(product?.[kind]) && product[kind].length ? product[kind] : fallback[kind];
        for (const value of Array.isArray(values) ? values : []) {
          const label = refinementLabel(value), key = refinementKey(label);
          if (!label || key === current || seen.has(key)) continue;
          seen.add(key);
          const entry = options.get(key) || { label, kind, count: 0 };
          entry.count++;
          options.set(key, entry);
        }
      }
    }
    // More specific collections first; frequency breaks ties. Never invent options from product names.
    return [...options.values()].sort((a, b) => {
      const related = x => refinementKey(x.label).includes(current) ? 1 : 0;
      return related(b) - related(a) || b.count - a.count || a.label.localeCompare(b.label, "he");
    });
  }

  function productRefinementKeys(product, catalog) {
    const fallback = catalog?.[String(product?.id || "").split(":").pop()] || {};
    const keys = new Set();
    for (const kind of ["collections", "categories", "tags"]) {
      const values = Array.isArray(product?.[kind]) && product[kind].length ? product[kind] : fallback[kind];
      for (const value of Array.isArray(values) ? values : []) {
        const label = refinementLabel(value);
        if (label) keys.add(refinementKey(label));
      }
    }
    return keys;
  }

  function filterRefinementProducts(products, selected, catalog) {
    if (!selected.size) return products;
    return products.filter(product => {
      const keys = productRefinementKeys(product, catalog);
      return [...selected].every(key => keys.has(key));
    });
  }

  function localResultState(head) {
    return head._sxLocalResults ||= { products: [], selected: new Set(), expanded: false,
      nodes: new Map(), limit: 24, pageSize: 24, grid: null, complete: true,
      pagination: null, started: false, nativeHandles: null, controller: null, error: false };
  }

  function currentLocalResults(head) {
    const state = localResultState(head);
    const byHandle = state.nativeHandles ? new Map(state.products.map(p => [productHandle(p.url || ""), p])) : null;
    const products = state.nativeHandles ? [...state.nativeHandles].map(handle => byHandle.get(handle)).filter(Boolean) : state.products;
    return filterRefinementProducts(products, state.selected, resultsRefinementState.catalog);
  }

  function mergeLocalResultProducts(head, products) {
    const state = localResultState(head), byId = new Map(state.products.map(p => [productKey(p), p]));
    for (const product of products) byId.set(productKey(product), product);
    state.products = [...byId.values()];
    head._sxRefinementProducts = state.products;
  }

  function paintLocalResultPager(head, matches) {
    const state = localResultState(head), grid = state.grid;
    if (!grid) return;
    qa('[data-semantix-load-more]').forEach(node => node.remove());
    if (state.error) {
      const retryWrap = document.createElement('div');
      retryWrap.setAttribute('data-semantix-load-more', '1');
      retryWrap.style.cssText = 'text-align:center;margin:20px';
      const retry = document.createElement('button');
      retry.type = 'button'; retry.textContent = 'טעינת תוצאות נוספות';
      retry.addEventListener('click', () => { state.started = false; setupLocalResultPool(head, grid, state.pagination); });
      retryWrap.appendChild(retry); grid.insertAdjacentElement('afterend', retryWrap);
    }
    if (matches.length <= state.limit || cfg.replace?.loadMore === false) return;
    const wrap = document.createElement("div");
    wrap.setAttribute("data-semantix-load-more", "1");
    wrap.style.cssText = "display:flex;justify-content:center;margin:24px 0;width:100%";
    const button = document.createElement("button");
    button.type = "button";
    button.className = cfg.replace?.loadMoreClass || "";
    button.style.cssText = "padding:12px 28px;border:1px solid currentColor;background:transparent;border-radius:6px;cursor:pointer;font:inherit";
    button.textContent = cfg.replace?.loadMoreText || DEFAULTS.replace.loadMoreText;
    button.addEventListener("click", () => {
      state.limit += state.pageSize;
      renderLocalResultRefinements(head);
    });
    wrap.appendChild(button);
    grid.insertAdjacentElement("afterend", wrap);
  }

  function renderLocalResultRefinements(head, renderCards = true) {
    if (!head.isConnected || getQuery() !== head._sxQuery) return;
    const state = localResultState(head), matches = currentLocalResults(head), grid = state.grid;
    if (grid && renderCards) {
      grid._semantixGuardObserver?.disconnect();
      qa('[data-semantix-replaced]', grid).forEach(node => {
        const key = node.getAttribute('data-sx-result-key');
        if (key) state.nodes.set(key, node);
      });
      const fragment = document.createDocumentFragment();
      window.__semantix_injecting = true;
      try {
        for (const product of matches.slice(0, state.limit)) {
          const key = productKey(product);
          let card = state.nodes.get(key);
          if (!card) {
            const holder = document.createElement("div");
            appendReplacedCards(holder, grid._semantixTemplate || getCardTemplate(null), [product], new Set());
            card = holder.firstElementChild;
            if (card) state.nodes.set(key, card);
          }
          if (card) fragment.appendChild(card);
        }
        grid.replaceChildren(fragment);
        grid._semantixSeen = new Set(matches.slice(0, state.limit).map(productKey));
      } finally { window.__semantix_injecting = false; }
    }
    const count = head.querySelector('[data-semantix-count]');
    if (count) count.textContent = fillText(cfg.replace?.countText || DEFAULTS.replace.countText,
      { n: matches.length.toLocaleString('he-IL') }) + (state.error ? ' · מתוך התוצאות שנטענו' : !state.complete ? ' · טוען את יתר התוצאות…' : '');
    paintLocalResultPager(head, matches);
    paintResultRefinements(head, state.products, head._sxQuery);
  }

  function selectLocalResultRefinement(head, key) {
    const state = localResultState(head);
    if (key == null) state.selected.clear();
    else if (state.selected.has(key)) state.selected.delete(key);
    else state.selected.add(key);
    state.limit = state.pageSize;
    // Purely local: no history change, new query, API call or store-section fetch.
    renderLocalResultRefinements(head);
  }

  function setupLocalResultPool(head, grid, pagination) {
    const state = localResultState(head);
    if (state.started) { renderLocalResultRefinements(head); return; }
    state.started = true;
    if (!state.grid) {
      state.pageSize = Math.max(1, state.products.length || 24);
      state.limit = state.pageSize;
    }
    state.grid = grid;
    state.error = false;
    state.pagination = pagination;
    state.complete = !nextPage(pagination);
    resultsRefinementState.active?.controller?.abort();
    resultsRefinementState.active = state;
    state.controller = new AbortController();
    renderLocalResultRefinements(head, false);
    // Continue the SAME search through its existing pagination cursor in the background.
    // Clicks only read this result pool; they never wait for these pages.
    state.ready = (async () => {
      const seen = new Set();
      let path = nextPage(pagination);
      try {
        while (path && !seen.has(path) && head.isConnected && getQuery() === head._sxQuery) {
          seen.add(path);
          const response = await fetch(S.apiBase + path, { headers: headers(), signal: state.controller.signal });
          if (!response.ok) throw new Error('Pagination HTTP ' + response.status);
          const data = await response.json();
          if (!head.isConnected || getQuery() !== head._sxQuery) return;
          const more = Array.isArray(data?.products) ? data.products : [];
          mergeLocalResultProducts(head, more);
          state.pagination = data?.pagination;
          path = more.length ? nextPage(state.pagination) : null;
          state.complete = !path;
          renderLocalResultRefinements(head, state.selected.size > 0);
        }
      } catch (error) {
        state.error = error.name !== 'AbortError';
        if (error.name !== 'AbortError') console.warn('[Semantix Refinements] Remaining results unavailable:', error.message);
      } finally {
        if (head.isConnected && getQuery() === head._sxQuery) {
          state.complete = !path;
          if (path && !state.controller.signal.aborted) state.error = true;
          renderLocalResultRefinements(head, state.selected.size > 0);
        }
      }
      return state.products;
    })();
  }

  function resultsSearchUrl(query) {
    const url = new URL(location.href);
    for (const key of [...url.searchParams.keys()]) {
      if (key.startsWith("filter.") || ["page", "sort_by", "section_id", "sections", ...cfg.queryParams].includes(key)) url.searchParams.delete(key);
    }
    url.searchParams.set(cfg.queryParams?.[0] || "q", query);
    url.hash = "";
    return url;
  }

  function beginResultsSearch(query) {
    const previous = resultsRefinementState.search;
    if (previous && !previous.done && previous.query === query && !previous.controller.signal.aborted) return previous;
    previous?.controller.abort();
    if (previous) { clearTimeout(previous.deadline); clearTimeout(previous.slowTimer); }
    resultsRefinementState.active?.controller?.abort();
    const request = { query, controller: new AbortController(), done: false, started: false, timedOut: false, head: null };
    resultsRefinementState.search = request;
    const timeout = Math.max(1000, Math.min(60000, Number(cfg.replace?.searchTimeoutMs) || 20000));
    request.deadline = setTimeout(() => { request.timedOut = true; request.controller.abort(); }, timeout);
    request.slowTimer = setTimeout(() => {
      if (resultsRefinementState.search !== request || request.done) return;
      const status = request.head?.querySelector('[data-sx-search-status]');
      if (status) status.textContent = 'עדיין מחפשים את המוצרים המתאימים… אפשר לשנות את החיפוש בינתיים.';
    }, 4000);
    return request;
  }

  function showResultsSearchBusy(head, request) {
    if (!head) return;
    request.head = head;
    head._sxSearchRequest = request;
    head.setAttribute('aria-busy', 'true');
    head.setAttribute('data-sx-search-pending', '');
    const root = takeoverRoot();
    if (root) root.setAttribute('data-sx-search-pending', '');
    const submit = head.querySelector('[data-sx-results-submit]');
    if (submit) { submit.disabled = true; submit.textContent = 'מחפש…'; }
    const chips = head.querySelector('[data-sx-refinements]');
    if (chips) chips.inert = true;
    const status = head.querySelector('[data-sx-search-status]');
    if (status) { status.hidden = false; status.textContent = 'מחפש תוצאות עבור ״' + request.query + '״…'; }
    head.querySelectorAll('[data-sx-results-message]').forEach(node => node.remove());
  }

  function finishResultsSearch(head, query, failed = false) {
    const request = head._sxSearchRequest;
    if (!request || resultsRefinementState.search !== request || getQuery() !== query) return;
    request.done = true;
    clearTimeout(request.deadline); clearTimeout(request.slowTimer);
    head.setAttribute('aria-busy', 'false');
    head.removeAttribute('data-sx-search-pending');
    takeoverRoot()?.removeAttribute('data-sx-search-pending');
    const submit = head.querySelector('[data-sx-results-submit]');
    if (submit) { submit.disabled = false; submit.textContent = 'חיפוש'; }
    const chips = head.querySelector('[data-sx-refinements]');
    if (chips) chips.inert = false;
    const status = head.querySelector('[data-sx-search-status]');
    if (status) {
      const total = localResultState(head).products.length;
      status.textContent = failed ? '' : total ? 'התוצאות עודכנו' : '';
      status.hidden = failed || !total;
    }
  }

  async function fetchResultsSearch(payload, request) {
    const response = await fetch(S.apiBase + S.endpoints.search, {
      method: 'POST', headers: headers(), body: JSON.stringify(payload), signal: request.controller.signal
    });
    if (!response.ok) throw new Error('Search HTTP ' + response.status);
    return response.json();
  }

  function submitResultsSearch(query) {
    query = String(query || "").trim().replace(/\s+/g, " ").slice(0, 300);
    if (!query) return;
    const pending = resultsRefinementState.search;
    if (pending && !pending.done && !pending.controller.signal.aborted && pending.query === query) return;
    const request = beginResultsSearch(query);
    showResultsSearchBusy(q1('[data-semantix-head]'), request);
    resultsRefinementState.focus = true;
    const url = resultsSearchUrl(query);
    // Repeated searches also allow retry after a failed answer.
    if (!RUNNING) LAST_Q = "";
    if (url.href !== location.href) history.pushState(history.state, "", url.href);
    run();
  }

  function mountResultsRefinements(head, query) {
    if (!resultsRefinementsEnabled()) return;
    resultsRefinementState.active?.controller?.abort();
    head._sxQuery = query;
    localResultState(head);
    if (typeof storeFilter !== "undefined") { storeFilter.seq++; storeFilter.on = false; }
    if (!document.getElementById("semantix-results-search-style")) {
      const style = document.createElement("style");
      style.id = "semantix-results-search-style";
      style.textContent = `
        [data-sx-results-controls]{max-width:900px;margin:22px auto 0;direction:rtl;color:inherit}
        [data-sx-results-controls] *{box-sizing:border-box}
        [data-sx-results-controls] [hidden]{display:none!important}
        [data-sx-results-form]{display:flex;gap:8px;max-width:640px;margin:0 auto}
        [data-sx-results-input]{display:block;min-width:0;flex:1;width:100%;height:48px;padding:0 16px;border:1px solid #8b8b8b;border-radius:4px;background:#fff;color:#222;font:inherit;font-size:16px;text-align:start;appearance:none}
        [data-sx-results-submit]{height:48px;min-width:82px;padding:0 20px;border:1px solid #222;border-radius:4px;background:#222;color:#fff;font:inherit;cursor:pointer}
        [data-sx-results-submit]:disabled{opacity:.8;cursor:wait}
        [data-sx-search-status]{display:flex;align-items:center;justify-content:center;gap:8px;margin:12px 0 0;min-height:22px;font-size:14px;color:#444}
        [data-sx-search-pending] [data-sx-search-status]::before{content:'';width:16px;height:16px;flex:none;border:2px solid #ddd;border-top-color:#222;border-radius:50%;animation:sx-search-spin .7s linear infinite}
        [data-sx-search-pending] [data-semantix-grid]{opacity:.35;pointer-events:none}
        [data-sx-search-pending] [data-sx-refinements]{opacity:.45;pointer-events:none}
        @keyframes sx-search-spin{to{transform:rotate(360deg)}}
        @media(prefers-reduced-motion:reduce){[data-sx-search-pending] [data-sx-search-status]::before{animation:none}}
        [data-sx-results-input]:focus-visible,[data-sx-results-controls] button:focus-visible{outline:2px solid #222;outline-offset:3px}
        [data-sx-refinement-list]{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
        [data-sx-refinements]{margin-top:18px}
        [data-sx-refinement-title]{margin:0 0 10px;font-size:14px}
        [data-sx-refinement-chip],[data-sx-refinement-more]{min-height:40px;max-width:100%;padding:8px 16px;border:1px solid #ccc;border-radius:999px;background:#fff;color:inherit;font:inherit;font-size:14px;line-height:1.4;cursor:pointer;white-space:normal}
        [data-sx-refinement-chip][aria-pressed="true"]{background:#222;color:#fff;border-color:#222}
        [data-sx-refinement-chip]:hover{border-color:#222;background:#f5f3f0}
        [data-sx-refinement-more]{border-color:transparent;text-decoration:underline;text-underline-offset:3px}
        [data-sx-results-message]{margin:20px 0;font-size:16px}
        @media(max-width:480px){[data-sx-results-form]{gap:6px}[data-sx-results-submit]{min-width:70px;padding:0 14px}[data-sx-refinement-chip]{padding:8px 12px}}
      `;
      document.head.appendChild(style);
    }
    const controls = document.createElement("div");
    controls.setAttribute("data-sx-results-controls", "");
    const form = document.createElement("form");
    form.setAttribute("data-sx-results-form", "");
    form.setAttribute("role", "search");
    form.setAttribute("aria-label", "חיפוש מוצרים בעמוד התוצאות");
    form.action = location.pathname;
    form.method = "get";
    const input = document.createElement("input");
    input.setAttribute("data-sx-results-input", "");
    input.type = "search";
    input.name = cfg.queryParams?.[0] || "q";
    input.value = query;
    input.placeholder = "מה תרצו לחפש?";
    input.setAttribute("aria-label", "חיפוש מוצרים");
    input.maxLength = 300;
    input.required = true;
    input.enterKeyHint = "search";
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.setAttribute("data-sx-results-submit", "");
    submit.textContent = "חיפוש";
    form.append(input, submit);
    input.addEventListener('input', () => {
      const pending = resultsRefinementState.search;
      if (!pending || pending.done) return;
      const unchanged = input.value.trim().replace(/\s+/g, ' ') === pending.query;
      submit.disabled = unchanged;
      submit.textContent = unchanged ? 'מחפש…' : 'חיפוש';
    });
    form.addEventListener("submit", event => {
      event.preventDefault();
      event.stopPropagation();
      submitResultsSearch(input.value);
    });
    const chips = document.createElement("div");
    chips.setAttribute("data-sx-refinements", "");
    chips.hidden = true;
    const status = document.createElement('p');
    status.setAttribute('data-sx-search-status', '');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.setAttribute('aria-atomic', 'true');
    status.hidden = true;
    controls.append(form, status, chips);
    // Directly below the heading, before the count.
    head.insertBefore(controls, head.querySelector("[data-semantix-count]"));
    showResultsSearchBusy(head, beginResultsSearch(query));
    if (resultsRefinementState.focus) {
      input.focus({ preventScroll: true });
      resultsRefinementState.focus = false;
    }
  }

  function paintResultRefinements(head, products, query) {
    const group = head.querySelector("[data-sx-refinements]");
    if (!group || !head.isConnected || getQuery() !== query) return;
    const state = localResultState(head);
    if (state.optionsProducts !== products || state.optionsCatalog !== resultsRefinementState.catalog) {
      state.optionsProducts = products;
      state.optionsCatalog = resultsRefinementState.catalog;
      state.options = resultRefinementOptions(products, query, resultsRefinementState.catalog);
    }
    const allOptions = state.options;
    const available = !state.selected.size && !state.nativeHandles ? allOptions : resultRefinementOptions(currentLocalResults(head), query, resultsRefinementState.catalog);
    const narrowed = new Map(available.map(option => [refinementKey(option.label), option]));
    const options = allOptions.filter(option => state.selected.has(refinementKey(option.label)) || narrowed.has(refinementKey(option.label)));
    options.sort((a, b) => Number(state.selected.has(refinementKey(b.label))) - Number(state.selected.has(refinementKey(a.label))));
    group.replaceChildren();
    group.hidden = !options.length;
    if (!options.length) return;
    const title = document.createElement("p");
    title.setAttribute("data-sx-refinement-title", "");
    title.textContent = "מיקוד בתוך תוצאות החיפוש";
    const list = document.createElement("div");
    list.setAttribute("data-sx-refinement-list", "");
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "תגיות וקולקציות למיקוד החיפוש");
    const clear = document.createElement("button");
    clear.type = "button";
    clear.setAttribute("data-sx-refinement-reset", "");
    clear.setAttribute("data-sx-refinement-chip", "");
    clear.setAttribute("aria-pressed", String(state.selected.size === 0));
    clear.textContent = "כל התוצאות";
    clear.addEventListener("click", () => selectLocalResultRefinement(head, null));
    list.appendChild(clear);
    options.forEach((option, index) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.setAttribute("data-sx-refinement-chip", "");
      const key = refinementKey(option.label), selected = state.selected.has(key);
      chip.textContent = option.label + " (" + (narrowed.get(key)?.count || 0) + ")";
      chip.setAttribute("data-sx-refinement-key", key);
      chip.setAttribute("aria-pressed", String(selected));
      chip.hidden = !state.expanded && index >= 10 && !selected;
      chip.addEventListener("click", () => selectLocalResultRefinement(head, key));
      list.appendChild(chip);
    });
    group.append(title, list);
    if (options.length > 10) {
      const more = document.createElement("button");
      more.type = "button";
      more.setAttribute("data-sx-refinement-more", "");
      more.setAttribute("aria-expanded", String(state.expanded));
      more.textContent = state.expanded ? "פחות אפשרויות" : "עוד אפשרויות (" + (options.length - 10) + ")";
      more.addEventListener("click", () => {
        const expanded = !state.expanded;
        state.expanded = expanded;
        more.setAttribute("aria-expanded", String(expanded));
        [...list.querySelectorAll("[data-sx-refinement-key]")].forEach((chip, index) => { chip.hidden = !expanded && index >= 10 && chip.getAttribute("aria-pressed") !== "true"; });
        more.textContent = expanded ? "פחות אפשרויות" : "עוד אפשרויות (" + (options.length - 10) + ")";
      });
      group.appendChild(more);
    }
  }

  function updateResultRefinements(head, products, query) {
    if (!resultsRefinementsEnabled()) return;
    mergeLocalResultProducts(head, products);
    paintResultRefinements(head, localResultState(head).products, query);
    // The public taxonomy asset also covers servers that return compact product cards without taxonomy.
    if (!S.refinementSrc || resultsRefinementState.catalog) return;
    resultsRefinementState.loading ||= fetch(S.refinementSrc).then(response => {
      if (!response.ok) throw new Error("Refinement catalog unavailable");
      return response.json();
    }).then(catalog => { resultsRefinementState.catalog = catalog; }).catch(() => {});
    resultsRefinementState.loading.then(() => {
      if (head.isConnected && getQuery() === query) renderLocalResultRefinements(head, localResultState(head).selected.size > 0);
    });
  }

  function resultsTakeoverCurrent(head, query, expected = head._sxSearchRequest) {
    return !resultsRefinementsEnabled() || head.isConnected && getQuery() === query && expected === resultsRefinementState.search && head._sxSearchRequest === expected;
  }

  function showResultsSearchMessage(head, grid, message, failed) {
    head.setAttribute("aria-busy", "false");
    qa("[data-semantix-load-more]").forEach(node => node.remove());
    // Old-query products must never look like results of the new query.
    grid.replaceChildren();
    const line = document.createElement("p");
    line.setAttribute("data-sx-results-message", "");
    line.setAttribute("role", failed ? "alert" : "status");
    line.textContent = message;
    head.querySelector("[data-sx-results-controls]").appendChild(line);
    const count = head.querySelector("[data-semantix-count]");
    if (count) count.textContent = "";
    if (failed) {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.setAttribute("data-sx-refinement-chip", "");
      retry.textContent = "נסו שוב";
      retry.addEventListener("click", () => submitResultsSearch(getQuery()));
      line.append(document.createTextNode(" "), retry);
    }
  }
}

export const REFINEMENTS_RUNTIME = resultsRefinementsRuntime.toString().replace(/^function resultsRefinementsRuntime\(\) \{\n|\n\}$/g, "");

// Public merchandising metadata only; no store credentials, customer or draft-profile fields.
export function buildRefinementCatalog(project) {
  const catalog = {};
  for (const product of [...(project.catalog?.products || []), ...(project.productCards || [])]) {
    const id = String(product.id || "").split(":").pop();
    if (!id) continue;
    const row = catalog[id] ||= {};
    for (const field of ["tags", "categories", "collections"]) {
      const values = Array.isArray(product[field]) ? product[field] : [];
      row[field] = [...new Set([...(row[field] || []), ...values.map(value => typeof value === "string" ? value : value?.title || value?.name || "")])]
        .filter(value => value.length <= 70 && /[\u0590-\u05ff]/.test(value) && !/[_<>:{}]|https?:|\d{3,}|%|הנחה|מבצע|מועדון|מעקב|לא למחוק|כל המוצרים|לפי חומר|עוברים דירה|מתנות עד|יום העצמאות/i.test(value));
    }
  }
  return catalog;
}

export function patchResultsRefinements(source) {
  const upgraded = source.includes("// Semantix results search feedback v3");
  if (upgraded) return source;
  const localPatched = source.includes("// Semantix local refinements v2");
  const existing = source.includes("function resultsRefinementsEnabled()");
  if (existing) {
    const marker = source.indexOf("// Semantix local refinements v2");
    const from = marker >= 0 ? source.lastIndexOf("\n", marker) + 1 : source.indexOf("  const resultsRefinementState ="), to = source.indexOf("  function mainHead(root, q) {");
    if (from < 0 || to <= from) throw new Error("Cannot find the old refinements runtime");
    source = source.slice(0, from) + REFINEMENTS_RUNTIME + "\n\n" + source.slice(to);
  }
  if (!source.includes("  function mainHead(root, q) {")) return source;
  if (!existing) {
  source = source.replace("  function mainHead(root, q) {", REFINEMENTS_RUNTIME + "\n\n  function mainHead(root, q) {");
  source = source.replace("    head.append(h, count);", "    head.append(h, count);\n    mountResultsRefinements(head, q);\n    if (resultsRefinementsEnabled()) head.setAttribute('aria-busy', 'true');");
  const start = source.indexOf("  async function runMainTakeover(q, found) {");
  const end = source.indexOf("\n  /* ------------------------", start);
  let block = source.slice(start, end);
  block = block.replace("    const natives = resolveCards(grid);", "    if (resultsRefinementsEnabled()) {\n      grid._semantixGuardObserver?.disconnect();\n      grid.style.opacity = '';\n    }\n    const natives = resolveCards(grid);");
  block = block.replace("      const products = Array.isArray(data?.products)", "      if (!resultsTakeoverCurrent(head, q)) { ok = true; return true; }\n      const products = Array.isArray(data?.products)");
  block = block.replace("      const count = products.length ?", "      if (!resultsTakeoverCurrent(head, q)) { ok = true; return true; }\n      updateResultRefinements(head, products, q);\n      if (resultsRefinementsEnabled() && !products.length) {\n        showResultsSearchMessage(head, grid, 'לא נמצאו מוצרים. נסו חיפוש אחר.', false);\n        ok = true;\n      }\n      const count = products.length ?");
  block = block.replace('      console.warn("[Semantix Replace] Error:", e?.message);', '      console.warn("[Semantix Replace] Error:", e?.message);\n      if (resultsRefinementsEnabled() && resultsTakeoverCurrent(head, q)) {\n        showResultsSearchMessage(head, grid, "לא הצלחנו לטעון את התוצאות. אפשר לנסות שוב או לשנות את החיפוש.", true);\n        ok = true;\n      }');
  block = block.replace("      if (!ok) releaseMain();", "      if (!ok && resultsTakeoverCurrent(head, q)) releaseMain();");
  source = source.slice(0, start) + block + source.slice(end);
  source = source.replace("      if (!RUNNING) revealNative();", "      if (!RUNNING) revealNative();\n      if (!RUNNING && resultsRefinementsEnabled() && getQuery() && getQuery() !== LAST_Q) setTimeout(run, 0);");
  // The older Shopify export has asynchronous native filter refreshes. Ignore work from a previous query.
  source = source.replace("    const f = filterConfig();\n    if (!f) return;", "    const f = filterConfig();\n    if (!f) return;\n    const searchHead = head;\n    storeFilter.seq++;\n    const currentSearch = () => !resultsRefinementsEnabled() || searchHead.isConnected;");
  source = source.replace("    storeFilter.ranked = ranked.filter", "    if (!currentSearch()) return;\n    storeFilter.ranked = ranked.filter");
  source = source.replace("    if (!storeFilter.ranked.length || storeFilter.grid !== grid) return;", "    if (!storeFilter.ranked.length || storeFilter.grid !== grid) return;\n    updateResultRefinements(head, storeFilter.ranked, getQuery());");
  source = source.replace("      storeFilter.first.doc = doc;", "      if (!currentSearch()) return;\n      storeFilter.first.doc = doc;");
  const moreStart = source.indexOf("  function attachLoadMore(grid, pagination) {");
  const moreEnd = source.indexOf("\n  // Loading bar", moreStart);
  if (moreStart >= 0 && moreEnd > moreStart) {
    let more = source.slice(moreStart, moreEnd);
    more = more.replace("      btn.disabled = true;", "      btn.disabled = true;\n      const requestedQuery = getQuery();");
    more = more.replace("        const more = Array.isArray(data?.products)", "        if (resultsRefinementsEnabled() && getQuery() !== requestedQuery) return;\n        const more = Array.isArray(data?.products)");
    more = more.replace("        await loadStoreCards(grid, more);", "        await loadStoreCards(grid, more);\n        if (resultsRefinementsEnabled() && getQuery() !== requestedQuery) return;");
    source = source.slice(0, moreStart) + more + source.slice(moreEnd);
  }
  source = source.replace("        path = nextPage(data?.pagination);\n        if (!path || !more.length) wrap.remove();", "        const head = q1('[data-semantix-head]');\n        if (head && resultsRefinementsEnabled()) updateResultRefinements(head, [...(head._sxRefinementProducts || []), ...more], getQuery());\n        path = nextPage(data?.pagination);\n        if (!path || !more.length) wrap.remove();");
  }
  if (!localPatched) {
  source = source.replace('      card.setAttribute("data-semantix-replaced", "1");', '      card.setAttribute("data-semantix-replaced", "1");\n      card.setAttribute("data-sx-result-key", productKey(p));');
  source = source.replace('  function attachLoadMore(grid, pagination) {', '  function attachLoadMore(grid, pagination) {\n    const localHead = q1("[data-semantix-head]");\n    if (resultsRefinementsEnabled() && localHead) { setupLocalResultPool(localHead, grid, pagination); return; }');
  // The existing store facets reuse this same pool instead of issuing duplicate pagination requests.
  source = source.replace('    try {\n      while (path && ranked.length < max) {', '    try {\n      if (resultsRefinementsEnabled()) {\n        await localResultState(head).ready;\n        ranked.splice(0, ranked.length, ...localResultState(head).products);\n        path = null;\n      }\n      while (path && ranked.length < max) {');
  source = source.replace('    storeFilter.ranked = ranked.filter(p => /^\\d+$/.test(String(p?.id ?? "")) && productHandle(p.url || "")).slice(0, max);', '    storeFilter.ranked = ranked.filter(p => /^\\d+$/.test(String(p?.id ?? "")) && productHandle(p.url || "")).slice(0, resultsRefinementsEnabled() ? ranked.length : max);');
  source = source.replace('      const { products, pagination, doc } = storeFilter.first;', '      const { products, pagination, doc } = storeFilter.first;\n      if (resultsRefinementsEnabled()) localResultState(storeFilter.head).nativeHandles = null;');
  source = source.replace('      setCount(Number(pagination?.totalAvailable) || storeFilter.ranked.length);', '      setCount(Number(pagination?.totalAvailable) || storeFilter.ranked.length);\n      if (resultsRefinementsEnabled()) renderLocalResultRefinements(storeFilter.head);');
  source = source.replace('      setCount(list.length);', '      setCount(list.length);\n      if (resultsRefinementsEnabled()) {\n        localResultState(storeFilter.head).nativeHandles = new Set(list.map(cardHandle));\n        renderLocalResultRefinements(storeFilter.head);\n      }');
  }
  // Only owned result pages can skip waiting for the native theme to populate an empty grid.
  source = source.replace('    const ownPage = mainScopeEnabled() && onResultsPath();', '    const ownPage = mainScopeEnabled() && onResultsPath();\n    if (resultsRefinementsEnabled() && ownPage && q1("[data-semantix-head]")) {\n      const grid = resolveGrid();\n      return { grid, cards: resolveCards(grid), noResults: null };\n    }');
  const mainStart = source.indexOf('  async function runMainTakeover(q, found) {');
  const mainEnd = source.indexOf('\n  /* ------------------------', mainStart);
  let main = source.slice(mainStart, mainEnd);
  main = main.replace('    const head = mainHead(root, q);', '    const searchRequest = resultsRefinementsEnabled() ? beginResultsSearch(q) : null;\n    if (searchRequest) searchRequest.started = true;\n    const head = mainHead(root, q);');
  main = main.replace('    const loaderEls = type === "none"', '    const loaderEls = resultsRefinementsEnabled() ? null : type === "none"');
  main = main.replace('      const data = await apiPost(S.endpoints.search, payload);', '      const data = searchRequest ? await fetchResultsSearch(payload, searchRequest) : await apiPost(S.endpoints.search, payload);');
  main = main.replaceAll('resultsTakeoverCurrent(head, q)', 'resultsTakeoverCurrent(head, q, searchRequest)');
  main = main.replace('      if (products.length) await loadStoreCards(grid, products);', '      if (products.length && !resultsRefinementsEnabled()) await loadStoreCards(grid, products);');
  main = main.replace('        setupStoreFilters(grid, head, products, data?.pagination);', '        setupStoreFilters(grid, head, products, data?.pagination);\n        if (searchRequest) loadStoreCards(grid, products).catch(() => {});');
  main = main.replace('        showResultsSearchMessage(head, grid, "לא הצלחנו לטעון את התוצאות. אפשר לנסות שוב או לשנות את החיפוש.", true);', '        searchRequest.failed = true;\n        showResultsSearchMessage(head, grid, searchRequest.timedOut ? "החיפוש ארך זמן רב מדי. נסו שוב או שנו את החיפוש." : "לא הצלחנו לטעון את התוצאות. אפשר לנסות שוב או לשנות את החיפוש.", true);');
  main = main.replace('      const minMs = ok ? (cfg.behavior.loaderMinMs || 250) : 0;', '      if (searchRequest && resultsTakeoverCurrent(head, q, searchRequest)) finishResultsSearch(head, q, searchRequest.failed || !ok);\n      const minMs = searchRequest ? 0 : ok ? (cfg.behavior.loaderMinMs || 250) : 0;');
  source = source.slice(0, mainStart) + main + source.slice(mainEnd);
  source = source.replace('      if (!RUNNING && resultsRefinementsEnabled() && getQuery() && getQuery() !== LAST_Q) setTimeout(run, 0);', '      if (!RUNNING && resultsRefinementsEnabled() && getQuery()) {\n        const pending = resultsRefinementState.search;\n        const queued = pending && !pending.done && !pending.started && pending.query === getQuery();\n        if (queued) LAST_Q = "";\n        if (queued || getQuery() !== LAST_Q) setTimeout(run, 0);\n      }');
  return source;
}
