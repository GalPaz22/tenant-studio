/**
 * Emanuel "For you" — demo.
 *
 * Learns from ONE visitor's own behaviour on the site (searches, product views, card clicks, add to cart,
 * purchases), kept only in this browser's localStorage, and turns it into a personal "for you" drawer.
 * No server. The catalog is embedded at build time (build.mjs injects it).
 *
 * Reset: add ?emfy=reset to any URL, or use the "איפוס" button in the drawer.
 */
( function () {
	'use strict';
	if ( window.__emfy ) { return; }
	window.__emfy = true;

	// Demo gate: nothing runs for ordinary visitors. Open any page with ?emfy=on once to switch it on in this
	// browser (?emfy=off to switch it off).
	( function () {
		try {
			var m = /[?&]emfy=(on|off)\b/.exec( location.search );
			if ( m ) { if ( m[ 1 ] === 'on' ) { localStorage.setItem( 'emfy_on', '1' ); } else { localStorage.removeItem( 'emfy_on' ); } }
			if ( localStorage.getItem( 'emfy_on' ) !== '1' ) { window.__emfyOff = true; }
		} catch ( e ) { window.__emfyOff = true; }
	}() );
	if ( window.__emfyOff ) { return; }

	var CATALOG = __CATALOG__;          // [{id,sku,t,u,i,b,p,r,o,s,k,c,m,f,y}]
	var IMG_BASE = 'https://www.emanuel.co.il/pub/media/catalog/product/cache/2ec3984ebe69a7908a032fe7d17829ce/';
	var KEY = 'emfy_v1';
	var DAY = 864e5;
	var HALF_LIFE = 14 * DAY;
	var WEIGHT = { search: 1.2, click: 1.5, view: 2, cart: 4.5, buy: 3, brand: 3.5 };
	var MAT_NAME = { leather: 'עור', suede: 'זמש', wool: 'צמר', cashmere: 'קשמיר', silk: 'משי', linen: 'פשתן', cotton: 'כותנה',
		denim: 'ג׳ינס', knit: 'סריג', satin: 'סאטן', velvet: 'קטיפה', lace: 'תחרה', shearling: 'פרווה', corduroy: 'קורדרוי',
		tweed: 'טוויד', sequin: 'פאייטים', nylon: 'ניילון', mesh: 'רשת', patent: 'לק', crochet: 'קרושה' };
	var COLOR_NAME = { black: 'שחור', cream: 'שמנת', white: 'לבן', navy: 'כחול כהה', blue: 'כחול', brown: 'חום', beige: 'בז׳',
		grey: 'אפור', green: 'ירוק', burgundy: 'בורדו', pink: 'ורוד', red: 'אדום', purple: 'סגול', yellow: 'צהוב', orange: 'כתום',
		metal: 'מטאלי', multi: 'צבעוני' };
	var FIT_NAME = { slim: 'צרה', skinny: 'סקיני', relaxed: 'רפויה', oversized: 'אוברסייז', straight: 'ישרה', wide: 'רחבה',
		cropped: 'קרופ', flare: 'מתרחבת', balloon: 'בלון', tailored: 'מחויטת', highwaist: 'מותן גבוה', mini: 'מיני', midi: 'מידי', maxi: 'מקסי' };
	var STYLE_NAME = { evening: 'ערב', sport: 'ספורטיבי', basic: 'בייסיק', classic: 'קלאסי', boho: 'בוהו', logo: 'לוגו' };
	function fitText( f ) {
		if ( f === 'highwaist' ) { return 'מותן גבוה, כמו שאהבת'; }
		if ( /^(mini|midi|maxi)$/.test( f ) ) { return 'באורך ' + FIT_NAME[ f ] + ', כמו שאהבת'; }
		return 'גזרה ' + FIT_NAME[ f ] + ', כמו שאהבת';
	}
	// the item type ("מעילים", "מגפונים") is the store's own sub-category
	function nounOf( p ) { var k = p.k || []; return k.length > 1 ? k[ k.length - 1 ] : ''; }

	/* ---- catalog index ----------------------------------------------------- */
	var byId = {}, bySku = {}, byBrandSlug = {};
	function slug( b ) { return String( b || '' ).toLowerCase().replace( /[^a-z0-9\u0590-\u05ff]+/g, '-' ).replace( /^-+|-+$/g, '' ); }
	CATALOG.forEach( function ( p ) { byId[ p.id ] = p; if ( p.b ) { byBrandSlug[ slug( p.b ) ] = p.b; } if ( p.sku ) { bySku[ String( p.sku ).toLowerCase() ] = p; } } );

	// How rare each colour / material is: a taste for suede says more than a taste for cotton or black.
	var RARE = ( function () {
		var cnt = {}, n = 0;
		CATALOG.forEach( function ( p ) {
			if ( ! p.c && ! p.m ) { return; }
			n++;
			if ( p.c ) { cnt[ 'c:' + p.c ] = ( cnt[ 'c:' + p.c ] || 0 ) + 1; }
			( p.m || [] ).forEach( function ( m ) { cnt[ 'm:' + m ] = ( cnt[ 'm:' + m ] || 0 ) + 1; } );
		} );
		var out = {};
		for ( var k in cnt ) { out[ k ] = 0.6 + 0.4 * Math.min( 1, Math.log( n / cnt[ k ] ) / Math.log( 50 ) ); }
		return out;
	}() );

	/* ---- storage ----------------------------------------------------------- */
	function load() {
		try { var s = JSON.parse( localStorage.getItem( KEY ) || '' ); if ( s && s.events ) { return s; } } catch ( e ) {}
		return { events: [], cart: [] };
	}
	var S = load();
	function save() { try { localStorage.setItem( KEY, JSON.stringify( S ) ); } catch ( e ) {} }

	if ( /[?&]emfy=reset\b/.test( location.search ) ) { S = { events: [], cart: [] }; save(); }

	function log( type, data ) {
		var ev = { type: type, ts: Date.now() };
		for ( var k in data ) { ev[ k ] = data[ k ]; }
		var last = S.events[ S.events.length - 1 ];
		if ( last && last.type === ev.type && last.id === ev.id && last.q === ev.q && last.b === ev.b && ev.ts - last.ts < 2500 ) { return; }
		S.events.push( ev );
		if ( S.events.length > 600 ) { S.events.splice( 0, S.events.length - 600 ); }
		if ( type === 'cart' && ev.id && S.cart.indexOf( ev.id ) < 0 ) { S.cart.push( ev.id ); }
		save();
		if ( ui.root ) { refresh(); }
	}

	/* ---- collecting -------------------------------------------------------- */
	function lastSegment() {
		var parts = location.pathname.split( '/' ).filter( Boolean );
		return decodeURIComponent( parts[ parts.length - 1 ] || '' ).toLowerCase();
	}
	function collectPage() {
		var path = location.pathname;
		// purchase: the thank-you page turns the tracked cart into orders
		if ( /\/checkout\/(onepage|index)\/success/.test( path ) ) {
			S.cart.forEach( function ( id ) { log( 'buy', { id: id } ); } );
			S.cart = []; save();
			return;
		}
		// search
		var qs = new URLSearchParams( location.search );
		var q = qs.get( 'q' ) || qs.get( 'query' ) || qs.get( 'sx_q' );
		if ( q && /search|catalogsearch/.test( path + location.search ) ) { log( 'search', { q: q.trim().slice( 0, 80 ) } ); }
		// brand page (from the brands screen, a brand link, the menu)
		var seg = lastSegment();
		if ( /^\/(brands|%D7%9E%D7%95%D7%AA%D7%92%D7%99%D7%9D|מותגים)\//i.test( path ) && byBrandSlug[ slug( seg ) ] ) { log( 'brand', { b: byBrandSlug[ slug( seg ) ] } ); return; }
		// product view
		var p = bySku[ lastSegment() ];
		if ( p && ! /\/(brands|new|sale|shoes|clothes|bags|accessories)$/.test( path ) ) { log( 'view', { id: p.id } ); }
	}

	document.addEventListener( 'submit', function ( e ) {
		var f = e.target;
		if ( ! f || ! f.querySelector ) { return; }
		var qi = f.querySelector( 'input[name=q], input[name=query]' );
		if ( qi && qi.value.trim() ) { log( 'search', { q: qi.value.trim().slice( 0, 80 ) } ); return; }
		if ( f.matches && f.matches( 'form[data-role=tocart-form], form[action*="checkout/cart/add"]' ) ) {
			var pid = ( f.querySelector( 'input[name=product]' ) || {} ).value;
			if ( pid ) { log( 'cart', { id: String( pid ) } ); }
		}
	}, true );

	document.addEventListener( 'click', function ( e ) {
		var t = e.target;
		if ( ! t || ! t.closest || t.closest( '.emfy-root' ) ) { return; }
		var btn = t.closest( 'button.tocart, .action.tocart, [class*="add-to-cart"], [class*="addtocart"]' );
		if ( btn ) {
			var form = btn.closest( 'form' );
			var pid = form && ( form.querySelector( 'input[name=product]' ) || {} ).value;
			if ( pid ) { log( 'cart', { id: String( pid ) } ); return; }
		}
		var card = t.closest( 'li.product-item' );
		if ( card && t.closest( 'a' ) ) {
			var id = card.getAttribute( 'data-id' ) || card.getAttribute( 'data-productid' );
			if ( id ) { log( 'click', { id: String( id ), from: /search/.test( location.href ) ? 'search' : 'list' } ); }
		}
	}, true );

	// Ajax add-to-cart (Magento): the product id is in the URL or the body.
	( function () {
		function seen( url, body ) {
			if ( ! /checkout\/cart\/add|addtocart|add_to_cart/i.test( url || '' ) ) { return; }
			var m = /\/product\/(\d+)/.exec( url ) || /[?&]product=(\d+)/.exec( url );
			if ( ! m && body && typeof body === 'string' ) { m = /(?:^|&)product=(\d+)/.exec( body ); }
			if ( ! m && body && body.get ) { var v = body.get( 'product' ); if ( v ) { m = [ 0, v ]; } }
			if ( m ) { log( 'cart', { id: String( m[ 1 ] ) } ); }
		}
		var open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send;
		XMLHttpRequest.prototype.open = function ( m, u ) { this.__u = u; return open.apply( this, arguments ); };
		XMLHttpRequest.prototype.send = function ( b ) { try { seen( this.__u, b ); } catch ( e ) {} return send.apply( this, arguments ); };
		var f = window.fetch;
		if ( f ) { window.fetch = function ( u, o ) { try { seen( String( u && u.url || u ), o && o.body ); } catch ( e ) {} return f.apply( this, arguments ); }; }
	}() );

	/* ---- profile + ranking -------------------------------------------------- */
	function decay( ts ) { return Math.pow( 0.5, ( Date.now() - ts ) / HALF_LIFE ); }
	function norm( s ) { return String( s || '' ).toLowerCase().replace( /['’`׳"״]+/g, '' ).replace( /[^\p{L}\p{N} ]+/gu, ' ' ).replace( /\s+/g, ' ' ).trim(); }
	function tokens( s ) { return norm( s ).split( ' ' ).filter( function ( w ) { return w.length > 1; } ); }

	function profile() {
		var brand = {}, cat = {}, price = [], queries = {}, owned = {}, carted = {}, seenIds = {};
		var color = {}, mat = {}, fit = {}, style = {}, noun = {};
		function add( map, key, w ) { if ( key ) { map[ key ] = ( map[ key ] || 0 ) + w; } }
		S.events.forEach( function ( ev ) {
			var w = ( WEIGHT[ ev.type ] || 1 ) * decay( ev.ts );
			if ( ev.type === 'search' ) {
				var key = norm( ev.q );
				queries[ key ] = { q: ev.q, w: ( queries[ key ] ? queries[ key ].w : 0 ) + w };
				return;
			}
			if ( ev.type === 'brand' ) { add( brand, ev.b, w ); return; }
			var p = byId[ ev.id ];
			if ( ! p ) { return; }
			seenIds[ p.id ] = 1;
			add( brand, p.b, w );
			( p.k || [] ).forEach( function ( c, i ) { add( cat, c, i ? w : w * 0.5 ); } );
			add( noun, nounOf( p ), w );
			add( color, p.c, w );
			( p.m || [] ).forEach( function ( m ) { add( mat, m, w ); } );
			// a cut belongs to its item: wide trousers say nothing about dresses
			var nn = nounOf( p );
			( p.f || [] ).forEach( function ( f ) { add( fit, nn + '|' + f, w ); add( fit, '*|' + f, w * 0.3 ); } );
			( p.y || [] ).forEach( function ( y ) { add( style, y, w ); } );
			if ( p.p > 0 ) { price.push( { v: p.p, w: w } ); }
			if ( ev.type === 'buy' ) { owned[ p.id ] = 1; }
			if ( ev.type === 'cart' ) { carted[ p.id ] = 1; }
		} );
		S.cart.forEach( function ( id ) { carted[ id ] = 1; } );
		var tw = price.reduce( function ( a, x ) { return a + x.w; }, 0 );
		var center = tw ? price.reduce( function ( a, x ) { return a + Math.log( x.v ) * x.w; }, 0 ) / tw : 0;
		return { brand: brand, cat: cat, noun: noun, color: color, mat: mat, fit: fit, style: style, center: center, queries: queries, owned: owned, carted: carted, seen: seenIds, any: S.events.length > 0 };
	}
	function maxOf( o ) { var m = 0; for ( var k in o ) { if ( o[ k ] > m ) { m = o[ k ]; } } return m || 1; }

	function rank( pr ) {
		var mb = maxOf( pr.brand ), mc = maxOf( pr.cat ), mcol = maxOf( pr.color ), mmat = maxOf( pr.mat ), mfit = maxOf( pr.fit ), msty = maxOf( pr.style );
		var qs = Object.keys( pr.queries ).map( function ( k ) { return { toks: tokens( pr.queries[ k ].q ), q: pr.queries[ k ].q, w: pr.queries[ k ].w }; } );
		var out = [];
		CATALOG.forEach( function ( p ) {
			if ( p.o || ! p.p || pr.owned[ p.id ] ) { return; }
			// every signal adds to the score and offers a reason; the strongest reason labels the card
			var s = 0, why = null, wv = 0;
			function reason( v, kind, text ) { s += v; if ( v > wv ) { wv = v; why = { kind: kind, text: text }; } }
			var b = ( pr.brand[ p.b ] || 0 ) / mb;
			if ( b ) { reason( 3 * b, 'brand', 'מותג שאהבת · ' + p.b ); }
			var c = 0;
			( p.k || [] ).forEach( function ( k ) { c = Math.max( c, ( pr.cat[ k ] || 0 ) / mc ); } );
			if ( c ) { reason( 2 * c * 0.75, 'cat', 'בקטגוריה שמעניינת אותך' ); s += 2 * c * 0.25; }

			// material, colour, cut, style
			var mv = 0, mBest = '';
			( p.m || [] ).forEach( function ( m ) { var v = ( pr.mat[ m ] || 0 ) / mmat * ( RARE[ 'm:' + m ] || 0.7 ); if ( v > mv ) { mv = v; mBest = m; } } );
			var cv = p.c ? ( pr.color[ p.c ] || 0 ) / mcol * ( RARE[ 'c:' + p.c ] || 0.7 ) : 0;
			if ( mv > 0.45 && cv > 0.45 ) { reason( 1.8 * mv + 1.2 * cv, 'matcolor', MAT_NAME[ mBest ] + ' ב' + COLOR_NAME[ p.c ] + ', כמו שאהבת' ); }
			else {
				if ( mv ) { reason( 1.8 * mv, 'mat', 'כי אהבת ' + MAT_NAME[ mBest ] ); }
				if ( cv ) { reason( 1.2 * cv, 'color', 'ב' + COLOR_NAME[ p.c ] + ', הצבע שלך' ); }
			}
			var nn = nounOf( p ), fv = 0, fBest = '';
			( p.f || [] ).forEach( function ( f ) {
				var v = Math.max( ( pr.fit[ nn + '|' + f ] || 0 ), ( pr.fit[ '*|' + f ] || 0 ) ) / mfit;
				if ( v > fv ) { fv = v; fBest = f; }
			} );
			if ( fv ) { reason( 1.6 * fv, 'fit', fitText( fBest ) ); }
			var yv = 0, yBest = '';
			( p.y || [] ).forEach( function ( y ) { var v = ( pr.style[ y ] || 0 ) / msty; if ( v > yv ) { yv = v; yBest = y; } } );
			if ( yv ) { reason( 0.9 * yv, 'style', 'בסגנון ' + STYLE_NAME[ yBest ] + ', כמו שאהבת' ); }
			var words = norm( p.t + ' ' + p.b + ' ' + ( p.k || [] ).join( ' ' ) ).split( ' ' );
			qs.forEach( function ( q ) {
				if ( ! q.toks.length ) { return; }
				var hit = q.toks.filter( function ( t ) { return words.some( function ( w ) { return w === t || ( t.length > 2 && ( w.indexOf( t ) === 0 || ( w.length > t.length && w.length - t.length === 1 && w.slice( 1 ) === t ) ) ); } ); } ).length;
				if ( hit && hit === q.toks.length ) { reason( 4 * Math.min( 1, q.w ), 'search', 'כי חיפשת "' + q.q + '"' ); }
			} );
			if ( pr.center ) { s += 1.2 * Math.exp( -Math.pow( ( Math.log( p.p ) - pr.center ) / 0.55, 2 ) ); }
			if ( p.r > p.p ) { s += 0.6 + 1.2 * ( p.r - p.p ) / p.r; if ( ! why ) { why = { kind: 'sale', text: 'במבצע' }; } }
			if ( /NEW/i.test( p.s || '' ) ) { s += 0.3; }
			if ( pr.carted[ p.id ] ) { s += 2.5; why = { kind: 'cart', text: 'נשאר בעגלה' }; }
			else if ( pr.seen[ p.id ] ) { s -= 0.8; }
			out.push( { p: p, s: s, why: why } );
		} );
		out.sort( function ( a, b ) { return b.s - a.s; } );
		// keep variety: at most 3 per brand among the top results
		var perBrand = {}, picked = [], titles = {};
		out.forEach( function ( r ) { var tk = r.p.b + '|' + r.p.t; if ( titles[ tk ] ) { return; } titles[ tk ] = 1; perBrand[ r.p.b ] = ( perBrand[ r.p.b ] || 0 ) + 1; if ( perBrand[ r.p.b ] <= 3 ) { picked.push( r ); } } );
		// one taste must not fill the page: each item type (coats, boots, bags…) gets 2 places per 8 cards,
		// what is held back follows later in score order
		var shown = [], held = [], perNoun = {};
		picked.forEach( function ( r ) {
			var nn = nounOf( r.p ) || ( r.p.k || [] )[ 0 ], cap = 2 + Math.floor( shown.length / 8 ) * 2;
			if ( ( perNoun[ nn ] || 0 ) < cap || r.why && r.why.kind === 'cart' ) { perNoun[ nn ] = ( perNoun[ nn ] || 0 ) + 1; shown.push( r ); }
			else { held.push( r ); }
		} );
		return shown.concat( held );
	}

	/* ---- cross-sell + discovery ----------------------------------------------
	 * Cross-sell: items from OTHER item types that complete what the visitor likes (jeans -> shirts, knits, boots,
	 * a bag), coloured to go with their colours. Discovery: brands, colours and materials they have NOT shown
	 * yet but that sit close to their taste (a brand with a similar line and price, burgundy next to black,
	 * corduroy next to suede).
	 */
	function q( s ) { return String( s || '' ).replace( /[’'׳`]/g, "'" ); }
	var COMP = ( function () {
		var raw = {
			"ג'ינסים": "חולצות,סריגים,בלייזרים,ז'קטים,מגפונים,נעלי סניקרס,תיקי כתף,חגורות",
			'מכנסיים': "חולצות,סריגים,בלייזרים,נעליים שטוחות,נעלי עקב,תיקי כתף,חגורות",
			'חצאיות': "חולצות,סריגים,גופיות,מגפיים,מגפונים,נעלי עקב,תיקי כתף",
			'שמלות': "נעלי עקב,סנדלים,תיקי מיני,תיקי קלאץ',ז'קטים,תכשיטים",
			'חולצות': "ג'ינסים,מכנסיים,חצאיות,בלייזרים,תיקי TOTE,נעליים שטוחות",
			'סריגים': "ג'ינסים,מכנסיים,חצאיות,מעילים,צעיפים,מגפונים",
			'בלייזרים': "מכנסיים,ג'ינסים,חולצות,גופיות,נעלי עקב,נעליים שטוחות,תיקי TOTE",
			"ז'קטים": "ג'ינסים,סריגים,חולצות,מגפונים,נעלי סניקרס,תיקי כתף",
			'מעילים': "סריגים,מגפיים,מגפונים,צעיפים,כובעים,תיקי TOTE",
			'סווטשירטים': "ג'ינסים,נעלי סניקרס,בגדי ספורט,כובעים,תיקי קרוס בודי",
			'גופיות': "ג'ינסים,חצאיות,בלייזרים,סנדלים,כפכפים",
			'בגדי ספורט': "נעלי סניקרס,סווטשירטים,כובעים,חזיות",
			'בגדי ים': "כפכפים,סנדלים,תיקי קש,כובעים",
			'מגפונים': "ג'ינסים,חצאיות,מעילים,ז'קטים,סריגים",
			'מגפיים': "חצאיות,שמלות,מעילים,סריגים",
			'נעלי סניקרס': "ג'ינסים,סווטשירטים,ז'קטים,בגדי ספורט,תיקי קרוס בודי",
			'נעלי עקב': "שמלות,מכנסיים,בלייזרים,תיקי קלאץ',תיקי מיני",
			'נעליים שטוחות': "מכנסיים,ג'ינסים,חולצות,תיקי TOTE",
			'נעלי בלרינה': "חצאיות,ג'ינסים,שמלות,תיקי מיני",
			'כפכפים': "שמלות,גופיות,בגדי ים,תיקי קש",
			'סנדלים': "שמלות,גופיות,חצאיות,תיקי קש",
			'*bags': "שמלות,ז'קטים,מעילים,חגורות,ארנקים,נעלי עקב,מגפונים",
			'חגורות': "ג'ינסים,מכנסיים,שמלות",
			'צעיפים': "מעילים,סריגים,כובעים",
			'כובעים': "מעילים,צעיפים,סווטשירטים"
		};
		var o = {};
		for ( var k in raw ) { o[ q( k ) ] = raw[ k ].split( ',' ).map( q ); }
		return o;
	}() );
	function compOf( n ) { n = q( n ); return COMP[ n ] || ( /^תיקי/.test( n ) ? COMP[ '*bags' ] : [] ); }
	function thePhrase( n ) { if ( /^תיקי/.test( n ) ) { return 'התיק'; } if ( /^נעלי/.test( n ) ) { return 'הנעליים'; } return 'ה' + n; }
	var COLOR_PAIR = { black: [ 'white', 'cream', 'grey', 'burgundy', 'beige' ], white: [ 'navy', 'black', 'blue', 'beige' ],
		cream: [ 'brown', 'beige', 'navy', 'green' ], navy: [ 'white', 'cream', 'beige', 'brown' ], blue: [ 'white', 'cream', 'brown', 'beige' ],
		brown: [ 'cream', 'beige', 'green', 'navy', 'burgundy' ], beige: [ 'brown', 'white', 'navy', 'black' ],
		grey: [ 'black', 'white', 'burgundy', 'navy' ], green: [ 'brown', 'cream', 'beige' ], burgundy: [ 'black', 'grey', 'brown', 'cream' ],
		pink: [ 'grey', 'white', 'cream' ], red: [ 'black', 'white', 'navy' ], purple: [ 'grey', 'cream' ], yellow: [ 'white', 'navy' ],
		orange: [ 'navy', 'cream' ], metal: [ 'black', 'white' ] };
	var MAT_NEAR = { suede: [ 'leather', 'shearling', 'corduroy' ], leather: [ 'suede', 'patent', 'denim' ], wool: [ 'cashmere', 'knit', 'tweed' ],
		cashmere: [ 'wool', 'knit', 'silk' ], knit: [ 'cashmere', 'wool' ], silk: [ 'satin', 'lace' ], satin: [ 'silk', 'lace', 'velvet' ],
		denim: [ 'leather', 'corduroy', 'cotton' ], shearling: [ 'suede', 'wool', 'leather' ], corduroy: [ 'suede', 'denim', 'wool' ],
		lace: [ 'silk', 'satin' ], linen: [ 'cotton', 'silk' ], cotton: [ 'linen', 'denim' ], tweed: [ 'wool', 'cashmere' ],
		velvet: [ 'satin', 'silk' ], patent: [ 'leather' ], mesh: [ 'lace' ] };
	// brand likeness: what each brand makes (item types, materials, styles) and at what price
	var BRANDV = null;
	function brandVecs() {
		if ( BRANDV ) { return BRANDV; }
		BRANDV = {};
		function inc( o, k, w ) { o[ k ] = ( o[ k ] || 0 ) + w; }
		CATALOG.forEach( function ( p ) {
			if ( ! p.b || ! p.p ) { return; }
			var v = BRANDV[ p.b ] || ( BRANDV[ p.b ] = { f: {}, n: 0, lp: 0 } );
			v.n++; v.lp += Math.log( p.p );
			inc( v.f, 'n:' + nounOf( p ), 1 ); inc( v.f, 'k:' + ( p.k || [] )[ 0 ], 0.6 );
			( p.m || [] ).forEach( function ( m ) { inc( v.f, 'm:' + m, 0.7 ); } );
			( p.y || [] ).forEach( function ( y ) { inc( v.f, 'y:' + y, 0.5 ); } );
		} );
		for ( var b in BRANDV ) {
			var v = BRANDV[ b ], sq = 0;
			v.lp /= v.n;
			for ( var k in v.f ) { sq += v.f[ k ] * v.f[ k ]; }
			v.len = Math.sqrt( sq ) || 1;
		}
		return BRANDV;
	}
	function brandSim( a, b ) {
		var V = brandVecs(), va = V[ a ], vb = V[ b ];
		if ( ! va || ! vb ) { return 0; }
		var dot = 0;
		for ( var k in va.f ) { if ( vb.f[ k ] ) { dot += va.f[ k ] * vb.f[ k ]; } }
		return dot / ( va.len * vb.len ) * ( 0.4 + 0.6 * Math.exp( -Math.pow( ( va.lp - vb.lp ) / 0.6, 2 ) ) );
	}
	function tasteTools( pr ) {
		var mb = maxOf( pr.brand ), mcol = maxOf( pr.color ), mmat = maxOf( pr.mat );
		var likedB = top( pr.brand, 5 ), likedC = top( pr.color, 3 ), likedM = top( pr.mat, 3 ), memo = {};
		return {
			mb: mb, mcol: mcol, mmat: mmat,
			// the liked brand this brand is closest to
			brand: function ( b ) {
				if ( memo[ b ] ) { return memo[ b ]; }
				var best = { v: 0, lb: '' };
				likedB.forEach( function ( lb ) { if ( lb === b ) { return; } var v = brandSim( b, lb ) * Math.sqrt( pr.brand[ lb ] / mb ); if ( v > best.v ) { best = { v: v, lb: lb }; } } );
				return ( memo[ b ] = best );
			},
			// a colour that goes with one of the visitor's colours
			pair: function ( c ) {
				var best = { v: 0, lc: '' };
				likedC.forEach( function ( lc ) { if ( lc !== c && ( COLOR_PAIR[ lc ] || [] ).indexOf( c ) >= 0 ) { var v = pr.color[ lc ] / mcol; if ( v > best.v ) { best = { v: v, lc: lc }; } } } );
				return best;
			},
			// a material close to one the visitor likes
			near: function ( ms ) {
				var best = { v: 0, m: '', lm: '' };
				( ms || [] ).forEach( function ( m ) {
					if ( pr.mat[ m ] ) { return; }
					likedM.forEach( function ( lm ) { if ( ( MAT_NEAR[ lm ] || [] ).indexOf( m ) >= 0 ) { var v = pr.mat[ lm ] / mmat; if ( v > best.v ) { best = { v: v, m: m, lm: lm }; } } } );
				} );
				return best;
			}
		};
	}
	function priceFit( pr, p, width ) { return pr.center ? Math.exp( -Math.pow( ( Math.log( p.p ) - pr.center ) / width, 2 ) ) : 0.5; }
	// variety caps: per brand, per item type, and per "reason group" (which liked item / which kind of discovery)
	function diverse( list, n, perBrand, perNoun, perGroup ) {
		var out = [], b = {}, nn = {}, t = {}, g = {};
		for ( var i = 0; i < list.length && out.length < n; i++ ) {
			var r = list[ i ], k = nounOf( r.p ) || ( r.p.k || [] )[ 0 ], tk = r.p.b + '|' + r.p.t, gk = r.g || '';
			if ( t[ tk ] || ( b[ r.p.b ] || 0 ) >= perBrand || ( nn[ k ] || 0 ) >= perNoun || ( perGroup && ( g[ gk ] || 0 ) >= perGroup ) ) { continue; }
			t[ tk ] = 1; b[ r.p.b ] = ( b[ r.p.b ] || 0 ) + 1; nn[ k ] = ( nn[ k ] || 0 ) + 1; g[ gk ] = ( g[ gk ] || 0 ) + 1; out.push( r );
		}
		return out;
	}
	function usable( pr, p, ex ) { return ! p.o && p.p > 0 && ! pr.owned[ p.id ] && ! pr.seen[ p.id ] && ! ex[ p.id ]; }

	function crossSell( pr, ex, n ) {
		var mn = maxOf( pr.noun ), nt = 0;
		for ( var k in pr.noun ) { nt += pr.noun[ k ]; }
		var liked = top( pr.noun, 4 ).filter( function ( l ) { return pr.noun[ l ] >= 0.2 * mn; } );
		if ( ! liked.length ) { return []; }
		var T = tasteTools( pr ), out = [];
		CATALOG.forEach( function ( p ) {
			if ( ! usable( pr, p, ex ) ) { return; }
			var n2 = nounOf( p );
			if ( ! n2 || ( pr.noun[ n2 ] || 0 ) / nt > 0.25 ) { return; }   // already one of their item types
			var best = 0, from = '';
			liked.forEach( function ( l ) { if ( l !== n2 && compOf( l ).indexOf( q( n2 ) ) >= 0 ) { var v = pr.noun[ l ] / mn; if ( v > best ) { best = v; from = l; } } } );
			if ( ! best ) { return; }
			var s = 2.5 * best;
			if ( p.c ) { s += 0.6 * ( pr.color[ p.c ] || 0 ) / T.mcol + 0.8 * T.pair( p.c ).v; }
			s += pr.brand[ p.b ] ? 1.0 * pr.brand[ p.b ] / T.mb : 0.8 * T.brand( p.b ).v;
			( p.m || [] ).forEach( function ( m ) { s += 0.4 * ( pr.mat[ m ] || 0 ) / T.mmat; } );
			s += 1.0 * priceFit( pr, p, 0.75 );
			if ( p.r > p.p ) { s += 0.3; }
			out.push( { p: p, s: s, g: from, why: { kind: 'cross', text: 'משלים את ' + thePhrase( from ) + ' שאהבת' } } );
		} );
		out.sort( function ( a, b ) { return b.s - a.s; } );
		// every liked item type gets its share of the complements
		var groups = {}; out.forEach( function ( r ) { groups[ r.g ] = 1; } );
		return diverse( out, n, 2, 2, Math.ceil( n / Math.max( 1, Object.keys( groups ).length ) ) );
	}

	function discover( pr, ex, n ) {
		var T = tasteTools( pr ), mc = maxOf( pr.cat ), mn = maxOf( pr.noun ), out = [];
		CATALOG.forEach( function ( p ) {
			if ( ! usable( pr, p, ex ) || pr.brand[ p.b ] ) { return; }   // new brands only
			var s = 0, why = null, wv = 0;
			var g = '';
			function reason( v, kind, text ) { s += v; if ( v > wv ) { wv = v; g = kind; why = { kind: 'discover', text: text }; } }
			var bs = T.brand( p.b );
			if ( bs.v > 0.3 ) { reason( 2.4 * bs.v, 'brand', 'מותג קרוב ל-' + bs.lb + ' שאהבת' ); }
			if ( p.c && ( pr.color[ p.c ] || 0 ) < 0.3 * T.mcol ) {
				var pc = T.pair( p.c );
				if ( pc.v ) { reason( 1.4 * pc.v, 'color', COLOR_NAME[ p.c ] + ', הולך עם ה' + COLOR_NAME[ pc.lc ] + ' שלך' ); }
			}
			var nm = T.near( p.m );
			if ( nm.v ) { reason( 1.6 * nm.v, 'mat', MAT_NAME[ nm.m ] + ', קרוב ל' + MAT_NAME[ nm.lm ] + ' שאהבת' ); }
			if ( wv < 0.5 ) { return; }
			s += 1.2 * ( pr.cat[ ( p.k || [] )[ 0 ] ] || 0 ) / mc + 1.0 * ( pr.noun[ nounOf( p ) ] || 0 ) / mn + 1.0 * priceFit( pr, p, 0.55 );
			out.push( { p: p, s: s, g: g, why: why } );
		} );
		out.sort( function ( a, b ) { return b.s - a.s; } );
		// a mix of new brands, colours and materials; if one kind runs short, the others fill in
		var mix = diverse( out, n, 1, 2, Math.ceil( n / 3 ) );
		return mix.length >= n ? mix : mix.concat( diverse( out.filter( function ( r ) { return mix.indexOf( r ) < 0; } ), n - mix.length, 1, 2 ) );
	}

	function recentSeen( pr ) {
		var ids = [], seen = {};
		for ( var i = S.events.length - 1; i >= 0; i-- ) {
			var ev = S.events[ i ];
			if ( ( ev.type === 'view' || ev.type === 'click' || ev.type === 'cart' ) && ev.id && ! seen[ ev.id ] && byId[ ev.id ] && ! pr.owned[ ev.id ] ) {
				seen[ ev.id ] = 1; ids.push( byId[ ev.id ] );
			}
			if ( ids.length >= 8 ) { break; }
		}
		return ids;
	}

	/* ---- UI ------------------------------------------------------------------ */
	var ui = {};
	var SPARK = '<svg class="emfy-spark" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 2.5l2.1 6 6 2.1-6 2.1-2.1 6-2.1-6-6-2.1 6-2.1z" fill="currentColor"/><path class="s2" d="M19 1.5l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z" fill="currentColor"/></svg>';
	var CSS = '' +
	'.emfy-root,.emfy-page,.emfy-intro{font-family:inherit;direction:rtl;color:#000}' +
	'.emfy-spark{width:1em;height:1em;display:inline-block;vertical-align:-.12em}' +
	'.emfy-spark .s2{transform-origin:19px 5px;animation:emfy-pulse 2.4s ease-in-out infinite}' +
	'@keyframes emfy-pulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(.55);opacity:.5}}' +
	/* inline section under NEW ARRIVED */
	'.emfy-inline-wrap{width:calc(100% - 72px);max-width:1480px;margin:70px auto 60px}.emfy-inline{position:relative;width:100%;box-sizing:border-box;padding:34px 36px 40px;border:1px solid #000;background:#fff;clip-path:inset(50% 50% 50% 50%);font-family:inherit;direction:rtl;color:#000}' +
	'.emfy-inline.is-in{animation:emfy-open 1.4s cubic-bezier(.77,0,.18,1) forwards,emfy-blink 1.8s ease-in-out 1.4s infinite}' +
	'@keyframes emfy-blink{0%,100%{border-color:#000}50%{border-color:rgba(0,0,0,.12)}}' +
	'.emfy-inline>*{opacity:0;transform:translateY(12px)}' +
	'.emfy-inline.is-in>*{opacity:1;transform:none;transition:opacity .7s ease,transform .7s ease;transition-delay:.9s}' +
	'.emfy-inline.is-in>.emfy-cards{transition-delay:1.05s}.emfy-inline.is-in>.emfy-inline-cta{transition-delay:1.3s}' +
	'.emfy-inline-title{margin:0 0 26px;text-align:center;font-size:24px;font-weight:700;letter-spacing:.04em;line-height:1.2;color:#000}' +
	'.emfy-inline-title .emfy-spark{font-size:.8em;margin-left:.3em;vertical-align:.2em}' +
	'.emfy-inline .emfy-cards{gap:36px}' +
	'.emfy-inline-cta{display:block;width:min(560px,100%);margin:34px auto 0;background:#000!important;color:#fff!important;border:1px solid #000!important;border-radius:0!important;padding:22px 20px;font:600 15px/1 inherit;letter-spacing:.22em;cursor:pointer;transition:background .2s,color .2s}' +
	'.emfy-inline-cta:hover{background:#fff!important;color:#000!important}' +
	'@media(max-width:760px){.emfy-inline-wrap{width:calc(100% - 24px)}.emfy-inline{padding:22px 14px 28px}.emfy-inline .emfy-cards{gap:14px}}' +
	/* floating tab */
	'.emfy-tab{position:fixed;bottom:22px;left:84px;z-index:99990;background:#000!important;color:#fff;border:0;padding:11px 16px;font:600 12px/1 inherit;letter-spacing:.2em;cursor:pointer;display:flex;gap:8px;align-items:center}' +
	'.emfy-tab:hover{background:#222}' +
	/* intro */
	'.emfy-intro{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:4vh 4vw;background:rgba(255,255,255,0);transition:background .6s;pointer-events:none}' +
	'.emfy-intro.is-in{background:rgba(255,255,255,.8);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);pointer-events:auto}' +
	'.emfy-intro.is-out{opacity:0;transition:opacity .4s}' +
	'.emfy-frame{position:relative;width:min(1080px,100%);max-height:100%;max-height:92vh;overflow:auto;background:#fff;border:1px solid #000;padding:clamp(20px,3vw,40px);clip-path:inset(50% 50% 50% 50%);box-sizing:border-box}' +
	'.emfy-intro.is-in .emfy-frame{animation:emfy-open 1.25s cubic-bezier(.77,0,.18,1) forwards}' +
	'@keyframes emfy-open{0%{clip-path:inset(50% 50% 50% 50%)}38%{clip-path:inset(49.7% 0 49.7% 0)}100%{clip-path:inset(0 0 0 0)}}' +
	'.emfy-frame>*{opacity:0;transform:translateY(12px)}' +
	'.emfy-intro.is-in .emfy-frame>*{opacity:1;transform:none;transition:opacity .7s ease,transform .7s ease;transition-delay:.85s}' +
	'.emfy-intro.is-in .emfy-frame>.emfy-cards{transition-delay:1s}' +
	'.emfy-intro.is-in .emfy-frame>.emfy-cta-row{transition-delay:1.25s}' +
	'.emfy-intro .emfy-x{position:absolute;top:10px;left:14px;z-index:2;background:none;border:0;font-size:22px;cursor:pointer;line-height:1;padding:6px}' +
	'.emfy-title{text-align:center;margin:0 0 6px;font-size:clamp(34px,6vw,64px);font-weight:300;letter-spacing:.34em;padding-right:.34em;line-height:1.1}' +
	'.emfy-title .emfy-spark{font-size:.5em;margin-left:.35em;vertical-align:.45em}' +
	'.emfy-subtitle{text-align:center;margin:0 0 clamp(18px,3vw,34px);font-size:14px;color:#555;letter-spacing:.04em}' +
	'.emfy-cards .emfy-pic{aspect-ratio:4/5}.emfy-cards{display:grid;grid-template-columns:repeat(4,1fr);gap:clamp(10px,2vw,22px)}' +
	'.emfy-cta-row{display:flex;justify-content:center;align-items:center;gap:22px;margin-top:clamp(20px,3vw,34px);flex-wrap:wrap}' +
	'.emfy-cta{background:#000!important;color:#fff!important;border:1px solid #000!important;border-radius:0!important;padding:15px 34px;font:600 13px/1 inherit;letter-spacing:.2em;cursor:pointer;transition:background .2s,color .2s}' +
	'.emfy-cta:hover{background:#fff!important;color:#000!important}' +
	'.emfy-link{background:none!important;color:#000!important;border:0;border-bottom:1px solid #000;padding:2px 0;font:13px/1.2 inherit;cursor:pointer}' +
	/* cards (shared) */
	'.emfy-item{display:block;text-decoration:none;color:inherit}' +
	'.emfy-pic{position:relative;display:block;aspect-ratio:3/4;background:#f3f3f3;overflow:hidden}' +
	'.emfy-pic img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .5s}' +
	'.emfy-item:hover .emfy-pic img{transform:scale(1.04)}' +
	'.emfy-why{position:absolute;right:0;bottom:0;background:#000;color:#fff;font-size:10.5px;padding:4px 8px;line-height:1.3;max-width:100%;box-sizing:border-box}' +
	'.emfy-brand{display:block;margin-top:9px;font-size:11px;letter-spacing:.14em;color:#000;direction:ltr;text-align:right;font-weight:600}' +
	'.emfy-name{display:block;font-size:13px;margin-top:2px;line-height:1.35;color:#333}' +
	'.emfy-price{display:block;font-size:13px;margin-top:3px}' +
	'.emfy-price del{color:#888;margin-right:7px}' +
	/* full page */
	'html.emfy-paged main#maincontent{display:none!important}' +
	'.emfy-page{display:none;padding:clamp(30px,5vw,70px) clamp(16px,4vw,60px) 80px;max-width:1500px;margin:0 auto;box-sizing:border-box}' +
	'html.emfy-paged .emfy-page{display:block}' +
	'.emfy-page .emfy-title{margin-top:0}' +
	'.emfy-page-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:34px 20px}' +
	'.emfy-sec{margin:44px 0 16px;font-size:12px;letter-spacing:.2em;font-weight:600;border-bottom:1px solid #000;padding-bottom:10px}' +
	'.emfy-row{display:flex;gap:14px;overflow:auto;padding-bottom:6px}.emfy-row .emfy-item{flex:0 0 130px}' +
	'.emfy-row .emfy-name,.emfy-row .emfy-price{display:none}' +
	'.emfy-prof{font-size:13px;line-height:1.9;color:#333;border:1px solid #ddd;padding:16px 20px}' +
	'.emfy-prof span{display:inline-block;border:1px solid #000;padding:0 9px;margin:2px 0 2px 6px}' +
	'.emfy-log{font-size:12px;color:#777;line-height:1.8;margin-top:10px}' +
	'.emfy-btn{background:none;border:1px solid #000;padding:8px 16px;font-size:12px;cursor:pointer;margin-top:14px}' +
	'.emfy-hint{margin:-6px 0 18px;font-size:13px;color:#666}.emfy-more-row{text-align:center;margin-top:34px}' +
	'.emfy-inline .emfy-cards{row-gap:34px}' +
	'.emfy-empty{padding:10px 0 0;text-align:center;color:#555;font-size:14px}' +
	'html.emfy-lock{overflow:hidden}' +
	'@media(max-width:760px){.emfy-cards{grid-template-columns:repeat(2,1fr)}.emfy-page-grid{grid-template-columns:repeat(2,1fr);gap:24px 12px}.emfy-tab{left:74px;bottom:18px}}';

	function esc( s ) { return String( s == null ? '' : s ).replace( /&/g, '&amp;' ).replace( /</g, '&lt;' ).replace( />/g, '&gt;' ).replace( /"/g, '&quot;' ); }
	function money( n ) { return '₪' + Math.round( n ).toLocaleString( 'en-US' ); }
	function img( p ) { return p.i ? IMG_BASE + p.i : ''; }
	function item( p, why ) {
		var sale = p.r > p.p;
		return '<a class="emfy-item" href="' + esc( 'https://www.emanuel.co.il' + p.u ) + '" data-id="' + esc( p.id ) + '">' +
			'<span class="emfy-pic"><img loading="lazy" alt="" src="' + esc( img( p ) ) + '">' + ( why ? '<span class="emfy-why">' + esc( why.text ) + '</span>' : '' ) + '</span>' +
			'<span class="emfy-brand">' + esc( p.b ) + '</span><span class="emfy-name">' + esc( p.t ) + '</span>' +
			'<span class="emfy-price">' + ( sale ? money( p.p ) + '<del>' + money( p.r ) + '</del>' : money( p.p ) ) + '</span></a>';
	}
	var CAT_NAME = { '/clothes': 'בגדים', '/shoes': 'נעליים', '/bags': 'תיקים', '/accessories': 'אקססוריז' };
	function chips( label, keys, names ) {
		return keys.length ? '<br>' + label + ': ' + keys.map( function ( k ) { return '<span>' + esc( names ? names[ k ] || k : k ) + '</span>'; } ).join( '' ) : '';
	}
	function top( map, n ) { return Object.keys( map ).sort( function ( a, b ) { return map[ b ] - map[ a ]; } ).slice( 0, n ); }

	// Ranked picks for a profile; with no history, the deepest real discounts.
	function picks( pr, n ) {
		var list;
		if ( pr.any ) { list = rank( pr ); }
		else {
			list = CATALOG.filter( function ( p ) { return ! p.o && p.r > p.p; } )
				.sort( function ( a, b ) { return ( b.r - b.p ) / b.r - ( a.r - a.p ) / a.r; } )
				.map( function ( p ) { return { p: p, why: { text: 'במבצע' } }; } );
		}
		// the first four cards come from four brands; after that, score order
		var out = [], used = {}, rest = [];
		list.forEach( function ( r ) { if ( out.length < 4 && ! used[ r.p.b ] ) { used[ r.p.b ] = 1; out.push( r ); } else { rest.push( r ); } } );
		return out.concat( rest ).slice( 0, n );
	}
	function idSet( lists ) { var o = {}; lists.forEach( function ( l ) { l.forEach( function ( r ) { o[ r.p.id ] = 1; } ); } ); return o; }
	// the homepage block: mostly the visitor's own picks, with two that complete the look and one discovery
	function mixed( pr, n ) {
		var main = picks( pr, n );
		if ( ! pr.any ) { return main; }
		var ex = idSet( [ main.slice( 0, 5 ) ] );
		var cs = crossSell( pr, ex, 2 ), ds = discover( pr, idSet( [ main.slice( 0, 5 ), cs ] ), 1 );
		var pool = main.filter( function ( r ) { return ! idSet( [ cs, ds ] )[ r.p.id ]; } ), out = [];
		[ 'm', 'm', 'm', 'm', 'c', 'm', 'd', 'c' ].forEach( function ( k ) {
			var r = k === 'c' ? cs.shift() : k === 'd' ? ds.shift() : null;
			out.push( r || pool.shift() );
		} );
		return out.filter( Boolean ).concat( pool ).slice( 0, n );
	}

	function renderPage() {
		var pr = profile(), el = ui.page;
		var counts = { search: 0, view: 0, click: 0, cart: 0, buy: 0, brand: 0 };
		S.events.forEach( function ( e ) { counts[ e.type ] = ( counts[ e.type ] || 0 ) + 1; } );
		var html = '<h1 class="emfy-title">FOR YOU ' + SPARK + '</h1><p class="emfy-subtitle">' +
			( pr.any ? 'נבחר עבורך לפי מה שחיפשת, צפית והוספת לעגלה' : 'ההמלצות יתחילו להתאים אחרי שתגלוש באתר' ) + '</p>';
		var rec = pr.any ? recentSeen( pr ) : [];
		if ( rec.length ) { html += '<div class="emfy-sec">המשך מאיפה שהפסקת</div><div class="emfy-row">' + rec.map( function ( p ) { return item( p ); } ).join( '' ) + '</div>'; }
		var cards = function ( l ) { return l.map( function ( r ) { return item( r.p, r.why ); } ).join( '' ); };
		var main = picks( pr, ui.more || 36 );
		html += '<div class="emfy-sec">' + ( pr.any ? 'הבחירות שלנו בשבילך' : 'ההנחות הגדולות עכשיו' ) + '</div><div class="emfy-page-grid">' + cards( main.slice( 0, 12 ) ) + '</div>';
		if ( pr.any ) {
			var ex = idSet( [ main ] ), cs = crossSell( pr, ex, 8 ), ds = discover( pr, idSet( [ main, cs ] ), 8 );
			if ( cs.length ) { html += '<div class="emfy-sec">משלים את הלוק</div><p class="emfy-hint">פריטים מקטגוריות אחרות שהולכים עם מה שאהבת</p><div class="emfy-page-grid">' + cards( cs ) + '</div>'; }
			if ( ds.length ) { html += '<div class="emfy-sec">אולי יעניין אותך</div><p class="emfy-hint">מותגים, צבעים וחומרים שעוד לא בחרת, קרובים לטעם שלך</p><div class="emfy-page-grid">' + cards( ds ) + '</div>'; }
		}
		if ( main.length > 12 ) { html += '<div class="emfy-sec">' + ( pr.any ? 'עוד בשבילך' : 'עוד הנחות' ) + '</div><div class="emfy-page-grid">' + cards( main.slice( 12 ) ) + '</div>'; }
		if ( main.length >= ( ui.more || 36 ) ) { html += '<div class="emfy-more-row"><button type="button" class="emfy-cta" data-act="more">עוד המלצות</button></div>'; }
		var qlist = Object.keys( pr.queries ).sort( function ( a, b ) { return pr.queries[ b ].w - pr.queries[ a ].w; } ).slice( 0, 5 ).map( function ( k ) { return pr.queries[ k ].q; } );
		html += '<div class="emfy-sec">מה למדנו עליך (דמו)</div><div class="emfy-prof">' +
			'חיפושים ' + counts.search + ' · צפיות ' + counts.view + ' · קליקים ' + counts.click + ' · עגלה ' + counts.cart + ' · מותגים ' + counts.brand + ' · רכישות ' + counts.buy +
			( top( pr.brand, 4 ).length ? '<br>מותגים: ' + top( pr.brand, 4 ).map( function ( b ) { return '<span>' + esc( b ) + '</span>'; } ).join( '' ) : '' ) +
			( top( pr.cat, 4 ).length ? '<br>קטגוריות: ' + top( pr.cat, 4 ).map( function ( c ) { return '<span>' + esc( CAT_NAME[ c ] || c.replace( /^\//, '' ) ) + '</span>'; } ).join( '' ) : '' ) +
			chips( 'חומרים', top( pr.mat, 4 ), MAT_NAME ) +
			chips( 'צבעים', top( pr.color, 4 ), COLOR_NAME ) +
			chips( 'גזרות', top( pr.fit, 6 ).filter( function ( k ) { return k.indexOf( '*|' ) !== 0; } ).slice( 0, 4 ).map( function ( k ) {
				var x = k.split( '|' ); return ( x[ 0 ] ? x[ 0 ] + ' בגזרה ' : 'גזרה ' ) + FIT_NAME[ x[ 1 ] ];
			} ), null ) +
			chips( 'סגנונות', top( pr.style, 4 ), STYLE_NAME ) +
			( qlist.length ? '<br>חיפושים: ' + qlist.map( function ( q ) { return '<span>' + esc( q ) + '</span>'; } ).join( '' ) : '' ) +
			( pr.center ? '<br>מחיר טיפוסי: ' + money( Math.exp( pr.center ) ) : '' ) + '</div>' +
			'<div class="emfy-log">' + S.events.slice( -10 ).reverse().map( function ( e ) {
				var p = byId[ e.id ], label = { search: 'חיפוש', view: 'צפייה', click: 'קליק', cart: 'עגלה', buy: 'רכישה', brand: 'מותג' }[ e.type ];
				return esc( new Date( e.ts ).toLocaleTimeString( 'he-IL', { hour: '2-digit', minute: '2-digit' } ) ) + ' · ' + label + ' · ' + esc( e.q || e.b || ( p ? p.b + ' ' + p.t : e.id ) );
			} ).join( '<br>' ) + '</div><button type="button" class="emfy-btn" data-act="reset">איפוס</button>';
		el.innerHTML = html;
	}

	function refresh() { if ( ui.page && document.documentElement.classList.contains( 'emfy-paged' ) ) { renderPage(); } }

	/* full page: header and footer stay, the page's own content gives way */
	function openPage( push ) {
		closeIntro( true );
		renderPage();
		document.documentElement.classList.add( 'emfy-paged' );
		if ( push !== false && location.hash !== '#foryou' ) { try { history.pushState( { emfy: 1 }, '', '#foryou' ); } catch ( e ) {} }
		window.scrollTo( 0, 0 );
	}
	function closePage() {
		document.documentElement.classList.remove( 'emfy-paged' );
		if ( location.hash === '#foryou' ) { try { history.replaceState( null, '', location.pathname + location.search ); } catch ( e ) {} }
	}
	function syncHash() {
		if ( location.hash === '#foryou' ) { openPage( false ); } else { document.documentElement.classList.remove( 'emfy-paged' ); }
	}

	/* homepage intro: a frame that opens from the centre outwards */
	function closeIntro( silent ) {
		var n = ui.intro; if ( ! n ) { return; }
		ui.intro = null;
		document.documentElement.classList.remove( 'emfy-lock' );
		if ( silent ) { n.remove(); return; }
		n.classList.add( 'is-out' );
		setTimeout( function () { n.remove(); }, 450 );
	}
	function showIntro() {
		var pr = profile(), cards = picks( pr, 4 );
		if ( cards.length < 2 ) { return; }
		var n = document.createElement( 'div' );
		n.className = 'emfy-intro'; n.setAttribute( 'dir', 'rtl' ); n.setAttribute( 'role', 'dialog' ); n.setAttribute( 'aria-label', 'FOR YOU' );
		n.innerHTML = '<div class="emfy-frame"><button type="button" class="emfy-x" aria-label="סגירה">&#10005;</button>' +
			'<h2 class="emfy-title">FOR YOU ' + SPARK + '</h2>' +
			'<p class="emfy-subtitle">' + ( pr.any ? 'נבחר עבורך לפי מה שחיפשת, צפית והוספת לעגלה' : 'הבחירה שלנו להיום — ככל שתגלוש, היא תתאים את עצמה אליך' ) + '</p>' +
			'<div class="emfy-cards">' + cards.map( function ( r ) { return item( r.p, r.why ); } ).join( '' ) + '</div>' +
			'<div class="emfy-cta-row"><button type="button" class="emfy-cta">לעמוד המלא</button><button type="button" class="emfy-link">אולי אחר כך</button></div></div>';
		document.body.appendChild( n );
		ui.intro = n;
		document.documentElement.classList.add( 'emfy-lock' );
		try { sessionStorage.setItem( 'emfy_intro', '1' ); } catch ( e ) {}
		requestAnimationFrame( function () { requestAnimationFrame( function () { n.classList.add( 'is-in' ); } ); } );
		n.querySelector( '.emfy-x' ).addEventListener( 'click', function () { closeIntro(); } );
		n.querySelector( '.emfy-link' ).addEventListener( 'click', function () { closeIntro(); } );
		n.querySelector( '.emfy-cta' ).addEventListener( 'click', function () { openPage(); } );
		n.addEventListener( 'click', function ( e ) { if ( e.target === n ) { closeIntro(); } } );
		n.querySelector( '.emfy-cards' ).addEventListener( 'click', function ( e ) {
			var a = e.target.closest && e.target.closest( '.emfy-item' );
			if ( a ) { log( 'click', { id: a.getAttribute( 'data-id' ), from: 'foryou' } ); }
		} );
	}

	/* inline section under the homepage's NEW ARRIVED slider: opens from the centre as it scrolls into view */
	function mountInline() {
		var done = false;
		function find() {
			var ws = document.querySelectorAll( '.idus-slider-wrapper' );
			for ( var i = 0; i < ws.length; i++ ) { if ( /NEW ARRIVED/i.test( ws[ i ].textContent.slice( 0, 400 ) ) ) { return ws[ i ]; } }
			return null;
		}
		function mount( anchor ) {
			if ( done || document.querySelector( '.emfy-inline' ) ) { return; }
			done = true;
			var pr = profile(), cards = mixed( pr, 8 );
			if ( cards.length < 2 ) { return; }
			var n = document.createElement( 'section' );
			n.className = 'emfy-inline'; n.setAttribute( 'dir', 'rtl' ); n.setAttribute( 'aria-label', 'FOR YOU' );
			n.innerHTML = '<h2 class="emfy-inline-title">FOR YOU ' + SPARK + '</h2>' +
				'<div class="emfy-cards">' + cards.map( function ( r ) { return item( r.p, r.why ); } ).join( '' ) + '</div>' +
				'<button type="button" class="emfy-inline-cta">לפתיחת ה-FOR YOU המלא</button>';
			var wrap = document.createElement( 'div' ); wrap.className = 'emfy-inline-wrap'; wrap.appendChild( n );
			anchor.parentNode.insertBefore( wrap, anchor.nextSibling );
			n.querySelector( '.emfy-inline-cta' ).addEventListener( 'click', function () { openPage(); } );
			n.querySelector( '.emfy-cards' ).addEventListener( 'click', function ( e ) {
				var a = e.target.closest && e.target.closest( '.emfy-item' );
				if ( a ) { log( 'click', { id: a.getAttribute( 'data-id' ), from: 'foryou' } ); }
			} );
			if ( 'IntersectionObserver' in window ) {
				var io = new IntersectionObserver( function ( es ) {
					if ( es[ 0 ].isIntersecting ) { n.classList.add( 'is-in' ); io.disconnect(); }
				}, { threshold: 0.2 } );
				io.observe( wrap );
			} else { n.classList.add( 'is-in' ); }
		}
		var a = find();
		if ( a ) { mount( a ); return; }
		var mo = new MutationObserver( function () { var f = find(); if ( f ) { mo.disconnect(); mount( f ); } } );
		mo.observe( document.body, { childList: true, subtree: true } );
		setTimeout( function () { mo.disconnect(); }, 15000 );
	}

	function build() {
		var st = document.createElement( 'style' ); st.textContent = CSS; document.head.appendChild( st );
		var tab = document.createElement( 'button' );
		tab.type = 'button'; tab.className = 'emfy-tab emfy-root'; tab.setAttribute( 'aria-label', 'FOR YOU' );
		tab.innerHTML = 'FOR YOU ' + SPARK;
		document.body.appendChild( tab );
		var page = document.createElement( 'section' );
		page.className = 'emfy-page'; page.setAttribute( 'dir', 'rtl' );
		var main = document.getElementById( 'maincontent' );
		if ( main && main.parentNode ) { main.parentNode.insertBefore( page, main ); } else { document.body.appendChild( page ); }
		ui = { tab: tab, page: page, root: page };

		tab.addEventListener( 'click', function () { if ( document.documentElement.classList.contains( 'emfy-paged' ) ) { closePage(); } else { openPage(); } } );
		page.addEventListener( 'click', function ( e ) {
			if ( e.target.getAttribute && e.target.getAttribute( 'data-act' ) === 'reset' ) { S = { events: [], cart: [] }; save(); ui.more = 36; renderPage(); return; }
			if ( e.target.getAttribute && e.target.getAttribute( 'data-act' ) === 'more' ) { ui.more = ( ui.more || 36 ) + 12; renderPage(); return; }
			var a = e.target.closest && e.target.closest( '.emfy-item' );
			if ( a ) { log( 'click', { id: a.getAttribute( 'data-id' ), from: 'foryou' } ); }
		} );
		document.addEventListener( 'keydown', function ( e ) { if ( e.key === 'Escape' ) { closeIntro(); } } );
		window.addEventListener( 'popstate', syncHash );
		window.addEventListener( 'hashchange', syncHash );
		window.emfy = { open: openPage, close: closePage, intro: showIntro, state: function () { return S; }, rank: function () { return rank( profile() ); } };

		if ( location.hash === '#foryou' ) { openPage( false ); return; }
		var home = /^\/(index\.php|home)?\/?$/.test( location.pathname );
		if ( ! home ) { return; }
		mountInline();
		// the full-screen frame intro is kept for ?emfy_intro=1 only
		if ( /[?&]emfy_intro=1\b/.test( location.search ) ) {
			var go = function () { setTimeout( showIntro, 700 ); };
			if ( document.readyState === 'complete' ) { go(); } else { window.addEventListener( 'load', go ); }
		}
	}

	collectPage();
	if ( document.readyState === 'loading' ) { document.addEventListener( 'DOMContentLoaded', build ); } else { build(); }
}() );
