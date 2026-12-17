/**
 * Analytics for WooCommerce searches that already have native results.
 * Zero-result searches and AI-card clicks are owned by semantix-search.js.
 */
( function () {
	'use strict';

	var CFG = window.SemantixTracking || {};
	var query = String( CFG.query || '' ).trim();
	if ( ! CFG.apiBase || ! query ) { return; }

	var SESSION_KEY = 'semantix_session_id';
	var VISITOR_KEY = 'semantix_visitor_id';
	var SESSION_COOKIE = 'semantix_sid';
	var COOKIE_TTL = 365 * 24 * 60 * 60;
	var cachedSessionId = null;
	var lastTracked = { id: null, at: 0 };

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

	function headers() {
		var value = { 'Content-Type': 'application/json' };
		if ( CFG.apiKey ) { value['X-API-Key'] = CFG.apiKey; }
		return value;
	}

	function readCookie( name ) {
		try {
			var match = document.cookie.match( '(?:^|; *)' + name + '=([^;]*)' );
			return match ? decodeURIComponent( match[ 1 ] ) : null;
		} catch ( e ) { return null; }
	}

	function sessionId() {
		if ( cachedSessionId ) { return cachedSessionId; }
		var candidates = [];
		try { candidates.push( window.localStorage.getItem( VISITOR_KEY ), window.localStorage.getItem( SESSION_KEY ) ); } catch ( e ) {}
		candidates.push( readCookie( SESSION_COOKIE ), window.__semantixVisitorId );
		var candidate = candidates.filter( function ( value ) { return /^vis-[A-Za-z0-9-]{8,180}$/.test( value || '' ); } )[ 0 ];
		cachedSessionId = /^vis-[A-Za-z0-9-]{8,180}$/.test( candidate || '' ) ? candidate :
			'vis-' + Date.now() + '-' + Math.random().toString( 36 ).substr( 2, 9 );
		try {
			window.localStorage.setItem( VISITOR_KEY, cachedSessionId );
			window.localStorage.setItem( SESSION_KEY, cachedSessionId );
		} catch ( e ) {}
		try {
			document.cookie = SESSION_COOKIE + '=' + encodeURIComponent( cachedSessionId ) +
				'; path=/; max-age=' + COOKIE_TTL + '; SameSite=Lax';
		} catch ( e ) {}
		window.__semantixVisitorId = cachedSessionId;
		return cachedSessionId;
	}

	function post( path, body ) {
		try {
			return fetch( CFG.apiBase + path, {
				method: 'POST', headers: headers(), body: JSON.stringify( body ), keepalive: true
			} ).catch( function () {} );
		} catch ( e ) { return null; }
	}

	// Native results: the last search no longer came from Semantix.
	try { document.cookie = 'semantix_engine=native; path=/; max-age=2592000; SameSite=Lax'; } catch ( e ) {}

	post( '/log-query', {
		query: query,
		session_id: sessionId(),
		zero_results: false
	} );
	pushDataLayer( 'search', {
		search_query: query,
		search_type: 'native',
		zero_results: false,
		session_id: sessionId()
	} );

	function productCard( target ) {
		return target && target.closest ? target.closest(
			'[data-semantix-pid], li.product, .product-item, .product-col'
		) : null;
	}

	function productId( card ) {
		if ( ! card ) { return ''; }
		var id = card.getAttribute( 'data-product_id' ) || card.getAttribute( 'data-product-id' ) ||
			card.getAttribute( 'data-semantix-pid' );
		if ( id ) { return id; }
		var classMatch = String( card.className || '' ).match( /(?:^|\s)post-(\d+)(?:\s|$)/ );
		if ( classMatch ) { return classMatch[ 1 ]; }
		var nested = card.querySelector( '[data-product_id], [data-product-id]' );
		return nested ? ( nested.getAttribute( 'data-product_id' ) || nested.getAttribute( 'data-product-id' ) || '' ) : '';
	}

	function onClick( event ) {
		if ( event.type === 'auxclick' && event.button !== 1 ) { return; }
		var link = event.target && event.target.closest ? event.target.closest( 'a[href]' ) : null;
		var card = productCard( event.target );
		var id = String( productId( card ) || '' ).trim();
		if ( /^\d+$/.test( id ) ) { id = 'woo_product_' + id; }
		if ( ! link || ! card || ! id ) { return; }
		// Cart/wishlist controls are separate interactions, not product visits.
		if ( link.matches( '.add_to_cart_button, .ajax_add_to_cart, [href*="add-to-cart="], .matat-wishlist-button' ) ) { return; }

		var now = Date.now();
		if ( lastTracked.id === id && now - lastTracked.at < 1000 ) { return; }
		lastTracked = { id: id, at: now };

		var nameNode = card.querySelector( '.product-title, .woocommerce-loop-product__title' );
		post( '/product-click', {
			product_id: String( id ),
			product_name: nameNode ? nameNode.textContent.trim() : '',
			product_url: link.href || '',
			search_query: query,
			session_id: sessionId(),
			interaction_type: 'click',
			source: 'native_search',
			platform: CFG.platform || 'woocommerce',
			timestamp: new Date().toISOString()
		} );
		pushDataLayer( 'product_click', {
			product_id: storeProductId( id ),
			product_name: nameNode ? nameNode.textContent.trim() : '',
			product_url: link.href || '',
			search_query: query,
			source: 'native_search',
			search_engine: 'native',
			session_id: sessionId()
		} );
	}

	document.addEventListener( 'click', onClick );
	document.addEventListener( 'auxclick', onClick );
} )();
