<?php
// Standalone regression check: php tests/server-attribution.php (no WordPress required).
define( 'YEAR_IN_SECONDS', 31536000 );
function add_action() {}
function semantix_bt_get_options() { return array( 'enabled' => 1, 'track_clicks' => 1, 'api_base' => 'https://analytics.invalid' ); }
function sanitize_text_field( $value ) { return strip_tags( $value ); }
function wp_unslash( $value ) { return $value; }
function absint( $value ) { return abs( (int) $value ); }
function is_ssl() { return true; }
function wc_setcookie() {}
function home_url( $path ) { return 'https://shop.invalid' . $path; }
function wp_json_encode( $value ) { return json_encode( $value ); }
function add_query_arg() { return '/checkout'; }
function is_wp_error() { return false; }
function wp_remote_retrieve_response_code() { return 200; }
function wp_remote_post( $url, $args ) { $GLOBALS['events'][] = json_decode( $args['body'], true )['document']; return array(); }
function wc_get_order() { return $GLOBALS['order']; }
class TestSession {
    public $data = array();
    function get( $key, $default = '' ) { return isset( $this->data[$key] ) ? $this->data[$key] : $default; }
    function set( $key, $value ) { $this->data[$key] = $value; }
}
function WC() { return $GLOBALS['wc']; }
class WC_Order {
    public $meta = array();
    public $paid = true;
    function get_meta( $key ) { return isset( $this->meta[$key] ) ? $this->meta[$key] : ''; }
    function update_meta_data( $key, $value ) { $this->meta[$key] = $value; }
    function is_paid() { return $this->paid; }
    function get_items() { return array( new TestItem() ); }
    function get_line_total() { return 90; }
    function get_id() { return 123; }
    function get_total() { return 90; }
    function get_currency() { return 'ILS'; }
    function save() {}
}
class TestItem {
    function get_product_id() { return 196465; }
    function get_name() { return 'Hard base'; }
    function get_quantity() { return 1; }
}
function check( $condition, $message ) { if ( ! $condition ) { throw new RuntimeException( $message ); } }
$source = file_get_contents( dirname( __DIR__ ) . '/semantix-beautics.php' );
$start = strpos( $source, "add_action( 'woocommerce_checkout_create_order'" );
$end = strpos( $source, "add_action( 'admin_menu'", $start );
eval( substr( $source, $start, $end - $start ) );
$GLOBALS['wc'] = (object) array( 'session' => new TestSession() );
$GLOBALS['events'] = array();
$_COOKIE = array( 'semantix_sid' => 'vis-search-12345678', 'semantix_last_search' => 'hard base' );
$_POST = array();
$original = semantix_bt_capture_attribution();
check( $original['session'] === 'vis-search-12345678', 'Capture search visitor' );
$_COOKIE = array();
check( semantix_bt_capture_attribution() === $original, 'Recover visitor and query from WC cart session' );
$GLOBALS['order'] = new WC_Order();
semantix_bt_attach_order_attribution( $GLOBALS['order'] );
check( $GLOBALS['order']->get_meta( '_semantix_bt_session_id' ) === $original['session'], 'Checkout persists visitor' );
semantix_bt_track_sitewide_add_to_cart( 'cart-key', 196465, 1, 987654 );
check( $GLOBALS['events'][0]['product_id'] === 'woo_product_196465', 'Variation cart uses indexed parent' );
check( $GLOBALS['events'][0]['session_id'] === $original['session'], 'Cart retains visitor' );
$GLOBALS['events'] = array();
$_COOKIE = array( 'semantix_sid' => 'vis-unrelated-12345678', 'semantix_last_search' => 'unrelated' );
$GLOBALS['order']->paid = false;
semantix_bt_track_order_completed( 123 );
check( count( $GLOBALS['events'] ) === 0, 'Pending order must not count as purchase' );
$GLOBALS['order']->paid = true;
semantix_bt_track_order_completed( 123 );
check( $GLOBALS['events'][0]['session_id'] === $original['session'], 'Payment callback uses order visitor' );
check( $GLOBALS['events'][0]['search_query'] === 'hard base', 'Payment callback uses order query' );
check( $GLOBALS['events'][0]['items'][0]['product_id'] === 'woo_product_196465', 'Purchase uses indexed parent' );
semantix_bt_track_order_completed( 123 );
check( count( $GLOBALS['events'] ) === 1, 'Repeated completion does not duplicate purchase' );
$GLOBALS['order'] = new WC_Order();
semantix_bt_track_order_completed( 124 );
check( $GLOBALS['events'][1]['session_id'] === null && $GLOBALS['events'][1]['search_query'] === null, 'Legacy order never borrows callback browser attribution' );
$GLOBALS['wc']->session = new TestSession();
$_COOKIE = array();
$_POST = array( 'semantix_session_id' => 'vis-checkout-12345678', 'semantix_search_query' => 'base' );
check( semantix_bt_capture_attribution()['session'] === 'vis-checkout-12345678', 'Classic/quick-buy form fallback' );
$_COOKIE = array();
$_POST = array( 'semantix_session_id' => 'sess-invalid' );
$GLOBALS['wc']->session = new TestSession();
check( semantix_bt_capture_attribution()['session'] === '', 'Invalid non-vis ID rejected' );
echo "PASS: server attribution, parent IDs, paid guard and callback isolation\n";
