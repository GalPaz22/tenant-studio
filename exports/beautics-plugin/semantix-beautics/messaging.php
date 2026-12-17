<?php
/**
 * 1.19.0: what the Semantix messaging flows need from the store (abandoned cart by e-mail and SMS).
 *
 * - checkout_contact: while the shopper fills in the checkout, their e-mail / phone, first name and the cart, sent
 *   server-side once per change. This is what an abandoned-cart message is built from.
 * - Marketing consent: an optional checkbox at the checkout (off by default: while Flashy still runs, its own
 *   checkbox is the one shown). Its state rides on checkout_contact and on the order (marketing_consent).
 * - ?smx_cart=ID x QTY,…: the link in a message puts back what is missing from the cart and opens the checkout.
 *
 * Nothing here sends a message: the Semantix server decides who gets one, with the consent it recorded.
 *
 * @package semantix-beautics
 */

if ( ! defined( 'ABSPATH' ) && ! defined( 'SEMANTIX_BT_TESTING' ) ) {
	exit;
}

add_action( 'woocommerce_review_order_before_submit', 'semantix_bt_consent_checkbox', 20 );
add_action( 'woocommerce_checkout_create_order', 'semantix_bt_save_consent_classic', 25, 2 );
add_action( 'woocommerce_init', 'semantix_bt_register_consent_block_field', 20 );
add_action( 'woocommerce_store_api_checkout_update_order_from_request', 'semantix_bt_save_consent_block', 25, 2 );
add_action( 'woocommerce_checkout_update_order_review', 'semantix_bt_checkout_contact_classic', 20, 1 );
add_action( 'woocommerce_store_api_cart_update_customer_from_request', 'semantix_bt_checkout_contact_block', 20, 2 );
add_action( 'wp_loaded', 'semantix_bt_restore_cart_link', 30 );

define( 'SEMANTIX_BT_CONSENT_FIELD', 'semantix_marketing_consent' );
define( 'SEMANTIX_BT_CONSENT_BLOCK_FIELD', 'semantix/marketing-consent' );

function semantix_bt_consent_enabled() {
	$opts = semantix_bt_get_options();
	return ! empty( $opts['enabled'] ) && ! empty( $opts['marketing_consent'] );
}

function semantix_bt_consent_text() {
	$opts = semantix_bt_get_options();
	$text = isset( $opts['marketing_consent_text'] ) ? trim( (string) $opts['marketing_consent_text'] ) : '';
	return '' !== $text ? $text : 'אני מאשר/ת לקבל מביוטיקס עדכונים ומבצעים במייל וב-SMS';
}

/** The consent record for a ticked box: both channels, the words the shopper saw, when. */
function semantix_bt_consent_record( $ticked ) {
	if ( ! $ticked ) {
		return null;
	}
	return array(
		'email' => true,
		'sms'   => true,
		'text'  => semantix_bt_consent_text(),
		'at'    => gmdate( 'c' ),
	);
}

/* ---- The checkbox ---- */

function semantix_bt_consent_checkbox() {
	if ( ! semantix_bt_consent_enabled() ) {
		return;
	}
	// Unticked by default: Israeli law needs an active yes.
	printf(
		'<p class="form-row semantix-marketing-consent"><label class="woocommerce-form__label woocommerce-form__label-for-checkbox checkbox"><input type="checkbox" class="woocommerce-form__input woocommerce-form__input-checkbox input-checkbox" name="%1$s" id="%1$s" value="1"> <span>%2$s</span></label></p>',
		esc_attr( SEMANTIX_BT_CONSENT_FIELD ),
		esc_html( semantix_bt_consent_text() )
	);
}

function semantix_bt_save_consent_classic( $order, $data = array() ) {
	if ( ! semantix_bt_consent_enabled() || ! is_a( $order, 'WC_Order' ) ) {
		return;
	}
	// phpcs:ignore WordPress.Security.NonceVerification.Missing -- WooCommerce verified the checkout nonce.
	$record = semantix_bt_consent_record( ! empty( $_POST[ SEMANTIX_BT_CONSENT_FIELD ] ) );
	if ( $record ) {
		$order->update_meta_data( '_semantix_bt_marketing_consent', wp_json_encode( $record ) );
	}
}

/** Block checkout (WooCommerce 8.9+): the same checkbox as an additional order field. */
function semantix_bt_register_consent_block_field() {
	if ( ! semantix_bt_consent_enabled() || ! function_exists( 'woocommerce_register_additional_checkout_field' ) ) {
		return;
	}
	try {
		woocommerce_register_additional_checkout_field(
			array(
				'id'       => SEMANTIX_BT_CONSENT_BLOCK_FIELD,
				'label'    => semantix_bt_consent_text(),
				'location' => 'order',
				'type'     => 'checkbox',
			)
		);
	} catch ( Exception $e ) {
		// Registered already, or an older WooCommerce: the classic checkbox still works.
	}
}

