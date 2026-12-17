/**
 * Factory54 "For you" — demo.
 *
 * Learns from ONE visitor's own behaviour on factory54.co.il (searches, product views, card clicks, brand pages,
 * add to cart, purchases), kept only in this browser's localStorage, and turns it into a personal FOR YOU page.
 * No server. The catalog is embedded at build time (build.mjs injects it).
 *
 * Switch on: ?f54fy=on once (?f54fy=off to switch off). Reset: ?f54fy=reset, or the "איפוס" button.
 */
( function () {
	'use strict';
	if ( window.__f54fy ) { return; }
	window.__f54fy = true;

	// Demo gate: nothing runs for ordinary visitors.
	( function () {
		try {
			var m = /[?&]f54fy=(on|off)\b/.exec( location.search );
			if ( m ) { if ( m[ 1 ] === 'on' ) { localStorage.setItem( 'f54fy_on', '1' ); } else { localStorage.removeItem( 'f54fy_on' ); } }
			if ( localStorage.getItem( 'f54fy_on' ) !== '1' ) { window.__f54fyOff = true; }
		} catch ( e ) { window.__f54fyOff = true; }
	}() );
	if ( window.__f54fyOff ) { return; }

	var CATALOG = __CATALOG__;          // [{id,t,e,u,i,b,p,r,d,k,s}]
	var IMG_BASE = 'https://cdn.shopify.com/s/files/';
	var KEY = 'f54fy_v1';
	var DAY = 864e5;
	var HALF_LIFE = 14 * DAY;
	var WEIGHT = { search: 1.2, click: 1.5, view: 2, cart: 4.5, buy: 3, brand: 3.5 };
	var DEPT_NAME = { women: 'נשים', men: 'גברים', kids: 'ילדים', beauty: 'ביוטי', lifestyle: 'לייף סטייל' };
	var MAT_NAME = { leather: 'עור', suede: 'זמש', wool: 'צמר', cashmere: 'קשמיר', silk: 'משי', linen: 'פשתן', cotton: 'כותנה',
		denim: 'דנים', knit: 'סריג', satin: 'סאטן', velvet: 'קטיפה', lace: 'תחרה', shearling: 'פרווה', corduroy: 'קורדרוי',
		tweed: 'טוויד', sequin: 'פאייטים', nylon: 'ניילון', mesh: 'רשת' };
	var COLOR_NAME = { black: 'שחור', cream: 'שמנת', white: 'לבן', navy: 'כחול כהה', blue: 'כחול', brown: 'חום', beige: "בז'",
		grey: 'אפור', green: 'ירוק', burgundy: 'בורדו', pink: 'ורוד', red: 'אדום', purple: 'סגול', yellow: 'צהוב', orange: 'כתום',
		metal: 'מטאלי', multi: 'צבעוני' };
	var FIT_NAME = { slim: 'צרה', skinny: 'סקיני', relaxed: 'רפויה', oversized: 'אוברסייז', straight: 'ישרה', wide: 'רחבה',
		cropped: 'קרופ', tapered: 'מצטמצמת', flare: 'מתרחבת', highwaist: 'מותן גבוה', mini: 'מיני', midi: 'מידי', maxi: 'מקסי' };
	var STYLE_NAME = { evening: 'ערב', wedding: 'חתונות', work: 'עבודה', street: 'סטריט', sport: 'ספורט', ski: 'סקי',
		vacation: 'חופשה', essentials: 'בייסיק' };
	function fitText( f ) {
		if ( f === 'highwaist' ) { return 'מותן גבוה, כמו שאהבת'; }
		if ( /^(mini|midi|maxi)$/.test( f ) ) { return 'באורך ' + FIT_NAME[ f ] + ', כמו שאהבת'; }
		return 'גזרה ' + FIT_NAME[ f ] + ', כמו שאהבת';
	}
	function nounOf( p ) { var k = p.k || []; return k.length > 1 ? k[ k.length - 1 ] : ''; }

	/* ---- catalog index ----------------------------------------------------- */
	var byId = {}, byHandle = {}, byBrandSlug = {};
	function slug( b ) { return String( b || '' ).toLowerCase().replace( /[^a-z0-9֐-׿]+/g, '-' ).replace( /^-+|-+$/g, '' ); }
	CATALOG.forEach( function ( p ) { byId[ p.id ] = p; byHandle[ p.u ] = p; if ( p.b ) { byBrandSlug[ slug( p.b ) ] = p.b; } } );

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

	if ( /[?&]f54fy=reset\b/.test( location.search ) ) { S = { events: [], cart: [] }; save(); }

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
	function handleFrom( href ) {
		var m = /\/products\/([^/?#]+)/.exec( href || '' );
		return m ? decodeURIComponent( m[ 1 ] ).toLowerCase() : '';
	}
	function collectPage() {
		var path = location.pathname;
		// purchase: Shopify's thank-you page turns the tracked cart into orders
		if ( /thank[-_]you|\/orders\/[0-9a-f]{16,}/i.test( path ) ) {
			S.cart.forEach( function ( id ) { log( 'buy', { id: id } ); } );
			S.cart = []; save();
			return;
		}
		// search
		var q = new URLSearchParams( location.search ).get( 'q' );
		if ( q && /^\/search/.test( path ) ) { log( 'search', { q: q.trim().slice( 0, 80 ) } ); return; }
		// brand page: /collections/joseph-women, /collections/tom-ford-beauty, /collections/la-mer
		var c = /^\/collections\/([^/?#]+)\/?$/.exec( path );
		if ( c ) {
			var h = decodeURIComponent( c[ 1 ] ).toLowerCase(), dm = /-(women|men|kids|beauty)$/.exec( h );
			var base = dm ? h.slice( 0, -dm[ 0 ].length ) : h;
			if ( byBrandSlug[ base ] ) { log( 'brand', { b: byBrandSlug[ base ], d: dm ? dm[ 1 ] : '' } ); }
			return;
		}
		// product view
		var p = byHandle[ handleFrom( path ) ];
		if ( p ) { log( 'view', { id: p.id } ); }
	}

	document.addEventListener( 'submit', function ( e ) {
		var f = e.target;
		if ( ! f || ! f.querySelector ) { return; }
		var qi = f.querySelector( 'input[name=q]' );
		if ( qi && qi.value.trim() && /search/.test( f.getAttribute( 'action' ) || '' ) ) { log( 'search', { q: qi.value.trim().slice( 0, 80 ) } ); }
	}, true );

	document.addEventListener( 'click', function ( e ) {
		var t = e.target;
		if ( ! t || ! t.closest || t.closest( '.f54fy-root, .f54fy-inline, .f54fy-intro' ) ) { return; }
		var a = t.closest( 'a[href*="/products/"]' );
		if ( ! a ) { return; }
		var card = a.closest( 'product-card' );
		var p = ( card && byId[ card.getAttribute( 'data-product-id' ) ] ) || byHandle[ handleFrom( a.getAttribute( 'href' ) ) ];
		if ( p ) { log( 'click', { id: p.id, from: /^\/search/.test( location.pathname ) || t.closest( '[id*=predictive]' ) ? 'search' : 'list' } ); }
	}, true );

	// Ajax add-to-cart: the theme posts to /cart/add.js; the answer names the product.
	( function () {
		function isAdd( url ) { return /\/cart\/add(\.js)?(\?|$)/.test( url || '' ); }
		function fromAnswer( j ) {
			var ids = [];
			if ( j && j.product_id ) { ids.push( j.product_id ); }
			( j && j.items || [] ).forEach( function ( it ) { if ( it.product_id ) { ids.push( it.product_id ); } } );
			ids.forEach( function ( id ) { log( 'cart', { id: String( id ) } ); } );
			return ids.length;
		}
		function fallback() { var p = byHandle[ handleFrom( location.pathname ) ]; if ( p ) { log( 'cart', { id: p.id } ); } }
		var f = window.fetch;
		if ( f ) {
			window.fetch = function ( u, o ) {
				var url = String( u && u.url || u ), r = f.apply( this, arguments );
				if ( isAdd( url ) ) {
					r.then( function ( res ) {
						if ( ! res.ok ) { return; }
						res.clone().json().then( function ( j ) { if ( ! fromAnswer( j ) ) { fallback(); } } ).catch( fallback );
					} ).catch( function () {} );
				}
				return r;
			};
		}
		var open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send;
		XMLHttpRequest.prototype.open = function ( m, u ) { this.__u = u; return open.apply( this, arguments ); };
		XMLHttpRequest.prototype.send = function () {
			var x = this;
			if ( isAdd( String( x.__u ) ) ) {
				x.addEventListener( 'load', function () {
					if ( x.status >= 300 ) { return; }
					try { if ( ! fromAnswer( JSON.parse( x.responseText ) ) ) { fallback(); } } catch ( e ) { fallback(); }
				} );
			}
			return send.apply( this, arguments );
		};
	}() );

	/* ---- profile + ranking -------------------------------------------------- */
	function decay( ts ) { return Math.pow( 0.5, ( Date.now() - ts ) / HALF_LIFE ); }
	function norm( s ) { return String( s || '' ).toLowerCase().replace( /['’`׳"״]+/g, '' ).replace( /[^\p{L}\p{N} ]+/gu, ' ' ).replace( /\s+/g, ' ' ).trim(); }
	function tokens( s ) { return norm( s ).split( ' ' ).filter( function ( w ) { return w.length > 1; } ); }

	function profile() {
		var brand = {}, cat = {}, dept = {}, price = [], queries = {}, owned = {}, carted = {}, seenIds = {};
		var color = {}, mat = {}, fit = {}, style = {};
		function add( map, key, w ) { if ( key ) { map[ key ] = ( map[ key ] || 0 ) + w; } }
		S.events.forEach( function ( ev ) {
			var w = ( WEIGHT[ ev.type ] || 1 ) * decay( ev.ts );
			if ( ev.type === 'search' ) {
				var key = norm( ev.q );
				queries[ key ] = { q: ev.q, w: ( queries[ key ] ? queries[ key ].w : 0 ) + w };
				return;
			}
			if ( ev.type === 'brand' ) { add( brand, ev.b, w ); add( dept, ev.d, w * 0.6 ); return; }
			var p = byId[ ev.id ];
			if ( ! p ) { return; }
			seenIds[ p.id ] = 1;
			add( brand, p.b, w );
			add( dept, p.d, w );
			( p.k || [] ).forEach( function ( c, i ) { add( cat, c, i ? w : w * 0.5 ); } );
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
		var dt = 0; for ( var d in dept ) { dt += dept[ d ]; }
		return { brand: brand, cat: cat, dept: dept, deptTotal: dt, color: color, mat: mat, fit: fit, style: style, center: center, queries: queries, owned: owned, carted: carted, seen: seenIds, any: S.events.length > 0 };
	}
	function maxOf( o ) { var m = 0; for ( var k in o ) { if ( o[ k ] > m ) { m = o[ k ]; } } return m || 1; }

	function rank( pr ) {
		var mb = maxOf( pr.brand ), mc = maxOf( pr.cat ), mcol = maxOf( pr.color ), mmat = maxOf( pr.mat ), mfit = maxOf( pr.fit ), msty = maxOf( pr.style );
		var qs = Object.keys( pr.queries ).map( function ( k ) { return { toks: tokens( pr.queries[ k ].q ), q: pr.queries[ k ].q, w: pr.queries[ k ].w }; } );
		var out = [];
		CATALOG.forEach( function ( p ) {
			if ( ! p.p || pr.owned[ p.id ] ) { return; }
			// every signal adds to the score and offers a reason; the strongest reason labels the card
			var s = 0, why = null, wv = 0;
			function reason( v, kind, text ) { s += v; if ( v > wv ) { wv = v; why = { kind: kind, text: text }; } }
			// department: someone who shops women's wear should not be shown men's (and the other way round)
			if ( pr.deptTotal ) {
				var share = ( pr.dept[ p.d ] || 0 ) / pr.deptTotal;
				s += 1.5 * share;
				if ( share < 0.15 && /^(women|men|kids)$/.test( p.d ) ) { s -= 4; }
			}
			var b = ( pr.brand[ p.b ] || 0 ) / mb;
			if ( b ) { reason( 3 * b, 'brand', 'מעצב שאהבת · ' + p.b ); }
			var c = 0;
			( p.k || [] ).forEach( function ( k ) { c = Math.max( c, ( pr.cat[ k ] || 0 ) / mc ); } );
			if ( c ) { reason( 2 * c * 0.75, 'cat', 'בסגנון שמעניין אותך' ); s += 2 * c * 0.25; }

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

			var words = norm( p.t + ' ' + p.e + ' ' + p.b + ' ' + ( p.k || [] ).join( ' ' ) ).split( ' ' );
			qs.forEach( function ( q ) {
				if ( ! q.toks.length ) { return; }
				var hit = q.toks.filter( function ( t ) { return words.some( function ( w ) { return w === t || ( t.length > 2 && ( w.indexOf( t ) === 0 || ( w.length > t.length && w.length - t.length === 1 && w.slice( 1 ) === t ) ) ); } ); } ).length;
				if ( hit && hit === q.toks.length ) { reason( 4 * Math.min( 1, q.w ), 'search', 'כי חיפשת "' + q.q + '"' ); }
			} );
			if ( pr.center ) { s += 1.2 * Math.exp( -Math.pow( ( Math.log( p.p ) - pr.center ) / 0.55, 2 ) ); }
			if ( p.r > p.p ) { s += 0.6 + 1.2 * ( p.r - p.p ) / p.r; if ( ! why ) { why = { kind: 'sale', text: 'במבצע' }; } }
			if ( p.s ) { s += 0.3; }
			if ( pr.carted[ p.id ] ) { s += 2.5; why = { kind: 'cart', text: 'נשאר בעגלה' }; }
			else if ( pr.seen[ p.id ] ) { s -= 0.8; }
			out.push( { p: p, s: s, why: why } );
		} );
		out.sort( function ( a, b ) { return b.s - a.s; } );
		// variety: one card per model (colours are separate products), at most 3 per brand
		var perBrand = {}, picked = [], titles = {};
		out.forEach( function ( r ) { var tk = r.p.b + '|' + ( r.p.e || r.p.t ); if ( titles[ tk ] ) { return; } titles[ tk ] = 1; perBrand[ r.p.b ] = ( perBrand[ r.p.b ] || 0 ) + 1; if ( perBrand[ r.p.b ] <= 3 ) { picked.push( r ); } } );
		// one taste must not fill the page: each item type (jeans, boots, bags…) gets 2 places per 8 cards,
		// what is held back follows later in score order
		var shown = [], held = [], perNoun = {};
		picked.forEach( function ( r ) {
			var nn = nounOf( r.p ) || r.p.d, cap = 2 + Math.floor( shown.length / 8 ) * 2;
			if ( ( perNoun[ nn ] || 0 ) < cap || r.why && r.why.kind === 'cart' ) { perNoun[ nn ] = ( perNoun[ nn ] || 0 ) + 1; shown.push( r ); }
			else { held.push( r ); }
		} );
		return shown.concat( held );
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
	var SERIF = 'Cormorant,"Cormorant Garamond",serif';
	var SPARK = '<svg class="f54fy-spark" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 2.5l2.1 6 6 2.1-6 2.1-2.1 6-2.1-6-6-2.1 6-2.1z" fill="currentColor"/><path class="s2" d="M19 1.5l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z" fill="currentColor"/></svg>';
	var CSS = '' +
	'.f54fy-root,.f54fy-page,.f54fy-intro,.f54fy-inline{font-family:Assistant,sans-serif;direction:rtl;color:#000}' +
	'.f54fy-spark{width:1em;height:1em;display:inline-block;vertical-align:-.12em}' +
	'.f54fy-spark .s2{transform-origin:19px 5px;animation:f54fy-pulse 2.4s ease-in-out infinite}' +
	'@keyframes f54fy-pulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(.55);opacity:.5}}' +
	'@keyframes f54fy-open{0%{clip-path:inset(50% 50% 50% 50%)}38%{clip-path:inset(49.7% 0 49.7% 0)}100%{clip-path:inset(0 0 0 0)}}' +
	/* inline section under Just Arrived */
	'.f54fy-inline-wrap{width:calc(100% - 72px);max-width:1480px;margin:40px auto 70px}' +
	'.f54fy-inline{position:relative;width:100%;box-sizing:border-box;padding:34px 36px 40px;border:1px solid #000;background:#fff;clip-path:inset(50% 50% 50% 50%)}' +
	'.f54fy-inline.is-in{animation:f54fy-open 1.4s cubic-bezier(.77,0,.18,1) forwards}' +
	'.f54fy-inline>*{opacity:0;transform:translateY(12px)}' +
	'.f54fy-inline.is-in>*{opacity:1;transform:none;transition:opacity .7s ease,transform .7s ease;transition-delay:.9s}' +
	'.f54fy-inline.is-in>.f54fy-cards{transition-delay:1.05s}.f54fy-inline.is-in>.f54fy-inline-cta{transition-delay:1.3s}' +
	'.f54fy-inline-title{margin:0 0 6px;text-align:center;font:400 40px/1.1 ' + SERIF + ';letter-spacing:.02em;color:#000;direction:ltr}' +
	'.f54fy-inline-title .f54fy-spark{font-size:.5em;margin-left:.3em;vertical-align:.45em}' +
	'.f54fy-inline-sub{margin:0 0 28px;text-align:center;font-size:14px;color:#555}' +
	'.f54fy-inline .f54fy-cards{gap:30px}' +
	'.f54fy-inline-cta{display:block;margin:30px auto 0;background:#fff!important;color:#000!important;border:1px solid #000!important;border-radius:999px!important;padding:9px 26px;font:600 12px/1 Assistant,sans-serif;letter-spacing:.12em;cursor:pointer;transition:background .2s,color .2s}' +
	'.f54fy-inline-cta:hover{background:#000!important;color:#fff!important}' +
	'@media(max-width:760px){.f54fy-inline-wrap{width:calc(100% - 24px)}.f54fy-inline{padding:22px 14px 28px}.f54fy-inline .f54fy-cards{gap:14px}.f54fy-inline-title{font-size:30px}}' +
	/* floating tab (the chat bubble sits bottom-left) */
	'.f54fy-tab{position:fixed;bottom:22px;left:84px;z-index:99990;background:#000!important;color:#fff!important;border:0;border-radius:999px;padding:11px 18px;font:600 12px/1 Assistant,sans-serif;letter-spacing:.2em;cursor:pointer;display:flex;gap:8px;align-items:center;direction:ltr;box-shadow:0 4px 18px rgba(0,0,0,.18)}' +
	'.f54fy-tab:hover{background:#222!important}' +
	/* intro */
	'.f54fy-intro{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:4vh 4vw;background:rgba(255,255,255,0);transition:background .6s;pointer-events:none}' +
	'.f54fy-intro.is-in{background:rgba(255,255,255,.8);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);pointer-events:auto}' +
	'.f54fy-intro.is-out{opacity:0;transition:opacity .4s}' +
	'.f54fy-frame{position:relative;width:min(1080px,100%);max-height:92vh;overflow:auto;background:#fff;border:1px solid #000;padding:clamp(20px,3vw,40px);clip-path:inset(50% 50% 50% 50%);box-sizing:border-box}' +
	'.f54fy-intro.is-in .f54fy-frame{animation:f54fy-open 1.25s cubic-bezier(.77,0,.18,1) forwards}' +
	'.f54fy-frame>*{opacity:0;transform:translateY(12px)}' +
	'.f54fy-intro.is-in .f54fy-frame>*{opacity:1;transform:none;transition:opacity .7s ease,transform .7s ease;transition-delay:.85s}' +
	'.f54fy-intro .f54fy-x{position:absolute;top:10px;left:14px;z-index:2;background:none;border:0;font-size:22px;cursor:pointer;line-height:1;padding:6px}' +
	'.f54fy-title{text-align:center;margin:0 0 6px;font:300 clamp(40px,6vw,68px)/1.1 ' + SERIF + ';letter-spacing:.06em;direction:ltr}' +
	'.f54fy-title .f54fy-spark{font-size:.45em;margin-left:.35em;vertical-align:.6em}' +
	'.f54fy-subtitle{text-align:center;margin:0 0 clamp(18px,3vw,34px);font-size:14px;color:#555}' +
	'.f54fy-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:clamp(10px,2vw,22px)}' +
	'.f54fy-cta-row{display:flex;justify-content:center;align-items:center;gap:22px;margin-top:clamp(20px,3vw,34px);flex-wrap:wrap}' +
	'.f54fy-cta{background:#000!important;color:#fff!important;border:1px solid #000!important;border-radius:999px!important;padding:12px 30px;font:600 12px/1 Assistant,sans-serif;letter-spacing:.14em;cursor:pointer}' +
	'.f54fy-link{background:none!important;color:#000!important;border:0;border-bottom:1px solid #000;padding:2px 0;font:13px/1.2 Assistant,sans-serif;cursor:pointer}' +
	/* cards — like the store's own: picture, vendor in small caps, name in serif, price */
	'.f54fy-item{display:block;min-width:0;text-decoration:none!important;color:inherit;text-align:center}' +
	'.f54fy-pic{position:relative;display:block;aspect-ratio:4/5;background:#f6f6f6;overflow:hidden}' +
	'.f54fy-pic img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .5s}' +
	'.f54fy-item:hover .f54fy-pic img{transform:scale(1.04)}' +
	'.f54fy-why{position:absolute;right:0;bottom:0;background:#000;color:#fff;font-size:11px;padding:4px 9px;line-height:1.3;max-width:100%;box-sizing:border-box;text-align:right}' +
	'.f54fy-brand{display:block;margin-top:10px;font-size:12px;letter-spacing:.06em;font-weight:700;text-transform:uppercase;direction:ltr}' +
	'.f54fy-name{display:block;font:15px/1.3 ' + SERIF + ';margin-top:2px;color:#222;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
	'.f54fy-price{display:block;font-size:13px;margin-top:3px}' +
	'.f54fy-price del{color:#888;margin-right:7px}' +
	/* full page */
	'html.f54fy-paged main#main{display:none!important}' +
	'.f54fy-page{display:none;padding:clamp(30px,5vw,60px) clamp(16px,4vw,60px) 80px;max-width:1500px;margin:0 auto;box-sizing:border-box}' +
	'html.f54fy-paged .f54fy-page{display:block}' +
	'.f54fy-page-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:40px 22px}' +
	'.f54fy-sec{margin:44px 0 18px;font:400 26px/1.2 ' + SERIF + ';border-bottom:1px solid #000;padding-bottom:10px}' +
	'.f54fy-row{display:flex;gap:14px;overflow:auto;padding-bottom:6px}.f54fy-row .f54fy-item{flex:0 0 140px}' +
	'.f54fy-row .f54fy-name,.f54fy-row .f54fy-price{display:none}' +
	'.f54fy-prof{font-size:13px;line-height:1.9;color:#333;border:1px solid #ddd;padding:16px 20px}' +
	'.f54fy-prof span{display:inline-block;border:1px solid #000;border-radius:999px;padding:0 10px;margin:2px 0 2px 6px}' +
	'.f54fy-log{font-size:12px;color:#777;line-height:1.8;margin-top:10px}' +
	'.f54fy-btn{background:none;border:1px solid #000;border-radius:999px;padding:8px 18px;font-size:12px;cursor:pointer;margin-top:14px}' +
	'html.f54fy-lock{overflow:hidden}' +
	'@media(max-width:760px){.f54fy-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.f54fy-page-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:26px 12px}.f54fy-tab{left:74px;bottom:18px}}';

	function esc( s ) { return String( s == null ? '' : s ).replace( /&/g, '&amp;' ).replace( /</g, '&lt;' ).replace( />/g, '&gt;' ).replace( /"/g, '&quot;' ); }
	function money( n ) { return '₪' + Math.round( n ).toLocaleString( 'en-US' ); }
	function img( p ) { return p.i ? IMG_BASE + p.i + ( p.i.indexOf( '?' ) < 0 ? '?' : '&' ) + 'width=600' : ''; }
	function item( p, why ) {
		var sale = p.r > p.p;
		return '<a class="f54fy-item" href="' + esc( '/products/' + p.u ) + '" data-id="' + esc( p.id ) + '">' +
			'<span class="f54fy-pic"><img loading="lazy" alt="" src="' + esc( img( p ) ) + '">' + ( why ? '<span class="f54fy-why">' + esc( why.text ) + '</span>' : '' ) + '</span>' +
			'<span class="f54fy-brand">' + esc( p.b ) + '</span><span class="f54fy-name"' + ( p.e ? ' dir="ltr"' : '' ) + '>' + esc( p.e || p.t ) + '</span>' +
			'<span class="f54fy-price">' + ( sale ? money( p.p ) + '<del>' + money( p.r ) + '</del>' : money( p.p ) ) + '</span></a>';
	}
	function chips( label, keys, names, fmt ) {
		if ( ! keys.length ) { return ''; }
		return '<br>' + label + ': ' + keys.map( function ( k ) { return '<span>' + esc( fmt ? fmt( k ) : ( names[ k ] || k ) ) + '</span>'; } ).join( '' );
	}
	function top( map, n ) { return Object.keys( map ).sort( function ( a, b ) { return map[ b ] - map[ a ]; } ).slice( 0, n ); }

	// Ranked picks for a profile; with no history, the deepest real discounts.
	function picks( pr, n ) {
		var list;
		if ( pr.any ) { list = rank( pr ); }
		else {
			// no history yet: the store's own best sellers in women's fashion (the homepage is the women's one),
			// pricier first so the opening four look like Factory54 and not like accessories
			list = CATALOG.filter( function ( p ) { return p.h && p.d === 'women' && p.p >= 400; } )
				.sort( function ( a, b ) { return ( b.s - a.s ) || ( b.p - a.p ); } )
				.map( function ( p ) { return { p: p, why: { text: 'הנמכרים ביותר' } }; } );
		}
		// distinct brands first, so four cards never look like one brand
		// (only for the opening row; after it the score order stands)
		var out = [], used = {}, rest = [];
		list.forEach( function ( r ) { if ( out.length < 4 && ! used[ r.p.b ] ) { used[ r.p.b ] = 1; out.push( r ); } else { rest.push( r ); } } );
		return out.concat( rest ).slice( 0, n );
	}
	function subtitle( pr ) { return pr.any ? 'נבחר עבורך לפי מה שחיפשת, צפית והוספת לעגלה' : 'הבחירה שלנו להיום — ככל שתגלוש/י, היא תתאים את עצמה אליך'; }

	function renderPage() {
		var pr = profile(), el = ui.page;
		var counts = { search: 0, view: 0, click: 0, cart: 0, buy: 0, brand: 0 };
		S.events.forEach( function ( e ) { counts[ e.type ] = ( counts[ e.type ] || 0 ) + 1; } );
		var html = '<h1 class="f54fy-title">For You ' + SPARK + '</h1><p class="f54fy-subtitle">' + subtitle( pr ) + '</p>';
		var rec = pr.any ? recentSeen( pr ) : [];
		if ( rec.length ) { html += '<div class="f54fy-sec">המשך מאיפה שהפסקת</div><div class="f54fy-row">' + rec.map( function ( p ) { return item( p ); } ).join( '' ) + '</div>'; }
		html += '<div class="f54fy-sec">' + ( pr.any ? 'הבחירות שלנו בשבילך' : 'ההנחות הגדולות עכשיו' ) + '</div><div class="f54fy-page-grid">' +
			picks( pr, 24 ).map( function ( r ) { return item( r.p, r.why ); } ).join( '' ) + '</div>';
		var qlist = Object.keys( pr.queries ).sort( function ( a, b ) { return pr.queries[ b ].w - pr.queries[ a ].w; } ).slice( 0, 5 ).map( function ( k ) { return pr.queries[ k ].q; } );
		html += '<div class="f54fy-sec">מה למדנו עליך (דמו)</div><div class="f54fy-prof">' +
			'חיפושים ' + counts.search + ' · צפיות ' + counts.view + ' · קליקים ' + counts.click + ' · עגלה ' + counts.cart + ' · מעצבים ' + counts.brand + ' · רכישות ' + counts.buy +
			( top( pr.dept, 3 ).length ? '<br>מחלקות: ' + top( pr.dept, 3 ).map( function ( d ) { return '<span>' + esc( DEPT_NAME[ d ] || d ) + '</span>'; } ).join( '' ) : '' ) +
			( top( pr.brand, 4 ).length ? '<br>מעצבים: ' + top( pr.brand, 4 ).map( function ( b ) { return '<span>' + esc( b ) + '</span>'; } ).join( '' ) : '' ) +
			( top( pr.cat, 6 ).filter( function ( c ) { return c.split( '/' ).length > 2; } ).length ? '<br>פריטים: ' + top( pr.cat, 6 ).filter( function ( c ) { return c.split( '/' ).length > 2; } ).slice( 0, 4 ).map( function ( c ) { var x = c.split( '/' ); return '<span>' + esc( x[ 2 ] + ( DEPT_NAME[ x[ 0 ] ] ? ' · ' + DEPT_NAME[ x[ 0 ] ] : '' ) ) + '</span>'; } ).join( '' ) : '' ) +
			chips( 'חומרים', top( pr.mat, 4 ), MAT_NAME ) +
			chips( 'צבעים', top( pr.color, 4 ), COLOR_NAME ) +
			chips( 'גזרות', top( pr.fit, 8 ).filter( function ( k ) { return k.indexOf( '*|' ) !== 0; } ).slice( 0, 4 ), null, function ( k ) {
				var x = k.split( '|' ); return x[ 0 ].split( '/' ).pop() + ' בגזרה ' + FIT_NAME[ x[ 1 ] ];
			} ) +
			chips( 'סגנונות', top( pr.style, 4 ), STYLE_NAME ) +
			( qlist.length ? '<br>חיפושים: ' + qlist.map( function ( q ) { return '<span>' + esc( q ) + '</span>'; } ).join( '' ) : '' ) +
			( pr.center ? '<br>מחיר טיפוסי: ' + money( Math.exp( pr.center ) ) : '' ) + '</div>' +
			'<div class="f54fy-log">' + S.events.slice( -10 ).reverse().map( function ( e ) {
				var p = byId[ e.id ], label = { search: 'חיפוש', view: 'צפייה', click: 'קליק', cart: 'עגלה', buy: 'רכישה', brand: 'מעצב' }[ e.type ];
				return esc( new Date( e.ts ).toLocaleTimeString( 'he-IL', { hour: '2-digit', minute: '2-digit' } ) ) + ' · ' + label + ' · ' + esc( e.q || e.b || ( p ? p.b + ' ' + ( p.e || p.t ) : e.id ) );
			} ).join( '<br>' ) + '</div><button type="button" class="f54fy-btn" data-act="reset">איפוס</button>';
		el.innerHTML = html;
	}

	function refresh() { if ( ui.page && document.documentElement.classList.contains( 'f54fy-paged' ) ) { renderPage(); } }

	/* full page: header and footer stay, the page's own content gives way */
	function openPage( push ) {
		closeIntro( true );
		renderPage();
		document.documentElement.classList.add( 'f54fy-paged' );
		if ( push !== false && location.hash !== '#foryou' ) { try { history.pushState( { f54fy: 1 }, '', '#foryou' ); } catch ( e ) {} }
		window.scrollTo( 0, 0 );
	}
	function closePage() {
		document.documentElement.classList.remove( 'f54fy-paged' );
		if ( location.hash === '#foryou' ) { try { history.replaceState( null, '', location.pathname + location.search ); } catch ( e ) {} }
	}
	function syncHash() {
		if ( location.hash === '#foryou' ) { openPage( false ); } else { document.documentElement.classList.remove( 'f54fy-paged' ); }
	}

	function trackCards( box ) {
		box.addEventListener( 'click', function ( e ) {
			var a = e.target.closest && e.target.closest( '.f54fy-item' );
			if ( a ) { log( 'click', { id: a.getAttribute( 'data-id' ), from: 'foryou' } ); }
		} );
	}

	/* full-screen intro (kept for ?f54fy_intro=1): a frame that opens from the centre outwards */
	function closeIntro( silent ) {
		var n = ui.intro; if ( ! n ) { return; }
		ui.intro = null;
		document.documentElement.classList.remove( 'f54fy-lock' );
		if ( silent ) { n.remove(); return; }
		n.classList.add( 'is-out' );
		setTimeout( function () { n.remove(); }, 450 );
	}
	function showIntro() {
		var pr = profile(), cards = picks( pr, 4 );
		if ( cards.length < 2 ) { return; }
		var n = document.createElement( 'div' );
		n.className = 'f54fy-intro'; n.setAttribute( 'dir', 'rtl' ); n.setAttribute( 'role', 'dialog' ); n.setAttribute( 'aria-label', 'FOR YOU' );
		n.innerHTML = '<div class="f54fy-frame"><button type="button" class="f54fy-x" aria-label="סגירה">&#10005;</button>' +
			'<h2 class="f54fy-title">For You ' + SPARK + '</h2><p class="f54fy-subtitle">' + subtitle( pr ) + '</p>' +
			'<div class="f54fy-cards">' + cards.map( function ( r ) { return item( r.p, r.why ); } ).join( '' ) + '</div>' +
			'<div class="f54fy-cta-row"><button type="button" class="f54fy-cta">לעמוד המלא</button><button type="button" class="f54fy-link">אולי אחר כך</button></div></div>';
		document.body.appendChild( n );
		ui.intro = n;
		document.documentElement.classList.add( 'f54fy-lock' );
		requestAnimationFrame( function () { requestAnimationFrame( function () { n.classList.add( 'is-in' ); } ); } );
		n.querySelector( '.f54fy-x' ).addEventListener( 'click', function () { closeIntro(); } );
		n.querySelector( '.f54fy-link' ).addEventListener( 'click', function () { closeIntro(); } );
		n.querySelector( '.f54fy-cta' ).addEventListener( 'click', function () { openPage(); } );
		n.addEventListener( 'click', function ( e ) { if ( e.target === n ) { closeIntro(); } } );
		trackCards( n.querySelector( '.f54fy-cards' ) );
	}

	/* inline section right after the homepage's "Just Arrived" carousel: opens from the centre as it scrolls in */
	function mountInline() {
		var done = false;
		function find() {
			var ss = document.querySelectorAll( 'main#main .shopify-section--featured-collections' );
			for ( var i = 0; i < ss.length; i++ ) { if ( /Just Arrived/i.test( ss[ i ].textContent.slice( 0, 600 ) ) ) { return ss[ i ]; } }
			return ss[ 0 ] || null;
		}
		function mount( anchor ) {
			if ( done || document.querySelector( '.f54fy-inline' ) ) { return; }
			done = true;
			var pr = profile(), cards = picks( pr, 4 );
			if ( cards.length < 2 ) { return; }
			var n = document.createElement( 'section' );
			n.className = 'f54fy-inline'; n.setAttribute( 'dir', 'rtl' ); n.setAttribute( 'aria-label', 'FOR YOU' );
			n.innerHTML = '<h2 class="f54fy-inline-title">For You ' + SPARK + '</h2><p class="f54fy-inline-sub">' + subtitle( pr ) + '</p>' +
				'<div class="f54fy-cards">' + cards.map( function ( r ) { return item( r.p, r.why ); } ).join( '' ) + '</div>' +
				'<button type="button" class="f54fy-inline-cta">לכל ההמלצות שלך</button>';
			var wrap = document.createElement( 'div' ); wrap.className = 'f54fy-inline-wrap'; wrap.appendChild( n );
			anchor.parentNode.insertBefore( wrap, anchor.nextSibling );
			n.querySelector( '.f54fy-inline-cta' ).addEventListener( 'click', function () { openPage(); } );
			trackCards( n.querySelector( '.f54fy-cards' ) );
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
		tab.type = 'button'; tab.className = 'f54fy-tab f54fy-root'; tab.setAttribute( 'aria-label', 'FOR YOU' );
		tab.innerHTML = 'FOR YOU ' + SPARK;
		document.body.appendChild( tab );
		var page = document.createElement( 'section' );
		page.className = 'f54fy-page f54fy-root'; page.setAttribute( 'dir', 'rtl' );
		var main = document.querySelector( 'main#main' );
		if ( main && main.parentNode ) { main.parentNode.insertBefore( page, main ); } else { document.body.appendChild( page ); }
		ui = { tab: tab, page: page, root: page };

		tab.addEventListener( 'click', function () { if ( document.documentElement.classList.contains( 'f54fy-paged' ) ) { closePage(); } else { openPage(); } } );
		page.addEventListener( 'click', function ( e ) {
			if ( e.target.getAttribute && e.target.getAttribute( 'data-act' ) === 'reset' ) { S = { events: [], cart: [] }; save(); renderPage(); }
		} );
		trackCards( page );
		document.addEventListener( 'keydown', function ( e ) { if ( e.key === 'Escape' ) { closeIntro(); } } );
		window.addEventListener( 'popstate', syncHash );
		window.addEventListener( 'hashchange', syncHash );
		window.f54fy = { open: openPage, close: closePage, intro: showIntro, state: function () { return S; }, rank: function () { return rank( profile() ); }, profile: profile };

		if ( location.hash === '#foryou' ) { openPage( false ); return; }
		if ( location.pathname !== '/' ) { return; }
		mountInline();
		if ( /[?&]f54fy_intro=1\b/.test( location.search ) ) {
			var go = function () { setTimeout( showIntro, 700 ); };
			if ( document.readyState === 'complete' ) { go(); } else { window.addEventListener( 'load', go ); }
		}
	}

	collectPage();
	if ( document.readyState === 'loading' ) { document.addEventListener( 'DOMContentLoaded', build ); } else { build(); }
}() );
