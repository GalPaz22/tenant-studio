/**
 * Page views for the customer journey (1.20.0, ported from the Garmin plugin 1.4.6).
 *
 * One small beacon when a page is left (and again if the shopper comes back to
 * the tab and leaves once more): what the page was (from WordPress, see
 * semantix_bt_page_context), how long it was really looked at, how far it was
 * scrolled and the clicks that say something about intent. The server adds it
 * to one profile document per visitor (visitor-profiles.mjs), keyed by the same
 * vis-… id the search, cart and order events carry, so the dashboard journey
 * shows pages between searches, carts and orders.
 *
 * Time counts only while the tab is visible and the shopper did something in
 * the last 30 seconds. Clicks are classified here and everything else is dropped.
 *
 * With the consent option on, nothing is sent until Google Consent Mode says
 * analytics_storage is granted. Off by default: beautics-shop.co.il sets no
 * Consent Mode, and the plugin's other events are not gated either.
 */
( function () {
	'use strict';

	var CFG = window.SemantixProfile || {};
	if ( ! CFG.apiBase || ! CFG.apiKey || window.__semantix_profile_loaded ) { return; }
	window.__semantix_profile_loaded = true;

	var IDLE_MS = 30000;
	var VISIT_GAP_MS = 30 * 60 * 1000;
	var MAX_CLICKS = 30;
	var page = CFG.page || { type: 'other' };
	var pv = 'pv' + Date.now().toString( 36 ) + Math.random().toString( 36 ).slice( 2, 8 );
	var sentFirst = false;
	var activeMs = 0;
	var since = null;          // start of the current active stretch
	var lastAction = Date.now();
	var maxScroll = 0;
	var clicks = [];
	var visit = null;

	/* ---------------- session (same id as the other Semantix scripts) ---- */
	function readCookie( name ) {
		try { var m = document.cookie.match( '(?:^|; *)' + name + '=([^;]*)' ); return m ? decodeURIComponent( m[ 1 ] ) : ''; } catch ( e ) { return ''; }
	}
	// The visitor id every other Semantix script on this site uses (semantix-tracking.js).
	function sessionId() {
		var re = /^vis-[A-Za-z0-9-]{8,70}$/;
		var candidates = [];
		try { candidates.push( window.localStorage.getItem( 'semantix_visitor_id' ), window.localStorage.getItem( 'semantix_session_id' ) ); } catch ( e ) {}
		candidates.push( readCookie( 'semantix_sid' ), window.__semantixVisitorId );
		for ( var i = 0; i < candidates.length; i++ ) { if ( re.test( candidates[ i ] || '' ) ) { return candidates[ i ]; } }
		var made = 'vis-' + Date.now() + '-' + Math.random().toString( 36 ).substr( 2, 9 );
		try { window.localStorage.setItem( 'semantix_visitor_id', made ); window.localStorage.setItem( 'semantix_session_id', made ); } catch ( e ) {}
		try { document.cookie = 'semantix_sid=' + encodeURIComponent( made ) + '; path=/; max-age=31536000; SameSite=Lax'; } catch ( e ) {}
		return made;
	}

	/* ---------------- consent (Google Consent Mode) ---------------------- */
	// The last analytics_storage value given to gtag('consent', 'default'|'update', …).
	function analyticsConsent() {
		var state = '';
		var layer = window.dataLayer || [];
		for ( var i = 0; i < layer.length; i++ ) {
			var entry = layer[ i ];
			if ( entry && entry[ 0 ] === 'consent' && entry[ 2 ] && entry[ 2 ].analytics_storage ) { state = entry[ 2 ].analytics_storage; }
		}
		return state;
	}
	function allowed() {
		if ( ! Number( CFG.consent ) ) { return true; }
		return analyticsConsent() === 'granted';
	}

	/* ---------------- visit: a new one after 30 minutes away ------------- */
	function deviceType() {
		var w = Math.min( window.screen.width || 0, window.innerWidth || 0 ) || window.innerWidth || 0;
		return w < 768 ? 'mobile' : w < 1100 ? 'tablet' : 'desktop';
	}
	function currentVisit() {
		var now = Date.now(), saved = null;
		try { saved = JSON.parse( window.localStorage.getItem( 'semantix_profile_visit' ) || 'null' ); } catch ( e ) {}
		var fresh = ! saved || ! saved.id || now - ( saved.at || 0 ) > VISIT_GAP_MS;
		var id = fresh ? 'v' + now.toString( 36 ) + Math.random().toString( 36 ).slice( 2, 6 ) : saved.id;
		try { window.localStorage.setItem( 'semantix_profile_visit', JSON.stringify( { id: id, at: now } ) ); } catch ( e ) {}
		if ( ! fresh ) { return null; }
		var params = new URLSearchParams( window.location.search );
		var ref = '';
		try { ref = document.referrer ? new URL( document.referrer ).hostname.replace( /^www\./, '' ) : ''; } catch ( e ) {}
		if ( ref === window.location.hostname.replace( /^www\./, '' ) ) { ref = ''; }
		return {
			id: id, ref: ref,
			src: params.get( 'utm_source' ) || ( params.get( 'gclid' ) ? 'google_ads' : params.get( 'fbclid' ) ? 'facebook' : '' ),
			campaign: params.get( 'utm_campaign' ) || '',
			landing: window.location.pathname,
			device: deviceType()
		};
	}

	/* ---------------- active time and scroll ----------------------------- */
	function tick() {
		var now = Date.now();
		var visible = document.visibilityState === 'visible';
		var active = visible && now - lastAction < IDLE_MS;
		if ( since !== null ) {
			// Count up to the moment activity stopped, never the idle tail.
			activeMs += Math.max( 0, Math.min( now, lastAction + IDLE_MS ) - since );
			since = null;
		}
		if ( active ) { since = now; }
	}
	function touch() {
		var wasIdle = Date.now() - lastAction >= IDLE_MS;
		if ( wasIdle ) { tick(); }
		lastAction = Date.now();
		if ( since === null && document.visibilityState === 'visible' ) { since = lastAction; }
	}
	function scrolled() {
		var doc = document.documentElement;
		var height = Math.max( doc.scrollHeight, document.body ? document.body.scrollHeight : 0 ) - window.innerHeight;
		var pct = height > 0 ? Math.round( 100 * ( window.scrollY || doc.scrollTop ) / height ) : 100;
		if ( pct > maxScroll ) { maxScroll = Math.min( 100, pct ); }
	}

	/* ---------------- clicks worth keeping ------------------------------- */
	function label( el ) {
		var text = ( el.getAttribute( 'aria-label' ) || el.textContent || el.getAttribute( 'title' ) || el.value || '' );
		return String( text ).replace( /\s+/g, ' ' ).trim().slice( 0, 60 );
	}
	function productIdNear( el ) {
		var holder = el.closest( '[data-product_id], [data-product-id], .product[class*="post-"]' );
		if ( ! holder ) { return ''; }
		var id = holder.getAttribute( 'data-product_id' ) || holder.getAttribute( 'data-product-id' ) || '';
		if ( ! id ) { var m = holder.className.match( /\bpost-(\d+)\b/ ); id = m ? m[ 1 ] : ''; }
		return id;
	}
	// closest() that never answers <body>/<html>: on this site <body> carries plugin classes
	// such as …swatches…, which would make every click on the page a variation pick.
	function near( el, selector ) {
		var hit = el.closest( selector );
		return hit && hit !== document.body && hit !== document.documentElement ? hit : null;
	}
	function classify( target ) {
		// Our own search and concierge report their clicks themselves.
		if ( target.closest( '.semantix-sr-root, .semantix-cx-panel, .semantix-ac-dropdown, [class*="semantix-cx"]' ) ) { return null; }
		var el = target.closest( 'a, button, [role="button"], input[type="submit"], input[type="radio"], input[type="checkbox"], label, select' );
		if ( ! el ) { return null; }
		var href = el.tagName === 'A' ? ( el.getAttribute( 'href' ) || '' ) : '';
		var cls = ( el.className && el.className.baseVal === undefined ? el.className : '' ) + ' ' + ( el.parentNode && el.parentNode.className && typeof el.parentNode.className === 'string' ? el.parentNode.className : '' );
		var text = label( el );

		if ( /add_to_cart|add-to-cart|single_add_to_cart|js-add-to-cart|trigger_add_to_cart/.test( cls ) || el.name === 'add-to-cart' ) { return { k: 'add_to_cart', id: productIdNear( el ) || ( page.product && page.product.id ) || '', t: text }; }
		if ( /^(tel:|mailto:)|wa\.me|whatsapp|api\.whatsapp/i.test( href ) ) { return { k: 'contact', t: href.replace( /^(tel:|mailto:)/, '' ).slice( 0, 60 ) }; }
		if ( near( el, '.matat-wa-chat-container' ) ) { return { k: 'contact', t: 'whatsapp' }; }
		if ( /wishlist|yith-wcwl|favorite|matat-wishlist/i.test( cls + ' ' + href ) ) { return { k: 'wishlist', id: productIdNear( el ) }; }
		if ( /compare/i.test( cls ) ) { return { k: 'compare', id: productIdNear( el ) }; }
		if ( /coupon/i.test( cls + ' ' + ( el.name || '' ) ) ) { return { k: 'coupon' }; }
		if ( near( el, '.variations, .variations_form, [class*="swatch"], .tawcvs-swatches, .cfvsw-swatches-container' ) ) {
			var attr = el.closest( '[data-attribute_name]' );
			return { k: 'variation', t: ( attr ? attr.getAttribute( 'data-attribute_name' ).replace( /^attribute_(pa_)?/, '' ) + ': ' : '' ) + ( el.getAttribute( 'data-value' ) || el.getAttribute( 'title' ) || text ) };
		}
		if ( near( el, '.woocommerce-product-gallery, [class*="gallery"], .flex-control-thumbs' ) && page.type === 'product' ) { return { k: 'gallery' }; }
		if ( near( el, '.woocommerce-tabs, .wc-tabs, .elementor-tab-title, .elementor-accordion, .e-n-tabs, .e-n-accordion, details' ) ) { return { k: 'info', t: text }; }
		if ( near( el, '.woocommerce-ordering, .orderby' ) ) { return { k: 'sort', t: text }; }
		if ( near( el, '.filter, .filter-group-title, .btn_filter_reset, .jet-smart-filters, .jet-filter, .widget_layered_nav, .wc-block-attribute-filter, .woof, .wpc-filters, [class*="filter"]' ) ) { return { k: 'filter', t: text }; }
		if ( href && /\/product\//.test( href ) ) {
			var slug = href.split( '/product/' )[ 1 ] || '';
			return { k: 'product', id: productIdNear( el ), t: text || decodeURIComponent( slug.replace( /\/$/, '' ) ) };
		}
		if ( href && /^https?:/i.test( href ) ) {
			try {
				var host = new URL( href ).hostname;
				if ( host && host.replace( /^www\./, '' ) !== window.location.hostname.replace( /^www\./, '' ) ) { return { k: 'outbound', t: host }; }
			} catch ( e ) {}
		}
		if ( href && near( el, 'header, nav, .elementor-location-header, .jet-menu, .jet-mega-menu' ) ) { return { k: 'nav', t: text }; }
		return null;
	}
	function onClick( e ) {
		touch();
		if ( clicks.length >= MAX_CLICKS ) { return; }
		var click = classify( e.target );
		if ( ! click ) { return; }
		var item = { k: click.k };
		if ( click.t ) { item.t = click.t; }
		if ( click.id ) { item.id = String( click.id ); }
		clicks.push( item );
	}
	function onChange( e ) {
		// Variation dropdowns (<select name="attribute_pa_colour">) report the chosen value.
		var el = e.target;
		if ( el && el.tagName === 'SELECT' && /^attribute_/.test( el.name || '' ) && el.value && clicks.length < MAX_CLICKS ) {
			clicks.push( { k: 'variation', t: el.name.replace( /^attribute_(pa_)?/, '' ) + ': ' + el.value } );
		}
	}

	/* ---------------- send ------------------------------------------------ */
	function send() {
		tick();
		if ( ! allowed() ) { return; }
		if ( sentFirst && activeMs < 1000 && ! clicks.length ) { return; }
		if ( ! sentFirst ) { visit = currentVisit(); }
		var body = {
			key: CFG.apiKey, session_id: sessionId(), pv: pv, first: ! sentFirst,
			page: {
				type: page.type || 'other', path: window.location.pathname.slice( 0, 160 ),
				title: ( document.title || '' ).split( ' - ' )[ 0 ].slice( 0, 120 ),
				product: page.product || null, categories: page.categories || [], query: page.query || ''
			},
			ms: activeMs, scroll: maxScroll, clicks: clicks
		};
		if ( visit && ! sentFirst ) { body.visit = visit; }
		var payload = JSON.stringify( body );
		var url = CFG.apiBase + '/profile/beacon';
		var ok = false;
		try { ok = navigator.sendBeacon && navigator.sendBeacon( url, new Blob( [ payload ], { type: 'text/plain;charset=UTF-8' } ) ); } catch ( e ) {}
		if ( ! ok ) {
			try { fetch( url, { method: 'POST', body: payload, keepalive: true, headers: { 'Content-Type': 'text/plain;charset=UTF-8' } } ); } catch ( e ) {}
		}
		sentFirst = true;
		activeMs = 0;
		clicks = [];
		if ( document.visibilityState === 'visible' && Date.now() - lastAction < IDLE_MS ) { since = Date.now(); }
	}

	/* ---------------- wiring ---------------------------------------------- */
	if ( document.visibilityState === 'visible' ) { since = Date.now(); }
	[ 'mousemove', 'keydown', 'touchstart', 'wheel' ].forEach( function ( type ) {
		window.addEventListener( type, touch, { passive: true, capture: true } );
	} );
	window.addEventListener( 'scroll', function () { touch(); scrolled(); }, { passive: true } );
	document.addEventListener( 'click', onClick, true );
	document.addEventListener( 'change', onChange, true );
	document.addEventListener( 'visibilitychange', function () {
		if ( document.visibilityState === 'hidden' ) { send(); } else { lastAction = Date.now(); since = lastAction; }
	} );
	window.addEventListener( 'pagehide', send );
	// A page someone keeps open for a long time still reports along the way.
	window.setInterval( function () { if ( document.visibilityState === 'visible' ) { tick(); if ( activeMs >= 120000 ) { send(); } } }, 30000 );
	scrolled();

	// For tests and support: what this page would send now.
	window.SemantixProfileDebug = function () { tick(); return { pv: pv, ms: activeMs, scroll: maxScroll, clicks: clicks.slice(), page: page, consent: analyticsConsent() || 'unknown', allowed: allowed() }; };
}() );