function semantix_bt_save_consent_block( $order, $request = null ) {
	if ( ! semantix_bt_consent_enabled() || ! is_a( $order, 'WC_Order' ) || ! $request ) {
		return;
	}
	$fields = isset( $request['additional_fields'] ) && is_array( $request['additional_fields'] ) ? $request['additional_fields'] : array();
	$record = semantix_bt_consent_record( ! empty( $fields[ SEMANTIX_BT_CONSENT_BLOCK_FIELD ] ) );
	if ( $record ) {
		$order->update_meta_data( '_semantix_bt_marketing_consent', wp_json_encode( $record ) );
	}
}

/** marketing_consent for checkout_completed, or null when the box was not ticked (or not shown). */
function semantix_bt_order_marketing_consent( $order ) {
	$raw = is_a( $order, 'WC_Order' ) ? (string) $order->get_meta( '_semantix_bt_marketing_consent' ) : '';
	$record = $raw ? json_decode( $raw, true ) : null;
	return is_array( $record ) && ! empty( $record['email'] ) ? $record : null;
}

/* ---- checkout_contact ---- */

/** The cart as the messaging server needs it: catalog id, the id to put back (variation), quantity, price. */
function semantix_bt_cart_lines() {
	$wc = function_exists( 'WC' ) ? WC() : null;
	if ( ! $wc || empty( $wc->cart ) ) {
		return array();
	}
	$lines = array();
	foreach ( $wc->cart->get_cart() as $item ) {
		$product_id   = absint( $item['product_id'] ?? 0 );
		$variation_id = absint( $item['variation_id'] ?? 0 );
		if ( ! $product_id ) {
			continue;
		}
		$product = $item['data'] ?? null;
		$lines[] = array(
			'product_id'   => semantix_bt_analytics_product_id( $product_id ),
			'cart_id'      => (string) ( $variation_id ? $variation_id : $product_id ),
			'product_name' => $product && method_exists( $product, 'get_name' ) ? $product->get_name() : null,
			'quantity'     => max( 1, (int) ( $item['quantity'] ?? 1 ) ),
			'price'        => $product && method_exists( $product, 'get_price' ) ? (float) $product->get_price() : null,
		);
		if ( count( $lines ) >= 20 ) {
			break;
		}
	}
	return $lines;
}

/**
 * Sends checkout_contact when the details, the cart or the consent changed since the last one in this WC session.
 * $consent: true / false when the checkbox state is known, null when it is not (block checkout before ordering).
 */
function semantix_bt_send_checkout_contact( $email, $phone, $first_name, $consent ) {
	$opts = semantix_bt_get_options();
	if ( empty( $opts['enabled'] ) || empty( $opts['track_clicks'] ) || empty( $opts['api_base'] ) ) {
		return false;
	}
	$email = strtolower( trim( (string) $email ) );
	$email = filter_var( $email, FILTER_VALIDATE_EMAIL ) ? $email : '';
	$phone = preg_replace( '/[^\d+]/', '', (string) $phone );
	$phone = strlen( preg_replace( '/\D/', '', $phone ) ) >= 9 ? $phone : '';
	if ( ! $email && ! $phone ) {
		return false;
	}
	$lines = semantix_bt_cart_lines();
	if ( ! $lines ) {
		return false;
	}
	$attribution = semantix_bt_capture_attribution();
	$session     = $attribution['session'];
	if ( ! preg_match( '/^vis-[A-Za-z0-9-]{8,180}$/', $session ) ) {
		return false;
	}
	$state = wp_json_encode( array( $email, $phone, $lines, $consent ) );
	$hash  = substr( hash( 'sha256', $session . '|' . $state ), 0, 40 );
	$wc_session = function_exists( 'WC' ) && WC() && ! empty( WC()->session ) ? WC()->session : null;
	if ( $wc_session && $wc_session->get( 'semantix_bt_contact_hash' ) === $hash ) {
		return false;
	}
	$document = array(
		'event_type'   => 'checkout_contact',
		'event_id'     => 'contact-' . $hash,
		'session_id'   => $session,
		'customer'     => array( 'email' => $email, 'phone' => $phone, 'first_name' => substr( sanitize_text_field( (string) $first_name ), 0, 80 ) ),
		'products'     => $lines,
		'cart_value'   => array_sum( array_map( function ( $l ) { return (float) $l['price'] * $l['quantity']; }, $lines ) ),
		'currency'     => function_exists( 'get_woocommerce_currency' ) ? get_woocommerce_currency() : null,
		'source'       => 'woocommerce_checkout',
		'platform'     => 'woocommerce',
		'site_url'     => home_url( '/' ),
		'timestamp'    => gmdate( 'c' ),
	);
	if ( true === $consent ) {
		$document['marketing_consent'] = semantix_bt_consent_record( true );
	}
	$headers = array( 'Content-Type' => 'application/json' );
	if ( ! empty( $opts['api_key'] ) ) {
		$headers['X-API-Key'] = $opts['api_key'];
	}
	wp_remote_post(
		rtrim( $opts['api_base'], '/' ) . '/search-to-cart',
		array(
			'timeout'  => 2,
			'blocking' => false,
			'headers'  => $headers,
			'body'     => wp_json_encode( array( 'document' => $document ) ),
		)
	);
	if ( $wc_session ) {
		$wc_session->set( 'semantix_bt_contact_hash', $hash );
	}
	return true;
}

