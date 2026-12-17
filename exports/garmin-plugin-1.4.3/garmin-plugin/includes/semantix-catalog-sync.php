<?php
/**
 * Catalog-change webhook: triggers the Garmin sync service when products change.
 *
 * The sync service (github.com/GalPaz22/garmin-sync) re-reads the whole catalog
 * on POST {url} and answers 409 while a run is already in progress. So instead
 * of calling it once per product save (a bulk edit or a CSV import would fire
 * hundreds of calls, and every one after the first would be refused), changes
 * are debounced into a single call: each change pushes one scheduled call a
 * little further out, capped so a long editing session still syncs.
 *
 * A 409 means a run was already going when the call arrived, and that run may
 * have read the catalog before the latest change. The call is retried until the
 * service accepts one, so the last change is never left out.
 *
 * WooCommerce's own webhooks (Settings › Advanced › Webhooks) would fire per
 * product, and WooCommerce disables a webhook after 5 non-2xx deliveries in a
 * row, which a run in progress (409) produces quickly. Hence this instead.
 *
 * @package Semantix_Garmin
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'SEMANTIX_GP_SYNC_HOOK', 'semantix_gp_catalog_sync' );
define( 'SEMANTIX_GP_SYNC_STATE', 'semantix_gp_sync_state' );

function semantix_gp_sync_defaults() {
	return array(
		'enabled' => 1,
		'url'     => 'https://garmin-sync-75yx.onrender.com/api/garmin/sync',
		'token'   => '',
		'delay'   => 2, // minutes of quiet after the last change before calling
	);
}

// Longest a burst of changes can postpone the call, and retry spacing.
const SEMANTIX_GP_SYNC_MAX_WAIT    = 15 * MINUTE_IN_SECONDS;
const SEMANTIX_GP_SYNC_BUSY_RETRY  = 10 * MINUTE_IN_SECONDS;
const SEMANTIX_GP_SYNC_MAX_RETRIES = 12;

function semantix_gp_sync_options() {
	$stored = get_option( 'semantix_gp_sync', array() );
	return wp_parse_args( is_array( $stored ) ? $stored : array(), semantix_gp_sync_defaults() );
}

function semantix_gp_sync_state() {
	$state = get_option( SEMANTIX_GP_SYNC_STATE, array() );
	return is_array( $state ) ? $state : array();
}

function semantix_gp_sync_save_state( $state ) {
	update_option( SEMANTIX_GP_SYNC_STATE, $state, false );
}

/* -------------------------------------------------------------------------
 * What counts as a catalog change.
 * ---------------------------------------------------------------------- */

add_action( 'woocommerce_new_product', 'semantix_gp_sync_on_change' );
add_action( 'woocommerce_update_product', 'semantix_gp_sync_on_change' );
add_action( 'woocommerce_new_product_variation', 'semantix_gp_sync_on_change' );
add_action( 'woocommerce_update_product_variation', 'semantix_gp_sync_on_change' );
add_action( 'woocommerce_delete_product', 'semantix_gp_sync_on_change' );
add_action( 'woocommerce_delete_product_variation', 'semantix_gp_sync_on_change' );
add_action( 'woocommerce_trash_product', 'semantix_gp_sync_on_change' );
// Stock only when it flips in/out of stock (search hides out-of-stock items);
// a plain quantity change on every order would sync far too often.
add_action( 'woocommerce_product_set_stock_status', 'semantix_gp_sync_on_change' );
add_action( 'woocommerce_variation_set_stock_status', 'semantix_gp_sync_on_change' );
add_action( 'untrashed_post', 'semantix_gp_sync_on_untrash' );

function semantix_gp_sync_on_untrash( $post_id ) {
	if ( in_array( get_post_type( $post_id ), array( 'product', 'product_variation' ), true ) ) {
		semantix_gp_sync_on_change( $post_id );
	}
}

/**
 * Schedule (or push back) the single sync call.
 */
function semantix_gp_sync_on_change( $product_id = 0 ) {
	$opts = semantix_gp_sync_options();
	if ( empty( $opts['enabled'] ) || empty( $opts['url'] ) ) {
		return;
	}

	$now   = time();
	$state = semantix_gp_sync_state();
	if ( empty( $state['pending_since'] ) ) {
		$state['pending_since'] = $now;
	}
	$state['pending_changes'] = (int) ( $state['pending_changes'] ?? 0 ) + 1;
	$state['retries']         = 0;
	semantix_gp_sync_save_state( $state );

	$delay  = max( 1, (int) $opts['delay'] ) * MINUTE_IN_SECONDS;
	$run_at = min( $now + $delay, (int) $state['pending_since'] + SEMANTIX_GP_SYNC_MAX_WAIT );
	semantix_gp_sync_schedule( max( $run_at, $now + 5 ) );
}

