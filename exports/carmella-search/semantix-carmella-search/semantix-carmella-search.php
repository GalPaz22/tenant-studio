<?php
/**
 * Plugin Name: Semantix Search for Carmella
 * Description: Lets the site's own search endpoint (ajax.php?search=) take its product ids and order from Semantix. The site keeps building and rendering its own products; when Semantix is off, slow or empty, the site's search answers as before.
 * Version: 1.0.0
 * Author: Semantix
 * Requires PHP: 7.4
 *
 * Integration (one place, in the search handler of ajax.php):
 *
 *   $ids = apply_filters( 'semantix_search_ids', null, $phrase, 'results' );
 *   if ( is_array( $ids ) ) { build "suggestions" from $ids, in this order } else { existing search }
 *
 * The filter returns null whenever the existing search should answer, so the line is safe with the plugin
 * switched off or removed.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

const SEMANTIX_CS_OPTION     = 'semantix_cs_settings';
const SEMANTIX_CS_COOKIE     = 'semantix_vid';
const SEMANTIX_CS_TEST       = 'semantix_takeover';
const SEMANTIX_CS_CONFIG_TTL = 300;

function semantix_cs_defaults() {
	return array(
		'enabled'          => 0,
		'api_base'         => 'https://api.semantix-ai.com',
		'api_key'          => '',
		'results_endpoint' => '/search',
		'results_timeout'  => 2.5,
		// Type-ahead: empty endpoint = the site's own search answers while the shopper types.
		'suggest_endpoint' => '',
		'suggest_timeout'  => 0.8,
		'min_length'       => 2,
		'max_results'      => 60,
		'cache_seconds'    => 300,
	);
}

function semantix_cs_settings() {
	$saved = get_option( SEMANTIX_CS_OPTION, array() );
	return array_merge( semantix_cs_defaults(), is_array( $saved ) ? $saved : array() );
}

/** Why the last search was or was not answered by Semantix; also sent as the X-Semantix-Search response header. */
function semantix_cs_outcome( $value = null ) {
	static $outcome = 'not-called';
	if ( null !== $value ) {
		$outcome = $value;
		if ( ! headers_sent() ) {
			header( 'X-Semantix-Search: ' . $value );
		}
	}
	return $outcome;
}

/** A stable anonymous id per browser, used only to keep a visitor in the same group. */
function semantix_cs_visitor_id() {
	static $id = null;
	if ( null !== $id ) {
		return $id;
	}
	$cookie = isset( $_COOKIE[ SEMANTIX_CS_COOKIE ] ) ? (string) wp_unslash( $_COOKIE[ SEMANTIX_CS_COOKIE ] ) : '';
	if ( preg_match( '/^[a-f0-9]{32}$/', $cookie ) ) {
		$id = $cookie;
		return $id;
	}
	$id = md5( wp_generate_uuid4() );
	if ( ! headers_sent() ) {
		setcookie( SEMANTIX_CS_COOKIE, $id, time() + YEAR_IN_SECONDS, '/', '', is_ssl(), false );
	}
	return $id;
}

function semantix_cs_request( $path, $body, $timeout ) {
	$o = semantix_cs_settings();
	$response = wp_remote_post(
		untrailingslashit( $o['api_base'] ) . '/' . ltrim( $path, '/' ),
		array(
			'timeout' => max( 0.2, (float) $timeout ),
			'headers' => array(
				'Content-Type' => 'application/json',
				'X-API-Key'    => $o['api_key'],
			),
			'body'    => wp_json_encode( $body ),
		)
	);
	if ( is_wp_error( $response ) ) {
		return new WP_Error( 'semantix_unreachable', $response->get_error_message() );
	}
	$code = (int) wp_remote_retrieve_response_code( $response );
	if ( 200 !== $code ) {
		return new WP_Error( 'semantix_http', 'HTTP ' . $code );
	}
	$data = json_decode( wp_remote_retrieve_body( $response ), true );
	return is_array( $data ) ? $data : new WP_Error( 'semantix_body', 'invalid JSON' );
}

