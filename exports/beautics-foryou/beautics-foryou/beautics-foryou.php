<?php
/**
 * Plugin Name: Beautics — For You Sales
 * Description: Personalised sale popup for beautics-shop.co.il. A card slides in shortly after the visitor lands, with a drawer of sales picked from what they searched, viewed and carted (promotion engine).
 * Version:     0.1.0
 * Author:      Semantix
 * License:     GPL-2.0+
 * Text Domain: beautics-foryou
 *
 * Standalone: it does not need the Semantix search plugin. If that plugin is active and no key is entered here,
 * its API key is reused (same key, same visitor id), so searches and carts shape the picks.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'BFY_VERSION', '0.1.0' );
define( 'BFY_URL', plugin_dir_url( __FILE__ ) );
define( 'BFY_OPTION', 'beautics_foryou_options' );

function bfy_defaults() {
	return array(
		'enabled' => 1,
		'server'  => 'https://promotion-engine-nnsk.onrender.com',
		'key'     => '',      // blank: reuse the Semantix Beautics plugin's API key when present.
		'delay'   => 2500,
	);
}

function bfy_options() {
	$stored = get_option( BFY_OPTION, array() );
	return wp_parse_args( is_array( $stored ) ? $stored : array(), bfy_defaults() );
}

function bfy_key( $opts ) {
	if ( '' !== trim( (string) $opts['key'] ) ) {
		return trim( $opts['key'] );
	}
	$semantix = get_option( 'semantix_bt_options', array() );
	return is_array( $semantix ) && ! empty( $semantix['api_key'] ) ? (string) $semantix['api_key'] : '';
}

add_action( 'wp_enqueue_scripts', 'bfy_enqueue' );
function bfy_enqueue() {
	$opts = bfy_options();
	$key  = bfy_key( $opts );
	if ( empty( $opts['enabled'] ) || empty( $opts['server'] ) || '' === $key ) {
		return;
	}
	// Not on the buying flow, where a popup only distracts.
	if (
		( function_exists( 'is_cart' ) && is_cart() ) ||
		( function_exists( 'is_checkout' ) && is_checkout() ) ||
		( function_exists( 'is_account_page' ) && is_account_page() )
	) {
		return;
	}

	wp_enqueue_style( 'beautics-foryou', BFY_URL . 'assets/foryou.css', array(), BFY_VERSION );
	wp_enqueue_script( 'beautics-foryou', BFY_URL . 'assets/foryou.js', array(), BFY_VERSION, true );
	wp_localize_script(
		'beautics-foryou',
		'SemantixForYou',
		array(
			'server' => rtrim( $opts['server'], '/' ),
			'apiKey' => $key,
			'delay'  => max( 0, (int) $opts['delay'] ),
		)
	);
}

/* ---- Settings ---- */

add_action( 'admin_menu', function () {
	add_options_page( 'Beautics For You', 'Beautics For You', 'manage_options', 'beautics-foryou', 'bfy_settings_page' );
} );

add_action( 'admin_init', function () {
	register_setting( 'beautics_foryou', BFY_OPTION, array( 'sanitize_callback' => 'bfy_sanitize' ) );
} );

function bfy_sanitize( $in ) {
	$d = bfy_defaults();
	return array(
		'enabled' => empty( $in['enabled'] ) ? 0 : 1,
		'server'  => esc_url_raw( trim( $in['server'] ?? $d['server'] ) ),
		'key'     => sanitize_text_field( $in['key'] ?? '' ),
		'delay'   => max( 0, (int) ( $in['delay'] ?? $d['delay'] ) ),
	);
}

function bfy_settings_page() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	$o = bfy_options();
	?>
	<div class="wrap">
		<h1>Beautics — For You Sales</h1>
		<form method="post" action="options.php">
			<?php settings_fields( 'beautics_foryou' ); ?>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row">Enabled</th>
					<td><label><input type="checkbox" name="<?php echo esc_attr( BFY_OPTION ); ?>[enabled]" value="1" <?php checked( $o['enabled'], 1 ); ?>> Show personalised sales when visitors land on the site</label></td>
				</tr>
				<tr>
					<th scope="row"><label for="bfy_server">Promotion engine URL</label></th>
					<td><input type="text" id="bfy_server" class="regular-text" name="<?php echo esc_attr( BFY_OPTION ); ?>[server]" value="<?php echo esc_attr( $o['server'] ); ?>"></td>
				</tr>
				<tr>
					<th scope="row"><label for="bfy_key">API key</label></th>
					<td>
						<input type="text" id="bfy_key" class="regular-text" name="<?php echo esc_attr( BFY_OPTION ); ?>[key]" value="<?php echo esc_attr( $o['key'] ); ?>">
						<p class="description">Sent as X-API-Key. Leave blank to reuse the Semantix Beautics plugin's key.<?php echo '' === bfy_key( $o ) ? ' <strong>No key found — the popup is off.</strong>' : ''; ?></p>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="bfy_delay">Delay (ms)</label></th>
					<td><input type="number" id="bfy_delay" class="small-text" min="0" step="100" name="<?php echo esc_attr( BFY_OPTION ); ?>[delay]" value="<?php echo esc_attr( $o['delay'] ); ?>"></td>
				</tr>
			</table>
			<?php submit_button(); ?>
		</form>
	</div>
	<?php
}
