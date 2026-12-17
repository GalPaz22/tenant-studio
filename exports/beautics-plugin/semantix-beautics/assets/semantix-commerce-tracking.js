/**
 * Site-wide WooCommerce cart and checkout attribution.
 *
 * Every visitor receives a first-party visitor id and every cart/checkout event
 * is reported site-wide. Search pages additionally leave their query in session
 * storage and a cookie so search-assisted activity can be separated from the
 * site's overall commerce funnel.
 */
( function () {
	'use strict';

	var CFG = window.SemantixCommerceTracking || {};
	if ( ! CFG.apiBase || window.__semantix_commerce_tracking_loaded || window.__nrsw_tracking_loaded ) { return; }
	window.__semantix_commerce_tracking_loaded = true;
	// The standalone Semantix audit plugin uses this guard. Sharing it prevents
	// duplicate commerce events if both plugins are ever activated together.
	window.__nrsw_tracking_loaded = true;

	var VISITOR_KEY = 'semantix_visitor_id';
	var SESSION_KEY = 'semantix_session_id';
	var SESSION_COOKIE = 'semantix_sid';
	var LAST_QUERY_KEY = 'semantix_last_search';
	var LAST_QUERY_COOKIE = 'semantix_last_search';
	var ATTRIBUTION_KEY = 'semantix_commerce_attribution';
	var COOKIE_TTL = 30 * 24 * 60 * 60;
	var ATTRIBUTION_TTL = 30 * 24 * 60 * 60 * 1000;
	var DEDUPE_MS = 2500;
	var cachedSessionId = null;
	var lastEventKey = '';
	var lastEventAt = 0;
	var warned = false;

	// Every event reported to Semantix is also pushed to Google's dataLayer as
	// semantix_<name>, so GTM can build tags on it. The reset push stops GTM's
	// merged model from carrying one event's fields into the next.
	function pushDataLayer( name, params ) {
		try {
			var layer = window.dataLayer = window.dataLayer || [];
			layer.push( { semantix: null } );
			layer.push( { event: 'semantix_' + name, semantix: params || {} } );
		} catch ( e ) {}
	}

	function storeProductId( id ) {
		return String( id == null ? '' : id ).trim().replace( /^woo_product_/, '' );
	}

	// Which engine ran the last search ('semantix' | 'native' | 'unknown', null when
	// there is no search) and whether this product was opened from Semantix results
	// (results card or autocomplete suggestion). Cookies are written by the search scripts.
	function searchEngine( query ) {
		if ( ! query ) { return null; }
		var value = readCookie( 'semantix_engine' );
		return value === 'semantix' || value === 'native' ? value : 'unknown';
	}
	function fromSemantix( productId ) {
		var id = storeProductId( productId );
		return !! id && ( readCookie( 'semantix_attr_ids' ) || '' ).split( ',' ).indexOf( id ) !== -1;
	}

	// Confirmed adds, written by the plugin's woocommerce_add_to_cart hook into a
	// short-lived cookie. Read after each add-to-cart response and on page load
	// (a classic form post redirects), pushed once, then the cookie is cleared.
	var DL_COOKIE = 'semantix_bt_dl';
	var DL_SEEN_KEY = 'semantix_bt_dl_seen';
	function flushServerEvents() {
		var raw = readCookie( DL_COOKIE );
		if ( ! raw ) { return; }
		try { document.cookie = DL_COOKIE + '=; path=/; max-age=0; SameSite=Lax'; } catch ( e ) {}
		var events;
		try { events = JSON.parse( raw ); } catch ( e ) { return; }
		if ( ! Array.isArray( events ) ) { return; }
		var seen = [];
		try { seen = JSON.parse( window.sessionStorage.getItem( DL_SEEN_KEY ) || '[]' ) || []; } catch ( e ) {}
		events.forEach( function ( item ) {
			if ( ! item || ! item.event_id || seen.indexOf( item.event_id ) !== -1 ) { return; }
			seen.push( item.event_id );
			pushDataLayer( 'add_to_cart', {
				product_id: storeProductId( item.product_id ),
				variation_id: item.variation_id || '',
				product_name: item.product_name || null,
				quantity: item.quantity || 1,
				price: item.price == null ? null : item.price,
				currency: item.currency || CFG.currency || null,
				search_query: item.search_query || null,
				attribution_source: item.search_query ? 'search' : 'sitewide',
				search_engine: item.search_engine || null,
				semantix_attributed: !! item.semantix_attributed,
				source: 'woocommerce_add_to_cart',
				session_id: item.session_id || sessionId()
			} );
		} );
		try { window.sessionStorage.setItem( DL_SEEN_KEY, JSON.stringify( seen.slice( -50 ) ) ); } catch ( e ) {}
	}

	var ADD_TO_CART_RE = /wc-ajax=add_to_cart|add-to-cart=|\/wc\/store\/(?:v\d+\/)?cart\/(?:add-item|items)/i;
	var BATCH_RE = /\/wc\/store\/(?:v\d+\/)?batch/i;
	var CHECKOUT_RE = /wc-ajax=checkout|\/wc\/store\/(?:v\d+\/)?checkout/i;

	function readCookie( name ) {
		try {
			var match = document.cookie.match( '(?:^|; *)' + name + '=([^;]*)' );
			return match ? decodeURIComponent( match[ 1 ] ) : '';
		} catch ( e ) { return ''; }
	}

	function writeCookie( name, value ) {
		try {
			document.cookie = name + '=' + encodeURIComponent( value ) +
				'; path=/; max-age=' + COOKIE_TTL + '; SameSite=Lax';
		} catch ( e ) {}
	}

	function sessionId() {
		if ( cachedSessionId ) { return cachedSessionId; }
		var candidates = [];
		try { candidates.push( window.localStorage.getItem( VISITOR_KEY ), window.localStorage.getItem( SESSION_KEY ) ); } catch ( e ) {}
		candidates.push( readCookie( SESSION_COOKIE ), window.__semantixVisitorId );
		var candidate = candidates.filter( function ( value ) { return /^vis-[A-Za-z0-9-]{8,180}$/.test( value || '' ); } )[ 0 ];
		cachedSessionId = /^vis-[A-Za-z0-9-]{8,180}$/.test( candidate ) ? candidate :
			'vis-' + Date.now() + '-' + Math.random().toString( 36 ).substr( 2, 9 );
		try {
			window.localStorage.setItem( VISITOR_KEY, cachedSessionId );
			window.localStorage.setItem( SESSION_KEY, cachedSessionId );
		} catch ( e ) {}
		writeCookie( SESSION_COOKIE, cachedSessionId );
		window.__semantixVisitorId = cachedSessionId;
		return cachedSessionId;
	}

	function queryFromUrl() {
		try {
			var params = new URLSearchParams( window.location.search );
			return String( params.get( 's' ) || params.get( 'q' ) || '' ).trim();
		} catch ( e ) { return ''; }
	}

	function rememberQuery() {
		var query = queryFromUrl();
		if ( ! query ) { return; }
		try { window.sessionStorage.setItem( LAST_QUERY_KEY, query ); } catch ( e ) {}
		writeCookie( LAST_QUERY_COOKIE, query );
	}

	function currentQuery() {
		var query = queryFromUrl();
		if ( query ) { return query; }
		try { query = window.sessionStorage.getItem( LAST_QUERY_KEY ) || ''; } catch ( e ) {}
		return String( query || readCookie( LAST_QUERY_COOKIE ) || '' ).trim();
	}

	function headers() {
		var value = { 'Content-Type': 'application/json' };
		if ( CFG.apiKey ) { value['X-API-Key'] = CFG.apiKey; }
		return value;
	}

	function warn( message ) {
		if ( warned || ! window.console || ! window.console.warn ) { return; }
		warned = true;
		window.console.warn( '[Semantix Commerce] ' + message );
	}

	function postDocument( documentData ) {
		var endpoint = String( CFG.apiBase ).replace( /\/$/, '' ) + '/search-to-cart';
		documentData.session_id = documentData.session_id || sessionId();
		documentData.platform = documentData.platform || CFG.platform || 'woocommerce';
		documentData.site_url = documentData.site_url || CFG.siteUrl || window.location.origin;
		documentData.timestamp = documentData.timestamp || new Date().toISOString();

		try {
			return fetch( endpoint, {
				method: 'POST',
				headers: headers(),
				body: JSON.stringify( {
					document: documentData,
					site_url: documentData.site_url,
					platform: documentData.platform
				} ),
				keepalive: true
			} ).then( function ( response ) {
				if ( ! response.ok ) { warn( 'tracking request rejected (HTTP ' + response.status + ')' ); }
				return response;
			} ).catch( function () { warn( 'tracking request failed' ); } );
		} catch ( e ) {
			warn( 'tracking request could not be created' );
			return null;
		}
	}

	function saveAttribution( record ) {
		record.ts = Date.now();
		try { window.localStorage.setItem( ATTRIBUTION_KEY, JSON.stringify( record ) ); } catch ( e ) {}
	}

	function attribution() {
		try {
			var record = JSON.parse( window.localStorage.getItem( ATTRIBUTION_KEY ) || 'null' );
			if ( record && record.session_id === sessionId() && Date.now() - record.ts < ATTRIBUTION_TTL ) { return record; }
			if ( record ) { window.localStorage.removeItem( ATTRIBUTION_KEY ); }
		} catch ( e ) {}
		return null;
	}

	function isDuplicate( key ) {
		var now = Date.now();
		if ( key === lastEventKey && now - lastEventAt < DEDUPE_MS ) { return true; }
		lastEventKey = key;
		lastEventAt = now;
		return false;
	}

	function extractFromBody( body, fields ) {
		if ( ! body ) { return ''; }
		fields = fields || [ 'product_id', 'add-to-cart', 'variation_id', 'id' ];
		try {
			if ( body instanceof FormData || body instanceof URLSearchParams ) {
				for ( var i = 0; i < fields.length; i++ ) {
					if ( body.get( fields[ i ] ) ) { return String( body.get( fields[ i ] ) ); }
				}
			}
			if ( typeof body === 'string' ) {
				try {
					var params = new URLSearchParams( body );
					for ( var p = 0; p < fields.length; p++ ) {
						if ( params.get( fields[ p ] ) ) { return String( params.get( fields[ p ] ) ); }
					}
				} catch ( e ) {}
				try {
					var json = JSON.parse( body );
					for ( var j = 0; j < fields.length; j++ ) {
						if ( json[ fields[ j ] ] ) { return String( json[ fields[ j ] ] ); }
					}
				} catch ( e2 ) {}
			}
			if ( typeof body === 'object' && ! ( body instanceof FormData ) ) {
				for ( var n = 0; n < fields.length; n++ ) {
					if ( body[ fields[ n ] ] ) { return String( body[ fields[ n ] ] ); }
				}
			}
		} catch ( e3 ) {}
		return '';
	}

	function productIdFromUrl( url ) {
		try {
			var parsed = new URL( url, window.location.origin );
			return parsed.searchParams.get( 'add-to-cart' ) || parsed.searchParams.get( 'product_id' ) || '';
		} catch ( e ) { return ''; }
	}

	function quantityFromBody( body ) {
		var quantity = parseInt( extractFromBody( body, [ 'quantity' ] ), 10 );
		return isNaN( quantity ) || quantity < 1 ? 1 : quantity;
	}

	function productName() {
		if ( CFG.productName ) { return CFG.productName; }
		var node = document.querySelector( '.product_title, .entry-title, .woocommerce-loop-product__title' );
		return node ? String( node.textContent || '' ).trim() : '';
	}

	function productPrice() {
		var node = document.querySelector( '.summary .price, .product .price, .woocommerce-Price-amount' );
		if ( ! node ) { return null; }
		var value = parseFloat( String( node.textContent || '' ).replace( /[^\d.,]/g, '' ).replace( /,(?=\d{3}\b)/g, '' ).replace( ',', '.' ) );
		return isNaN( value ) ? null : value;
	}

	// Keep Woo IDs numeric in requests and controls; only analytics uses index IDs.
	function analyticsProductId( value ) {
		var id = String( value == null ? '' : value ).trim();
		var numeric = id.replace( /^woo_product_/, '' );
		var parents = CFG.variationParents || {};
		if ( parents[ numeric ] ) { id = String( parents[ numeric ] ); }
		return /^\d+$/.test( id ) ? 'woo_product_' + id : id;
	}

	function sendCartEvent( productId, quantity, source, url ) {
		var query = currentQuery();
		productId = analyticsProductId( productId || CFG.productId );
		if ( ! productId ) { return; }
		var key = 'add_to_cart|' + productId + '|' + ( query || 'sitewide' );
		if ( isDuplicate( key ) ) { return; }

		var record = {
			event_type: 'add_to_cart',
			session_id: sessionId(),
			search_query: query || null,
			attribution_source: query ? 'search' : 'sitewide',
			product_id: productId,
			product_name: productName() || null,
			product_url: url || window.location.href,
			quantity: quantity || 1,
			price: productPrice(),
			currency: CFG.currency || null,
			source: source || 'woocommerce',
			zero_recovery: false,
			checkout_tracked: false
		};
		saveAttribution( record );
		// Woo's successful add hook has the authoritative parent product ID and
		// quantity. A click/request can fail, so never count that intent as a cart:
		// the server leaves confirmed adds in a cookie for flushServerEvents().
		if ( CFG.serverCartTracking ) { return; }
		pushDataLayer( 'add_to_cart', {
			product_id: storeProductId( productId ),
			product_name: record.product_name,
			quantity: record.quantity,
			price: record.price,
			currency: record.currency,
			search_query: record.search_query,
			attribution_source: record.attribution_source,
			search_engine: searchEngine( record.search_query ),
			semantix_attributed: fromSemantix( productId ),
			source: record.source,
			session_id: record.session_id
		} );
		var payload = Object.assign( {}, record );
		delete payload.checkout_tracked;
		delete payload.ts;
		postDocument( payload );
	}

	function sendCheckoutEvent( source ) {
		var record = attribution() || {
			search_query: currentQuery() || null,
			product_id: '',
			product_name: null,
			product_url: window.location.href,
			checkout_tracked: false
		};
		record.search_query = currentQuery() || record.search_query || null;
		record.session_id = sessionId();
		if ( record.checkout_tracked_at && Date.now() - record.checkout_tracked_at < DEDUPE_MS ) { return; }
		var key = 'checkout_initiated|' + ( record.product_id || '' ) + '|' + ( record.search_query || 'sitewide' );
		if ( isDuplicate( key ) ) { return; }
		delete record.checkout_tracked;
		record.checkout_tracked_at = Date.now();
		saveAttribution( record );
		pushDataLayer( 'checkout', {
			product_id: storeProductId( analyticsProductId( record.product_id ) ),
			product_name: record.product_name || null,
			currency: CFG.currency || null,
			search_query: record.search_query || null,
			attribution_source: record.search_query ? 'search' : 'sitewide',
			search_engine: searchEngine( record.search_query ),
			semantix_attributed: fromSemantix( record.product_id ),
			source: source || 'checkout_page',
			session_id: sessionId()
		} );
		postDocument( {
			event_type: 'checkout_initiated',
			session_id: sessionId(),
			original_event_type: 'checkout',
			search_query: record.search_query || null,
			attribution_source: record.search_query ? 'search' : 'sitewide',
			product_id: analyticsProductId( record.product_id ),
			product_name: record.product_name || null,
			product_url: record.product_url || window.location.href,
			currency: CFG.currency || null,
			source: source || 'checkout_page'
		} );
	}

	function handleBatch( body, source ) {
		var parsed = body;
		if ( typeof body === 'string' ) {
			try { parsed = JSON.parse( body ); } catch ( e ) { return false; }
		}
		if ( ! parsed || ! Array.isArray( parsed.requests ) ) { return false; }
		var handled = false;
		parsed.requests.forEach( function ( request ) {
			var path = String( request.path || '' );
			if ( ADD_TO_CART_RE.test( path ) ) {
				sendCartEvent( extractFromBody( request.data ) || productIdFromUrl( path ), quantityFromBody( request.data ), source, path );
				handled = true;
			} else if ( CHECKOUT_RE.test( path ) ) {
				sendCheckoutEvent( source );
				handled = true;
			}
		} );
		return handled;
	}

	function handleRequest( url, body, source, method ) {
		url = String( url || '' );
		if ( String( method || 'GET' ).toUpperCase() === 'GET' ) { return; }
		if ( BATCH_RE.test( url ) && handleBatch( body, source ) ) { return; }
		if ( ADD_TO_CART_RE.test( url ) ) {
			sendCartEvent( extractFromBody( body ) || productIdFromUrl( url ), quantityFromBody( body ), source, url );
		} else if ( CHECKOUT_RE.test( url ) ) {
			sendCheckoutEvent( source );
		}
	}

	function installRequestInterceptors() {
		if ( window.fetch && ! window.__semantix_commerce_fetch_tracking ) {
			window.__semantix_commerce_fetch_tracking = true;
			var originalFetch = window.fetch;
			window.fetch = function ( input, init ) {
				try {
					var url = typeof input === 'string' ? input : ( input && input.url ) || '';
					var body = ( init && init.body ) || ( input && input.body ) || null;
					var method = ( init && init.method ) || ( input && input.method ) || 'GET';
					handleRequest( url, body, 'fetch_intercept', method );
				} catch ( e ) {}
				var pending = originalFetch.apply( this, arguments );
				try {
					if ( ADD_TO_CART_RE.test( url ) || BATCH_RE.test( url ) ) {
						pending.then( flushServerEvents, function () {} );
					}
				} catch ( e ) {}
				return pending;
			};
		}

		if ( ! window.__semantix_commerce_xhr_tracking ) {
			window.__semantix_commerce_xhr_tracking = true;
			var originalOpen = XMLHttpRequest.prototype.open;
			var originalSend = XMLHttpRequest.prototype.send;
			XMLHttpRequest.prototype.open = function ( method, url ) {
				this.__semantix_url = url || '';
				this.__semantix_method = method || 'GET';
				return originalOpen.apply( this, arguments );
			};
			XMLHttpRequest.prototype.send = function ( body ) {
				try { handleRequest( this.__semantix_url, body, 'xhr_intercept', this.__semantix_method ); } catch ( e ) {}
				try {
					if ( ADD_TO_CART_RE.test( String( this.__semantix_url ) ) && this.addEventListener ) {
						this.addEventListener( 'loadend', flushServerEvents );
					}
				} catch ( e ) {}
				return originalSend.apply( this, arguments );
			};
		}
	}

	function syncFormAttribution( form ) {
		if ( ! form || ! form.matches( 'form.checkout, form.cart, form.woocommerce-checkout' ) ) { return; }
		var values = { semantix_session_id: sessionId(), semantix_search_query: currentQuery() };
		Object.keys( values ).forEach( function ( name ) {
			var field = form.querySelector( 'input[name="' + name + '"]' );
			if ( ! field ) {
				field = document.createElement( 'input' );
				field.type = 'hidden';
				field.name = name;
				form.appendChild( field );
			}
			field.value = values[ name ];
		} );
	}

	function syncForms() {
		Array.prototype.forEach.call( document.querySelectorAll( 'form.checkout, form.cart, form.woocommerce-checkout' ), syncFormAttribution );
	}

	function boot() {
		rememberQuery();
		sessionId();
		syncForms();
		flushServerEvents();

		document.addEventListener( 'click', function ( event ) {
			var link = event.target && event.target.closest ? event.target.closest( 'a[href*="add-to-cart="]' ) : null;
			if ( link ) { sendCartEvent( productIdFromUrl( link.href ), 1, 'add_to_cart_link', link.href ); }
		}, true );

		document.addEventListener( 'submit', function ( event ) {
			var form = event.target;
			if ( ! form ) { return; }
			syncFormAttribution( form );
			var action = form.getAttribute( 'action' ) || window.location.href;
			if ( ! form.classList.contains( 'cart' ) && action.indexOf( 'add-to-cart' ) === -1 ) { return; }
			var data = new FormData( form );
			sendCartEvent( extractFromBody( data ) || productIdFromUrl( action ) || CFG.productId, quantityFromBody( data ), 'cart_form_submit', action );
		}, true );

		if ( window.jQuery ) {
			window.jQuery( document.body ).on( 'updated_checkout updated_wc_div wc_fragments_refreshed', syncForms );
			window.jQuery( document.body ).on( 'added_to_cart', function ( event, fragments, cartHash, button ) {
				var element = button && button[ 0 ] ? button[ 0 ] : null;
				var id = element ? element.getAttribute( 'data-product_id' ) || element.getAttribute( 'data-product-id' ) : '';
				sendCartEvent( id || CFG.productId, 1, 'jquery_added_to_cart', window.location.href );
				flushServerEvents();
			} );
		}

		if ( document.body ) {
			document.body.addEventListener( 'wc-blocks_added_to_cart', function ( event ) {
				var detail = event.detail || {};
				sendCartEvent( detail.productId || detail.id || CFG.productId, detail.quantity || 1, 'wc_blocks_event', window.location.href );
				flushServerEvents();
			} );
			document.body.addEventListener( 'wc-blocks_checkout_order_processed', function () {
				sendCheckoutEvent( 'wc_blocks_event' );
			} );
		}

		if ( /\/checkout(?:\/|$)/i.test( window.location.pathname ) || document.body.classList.contains( 'woocommerce-checkout' ) ) {
			sendCheckoutEvent( 'checkout_page' );
		}
	}

	// Patch fetch/XHR before DOM ready so Store API calls cannot outrun tracking.
	// Persist identity now, before quick-buy or checkout requests can be sent.
	sessionId();
	rememberQuery();
	installRequestInterceptors();
	if ( document.readyState === 'loading' ) { document.addEventListener( 'DOMContentLoaded', boot ); }
	else { boot(); }
} )();
