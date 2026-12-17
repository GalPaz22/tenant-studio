/**
 * Semantix Autocomplete
 * Attaches an AI suggestion dropdown to any search input matching the
 * configured selector, in place of the theme's own suggestions. Endpoint:
 *   GET {apiBase}/autocomplete?query=...&prices=1   header: X-API-Key
 *   -> [{ suggestion, image, price, regularPrice, url, id }, ...]
 */
( function () {
	'use strict';

	var CFG = window.SemantixAC || {};
	if ( ! CFG.apiBase || ! CFG.selector ) {
		return;
	}

	var MIN_CHARS  = CFG.minChars  || 2;
	var DEBOUNCE   = CFG.debounce  || 200;
	var MAX_HEIGHT = CFG.maxHeight || 450;
	var OFFSET     = CFG.offset != null ? CFG.offset : 8;
	var CURRENCY   = CFG.currency || '$';

	function truthy( v ) { return !! v && v !== '0' && v !== 'false'; }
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

	// Single shared dropdown element, repositioned over whichever input is active.
	var dropdown = null;
	var activeInput = null;
	var activeIndex = -1;     // keyboard highlight
	var currentItems = [];
	var lastQuery = '';
	var reqSeq = 0;           // guards against out-of-order responses.

	/* --------------------------- session / tracking -------------------- */
	// Same scheme as semantix-search.js, so a suggestion picked here and a click
	// tracked there resolve to the same visitor, and the query survives into the
	// product page the suggestion opens.

	var SESSION_KEY       = 'semantix_session_id';
	var VISITOR_KEY       = 'semantix_visitor_id';
	var SESSION_COOKIE    = 'semantix_sid';
	var LAST_QUERY_KEY    = 'semantix_last_search';
	var LAST_QUERY_COOKIE = 'semantix_last_search';
	var COOKIE_TTL        = 365 * 24 * 60 * 60;
	var QUERY_COOKIE_TTL  = 30 * 24 * 60 * 60;
	var ID_PATTERN        = /^vis-[A-Za-z0-9-]{8,180}$/;
	var memSessionId      = null;
	var cachedSessionId   = null;

	function readCookie( name ) {
		try {
			var m = document.cookie.match( '(?:^|; *)' + name + '=([^;]*)' );
			return m ? decodeURIComponent( m[ 1 ] ) : null;
		} catch ( e ) { return null; }
	}

	function writeCookie( name, value, ttl ) {
		try {
			document.cookie = name + '=' + encodeURIComponent( value ) +
				'; path=/; max-age=' + ttl + '; SameSite=Lax';
		} catch ( e ) {}
	}

	function sessionId() {
		if ( cachedSessionId ) { return cachedSessionId; }
		var candidates = [];
		try { candidates.push( window.localStorage.getItem( VISITOR_KEY ), window.localStorage.getItem( SESSION_KEY ) ); } catch ( e ) {}
		candidates.push( readCookie( SESSION_COOKIE ), window.__semantixVisitorId, memSessionId );
		var id = candidates.filter( function ( value ) { return ID_PATTERN.test( value || '' ); } )[ 0 ] ||
			( 'vis-' + Date.now() + '-' + Math.random().toString( 36 ).substr( 2, 9 ) );
		try {
			window.localStorage.setItem( VISITOR_KEY, id );
			window.localStorage.setItem( SESSION_KEY, id );
		} catch ( e ) { memSessionId = id; }
		writeCookie( SESSION_COOKIE, id, COOKIE_TTL );
		cachedSessionId = id;
		window.__semantixVisitorId = id;
		return id;
	}

	// Leave the query where the product-page/cart trackers look for it, so the
	// add-to-cart that follows a suggestion click is attributed to this search.
	function rememberQuery( q ) {
		try { window.sessionStorage.setItem( LAST_QUERY_KEY, q ); } catch ( e ) {}
		writeCookie( LAST_QUERY_COOKIE, q, QUERY_COOKIE_TTL );
		writeCookie( 'semantix_engine', 'semantix', QUERY_COOKIE_TTL );
	}

	// Products opened from Semantix suggestions; the cart/order events read this list.
	function rememberSemantixClick( id ) {
		var numeric = String( id == null ? '' : id ).trim().replace( /^woo_product_/, '' );
		if ( ! /^\d+$/.test( numeric ) ) { return; }
		try {
			var match = document.cookie.match( '(?:^|; *)semantix_attr_ids=([^;]*)' );
			var list = match ? decodeURIComponent( match[ 1 ] ).split( ',' ).filter( Boolean ) : [];
			list = list.filter( function ( v ) { return v !== numeric; } );
			list.push( numeric );
			writeCookie( 'semantix_attr_ids', list.slice( -30 ).join( ',' ), QUERY_COOKIE_TTL );
		} catch ( e ) {}
	}

	function trackSuggestionClick( item, query ) {
		if ( ! TRACK_CLICKS || ! CFG.apiBase ) { return; }
		var id = item && ( item.id || item.product_id || item.sku || item.url );
		if ( ! id ) { return; }
		id = String( id ).trim();
		rememberSemantixClick( id );
		var body = {
			// Same key the results page and the cart/order events report under.
			product_id:       /^\d+$/.test( id ) ? 'woo_product_' + id : id,
			product_name:     item.suggestion || '',
			product_url:      item.url || '',
			search_query:     query,
			session_id:       sessionId(),
			interaction_type: 'click',
			source:           CFG.clickSource || 'ai_search',
			timestamp:        new Date().toISOString()
		};
		if ( CFG.platform ) { body.platform = CFG.platform; }
		pushDataLayer( 'product_click', {
			product_id:   storeProductId( id ),
			product_name: body.product_name,
			product_url:  body.product_url,
			search_query: query,
			source:       'autocomplete',
			search_engine: 'semantix',
			session_id:   body.session_id
		} );
		var headers = { 'Content-Type': 'application/json' };
		if ( CFG.apiKey ) { headers['X-API-Key'] = CFG.apiKey; }
		try {
			fetch( CFG.apiBase + '/product-click', {
				method: 'POST', headers: headers, body: JSON.stringify( body ), keepalive: true
			} ).catch( function () {} );
		} catch ( e ) {}
	}

	/* ----------------------------- helpers ----------------------------- */

	function debounce( fn, wait ) {
		var t;
		return function () {
			var args = arguments, ctx = this;
			clearTimeout( t );
			t = setTimeout( function () { fn.apply( ctx, args ); }, wait );
		};
	}

	function matches( el ) {
		if ( ! el || el.nodeType !== 1 ) { return false; }
		try {
			if ( el.matches( CFG.selector ) ) { return true; }
			// Allow container selectors: attach to a text input that lives inside a
			// matched wrapper.
			if ( ( el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ) && el.closest( CFG.selector ) ) {
				return true;
			}
		} catch ( e ) {}
		return false;
	}

	function ensureDropdown() {
		if ( ! dropdown ) {
			dropdown = document.createElement( 'div' );
			dropdown.className = 'semantix-ac-dropdown';
			dropdown.setAttribute( 'role', 'listbox' );
		}
		if ( activeInput ) {
			var container = activeInput.closest( 'form' ) || activeInput.parentNode;
			if ( dropdown.parentNode !== container ) {
				container.appendChild( dropdown );
				// Ensure container is positioned so absolute children align to it
				var style = window.getComputedStyle( container );
				if ( style.position === 'static' ) {
					container.style.setProperty( 'position', 'relative', 'important' );
				}
			}
			// Inherit direction from the container
			dropdown.setAttribute( 'dir', window.getComputedStyle( container ).direction || 'rtl' );
		}
		return dropdown;
	}

	function positionDropdown() {
		if ( ! dropdown || ! activeInput ) { return; }
		if ( CFG.widthMode === 'fixed' ) {
			var w = CFG.fixedWidth || 400;
			dropdown.style.setProperty( 'width', w + 'px', 'important' );
		} else {
			dropdown.style.setProperty( 'width', '100%', 'important' );
		}
		dropdown.style.setProperty( 'margin-top', OFFSET + 'px', 'important' );
	}

	function closeDropdown() {
		if ( dropdown ) { dropdown.style.setProperty( 'display', 'none', 'important' ); }
		activeIndex = -1;
		currentItems = [];
	}

	function escapeHtml( str ) {
		return String( str == null ? '' : str )
			.replace( /&/g, '&amp;' ).replace( /</g, '&lt;' )
			.replace( />/g, '&gt;' ).replace( /"/g, '&quot;' );
	}

	/* ------------------------ the theme's own suggestions --------------- */
	// The theme binds its suggestion panel to keyup on the header search field
	// (it opens .header-search-drop and fills it from admin-ajax). With this
	// dropdown on, those keystrokes are kept from the theme so only one set of
	// suggestions ever shows, and the panel itself is hidden as a second guard.

	if ( truthy( CFG.silenceNative ) ) {
		window.addEventListener( 'keyup', function ( e ) {
			if ( matches( e.target ) ) { e.stopImmediatePropagation(); }
		}, true );

		if ( CFG.nativeHide ) {
			try {
				document.querySelector( CFG.nativeHide ); // throws on a malformed selector.
				var hide = document.createElement( 'style' );
				hide.textContent = CFG.nativeHide + ' { display: none !important; }';
				( document.head || document.documentElement ).appendChild( hide );
			} catch ( e ) {}
		}
	}

	/* ---------------------------- networking --------------------------- */

	function fetchSuggestions( query, input ) {
		var seq = ++reqSeq;
		// prices=1 asks the server for each product's regular price and store id too.
		var url = CFG.apiBase + '/autocomplete?query=' + encodeURIComponent( query ) + '&prices=1';
		var headers = { 'Content-Type': 'application/json' };
		if ( CFG.apiKey ) { headers['X-API-Key'] = CFG.apiKey; }

		fetch( url, { method: 'GET', headers: headers } )
			.then( function ( res ) { return res.ok ? res.json() : []; } )
			.then( function ( data ) {
				// Ignore stale responses or a moved-on input.
				if ( seq !== reqSeq || input !== activeInput ) { return; }
				render( Array.isArray( data ) ? data : [] );
			} )
			.catch( function () { /* network errors are non-fatal */ } );
	}

	var debouncedFetch = debounce( fetchSuggestions, DEBOUNCE );

	/* ----------------------------- rendering --------------------------- */

	function hasValue( v ) { return v !== undefined && v !== null && v !== ''; }
	function toNum( v ) { return parseFloat( String( v ).replace( /,/g, '' ) ); }

	// Same formatting as the results grid: fixed decimals when configured,
	// otherwise whole shekels without .00, always with a thousands separator.
	function fmtPrice( price ) {
		var n = toNum( price );
		if ( isNaN( n ) ) { return String( price ); }
		var dec = parseInt( CFG.priceDecimals, 10 );
		var out = ( ! isNaN( dec ) && dec >= 0 ) ? n.toFixed( dec )
			: ( ( n % 1 === 0 ) ? String( n ) : n.toFixed( 2 ) );
		var parts = out.split( '.' );
		parts[ 0 ] = parts[ 0 ].replace( /\B(?=(\d{3})+(?!\d))/g, ',' );
		return parts.join( '.' );
	}

	function amountHtml( price ) {
		return '<span class="woocommerce-Price-amount amount"><bdi>' +
			'<span class="woocommerce-Price-currencySymbol">' + escapeHtml( CURRENCY ) + '</span>' +
			escapeHtml( fmtPrice( price ) ) + '</bdi></span>';
	}

	// Mirrors saleInfo() in semantix-search.js.
	function saleInfo( item ) {
		var p        = item || {};
		var regular  = hasValue( p.regular_price ) ? p.regular_price : p.regularPrice;
		var sale     = hasValue( p.sale_price ) ? p.sale_price : p.salePrice;
		var flag     = hasValue( p.onSale ) ? p.onSale : p.on_sale;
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

	function render( items ) {
		var dd = ensureDropdown();
		currentItems = items;
		activeIndex = -1;
		dd.innerHTML = '';

		if ( ! items.length ) { closeDropdown(); return; }

		// Outer holder
		var holder = document.createElement( 'div' );
		holder.className = 'semantix-ac-results-holder';

		// Header row: typed query on the leading side, label on the trailing side.
		var headerLabel = CFG.headerLabel || '';
		var q = activeInput ? activeInput.value.trim() : '';
		if ( headerLabel || q ) {
			var head = document.createElement( 'div' );
			head.className = 'semantix-ac-header';
			head.innerHTML = '<span class="semantix-ac-q">' + escapeHtml( q ) + '</span>' +
				'<span class="semantix-ac-h">' + escapeHtml( headerLabel ) + '</span>';
			holder.appendChild( head );
		}

		// Results list wrapper
		var list = document.createElement( 'div' );
		list.className = 'semantix-ac-results-list';
		list.style.maxHeight = MAX_HEIGHT + 'px';
		list.style.overflowY = 'auto';

		var inner = document.createElement( 'div' );
		inner.className = 'semantix-ac-results-list-inner';

		items.forEach( function ( item, i ) {
			var itemDiv = document.createElement( 'div' );
			itemDiv.className = 'semantix-ac-item';
			itemDiv.setAttribute( 'role', 'option' );
			itemDiv.dataset.index = i;

			var sale = saleInfo( item );
			var badgeHtml = ( sale.onSale && CFG.saleLabelText )
				? '<span class="semantix-ac-sale-badge">' + escapeHtml( CFG.saleLabelText ) + '</span>'
				: '';
			var imgHtml = item.image
				? '<div class="semantix-ac-img-wrapper">' + badgeHtml +
					'<img class="semantix-ac-img" src="' + escapeHtml( item.image ) + '" alt="" loading="lazy">' +
				  '</div>'
				: '';

			var priceHtml = hasValue( sale.current )
				? '<div class="semantix-ac-price">' +
					( sale.onSale
						? '<del aria-hidden="true">' + amountHtml( sale.original ) + '</del> ' +
						  '<ins>' + amountHtml( sale.current ) + '</ins>'
						: amountHtml( sale.current ) ) +
				  '</div>'
				: '';

			var link = document.createElement( 'a' );
			link.className = 'semantix-ac-item-link';
			link.href = item.url || '#';
			if ( CFG.newTab ) { link.setAttribute( 'target', '_blank' ); }

			// Layout: image/thumbnail first, then content wrapper
			link.innerHTML = imgHtml +
				'<div class="semantix-ac-text">' +
					'<div class="semantix-ac-title">' + escapeHtml( item.suggestion ) + '</div>' +
					// A sale without a thumbnail still gets its badge, next to the price.
					( item.image ? priceHtml : priceHtml.replace( '</div>', badgeHtml + '</div>' ) ) +
				'</div>';

			itemDiv.appendChild( link );

			itemDiv.addEventListener( 'mousedown', function ( e ) {
				// mousedown (not click) so it fires before the input blur.
				e.preventDefault();
				selectItem( item );
			} );
			// The link is only there for its markup and for "open in new tab".
			link.addEventListener( 'click', function ( e ) { e.preventDefault(); } );
			itemDiv.addEventListener( 'mouseover', function () { highlight( i ); } );

			inner.appendChild( itemDiv );
		} );

		list.appendChild( inner );
		holder.appendChild( list );
		dd.appendChild( holder );

		positionDropdown();
		dd.style.setProperty( 'display', 'block', 'important' );
	}

	function highlight( index ) {
		// Only the .semantix-ac-item rows are selectable (skip the header row).
		var nodes = dropdown ? dropdown.querySelectorAll( '.semantix-ac-item' ) : [];
		for ( var i = 0; i < nodes.length; i++ ) {
			nodes[i].classList.toggle( 'is-active', i === index );
		}
		activeIndex = index;
		if ( nodes[index] ) {
			nodes[index].scrollIntoView( { block: 'nearest' } );
		}
	}

	function selectItem( item ) {
		if ( ! activeInput ) { return; }
		var typedQuery = lastQuery || activeInput.value.trim();
		activeInput.value = item.suggestion || '';
		closeDropdown();

		if ( CFG.clickAction === 'fill' ) { return; }

		if ( CFG.clickAction === 'url' && item.url ) {
			// This is a real click-through to a product, unlike 'search' below (which
			// lands on the results page, where semantix-search.js does its own
			// tracking) — so it has to be reported here, or it never gets reported.
			rememberQuery( typedQuery );
			trackSuggestionClick( item, typedQuery );
			if ( CFG.newTab ) { window.open( item.url, '_blank' ); }
			else { window.location.href = item.url; }
			return;
		}

		// 'search', or 'url' without a url -> run a full search.
		submitSearch( item.suggestion );
	}

	// A "full search" lands on the store's product search results page, which is
	// where the /search takeover renders. searchUrl already carries the query
	// args the theme's own form sends (post_type=product).
	function submitSearch( text ) {
		var q = ( text != null ? text : ( activeInput ? activeInput.value : '' ) ).trim();
		if ( ! q ) { return; }
		var base = CFG.searchUrl || '/';
		var sep = base.indexOf( '?' ) === -1 ? '?' : '&';
		window.location.href = base + sep + 's=' + encodeURIComponent( q );
	}

	/* ------------------------- event delegation ------------------------ */
	// Delegated so inputs injected later by the theme/AJAX still work.

	document.addEventListener( 'input', function ( e ) {
		var input = e.target;
		if ( ! matches( input ) ) { return; }

		activeInput = input;
		var q = input.value.trim();
		lastQuery = q;

		if ( q.length < MIN_CHARS ) { reqSeq++; closeDropdown(); return; }
		debouncedFetch( q, input );
	}, true );

	document.addEventListener( 'focusin', function ( e ) {
		if ( matches( e.target ) ) {
			activeInput = e.target;
			e.target.setAttribute( 'autocomplete', 'off' );
		}
	} );

	document.addEventListener( 'keydown', function ( e ) {
		if ( ! activeInput || activeInput !== e.target ) { return; }

		var open = dropdown && dropdown.style.display === 'block';

		// Enter on a highlighted suggestion picks it; otherwise the theme's own
		// form submits as usual and lands on the results page.
		if ( e.key === 'Enter' ) {
			if ( open && activeIndex >= 0 && currentItems[ activeIndex ] ) {
				e.preventDefault();
				selectItem( currentItems[ activeIndex ] );
			} else {
				reqSeq++;
				closeDropdown();
			}
			return;
		}

		if ( ! open ) { return; }

		if ( e.key === 'ArrowDown' ) {
			e.preventDefault();
			highlight( Math.min( activeIndex + 1, currentItems.length - 1 ) );
		} else if ( e.key === 'ArrowUp' ) {
			e.preventDefault();
			highlight( Math.max( activeIndex - 1, 0 ) );
		} else if ( e.key === 'Escape' ) {
			closeDropdown();
		}
	} );

	// Close on outside click / blur.
	document.addEventListener( 'click', function ( e ) {
		if ( e.target === activeInput ) { return; }
		if ( dropdown && dropdown.contains( e.target ) ) { return; }
		closeDropdown();
	} );

	// Dropdown is positioned relative to the search container, so no window scroll listeners are needed.

} )();