function semantix_gp_sync_schedule( $timestamp ) {
	wp_clear_scheduled_hook( SEMANTIX_GP_SYNC_HOOK );
	wp_schedule_single_event( $timestamp, SEMANTIX_GP_SYNC_HOOK );
}

/* -------------------------------------------------------------------------
 * The call.
 * ---------------------------------------------------------------------- */

add_action( SEMANTIX_GP_SYNC_HOOK, 'semantix_gp_sync_run' );

/**
 * POST to the sync service. Returns array( code, message ) for the admin page.
 */
function semantix_gp_sync_request( $triggered_by ) {
	$opts    = semantix_gp_sync_options();
	$headers = array(
		'Content-Type'   => 'application/json',
		'X-Triggered-By' => $triggered_by,
	);
	if ( ! empty( $opts['token'] ) ) {
		$headers['X-Sync-Token'] = $opts['token'];
	}
	$response = wp_remote_post(
		$opts['url'],
		array(
			'timeout' => 20,
			'headers' => $headers,
			'body'    => wp_json_encode( array( 'source' => 'woocommerce', 'site_url' => home_url( '/' ) ) ),
		)
	);
	if ( is_wp_error( $response ) ) {
		return array( 0, $response->get_error_message() );
	}
	$code = (int) wp_remote_retrieve_response_code( $response );
	$body = json_decode( wp_remote_retrieve_body( $response ), true );
	$msg  = is_array( $body ) ? (string) ( $body['message'] ?? $body['error'] ?? '' ) : '';
	return array( $code, $msg );
}

function semantix_gp_sync_run() {
	$opts  = semantix_gp_sync_options();
	$state = semantix_gp_sync_state();
	if ( empty( $opts['enabled'] ) || empty( $opts['url'] ) ) {
		return;
	}

	list( $code, $msg ) = semantix_gp_sync_request( 'woocommerce-catalog-change' );

	$state['last_attempt'] = time();
	$state['last_code']    = $code;
	$state['last_message'] = $msg;

	if ( $code >= 200 && $code < 300 ) {
		$state['last_success']    = time();
		$state['last_changes']    = (int) ( $state['pending_changes'] ?? 0 );
		$state['pending_since']   = 0;
		$state['pending_changes'] = 0;
		$state['retries']         = 0;
		semantix_gp_sync_save_state( $state );
		return;
	}

	// 409: a run is in progress and may predate the change; anything else is a
	// failure worth a few more tries. Either way the change stays pending.
	$state['retries'] = (int) ( $state['retries'] ?? 0 ) + 1;
	if ( $state['retries'] <= SEMANTIX_GP_SYNC_MAX_RETRIES ) {
		$wait = 409 === $code ? SEMANTIX_GP_SYNC_BUSY_RETRY : min( 60, 5 * $state['retries'] ) * MINUTE_IN_SECONDS;
		semantix_gp_sync_schedule( time() + $wait );
	} elseif ( defined( 'WP_DEBUG' ) && WP_DEBUG ) {
		error_log( sprintf( '[Semantix Garmin] catalog sync gave up after %d tries: HTTP %d %s', $state['retries'] - 1, $code, $msg ) );
	}
	semantix_gp_sync_save_state( $state );
}

/* -------------------------------------------------------------------------
 * Admin: settings rows (rendered inside the main settings form) + "sync now".
 * ---------------------------------------------------------------------- */

add_action( 'admin_init', 'semantix_gp_sync_register_settings' );
function semantix_gp_sync_register_settings() {
	register_setting( 'semantix_gp_group', 'semantix_gp_sync', 'semantix_gp_sync_sanitize' );
}

function semantix_gp_sync_sanitize( $input ) {
	$defaults = semantix_gp_sync_defaults();
	$input    = is_array( $input ) ? $input : array();
	return array(
		'enabled' => empty( $input['enabled'] ) ? 0 : 1,
		'url'     => esc_url_raw( trim( $input['url'] ?? $defaults['url'] ) ),
		'token'   => sanitize_text_field( $input['token'] ?? '' ),
		'delay'   => max( 1, min( 60, (int) ( $input['delay'] ?? $defaults['delay'] ) ) ),
	);
}

add_action( 'admin_post_semantix_gp_sync_now', 'semantix_gp_sync_now' );
function semantix_gp_sync_now() {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( esc_html__( 'Not allowed.', 'semantix-garmin' ) );
	}
	check_admin_referer( 'semantix_gp_sync_now' );
	list( $code, $msg ) = semantix_gp_sync_request( 'woocommerce-admin' );
	$state                 = semantix_gp_sync_state();
	$state['last_attempt'] = time();
	$state['last_code']    = $code;
	$state['last_message'] = $msg;
	if ( $code >= 200 && $code < 300 ) {
		$state['last_success'] = time();
	}
	semantix_gp_sync_save_state( $state );
	wp_safe_redirect( admin_url( 'options-general.php?page=semantix-garmin#semantix-gp-sync' ) );
	exit;
}

