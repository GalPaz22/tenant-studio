/**
 * Semantix Autocomplete
 * Attaches an AI suggestion dropdown to any search input matching the
 * configured selector. Mirrors the reference endpoint:
 *   GET {apiBase}/autocomplete?query=...   header: X-API-Key
 *   -> [{ suggestion, image, price, url }, ...]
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

	// Single shared dropdown element, repositioned over whichever input is active.
	var dropdown = null;
	var activeInput = null;
	var activeIndex = -1;     // keyboard highlight
	var currentItems = [];
	var lastQuery = '';
	var reqSeq = 0;           // guards against out-of-order responses.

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

			var imgHtml = item.image
				? '<div class="jet-ajax-search__item-thumbnail semantix-ac-img-wrapper">' +
					'<img class="jet-ajax-search__item-thumbnail-img wp-post-image semantix-ac-img" src="' + escapeHtml( item.image ) + '" alt="" loading="lazy">' +
				  '</div>'
				: '';

			var priceHtml = ( item.price !== undefined && item.price !== null && item.price !== '' )
				? '<div class="jet-ajax-search__item-price semantix-ac-price">' +
					'<div class="price">' +
						'<span class="woocommerce-Price-amount amount">' +
							'<bdi><span class="woocommerce-Price-currencySymbol">' + escapeHtml( CURRENCY ) + '</span>' + escapeHtml( item.price ) + '</bdi>' +
						'</span>' +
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
		activeInput.value = item.suggestion || '';
		closeDropdown();

		if ( CFG.clickAction === 'fill' ) { return; }

		if ( CFG.clickAction === 'url' && item.url ) {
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