/**
 * Percentage of visitors who get Semantix, set from the Semantix server (siteConfig.abTests.semantix_takeover).
 * No test on the server = 100. The answer is kept for five minutes; when the server cannot be reached the last
 * known value is used, and 100 when there is none.
 */
function semantix_cs_rollout_percent() {
	$cached = get_transient( 'semantix_cs_rollout' );
	if ( is_array( $cached ) && isset( $cached['percent'] ) ) {
		return (int) $cached['percent'];
	}
	$percent = get_option( 'semantix_cs_rollout_last', 100 );
	$config  = semantix_cs_request( '/site-config', new stdClass(), 2 );
	if ( ! is_wp_error( $config ) ) {
		$percent = 100;
		$test    = isset( $config['abTests'][ SEMANTIX_CS_TEST ] ) ? $config['abTests'][ SEMANTIX_CS_TEST ] : null;
		if ( is_array( $test ) && ( ! isset( $test['enabled'] ) || false !== $test['enabled'] ) && ! empty( $test['variants'] ) && is_array( $test['variants'] ) ) {
			$total = 0;
			$mine  = 0;
			foreach ( $test['variants'] as $variant ) {
				$weight = isset( $variant['weight'] ) ? max( 0, (float) $variant['weight'] ) : 0;
				$total += $weight;
				if ( isset( $variant['id'] ) && 'semantix' === $variant['id'] ) {
					$mine = $weight;
				}
			}
			$percent = $total > 0 ? (int) round( 100 * $mine / $total ) : 100;
		}
		update_option( 'semantix_cs_rollout_last', $percent, false );
	}
	set_transient( 'semantix_cs_rollout', array( 'percent' => (int) $percent ), SEMANTIX_CS_CONFIG_TTL );
	return (int) $percent;
}

/** "semantix" or "native" for this visitor. Raising the percentage only moves visitors into Semantix. */
function semantix_cs_group() {
	$percent = semantix_cs_rollout_percent();
	if ( $percent >= 100 ) {
		return 'semantix';
	}
	if ( $percent <= 0 ) {
		return 'native';
	}
	$bucket = hexdec( substr( md5( SEMANTIX_CS_TEST . ':' . semantix_cs_visitor_id() ), 0, 6 ) ) % 100;
	return $bucket < $percent ? 'semantix' : 'native';
}

/**
 * Product ids for a search phrase, in Semantix order, or null when the site's own search should answer.
 *
 * @param string $phrase The shopper's text.
 * @param string $mode   'results' for the results page, 'suggest' for the type-ahead list.
 * @return int[]|null
 */
function semantix_search_ids( $phrase, $mode = 'results' ) {
	$o      = semantix_cs_settings();
	$phrase = trim( (string) $phrase );
	$mode   = 'suggest' === $mode ? 'suggest' : 'results';
	if ( empty( $o['enabled'] ) || '' === $o['api_key'] ) {
		semantix_cs_outcome( 'native:off' );
		return null;
	}
	$length = function_exists( 'mb_strlen' ) ? mb_strlen( $phrase ) : strlen( $phrase );
	if ( $length < (int) $o['min_length'] || $length > 200 ) {
		semantix_cs_outcome( 'native:length' );
		return null;
	}
	$endpoint = $o[ $mode . '_endpoint' ];
	if ( '' === $endpoint ) {
		semantix_cs_outcome( 'native:' . $mode . '-not-configured' );
		return null;
	}
	if ( 'native' === semantix_cs_group() ) {
		semantix_cs_outcome( 'native:group' );
		return null;
	}
	$key    = 'semantix_cs_q_' . md5( $mode . '|' . $phrase );
	$cached = get_transient( $key );
	if ( is_array( $cached ) ) {
		semantix_cs_outcome( 'semantix:cached' );
		return $cached;
	}
	$data = semantix_cs_request( $endpoint, array( 'query' => $phrase ), $o[ $mode . '_timeout' ] );
	if ( is_wp_error( $data ) ) {
		semantix_cs_outcome( 'native:' . $data->get_error_code() );
		return null;
	}
	$ids = array();
	foreach ( isset( $data['products'] ) && is_array( $data['products'] ) ? $data['products'] : array() as $product ) {
		$id = isset( $product['id'] ) ? absint( $product['id'] ) : 0;
		if ( $id && ! in_array( $id, $ids, true ) ) {
			$ids[] = $id;
		}
	}
	$ids = array_slice( $ids, 0, max( 1, (int) $o['max_results'] ) );
	if ( ! $ids ) {
		// Nothing from Semantix: the site's search gets its chance instead of an empty page.
		semantix_cs_outcome( 'native:empty' );
		return null;
	}
	if ( (int) $o['cache_seconds'] > 0 ) {
		set_transient( $key, $ids, (int) $o['cache_seconds'] );
	}
	semantix_cs_outcome( 'semantix' );
	return $ids;
}

