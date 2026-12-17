/**
 * Beautics "For you" — personalised sale popup.
 *
 * Talks to the promotion engine (POST /promotions/discover, POST /pe/signal) with the same visitor id the
 * Semantix search keeps in localStorage, so what the visitor searched, viewed and added to the cart shapes
 * which sales surface. A card slides in shortly after the page loads; "more deals" opens a side drawer.
 *
 * Config: window.SemantixForYou = { server, apiKey, delay, limit, ... } (printed by the plugin).
 */
( function () {
	'use strict';

	var CFG = window.SemantixForYou || {};
	if ( ! CFG.server || ! CFG.apiKey || window.__sbtForYou ) { return; }
	window.__sbtForYou = true;

	var VISITOR_KEY = 'semantix_visitor_id';
	var SESSION_KEY = 'semantix_session_id';
	var STATE_KEY   = 'semantix_fy_state';   // sessionStorage: 'open' | 'min'
	var ID_PATTERN  = /^vis-[A-Za-z0-9-]{8,180}$/;
	var SERVER      = String( CFG.server ).replace( /\/$/, '' );
	var T = {
		eyebrow:   CFG.eyebrow   || 'מבצע בשבילך',
		cta:       CFG.cta       || 'עוד מבצעים שנבחרו עבורך',
		tab:       CFG.tab       || 'מבצעים',
		title:     CFG.title     || 'מבצעים שנבחרו בשבילך',
		subtitlePersonal: CFG.subtitlePersonal || 'לפי מה שחיפשת וצפית באתר',
		subtitleGeneral:  CFG.subtitleGeneral  || 'ההנחות הכי שוות באתר ברגע זה',
		forYou:    CFG.forYou    || 'בשבילך',
		all:       CFG.all       || 'הכל'
	};

	/* ---- helpers ---------------------------------------------------------- */
	function el( tag, cls, html ) {
		var node = document.createElement( tag );
		if ( cls ) { node.className = cls; }
		if ( html !== undefined ) { node.innerHTML = html; }
		return node;
	}
	function esc( s ) {
		return String( s == null ? '' : s ).replace( /&/g, '&amp;' ).replace( /</g, '&lt;' ).replace( />/g, '&gt;' ).replace( /"/g, '&quot;' );
	}
	function store( kind, key, value ) {
		try {
			var s = window[ kind ];
			if ( value === undefined ) { return s.getItem( key ); }
			if ( value === null ) { s.removeItem( key ); } else { s.setItem( key, value ); }
		} catch ( e ) {}
		return null;
	}
	function money( n ) {
		var v = Number( n );
		if ( ! isFinite( v ) ) { return ''; }
		var s = ( Math.round( v * 100 ) / 100 ).toFixed( 2 ).replace( /\.00$/, '' );
		return '₪' + s;
	}
	function first( v ) { return [].concat( v || [] ).filter( Boolean )[ 0 ] || ''; }

	function visitorId() {
		var c = [ store( 'localStorage', VISITOR_KEY ), store( 'localStorage', SESSION_KEY ) ];
		for ( var i = 0; i < c.length; i++ ) { if ( ID_PATTERN.test( c[ i ] || '' ) ) { return c[ i ]; } }
		var id = 'vis-' + Date.now() + '-' + Math.random().toString( 36 ).substr( 2, 9 );
		store( 'localStorage', VISITOR_KEY, id );
		store( 'localStorage', SESSION_KEY, id );
		return id;
	}

	function push( name, data ) {
		try {
			window.dataLayer = window.dataLayer || [];
			window.dataLayer.push( { semantix: null } );
			window.dataLayer.push( { event: 'semantix_' + name, semantix: data || {} } );
		} catch ( e ) {}
	}

	function signal( type, p ) {
		if ( ! p ) { return; }
		var body = {
			session_id: visitorId(),
			event_type: type,
			product_id: String( p.id || p._id || '' ),
			product_name: p.name || '',
			category: p.category || [],
			softCategory: p.softCategory || [],
			client_ts: new Date().toISOString()
		};
		try {
			fetch( SERVER + '/pe/signal', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', 'x-api-key': CFG.apiKey },
				body: JSON.stringify( body ),
				keepalive: true
			} ).catch( function () {} );
		} catch ( e ) {}
	}

	/* ---- data ------------------------------------------------------------- */
	function discount( p ) {
		var cur = Number( p.price ), orig = Number( p.originalPrice );
		if ( ! ( cur > 0 ) || ! ( orig > cur ) ) { return null; }
		return { pct: Math.round( ( orig - cur ) / orig * 100 ), save: orig - cur };
	}

	// The engine marks anything with a price field as "on sale"; keep only real, visible discounts.
	function usable( products ) {
		var seen = {}, out = [];
		( products || [] ).forEach( function ( p ) {
			var d = discount( p );
			if ( ! d || d.pct < ( CFG.minPercent || 10 ) || ! p.image || ! p.url || ! p.name ) { return; }
			if ( p.stockStatus && p.stockStatus !== 'instock' ) { return; }
			if ( seen[ p.id ] ) { return; }
			seen[ p.id ] = 1;
			p._d = d;
			out.push( p );
		} );
		return out;
	}

	// Without a profile: a mix of deep percentage cuts and real money saved, at most two per category.
	function score( p ) { return p._d.pct + 14 * Math.log( p._d.save + 1 ) / Math.LN10; }
	function rankGeneral( list ) {
		var perCat = {}, ranked = list.slice().sort( function ( a, b ) { return score( b ) - score( a ); } );
		return ranked.filter( function ( p ) {
			var c = first( p.softCategory ) || first( p.category ) || '-';
			perCat[ c ] = ( perCat[ c ] || 0 ) + 1;
			return perCat[ c ] <= 2;
		} );
	}

	function load() {
		var personal = false;
		return fetch( SERVER + '/promotions/discover', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'x-api-key': CFG.apiKey },
			body: JSON.stringify( { session_id: visitorId(), limit: CFG.limit || 300 } )
		} ).then( function ( r ) { if ( ! r.ok ) { throw new Error( 'HTTP ' + r.status ); } return r.json(); } )
			.then( function ( data ) {
				personal = !! data.hasSignals;
				var list = usable( data.products );
				if ( ! personal ) { list = rankGeneral( list ); }
				var top = {};
				( ( data.profileSnapshot || {} ).topCategories || [] ).slice( 0, 3 ).forEach( function ( c ) { top[ c.category ] = 1; } );
				list.forEach( function ( p ) {
					p._mine = personal && ( [].concat( p.category || [], p.softCategory || [] ) ).some( function ( c ) { return top[ c ]; } );
				} );
				return { products: list.slice( 0, CFG.max || 24 ), personal: personal };
			} );
	}

	/* ---- UI --------------------------------------------------------------- */
	var root, card, tab, drawer, grid, chips, sub, state = { products: [], personal: false, cat: '' };

	function priceHtml( p ) {
		return '<span class="sfy-price">' + money( p.price ) + '</span>' +
			'<del class="sfy-was">' + money( p.originalPrice ) + '</del>';
	}

	function build() {
		root = el( 'div', 'sfy-root' );
		root.setAttribute( 'dir', 'rtl' );

		card = el( 'aside', 'sfy-card' );
		card.setAttribute( 'aria-label', T.eyebrow );
		card.innerHTML =
			'<button type="button" class="sfy-x" aria-label="סגירה">&#10005;</button>' +
			'<a class="sfy-main" href="#">' +
				'<span class="sfy-pic"><img alt="" loading="eager"><span class="sfy-pct"></span></span>' +
				'<span class="sfy-info">' +
					'<span class="sfy-eyebrow"><i>&#10022;</i> ' + esc( T.eyebrow ) + '</span>' +
					'<span class="sfy-name"></span>' +
					'<span class="sfy-prices"></span>' +
				'</span>' +
			'</a>' +
			'<button type="button" class="sfy-cta"><span>' + esc( T.cta ) + '</span><b aria-hidden="true">&#8249;</b></button>';

		tab = el( 'button', 'sfy-tab', '<i>&#10022;</i><span>' + esc( T.tab ) + '</span>' );
		tab.type = 'button';
		tab.setAttribute( 'aria-label', T.eyebrow );

		drawer = el( 'div', 'sfy-overlay' );
		drawer.innerHTML =
			'<aside class="sfy-drawer" role="dialog" aria-modal="true" aria-label="' + esc( T.title ) + '">' +
				'<header class="sfy-head">' +
					'<div><h2>' + esc( T.title ) + '</h2><p class="sfy-sub"></p></div>' +
					'<button type="button" class="sfy-x sfy-x-drawer" aria-label="סגירה">&#10005;</button>' +
				'</header>' +
				'<div class="sfy-chips" role="tablist"></div>' +
				'<div class="sfy-grid"></div>' +
			'</aside>';

		root.appendChild( card );
		root.appendChild( tab );
		root.appendChild( drawer );
		document.body.appendChild( root );

		grid  = drawer.querySelector( '.sfy-grid' );
		chips = drawer.querySelector( '.sfy-chips' );
		sub   = drawer.querySelector( '.sfy-sub' );

		card.querySelector( '.sfy-x' ).addEventListener( 'click', minimize );
		card.querySelector( '.sfy-cta' ).addEventListener( 'click', openDrawer );
		card.querySelector( '.sfy-main' ).addEventListener( 'click', function ( e ) { goto( e, state.products[ 0 ], 'card' ); } );
		tab.addEventListener( 'click', restore );
		drawer.addEventListener( 'click', function ( e ) { if ( e.target === drawer ) { closeDrawer(); } } );
		drawer.querySelector( '.sfy-x-drawer' ).addEventListener( 'click', closeDrawer );
		document.addEventListener( 'keydown', function ( e ) { if ( e.key === 'Escape' ) { closeDrawer(); } } );
	}

	function goto( e, p, where ) {
		if ( ! p ) { return; }
		signal( 'click', p );
		push( 'foryou_click', { product_id: p.id, from: where, personalised: state.personal } );
	}

	function fillCard( p ) {
		var a = card.querySelector( '.sfy-main' );
		a.href = p.url;
		var img = card.querySelector( 'img' );
		img.src = p.image;
		img.alt = p.name;
		card.querySelector( '.sfy-pct' ).textContent = '-' + p._d.pct + '%';
		card.querySelector( '.sfy-name' ).textContent = p.name;
		card.querySelector( '.sfy-prices' ).innerHTML = priceHtml( p );
		card.querySelector( '.sfy-eyebrow' ).lastChild.textContent = ' ' + ( state.personal ? T.eyebrow : ( CFG.eyebrowGeneral || 'מבצע שלא כדאי לפספס' ) );
	}

	function renderChips() {
		var counts = {}, order = [];
		state.products.forEach( function ( p ) {
			var c = first( p.category );
			if ( ! c ) { return; }
			if ( ! counts[ c ] ) { counts[ c ] = 0; order.push( c ); }
			counts[ c ]++;
		} );
		if ( order.length < 2 ) { chips.hidden = true; return; }
		chips.hidden = false;
		var items = [ '' ].concat( order );
		chips.innerHTML = items.map( function ( c ) {
			return '<button type="button" role="tab" class="sfy-chip' + ( c === state.cat ? ' is-on' : '' ) + '" data-cat="' + esc( c ) + '">' + esc( c || T.all ) + '</button>';
		} ).join( '' );
		Array.prototype.forEach.call( chips.querySelectorAll( '.sfy-chip' ), function ( b ) {
			b.addEventListener( 'click', function () { state.cat = b.getAttribute( 'data-cat' ); renderChips(); renderGrid(); } );
		} );
	}

	function renderGrid() {
		var list = state.products.filter( function ( p ) { return ! state.cat || first( p.category ) === state.cat; } );
		sub.textContent = state.personal ? T.subtitlePersonal : T.subtitleGeneral;
		grid.innerHTML = list.map( function ( p ) {
			return '<a class="sfy-item" href="' + esc( p.url ) + '" data-id="' + esc( p.id ) + '">' +
				'<span class="sfy-pic"><img src="' + esc( p.image ) + '" alt="' + esc( p.name ) + '" loading="lazy">' +
					'<span class="sfy-pct">-' + p._d.pct + '%</span>' +
					( p._mine ? '<span class="sfy-mine">&#10022; ' + esc( T.forYou ) + '</span>' : '' ) +
				'</span>' +
				'<span class="sfy-name">' + esc( p.name ) + '</span>' +
				'<span class="sfy-prices">' + priceHtml( p ) + '</span>' +
			'</a>';
		} ).join( '' );
		Array.prototype.forEach.call( grid.querySelectorAll( '.sfy-item' ), function ( a ) {
			a.addEventListener( 'click', function ( e ) {
				var id = a.getAttribute( 'data-id' );
				goto( e, state.products.filter( function ( p ) { return String( p.id ) === id; } )[ 0 ], 'drawer' );
			} );
		} );
	}

	function setState( s ) { store( 'sessionStorage', STATE_KEY, s ); }

	function show() {
		root.classList.add( 'is-card' );
		root.classList.remove( 'is-min' );
		setState( 'open' );
	}
	function minimize() {
		root.classList.remove( 'is-card' );
		root.classList.add( 'is-min' );
		setState( 'min' );
		push( 'foryou_minimise', {} );
	}
	function restore() { show(); }
	function openDrawer() {
		renderChips();
		renderGrid();
		root.classList.add( 'is-drawer' );
		root.classList.remove( 'is-card' );
		root.classList.add( 'is-min' );
		document.documentElement.classList.add( 'sfy-lock' );
		push( 'foryou_open', { products: state.products.length, personalised: state.personal } );
		var x = drawer.querySelector( '.sfy-x-drawer' );
		if ( x ) { x.focus(); }
	}
	function closeDrawer() {
		if ( ! root.classList.contains( 'is-drawer' ) ) { return; }
		root.classList.remove( 'is-drawer' );
		document.documentElement.classList.remove( 'sfy-lock' );
	}

	/* ---- boot ------------------------------------------------------------- */
	function init() {
		load().then( function ( res ) {
			if ( ! res.products.length ) { return; }
			state.products = res.products;
			state.personal = res.personal;
			build();
			fillCard( state.products[ 0 ] );
			window.SemantixForYouApi = { open: openDrawer, close: closeDrawer };
			var prev = store( 'sessionStorage', STATE_KEY );
			if ( prev === 'min' ) {
				// Already dismissed in this tab: keep only the tab, no new popup.
				root.classList.add( 'is-min' );
				return;
			}
			setTimeout( function () {
				// A concierge conversation in progress owns the screen.
				if ( document.querySelector( '.semantix-cx-panel.is-open' ) ) { root.classList.add( 'is-min' ); return; }
				show();
				signal( 'view', state.products[ 0 ] );
				push( 'foryou_shown', { product_id: state.products[ 0 ].id, personalised: state.personal } );
			}, prev === 'open' ? 800 : ( CFG.delay == null ? 2500 : CFG.delay ) );
		} ).catch( function () {} );
	}

	if ( document.readyState === 'loading' ) { document.addEventListener( 'DOMContentLoaded', init ); } else { init(); }
}() );
