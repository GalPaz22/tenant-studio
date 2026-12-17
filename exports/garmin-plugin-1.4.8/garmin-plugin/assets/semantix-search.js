/**
 * Semantix Search results takeover.
 * On a WordPress search page, replaces the theme's content area (between header
 * and footer) with an AI-ranked product grid rendered from a custom card
 * template. Mirrors the reference endpoint:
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
	// Every other page only gets the smart-search widget and the concierge.
	var SITE_ONLY = String( CFG.isSearch ) === '0' || ! query;
	if ( SITE_ONLY ) {
		query = '';
		var cxOn = CFG.conciergeEnabled;
		if ( ! cxOn || cxOn === '0' || cxOn === 'false' ) { return; }
	}

	var AUTO_SELECTORS = [ 'main', '#main', '.site-main', '#primary', '#content', '.content-area' ];

	// wp_localize_script stringifies every scalar, so a disabled checkbox arrives
	// as the string "0" — truthy in JS. Normalise before testing any flag.
	function truthy( v ) {
		return !! v && v !== '0' && v !== 'false';
	}

	var TRACK_CLICKS = truthy( CFG.trackClicks );
	// Shopper-started concierge on a regular results page: a prompt bar under the
	// grid, and a nudge that pops when a search gets no result click in time.
	var PROMPT_BAR_ON = truthy( CFG.conciergeEnabled ) && truthy( CFG.conciergePromptBar );
	var NUDGE_ON      = truthy( CFG.conciergeEnabled ) && truthy( CFG.conciergeNudge );
	// A search that repeats one from a few minutes ago in other words, with no
	// result clicked in between, opens the side panel on its own.
	var REPHRASE_ON   = truthy( CFG.conciergeEnabled ) && truthy( CFG.conciergeRephrase );
	var NUDGE_DISMISSED_KEY = 'semantix_cx_nudge_dismissed';
	// Set when the shopper closes the panel: nothing opens it on its own again
	// in this tab (the prompt bar and the smart-search widget still do).
	var PANEL_CLOSED_KEY = 'semantix_cx_panel_closed';
	var RECENT_SEARCHES_KEY = 'semantix_cx_recent_searches';
	var REPHRASE_WINDOW_MS = 3 * 60 * 1000;

	var state = {
		all: [],
		shown: new Set(),
		searchData: null,
		els: null,
		conversationId: null,
		conciergeTrigger: null,
		conciergeProducts: new Set(),
		conciergeBusy: false,
		engaged: false,      // shopper clicked a result (or started typing to the concierge)
		nudgeTimer: null,
		nudgeShown: false,
		nudge: null,
		panel: null,         // the right-side concierge panel (lives on <body>)
		launcher: null,      // the "חיפוש חכם" widget, bottom right
		cxShow: false,       // this session sees the concierge (A/B assignment)
		pendingTrigger: null, // a trigger that arrived while the shopper had the panel closed
		earlyTrigger: null,  // 1.4.8: the chat opened from /concierge/intent before the results were in
		assignment: null,    // Promise of { show, arm, experiment_id } from the server
		abArm: null,
		abExperiment: null,
		abQueue: [],
		abTimer: null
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
	var SESSION_COOKIE = 'semantix_sid';
	var CONVERSATIONS_KEY = 'semantix_concierge_conversations';
	// 1.3.6: set once this browser has talked to the concierge. The smart-search
	// widget stays hidden until then, so it is not on screen by default.
	var HAD_CONVERSATION_KEY = 'semantix_cx_had_conversation';
	var memHadConversation = false;
	var LAST_QUERY_KEY    = 'semantix_last_search';
	var LAST_QUERY_COOKIE = 'semantix_last_search';
	var VIEWED_KEY     = 'semantix_viewed_products';
	var COOKIE_TTL     = 365 * 24 * 60 * 60; // seconds; browsers cap this near 400d.
	var QUERY_COOKIE_TTL = 30 * 24 * 60 * 60; // seconds; attribution window for a search.
	var memSessionId   = null; // fallback when storage is blocked (private mode).
	var cachedSessionId = null;

	function newSessionId() {
		return 'sess-' + Date.now() + '-' + Math.random().toString( 36 ).substr( 2, 9 );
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

	// Only browser ids are adopted. Older builds put `user-<id>` in the cookie for
	// logged-in visitors, which split one shopper across two ids (search/click
	// under user-<id>, cart/checkout under sess-…); those values are dropped.
	function browserId( v ) {
		return v && /^sess-/.test( v ) ? v : null;
	}

	// The session id is always the persistent localStorage id, logged in or not,
	// so a visitor who logs in mid-visit keeps one session across search, click,
	// add-to-cart and checkout. The WP user rides alongside it (userFields()).
	function sessionId() {
		if ( cachedSessionId ) { return cachedSessionId; }

		var stored = null;
		try { stored = window.localStorage.getItem( SESSION_KEY ); } catch ( e ) {}

		// Adopt an id another Semantix surface already established before minting one.
		var id = browserId( stored ) || browserId( readCookie( SESSION_COOKIE ) ) || memSessionId || newSessionId();

		try { window.localStorage.setItem( SESSION_KEY, id ); } catch ( e ) { memSessionId = id; }
		writeCookie( id );

		cachedSessionId = id;
		return id;
	}

	// Ties an event to the logged-in WooCommerce customer, when there is one.
	function userFields( body ) {
		var uid = truthy( CFG.userId ) ? String( CFG.userId ) : null;
		body.user_id = uid;
		body.is_logged_in = !! uid;
		return body;
	}

	// Local audit trail for Concierge turns. Written even when nothing is
	// configured to read it back; also POSTed to CFG.conversationLogUrl when a
	// site wires one up (no-op otherwise — see the truthy() guard).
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
	// add-to-cart on the next page is still attributed to this search. A cookie,
	// not just sessionStorage: product links can open in a new tab (this store's
	// default), and a new tab cannot see the search tab's sessionStorage at all —
	// only the cookie survives that jump.
	function rememberQuery( q ) {
		try { window.sessionStorage.setItem( LAST_QUERY_KEY, q ); } catch ( e ) {}
		try {
			document.cookie = LAST_QUERY_COOKIE + '=' + encodeURIComponent( q ) +
				'; path=/; max-age=' + QUERY_COOKIE_TTL + '; SameSite=Lax';
		} catch ( e ) {}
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

	function hasValue( v ) { return v !== undefined && v !== null && v !== ''; }

	function fmtPrice( price ) {
		if ( ! hasValue( price ) ) { return ''; }
		var n = parseFloat( String( price ).replace( /,/g, '' ) );
		if ( isNaN( n ) ) { return escapeHtml( price ); }
		// A fixed decimal count lets a cloned theme card match the prices the theme
		// prints itself (WooCommerce renders 49.00, not 49).
		var dec = parseInt( CFG.priceDecimals, 10 );
		var out = ( ! isNaN( dec ) && dec >= 0 ) ? n.toFixed( dec )
			// Auto: trim trailing .00 so whole-shekel prices read cleanly.
			: ( ( n % 1 === 0 ) ? String( n ) : n.toFixed( 2 ) );
		// Thousands separator, as the theme's own cards print it (₪2,899).
		var parts = out.split( '.' );
		parts[ 0 ] = parts[ 0 ].replace( /\B(?=(\d{3})+(?!\d))/g, ',' );
		return parts.join( '.' );
	}

	// The server sends onSale, price, regular_price and sale_price (WooCommerce
	// semantics: price is what the shopper pays now). Older responses only carried
	// salePrice, so that still counts as a sale when onSale is absent.
	function saleInfo( product ) {
		var p        = product || {};
		var regular  = hasValue( p.regular_price ) ? p.regular_price : p.regularPrice;
		var sale     = hasValue( p.sale_price ) ? p.sale_price : p.salePrice;
		var flag     = hasValue( p.onSale ) ? p.onSale : p.on_sale;
		var onSale   = hasValue( flag ) ? ( flag === true || flag === 1 || flag === '1' || flag === 'true' ) : hasValue( sale );
		var current  = hasValue( sale ) ? sale : ( hasValue( p.price ) ? p.price : regular );
		var original = hasValue( regular ) ? regular : p.price;

		// Only strike a price through when it really is higher than what is charged.
		var nCur = parseFloat( String( current ).replace( /,/g, '' ) );
		var nOrig = parseFloat( String( original ).replace( /,/g, '' ) );
		// The server's onSale flag can lag the live price (flag false while price is
		// already below the regular price), so a lower price than the regular one is
		// a sale on its own, as WooCommerce's own loop shows it.
		var cmpCur = parseFloat( String( hasValue( sale ) ? sale : ( hasValue( p.price ) ? p.price : regular ) ).replace( /,/g, '' ) );
		var cmpOrig = parseFloat( String( original ).replace( /,/g, '' ) );
		if ( ! onSale && ! isNaN( cmpCur ) && ! isNaN( cmpOrig ) && cmpOrig > cmpCur ) {
			onSale = true;
			current = hasValue( sale ) ? sale : p.price;
		}

		if ( onSale && ( ! hasValue( current ) || ! hasValue( original ) ||
			( ! isNaN( nCur ) && ! isNaN( nOrig ) && nOrig <= nCur ) ) ) {
			onSale = false;
		}
		if ( ! onSale ) {
			current = hasValue( p.price ) ? p.price : ( hasValue( sale ) ? sale : regular );
		}
		return { onSale: onSale, current: current, original: onSale ? original : '' };
	}

	// The theme's own card tags: "לא זמין באתר" for sold-out products and the
	// "check branch stock" chip that sits on every product card.
	function stockTagHtml( product ) {
		var st = product && ( product.stockStatus || product.stock_status );
		if ( st !== 'outofstock' ) { return ''; }
		return '<div class="css-out-of-stock-tag bg-gray rounded-sm absolute py-0.5 px-[9px]"><div class="text-white font-text text-center text-base font-bold m-0 md:leading-[100%] md:text-xs">' +
			escapeHtml( CFG.outOfStockText || 'לא זמין באתר' ) + '</div></div>';
	}

	var BRANCH_ICON = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M9.81152 2.03712C9.95256 1.97967 10.1137 1.98876 10.248 2.06544L17.248 6.06544C17.4877 6.2024 17.5714 6.50833 17.4346 6.74805C17.2976 6.98774 16.9917 7.07141 16.752 6.93458L10 3.07618L3.5 6.79005V14.209L10.248 18.0654C10.4877 18.2024 10.5714 18.5083 10.4346 18.7481C10.2976 18.9877 9.99168 19.0714 9.75195 18.9346L2.75195 14.9346C2.59617 14.8456 2.5 14.6794 2.5 14.5V6.50001C2.5 6.32058 2.59617 6.15446 2.75195 6.06544L9.75195 2.06544L9.81152 2.03712Z" fill="#111111"/><path d="M16.7519 6.06527C16.9916 5.92843 17.2976 6.0121 17.4345 6.25179C17.5714 6.49152 17.4877 6.79744 17.248 6.93441L10.248 10.9344C10.0944 11.0221 9.90552 11.0221 9.75191 10.9344L2.75191 6.93441C2.51222 6.79744 2.42855 6.49152 2.56539 6.25179C2.70236 6.0121 3.00828 5.92843 3.24801 6.06527L9.99996 9.92269L16.7519 6.06527Z" fill="#111111"/><path d="M9.5 18.5V10.5C9.5 10.2239 9.72386 10 10 10C10.2761 10 10.5 10.2239 10.5 10.5V18.5C10.5 18.7761 10.2761 19 10 19C9.72386 19 9.5 18.7761 9.5 18.5Z" fill="#111111"/><path d="M20.1002 15.4995C20.1 13.7876 18.7116 12.3999 16.9996 12.3999C15.2879 12.4001 13.9002 13.7877 13.9 15.4995C13.9 17.2115 15.2877 18.5999 16.9996 18.6001C18.7117 18.6001 20.1002 17.2116 20.1002 15.4995ZM21.1002 15.4995C21.1002 17.7639 19.264 19.6001 16.9996 19.6001C14.7354 19.5999 12.9 17.7637 12.9 15.4995C12.9002 13.2355 14.7356 11.4001 16.9996 11.3999C19.2639 11.3999 21.1 13.2353 21.1002 15.4995Z" fill="#1A8F3C"/><path d="M19.2465 17.7465C19.4418 17.5513 19.7583 17.5513 19.9536 17.7465L22.354 20.1469C22.5488 20.3422 22.5491 20.6588 22.354 20.854C22.1588 21.0491 21.8422 21.0488 21.6469 20.854L19.2465 18.4536C19.0513 18.2583 19.0513 17.9418 19.2465 17.7465Z" fill="#1A8F3C"/></svg>';

	function branchBadgeHtml( product ) {
		if ( ! product || ! product.url ) { return ''; }
		var sep = String( product.url ).indexOf( '?' ) === -1 ? '?' : '&';
		return '<a href="' + escapeAttr( product.url + sep + 'open_branch_stock=1' ) + '" class="garmin-bs-plp-badge"><span>' +
			escapeHtml( CFG.branchBadgeText || 'לבדיקת מלאי בסניפי הרשת' ) + '</span><span class="garmin-bs-btn__icon" aria-hidden="true">' + BRANCH_ICON + '</span></a>';
	}

	function saleBadgeHtml() {
		var text = CFG.saleLabelText;
		if ( ! text ) { return ''; }
		return '<span class="semantix-sale-badge onsale">' + escapeHtml( text ) + '</span>';
	}

	/* ------------------------------ render ----------------------------- */

	// Resolves the bare {{specialLabel}} placeholder to the configured badge HTML
	// (WP admin → "Special label HTML") for flagged products, else ''. Alternatively,
	// a template can embed the label inline via a {{#specialLabel}}…{{/specialLabel}} block.
	function specialLabelHtml( product ) {
		return ( product && product.specialLabel ) ? ( CFG.specialLabelTemplate || '' ) : '';
	}

	function renderCard( product ) {
		var sale = saleInfo( product );
		var map = {
			id:        escapeAttr( pid( product ) ),
			productId: escapeAttr( storeId( product ) ),
			name:  escapeHtml( product.name ),
			url:   escapeAttr( product.url || '#' ),
			image: escapeAttr( product.image || CFG.fallbackImage || '' ),
			// {{price}} is the regular price inside a sale block and the only price
			// otherwise, so existing templates keep working unchanged.
			price: fmtPrice( sale.onSale ? sale.original : sale.current ),
			salePrice: sale.onSale ? fmtPrice( sale.current ) : '',
			regularPrice: fmtPrice( sale.onSale ? sale.original : sale.current ),
			saleBadge: sale.onSale ? saleBadgeHtml() : '',
			specialLabel: specialLabelHtml( product ),
			stockTag: stockTagHtml( product ),
			branchBadge: branchBadgeHtml( product )
		};
		// Section flags that come from the normalized sale data, not the raw product.
		var flags = { onSale: sale.onSale, salePrice: sale.onSale };

		// Conditional sections: {{#flag}}…{{/flag}} keeps the inner markup only when
		// product[flag] is truthy; {{^flag}}…{{/flag}} is the inverse. This lets one
		// card template carry an inline label that shows only for flagged products
		// (e.g. {{#specialLabel}}<div class="garmin-bs-plp-badge">…</div>{{/specialLabel}}).
		var html = CFG.cardTemplate.replace(
			/\{\{([#^])(\w+)\}\}([\s\S]*?)\{\{\/\2\}\}/g,
			function ( m, kind, key, inner ) {
				var on = flags.hasOwnProperty( key ) ? flags[ key ] : !! product[ key ];
				return ( ( kind === '#' ) === on ) ? inner : '';
			}
		);

		// Flat placeholders.
		return html.replace( /\{\{(\w+)\}\}/g, function ( m, key ) {
			return map.hasOwnProperty( key ) ? map[ key ] : m;
		} );
	}

	// A custom card template saved before the sale badge existed has no
	// {{saleBadge}} slot, so drop the badge onto its image area instead.
	function addSaleBadge( card, product ) {
		if ( /\{\{saleBadge\}\}/.test( CFG.cardTemplate || '' ) ) { return; }
		if ( ! saleInfo( product ).onSale || card.querySelector( '.semantix-sale-badge' ) ) { return; }
		var html = saleBadgeHtml();
		if ( ! html ) { return; }
		var host = card.querySelector( '.css-image-wrapper, .woocommerce-loop-product__link, picture, img' ) || card;
		if ( host.tagName === 'IMG' || host.tagName === 'PICTURE' ) { host = host.parentNode || card; }
		host.classList.add( 'semantix-sale-host' );
		host.insertAdjacentHTML( 'afterbegin', html );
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
					addSaleBadge( node, p );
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
			product_id:       String( id ),
			product_name:     product.name || '',
			product_url:      product.url || '',
			search_query:     query,
			session_id:       sessionId(),
			interaction_type: 'click',
			source:           CFG.clickSource || 'ai_search',
			timestamp:        new Date().toISOString()
		};
		if ( CFG.platform ) { body.platform = CFG.platform; }
		userFields( body );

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
		// Independent of TRACK_CLICKS: any result click means the search wasn't
		// lost, so the "didn't find it?" nudge must stand down.
		grid.addEventListener( 'click', onGridEngage, true );
		grid.addEventListener( 'auxclick', onGridEngage, true );
		// A dead image URL leaves the same hole as a missing one, and a stale feed
		// produces plenty of both. Capture phase, because `error` does not bubble.
		grid.addEventListener( 'error', onImageError, true );

		var loader  = document.createElement( 'div' ); loader.className = 'semantix-sr-loader';
		loader.innerHTML = '<span class="semantix-sr-spinner"></span><span>' + escapeHtml( CFG.loadingText || '...' ) + '</span>';

		var more    = document.createElement( 'div' ); more.className = 'semantix-sr-more';
		var moreBtn = document.createElement( 'button' );
		moreBtn.type = 'button';
		moreBtn.className = 'semantix-sr-more-btn font-text';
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
		var promptBar = PROMPT_BAR_ON ? buildPromptForm( 'semantix-cx-prompt', 'bar' ) : null;
		if ( promptBar ) { promptBar.hidden = true; resultsView.appendChild( promptBar ); }
		resultsView.appendChild( error );

		container.appendChild( resultsView );

		state.els = {
			container: container, count: count, grid: grid, loader: loader, more: more,
			moreBtn: moreBtn, error: error, resultsView: resultsView,
			promptBar: promptBar
		};
		if ( truthy( CFG.conciergeEnabled ) ) { buildPanel( container.getAttribute( 'dir' ) ); }
	}

	// The concierge is a narrow panel fixed to the right edge of the window, so
	// the results grid stays in view next to it. It is built once per page and
	// lives on <body>, outside the theme's content area.
	function buildPanel( dir ) {
		var panel = document.createElement( 'aside' );
		panel.className = 'semantix-cx-panel';
		panel.setAttribute( 'dir', dir || 'rtl' );
		panel.setAttribute( 'role', 'dialog' );
		panel.setAttribute( 'aria-label', CFG.conciergeHeading || 'Search concierge' );
		panel.style.setProperty( '--semantix-cx-accent', CFG.conciergeColor || '#86cdf2' );
		// `font-text` is the theme's own text-font class (the product cards use it).
		panel.innerHTML =
			'<header class="semantix-cx-head font-text">' +
				'<span class="semantix-cx-tag" aria-hidden="true"></span>' +
				'<h2></h2>' +
				'<button type="button" class="semantix-cx-close" aria-label="Close"></button>' +
			'</header>' +
			'<div class="semantix-cx-welcome font-text"></div>' +
			'<div class="semantix-cx-thread font-text" aria-live="polite"></div>' +
			'<form class="semantix-cx-compose">' +
				'<label class="screen-reader-text" for="semantix-cx-input"></label>' +
				'<input id="semantix-cx-input" class="font-text" type="text" maxlength="1000" autocomplete="off">' +
				'<button type="submit" aria-label="Send"></button>' +
			'</form>';
		panel.querySelector( '.semantix-cx-tag' ).textContent = CFG.conciergeKicker || '✦ AI';
		panel.querySelector( '.semantix-cx-head h2' ).textContent = CFG.conciergeHeading || '';
		panel.querySelector( '.screen-reader-text' ).textContent = CFG.conciergePlaceholder || '';
		panel.querySelector( '#semantix-cx-input' ).setAttribute( 'placeholder', CFG.conciergePlaceholder || '' );
		document.body.appendChild( panel );

		// "חיפוש חכם" widget, bottom right. It and the "didn't find it?" pop-up
		// share that corner: the shopper sees one or the other, never both.
		var launcher = document.createElement( 'button' );
		launcher.type = 'button';
		launcher.className = 'semantix-cx-widget';
		launcher.setAttribute( 'dir', dir || 'rtl' );
		launcher.innerHTML = '<span class="semantix-cx-widget-tag font-text" aria-hidden="true"></span><span class="semantix-cx-widget-label font-text"></span>';
		launcher.querySelector( '.semantix-cx-widget-tag' ).textContent = CFG.conciergeKicker || '✦ AI';
		launcher.querySelector( '.semantix-cx-widget-label' ).textContent = CFG.conciergeWidgetText || 'חיפוש חכם';
		launcher.setAttribute( 'aria-label', CFG.conciergeWidgetText || 'חיפוש חכם' );
		launcher.hidden = true;
		stabilizeWidget( launcher );
		launcher.addEventListener( 'click', function () {
			abEvent( 'widget_clicked' );
			try { window.sessionStorage.removeItem( PANEL_CLOSED_KEY ); } catch ( e ) {}
			// A trigger that arrived while the panel was closed starts on demand.
			if ( state.pendingTrigger && ! state.els.thread.childNodes.length ) {
				var pending = state.pendingTrigger;
				state.pendingTrigger = null;
				startConcierge( pending );
				return;
			}
			openPanel( 'widget' );
		} );
		document.body.appendChild( launcher );

		state.panel = panel;
		state.launcher = launcher;
		state.els.agentView = panel;
		state.els.thread = panel.querySelector( '.semantix-cx-thread' );
		state.els.compose = panel.querySelector( '.semantix-cx-compose' );
		state.els.input = panel.querySelector( '#semantix-cx-input' );

		state.els.welcome = panel.querySelector( '.semantix-cx-welcome' );
		buildWelcome();

		stabilizeComposerInput( state.els.input );
		stabilizeSendButton( state.els.compose.querySelector( 'button' ) );

		var closeBtn = panel.querySelector( '.semantix-cx-close' );
		stabilizeCloseButton( closeBtn );
		closeBtn.addEventListener( 'click', function () { closePanel( true ); } );
		document.addEventListener( 'keydown', function ( e ) {
			if ( e.key === 'Escape' && panelOpen() ) { closePanel( true ); }
		} );
		state.els.compose.addEventListener( 'submit', function ( e ) {
			e.preventDefault();
			var message = state.els.input.value.trim();
			if ( ! message || state.conciergeBusy ) { return; }
			state.els.input.value = '';
			abEvent( 'message_sent' );
			// Opened empty from the widget: the first message starts the
			// conversation with the search as its context.
			if ( ! state.conversationId && ! state.els.thread.childNodes.length ) {
				openConciergeFromShopper( message, 'widget' );
				return;
			}
			sendConciergeTurn( message, null );
		} );
	}

	// Black X on a white square, drawn as an inline SVG and pinned inline: theme
	// button styles (coloured fills, borders, the font's own "×" glyph) would
	// otherwise win. Scales with the viewport between 34px and 44px.
	function stabilizeCloseButton( button ) {
		button.textContent = '';
		var svg = document.createElementNS( 'http://www.w3.org/2000/svg', 'svg' );
		svg.setAttribute( 'viewBox', '0 0 24 24' );
		svg.setAttribute( 'aria-hidden', 'true' );
		svg.setAttribute( 'focusable', 'false' );
		var path = document.createElementNS( 'http://www.w3.org/2000/svg', 'path' );
		path.setAttribute( 'd', 'M6 6l12 12M18 6L6 18' );
		svg.appendChild( path );
		var svgStyle = {
			display: 'block', width: '55%', height: '55%', fill: 'none', stroke: '#000',
			'stroke-width': '2.2', 'stroke-linecap': 'square'
		};
		Object.keys( svgStyle ).forEach( function ( prop ) { svg.style.setProperty( prop, svgStyle[ prop ], 'important' ); } );
		button.appendChild( svg );
		var size = 'clamp( 34px, 3.2vw, 44px )';
		var fixed = {
			display: 'grid', 'place-items': 'center', width: size, height: size,
			'min-width': '0', 'min-height': '0', padding: '0', margin: '0',
			background: '#fff', color: '#000', border: '1px solid #000', 'border-radius': '0',
			'box-shadow': 'none', opacity: '1', 'line-height': '0', 'font-size': '0',
			transform: 'none', cursor: 'pointer'
		};
		Object.keys( fixed ).forEach( function ( prop ) { button.style.setProperty( prop, fixed[ prop ], 'important' ); } );
		// Hover inverts; it has to be inline too to outrank the pinned colours.
		function paint( bg, fg ) {
			button.style.setProperty( 'background', bg, 'important' );
			svg.style.setProperty( 'stroke', fg, 'important' );
		}
		button.addEventListener( 'mouseenter', function () { paint( '#000', '#fff' ); } );
		button.addEventListener( 'mouseleave', function () { paint( '#fff', '#000' ); } );
		button.addEventListener( 'focus', function () { paint( '#000', '#fff' ); } );
		button.addEventListener( 'blur', function () { paint( '#fff', '#000' ); } );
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

	// Square, full-bordered input joined to a solid black button: the store's
	// own form-control look, pinned inline because theme button/input styles
	// would otherwise win.
	function stabilizeSendButton( button ) {
		button.textContent = '';
		button.appendChild( makeArrowIcon( 'send' ) );
		var fixed = {
			display: 'grid', 'place-items': 'center', width: '48px', height: '48px',
			'min-width': '48px', padding: '0', margin: '0', border: '0',
			'border-radius': '0', background: '#000', color: '#fff',
			transform: 'none', 'box-shadow': 'none'
		};
		Object.keys( fixed ).forEach( function ( prop ) {
			button.style.setProperty( prop, fixed[ prop ], 'important' );
		} );
		button.addEventListener( 'mouseenter', function () { button.style.setProperty( 'background', '#333', 'important' ); } );
		button.addEventListener( 'mouseleave', function () { button.style.setProperty( 'background', '#000', 'important' ); } );
	}

	function stabilizeComposerInput( input ) {
		var fixed = {
			height: '48px', background: '#fff', color: '#000', border: '1px solid #cfcfcf',
			'border-inline-end': '0', 'border-radius': '0', padding: '0 12px', margin: '0',
			'box-shadow': 'none', outline: 'none', opacity: '1'
		};
		Object.keys( fixed ).forEach( function ( prop ) {
			input.style.setProperty( prop, fixed[ prop ], 'important' );
		} );
		input.addEventListener( 'focus', function () { input.style.setProperty( 'border-color', '#000', 'important' ); } );
		input.addEventListener( 'blur', function () { input.style.setProperty( 'border-color', '#cfcfcf', 'important' ); } );
	}

	function showLoader( on ) { state.els.loader.style.display = on ? 'flex' : 'none'; }
	function showMore( on ) { state.els.more.style.display = on ? 'block' : 'none'; }
	function showError( msg ) {
		state.els.error.textContent = msg;
		state.els.error.style.display = 'block';
	}

	/* ----------------------------- concierge -------------------------- */

	// A part number (010-04337-41H) is an exact request: never a reason to open the concierge.
	function looksLikeSku( text ) {
		var q = String( text || '' ).trim();
		return /^[A-Z0-9]+(?:-[A-Z0-9]+)+$/i.test( q ) && ( q.match( /\d/g ) || [] ).length >= 5;
	}

	// Shown to sessions that see the concierge, whenever neither the panel
	// nor the "didn't find it?" pop-up is on screen.
	function updateWidget() {
		if ( ! state.launcher ) { return; }
		var show = state.cxShow && hadConversation() && ! panelOpen() && ! state.nudge;
		if ( show && state.launcher.hidden ) {
			state.launcher.hidden = false;
			state.launcher.style.setProperty( 'display', 'inline-flex', 'important' );
			state.launcher.classList.remove( 'is-in' );
			void state.launcher.offsetWidth; // replay the entrance
			state.launcher.classList.add( 'is-in' );
		} else if ( ! show ) {
			state.launcher.hidden = true;
			state.launcher.style.setProperty( 'display', 'none', 'important' );
		}
	}

	function hadConversation() {
		if ( memHadConversation ) { return true; }
		try { return window.localStorage.getItem( HAD_CONVERSATION_KEY ) === '1'; } catch ( e ) { return false; }
	}

	function markHadConversation() {
		memHadConversation = true;
		try { window.localStorage.setItem( HAD_CONVERSATION_KEY, '1' ); } catch ( e ) {}
	}

	function panelOpen() { return !! ( state.panel && state.panel.classList.contains( 'is-open' ) ); }

	function panelClosedForTab() {
		try { return window.sessionStorage.getItem( PANEL_CLOSED_KEY ) === '1'; } catch ( e ) { return false; }
	}

	function openPanel( reason ) {
		if ( ! state.panel ) { return; }
		if ( ! panelOpen() ) { abEvent( 'panel_opened', { reason: reason || null } ); }
		cancelNudge();
		hideNudge();
		state.panel.classList.remove( 'is-popping' );
		void state.panel.offsetWidth; // restart the entrance animation
		state.panel.classList.add( 'is-open', 'is-popping' );
		document.documentElement.classList.add( 'semantix-cx-panel-open' );
		updateWidget();
		loadWelcomeProducts();
		window.setTimeout( function () { if ( panelOpen() ) { state.els.input.focus(); } }, 380 );
	}

	/* ---- Empty state: what the panel shows before any conversation ------- */

	var WELCOME_IDEAS = [
		'שעון ריצה למתחילים',
		'שעון לצלילה וספורט ימי',
		'מתנה לאבא עד 1,500 ₪',
		'שעון עם סוללה שמחזיקה שבועות',
		'שעון לרכיבה על אופניים',
		'השוואה בין שני דגמים'
	];

	function welcomeIdeas() {
		var raw = CFG.conciergeIdeas;
		var list = Array.isArray( raw ) ? raw : ( typeof raw === 'string' && raw ? raw.split( /\r?\n/ ) : [] );
		list = list.map( function ( t ) { return String( t ).trim(); } ).filter( Boolean );
		return list.length ? list : WELCOME_IDEAS;
	}

	function buildWelcome() {
		var box = state.els.welcome;
		if ( ! box ) { return; }
		box.innerHTML =
			'<p class="semantix-cx-welcome-lead"></p>' +
			'<div class="semantix-cx-ideas" role="list"></div>' +
			'<p class="semantix-cx-welcome-sub"></p>' +
			'<div class="semantix-cx-reel" hidden><div class="semantix-cx-reel-track"></div></div>';
		box.querySelector( '.semantix-cx-welcome-lead' ).textContent = CFG.conciergeWelcomeText || 'ספרו לי מה אתם מחפשים, או התחילו מאחד הרעיונות:';
		box.querySelector( '.semantix-cx-welcome-sub' ).textContent = CFG.conciergePopularText || 'הדגמים הפופולריים עכשיו';
		var ideas = box.querySelector( '.semantix-cx-ideas' );
		welcomeIdeas().forEach( function ( text ) {
			var chip = document.createElement( 'button' );
			chip.type = 'button';
			chip.className = 'semantix-cx-idea font-text';
			chip.setAttribute( 'role', 'listitem' );
			chip.textContent = text;
			stabilizeIdeaChip( chip );
			chip.addEventListener( 'click', function () {
				if ( state.conciergeBusy ) { return; }
				abEvent( 'welcome_idea_clicked', { idea: text } );
				openConciergeFromShopper( text, 'widget' );
			} );
			ideas.appendChild( chip );
		} );
		// The welcome gives way as soon as the conversation has any content.
		var sync = function () { box.hidden = state.els.thread.childNodes.length > 0; };
		if ( window.MutationObserver ) { new MutationObserver( sync ).observe( state.els.thread, { childList: true } ); }
		sync();
	}

	// The theme paints every <button> (pink fill, transition); hold the chip's own look with !important.
	function stabilizeIdeaChip( chip ) {
		[ [ 'background', '#fff' ], [ 'color', '#000' ], [ 'border', '1px solid #000' ], [ 'border-radius', '0' ], [ 'box-shadow', 'none' ], [ 'text-transform', 'none' ] ].forEach( function ( r ) {
			chip.style.setProperty( r[ 0 ], r[ 1 ], 'important' );
		} );
		chip.addEventListener( 'mouseenter', function () { chip.style.setProperty( 'background', '#000', 'important' ); chip.style.setProperty( 'color', '#fff', 'important' ); } );
		chip.addEventListener( 'mouseleave', function () { chip.style.setProperty( 'background', '#fff', 'important' ); chip.style.setProperty( 'color', '#000', 'important' ); } );
	}

	var welcomeLoaded = false;
	function loadWelcomeProducts() {
		if ( welcomeLoaded || ! state.els.welcome ) { return; }
		welcomeLoaded = true;
		var seed = CFG.conciergePopularQuery || 'שעון ספורט';
		fetch( CFG.apiBase + '/search', { method: 'POST', headers: headers(), body: JSON.stringify( { query: seed, session_id: sessionId(), modern: true, source: 'welcome' } ) } )
			.then( function ( r ) { return r.ok ? r.json() : null; } )
			.then( function ( data ) {
				var items = ( data ? extractProducts( data ) : [] ).filter( function ( p ) { return p && p.name && p.image; } ).slice( 0, 10 );
				if ( items.length < 4 ) { return; }
				var reel = state.els.welcome.querySelector( '.semantix-cx-reel' );
				var track = reel.querySelector( '.semantix-cx-reel-track' );
				var html = items.map( function ( p ) { return welcomeCardHtml( p ); } ).join( '' );
				// Twice, so the loop is seamless; the copy is hidden from assistive tech.
				track.innerHTML = html + '<span class="semantix-cx-reel-copy" aria-hidden="true">' + html.replace( /<a /g, '<a tabindex="-1" ' ) + '</span>';
				track.style.setProperty( '--semantix-reel-secs', Math.max( 28, items.length * 5 ) + 's' );
				reel.hidden = false;
				state.els.welcome.classList.add( 'has-reel' );
			} )
			.catch( function () { welcomeLoaded = false; } );
	}

	function welcomeCardHtml( p ) {
		var price = hasValue( p.sale_price ) ? p.sale_price : ( hasValue( p.salePrice ) ? p.salePrice : p.price );
		return '<a class="semantix-cx-reel-card" href="' + escapeAttr( p.url || '#' ) + '">' +
			'<span class="semantix-cx-reel-img"><img src="' + escapeAttr( p.image ) + '" alt="" loading="lazy"></span>' +
			'<span class="semantix-cx-reel-name">' + escapeHtml( p.name ) + '</span>' +
			( hasValue( price ) ? '<span class="semantix-cx-reel-price">' + escapeHtml( CFG.currencySymbol || '₪' ) + fmtPrice( price ) + '</span>' : '' ) +
		'</a>';
	}

	// byShopper: the shopper closed it themselves, which also stops anything
	// from opening it on its own again in this tab.
	function closePanel( byShopper ) {
		if ( ! state.panel ) { return; }
		state.panel.classList.remove( 'is-open' );
		document.documentElement.classList.remove( 'semantix-cx-panel-open' );
		if ( byShopper ) {
			abEvent( 'panel_closed' );
			try { window.sessionStorage.setItem( PANEL_CLOSED_KEY, '1' ); } catch ( e ) {}
			if ( state.conversationId ) { saveConversationTurn( 'system', 'concierge_closed', { query: query } ); }
		}
		// The smart-search widget takes the corner back.
		updateWidget();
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
		row.setAttribute( 'role', 'status' );
		row.innerHTML = '<i></i><i></i><i></i><span></span>';
		row.querySelector( 'span' ).textContent = CFG.conciergeThinkingText || '...';
		state.els.thread.appendChild( row );
		state.els.thread.scrollTop = state.els.thread.scrollHeight;
		return row;
	}

	// Stands where the turn's product cards will land while the agent works.
	function cxSkeleton() {
		var block = document.createElement( 'div' );
		block.className = 'semantix-cx-skeleton';
		block.setAttribute( 'aria-hidden', 'true' );
		block.innerHTML = new Array( 4 ).join( '<div class="semantix-cx-skeleton-row"><span></span><div><i></i><i></i></div></div>' );
		state.els.thread.appendChild( block );
		state.els.thread.scrollTop = state.els.thread.scrollHeight;
		return block;
	}

	// The status line follows the agent's real steps, so everything it says is
	// true. The two fillers only cover a step that runs long.
	var CX_STATUS_STEP_MS = 2200;
	var CX_STATUS_FILLERS = [ 'בודק מה הכי מתאים לך…', 'עוד רגע, מסכם המלצה…' ];

	function cxSearchStatus( text ) {
		var term = String( text || '' ).replace( /\s+/g, ' ' ).trim();
		if ( ! term ) { return CFG.conciergeThinkingText || '...'; }
		return 'מחפש "' + ( term.length > 40 ? term.slice( 0, 40 ) + '…' : term ) + '" בקטלוג…';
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

	// The panel is too narrow for the theme's full product cards, so the
	// agent's picks render as compact rows in the same visual language: image,
	// name, then the price with the regular price struck through on a sale.
	function compactCardHtml( p ) {
		var price = hasValue( p.sale_price ) || hasValue( p.salePrice ) ? ( p.sale_price || p.salePrice ) : p.price;
		var regular = hasValue( p.regular_price ) ? p.regular_price : p.regularPrice;
		var nPrice = parseFloat( String( price ).replace( /,/g, '' ) );
		var nRegular = parseFloat( String( regular ).replace( /,/g, '' ) );
		var onSale = hasValue( regular ) && ! isNaN( nPrice ) && ! isNaN( nRegular ) && nRegular > nPrice;
		var symbol = escapeHtml( CFG.currencySymbol || '₪' );
		var priceHtml = hasValue( price )
			? ( onSale ? '<del>' + symbol + fmtPrice( regular ) + '</del>' : '' ) + '<ins>' + symbol + fmtPrice( price ) + '</ins>'
			: '';
		var image = p.image || CFG.fallbackImage || '';
		return '<a class="semantix-cx-card" href="' + escapeAttr( p.url || '#' ) + '">' +
			'<span class="semantix-cx-card-media">' +
				( image ? '<img src="' + escapeAttr( image ) + '" alt="" loading="lazy">' : '' ) +
				( onSale && CFG.saleLabelText ? '<span class="semantix-cx-card-sale">' + escapeHtml( CFG.saleLabelText ) + '</span>' : '' ) +
			'</span>' +
			'<span class="semantix-cx-card-body">' +
				'<span class="semantix-cx-card-name">' + escapeHtml( p.name || '' ) + '</span>' +
				( priceHtml ? '<span class="semantix-cx-card-price">' + priceHtml + '</span>' : '' ) +
				( p.match_reason ? '<span class="semantix-cx-match-note">' + escapeHtml( p.match_reason ) + '</span>' : '' ) +
			'</span>' +
		'</a>';
	}

	function renderConciergeProducts( products ) {
		var seen = {};
		var catalog = ( products || [] ).filter( function ( p ) {
			var id = p && p.product_id ? String( p.product_id ) : '';
			if ( ! id || seen[ id ] ) { return false; }
			seen[ id ] = true; state.conciergeProducts.add( id ); return true;
		} );
		if ( ! catalog.length ) { return null; }

		var block = document.createElement( 'section' ); block.className = 'semantix-cx-catalog-block';
		var toolbar = document.createElement( 'div' ); toolbar.className = 'semantix-cx-catalog-toolbar';
		var resultCount = document.createElement( 'strong' );
		resultCount.textContent = ( CFG.conciergeResultCountText || '{count}' ).replace( '{count}', catalog.length );
		toolbar.appendChild( resultCount ); block.appendChild( toolbar );
		var list = document.createElement( 'div' ); list.className = 'semantix-cx-cards';
		var holder = document.createElement( 'div' );
		var picker = catalog.length >= 2 ? comparePicker() : null;
		catalog.forEach( function ( p ) {
			holder.innerHTML = compactCardHtml( p );
			var node = holder.firstChild;
			// Same id fields as a grid card, so trackClick reports it the same way.
			node.semantixProduct = { id: p.product_id, name: p.name, url: p.url };
			node.setAttribute( 'data-semantix-pid', String( p.product_id ) );
			list.appendChild( picker ? picker.wrap( node, p ) : node );
		} );
		if ( TRACK_CLICKS ) {
			list.addEventListener( 'click', onCardClick );
			list.addEventListener( 'auxclick', onCardClick );
		}
		list.addEventListener( 'click', onGridEngage, true );
		list.addEventListener( 'click', function ( e ) {
			var node = e.target;
			while ( node && node !== list && ! node.semantixProduct ) { node = node.parentNode; }
			if ( node && node.semantixProduct ) { abEvent( 'product_clicked', { product_id: node.semantixProduct.id } ); flushAbEvents(); }
		} );
		list.addEventListener( 'error', onImageError, true );
		block.appendChild( list );
		if ( picker ) { block.appendChild( picker.bar ); }
		state.els.thread.appendChild( block );
		return block;
	}

	/* ---------------------------- comparison ----------------------------- */
	// 1.4.0: two to four products side by side from the store's own specs. The
	// server sends the table as a `comparison` event, either because the shopper
	// asked in the chat (compare_products) or pressed "השווה" on the cards here.

	var CMP_MAX = 4;

	function comparePicker() {
		var chosen = [];
		var boxes = [];
		var bar = document.createElement( 'div' );
		bar.className = 'semantix-cmp-bar';
		var button = document.createElement( 'button' );
		button.type = 'button';
		button.className = 'semantix-cmp-go';
		bar.appendChild( button );
		function refresh() {
			bar.classList.toggle( 'is-shown', chosen.length > 0 );
			button.disabled = chosen.length < 2;
			button.textContent = chosen.length < 2 ? 'בחר עוד דגם להשוואה' : 'השווה (' + chosen.length + ')';
			boxes.forEach( function ( box ) { box.disabled = ! box.checked && chosen.length >= CMP_MAX; } );
		}
		button.addEventListener( 'click', function () {
			if ( chosen.length < 2 || state.conciergeBusy ) { return; }
			var picked = chosen.slice();
			abEvent( 'compare_button', { product_ids: picked.map( function ( p ) { return String( p.product_id ); } ) } );
			sendConciergeTurn( null, null, {
				compare: picked.map( function ( p ) { return String( p.product_id ); } ),
				label: 'השווה: ' + picked.map( function ( p ) { return p.name || ''; } ).join( ' מול ' )
			} );
			chosen = [];
			boxes.forEach( function ( box ) { box.checked = false; } );
			refresh();
		} );
		refresh();
		return {
			bar: bar,
			wrap: function ( node, p ) {
				var item = document.createElement( 'div' );
				item.className = 'semantix-cmp-item';
				item.appendChild( node );
				var label = document.createElement( 'label' );
				label.className = 'semantix-cmp-pick';
				var box = document.createElement( 'input' );
				box.type = 'checkbox';
				box.addEventListener( 'change', function () {
					chosen = chosen.filter( function ( c ) { return c !== p; } );
					if ( box.checked ) { chosen.push( p ); }
					refresh();
				} );
				boxes.push( box );
				label.appendChild( box );
				label.appendChild( document.createTextNode( 'השווה' ) );
				item.appendChild( label );
				return item;
			}
		};
	}

	function cmpPriceHtml( p ) {
		if ( ! hasValue( p.price ) ) { return ''; }
		var symbol = escapeHtml( CFG.currencySymbol || '₪' );
		var regular = parseFloat( String( p.regular_price || '' ).replace( /,/g, '' ) );
		var now = parseFloat( String( p.price ).replace( /,/g, '' ) );
		var onSale = ! isNaN( regular ) && ! isNaN( now ) && regular > now;
		return '<span class="semantix-cmp-price">' + ( onSale ? '<del>' + symbol + fmtPrice( p.regular_price ) + '</del>' : '' ) +
			'<ins>' + symbol + fmtPrice( p.price ) + '</ins></span>';
	}

	function cmpProductHtml( p, withLink ) {
		var image = p.image || CFG.fallbackImage || '';
		return '<a class="semantix-cmp-product" href="' + escapeAttr( p.url || '#' ) + '" data-semantix-pid="' + escapeAttr( p.product_id ) + '">' +
			'<span class="semantix-cmp-media">' + ( image ? '<img src="' + escapeAttr( image ) + '" alt="" loading="lazy">' : '' ) + '</span>' +
			'<span class="semantix-cmp-name">' + escapeHtml( p.name || '' ) + '</span>' +
			cmpPriceHtml( p ) +
			( p.in_stock === false ? '<span class="semantix-cmp-oos">אזל מהמלאי</span>' : '' ) +
			( withLink ? '<span class="semantix-cmp-view">לצפייה במוצר</span>' : '' ) +
		'</a>';
	}

	// Product links in a comparison report like any concierge card click.
	function wireComparisonLinks( root, products ) {
		var byId = {};
		products.forEach( function ( p ) { byId[ String( p.product_id ) ] = p; } );
		Array.prototype.forEach.call( root.querySelectorAll( '.semantix-cmp-product' ), function ( link ) {
			var p = byId[ link.getAttribute( 'data-semantix-pid' ) ];
			if ( p ) { link.semantixProduct = { id: p.product_id, name: p.name, url: p.url }; }
		} );
		if ( TRACK_CLICKS ) {
			root.addEventListener( 'click', onCardClick );
			root.addEventListener( 'auxclick', onCardClick );
		}
		root.addEventListener( 'click', function ( e ) {
			var node = e.target;
			while ( node && node !== root && ! node.semantixProduct ) { node = node.parentNode; }
			if ( node && node.semantixProduct ) {
				abEvent( 'product_clicked', { product_id: node.semantixProduct.id, source: 'comparison' } );
				flushAbEvents();
			}
		} );
		root.addEventListener( 'error', onImageError, true );
	}

	function cmpValueHtml( row, index ) {
		var value = row.values[ index ];
		var empty = value === null || value === undefined || value === '';
		return '<span class="semantix-cmp-value' + ( row.best === index ? ' is-best' : '' ) + ( empty ? ' is-empty' : '' ) + ( ! empty && String( value ).length > 120 ? ' is-long' : '' ) + '">' +
			escapeHtml( empty ? '—' : value ) + '</span>';
	}

	// The panel's summary: the products, then the rows that decide between them.
	function renderComparison( payload ) {
		var products = ( payload && payload.products || [] ).filter( function ( p ) { return p && p.product_id; } );
		if ( products.length < 2 ) { return null; }
		var rows = payload.rows || [];
		var byKey = {};
		rows.forEach( function ( r ) { byKey[ r.key ] = r; } );
		var summary = ( payload.summary || [] ).map( function ( key ) { return byKey[ key ]; } ).filter( Boolean );
		products.forEach( function ( p ) { state.conciergeProducts.add( String( p.product_id ) ); } );

		var block = document.createElement( 'section' );
		block.className = 'semantix-cmp';
		block.style.setProperty( '--semantix-cmp-cols', String( products.length ) );
		var html = '<div class="semantix-cmp-title">השוואת דגמים</div>' +
			'<div class="semantix-cmp-products">' + products.map( function ( p ) { return cmpProductHtml( p, false ); } ).join( '' ) + '</div>';
		if ( summary.length ) {
			html += '<div class="semantix-cmp-rows">' + summary.map( function ( row ) {
				return '<div class="semantix-cmp-row"><div class="semantix-cmp-label">' + escapeHtml( row.label ) + '</div>' +
					'<div class="semantix-cmp-values">' + products.map( function ( p, i ) { return cmpValueHtml( row, i ); } ).join( '' ) + '</div></div>';
			} ).join( '' ) + '</div>';
		} else {
			html += '<p class="semantix-cmp-same">במפרט המרכזי אין הבדל בין הדגמים.</p>';
		}
		var total = rows.length + ( payload.more || [] ).length;
		html += '<button type="button" class="semantix-cmp-expand">הצג את כל המפרט' + ( total ? ' (' + total + ' שורות)' : '' ) + '</button>';
		block.innerHTML = html;
		wireComparisonLinks( block, products );
		block.querySelector( '.semantix-cmp-expand' ).addEventListener( 'click', function () {
			abEvent( 'comparison_expanded', { product_ids: products.map( function ( p ) { return String( p.product_id ); } ) } );
			openComparisonFull( payload, products );
		} );
		abEvent( 'comparison_shown', { product_ids: products.map( function ( p ) { return String( p.product_id ); } ) } );
		return block;
	}

	var cmpFull = null;

	function closeComparisonFull() {
		if ( ! cmpFull ) { return; }
		document.removeEventListener( 'keydown', cmpFull.onKey, true );
		cmpFull.overlay.remove();
		document.documentElement.classList.remove( 'semantix-cmp-locked' );
		if ( cmpFull.returnFocus && cmpFull.returnFocus.focus ) { cmpFull.returnFocus.focus(); }
		cmpFull = null;
	}

	// The full sheet: every spec, grouped, with "only differences" on by default.
	function openComparisonFull( payload, products ) {
		closeComparisonFull();
		var n = products.length;
		var groups = [];
		var byGroup = {};
		( payload.rows || [] ).forEach( function ( row ) {
			if ( ! byGroup[ row.group ] ) { byGroup[ row.group ] = { label: row.groupLabel || row.group, rows: [] }; groups.push( byGroup[ row.group ] ); }
			byGroup[ row.group ].rows.push( row );
		} );
		if ( ( payload.more || [] ).length ) {
			groups.push( { label: 'מפרט נוסף', rows: payload.more, collapsed: true } );
		}
		function rowHtml( row ) {
			return '<tr class="semantix-cmp-tr' + ( row.differs ? ' is-diff' : ' is-same' ) + '"><th scope="row">' + escapeHtml( row.label ) + '</th>' +
				products.map( function ( p, i ) { return '<td>' + cmpValueHtml( row, i ) + '</td>'; } ).join( '' ) + '</tr>';
		}
		var body = groups.map( function ( group ) {
			var differs = group.rows.some( function ( r ) { return r.differs; } );
			return '<tbody class="semantix-cmp-group' + ( group.collapsed ? ' is-collapsed' : '' ) + ( differs ? '' : ' is-all-same' ) + '">' +
				'<tr class="semantix-cmp-group-head"><th colspan="' + ( n + 1 ) + '"><button type="button" aria-expanded="' + ( group.collapsed ? 'false' : 'true' ) + '">' +
				escapeHtml( group.label ) + '<span class="semantix-cmp-count">' + group.rows.length + '</span></button></th></tr>' +
				group.rows.map( rowHtml ).join( '' ) + '</tbody>';
		} ).join( '' );

		var overlay = document.createElement( 'div' );
		overlay.className = 'semantix-cmp-full is-only-diff';
		overlay.setAttribute( 'role', 'dialog' );
		overlay.setAttribute( 'aria-modal', 'true' );
		overlay.setAttribute( 'aria-label', 'השוואת דגמים' );
		overlay.style.setProperty( '--semantix-cmp-cols', String( n ) );
		overlay.innerHTML = '<div class="semantix-cmp-sheet">' +
			'<div class="semantix-cmp-top"><strong>השוואת דגמים</strong>' +
				'<label class="semantix-cmp-only"><input type="checkbox" checked> רק הבדלים</label>' +
				'<button type="button" class="semantix-cmp-close" aria-label="סגירה">×</button></div>' +
			'<div class="semantix-cmp-scroll"><table class="semantix-cmp-table">' +
				'<thead><tr><th class="semantix-cmp-corner"></th>' + products.map( function ( p ) { return '<th>' + cmpProductHtml( p, true ) + '</th>'; } ).join( '' ) + '</tr></thead>' +
				body + '</table></div></div>';
		document.body.appendChild( overlay );
		document.documentElement.classList.add( 'semantix-cmp-locked' );
		wireComparisonLinks( overlay, products );

		overlay.querySelector( '.semantix-cmp-only input' ).addEventListener( 'change', function ( e ) {
			overlay.classList.toggle( 'is-only-diff', e.target.checked );
		} );
		Array.prototype.forEach.call( overlay.querySelectorAll( '.semantix-cmp-group-head button' ), function ( button ) {
			button.addEventListener( 'click', function () {
				var group = button.closest( 'tbody' );
				var collapsed = group.classList.toggle( 'is-collapsed' );
				button.setAttribute( 'aria-expanded', collapsed ? 'false' : 'true' );
			} );
		} );
		// Free-text cells (a battery paragraph) open on a tap instead of stretching the row.
		overlay.querySelector( '.semantix-cmp-table' ).addEventListener( 'click', function ( e ) {
			var cell = e.target.closest && e.target.closest( '.semantix-cmp-value.is-long' );
			if ( cell ) { cell.classList.toggle( 'is-open' ); }
		} );
		var close = overlay.querySelector( '.semantix-cmp-close' );
		close.addEventListener( 'click', closeComparisonFull );
		overlay.addEventListener( 'click', function ( e ) { if ( e.target === overlay ) { closeComparisonFull(); } } );
		var onKey = function ( e ) { if ( e.key === 'Escape' ) { e.stopPropagation(); closeComparisonFull(); } };
		document.addEventListener( 'keydown', onKey, true );
		cmpFull = { overlay: overlay, onKey: onKey, returnFocus: document.activeElement };
		close.focus();
	}

	// One line above the conversation that says why the panel opened.
	function introText( reason ) {
		if ( reason === 'known_weak' ) { return CFG.conciergeKnownWeakText || CFG.conciergeIntroText || ''; }
		if ( reason === 'rephrased' ) { return CFG.conciergeRephrasedText || CFG.conciergeIntroText || ''; }
		if ( reason === 'consultative' ) { return CFG.conciergeConsultativeText || 'שאלה טובה. בוא נבחר יחד את מה שהכי מתאים לך.'; }
		return CFG.conciergeIntroText || '';
	}

	// Opened by the search itself: the server's trigger (no results, out of
	// stock, a known non-converting query) or a rephrased repeat search.
	function startConcierge( trigger ) {
		if ( ! state.panel ) { return; }
		state.conciergeTrigger = trigger;
		state.conversationId = trigger.conversation_id || null;
		state.els.thread.textContent = '';
		if ( panelClosedForTab() ) {
			// Closed earlier in this tab: offer it from the edge tab instead.
			updateWidget();
			state.pendingTrigger = trigger;
			return;
		}
		if ( state.conversationId ) {
			saveConversationTurn( 'system', 'concierge_started', { trigger: trigger, query: query } );
		}
		var intro = document.createElement( 'div' );
		intro.className = 'semantix-cx-intro';
		intro.textContent = introText( trigger.reason );
		if ( intro.textContent ) { state.els.thread.appendChild( intro ); }
		openPanel( trigger.reason );
		sendConciergeTurn( null, trigger );
	}

	// Reply buttons under an answer (Garmin server, 1.4.6): what the shopper would likely send next. A tap sends
	// the button's text as their message; the buttons leave as soon as any next turn starts.
	function clearConciergeChips() {
		Array.prototype.forEach.call( state.els.thread.querySelectorAll( '.semantix-cx-chips' ), function ( box ) { box.remove(); } );
	}
	function renderConciergeChips( items ) {
		items = ( items || [] ).filter( function ( item ) { return typeof item === 'string' && item.trim(); } ).slice( 0, 4 );
		if ( items.length < 2 ) { return; }
		var box = document.createElement( 'div' );
		box.className = 'semantix-cx-chips';
		items.forEach( function ( item ) {
			var chip = document.createElement( 'button' );
			chip.type = 'button';
			chip.className = 'semantix-cx-chip font-text';
			chip.textContent = item;
			chip.addEventListener( 'click', function () {
				if ( state.conciergeBusy ) { return; }
				abEvent( 'concierge_suggestion_clicked', { text: item, offered: items } );
				sendConciergeTurn( item, null );
			} );
			box.appendChild( chip );
		} );
		state.els.thread.appendChild( box );
		state.els.thread.scrollTop = state.els.thread.scrollHeight;
	}

	function sendConciergeTurn( message, trigger, options ) {
		options = options || {};
		if ( state.conciergeBusy ) { return; }
		clearConciergeChips();
		markHadConversation();
		state.conciergeBusy = true;
		state.els.input.disabled = true;
		state.els.compose.querySelector( 'button' ).disabled = true;
		if ( message ) { cxBubble( 'user', message ); }
		else if ( options.label ) { cxBubble( 'user', options.label ); }

		var request = { session_id: sessionId() };
		if ( options.compare ) { request.compare = options.compare; }
		if ( state.conversationId ) { request.conversation_id = state.conversationId; }
		if ( message ) { request.message = message; }
		if ( trigger ) {
			request.trigger = { reason: trigger.reason, query: trigger.query, product_ids: trigger.product_ids || [] };
			if ( trigger.previous_query ) { request.trigger.previous_query = trigger.previous_query; }
			if ( trigger.early ) { request.trigger.early = true; }
		}

		var thinking = cxThinking();
		var skeleton = cxSkeleton();
		var cardsBlock = null;
		var comparisonBlock = null;
		var searchStatus = options.compare ? 'משווה את המפרט הטכני…' : cxSearchStatus( message || ( trigger && trigger.query ) );
		var fillerTimer = null;
		var answer = null;
		var answerText = '';
		var finalAnswerText = '';
		var turnProducts = [];
		var turnSuggestions = null;
		function rememberTurnProducts( products ) {
			( products || [] ).forEach( function ( product ) { turnProducts.push( product ); } );
		}
		function setStatus( text, fillerIndex ) {
			window.clearTimeout( fillerTimer );
			if ( ! thinking ) { return; }
			thinking.querySelector( 'span' ).textContent = text;
			fillerIndex = fillerIndex || 0;
			if ( fillerIndex < CX_STATUS_FILLERS.length ) {
				fillerTimer = window.setTimeout( function () {
					setStatus( CX_STATUS_FILLERS[ fillerIndex ], fillerIndex + 1 );
				}, CX_STATUS_STEP_MS );
			}
		}
		function stopThinking() {
			window.clearTimeout( fillerTimer );
			if ( thinking ) { thinking.remove(); thinking = null; }
		}
		function stopSkeleton() {
			if ( skeleton ) { skeleton.remove(); skeleton = null; }
		}
		// Text and status stay above the cards, whichever of them arrives first.
		function placeAboveCards( element ) {
			var anchor = cardsBlock || skeleton;
			if ( anchor ) { state.els.thread.insertBefore( element, anchor ); }
		}
		function showCards() {
			if ( cardsBlock ) { return; }
			cardsBlock = renderConciergeProducts( turnProducts );
			if ( ! cardsBlock ) { return; }
			if ( skeleton ) { state.els.thread.insertBefore( cardsBlock, skeleton ); }
			stopSkeleton();
			revealConciergeProducts( cardsBlock );
		}
		// The comparison stands where the cards would: the answer's text goes above it.
		function showComparison( payload ) {
			if ( comparisonBlock ) { return; }
			comparisonBlock = renderComparison( payload );
			if ( ! comparisonBlock ) { return; }
			rememberTurnProducts( payload.products );
			if ( skeleton ) { state.els.thread.insertBefore( comparisonBlock, skeleton ); }
			else { state.els.thread.appendChild( comparisonBlock ); }
			stopSkeleton();
			if ( ! cardsBlock ) { cardsBlock = comparisonBlock; }
			revealConciergeProducts( comparisonBlock );
		}
		function onToolStart( payload ) {
			if ( payload.tool === 'search_catalog' ) {
				searchStatus = payload.query ? cxSearchStatus( payload.query ) : searchStatus;
				setStatus( searchStatus );
			} else if ( payload.tool === 'get_product' ) {
				setStatus( 'בודק את פרטי המוצרים…' );
			} else if ( payload.tool === 'find_alternatives' ) {
				setStatus( 'מחפש חלופות במלאי…' );
			} else if ( payload.tool === 'present_products' ) {
				setStatus( 'בוחר את המוצרים המתאימים לך…' );
			} else if ( payload.tool === 'compare_products' ) {
				setStatus( 'משווה את המפרט הטכני…' );
			}
		}
		setStatus( searchStatus );

		fetch( CFG.apiBase + '/concierge/chat', {
			method: 'POST', headers: headers(), body: JSON.stringify( request )
		} ).then( function ( response ) {
			if ( ! response.ok ) { return response.text().then( function ( text ) { throw new Error( text || 'HTTP ' + response.status ); } ); }
			if ( ( response.headers.get( 'content-type' ) || '' ).indexOf( 'text/event-stream' ) === -1 ) {
				return response.json().then( function ( data ) {
					stopThinking();
					state.conversationId = data.conversation_id || state.conversationId;
					finalAnswerText = data.reply || data.error || '';
					cxBubble( data.error ? 'error' : 'agent', finalAnswerText );
					if ( data.comparison ) { showComparison( data.comparison ); }
					else { rememberTurnProducts( data.products ); }
					if ( ! data.error ) { turnSuggestions = data.suggestions || null; }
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
						if ( eventMatch[ 1 ] === 'tool_start' ) { onToolStart( payload ); }
						if ( eventMatch[ 1 ] === 'tool_end' && payload.tool === 'search_catalog' && payload.count > 0 ) {
							setStatus( 'מצאתי ' + payload.count + ' מוצרים, משווה ביניהם…' );
						}
						if ( eventMatch[ 1 ] === 'comparison' ) {
							showComparison( payload );
							setStatus( 'מסכם את ההבדלים…' );
						}
						if ( eventMatch[ 1 ] === 'tool_end' && payload.tool === 'present_products' ) {
							rememberTurnProducts( payload.products );
							setStatus( 'מכין לך המלצה…' );
							showCards();
						}
						if ( eventMatch[ 1 ] === 'text' ) {
							stopThinking();
							if ( ! answer ) { answer = cxBubble( 'agent', '' ); placeAboveCards( answer ); }
							answerText += payload.text || ''; renderConciergeText( answer, answerText );
							if ( ! cardsBlock ) { state.els.thread.scrollTop = state.els.thread.scrollHeight; }
						}
						if ( eventMatch[ 1 ] === 'suggestions' ) { turnSuggestions = payload.items || null; }
						if ( eventMatch[ 1 ] === 'text_reset' ) {
							answerText = '';
							if ( answer ) { answer.remove(); answer = null; }
							// The agent threw that text away and is still working.
							if ( ! thinking ) { thinking = cxThinking(); placeAboveCards( thinking ); setStatus( 'מכין לך המלצה…' ); }
						}
						if ( eventMatch[ 1 ] === 'error' ) {
							turnSuggestions = null;
							stopThinking();
							stopSkeleton();
							cxBubble( 'error', payload.message || CFG.conciergeErrorText || 'Something went wrong. Please try again.' );
						}
					} );
					return read();
				} );
			}
			return read();
		} ).catch( function () {
			stopThinking();
			stopSkeleton();
			cxBubble( 'error', CFG.conciergeConnectErrorText || "Couldn't connect right now. Please try again." );
		} ).then( function () {
			stopThinking();
			finalAnswerText = finalAnswerText || answerText;
			if ( message ) { saveConversationTurn( 'user', message, { query: query } ); }
			else if ( options.label ) { saveConversationTurn( 'user', options.label, { compare: options.compare } ); }
			else if ( trigger ) { saveConversationTurn( 'system', 'concierge_trigger', { trigger: trigger, query: query } ); }
			if ( finalAnswerText ) { saveConversationTurn( 'assistant', finalAnswerText, { products: turnProducts } ); }
			// A reply that isn't streamed brings its cards only now.
			showCards();
			stopSkeleton();
			if ( cardsBlock ) { revealConciergeProducts( cardsBlock ); }
			if ( turnSuggestions && finalAnswerText ) { renderConciergeChips( turnSuggestions ); }
			state.conciergeBusy = false;
			state.els.input.disabled = false;
			state.els.compose.querySelector( 'button' ).disabled = false;
			if ( panelOpen() ) { state.els.input.focus(); }
		} );
	}

	/* ------------------- shopper-started concierge --------------------- */
	// The server only opens the concierge on its own for searches it judges
	// lost. These two entry points let a shopper open it from any results page:
	// the prompt bar under the grid, and the nudge that pops up when a search
	// gets no result click within the configured delay.

	function promptText() {
		return CFG.conciergePromptText || 'לא מצאת את מה שרצית? תכתוב כאן ונעזור לך!';
	}

	function buildPromptForm( className, source ) {
		var form = document.createElement( 'form' );
		form.className = className;
		// `font-text` is the theme's own text-font class (the product cards use it).
		form.innerHTML =
			'<span class="semantix-cx-prompt-tag font-text" aria-hidden="true">✦ AI</span>' +
			'<p class="semantix-cx-prompt-title font-text"></p>' +
			'<div class="semantix-cx-prompt-row">' +
				'<input class="font-text" type="text" maxlength="1000" autocomplete="off">' +
				'<button class="font-text" type="submit"></button>' +
			'</div>';
		form.querySelector( '.semantix-cx-prompt-title' ).textContent = promptText();
		var input = form.querySelector( 'input' );
		input.setAttribute( 'placeholder', CFG.conciergePromptPlaceholder || '' );
		input.setAttribute( 'aria-label', promptText() );
		var button = form.querySelector( 'button' );
		button.textContent = CFG.conciergePromptButtonText || 'שלח';
		stabilizePromptControls( input, button );
		// Starting to type is engagement too: no nudge on top of a shopper who is
		// already asking the concierge.
		input.addEventListener( 'focus', function () {
			if ( source === 'bar' ) { state.engaged = true; cancelNudge(); }
		} );
		form.addEventListener( 'submit', function ( e ) {
			e.preventDefault();
			var message = input.value.trim();
			if ( ! message ) { input.focus(); return; }
			input.value = '';
			abEvent( source === 'nudge' ? 'nudge_submitted' : 'prompt_bar_submitted' );
			openConciergeFromShopper( message, source );
		} );
		return form;
	}

	// Square, full-bordered input joined to a solid black button: the store's
	// own form-control look, pinned so theme button/input styles can't win.
	function stabilizePromptControls( input, button ) {
		var inputStyle = {
			height: '50px', background: '#fff', color: '#000', border: '1px solid #cfcfcf',
			'border-inline-end': '0', 'border-radius': '0', padding: '0 14px', margin: '0',
			'box-shadow': 'none', outline: 'none', opacity: '1'
		};
		var buttonStyle = {
			height: '50px', 'min-width': '96px', padding: '0 24px', margin: '0', border: '0',
			'border-radius': '0', background: '#000', color: '#fff', 'font-size': '18px',
			'font-weight': '700', 'line-height': '50px', 'text-transform': 'none',
			'letter-spacing': '0', transform: 'none', 'box-shadow': 'none'
		};
		Object.keys( inputStyle ).forEach( function ( prop ) { input.style.setProperty( prop, inputStyle[ prop ], 'important' ); } );
		Object.keys( buttonStyle ).forEach( function ( prop ) { button.style.setProperty( prop, buttonStyle[ prop ], 'important' ); } );
		input.addEventListener( 'focus', function () { input.style.setProperty( 'border-color', '#000', 'important' ); } );
		input.addEventListener( 'blur', function () { input.style.setProperty( 'border-color', '#cfcfcf', 'important' ); } );
		// Hover has to be set inline too: the pinned background outranks any stylesheet.
		button.addEventListener( 'mouseenter', function () { button.style.setProperty( 'background', '#333', 'important' ); } );
		button.addEventListener( 'mouseleave', function () { button.style.setProperty( 'background', '#000', 'important' ); } );
	}

	// The widget's look is pinned inline with !important, so no theme or
	// page builder stylesheet can restyle it. Sizes follow the viewport.
	function stabilizeWidget( widget ) {
		var tag = widget.querySelector( '.semantix-cx-widget-tag' );
		var label = widget.querySelector( '.semantix-cx-widget-label' );
		var rtl = widget.getAttribute( 'dir' ) !== 'ltr';
		function pin( el, props ) {
			Object.keys( props ).forEach( function ( k ) { el.style.setProperty( k, props[ k ], 'important' ); } );
		}
		function layout() {
			var small = window.innerWidth < 768;
			var edge = small ? '12px' : '24px';
			// Bottom clears the site's "העדפות ההסכמה שלי" consent button.
			var rise = small ? '76px' : '90px';
			pin( widget, {
				position: 'fixed', right: edge, bottom: rise, left: 'auto', top: 'auto', 'z-index': '99998',
				'align-items': 'stretch', gap: '0', height: small ? '44px' : '52px', width: 'auto',
				'min-width': '0', 'min-height': '0', 'max-width': 'none', margin: '0',
				padding: rtl ? ( small ? '0 0 0 14px' : '0 0 0 20px' ) : ( small ? '0 14px 0 0' : '0 20px 0 0' ),
				border: '1px solid #000', 'border-radius': '0', background: '#fff', color: '#000',
				'box-shadow': '0 8px 24px rgba(0,0,0,.18)', visibility: 'visible',
				cursor: 'pointer', overflow: 'hidden', 'text-align': 'start', 'text-transform': 'none',
				'text-decoration': 'none', 'letter-spacing': '0', 'line-height': '1', 'font-size': '0',
				'flex-direction': 'row', 'box-sizing': 'border-box', direction: rtl ? 'rtl' : 'ltr'
			} );
			var cut = rtl ? 'polygon(0 0, 100% 0, 100% 100%, 14px 100%)' : 'polygon(0 0, 100% 0, calc(100% - 14px) 100%, 0 100%)';
			pin( tag, {
				display: 'inline-flex', 'align-items': 'center', margin: '0', border: '0', 'border-radius': '0',
				padding: rtl ? ( small ? '0 10px 0 20px' : '0 14px 0 24px' ) : ( small ? '0 20px 0 10px' : '0 24px 0 14px' ),
				background: '#86cdf2', color: '#000', 'font-size': small ? '14px' : '16px', 'font-weight': '700',
				'line-height': '1', 'white-space': 'nowrap', 'letter-spacing': '0', 'text-transform': 'none',
				'clip-path': cut, '-webkit-clip-path': cut
			} );
			pin( label, {
				display: 'inline-flex', 'align-items': 'center', margin: '0', padding: '0', border: '0',
				'padding-inline-start': small ? '10px' : '12px', background: 'transparent', color: '#000',
				'font-size': small ? '16px' : '18px', 'font-weight': '700', 'line-height': '1',
				'white-space': 'nowrap', 'letter-spacing': '0', 'text-transform': 'none'
			} );
		}
		layout();
		window.addEventListener( 'resize', layout );
		// Hover lift: inline too, so the pinned shadow can change.
		function lift( on ) {
			widget.style.setProperty( 'box-shadow', on ? '0 12px 28px rgba(0,0,0,.24)' : '0 8px 24px rgba(0,0,0,.18)', 'important' );
			widget.style.transform = on ? 'translateY(-2px)' : '';
		}
		widget.addEventListener( 'mouseenter', function () { lift( true ); } );
		widget.addEventListener( 'mouseleave', function () { lift( false ); } );
		widget.addEventListener( 'focus', function () { lift( true ); } );
		widget.addEventListener( 'blur', function () { lift( false ); } );
	}

	function shownProductIds() {
		if ( SITE_ONLY ) { return CFG.pageProductId ? [ String( CFG.pageProductId ) ] : []; }
		return state.all.slice( 0, 6 ).map( function ( p ) { return String( storeId( p ) || '' ); } ).filter( Boolean );
	}

	function openConciergeFromShopper( message, source ) {
		if ( ! state.panel ) { return; }
		// Asking is the opposite of closing: let the panel open again on its own.
		try { window.sessionStorage.removeItem( PANEL_CLOSED_KEY ); } catch ( e ) {}
		// Continue a conversation already on screen; otherwise start a fresh one.
		var fresh = ! state.conversationId && ! state.els.thread.childNodes.length;
		if ( fresh ) { state.conciergeTrigger = { reason: 'shopper_' + source, query: query }; }
		openPanel( 'shopper_' + source );
		if ( state.conciergeBusy ) {
			// A turn is still streaming: leave the message ready to send after it.
			state.els.input.value = message;
			return;
		}
		// The trigger gives the model the search and what the shopper was shown.
		// Its reason is ours, not one of the server's, so the server drops it and
		// answers the shopper's own message instead of a canned opener.
		sendConciergeTurn( message, fresh ? { reason: state.conciergeTrigger.reason, query: query, product_ids: shownProductIds() } : null );
	}

	function onGridEngage( e ) {
		if ( e.type === 'auxclick' && e.button !== 1 ) { return; }
		if ( ! cardProduct( e.target ) ) { return; }
		state.engaged = true;
		markRecentSearchClicked();
		cancelNudge();
		hideNudge();
	}

	function nudgeDismissed() {
		try { return window.sessionStorage.getItem( NUDGE_DISMISSED_KEY ) === query; } catch ( e ) { return false; }
	}

	function armNudge() {
		if ( ! NUDGE_ON || state.engaged || state.nudgeShown || nudgeDismissed() ) { return; }
		var seconds = parseInt( CFG.conciergeNudgeDelay, 10 );
		if ( isNaN( seconds ) || seconds < 3 ) { seconds = 8; }
		cancelNudge();
		state.nudgeTimer = window.setTimeout( function () {
			state.nudgeTimer = null;
			// Time spent on another tab isn't time spent not finding anything: wait
			// until the shopper is looking at the page again.
			if ( document.hidden ) {
				var onVisible = function () {
					if ( document.hidden ) { return; }
					document.removeEventListener( 'visibilitychange', onVisible );
					armNudge();
				};
				document.addEventListener( 'visibilitychange', onVisible );
				return;
			}
			showNudge();
		}, seconds * 1000 );
	}

	function cancelNudge() {
		if ( state.nudgeTimer ) { window.clearTimeout( state.nudgeTimer ); state.nudgeTimer = null; }
	}

	function showNudge() {
		if ( state.engaged || state.nudgeShown || panelOpen() ) { return; }
		state.nudgeShown = true;
		var nudge = document.createElement( 'aside' );
		nudge.className = 'semantix-cx-nudge';
		nudge.setAttribute( 'dir', state.els.container.getAttribute( 'dir' ) || 'rtl' );
		nudge.setAttribute( 'role', 'dialog' );
		nudge.setAttribute( 'aria-label', promptText() );
		var close = document.createElement( 'button' );
		close.type = 'button';
		close.className = 'semantix-cx-nudge-close';
		close.setAttribute( 'aria-label', 'Close' );
		stabilizeCloseButton( close );
		close.addEventListener( 'click', function () {
			try { window.sessionStorage.setItem( NUDGE_DISMISSED_KEY, query ); } catch ( e ) {}
			abEvent( 'nudge_dismissed' );
			hideNudge();
		} );
		nudge.appendChild( close );
		nudge.appendChild( buildPromptForm( 'semantix-cx-prompt semantix-cx-prompt--nudge', 'nudge' ) );
		document.body.appendChild( nudge );
		state.nudge = nudge;
		updateWidget();
		abEvent( 'nudge_shown' );
		window.requestAnimationFrame( function () { nudge.classList.add( 'is-open' ); } );
	}

	function hideNudge() {
		if ( ! state.nudge ) { return; }
		var nudge = state.nudge;
		state.nudge = null;
		nudge.classList.remove( 'is-open' );
		// Back to the widget once the pop-up has slid away.
		window.setTimeout( updateWidget, 260 );
		window.setTimeout( function () { if ( nudge.parentNode ) { nudge.parentNode.removeChild( nudge ); } }, 250 );
	}

	/* --------------------- rephrased repeat searches ------------------- */
	// The tab keeps its last few searches. A new one that says nearly the same
	// thing as one from the last few minutes, with no result clicked in
	// between, is a shopper who didn't find it the first time.

	var HEB_FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };

	function normalizeQuery( q ) {
		return String( q || '' ).toLowerCase()
			.replace( /[֑-ׇ]/g, '' )                 // niqqud and cantillation
			.replace( /[ךםןףץ]/g, function ( c ) { return HEB_FINALS[ c ]; } )
			.replace( /["'`׳״]/g, '' )
			.replace( /[^\p{L}\p{N}]+/gu, ' ' )
			.trim();
	}

	// Hebrew glues ו/ה/ב/ל/מ/ש/כ onto the next word ("לריצה" ~ "ריצה"), so a
	// leading one comes off when enough of the word is left to mean something.
	function queryTokens( q ) {
		return normalizeQuery( q ).split( ' ' ).filter( Boolean ).map( function ( t ) {
			return ( t.length >= 4 && /^[והבלמשכ]/.test( t ) ) ? t.slice( 1 ) : t;
		} );
	}

	function trigrams( q ) {
		var s = ' ' + queryTokens( q ).join( ' ' ) + ' ';
		var out = {};
		for ( var i = 0; i < s.length - 2; i++ ) { out[ s.substr( i, 3 ) ] = true; }
		return Object.keys( out );
	}

	function overlap( a, b ) {
		if ( ! a.length || ! b.length ) { return 0; }
		var set = {}; a.forEach( function ( x ) { set[ x ] = true; } );
		var both = 0; b.forEach( function ( x ) { if ( set[ x ] ) { both++; } } );
		return both;
	}

	function similarQueries( a, b ) {
		var ta = queryTokens( a ), tb = queryTokens( b );
		if ( ta.join( ' ' ) === tb.join( ' ' ) ) { return false; } // same search again (a reload), not a rephrase
		var shared = overlap( ta, tb );
		var jaccard = shared / ( ta.length + tb.length - shared );
		var ga = trigrams( a ), gb = trigrams( b );
		var dice = 2 * overlap( ga, gb ) / ( ga.length + gb.length );
		return jaccard >= 0.5 || dice >= 0.55;
	}

	function readRecentSearches() {
		try {
			var list = JSON.parse( window.sessionStorage.getItem( RECENT_SEARCHES_KEY ) || '[]' );
			return Array.isArray( list ) ? list : [];
		} catch ( e ) { return []; }
	}

	function writeRecentSearches( list ) {
		try { window.sessionStorage.setItem( RECENT_SEARCHES_KEY, JSON.stringify( list.slice( -5 ) ) ); } catch ( e ) {}
	}

	// Called once per results page, before this search is recorded.
	function findRephrasedSearch() {
		var now = Date.now();
		var match = null;
		readRecentSearches().forEach( function ( r ) {
			if ( ! r || r.clicked || now - r.at > REPHRASE_WINDOW_MS ) { return; }
			if ( similarQueries( r.q, query ) ) { match = r.q; }
		} );
		return match;
	}

	function recordRecentSearch() {
		var list = readRecentSearches().filter( function ( r ) { return r && r.q !== query; } );
		list.push( { q: query, at: Date.now(), clicked: false } );
		writeRecentSearches( list );
	}

	function markRecentSearchClicked() {
		var list = readRecentSearches();
		list.forEach( function ( r ) { if ( r && r.q === query ) { r.clicked = true; } } );
		writeRecentSearches( list );
	}

	/* ------------------------------ A/B test -------------------------- */
	// The server decides who sees the concierge (users doc → conciergeExperiment)
	// and records the exposure. A session in the test's treatment arm reports
	// what it did with the component; nothing is reported otherwise.

	var ASSIGNMENT_KEY = 'semantix_cx_assignment';
	var ASSIGNMENT_TTL_MS = 10 * 60 * 1000;

	function fetchAssignment() {
		var off = { show: false, arm: null, experiment_id: null };
		if ( ! truthy( CFG.conciergeEnabled ) ) { return Promise.resolve( off ); }
		try {
			var cached = JSON.parse( window.sessionStorage.getItem( ASSIGNMENT_KEY ) || 'null' );
			if ( cached && cached.session === sessionId() && Date.now() - cached.at < ASSIGNMENT_TTL_MS ) {
				return Promise.resolve( rememberArm( cached.value ) );
			}
		} catch ( e ) {}
		var timeout = new Promise( function ( resolve ) { window.setTimeout( function () { resolve( off ); }, 2500 ); } );
		var request = fetch( CFG.apiBase + '/concierge/assignment?session_id=' + encodeURIComponent( sessionId() ), {
			method: 'GET', headers: headers()
		} ).then( function ( r ) {
			// A server without the A/B endpoint yet: no test is running, show it.
			if ( r.status === 404 ) { return { show: true, arm: null, experiment_id: null }; }
			return r.ok ? r.json() : off;
		} ).then( function ( value ) {
			value = { show: !! ( value && value.show ), arm: value && value.arm || null, experiment_id: value && value.experiment_id || null };
			try { window.sessionStorage.setItem( ASSIGNMENT_KEY, JSON.stringify( { session: sessionId(), at: Date.now(), value: value } ) ); } catch ( e ) {}
			return value;
		} ).catch( function () { return off; } );
		// Unreachable or slow server: the shopper lands in control, never in limbo.
		return Promise.race( [ request, timeout ] ).then( rememberArm );
	}

	function rememberArm( value ) {
		state.abArm = value.arm;
		state.abExperiment = value.experiment_id;
		return value;
	}

	function abEvent( type, extra ) {
		if ( state.abArm !== 'treatment' || ! state.abExperiment ) { return; }
		var event = { type: type, query: query };
		Object.keys( extra || {} ).forEach( function ( k ) { event[ k ] = extra[ k ]; } );
		state.abQueue.push( event );
		if ( state.abQueue.length >= 10 ) { flushAbEvents(); return; }
		if ( ! state.abTimer ) { state.abTimer = window.setTimeout( flushAbEvents, 1500 ); }
	}

	function flushAbEvents() {
		if ( state.abTimer ) { window.clearTimeout( state.abTimer ); state.abTimer = null; }
		if ( ! state.abQueue.length ) { return; }
		var events = state.abQueue.splice( 0, state.abQueue.length );
		try {
			fetch( CFG.apiBase + '/concierge/events', {
				method: 'POST', headers: headers(), keepalive: true,
				body: JSON.stringify( { session_id: sessionId(), experiment_id: state.abExperiment, events: events } )
			} ).catch( function () {} );
		} catch ( e ) {}
	}

	// Product links navigate away: send what's queued before the page goes.
	window.addEventListener( 'pagehide', flushAbEvents );
	document.addEventListener( 'visibilitychange', function () { if ( document.hidden ) { flushAbEvents(); } } );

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
		// modern mode lets trigger metadata and pagination coexist in one response,
		// which is what the concierge handoff below needs.
		var body = { query: query, session_id: sessionId(), modern: true };
		if ( CFG.context ) { body.context = CFG.context; }

		earlyConcierge();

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

				// When the native page query returned zero results, report that
				// separately from the /search query log so the dashboard's zero-search
				// report is populated. The endpoint upserts by session/query, making
				// refreshes harmless.
				if ( truthy( CFG.nativeZero ) ) { try {
					fetch( CFG.apiBase + '/zero-search', {
						method: 'POST',
						headers: headers(),
						body: JSON.stringify( {
							query: query,
							session_id: sessionId(),
							page_url: window.location.href,
							platform: CFG.platform || 'wordpress',
							recovered_count: state.all.length,
							source: CFG.clickSource || 'ai_search',
							timestamp: new Date().toISOString()
						} ),
						keepalive: true
					} ).catch( function () {} );
				} catch ( e ) {} }

				var pag = data.pagination || {};
				finish( pag.hasMore );

				// Who sees the concierge is decided by the server (A/B test), so
				// nothing concierge-related happens before that answer is in.
				state.assignment.then( function ( assignment ) {
					if ( ! assignment.show ) {
						if ( state.els.promptBar ) { state.els.promptBar.remove(); state.els.promptBar = null; }
						recordRecentSearch();
						return;
					}
					state.cxShow = true;
					conciergeAfterSearch( data, result.response );
					updateWidget();
				} );
			} )
			.catch( function ( e ) {
				showLoader( false );
				showError( e.message || 'Search failed' );
			} );
	}

	// 1.4.8: asked together with /search. A request for advice ("שעון ריצה עם מפות"), an unreadable search or a named
	// model that is only sold out opens the chat at once, while the results are still loading (the deep search takes
	// 5-7 s). The server answers open:false unless the store has users.conciergeEarlyOpen.
	function earlyConcierge() {
		if ( ! truthy( CFG.conciergeEnabled ) || looksLikeSku( query ) ) { return; }
		state.assignment.then( function ( assignment ) {
			if ( ! assignment.show ) { return null; }
			return fetch( CFG.apiBase + '/concierge/intent', {
				method: 'POST',
				headers: headers(),
				body: JSON.stringify( { query: query, session_id: sessionId() } )
			} )
				.then( function ( r ) { return r.ok ? r.json() : null; } )
				.then( function ( data ) {
					if ( ! data || ! data.open || ! data.trigger ) { return; }
					// The search's own trigger got there first.
					if ( state.conciergeTrigger || panelOpen() ) { return; }
					state.cxShow = true;
					state.earlyTrigger = data.trigger;
					abEvent( 'concierge_early_opened', { reason: data.trigger.reason, results_loaded: !! state.searchData } );
					startConcierge( data.trigger );
					updateWidget();
				} );
		} ).catch( function () {} );
	}

	function conciergeAfterSearch( data, response ) {
		// The chat already opened from /concierge/intent: the search's trigger would restart it.
		if ( state.earlyTrigger ) {
			recordRecentSearch();
			if ( state.els.promptBar ) { state.els.promptBar.hidden = false; }
			return;
		}
		if ( truthy( CFG.conciergeEnabled ) ) {
			var trigger = data && data.metadata && data.metadata.concierge;
			if ( ! trigger ) {
				var reason = response.headers.get( 'X-Concierge-Trigger' );
				if ( reason ) {
					trigger = {
						reason: reason,
						display: response.headers.get( 'X-Concierge-Display' ) || 'auto',
						conversation_id: response.headers.get( 'X-Concierge-Conversation' ),
						query: query
					};
				}
			}
			// The server had nothing to say about this search on its own, but
			// the shopper is asking the same thing again in other words.
			var previous = ( ! trigger && REPHRASE_ON && ! looksLikeSku( query ) ) ? findRephrasedSearch() : null;
			if ( previous ) {
				trigger = { reason: 'rephrased', query: query, previous_query: previous, product_ids: shownProductIds() };
			}
			recordRecentSearch();
			if ( trigger ) { startConcierge( trigger ); }
		}

		if ( state.els.promptBar ) { state.els.promptBar.hidden = false; }
		// Regular results page (nothing opened the concierge): start the
		// no-click countdown.
		if ( ! panelOpen() && ! state.pendingTrigger ) { armNudge(); }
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

	// Not a search page: just the widget, which opens the concierge.
	function bootSite() {
		state.assignment = fetchAssignment();
		state.els = {};
		buildPanel( document.documentElement.getAttribute( 'dir' ) || ( document.body && document.body.getAttribute( 'dir' ) ) || 'rtl' );
		state.assignment.then( function ( assignment ) {
			if ( ! assignment.show ) { return; }
			state.cxShow = true;
			updateWidget();
		} );
	}

	function boot() {
		if ( SITE_ONLY ) { bootSite(); return; }
		var container = findContainer();
		if ( ! container ) { return; } // No safe place to take over; leave theme as-is.
		rememberQuery( query );
		state.assignment = fetchAssignment();
		buildScaffold( container );
		performSearch();
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', boot );
	} else {
		boot();
	}

} )();
