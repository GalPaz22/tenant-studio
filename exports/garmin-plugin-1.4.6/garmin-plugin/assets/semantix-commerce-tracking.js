/**
 * Site-wide WooCommerce cart and checkout attribution.
 *
 * Search pages (semantix-search.js, semantix-autocomplete.js) leave their query
 * in sessionStorage AND a first-party cookie. This script follows that
 * attribution across product, cart and checkout pages and reports add-to-cart /
 * checkout-initiated events through /search-to-cart.
 *
 * Unlike the reference version of this tracker, an event is still sent when no
 * search attribution can be found (search_query: null) instead of being
 * dropped — a missing/expired attribution cookie must not mean the add-to-cart
 * or purchase itself goes unrecorded. Losing the "came from search" label on
 * one event is a much smaller problem than losing the event entirely.
 */
( function () {
	'use strict';

	var CFG = window.SemantixCommerceTracking || {};
	if ( ! CFG.apiBase || window.__semantix_commerce_tracking_loaded ) { return; }
	window.__semantix_commerce_tracking_loaded = true;

	var SESSION_KEY       = 'semantix_session_id';
	var SESSION_COOKIE    = 'semantix_sid';
	var LAST_QUERY_KEY    = 'semantix_last_search';
	var LAST_QUERY_COOKIE = 'semantix_last_search';
	var ATTRIBUTION_KEY   = 'semantix_commerce_attribution';
	var COOKIE_TTL        = 365 * 24 * 60 * 60;
	var ATTRIBUTION_TTL   = 30 * 24 * 60 * 60 * 1000;
	var DEDUPE_MS         = 2500;
	var cachedSessionId   = null;
	var lastEventKey      = '';
	var lastEventAt       = 0;
	var warned            = false;

	var ADD_TO_CART_RE = /wc-ajax=add_to_cart|add-to-cart=|\/wc\/store\/(?:v\d+\/)?cart\/(?:add-item|items)/i;
	var BATCH_RE       = /\/wc\/store\/(?:v\d+\/)?batch/i;
	var CHECKOUT_RE    = /wc-ajax=checkout|\/wc\/store\/(?:v\d+\/)?checkout/i;

	function readCookie( name ) {
		try {
			var match = document.cookie.match( '(?:^|; *)' + name + '=([^;]*)' );
			return match ? decodeURIComponent( match[ 1 ] ) : '';
		} catch ( e ) { return ''; }
	}

	function writeCookie( name, value, ttl ) {
		try {
			document.cookie = name + '=' + encodeURIComponent( value ) +
				'; path=/; max-age=' + ttl + '; SameSite=Lax';
		} catch ( e ) {}
	}

	// Legacy `user-<id>` cookie values are not adopted; see semantix-search.js.
	function browserId( value ) {
		return value && /^sess-/.test( value ) ? value : '';
	}

	// Same scheme as semantix-search.js / semantix-autocomplete.js, so all three
	// surfaces (and the server-side order hook, which reads the cookie) resolve
	// the same session id for one visitor, whether or not they are logged in.
	function sessionId() {
		if ( cachedSessionId ) { return cachedSessionId; }
		var stored = '';
		try { stored = window.localStorage.getItem( SESSION_KEY ) || ''; } catch ( e ) {}
		cachedSessionId = browserId( stored ) || browserId( readCookie( SESSION_COOKIE ) ) ||
			( 'sess-' + Date.now() + '-' + Math.random().toString( 36 ).substr( 2, 9 ) );
		try { window.localStorage.setItem( SESSION_KEY, cachedSessionId ); } catch ( e ) {}
		writeCookie( SESSION_COOKIE, cachedSessionId, COOKIE_TTL );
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
		writeCookie( LAST_QUERY_COOKIE, query, ATTRIBUTION_TTL / 1000 );
	}

	// sessionStorage first (same tab as the search), then the cookie (survives a
	// product link opened in a new tab, which is this store's default).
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
		documentData.user_id = CFG.userId ? String( CFG.userId ) : null;
		documentData.is_logged_in = !! CFG.userId;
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
			if ( record && Date.now() - record.ts < ATTRIBUTION_TTL ) { return record; }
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

	function sendCartEvent( productId, quantity, source, url ) {
		var query = currentQuery();
		productId = String( productId || CFG.productId || '' );
		var key = 'add_to_cart|' + productId + '|' + query;
		if ( isDuplicate( key ) ) { return; }

		var record = {
			event_type: 'add_to_cart',
			search_query: query || null,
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
		var payload = Object.assign( {}, record );
		delete payload.checkout_tracked;
		delete payload.ts;
		postDocument( payload );
	}

	function sendCheckoutEvent( source ) {
		// No add-to-cart seen in this browser (cart filled on another device, or
		// before this script shipped): still report the checkout, unattributed,
		// rather than dropping it. The stub record dedupes repeat checkout loads.
		var record = attribution() || { search_query: currentQuery() || null, product_id: '', checkout_tracked: false };
		if ( record.checkout_tracked ) { return; }
		var key = 'checkout_initiated|' + record.product_id + '|' + ( record.search_query || '' );
		if ( isDuplicate( key ) ) { return; }
		record.checkout_tracked = true;
		saveAttribution( record );
		postDocument( {
			event_type: 'checkout_initiated',
			original_event_type: 'checkout',
			search_query: record.search_query || null,
			product_id: record.product_id || '',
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
				return originalFetch.apply( this, arguments );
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
				return originalSend.apply( this, arguments );
			};
		}
	}

	function boot() {
		rememberQuery();
		sessionId();

		document.addEventListener( 'click', function ( event ) {
			var link = event.target && event.target.closest ? event.target.closest( 'a[href*="add-to-cart="]' ) : null;
			if ( link ) { sendCartEvent( productIdFromUrl( link.href ), 1, 'add_to_cart_link', link.href ); }
		}, true );

		document.addEventListener( 'submit', function ( event ) {
			var form = event.target;
			if ( ! form ) { return; }
			var action = form.getAttribute( 'action' ) || window.location.href;
			if ( ! form.classList.contains( 'cart' ) && action.indexOf( 'add-to-cart' ) === -1 ) { return; }
			var data = new FormData( form );
			sendCartEvent( extractFromBody( data ) || productIdFromUrl( action ) || CFG.productId, quantityFromBody( data ), 'cart_form_submit', action );
		}, true );

		if ( window.jQuery ) {
			window.jQuery( document.body ).on( 'added_to_cart', function ( event, fragments, cartHash, button ) {
				var element = button && button[ 0 ] ? button[ 0 ] : null;
				var id = element ? element.getAttribute( 'data-product_id' ) || element.getAttribute( 'data-product-id' ) : '';
				sendCartEvent( id || CFG.productId, 1, 'jquery_added_to_cart', window.location.href );
			} );
		}

		if ( document.body ) {
			document.body.addEventListener( 'wc-blocks_added_to_cart', function ( event ) {
				var detail = event.detail || {};
				sendCartEvent( detail.productId || detail.id || CFG.productId, detail.quantity || 1, 'wc_blocks_event', window.location.href );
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
	installRequestInterceptors();
	if ( document.readyState === 'loading' ) { document.addEventListener( 'DOMContentLoaded', boot ); }
	else { boot(); }
} )();
