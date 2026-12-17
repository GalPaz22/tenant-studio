/**
 * Semantix Search results takeover.
 * On a configured WooCommerce product-search page, replaces the theme's content
 * area with an AI-ranked product grid rendered from a custom card template. Mirrors
 * the reference endpoint:
 *
 *   POST {apiBase}/search         body: { query, session_id }   header: X-API-Key
 *   GET  {apiBase}/search/load-more?token=...
 *   POST {apiBase}/product-click  body: { product_id, session_id, ... }
 *
 * A single request sends the query plus the visitor's session id; the server runs
 * its full AI search. Clicks on a rendered card are reported to /product-click
 * under the same session id, which is what ties a click back to its query.
 */
( function () {
	'use strict';

	var CFG = window.SemantixSearch || {};
	if ( ! CFG.apiBase ) { return; }

	// Query: prefer the server-provided value, fall back to ?s= in the URL.
	var query = ( CFG.query || '' ).trim();
	if ( ! query ) {
		try { query = ( new URLSearchParams( window.location.search ).get( 's' ) || '' ).trim(); } catch ( e ) {}
	}
	if ( ! query ) { return; }

	var AUTO_SELECTORS = [ 'main', '#main', '.site-main', '#primary', '#content', '.content-area' ];

	// wp_localize_script stringifies every scalar, so a disabled checkbox arrives
	// as the string "0" — truthy in JS. Normalise before testing any flag.
	function truthy( v ) {
		return !! v && v !== '0' && v !== 'false';
	}

	var TRACK_CLICKS = truthy( CFG.trackClicks );

	var state = {
		all: [],
		shown: new Set(),
		searchData: null,
		els: null,
		conversationId: null,
		conciergeTrigger: null,
		conciergeProducts: new Set(),
		conciergeBusy: false
	};

	/* ----------------------------- utilities --------------------------- */

	function escapeHtml( v ) {
		return String( v == null ? '' : v )
			.replace( /&/g, '&amp;' ).replace( /</g, '&lt;' )
			.replace( />/g, '&gt;' ).replace( /"/g, '&quot;' ).replace( /'/g, '&#39;' );
	}

	function escapeAttr( v ) {
		// URLs/attrs: also neutralise javascript: schemes.
		var s = String( v == null ? '' : v );
		if ( /^\s*javascript:/i.test( s ) ) { s = '#'; }
		return escapeHtml( s );
	}

	function findContainer() {
		var sel = ( CFG.contentSelector || '' ).trim();
		if ( sel ) {
			var el = document.querySelector( sel );
			if ( el ) { return el; }
		}
		for ( var i = 0; i < AUTO_SELECTORS.length; i++ ) {
			var c = document.querySelector( AUTO_SELECTORS[ i ] );
			if ( c ) { return c; }
		}
		return null;
	}

	// Internal key: stable and always present, used for de-duplication.
	function pid( p ) { return p._id || p.id || p.sku || p.url || p.name; }

	// The store's own product id (Woo post id / Shopify id). pid() usually resolves
	// to the Mongo _id, which the storefront knows nothing about — anything the
	// theme or the dashboard has to join on must use this instead: add-to-cart
	// buttons, and the product_id reported to /product-click.
	function storeId( p ) {
		return p.id || p.ItemID || p.itemId || p.product_id || p.sku || p._id || p.url || p.name;
	}

	// WooCommerce's own add-to-cart AJAX needs the bare numeric post id: it does
	// `absint($_POST['product_id'])` server-side, and a non-numeric id silently
	// becomes 0, the product lookup fails, and WooCommerce redirects the shopper
	// to the homepage instead of adding anything or showing an error. Some feeds
	// (this one included) return storeId() as a composite key instead of a plain
	// id — e.g. "woo_product_195693" — so pull the trailing digits out before
	// using it anywhere the storefront actually acts on it (add-to-cart,
	// wishlist). Leave storeId() itself alone: /product-click and the rest of
	// the tracking pipeline are keyed on that composite value.
	function actionableProductId( p ) {
		var raw = storeId( p );
		var m = /(\d+)\s*$/.exec( String( raw == null ? '' : raw ) );
		return m ? m[1] : raw;
	}

	/* --------------------------- session / tracking -------------------- */
	// Same model as the CDN script: this identifies a *browser*, not one sitting.
	// It is stored in localStorage with no expiry so it spans visits, and is still
	// sent on the wire as `session_id`, because that is the field the backend and
	// its stored events are keyed by.
	//
	// Storage key is the one the sibling WP/Woo plugins use, and the id is mirrored
	// to the first-party `semantix_sid` cookie the CDN script sets — so on a site
	// running more than one Semantix surface, all of them resolve the same id
	// instead of each minting its own and splitting the visitor in the dashboard.

	var SESSION_KEY    = 'semantix_session_id';
	var VISITOR_KEY    = 'semantix_visitor_id';
	var SESSION_COOKIE = 'semantix_sid';
	var CONVERSATIONS_KEY = 'semantix_concierge_conversations';
	var LAST_QUERY_KEY = 'semantix_last_search';
	var VIEWED_KEY     = 'semantix_viewed_products';
	var COOKIE_TTL     = 365 * 24 * 60 * 60; // seconds; browsers cap this near 400d.
	var memSessionId   = null; // fallback when storage is blocked (private mode).
	var cachedSessionId = null;

	function newSessionId() {
		return 'vis-' + Date.now() + '-' + Math.random().toString( 36 ).substr( 2, 9 );
	}

	function readCookie( name ) {
		try {
			var m = document.cookie.match( '(?:^|; *)' + name + '=([^;]*)' );
			return m ? decodeURIComponent( m[ 1 ] ) : null;
		} catch ( e ) { return null; }
	}

	// Mirrored so the platform's server-side calls (and the other Semantix
	// scripts) can read the id straight off the page request.
	function writeCookie( id ) {
		try {
			document.cookie = SESSION_COOKIE + '=' + encodeURIComponent( id ) +
				'; path=/; max-age=' + COOKIE_TTL + '; SameSite=Lax';
		} catch ( e ) {}
	}

	function sessionId() {
		if ( cachedSessionId ) { return cachedSessionId; }

		var candidates = [];
		try { candidates.push( window.localStorage.getItem( VISITOR_KEY ), window.localStorage.getItem( SESSION_KEY ) ); } catch ( e ) {}
		candidates.push( readCookie( SESSION_COOKIE ), window.__semantixVisitorId, memSessionId );
		var candidate = candidates.filter( function ( value ) { return /^vis-[A-Za-z0-9-]{8,180}$/.test( value || '' ); } )[ 0 ];
		var id = /^vis-[A-Za-z0-9-]{8,180}$/.test( candidate || '' ) ? candidate : newSessionId();

		try {
			window.localStorage.setItem( VISITOR_KEY, id );
			window.localStorage.setItem( SESSION_KEY, id );
		} catch ( e ) { memSessionId = id; }
		writeCookie( id );

		cachedSessionId = id;
		window.__semantixVisitorId = id;
		return id;
	}

	function saveConversationTurn( role, message, metadata ) {
		if ( ! state.conversationId || ! message ) { return; }
		var turn = {
			conversation_id: String( state.conversationId ), session_id: sessionId(),
			role: role, message: String( message ), metadata: metadata || {},
			timestamp: new Date().toISOString()
		};
		try {
			var saved = JSON.parse( window.localStorage.getItem( CONVERSATIONS_KEY ) || '{}' );
			if ( ! saved || typeof saved !== 'object' || Array.isArray( saved ) ) { saved = {}; }
			var list = Array.isArray( saved[ turn.conversation_id ] ) ? saved[ turn.conversation_id ] : [];
			list.push( turn );
			saved[ turn.conversation_id ] = list.slice( -100 );
			window.localStorage.setItem( CONVERSATIONS_KEY, JSON.stringify( saved ) );
		} catch ( e ) {}
		if ( CFG.conversationLogUrl ) {
			try {
				fetch( CFG.conversationLogUrl, {
					method: 'POST', headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify( turn ), keepalive: true
				} ).catch( function () {} );
			} catch ( e ) {}
		}
	}

	// Leave the query where the product-page/cart trackers look for it, so an
	// add-to-cart on the next page is still attributed to this search.
	function rememberQuery( q ) {
		try { window.sessionStorage.setItem( LAST_QUERY_KEY, q ); } catch ( e ) {}
	}

	function markViewed( id ) {
		try {
			var list = JSON.parse( window.sessionStorage.getItem( VIEWED_KEY ) || '[]' );
			if ( list.indexOf( String( id ) ) === -1 ) {
				list.push( String( id ) );
				window.sessionStorage.setItem( VIEWED_KEY, JSON.stringify( list ) );
			}
		} catch ( e ) {}
	}

	// The product list can live under different keys depending on the API mode.
	// Pull it out wherever it is so AI/complex responses still render.
	function extractProducts( data ) {
		if ( ! data ) { return []; }
		if ( Array.isArray( data ) ) { return data; }
		if ( Array.isArray( data.products ) ) { return data.products; }
		if ( Array.isArray( data.results ) ) { return data.results; }
		if ( Array.isArray( data.items ) ) { return data.items; }
		if ( Array.isArray( data.hits ) ) { return data.hits; }
		if ( data.data && Array.isArray( data.data.products ) ) { return data.data.products; }
		// Tiered shape: { tiers: [ { products: [...] }, ... ] }
		if ( Array.isArray( data.tiers ) ) {
			return data.tiers.reduce( function ( acc, t ) {
				return acc.concat( extractProducts( t ) );
			}, [] );
		}
		return [];
	}

	function extractCategories( data ) {
		var m = ( data && data.metadata ) || data || {};
		var cats = m.extractedCategories || m.categories || m.extracted_categories;
		return ( cats && cats.length ) ? cats : null;
	}

	function fmtPrice( price ) {
		if ( price === undefined || price === null || price === '' ) { return ''; }
		var n = parseFloat( price );
		if ( isNaN( n ) ) { return escapeHtml( price ); }
		// A fixed decimal count lets a cloned theme card match the prices the theme
		// prints itself (WooCommerce renders 49.00, not 49).
		var dec = parseInt( CFG.priceDecimals, 10 );
		if ( ! isNaN( dec ) && dec >= 0 ) { return n.toFixed( dec ); }
		// Auto: trim trailing .00 so whole-shekel prices read cleanly.
		return ( n % 1 === 0 ) ? String( n ) : n.toFixed( 2 );
	}

	/* ------------------------------ render ----------------------------- */

	// Resolves the bare {{specialLabel}} placeholder to the configured badge HTML
	// (WP admin → "Special labels") for every key present in product.specialLabel,
	// concatenated in the admin's configured order. Unknown keys render nothing.
	// `true` is accepted as a legacy alias for ["default"], for products still
	// carrying the old boolean flag. Alternatively, a template can embed the
	// label(s) inline via a {{#specialLabel}}…{{/specialLabel}} block.
	function specialLabelHtml( product ) {
		var sl = product && product.specialLabel;
		if ( ! sl ) { return ''; }
		var keys = Array.isArray( sl ) ? sl : ( true === sl ? [ 'default' ] : [] );
		var templates = CFG.specialLabelTemplates || {};
		return keys.map( function ( k ) { return templates[ k ] || ''; } ).join( '' );
	}

	function renderCard( product ) {
		var map = {
			id:        escapeAttr( pid( product ) ),
			productId: escapeAttr( actionableProductId( product ) ),
			name:  escapeHtml( product.name ),
			url:   escapeAttr( product.url || '#' ),
			image: escapeAttr( product.image || CFG.fallbackImage || '' ),
			price: fmtPrice( product.price ),
			specialLabel: specialLabelHtml( product )
		};

		// Conditional sections: {{#flag}}…{{/flag}} keeps the inner markup only when
		// product[flag] is truthy; {{^flag}}…{{/flag}} is the inverse. This lets one
		// card template carry an inline label that shows only for flagged products
		// (e.g. {{#specialLabel}}<div class="garmin-bs-plp-badge">…</div>{{/specialLabel}}).
		// An array counts as "on" only when non-empty — plain !! would treat even []
		// as truthy, which specialLabel now commonly is.
		var html = CFG.cardTemplate.replace(
			/\{\{([#^])(\w+)\}\}([\s\S]*?)\{\{\/\2\}\}/g,
			function ( m, kind, key, inner ) {
				var v = product[ key ];
				var on = Array.isArray( v ) ? v.length > 0 : !! v;
				return ( ( kind === '#' ) === on ) ? inner : '';
			}
		);

		// Flat placeholders.
		return html.replace( /\{\{(\w+)\}\}/g, function ( m, key ) {
			return map.hasOwnProperty( key ) ? map[ key ] : m;
		} );
	}

	function appendProducts( products ) {
		if ( ! products || ! products.length ) { return; }
		var frag = document.createDocumentFragment();
		var holder = document.createElement( 'div' );
		products.forEach( function ( p ) {
			var id = pid( p );
			if ( state.shown.has( id ) ) { return; }
			state.shown.add( id );
			state.all.push( p );
			holder.innerHTML = renderCard( p );
			while ( holder.firstChild ) {
				var node = holder.firstChild;
				// Hang the product off the card root so the click handler works with
				// any admin-authored template, not just ones carrying data attributes.
				if ( node.nodeType === 1 ) {
					node.semantixProduct = p;
					// The store's id, not the internal one: this attribute is readable by
					// the theme and by analytics, and pid() is usually a Mongo _id that
					// means nothing outside the search index. A template that set the
					// attribute itself is left alone.
					if ( ! node.hasAttribute( 'data-semantix-pid' ) ) {
						node.setAttribute( 'data-semantix-pid', String( storeId( p ) ) );
					}
				}
				frag.appendChild( node );
			}
		} );
		state.els.grid.appendChild( frag );
		updateCount();
	}

	/* ---------------------------- click tracking ----------------------- */

	var lastTracked = { id: null, at: 0 };

	// Walk up from the clicked node to the card root we tagged in appendProducts.
	function cardProduct( target ) {
		var node = target;
		while ( node && node !== state.els.grid ) {
			if ( node.semantixProduct ) { return node.semantixProduct; }
			node = node.parentNode;
		}
		return null;
	}

	function trackClick( product ) {
		// Reported under the store's own id, so clicks join up with the cart and
		// order events the other trackers send.
		var id = storeId( product );
		if ( ! id ) { return; }

		// A theme that re-dispatches the click must not double-count it.
		var now = Date.now();
		if ( lastTracked.id === id && now - lastTracked.at < 1000 ) { return; }
		lastTracked = { id: id, at: now };

		markViewed( id );

		var body = {
			product_id:       /^\d+$/.test( String( id ).trim() ) ? 'woo_product_' + String( id ).trim() : String( id ),
			product_name:     product.name || '',
			product_url:      product.url || '',
			search_query:     query,
			session_id:       sessionId(),
			interaction_type: 'click',
			source:           CFG.clickSource || 'ai_search',
			timestamp:        new Date().toISOString()
		};
		if ( CFG.platform ) { body.platform = CFG.platform; }

		// keepalive so the request survives the navigation the click triggers.
		// (sendBeacon can't carry the X-API-Key header.)
		try {
			fetch( CFG.apiBase + '/product-click', {
				method:    'POST',
				headers:   headers(),
				body:      JSON.stringify( body ),
				keepalive: true
			} ).catch( function () {} );
		} catch ( e ) {}
	}

	// Swap a broken product image for the configured fallback. Guarded against the
	// fallback itself 404ing, which would otherwise loop.
	function onImageError( e ) {
		var img = e.target;
		if ( ! img || img.tagName !== 'IMG' ) { return; }
		var fallback = CFG.fallbackImage || '';
		if ( ! fallback || img.getAttribute( 'data-semantix-fallback' ) ) { return; }
		img.setAttribute( 'data-semantix-fallback', '1' );
		img.src = fallback;
	}

	function onCardClick( e ) {
		// auxclick fires for every non-primary button; only middle-click opens a tab.
		if ( e.type === 'auxclick' && e.button !== 1 ) { return; }
		var link = e.target && e.target.closest ? e.target.closest( 'a[href]' ) : null;
		if ( ! link || link.matches( '.add_to_cart_button, .ajax_add_to_cart, [href*="add-to-cart="], .matat-wishlist-button' ) ) { return; }
		var product = cardProduct( e.target );
		if ( product ) { trackClick( product ); }
	}

	function updateCount() {
		var tpl = CFG.resultsCountText || '{count}';
		state.els.count.textContent = tpl.replace( '{count}', state.all.length );
	}

	/* ----------------------------- scaffold ---------------------------- */

	function buildScaffold( container ) {
		container.innerHTML = '';
		container.classList.add( 'semantix-sr-root' );
		container.setAttribute( 'dir', document.documentElement.dir || 'rtl' );

		var meta    = document.createElement( 'div' ); meta.className = 'semantix-sr-meta';
		var count   = document.createElement( 'div' ); count.className = 'semantix-sr-count';
		meta.appendChild( count );

		var grid    = document.createElement( 'div' );
		// With a grid class configured the theme's own classes are used verbatim and
		// the plugin's flex grid stays out of the way — a card template cloned from
		// the theme then inherits the theme's real column layout and breakpoints.
		grid.className = ( CFG.gridClass || '' ).trim() || 'semantix-sr-grid';
		if ( TRACK_CLICKS ) {
			// Delegated, so cards added by "load more" are covered too.
			grid.addEventListener( 'click', onCardClick );
			grid.addEventListener( 'auxclick', onCardClick );
		}
		// A dead image URL leaves the same hole as a missing one, and a stale feed
		// produces plenty of both. Capture phase, because `error` does not bubble.
		grid.addEventListener( 'error', onImageError, true );

		var loader  = document.createElement( 'div' ); loader.className = 'semantix-sr-loader';
		loader.innerHTML = '<span class="semantix-sr-spinner"></span><span>' + escapeHtml( CFG.loadingText || '...' ) + '</span>';

		var more    = document.createElement( 'div' ); more.className = 'semantix-sr-more';
		var moreBtn = document.createElement( 'button' );
		moreBtn.type = 'button';
		moreBtn.className = 'semantix-sr-more-btn';
		moreBtn.textContent = CFG.loadMoreText || 'Load more';
		moreBtn.addEventListener( 'click', loadMore );
		more.appendChild( moreBtn );
		more.style.display = 'none';

		var error   = document.createElement( 'div' ); error.className = 'semantix-sr-error'; error.style.display = 'none';

		var resultsView = document.createElement( 'div' );
		resultsView.className = 'semantix-sr-results-view';
		resultsView.appendChild( meta );
		resultsView.appendChild( grid );
		resultsView.appendChild( loader );
		resultsView.appendChild( more );
		resultsView.appendChild( error );

		var agentView = document.createElement( 'section' );
		agentView.className = 'semantix-cx-view';
		agentView.setAttribute( 'aria-label', 'יועצת החיפוש' );
		agentView.innerHTML =
			'<header class="semantix-cx-head">' +
				'<div><span class="semantix-cx-kicker">BEAUTICS CONCIERGE</span>' +
				'<h2>בואי נמצא את מה שבאמת מתאים לך</h2></div>' +
				'<button type="button" class="semantix-cx-results-btn">לכל התוצאות</button>' +
			'</header>' +
			'<div class="semantix-cx-thread" aria-live="polite"></div>' +
			'<form class="semantix-cx-compose">' +
				'<label class="screen-reader-text" for="semantix-cx-input">כתבי לי מה את מחפשת</label>' +
				'<input id="semantix-cx-input" type="text" maxlength="1000" autocomplete="off" placeholder="אפשר לדייק אותי כאן…">' +
				'<button type="submit" aria-label="שליחה"></button>' +
			'</form>';

		var backToAgent = document.createElement( 'button' );
		backToAgent.type = 'button';
		backToAgent.className = 'semantix-cx-back-btn';
		backToAgent.textContent = 'חזרה ליועצת';
		backToAgent.hidden = true;
		resultsView.insertBefore( backToAgent, resultsView.firstChild );

		container.appendChild( resultsView );
		container.appendChild( agentView );

		state.els = {
			container: container, count: count, grid: grid, loader: loader, more: more,
			moreBtn: moreBtn, error: error, resultsView: resultsView, agentView: agentView,
			thread: agentView.querySelector( '.semantix-cx-thread' ),
			compose: agentView.querySelector( '.semantix-cx-compose' ),
			input: agentView.querySelector( '#semantix-cx-input' ),
			resultsBtn: agentView.querySelector( '.semantix-cx-results-btn' ),
			backToAgent: backToAgent
		};

		// Draw arrows ourselves instead of relying on a font glyph. Vibes and some
		// RTL plugins override button fonts/direction aggressively; an inline SVG
		// with important inline dimensions stays identical under every theme.
		state.els.resultsBtn.appendChild( makeArrowIcon( 'results' ) );
		[ [ 'display', 'inline-flex' ], [ 'align-items', 'center' ], [ 'gap', '7px' ], [ 'direction', 'rtl' ] ].forEach( function ( pair ) {
			state.els.resultsBtn.style.setProperty( pair[ 0 ], pair[ 1 ], 'important' );
		} );
		stabilizeComposerInput( state.els.input );
		stabilizeSendButton( state.els.compose.querySelector( 'button' ) );

		state.els.resultsBtn.addEventListener( 'click', showRegularResults );
		state.els.backToAgent.addEventListener( 'click', showAgent );
		state.els.compose.addEventListener( 'submit', function ( e ) {
			e.preventDefault();
			var message = state.els.input.value.trim();
			if ( ! message || state.conciergeBusy ) { return; }
			state.els.input.value = '';
			sendConciergeTurn( message, null );
		} );
	}

	function makeArrowIcon( kind ) {
		var svg = document.createElementNS( 'http://www.w3.org/2000/svg', 'svg' );
		svg.setAttribute( 'viewBox', '0 0 24 24' );
		svg.setAttribute( 'aria-hidden', 'true' );
		svg.setAttribute( 'focusable', 'false' );
		svg.style.setProperty( 'width', kind === 'send' ? '20px' : '15px', 'important' );
		svg.style.setProperty( 'height', kind === 'send' ? '20px' : '15px', 'important' );
		svg.style.setProperty( 'display', 'block', 'important' );
		svg.style.setProperty( 'fill', 'none', 'important' );
		svg.style.setProperty( 'stroke', 'currentColor', 'important' );
		svg.style.setProperty( 'stroke-width', '1.8', 'important' );
		svg.style.setProperty( 'stroke-linecap', 'round', 'important' );
		svg.style.setProperty( 'stroke-linejoin', 'round', 'important' );
		var path = document.createElementNS( 'http://www.w3.org/2000/svg', 'path' );
		path.setAttribute( 'd', 'M19 12H5m6-6-6 6 6 6' );
		svg.appendChild( path );
		return svg;
	}

	function stabilizeSendButton( button ) {
		button.textContent = '';
		button.appendChild( makeArrowIcon( 'send' ) );
		var fixed = {
			display: 'grid', 'place-items': 'center', width: '44px', height: '44px',
			'min-width': '44px', padding: '0', margin: '0', border: '0',
			'border-radius': '999px', background: '#ffbacc', color: '#111',
			transform: 'none', direction: 'ltr', 'box-shadow': 'none'
		};
		Object.keys( fixed ).forEach( function ( prop ) {
			button.style.setProperty( prop, fixed[ prop ], 'important' );
		} );
	}

	function stabilizeComposerInput( input ) {
		var fixed = {
			background: '#fff', color: '#111', border: '0', 'border-bottom': '1px solid #bbb',
			'border-radius': '0', padding: '13px 2px', margin: '0', 'box-shadow': 'none',
			outline: 'none', direction: 'rtl', 'text-align': 'right', opacity: '1'
		};
		Object.keys( fixed ).forEach( function ( prop ) {
			input.style.setProperty( prop, fixed[ prop ], 'important' );
		} );
		input.addEventListener( 'focus', function () { input.style.setProperty( 'border-bottom-color', '#111', 'important' ); } );
		input.addEventListener( 'blur', function () { input.style.setProperty( 'border-bottom-color', '#bbb', 'important' ); } );
	}

	function showLoader( on ) { state.els.loader.style.display = on ? 'flex' : 'none'; }
	function showMore( on ) { state.els.more.style.display = on ? 'block' : 'none'; }
	function showError( msg ) {
		state.els.error.textContent = msg;
		state.els.error.style.display = 'block';
	}

	/* ----------------------------- concierge -------------------------- */

	function showAgent() {
		state.els.container.classList.add( 'semantix-cx-active' );
		state.els.backToAgent.hidden = true;
		window.setTimeout( function () { state.els.input.focus(); }, 380 );
	}

	function showRegularResults() {
		state.els.container.classList.remove( 'semantix-cx-active' );
		state.els.backToAgent.hidden = false;
	}

	function cxBubble( kind, text ) {
		var bubble = document.createElement( 'div' );
		bubble.className = 'semantix-cx-message semantix-cx-' + kind;
		renderConciergeText( bubble, text || '' );
		state.els.thread.appendChild( bubble );
		state.els.thread.scrollTop = state.els.thread.scrollHeight;
		return bubble;
	}

	// Safe, deliberately tiny formatting surface: the model may emphasize a
	// product name with **bold**, but no model-authored HTML is ever inserted.
	function renderConciergeText( element, text ) {
		element.textContent = '';
		String( text || '' ).split( /(\*\*[^*\n]+\*\*)/g ).forEach( function ( part ) {
			if ( ! part ) { return; }
			if ( /^\*\*[^*\n]+\*\*$/.test( part ) ) {
				var strong = document.createElement( 'strong' );
				strong.textContent = part.slice( 2, -2 );
				element.appendChild( strong );
			} else {
				element.appendChild( document.createTextNode( part ) );
			}
		} );
	}

	function cxThinking() {
		var row = document.createElement( 'div' );
		row.className = 'semantix-cx-thinking';
		row.innerHTML = '<i></i><i></i><i></i><span>בודקת את הקטלוג בשבילך</span>';
		state.els.thread.appendChild( row );
		state.els.thread.scrollTop = state.els.thread.scrollHeight;
		return row;
	}

	function revealConciergeProducts( element ) {
		window.requestAnimationFrame( function () {
			var threadRect = state.els.thread.getBoundingClientRect();
			var elementRect = element.getBoundingClientRect();
			state.els.thread.scrollTo( {
				top: state.els.thread.scrollTop + elementRect.top - threadRect.top,
				behavior: 'smooth'
			} );
		} );
	}

	function renderConciergeProducts( products ) {
		var seen = {};
		var catalog = ( products || [] ).filter( function ( p ) {
			var id = p && p.product_id ? String( p.product_id ) : '';
			if ( ! id || seen[ id ] ) { return false; }
			seen[ id ] = true; state.conciergeProducts.add( id ); return true;
		} );
		if ( ! catalog.length ) { return; }

		// Every concierge turn uses the same full product-card grid. Previously
		// turns with five or fewer products fell back to a horizontal mini-card
		// rail, which made the initial recommendation look clipped and inconsistent.
		state.els.agentView.classList.add( 'semantix-cx-catalog-mode' );
		Array.prototype.forEach.call( state.els.thread.querySelectorAll( '.semantix-cx-catalog-block' ), function ( old ) { old.remove(); } );

		var block = document.createElement( 'section' ); block.className = 'semantix-cx-catalog-block';
		var toolbar = document.createElement( 'div' ); toolbar.className = 'semantix-cx-catalog-toolbar';
		var resultCount = document.createElement( 'strong' ); resultCount.textContent = catalog.length + ' תוצאות מתאימות';
		var hint = document.createElement( 'span' ); hint.textContent = 'אפשר ללחוץ על מוצר לפרטים';
		toolbar.appendChild( resultCount ); toolbar.appendChild( hint ); block.appendChild( toolbar );
		var grid = document.createElement( 'div' );
		grid.className = ( ( CFG.gridClass || '' ).trim() || 'semantix-sr-grid' ) + ' semantix-cx-catalog-results';
		var holder = document.createElement( 'div' );
		catalog.forEach( function ( p ) {
			holder.innerHTML = renderCard( p );
			while ( holder.firstChild ) {
				var node = holder.firstChild;
				if ( node.nodeType === 1 ) {
					node.semantixProduct = p;
					node.setAttribute( 'data-semantix-pid', String( storeId( p ) ) );
					if ( p.match_reason ) {
						var note = document.createElement( 'p' );
						note.className = 'semantix-cx-match-note'; note.textContent = p.match_reason;
						node.appendChild( note );
					}
				}
				grid.appendChild( node );
			}
		} );
		if ( TRACK_CLICKS ) {
			grid.addEventListener( 'click', onCardClick );
			grid.addEventListener( 'auxclick', onCardClick );
		}
		grid.addEventListener( 'error', onImageError, true );
		block.appendChild( grid ); state.els.thread.appendChild( block );
		revealConciergeProducts( block );
	}

	function startConcierge( trigger ) {
		state.conciergeTrigger = trigger;
		state.conversationId = trigger.conversation_id || null;
		if ( state.conversationId ) {
			saveConversationTurn( 'system', 'concierge_started', { trigger: trigger, query: query } );
		}
		state.els.thread.textContent = '';
		state.els.agentView.classList.remove( 'semantix-cx-catalog-mode' );
		var intro = document.createElement( 'div' );
		intro.className = 'semantix-cx-intro';
		intro.innerHTML = '<span>✦</span><p>לא מצאנו התאמה מדויקת, אז אני מחפשת עבורך בצורה חכמה יותר.</p>';
		state.els.thread.appendChild( intro );
		showAgent();
		sendConciergeTurn( null, trigger );
	}

	function sendConciergeTurn( message, trigger ) {
		if ( state.conciergeBusy ) { return; }
		state.conciergeBusy = true;
		state.els.input.disabled = true;
		state.els.compose.querySelector( 'button' ).disabled = true;
		if ( message ) { cxBubble( 'user', message ); }

		var request = { session_id: sessionId() };
		if ( state.conversationId ) { request.conversation_id = state.conversationId; }
		if ( message ) { request.message = message; }
		if ( trigger ) {
			request.trigger = { reason: trigger.reason, query: trigger.query, product_ids: trigger.product_ids || [] };
		}

		var thinking = cxThinking();
		var answer = null;
		var answerText = '';
		var finalAnswerText = '';
		var turnProducts = [];
		function rememberTurnProducts( products ) {
			( products || [] ).forEach( function ( product ) { turnProducts.push( product ); } );
		}

		fetch( CFG.apiBase + '/concierge/chat', {
			method: 'POST', headers: headers(), body: JSON.stringify( request )
		} ).then( function ( response ) {
			if ( ! response.ok ) { return response.text().then( function ( text ) { throw new Error( text || 'HTTP ' + response.status ); } ); }
			if ( ( response.headers.get( 'content-type' ) || '' ).indexOf( 'text/event-stream' ) === -1 ) {
				return response.json().then( function ( data ) {
					if ( thinking ) { thinking.remove(); thinking = null; }
					state.conversationId = data.conversation_id || state.conversationId;
					finalAnswerText = data.reply || data.error || '';
					cxBubble( data.error ? 'error' : 'agent', finalAnswerText );
					rememberTurnProducts( data.products );
				} );
			}

			var reader = response.body.getReader();
			var decoder = new TextDecoder();
			var buffer = '';
			function read() {
				return reader.read().then( function ( chunk ) {
					if ( chunk.done ) { return; }
					buffer += decoder.decode( chunk.value, { stream: true } );
					var frames = buffer.split( '\n\n' ); buffer = frames.pop();
					frames.forEach( function ( frame ) {
						var eventMatch = frame.match( /^event: (.+)$/m );
						var dataMatch = frame.match( /^data: (.*)$/m );
						if ( ! eventMatch || ! dataMatch ) { return; }
						var payload; try { payload = JSON.parse( dataMatch[ 1 ] ); } catch ( e ) { return; }
						if ( eventMatch[ 1 ] === 'meta' ) { state.conversationId = payload.conversation_id || state.conversationId; }
						// Exploratory searches can be broad or semantic. Only the dedicated
						// final-selection tool represents products the agent actually chose.
						if ( eventMatch[ 1 ] === 'tool_end' && payload.tool === 'present_products' ) {
							rememberTurnProducts( payload.products );
						}
						if ( eventMatch[ 1 ] === 'text' ) {
							if ( thinking ) { thinking.remove(); thinking = null; }
							if ( ! answer ) { answer = cxBubble( 'agent', '' ); }
							answerText += payload.text || ''; renderConciergeText( answer, answerText );
							state.els.thread.scrollTop = state.els.thread.scrollHeight;
						}
						if ( eventMatch[ 1 ] === 'text_reset' ) {
							answerText = '';
							if ( answer ) { answer.remove(); answer = null; }
						}
						if ( eventMatch[ 1 ] === 'error' ) {
							if ( thinking ) { thinking.remove(); thinking = null; }
							cxBubble( 'error', payload.message || 'משהו השתבש. אפשר לנסות שוב.' );
						}
					} );
					return read();
				} );
			}
			return read();
		} ).catch( function () {
			if ( thinking ) { thinking.remove(); thinking = null; }
			cxBubble( 'error', 'לא הצלחתי להתחבר כרגע. אפשר לעבור לתוצאות הרגילות ולנסות שוב.' );
		} ).then( function () {
			if ( thinking ) { thinking.remove(); }
			finalAnswerText = finalAnswerText || answerText;
			if ( message ) { saveConversationTurn( 'user', message, { query: query } ); }
			else if ( trigger ) { saveConversationTurn( 'system', 'concierge_trigger', { trigger: trigger, query: query } ); }
			if ( finalAnswerText ) { saveConversationTurn( 'assistant', finalAnswerText, { products: turnProducts } ); }
			// Cards belong to the recommendation they support, so render them after
			// that turn's explanation instead of before it while tools are running.
			renderConciergeProducts( turnProducts );
			state.conciergeBusy = false;
			state.els.input.disabled = false;
			state.els.compose.querySelector( 'button' ).disabled = false;
			state.els.input.focus();
		} );
	}

	/* ------------------------------ network ---------------------------- */

	function headers() {
		var h = { 'Content-Type': 'application/json' };
		if ( CFG.apiKey ) { h['X-API-Key'] = CFG.apiKey; }
		return h;
	}

	function performSearch() {
		state.els.count.textContent = ( CFG.loadingText || '...' );
		showLoader( true );
		showMore( false );

		// Minimal request: the query and the session id (+ API key header). The
		// server runs its full AI search by default — no phase/modern/explain flags.
		// session_id must go with the search: it is what /product-click resolves the
		// query from, and what the server keys A/B experiment assignment on.
		var body = { query: query, session_id: sessionId(), modern: true };
		if ( CFG.context ) { body.context = CFG.context; }

		fetch( CFG.apiBase + '/search', {
			method: 'POST',
			headers: headers(),
			body: JSON.stringify( body )
		} )
			.then( function ( r ) {
				if ( ! r.ok ) { return r.text().then( function ( t ) { throw new Error( 'Search failed (' + r.status + ') ' + t ); } ); }
				return r.json().then( function ( data ) { return { data: data, response: r }; } );
			} )
			.then( function ( result ) {
				var data = result.data;
				if ( window.console ) { console.log( '[Semantix] /search response:', data ); }
				state.searchData = data;
				showLoader( false );

				appendProducts( extractProducts( data ) );

				// When WooCommerce returned zero native products, record that fact
				// separately from the /search query log so the dashboard's
				// zero-search report is populated. The endpoint upserts by session/query,
				// making refreshes harmless.
				if ( truthy( CFG.nativeZero ) ) { try {
					fetch( CFG.apiBase + '/zero-search', {
						method: 'POST',
						headers: headers(),
						body: JSON.stringify( {
							query: query,
							session_id: sessionId(),
							page_url: window.location.href,
							platform: CFG.platform || 'woocommerce',
							recovered_count: state.all.length,
							source: 'semantix_beautics',
							timestamp: new Date().toISOString()
						} ),
						keepalive: true
					} ).catch( function () {} );
				} catch ( e ) {} }

				var pag = data.pagination || {};
				finish( pag.hasMore );

				var trigger = data && data.metadata && data.metadata.concierge;
				if ( ! trigger ) {
					var reason = result.response.headers.get( 'X-Concierge-Trigger' );
					if ( reason ) {
						trigger = {
							reason: reason,
							display: result.response.headers.get( 'X-Concierge-Display' ) || 'auto',
							conversation_id: result.response.headers.get( 'X-Concierge-Conversation' ),
							query: query
						};
					}
				}
				if ( trigger ) { startConcierge( trigger ); }
			} )
			.catch( function ( e ) {
				showLoader( false );
				showError( e.message || 'Search failed' );
			} );
	}

	// Decide the final UI state once the request has resolved.
	function finish( hasMore ) {
		if ( ! state.all.length ) {
			state.els.count.textContent = CFG.noResultsText || 'No results';
		}
		showMore( !! hasMore );
	}

	function loadMore() {
		var pag = state.searchData && state.searchData.pagination;
		if ( ! pag || ! pag.nextToken ) { return; }
		state.els.moreBtn.disabled = true;
		showLoader( true );

		fetch( CFG.apiBase + '/search/load-more?token=' + encodeURIComponent( pag.nextToken ), {
			method: 'GET',
			headers: headers()
		} )
			.then( function ( r ) { return r.ok ? r.json() : null; } )
			.then( function ( data ) {
				showLoader( false );
				state.els.moreBtn.disabled = false;
				if ( ! data ) { return; }
				appendProducts( extractProducts( data ) );
				state.searchData.pagination = data.pagination || {};
				showMore( !! ( data.pagination && data.pagination.hasMore ) );
			} )
			.catch( function () {
				showLoader( false );
				state.els.moreBtn.disabled = false;
			} );
	}

	/* ------------------------------- boot ------------------------------ */

	function boot() {
		var container = findContainer();
		if ( ! container ) { return; } // No safe place to take over; leave theme as-is.
		rememberQuery( query );
		buildScaffold( container );
		performSearch();
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', boot );
	} else {
		boot();
	}

} )();
