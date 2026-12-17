<?php
// Standalone regression check: php tests/server-attribution.php (no WordPress required).
define( 'YEAR_IN_SECONDS', 31536000 );
define( 'DAY_IN_SECONDS', 86400 );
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
function wp_rand() { return 1; }
function wp_slash( $v ) { return $v; }
function wc_get_order( $id = 0 ) { return isset( $GLOBALS['orders'][ $id ] ) ? $GLOBALS['orders'][ $id ] : $GLOBALS['order']; }
function wp_parse_url( $url ) { return parse_url( $url ); }
function get_option( $key, $default = false ) { return isset( $GLOBALS['options'][ $key ] ) ? $GLOBALS['options'][ $key ] : $default; }
function update_option( $key, $value ) { $GLOBALS['options'][ $key ] = $value; return true; }
function wc_get_orders( $args ) { $GLOBALS['order_queries'][] = $args; return array_shift( $GLOBALS['order_pages'] ) ?: array(); }
class TestMeta { private $d; function __construct( $k, $v ) { $this->d = array( 'key' => $k, 'value' => $v ); } function get_data() { return $this->d; } }
class TestDate { public $ts; function __construct( $ts ) { $this->ts = $ts; } function getTimestamp() { return $this->ts; } function date( $f ) { return gmdate( $f, $this->ts ); } }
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
    function get_id() { return $this->id; }
    function get_total() { return 90; }
    function get_currency() { return 'ILS'; }
    function get_billing_email() { return 'Dana@Example.com'; }
    function get_billing_first_name() { return 'Dana'; }
    function get_billing_phone() { return '050-1234567'; }
    function save() {}
    public $id = 123;
    public $created = null;
    public $billing_city = '';
    public $shipping_city = '';
    function get_meta_data() { $out = array(); foreach ( $this->meta as $k => $v ) { $out[] = new TestMeta( $k, $v ); } return $out; }
    function get_date_created() { return $this->created ? new TestDate( $this->created ) : null; }
    function get_status() { return $this->paid ? 'processing' : 'pending'; }
    function get_billing_city() { return $this->billing_city; }
    function get_billing_country() { return $this->billing_city ? 'IL' : ''; }
    function get_shipping_city() { return $this->shipping_city; }
    function get_shipping_country() { return $this->shipping_city ? 'IL' : ''; }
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
check( $GLOBALS['events'][0]['customer']['email'] === 'Dana@Example.com' && $GLOBALS['events'][0]['customer']['first_name'] === 'Dana', 'Purchase carries billing details for the profile' );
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
// Engine + products opened from Semantix.
$GLOBALS['wc']->session = new TestSession();
$_POST = array();
$_COOKIE = array( 'semantix_engine' => 'semantix', 'semantix_attr_ids' => '196465,555' );
$ctx = semantix_bt_attribution_context( 'hard base' );
check( $ctx['engine'] === 'semantix' && $ctx['ids'] === array( 196465, 555 ), 'Engine and ids read from cookies' );
$_COOKIE = array();
$ctx = semantix_bt_attribution_context( 'hard base' );
check( $ctx['engine'] === 'semantix' && $ctx['ids'] === array( 196465, 555 ), 'Engine and ids recovered from cart session' );
$GLOBALS['wc']->session = new TestSession();
check( semantix_bt_attribution_context( 'hard base' )['engine'] === 'unknown', 'Search without engine cookie is unknown' );
check( semantix_bt_attribution_context( '' )['engine'] === '', 'No search, no engine' );
$GLOBALS['events'] = array();
$GLOBALS['wc']->session = new TestSession();
$_COOKIE = array( 'semantix_sid' => 'vis-search-12345678', 'semantix_last_search' => 'hard base', 'semantix_engine' => 'native', 'semantix_attr_ids' => '196465' );
semantix_bt_track_sitewide_add_to_cart( 'k2', 196465, 1 );
check( $GLOBALS['events'][0]['search_engine'] === 'native' && $GLOBALS['events'][0]['semantix_attributed'] === true, 'Cart event carries engine and product attribution' );
semantix_bt_track_sitewide_add_to_cart( 'k3', 777, 1 );
check( $GLOBALS['events'][1]['semantix_attributed'] === false, 'Product not opened from Semantix is not attributed' );
$GLOBALS['order'] = new WC_Order();
semantix_bt_attach_order_attribution( $GLOBALS['order'] );
check( $GLOBALS['order']->get_meta( '_semantix_bt_engine' ) === 'native' && $GLOBALS['order']->get_meta( '_semantix_bt_attr_ids' ) === '196465', 'Order stores engine and ids' );