add_action( 'semantix_gp_settings_after', 'semantix_gp_sync_settings_rows' );
function semantix_gp_sync_settings_rows() {
	$o     = semantix_gp_sync_options();
	$state = semantix_gp_sync_state();
	$next  = wp_next_scheduled( SEMANTIX_GP_SYNC_HOOK );
	$fmt   = function ( $ts ) {
		return $ts ? esc_html( wp_date( 'd/m/Y H:i:s', (int) $ts ) ) : '—';
	};
	?>
	<hr>
	<h2 id="semantix-gp-sync"><?php esc_html_e( 'Catalog sync webhook', 'semantix-garmin' ); ?></h2>
	<p><?php esc_html_e( 'When products are added, edited, deleted or go in/out of stock, calls the Garmin sync service once, after the edits settle.', 'semantix-garmin' ); ?></p>
	<table class="form-table" role="presentation">
		<tr>
			<th scope="row"><?php esc_html_e( 'Enabled', 'semantix-garmin' ); ?></th>
			<td><label><input type="checkbox" name="semantix_gp_sync[enabled]" value="1" <?php checked( $o['enabled'], 1 ); ?>> <?php esc_html_e( 'Trigger the sync on catalog changes', 'semantix-garmin' ); ?></label></td>
		</tr>
		<tr>
			<th scope="row"><label for="sgp_sync_url"><?php esc_html_e( 'Sync URL', 'semantix-garmin' ); ?></label></th>
			<td><input type="text" id="sgp_sync_url" class="large-text code" name="semantix_gp_sync[url]" value="<?php echo esc_attr( $o['url'] ); ?>"></td>
		</tr>
		<tr>
			<th scope="row"><label for="sgp_sync_token"><?php esc_html_e( 'Sync token', 'semantix-garmin' ); ?></label></th>
			<td>
				<input type="text" id="sgp_sync_token" class="regular-text" name="semantix_gp_sync[token]" value="<?php echo esc_attr( $o['token'] ); ?>" autocomplete="off">
				<p class="description"><?php esc_html_e( 'The service\'s SYNC_TOKEN, sent as the x-sync-token header. Leave empty if the service has none.', 'semantix-garmin' ); ?></p>
			</td>
		</tr>
		<tr>
			<th scope="row"><label for="sgp_sync_delay"><?php esc_html_e( 'Wait after last change', 'semantix-garmin' ); ?></label></th>
			<td>
				<input type="number" id="sgp_sync_delay" min="1" max="60" name="semantix_gp_sync[delay]" value="<?php echo esc_attr( $o['delay'] ); ?>" class="small-text"> <?php esc_html_e( 'minutes', 'semantix-garmin' ); ?>
				<p class="description"><?php esc_html_e( 'Edits within this window are combined into one sync; a long editing session still syncs within 15 minutes.', 'semantix-garmin' ); ?></p>
			</td>
		</tr>
		<tr>
			<th scope="row"><?php esc_html_e( 'Status', 'semantix-garmin' ); ?></th>
			<td>
				<?php esc_html_e( 'Next call:', 'semantix-garmin' ); ?> <?php echo $fmt( $next ); ?>
				<?php if ( ! empty( $state['pending_changes'] ) ) : ?>
					(<?php echo esc_html( sprintf( __( '%d changes pending', 'semantix-garmin' ), (int) $state['pending_changes'] ) ); ?>)
				<?php endif; ?><br>
				<?php esc_html_e( 'Last accepted:', 'semantix-garmin' ); ?> <?php echo $fmt( $state['last_success'] ?? 0 ); ?><br>
				<?php esc_html_e( 'Last attempt:', 'semantix-garmin' ); ?> <?php echo $fmt( $state['last_attempt'] ?? 0 ); ?>
				<?php if ( isset( $state['last_code'] ) ) : ?>
					— HTTP <?php echo esc_html( (string) $state['last_code'] ); ?> <?php echo esc_html( $state['last_message'] ?? '' ); ?>
				<?php endif; ?>
				<p><a class="button" href="<?php echo esc_url( wp_nonce_url( admin_url( 'admin-post.php?action=semantix_gp_sync_now' ), 'semantix_gp_sync_now' ) ); ?>"><?php esc_html_e( 'Sync now', 'semantix-garmin' ); ?></a></p>
			</td>
		</tr>
	</table>
	<?php
}

/* No orphaned call left in WP-Cron once the plugin is off. */
register_deactivation_hook( SEMANTIX_GP_FILE, 'semantix_gp_sync_deactivate' );
function semantix_gp_sync_deactivate() {
	wp_clear_scheduled_hook( SEMANTIX_GP_SYNC_HOOK );
}
