<?php
// Standalone check for messaging.php: php tests/messaging.php (no WordPress required).
define( 'SEMANTIX_BT_TESTING', true );
function add_action() {}
$GLOBALS['opts'] = array( 'enabled' => 1, 'track_clicks' => 1, 'api_base' => 'https://analytics.invalid', 'api_key' => 'k', 'marketing_consent' => 0, 'marketing_consent_text' => 'מאשר/ת דיוור' );
function semantix_bt_get_options() { return $GLOBALS['opts']; }
function semantix_bt_capture_attribution() { return array( 'session' => $GLOBALS['session'], 'query' => '' ); }
function semantix_bt_analytics_product_id( $id ) { return 'woo_product_' . $id; }
function sanitize_text_field( $v ) { return trim( strip_tags( $v ) ); }
function wp_unslash( $v ) { return $v; }
function absint( $v ) { return abs( (int) $v ); }
function esc_attr( $v ) { return htmlspecialchars( $v, ENT_QUOTES ); }
function esc_html( $v ) { return htmlspecialchars( $v, ENT_QUOTES ); }
function home_url( $p ) { return 'https://shop.invalid' . $p; }
function wp_json_encode( $v ) { return json_encode( $v, JSON_UNESCAPED_UNICODE ); }
function get_woocommerce_currency() { return 'ILS'; }
function wp_remote_post( $url, $args ) { $GLOBALS['posts'][] = array( 'url' => $url, 'args' => $args, 'doc' => json_decode( $args['body'], true )['document'] ); return array(); }
function is_admin() { return false; }
function wp_doing_ajax() { return false; }
function wc_clear_notices() {}
function wc_get_checkout_url() { return 'https://shop.invalid/checkout/'; }
function add_query_arg( $args, $url ) { return $url . ( $args ? '?' . http_build_query( $args ) : '' ); }
class Redirected extends Exception {}
function wp_safe_redirect( $url ) { $GLOBALS['redirect'] = $url; throw new Redirected(); }
function wc_get_product( $id ) { return isset( $GLOBALS['products'][ $id ] ) ? $GLOBALS['products'][ $id ] : null; }
function WC() { return $GLOBALS['wc']; }
class TestProduct {
	public $id, $parent, $type, $stock;
	function __construct( $id, $parent = 0, $stock = true ) { $this->id = $id; $this->parent = $parent; $this->stock = $stock; }
	function get_name() { return 'מוצר ' . $this->id; }
	function get_price() { return 39; }
	function is_purchasable() { return true; }
	function is_in_stock() { return $this->stock; }
	function is_type( $t ) { return 'variation' === $t && $this->parent; }
	function get_parent_id() { return $this->parent; }
	function get_variation_attributes() { return array( 'attribute_pa_color' => 'pink' ); }
}
class TestCart {
	public $items = array();
	public $added = array();
	function get_cart() { return $this->items; }
	function is_empty() { return ! $this->items; }
	function add_to_cart( $id, $qty, $variation = 0, $attrs = array() ) {
		$this->added[] = array( $id, $qty, $variation, $attrs );
		$this->items[] = array( 'product_id' => $id, 'variation_id' => $variation, 'quantity' => $qty, 'data' => new TestProduct( $variation ? $variation : $id ) );
		return 'key';
	}
}
class TestSession {
	public $data = array();
	function get( $k, $d = '' ) { return $this->data[ $k ] ?? $d; }
	function set( $k, $v ) { $this->data[ $k ] = $v; }
	function has_session() { return true; }
}
class WC_Order {
	public $meta = array();
	function get_meta( $k ) { return $this->meta[ $k ] ?? ''; }
	function update_meta_data( $k, $v ) { $this->meta[ $k ] = $v; }
}
class TestCustomer {
	function get_billing_email() { return 'noa@example.com'; }
	function get_billing_phone() { return '052-111-2233'; }
	function get_billing_first_name() { return 'נועה'; }
}
function check( $c, $m ) { if ( ! $c ) { throw new RuntimeException( $m ); } }

require dirname( __DIR__ ) . '/messaging.php';

$cart = new TestCart();
$cart->items = array(
	array( 'product_id' => 196125, 'variation_id' => 0, 'quantity' => 1, 'data' => new TestProduct( 196125 ) ),
	array( 'product_id' => 500, 'variation_id' => 501, 'quantity' => 2, 'data' => new TestProduct( 501, 500 ) ),
);
$GLOBALS['wc'] = (object) array( 'cart' => $cart, 'session' => new TestSession() );
$GLOBALS['session'] = 'vis-bt-12345678';
$GLOBALS['posts'] = array();

// Checkbox off: nothing printed, no consent on the event.
ob_start();
semantix_bt_consent_checkbox();
check( '' === ob_get_clean(), 'Checkbox hidden while the option is off' );
semantix_bt_checkout_contact_classic( 'billing_email=Noa%40Example.com&billing_phone=052-111-2233&billing_first_name=%D7%A0%D7%95%D7%A2%D7%94&semantix_marketing_consent=1' );
check( 1 === count( $GLOBALS['posts'] ), 'One checkout_contact sent' );
$d = $GLOBALS['posts'][0]['doc'];
check( 'checkout_contact' === $d['event_type'] && 'https://analytics.invalid/search-to-cart' === $GLOBALS['posts'][0]['url'], 'Sent to search-to-cart' );
check( false === $GLOBALS['posts'][0]['args']['blocking'], 'Checkout never waits on it' );
check( 'noa@example.com' === $d['customer']['email'] && 'נועה' === $d['customer']['first_name'], 'E-mail lower-cased, name kept' );
check( array( 'woo_product_196125', 'woo_product_500' ) === array_column( $d['products'], 'product_id' ), 'Catalog ids are parents' );
check( array( '196125', '501' ) === array_column( $d['products'], 'cart_id' ), 'Cart ids keep the variation' );
check( 117.0 === (float) $d['cart_value'], 'Cart value' );
check( ! isset( $d['marketing_consent'] ), 'No consent while the checkbox is not shown, even if posted' );
check( 0 === strpos( $d['event_id'], 'contact-' ), 'Event id makes retries idempotent' );

