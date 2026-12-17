<?php
if (!defined('ABSPATH')) exit;
// The store's own product cards for the search engine (same as semantix-beautics-cards 0.1.2):
//   GET /?wc-ajax=semantix_cards&ids=1,2,3[&offset=N] → {"cards":{"<id>":"<html>"},"order":[…],"missing":[…]}
//   GET /?wc-ajax=semantix_cards&id=1&format=html   → the card HTML (404 when hidden / not published)
// Rendered by the theme's content-product template in the visitor's own session, as on the shop page. Never cached.
define('SEMANTIX_SHIPI_CARDS_VERSION', '1.0.0');
define('SEMANTIX_SHIPI_CARDS_MAX', 60);

/**
 * Ids from ?ids=1,2,3 and/or ?id=4. Variations resolve to their parent product.
 * Order is kept, duplicates dropped, at most SEMANTIX_SHIPI_CARDS_MAX.
 */
function semantix_shipi_cards_requested_ids() {
	$raw = array();
	foreach ( array( 'ids', 'id' ) as $key ) {
		if ( isset( $_GET[ $key ] ) && is_string( $_GET[ $key ] ) ) {
			$raw = array_merge( $raw, explode( ',', sanitize_text_field( wp_unslash( $_GET[ $key ] ) ) ) );
		}
	}
	$ids = array();
	foreach ( $raw as $value ) {
		$id = absint( trim( $value ) );
		if ( ! $id ) {
			continue;
		}
		if ( 'product_variation' === get_post_type( $id ) ) {
			$id = (int) wp_get_post_parent_id( $id );
		}
		if ( $id && ! in_array( $id, $ids, true ) ) {
			$ids[] = $id;
		}
		if ( count( $ids ) >= SEMANTIX_SHIPI_CARDS_MAX ) {
			break;
		}
	}
	return $ids;
}

/**
 * Render each id with the theme's content-product template, in the visitor's own session
 * (their prices, wishlist, cart). Published + catalog-visible products only.
 *
 * @return array<string,string> id => card HTML, in request order.
 */
function semantix_shipi_cards_render_cards( array $ids, $offset = 0 ) {
	$cards = array();
	if ( ! $ids ) {
		return $cards;
	}
	$query = new WP_Query( array(
		'post_type'           => 'product',
		'post_status'         => 'publish',
		'post__in'            => $ids,
		'orderby'             => 'post__in',
		'posts_per_page'      => count( $ids ),
		'ignore_sticky_posts' => true,
		'no_found_rows'       => true,
		'suppress_filters'    => false,
	) );
	// Links that WooCommerce builds from the current URL (add-to-cart ?add-to-cart=ID, some wishlist
	// and compare plugins) must point at the shop page, as on the store's own listing, not at this endpoint.
	$request_uri = isset( $_SERVER['REQUEST_URI'] ) ? $_SERVER['REQUEST_URI'] : null;
	$shop_url    = function_exists( 'wc_get_page_permalink' ) ? wc_get_page_permalink( 'shop' ) : home_url( '/' );
	$_SERVER['REQUEST_URI'] = wp_make_link_relative( $shop_url );
	wc_setup_loop( array(
		'name'         => 'semantix_cards',
		'is_search'    => true,
		'is_paginated' => false,
		'total'        => count( $ids ),
		'per_page'     => count( $ids ),
	) );
	// Cards already on the page before this batch, so first/last column classes continue the grid.
	wc_set_loop_prop( 'loop', max( 0, (int) $offset ) );
	while ( $query->have_posts() ) {
		$query->the_post();
		$product = wc_get_product( get_the_ID() );
		if ( ! $product || ! $product->is_visible() ) {
			continue;
		}
		$GLOBALS['product'] = $product;
		ob_start();
		wc_get_template_part( 'content', 'product' );
		$html = trim( ob_get_clean() );
		if ( '' !== $html ) {
			$cards[ (string) $product->get_id() ] = apply_filters( 'semantix_shipi_cards_card_html', $html, $product );
		}
	}
	wp_reset_postdata();
	wc_reset_loop();
	if ( null === $request_uri ) {
		unset( $_SERVER['REQUEST_URI'] );
	} else {
		$_SERVER['REQUEST_URI'] = $request_uri;
	}
	return $cards;
}

/* Never cache: the card shows this visitor's prices, stock and wishlist. */
function semantix_shipi_cards_no_cache() {
	if ( ! defined( 'DONOTCACHEPAGE' ) ) {
		define( 'DONOTCACHEPAGE', true );
	}
	do_action( 'litespeed_control_set_nocache', 'semantix store cards' );
	nocache_headers();
	header( 'X-Robots-Tag: noindex' );
}

add_action( 'wc_ajax_semantix_cards', 'semantix_shipi_cards_endpoint' );
function semantix_shipi_cards_endpoint() {
	semantix_shipi_cards_no_cache();
	$ids   = semantix_shipi_cards_requested_ids();
	$offset = isset( $_GET['offset'] ) ? absint( $_GET['offset'] ) : 0;
	$cards  = semantix_shipi_cards_render_cards( $ids, $offset );
	$format = isset( $_GET['format'] ) ? sanitize_key( wp_unslash( $_GET['format'] ) ) : 'json';

	if ( 'html' === $format ) {
		status_header( $cards ? 200 : 404 );
		header( 'Content-Type: text/html; charset=' . get_option( 'blog_charset' ) );
		echo implode( "\n", $cards ); // phpcs:ignore WordPress.Security.EscapeOutput -- theme template output.
		exit;
	}

	$missing = array();
	foreach ( $ids as $id ) {
		if ( ! isset( $cards[ (string) $id ] ) ) {
			$missing[] = $id;
		}
	}
	wp_send_json( array(
		'cards'   => (object) $cards,
		'order'   => array_map( 'intval', array_keys( $cards ) ),
		'missing' => $missing,
		'version' => SEMANTIX_SHIPI_CARDS_VERSION,
	) );
}