// 1.18.0: order source and buyer city.
$GLOBALS['events'] = array();
$o = new WC_Order();
$o->billing_city = 'חיפה';
$o->shipping_city = 'חיפה';
$o->meta = array(
	'_wc_order_attribution_source_type'   => 'utm',
	'_wc_order_attribution_utm_source'    => 'facebook',
	'_wc_order_attribution_utm_medium'    => 'paid',
	'_wc_order_attribution_utm_campaign'  => 'year-end',
	'_wc_order_attribution_utm_term'      => '(none)',
	'_wc_order_attribution_device_type'   => 'Mobile',
	'_wc_order_attribution_session_pages' => '7',
	'_wc_order_attribution_session_count' => '2',
	'_wc_order_attribution_session_entry' => 'https://Beautics-Shop.co.il/product/x/?utm_source=facebook&fbclid=SECRET123&email=a@b.c',
	'_wc_order_attribution_referrer'      => 'https://l.facebook.com/?gclid=SECRET456',
);
$GLOBALS['order'] = $o;
semantix_bt_track_order_completed( 123 );
$e = $GLOBALS['events'][0];
check( $e['event_type'] === 'checkout_completed', 'Order event sent' );
check( $e['attribution']['source_type'] === 'utm' && $e['attribution']['utm_source'] === 'facebook' && $e['attribution']['utm_medium'] === 'paid' && $e['attribution']['utm_campaign'] === 'year-end', 'Order event carries source and utm' );
check( ! isset( $e['attribution']['utm_term'] ), '(none) dropped' );
check( $e['attribution']['device_type'] === 'Mobile' && $e['attribution']['session_pages'] === 7 && $e['attribution']['session_count'] === 2, 'Device and session numbers' );
check( $e['attribution']['landing_page'] === 'https://beautics-shop.co.il/product/x/?utm_source=facebook', 'Landing page keeps path + utm only' );
check( $e['attribution']['referrer'] === 'https://l.facebook.com/', 'Referrer loses its query' );
check( $e['attribution']['click_ids'] === array( 'fbclid', 'gclid' ), 'Click ids by name' );
check( false === strpos( json_encode( $e ), 'SECRET' ) && false === strpos( json_encode( $e['attribution'] ), 'a@b.c' ), 'Click id values and other params never sent' );
check( $e['buyer_location'] === array( 'city' => 'חיפה', 'country' => 'IL' ), 'Buyer city, same shipping city collapsed' );
check( $o->get_meta( '_semantix_bt_attr_tracked' ) !== '', 'Order event marks attribution sent' );
check( semantix_bt_report_attribution( 123 ) === false && count( $GLOBALS['events'] ) === 1, 'No backfill event after the order event carried it' );

// Backfill: older orders, newest first, cursor kept.
$GLOBALS['events'] = array();
$GLOBALS['options'] = array();
$GLOBALS['orders'] = array();
foreach ( array( 501 => 5, 502 => 6, 503 => 7 ) as $id => $days_ago ) {
	$old = new WC_Order();
	$old->id = $id;
	$old->created = time() - $days_ago * DAY_IN_SECONDS;
	$old->meta = 503 === $id ? array() : array( '_wc_order_attribution_source_type' => 'organic', '_wc_order_attribution_referrer' => 'https://www.google.com/' );
	$old->billing_city = 501 === $id ? 'תל אביב' : '';
	$old->meta['_semantix_bt_purchase_tracked'] = '2026-12-01';
	$GLOBALS['orders'][ $id ] = $old;
}
$GLOBALS['order_pages'] = array( array(), array( 501, 502, 503 ), array() );
semantix_bt_attr_sweep();
check( $GLOBALS['order_queries'][0]['date_created'][0] === '>', 'Sweep looks at recent orders first' );
$q = $GLOBALS['order_queries'][1];
check( 60 === $q['limit'] && 'DESC' === $q['order'] && 'ids' === $q['return'], 'Backfill takes 60 newest first' );
list( $from, $to ) = explode( '...', $q['date_created'] );
check( abs( (int) $from - ( time() - 90 * DAY_IN_SECONDS ) ) < 5 && abs( (int) $to - time() ) < 5, 'Backfill window is 90 days' );
check( count( $GLOBALS['events'] ) === 2, 'Two orders with data sent, empty one skipped' );
$b = $GLOBALS['events'][0];
check( $b['event_type'] === 'order_attribution' && $b['event_id'] === 'attr-501' && $b['order_id'] === '501', 'Backfill event names the order' );
check( $b['attribution']['source_type'] === 'organic' && $b['buyer_location']['city'] === 'תל אביב', 'Backfill event carries source and city' );
check( ! isset( $b['customer'] ), 'Backfill sends no customer details' );
check( $GLOBALS['orders'][503]->get_meta( '_semantix_bt_attr_tracked' ) === 'empty', 'Order without data marked empty' );
check( $GLOBALS['options']['semantix_bt_attr_backfill_cursor'] === $GLOBALS['orders'][503]->created, 'Cursor = oldest order done' );
semantix_bt_attribution_backfill();
check( (int) explode( '...', $GLOBALS['order_queries'][2]['date_created'] )[1] === $GLOBALS['orders'][503]->created - 1, 'Next run continues below the cursor' );
check( $GLOBALS['options']['semantix_bt_attr_backfill_cursor'] === -1, 'Empty page ends the backfill' );
$n = count( $GLOBALS['order_queries'] );
semantix_bt_attribution_backfill();
check( count( $GLOBALS['order_queries'] ) === $n, 'Finished backfill does not query again' );
$GLOBALS['events'] = array();
semantix_bt_report_attribution( 501 );
check( count( $GLOBALS['events'] ) === 0, 'An order is sent once' );
echo "PASS: server attribution, parent IDs, paid guard, callback isolation, order source + city, backfill\n";