/** Classic checkout: WooCommerce posts the whole form on every field change (update_order_review). */
function semantix_bt_checkout_contact_classic( $post_data ) {
	$fields = array();
	parse_str( (string) $post_data, $fields );
	$consent = semantix_bt_consent_enabled() ? ! empty( $fields[ SEMANTIX_BT_CONSENT_FIELD ] ) : null;
	semantix_bt_send_checkout_contact( $fields['billing_email'] ?? '', $fields['billing_phone'] ?? '', $fields['billing_first_name'] ?? '', $consent );
}

/** Block checkout: the Store API updates the customer as the address form is filled. */
function semantix_bt_checkout_contact_block( $customer, $request = null ) {
	if ( ! is_object( $customer ) || ! method_exists( $customer, 'get_billing_email' ) ) {
		return;
	}
	semantix_bt_send_checkout_contact( $customer->get_billing_email(), $customer->get_billing_phone(), $customer->get_billing_first_name(), null );
}

/* ---- The cart link ---- */

/** "196125x1,501x2" → [[id, qty], …] (at most 10, quantities 1–48). woo_product_ prefixes are accepted. */
function semantix_bt_parse_cart_link( $value ) {
	$out = array();
	foreach ( explode( ',', (string) $value ) as $part ) {
		if ( preg_match( '/^(?:woo_product_)?(\d{1,12})x(\d{1,3})$/', trim( $part ), $m ) ) {
			$out[] = array( (int) $m[1], max( 1, min( 48, (int) $m[2] ) ) );
		}
		if ( count( $out ) >= 10 ) {
			break;
		}
	}
	return $out;
}

/** Puts back the lines missing from the cart (another device, an emptied cart), then opens the checkout. */
function semantix_bt_restore_cart_link() {
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- a link from our own message; it only adds to the cart.
	if ( empty( $_GET['smx_cart'] ) || is_admin() || wp_doing_ajax() || ! function_exists( 'WC' ) || ! WC() || empty( WC()->cart ) ) {
		return;
	}
	$opts = semantix_bt_get_options();
	if ( empty( $opts['enabled'] ) ) {
		return;
	}
	$lines = semantix_bt_parse_cart_link( sanitize_text_field( wp_unslash( $_GET['smx_cart'] ) ) );
	if ( WC()->session && ! WC()->session->has_session() ) {
		WC()->session->set_customer_session_cookie( true );
	}
	$have = array();
	foreach ( WC()->cart->get_cart() as $item ) {
		$have[ absint( ! empty( $item['variation_id'] ) ? $item['variation_id'] : $item['product_id'] ) ] = true;
	}
	foreach ( $lines as $line ) {
		list( $id, $qty ) = $line;
		if ( isset( $have[ $id ] ) ) {
			continue;
		}
		$product = wc_get_product( $id );
		if ( ! $product || ! $product->is_purchasable() || ! $product->is_in_stock() ) {
			continue;
		}
		try {
			if ( $product->is_type( 'variation' ) ) {
				WC()->cart->add_to_cart( $product->get_parent_id(), $qty, $id, $product->get_variation_attributes() );
			} else {
				WC()->cart->add_to_cart( $id, $qty );
			}
		} catch ( Exception $e ) {
			// A line that cannot be added is left out; the rest still goes to the checkout.
		}
	}
	wc_clear_notices();
	$keep = array();
	foreach ( array( 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'smx_m' ) as $key ) {
		if ( isset( $_GET[ $key ] ) ) {
			$keep[ $key ] = sanitize_text_field( wp_unslash( $_GET[ $key ] ) );
		}
	}
	$target = WC()->cart->is_empty() ? home_url( '/' ) : wc_get_checkout_url();
	wp_safe_redirect( add_query_arg( $keep, $target ) );
	exit;
}
