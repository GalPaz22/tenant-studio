/**
 * Semantix Autocomplete
 * Attaches an AI suggestion dropdown to any search input matching the
 * configured selector. Mirrors the reference endpoint:
 *   GET {apiBase}/autocomplete?query=...   header: X-API-Key
 *   -> [{ suggestion, image, price, onSale, regular_price, sale_price, url }, ...]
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

	// Single shared dropdown element, repositioned over whichever input is active.
	var dropdown = null;
	var activeInput = null;
	var activeIndex = -1;     // keyboard highlight
	var currentItems = [];
	var lastQuery = '';
	var reqSeq = 0;           // guards against out-of-order responses.

	/* --------------------------- session / tracking -------------------- */
	// Same scheme as semantix-search.js, so a suggestion picked here and a click
	// tracked there resolve to the same session, and the query survives into a
	// product page opened in a new tab (this store's default click behavior).

	var SESSION_KEY       = 'semantix_session_id';
	var SESSION_COOKIE    = 'semantix_sid';
	var LAST_QUERY_KEY    = 'semantix_last_search';
	var LAST_QUERY_COOKIE = 'semantix_last_search';
	var COOKIE_TTL        = 365 * 24 * 60 * 60;
	var QUERY_COOKIE_TTL  = 30 * 24 * 60 * 60;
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

	// Always the persistent localStorage id, logged in or not; the WP user is
	// sent alongside it. Legacy `user-<id>` cookie values are not adopted (see
	// semantix-search.js browserId()).
	function browserId( v ) {
		return v && /^sess-/.test( v ) ? v : null;
	}

	function sessionId() {
		if ( cachedSessionId ) { return cachedSessionId; }
		var stored = null;
		try { stored = window.localStorage.getItem( SESSION_KEY ); } catch ( e ) {}
		var id = browserId( stored ) || browserId( readCookie( SESSION_COOKIE ) ) || memSessionId ||
			( 'sess-' + Date.now() + '-' + Math.random().toString( 36 ).substr( 2, 9 ) );
		try { window.localStorage.setItem( SESSION_KEY, id ); } catch ( e ) { memSessionId = id; }
		writeCookie( SESSION_COOKIE, id, COOKIE_TTL );
		cachedSessionId = id;
		return id;
	}

	// Leave the query where the product-page/cart trackers look for it — same
	// storage keys semantix-search.js writes, so either surface can attribute
	// the add-to-cart that follows a suggestion click.
	function rememberQuery( q ) {
		try { window.sessionStorage.setItem( LAST_QUERY_KEY, q ); } catch ( e ) {}
		writeCookie( LAST_QUERY_COOKIE, q, QUERY_COOKIE_TTL );
	}

	function trackSuggestionClick( item, query ) {
		if ( ! TRACK_CLICKS || ! CFG.apiBase ) { return; }
		var id = item && ( item.id || item.product_id || item.sku || item.url );
		if ( ! id ) { return; }
		var body = {
			product_id:       String( id ),
			product_name:     item.suggestion || '',
			product_url:      item.url || '',
			search_query:     query,
			session_id:       sessionId(),
			user_id:          truthy( CFG.userId ) ? String( CFG.userId ) : null,
			is_logged_in:     truthy( CFG.userId ),
			interaction_type: 'click',
			source:           CFG.clickSource || 'ai_search',
			timestamp:        new Date().toISOString()
		};
		if ( CFG.platform ) { body.platform = CFG.platform; }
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
			// Allow container selectors (e.g. "div.jet-ajax-search"): attach to a
			// text input that lives inside a matched wrapper.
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
			var container = activeInput.closest( '.jet-ajax-search' ) || activeInput.closest( 'form' ) || activeInput.parentNode;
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

	/* ---------------------------- networking --------------------------- */

	function fetchSuggestions( query, input ) {
		var seq = ++reqSeq;
		var url = CFG.apiBase + '/autocomplete?query=' + encodeURIComponent( query );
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

	// Mirrors saleInfo() in semantix-search.js: onSale / price / regular_price /
	// sale_price from the server, with the older salePrice-only shape still read.
	function saleInfo( item ) {
		var p        = item || {};
		var regular  = hasValue( p.regular_price ) ? p.regular_price : p.regularPrice;
		var sale     = hasValue( p.sale_price ) ? p.sale_price : p.salePrice;
		var flag     = hasValue( p.onSale ) ? p.onSale : p.on_sale;
		var onSale   = hasValue( flag ) ? ( flag === true || flag === 1 || flag === '1' || flag === 'true' ) : hasValue( sale );
		var current  = hasValue( sale ) ? sale : ( hasValue( p.price ) ? p.price : regular );
		var original = hasValue( regular ) ? regular : p.price;
		var cmpCur  = parseFloat( String( hasValue( sale ) ? sale : ( hasValue( p.price ) ? p.price : regular ) ).replace( /,/g, '' ) );
		var cmpOrig = parseFloat( String( original ).replace( /,/g, '' ) );
		if ( ! onSale && ! isNaN( cmpCur ) && ! isNaN( cmpOrig ) && cmpOrig > cmpCur ) {
			onSale  = true;
			current = hasValue( sale ) ? sale : p.price;
		}
		if ( onSale && ( ! hasValue( current ) || ! hasValue( original ) ||
			( ! isNaN( toNum( current ) ) && ! isNaN( toNum( original ) ) && toNum( original ) <= toNum( current ) ) ) ) {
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
		holder.className = 'jet-ajax-search__results-holder semantix-ac-results-holder show';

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
		list.className = 'jet-ajax-search__results-list semantix-ac-results-list';
		list.style.maxHeight = MAX_HEIGHT + 'px';
		list.style.overflowY = 'auto';

		var inner = document.createElement( 'div' );
		inner.className = 'jet-ajax-search__results-list-inner semantix-ac-results-list-inner';

		items.forEach( function ( item, i ) {
			var itemDiv = document.createElement( 'div' );
			itemDiv.className = 'jet-ajax-search__results-item semantix-ac-item';
			itemDiv.setAttribute( 'role', 'option' );
			itemDiv.dataset.index = i;

			var sale = saleInfo( item );
			var badgeHtml = ( sale.onSale && CFG.saleLabelText )
				? '<span class="semantix-ac-sale-badge">' + escapeHtml( CFG.saleLabelText ) + '</span>'
				: '';
			var imgHtml = item.image
				? '<div class="jet-ajax-search__item-thumbnail semantix-ac-img-wrapper">' + badgeHtml +
					'<img class="jet-ajax-search__item-thumbnail-img wp-post-image semantix-ac-img" src="' + escapeHtml( item.image ) + '" alt="" loading="lazy">' +
				  '</div>'
				: '';

			var priceHtml = hasValue( sale.current )
				? '<div class="jet-ajax-search__item-price semantix-ac-price">' +
					'<div class="price">' +
						( sale.onSale
							? '<del aria-hidden="true">' + amountHtml( sale.original ) + '</del> ' +
							  '<ins>' + amountHtml( sale.current ) + '</ins>'
							: amountHtml( sale.current ) ) +
					'</div>' +
				  '</div>'
				: '';

			var targetAttr = CFG.newTab ? ' target="_blank"' : '';
			var link = document.createElement( 'a' );
			link.className = 'jet-ajax-search__item-link semantix-ac-item-link';
			link.href = escapeHtml( item.url || '#' );
			if ( targetAttr ) { link.setAttribute( 'target', '_blank' ); }

			// Layout: image/thumbnail first, then content wrapper
			link.innerHTML = imgHtml +
				'<div class="jet-ajax-search__item-content-wrapper semantix-ac-text">' +
					'<div class="jet-ajax-search__item-title semantix-ac-title">' + escapeHtml( item.suggestion ) + '</div>' +
					'<div class="jet-ajax-search__item-content semantix-ac-content"></div>' +
					priceHtml +
				'</div>';

			itemDiv.appendChild( link );

			itemDiv.addEventListener( 'mousedown', function ( e ) {
				// mousedown (not click) so it fires before the input blur.
				e.preventDefault();
				selectItem( item );
			} );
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

		// 1.4.2: a suggestion with a product page always opens it (the saved 'search' setting no longer sends it to the results).
		if ( item.url && item.url !== '#' ) {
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

	// A "full search" always lands on the WordPress search results page, which is
	// where the /search takeover renders. The /autocomplete endpoint is only used
	// for live typing in the input.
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

		if ( q.length < MIN_CHARS ) { closeDropdown(); return; }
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

		// Enter always means "full search" -> go to the results page (/search),
		// regardless of whether the suggestions dropdown is showing.
		if ( e.key === 'Enter' ) {
			e.preventDefault();
			if ( open && activeIndex >= 0 && currentItems[ activeIndex ] ) {
				selectItem( currentItems[ activeIndex ] );
			} else {
				closeDropdown();
				submitSearch( activeInput.value );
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