add_filter( 'semantix_search_ids', 'semantix_cs_filter', 10, 3 );
function semantix_cs_filter( $ids, $phrase = '', $mode = 'results' ) {
	if ( is_array( $ids ) ) {
		return $ids;
	}
	return semantix_search_ids( $phrase, $mode );
}

// ---------- settings ----------
add_action( 'admin_menu', 'semantix_cs_menu' );
function semantix_cs_menu() {
	add_options_page( 'Semantix Search', 'Semantix Search', 'manage_options', 'semantix-carmella-search', 'semantix_cs_page' );
}

add_action( 'admin_init', 'semantix_cs_register' );
function semantix_cs_register() {
	register_setting( 'semantix_cs', SEMANTIX_CS_OPTION, array( 'sanitize_callback' => 'semantix_cs_sanitize' ) );
}

function semantix_cs_sanitize( $input ) {
	$d     = semantix_cs_defaults();
	$input = is_array( $input ) ? $input : array();
	$path  = function ( $v ) {
		$v = trim( sanitize_text_field( (string) $v ) );
		return '' === $v ? '' : '/' . ltrim( $v, '/' );
	};
	$base = esc_url_raw( trim( (string) ( $input['api_base'] ?? $d['api_base'] ) ), array( 'https' ) );
	delete_transient( 'semantix_cs_rollout' );
	return array(
		'enabled'          => empty( $input['enabled'] ) ? 0 : 1,
		'api_base'         => $base ? untrailingslashit( $base ) : $d['api_base'],
		'api_key'          => sanitize_text_field( (string) ( $input['api_key'] ?? '' ) ),
		'results_endpoint' => $path( $input['results_endpoint'] ?? $d['results_endpoint'] ) ?: $d['results_endpoint'],
		'results_timeout'  => min( 10, max( 0.5, (float) ( $input['results_timeout'] ?? $d['results_timeout'] ) ) ),
		'suggest_endpoint' => $path( $input['suggest_endpoint'] ?? '' ),
		'suggest_timeout'  => min( 5, max( 0.2, (float) ( $input['suggest_timeout'] ?? $d['suggest_timeout'] ) ) ),
		'min_length'       => min( 10, max( 1, (int) ( $input['min_length'] ?? $d['min_length'] ) ) ),
		'max_results'      => min( 200, max( 1, (int) ( $input['max_results'] ?? $d['max_results'] ) ) ),
		'cache_seconds'    => min( 3600, max( 0, (int) ( $input['cache_seconds'] ?? $d['cache_seconds'] ) ) ),
	);
}

