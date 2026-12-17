<?php
/** Persistent, first-party concierge conversation logging. */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

const SEMANTIX_BT_CONVERSATION_DB_VERSION = '1';

function semantix_bt_conversation_table() {
	global $wpdb;
	return $wpdb->prefix . 'semantix_conversations';
}

function semantix_bt_install_conversation_log() {
	global $wpdb;
	require_once ABSPATH . 'wp-admin/includes/upgrade.php';
	$table   = semantix_bt_conversation_table();
	$charset = $wpdb->get_charset_collate();
	$sql = "CREATE TABLE {$table} (
		id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
		conversation_id varchar(191) NOT NULL,
		session_id varchar(191) NOT NULL,
		role varchar(20) NOT NULL,
		message longtext NOT NULL,
		metadata longtext NULL,
		created_at datetime NOT NULL,
		PRIMARY KEY  (id),
		KEY conversation_id (conversation_id),
		KEY session_id (session_id),
		KEY created_at (created_at)
	) {$charset};";
	dbDelta( $sql );
	update_option( 'semantix_bt_conversation_db_version', SEMANTIX_BT_CONVERSATION_DB_VERSION, false );
}

add_action( 'plugins_loaded', 'semantix_bt_maybe_install_conversation_log' );
function semantix_bt_maybe_install_conversation_log() {
	if ( SEMANTIX_BT_CONVERSATION_DB_VERSION !== get_option( 'semantix_bt_conversation_db_version' ) ) {
		semantix_bt_install_conversation_log();
	}
}

add_action( 'rest_api_init', 'semantix_bt_register_conversation_route' );
function semantix_bt_register_conversation_route() {
	register_rest_route(
		'semantix-beautics/v1',
		'/conversation',
		array(
			'methods'             => WP_REST_Server::CREATABLE,
			'callback'            => 'semantix_bt_rest_log_conversation',
			'permission_callback' => '__return_true',
		)
	);
}

function semantix_bt_rest_log_conversation( WP_REST_Request $request ) {
	global $wpdb;
	$session_id = sanitize_text_field( (string) $request->get_param( 'session_id' ) );
	$conversation_id = sanitize_text_field( (string) $request->get_param( 'conversation_id' ) );
	$role = sanitize_key( (string) $request->get_param( 'role' ) );
	$message = sanitize_textarea_field( (string) $request->get_param( 'message' ) );

	if ( ! preg_match( '/^vis-[A-Za-z0-9-]{8,180}$/', $session_id ) ) {
		return new WP_Error( 'invalid_session', __( 'A vis session id is required.', 'semantix-beautics' ), array( 'status' => 400 ) );
	}
	if ( '' === $conversation_id || ! in_array( $role, array( 'user', 'assistant', 'system' ), true ) || '' === $message ) {
		return new WP_Error( 'invalid_turn', __( 'Conversation, role and message are required.', 'semantix-beautics' ), array( 'status' => 400 ) );
	}

	$metadata = $request->get_param( 'metadata' );
	$inserted = $wpdb->insert(
		semantix_bt_conversation_table(),
		array(
			'conversation_id' => substr( $conversation_id, 0, 191 ),
			'session_id'      => substr( $session_id, 0, 191 ),
			'role'            => $role,
			'message'         => substr( $message, 0, 20000 ),
			'metadata'        => null === $metadata ? null : wp_json_encode( $metadata ),
			'created_at'      => current_time( 'mysql', true ),
		),
		array( '%s', '%s', '%s', '%s', '%s', '%s' )
	);

	if ( false === $inserted ) {
		return new WP_Error( 'db_error', __( 'Conversation turn could not be saved.', 'semantix-beautics' ), array( 'status' => 500 ) );
	}
	return rest_ensure_response( array( 'saved' => true, 'id' => (int) $wpdb->insert_id ) );
}
