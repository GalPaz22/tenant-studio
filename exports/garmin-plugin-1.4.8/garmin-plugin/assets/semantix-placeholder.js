/**
 * Semantix rotating search placeholder.
 * Every search field on the site (the same selector the autocomplete uses)
 * cycles through example searches in its placeholder, fading between them,
 * the way the original Semantix AI Search plugin did. Brought back for Garmin
 * on every page, phones included: it rotates the input's own placeholder
 * attribute rather than laying a span over the field, so no theme layout can
 * knock it out of place.
 */
( function () {
	'use strict';

	var CFG = window.SemantixPlaceholder || {};
	var texts = ( CFG.texts || [] ).filter( function ( t ) { return t && String( t ).trim(); } );
	if ( ! CFG.selector || ! texts.length ) { return; }

	var speed = Math.max( 1500, parseInt( CFG.speed, 10 ) || 3000 );
	var FADE_MS = 350;
	var managed = [];

	// Our own concierge fields have their own placeholders.
	function eligible( el ) {
		if ( ! el || el.nodeType !== 1 || el.semantixPlaceholder ) { return false; }
		if ( el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA' ) { return false; }
		if ( el.closest( '.semantix-cx-panel, .semantix-cx-prompt, .semantix-cx-nudge' ) ) { return false; }
		try {
			return el.matches( CFG.selector ) || !! el.closest( CFG.selector );
		} catch ( e ) { return false; }
	}

	function attach( input ) {
		input.semantixPlaceholder = { original: input.getAttribute( 'placeholder' ) || '' };
		input.classList.add( 'semantix-ph' );
		input.setAttribute( 'placeholder', texts[ 0 ] );
		managed.push( input );
	}

	function scan( root ) {
		if ( ! root || ! root.querySelectorAll ) { return; }
		if ( eligible( root ) ) { attach( root ); }
		var nodes;
		try { nodes = root.querySelectorAll( 'input, textarea' ); } catch ( e ) { return; }
		Array.prototype.forEach.call( nodes, function ( el ) { if ( eligible( el ) ) { attach( el ); } } );
	}

	var index = 0;
	function tick() {
		if ( document.hidden || texts.length < 2 ) { return; }
		// A field the shopper is typing in shows text, not a placeholder.
		var visible = managed.filter( function ( el ) { return el.isConnected && ! el.value; } );
		if ( ! visible.length ) { return; }
		index = ( index + 1 ) % texts.length;
		visible.forEach( function ( el ) { el.classList.add( 'semantix-ph-out' ); } );
		window.setTimeout( function () {
			visible.forEach( function ( el ) {
				el.setAttribute( 'placeholder', texts[ index ] );
				el.classList.remove( 'semantix-ph-out' );
			} );
		}, FADE_MS );
	}

	function boot() {
		scan( document.body );
		// Header search boxes that open in a popup or load late.
		if ( window.MutationObserver ) {
			new MutationObserver( function ( records ) {
				records.forEach( function ( r ) {
					Array.prototype.forEach.call( r.addedNodes, scan );
				} );
			} ).observe( document.body, { childList: true, subtree: true } );
		}
		window.setInterval( tick, speed );
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', boot );
	} else {
		boot();
	}
} )();