// Same state again: not resent. A change: sent again.
semantix_bt_checkout_contact_classic( 'billing_email=noa%40example.com&billing_phone=052-111-2233&billing_first_name=x' );
check( 1 === count( $GLOBALS['posts'] ), 'Unchanged details and cart are not resent' );

$GLOBALS['opts']['marketing_consent'] = 1;
ob_start();
semantix_bt_consent_checkbox();
$html = ob_get_clean();
check( false !== strpos( $html, 'name="semantix_marketing_consent"' ) && false === strpos( $html, 'checked' ), 'Checkbox shown, unticked' );
check( false !== strpos( $html, 'מאשר/ת דיוור' ), 'Checkbox shows the configured words' );
semantix_bt_checkout_contact_classic( 'billing_email=noa%40example.com&billing_phone=052-111-2233&semantix_marketing_consent=1' );
check( 2 === count( $GLOBALS['posts'] ), 'Ticking the box sends again' );
$c = $GLOBALS['posts'][1]['doc']['marketing_consent'];
check( true === $c['email'] && true === $c['sms'] && 'מאשר/ת דיוור' === $c['text'] && $c['at'], 'Consent carries both channels, words and time' );
semantix_bt_checkout_contact_classic( 'billing_email=noa%40example.com&billing_phone=052-111-2233' );
check( 3 === count( $GLOBALS['posts'] ) && ! isset( $GLOBALS['posts'][2]['doc']['marketing_consent'] ), 'Unticking sends without consent' );

// Nothing to identify, no cart, or no visitor id: nothing sent.
semantix_bt_checkout_contact_classic( 'billing_email=not-an-email&billing_phone=12' );
$GLOBALS['session'] = 'bad';
semantix_bt_checkout_contact_classic( 'billing_email=other%40example.com' );
$GLOBALS['session'] = 'vis-bt-12345678';
check( 3 === count( $GLOBALS['posts'] ), 'No contact details or no visitor id: nothing sent' );

// Block checkout: customer update, consent unknown.
$GLOBALS['wc']->session = new TestSession();
semantix_bt_checkout_contact_block( new TestCustomer() );
check( 4 === count( $GLOBALS['posts'] ) && ! isset( $GLOBALS['posts'][3]['doc']['marketing_consent'] ), 'Block checkout sends, consent not claimed' );

// The order: classic POST and block request.
$order = new WC_Order();
$_POST = array( 'semantix_marketing_consent' => '1' );
semantix_bt_save_consent_classic( $order );
check( true === semantix_bt_order_marketing_consent( $order )['sms'], 'Classic order keeps the consent' );
$order = new WC_Order();
$_POST = array();
semantix_bt_save_consent_classic( $order );
check( null === semantix_bt_order_marketing_consent( $order ), 'Unticked: no consent on the order' );
$order = new WC_Order();
semantix_bt_save_consent_block( $order, array( 'additional_fields' => array( 'semantix/marketing-consent' => true ) ) );
check( 'מאשר/ת דיוור' === semantix_bt_order_marketing_consent( $order )['text'], 'Block order keeps the consent' );
$GLOBALS['opts']['marketing_consent'] = 0;
$order = new WC_Order();
semantix_bt_save_consent_block( $order, array( 'additional_fields' => array( 'semantix/marketing-consent' => true ) ) );
check( null === semantix_bt_order_marketing_consent( $order ), 'Option off: the order records nothing' );

// The cart link.
check( array( array( 196125, 1 ), array( 501, 48 ) ) === semantix_bt_parse_cart_link( 'woo_product_196125x1,501x99,junk,x2' ), 'Link parsing' );
$cart = new TestCart();
$cart->items = array( array( 'product_id' => 196125, 'variation_id' => 0, 'quantity' => 1, 'data' => new TestProduct( 196125 ) ) );
$GLOBALS['wc'] = (object) array( 'cart' => $cart, 'session' => new TestSession() );
$GLOBALS['products'] = array( 196125 => new TestProduct( 196125 ), 501 => new TestProduct( 501, 500 ), 777 => new TestProduct( 777, 0, false ) );
$_GET = array( 'smx_cart' => '196125x1,501x2,777x1', 'utm_source' => 'semantix', 'utm_medium' => 'email', 'smx_m' => 'abc', 'other' => 'x' );
try { semantix_bt_restore_cart_link(); } catch ( Redirected $e ) {}
check( array( array( 500, 2, 501, array( 'attribute_pa_color' => 'pink' ) ) ) === $cart->added, 'Only the missing line is added, as its variation; sold-out skipped' );
check( 'https://shop.invalid/checkout/?utm_source=semantix&utm_medium=email&smx_m=abc' === $GLOBALS['redirect'], 'Opens the checkout with tracking kept' );
$GLOBALS['wc'] = (object) array( 'cart' => new TestCart(), 'session' => new TestSession() );
$_GET = array( 'smx_cart' => '777x1' );
try { semantix_bt_restore_cart_link(); } catch ( Redirected $e ) {}
check( 'https://shop.invalid/' === $GLOBALS['redirect'], 'Nothing to buy: home page, not an empty checkout' );

echo "PASS: checkout_contact, consent checkbox (classic + block), order consent, cart link\n";