function semantix_cs_page() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	$o    = semantix_cs_settings();
	$name = SEMANTIX_CS_OPTION;
	$test = null;
	if ( isset( $_POST['semantix_cs_test'] ) && check_admin_referer( 'semantix_cs_test' ) ) {
		$phrase  = sanitize_text_field( wp_unslash( (string) $_POST['semantix_cs_test'] ) );
		$started = microtime( true );
		$data    = semantix_cs_request( $o['results_endpoint'], array( 'query' => $phrase ), $o['results_timeout'] );
		$test    = array(
			'phrase' => $phrase,
			'ms'     => (int) round( 1000 * ( microtime( true ) - $started ) ),
			'error'  => is_wp_error( $data ) ? $data->get_error_message() : '',
			'rows'   => is_wp_error( $data ) || empty( $data['products'] ) ? array() : array_slice( $data['products'], 0, 12 ),
		);
	}
	$fields = array(
		'api_base'         => array( 'API base', 'url' ),
		'api_key'          => array( 'Site key (sent as X-API-Key)', 'password' ),
		'results_endpoint' => array( 'Results endpoint', 'text' ),
		'results_timeout'  => array( 'Results timeout (seconds)', 'number' ),
		'suggest_endpoint' => array( 'Type-ahead endpoint (empty = site search)', 'text' ),
		'suggest_timeout'  => array( 'Type-ahead timeout (seconds)', 'number' ),
		'min_length'       => array( 'Minimum phrase length', 'number' ),
		'max_results'      => array( 'Maximum products', 'number' ),
		'cache_seconds'    => array( 'Cache per phrase (seconds, 0 = off)', 'number' ),
	);
	?>
	<div class="wrap">
		<h1>Semantix Search</h1>
		<p>Visitors on Semantix right now: <strong><?php echo esc_html( $o['enabled'] && $o['api_key'] ? semantix_cs_rollout_percent() . '%' : 'off' ); ?></strong> (the percentage is set on the Semantix server).</p>
		<form method="post" action="options.php">
			<?php settings_fields( 'semantix_cs' ); ?>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row">Enabled</th>
					<td><label><input type="checkbox" name="<?php echo esc_attr( $name ); ?>[enabled]" value="1" <?php checked( 1, (int) $o['enabled'] ); ?>> Answer searches from Semantix</label></td>
				</tr>
				<?php foreach ( $fields as $key => $field ) : ?>
				<tr>
					<th scope="row"><label for="semantix-cs-<?php echo esc_attr( $key ); ?>"><?php echo esc_html( $field[0] ); ?></label></th>
					<td><input class="regular-text" id="semantix-cs-<?php echo esc_attr( $key ); ?>" type="<?php echo esc_attr( $field[1] ); ?>" <?php echo 'number' === $field[1] ? 'step="any"' : ''; ?> name="<?php echo esc_attr( $name ); ?>[<?php echo esc_attr( $key ); ?>]" value="<?php echo esc_attr( (string) $o[ $key ] ); ?>" autocomplete="off"></td>
				</tr>
				<?php endforeach; ?>
			</table>
			<?php submit_button(); ?>
		</form>
		<h2>Test a phrase</h2>
		<form method="post">
			<?php wp_nonce_field( 'semantix_cs_test' ); ?>
			<input class="regular-text" type="text" name="semantix_cs_test" value="<?php echo esc_attr( $test ? $test['phrase'] : '' ); ?>">
			<?php submit_button( 'Search', 'secondary', 'submit', false ); ?>
		</form>
		<?php if ( $test ) : ?>
			<p><?php echo esc_html( $test['error'] ? 'Failed: ' . $test['error'] : count( $test['rows'] ) . ' products shown' ); ?> · <?php echo esc_html( (string) $test['ms'] ); ?> ms</p>
			<ol>
				<?php foreach ( $test['rows'] as $row ) : ?>
					<?php $id = isset( $row['id'] ) ? absint( $row['id'] ) : 0; ?>
					<li><?php echo esc_html( $id . ' · ' . ( isset( $row['name'] ) ? (string) $row['name'] : '' ) . ( $id && 'product' === get_post_type( $id ) ? '' : ' · not a product on this site' ) ); ?></li>
				<?php endforeach; ?>
			</ol>
		<?php endif; ?>
	</div>
	<?php
}
