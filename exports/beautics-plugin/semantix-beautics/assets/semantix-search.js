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

	var state = {
		all: [],
		shown: new Set(),
		searchData: null,
		els: null,
		conversationId: null,
		conciergeTrigger: null,
		conciergeProducts: new Set(),
		conciergeBusy: false,
		conciergePending: null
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
		// The visitor's own words stay out of the dataLayer: GTM forwards it to
		// third parties and a typed message can carry personal details.
		pushDataLayer( 'concierge_message', {
			role: role,
			conversation_id: turn.conversation_id,
			search_query: query,
			trigger_reason: metadata && metadata.trigger ? metadata.trigger.reason || '' : '',
			products_count: metadata && Array.isArray( metadata.products ) ? metadata.products.length : 0,
			session_id: turn.session_id
		} );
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
		// Which engine produced the last search, and which products were opened from
		// Semantix results: the cart/order events read both (see semantix_bt_attribution_context).
		try { document.cookie = 'semantix_engine=semantix; path=/; max-age=2592000; SameSite=Lax'; } catch ( e ) {}
	}

	function rememberSemantixClick( id ) {
		var numeric = String( id == null ? '' : id ).trim().replace( /^woo_product_/, '' );
		if ( ! /^\d+$/.test( numeric ) ) { return; }
		try {
			var match = document.cookie.match( '(?:^|; *)semantix_attr_ids=([^;]*)' );
			var list = match ? decodeURIComponent( match[ 1 ] ).split( ',' ).filter( Boolean ) : [];
			list = list.filter( function ( v ) { return v !== numeric; } );
			list.push( numeric );
			document.cookie = 'semantix_attr_ids=' + encodeURIComponent( list.slice( -30 ).join( ',' ) ) +
				'; path=/; max-age=2592000; SameSite=Lax';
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
	function toNum( v ) { return parseFloat( String( v ).replace( /,/g, '' ) ); }

	function fmtPrice( price ) {
		if ( ! hasValue( price ) ) { return ''; }
		var n = toNum( price );
		if ( isNaN( n ) ) { return escapeHtml( price ); }
		// A fixed decimal count lets a cloned theme card match the prices the theme
		// prints itself (WooCommerce renders 49.00, not 49).
		var dec = parseInt( CFG.priceDecimals, 10 );
		var out = ( ! isNaN( dec ) && dec >= 0 ) ? n.toFixed( dec )
			// Auto: trim trailing .00 so whole-shekel prices read cleanly.
			: ( ( n % 1 === 0 ) ? String( n ) : n.toFixed( 2 ) );
		// Thousands separator, as the theme's own cards print it (₪1,290.00).
		var parts = out.split( '.' );
		parts[ 0 ] = parts[ 0 ].replace( /\B(?=(\d{3})+(?!\d))/g, ',' );
		return parts.join( '.' );
	}

	// WooCommerce semantics: price is what the shopper pays now, and the regular
	// price is struck through next to it only when it really is higher. The feed
	// names the fields regularPrice / salePrice; the snake_case spellings and an
	// explicit onSale flag are read too.
	function saleInfo( product ) {
		var p        = product || {};
		var regular  = hasValue( p.regular_price ) ? p.regular_price : p.regularPrice;
		var sale     = hasValue( p.sale_price ) ? p.sale_price : p.salePrice;
		var flag     = hasValue( p.onSale ) ? p.onSale : p.on_sale;
		// A price below the regular price is a sale even when the flag is missing or
		// lags behind the catalog — that is the rule the theme's own cards follow.
		var below    = hasValue( regular ) && hasValue( p.price ) && toNum( regular ) > toNum( p.price );
		var onSale   = flag === true || flag === 1 || flag === '1' || flag === 'true' || ( ! hasValue( flag ) && hasValue( sale ) ) || below;
		var current  = hasValue( sale ) ? sale : ( hasValue( p.price ) ? p.price : regular );
		var original = hasValue( regular ) ? regular : p.price;
		if ( onSale && ( ! hasValue( current ) || ! hasValue( original ) ||
			isNaN( toNum( current ) ) || isNaN( toNum( original ) ) || toNum( original ) <= toNum( current ) ) ) {
			onSale = false;
		}
		if ( ! onSale ) {
			current = hasValue( p.price ) ? p.price : ( hasValue( sale ) ? sale : regular );
		}
		return { onSale: onSale, current: current, original: onSale ? original : '' };
	}

	// The theme's own corner pill, so the badge looks exactly like a native card's.
	function saleBadgeHtml() {
		var text = CFG.saleLabelText;
		if ( ! text ) { return ''; }
		return '<span class="matat_sale_badge semantix-sale-badge">' + escapeHtml( text ) + '</span>';
	}

	// stockStatus comes straight from the index; only an explicit "outofstock"
	// counts (backorders stay purchasable).
	function isOutOfStock( product ) {
		var st = product && ( product.stockStatus || product.stock_status );
		return String( st || '' ).toLowerCase() === 'outofstock';
	}

	// The theme's own sold-out pill (.sold-out-label), same corner as the sale badge.
	function stockBadgeHtml() {
		var text = CFG.stockLabelText;
		if ( ! text ) { return ''; }
		return '<span class="sold-out-label semantix-stock-badge">' + escapeHtml( text ) + '</span>';
	}

	// Store labels ("2 ב100 ש"ח", "779 ש״ח לחברי vip") come from the search API as merchant badges — the studio
	// reads them from the storefront's own cards. Only the text comes from the server; the markup is the theme's
	// (.custom-label), so a label the merchant renames shows with the next scan without a plugin change.
	function storeLabelsHtml( product ) {
		var tpl = CFG.storeLabelTemplate;
		if ( ! tpl || ! product || ! Array.isArray( product.badges ) ) { return ''; }
		var seen = {};
		return product.badges.filter( function ( b ) {
			var text = b && typeof b.text === 'string' ? b.text.trim() : '';
			if ( ! text || b.kind !== 'merchant' || seen[ text ] ) { return false; }
			seen[ text ] = true;
			return true;
		} ).sort( function ( a, b ) { return ( a.order || 0 ) - ( b.order || 0 ); } ).map( function ( b ) {
			return tpl.replace( /\{\{text\}\}/g, escapeHtml( b.text.trim() ) );
		} ).join( '' );
	}

	function amountHtml( price ) {
		return '<span class="woocommerce-Price-amount amount"><bdi>' +
			'<span class="woocommerce-Price-currencySymbol">&#8362;</span>' + fmtPrice( price ) + '</bdi></span>';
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
		var sale = saleInfo( product );
		var soldOut = isOutOfStock( product );
		var map = {
			id:        escapeAttr( pid( product ) ),
			productId: escapeAttr( actionableProductId( product ) ),
			name:  escapeHtml( product.name ),
			url:   escapeAttr( product.url || '#' ),
			image: escapeAttr( product.image || CFG.fallbackImage || '' ),
			// {{price}} is the regular price inside a sale block and the only price
			// otherwise, so templates written before sales existed keep working.
			price: fmtPrice( sale.onSale ? sale.original : sale.current ),
			salePrice: sale.onSale ? fmtPrice( sale.current ) : '',
			regularPrice: fmtPrice( sale.onSale ? sale.original : sale.current ),
			// Sold out wins the corner: both pills sit in the same spot.
			saleBadge: sale.onSale && ! soldOut ? saleBadgeHtml() : '',
			stockBadge: soldOut ? stockBadgeHtml() : '',
			storeLabels: storeLabelsHtml( product ),
			specialLabel: specialLabelHtml( product )
		};
		// Section flags that come from the normalized sale data, not the raw product.
		var flags = { onSale: sale.onSale, salePrice: sale.onSale, outOfStock: soldOut, storeLabels: map.storeLabels !== '' };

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
				var on = flags.hasOwnProperty( key ) ? flags[ key ]
					: ( Array.isArray( v ) ? v.length > 0 : !! v );
				return ( ( kind === '#' ) === on ) ? inner : '';
			}
		);

		// Flat placeholders.
		return html.replace( /\{\{(\w+)\}\}/g, function ( m, key ) {
			return map.hasOwnProperty( key ) ? map[ key ] : m;
		} );
	}

	// A card template saved in WP admin before sales existed has neither the
	// {{saleBadge}} slot nor an {{#onSale}} price block. Such a card still gets
	// the badge on its image and the struck-through regular price in its .price.
	// Likewise a template without {{stockBadge}} still gets the sold-out pill.
	function addSaleMarkup( card, product ) {
		var sale = saleInfo( product );
		var tpl = CFG.cardTemplate || '';
		var soldOut = isOutOfStock( product );
		if ( soldOut && ! /\{\{stockBadge\}\}/.test( tpl ) && ! card.querySelector( '.semantix-stock-badge' ) ) {
			var badge = stockBadgeHtml();
			if ( badge ) {
				Array.prototype.forEach.call( card.querySelectorAll( '.semantix-sale-badge' ), function ( n ) { n.parentNode.removeChild( n ); } );
				( card.querySelector( '.product-img' ) || card ).insertAdjacentHTML( 'afterbegin', badge );
			}
		}
		// A template saved before store labels existed still gets them, first in the image corner as on the shop grid.
		if ( ! /\{\{storeLabels\}\}/.test( tpl ) && ! card.querySelector( '.semantix-store-label' ) ) {
			var labels = storeLabelsHtml( product );
			if ( labels ) {
				var img = card.querySelector( '.product-img' ) || card, after = img.querySelector( '.semantix-stock-badge' );
				if ( after ) { after.insertAdjacentHTML( 'afterend', labels ); } else { img.insertAdjacentHTML( 'afterbegin', labels ); }
			}
		}
		if ( ! sale.onSale ) { return; }
		if ( ! soldOut && ! /\{\{saleBadge\}\}/.test( tpl ) && ! card.querySelector( '.semantix-sale-badge' ) ) {
			var host = card.querySelector( '.product-img' ) || card;
			host.insertAdjacentHTML( 'afterbegin', saleBadgeHtml() );
		}
		if ( ! /\{\{[#^]onSale\}\}|\{\{salePrice\}\}/.test( tpl ) ) {
			var price = card.querySelector( '.price' );
			if ( price && ! price.querySelector( 'del' ) ) {
				price.innerHTML = '<del aria-hidden="true">' + amountHtml( sale.original ) + '</del> ' +
					'<ins aria-hidden="true">' + amountHtml( sale.current ) + '</ins>';
			}
		}
	}

	/* ------------------------- the store's own cards -------------------- */
	// The store renders each card itself: one GET to the semantix-beautics-cards
	// plugin (/?wc-ajax=semantix_cards&ids=…) returns the theme's content-product
	// HTML per id, in the visitor's session — live labels, prices, stock, wishlist.
	// A product the store does not return (hidden, not published), a failed request
	// or a slow one (storeCardsTimeout, 3 s) gets the template card instead.
	function fetchStoreCards( products, offset ) {
		var url = String( CFG.storeCardsUrl || '' );
		var ids = [];
		products.forEach( function ( p ) {
			var id = String( actionableProductId( p ) );
			if ( /^\d+$/.test( id ) && ids.indexOf( id ) < 0 ) { ids.push( id ); }
		} );
		if ( ! url || ! ids.length || ! window.fetch ) { return Promise.resolve( {} ); }
		var ctl = window.AbortController ? new AbortController() : null;
		var timer = window.setTimeout( function () { if ( ctl ) { ctl.abort(); } }, Number( CFG.storeCardsTimeout ) > 0 ? Number( CFG.storeCardsTimeout ) : 3000 );
		var all = {};
		// The endpoint caps a request at 60 ids.
		var batches = [];
		for ( var i = 0; i < ids.length; i += 60 ) { batches.push( ids.slice( i, i + 60 ) ); }
		return Promise.all( batches.map( function ( batch, n ) {
			var src = url + ( url.indexOf( '?' ) < 0 ? '?' : '&' ) + 'ids=' + batch.join( ',' ) + '&offset=' + ( ( offset || 0 ) + n * 60 );
			return fetch( src, { credentials: 'same-origin', signal: ctl ? ctl.signal : undefined } )
				.then( function ( r ) { return r.ok ? r.json() : null; } )
				.then( function ( data ) {
					var cards = data && data.cards;
					if ( cards && typeof cards === 'object' ) { Object.keys( cards ).forEach( function ( k ) { all[ k ] = cards[ k ]; } ); }
				} );
		} ) ).catch( function ( e ) {
			if ( window.console ) { console.warn( '[Semantix] store cards unavailable, using the template:', e && e.message ); }
		} ).then( function () {
			window.clearTimeout( timer );
			if ( window.console ) { console.log( '[Semantix] store cards: ' + Object.keys( all ).length + '/' + ids.length ); }
			return all;
		} );
	}

	// One product's card nodes: the store's own HTML when it sent one, else the template.
	function cardNodes( p, storeCards ) {
		var html = storeCards[ String( actionableProductId( p ) ) ];
		var own = typeof html === 'string' && html.trim() !== '';
		var holder = document.createElement( 'div' );
		holder.innerHTML = own ? html.trim() : renderCard( p );
		var nodes = [];
		while ( holder.firstChild ) {
			var node = holder.firstChild;
			holder.removeChild( node );
			if ( node.nodeType === 1 ) {
				// Hang the product off the card root so the click handler works with
				// any card markup, not just ones carrying data attributes.
				node.semantixProduct = p;
				if ( own ) {
					node.setAttribute( 'data-semantix-store-card', '1' );
					// The theme's in-view animation marks cards on scroll; a card added later starts visible.
					Array.prototype.forEach.call( node.querySelectorAll( '.product-item' ), function ( item ) { item.classList.add( 'viewport__active' ); } );
				} else {
					addSaleMarkup( node, p );
				}
				// The store's id, not the internal one: this attribute is readable by
				// the theme and by analytics, and pid() is usually a Mongo _id that
				// means nothing outside the search index. A template that set the
				// attribute itself is left alone.
				if ( ! node.hasAttribute( 'data-semantix-pid' ) ) {
					node.setAttribute( 'data-semantix-pid', String( storeId( p ) ) );
				}
				nodes.push( node );
			} else if ( node.nodeType === 3 && ! node.textContent.trim() ) {
				continue;
			} else {
				nodes.push( node );
			}
		}
		return nodes;
	}

	// Theme and plugin scripts that wire cards on their own "products loaded" events.
	function announceCards( container ) {
		try {
			if ( window.jQuery ) {
				window.jQuery( document.body ).trigger( 'semantix_store_cards_loaded', [ container ] );
				window.jQuery( document.body ).trigger( 'post-load' );
			}
			document.dispatchEvent( new CustomEvent( 'semantix:cards', { detail: { container: container } } ) );
		} catch ( e ) {}
	}

	// Cards go in strictly in request order, also when "load more" overlaps a slow batch.
	var appendQueue = Promise.resolve();

	function appendProducts( products ) {
		if ( ! products || ! products.length ) { return appendQueue; }
		var fresh = [];
		var offset = state.all.length;
		products.forEach( function ( p ) {
			var id = pid( p );
			if ( state.shown.has( id ) ) { return; }
			state.shown.add( id );
			state.all.push( p );
			fresh.push( p );
		} );
		updateCount();
		if ( ! fresh.length ) { return appendQueue; }
		appendQueue = appendQueue.then( function () {
			showLoader( true );
			return fetchStoreCards( fresh, offset );
		} ).then( function ( storeCards ) {
			var frag = document.createDocumentFragment();
			fresh.forEach( function ( p ) {
				cardNodes( p, storeCards ).forEach( function ( node ) { frag.appendChild( node ); } );
			} );
			state.els.grid.appendChild( frag );
			showLoader( false );
			announceCards( state.els.grid );
		} );
		return appendQueue;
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
		rememberSemantixClick( id );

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
		pushDataLayer( 'product_click', {
			product_id:   storeProductId( id ),
			product_name: body.product_name,
			product_url:  body.product_url,
			search_query: query,
			source:       body.source,
			search_engine: 'semantix',
			session_id:   body.session_id
		} );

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

		// The concierge opens beside the results, as a panel from the right edge
		// (a bottom sheet on phones), so the grid stays on the page as it is.
		var agentView = document.createElement( 'aside' );
		agentView.className = 'semantix-cx-panel';
		agentView.dir = 'rtl';
		agentView.setAttribute( 'role', 'dialog' );
		agentView.setAttribute( 'aria-label', 'יועצת החיפוש' );
		agentView.innerHTML =
			'<header class="semantix-cx-head">' +
				'<div><span class="semantix-cx-kicker">BEAUTICS CONCIERGE</span>' +
				'<h2>בואי נמצא את מה שבאמת מתאים לך</h2></div>' +
				'<button type="button" class="semantix-cx-close" aria-label="סגירה"></button>' +
			'</header>' +
			'<div class="semantix-cx-thread" aria-live="polite"></div>' +
			'<form class="semantix-cx-compose">' +
				'<label class="screen-reader-text" for="semantix-cx-input">כתבי לי מה את מחפשת</label>' +
				'<input id="semantix-cx-input" type="text" maxlength="1000" autocomplete="off" placeholder="אפשר לדייק אותי כאן…">' +
				'<button type="submit" aria-label="שליחה"></button>' +
			'</form>';

		var launcher = document.createElement( 'button' );
		launcher.type = 'button';
		launcher.className = 'semantix-cx-launcher';
		launcher.dir = 'rtl';
		launcher.textContent = '✦ היועצת שלך';
		launcher.hidden = true;

		container.appendChild( resultsView );
		document.body.appendChild( agentView );
		document.body.appendChild( launcher );

		state.els = {
			container: container, count: count, grid: grid, loader: loader, more: more,
			moreBtn: moreBtn, error: error, resultsView: resultsView, agentView: agentView,
			thread: agentView.querySelector( '.semantix-cx-thread' ),
			compose: agentView.querySelector( '.semantix-cx-compose' ),
			input: agentView.querySelector( '#semantix-cx-input' ),
			closeBtn: agentView.querySelector( '.semantix-cx-close' ),
			launcher: launcher
		};

		stabilizeCloseButton( state.els.closeBtn );
		stabilizeComposerInput( state.els.input );
		stabilizeSendButton( state.els.compose.querySelector( 'button' ) );

		state.els.closeBtn.addEventListener( 'click', closePanel );
		state.els.launcher.addEventListener( 'click', function () {
			storeFlag( CX_CLOSED_KEY, null );
			var pending = state.conciergePending;
			if ( pending ) { state.conciergePending = null; startConcierge( pending ); return; }
			openPanel();
		} );
		document.addEventListener( 'keydown', function ( e ) {
			if ( e.key === 'Escape' && isPanelOpen() ) { closePanel(); }
		} );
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

	function stabilizeCloseButton( button ) {
		var svg = document.createElementNS( 'http://www.w3.org/2000/svg', 'svg' );
		svg.setAttribute( 'viewBox', '0 0 24 24' );
		svg.setAttribute( 'aria-hidden', 'true' );
		svg.setAttribute( 'focusable', 'false' );
		[ [ 'width', '20px' ], [ 'height', '20px' ], [ 'display', 'block' ], [ 'fill', 'none' ], [ 'stroke', 'currentColor' ], [ 'stroke-width', '2' ], [ 'stroke-linecap', 'round' ] ].forEach( function ( pair ) {
			svg.style.setProperty( pair[ 0 ], pair[ 1 ], 'important' );
		} );
		var path = document.createElementNS( 'http://www.w3.org/2000/svg', 'path' );
		path.setAttribute( 'd', 'M6 6l12 12M18 6L6 18' );
		svg.appendChild( path );
		button.textContent = '';
		button.appendChild( svg );
		var fixed = {
			display: 'grid', 'place-items': 'center', width: '38px', height: '38px',
			'min-width': '38px', 'min-height': '0', padding: '0', margin: '0', border: '0',
			'border-radius': '999px', background: 'transparent', color: '#111',
			'box-shadow': 'none', cursor: 'pointer', flex: '0 0 38px'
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

	// A shopper who closes the panel is not interrupted again in this tab: a later
	// moment waits behind the launcher until she opens it herself.
	var CX_CLOSED_KEY = 'semantix_cx_closed';
	function storeFlag( key, value ) {
		try {
			if ( value === undefined ) { return window.sessionStorage.getItem( key ); }
			if ( value === null ) { window.sessionStorage.removeItem( key ); }
			else { window.sessionStorage.setItem( key, value ); }
		} catch ( e ) {}
		return null;
	}

	function isPanelOpen() {
		return state.els.agentView.classList.contains( 'is-open' );
	}

	function openPanel() {
		state.els.launcher.hidden = true;
		state.els.agentView.classList.add( 'is-open' );
		// On a phone focus would raise the keyboard over the answer.
		if ( window.innerWidth >= 768 ) {
			window.setTimeout( function () {
				if ( isPanelOpen() && ! state.conciergeBusy ) { state.els.input.focus(); }
			}, 400 );
		}
	}

	function closePanel() {
		state.els.agentView.classList.remove( 'is-open' );
		storeFlag( CX_CLOSED_KEY, '1' );
		state.els.launcher.hidden = false;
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

	// The advisor's cards carry the current price; when the same product is among
	// the search results on the page, its regular/sale prices are taken from there
	// so an on-sale product looks on sale in both places.
	function withSaleData( p ) {
		if ( hasValue( p.regular_price ) || hasValue( p.regularPrice ) || hasValue( p.sale_price ) || hasValue( p.salePrice ) ) { return p; }
		var id = String( storeId( p ) );
		for ( var i = 0; i < state.all.length; i++ ) {
			var known = state.all[ i ];
			if ( String( storeId( known ) ) !== id ) { continue; }
			var out = {};
			Object.keys( p ).forEach( function ( key ) { out[ key ] = p[ key ]; } );
			[ 'regular_price', 'regularPrice', 'sale_price', 'salePrice', 'onSale', 'on_sale' ].forEach( function ( key ) {
				if ( hasValue( known[ key ] ) ) { out[ key ] = known[ key ]; }
			} );
			return out;
		}
		return p;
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
		if ( TRACK_CLICKS ) {
			grid.addEventListener( 'click', onCardClick );
			grid.addEventListener( 'auxclick', onCardClick );
		}
		grid.addEventListener( 'error', onImageError, true );
		block.appendChild( grid ); state.els.thread.appendChild( block );
		catalog = catalog.map( withSaleData );
		var token = {};
		state.conciergeCardsToken = token;
		return fetchStoreCards( catalog, 0 ).then( function ( storeCards ) {
			// A newer turn already replaced this block.
			if ( state.conciergeCardsToken !== token || ! block.isConnected ) { return; }
			catalog.forEach( function ( p ) {
				cardNodes( p, storeCards ).forEach( function ( node ) {
					if ( node.nodeType === 1 ) {
						node.setAttribute( 'data-semantix-pid', String( storeId( p ) ) );
						if ( p.match_reason ) {
							var note = document.createElement( 'p' );
							note.className = 'semantix-cx-match-note'; note.textContent = p.match_reason;
							node.appendChild( note );
						}
					}
					grid.appendChild( node );
				} );
			} );
			announceCards( grid );
			revealConciergeProducts( block );
		} );
	}

	function startConcierge( trigger ) {
		if ( storeFlag( CX_CLOSED_KEY ) === '1' ) {
			state.conciergePending = trigger;
			state.els.launcher.hidden = false;
			return;
		}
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
		openPanel();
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
			if ( isPanelOpen() && window.innerWidth >= 768 ) { state.els.input.focus(); }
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

		// Started in <head> by the plugin (same query, same visitor id), so the
		// answer is usually already on its way; used once.
		var early = window.__semantixEarlySearch;
		window.__semantixEarlySearch = null;
		var request = early && early.response && early.query === query && early.session_id === body.session_id
			? early.response.catch( function () {
				return fetch( CFG.apiBase + '/search', { method: 'POST', headers: headers(), body: JSON.stringify( body ) } );
			} )
			: fetch( CFG.apiBase + '/search', {
				method: 'POST',
				headers: headers(),
				body: JSON.stringify( body )
			} );

		request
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
				pushDataLayer( 'search', {
					search_query: query,
					search_type: 'semantix',
					results_count: state.all.length,
					zero_results: ! state.all.length,
					native_zero: truthy( CFG.nativeZero ),
					session_id: sessionId()
				} );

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
				if ( truthy( CFG.nativeZero ) ) {
					pushDataLayer( 'zero_search', {
						search_query: query,
						recovered_count: state.all.length,
						session_id: sessionId()
					} );
				}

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

	function revealNative() {
		if ( typeof window.__semantixRevealNative === 'function' ) { window.__semantixRevealNative(); }
	}

	var booted = false;
	function boot() {
		if ( booted ) { return; }
		booted = true;
		var container = findContainer();
		if ( ! container ) { revealNative(); return; } // No safe place to take over; leave theme as-is.
		rememberQuery( query );
		buildScaffold( container );
		// The theme's grid is gone now; the scaffold (with its loader) can show.
		revealNative();
		performSearch();
	}

	// This file loads in the footer, after the results area: take it over right
	// away instead of waiting for every later script and DOMContentLoaded.
	if ( document.readyState !== 'loading' || ( ( CFG.contentSelector || '' ).trim() && document.querySelector( CFG.contentSelector.trim() ) ) ) {
		boot();
	} else {
		document.addEventListener( 'DOMContentLoaded', boot );
	}

} )();
