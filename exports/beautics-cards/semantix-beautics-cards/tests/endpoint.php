<?php
// Standalone check: php tests/endpoint.php (WordPress/WooCommerce stubbed).
define( 'ABSPATH', '/' );
error_reporting( E_ALL & ~E_WARNING ); // header() after CLI output
$GLOBALS['actions'] = array();
function add_action( $hook, $cb ) { $GLOBALS['actions'][ $hook ] = $cb; }
function do_action() {}
function apply_filters( $hook, $value ) { return $value; }
function sanitize_text_field( $v ) { return trim( strip_tags( $v ) ); }
function sanitize_key( $v ) { return strtolower( preg_replace( '/[^a-z0-9_\-]/i', '', $v ) ); }
function wp_unslash( $v ) { return $v; }
function absint( $v ) { return abs( (int) $v ); }
function nocache_headers() {}
function status_header( $c ) { $GLOBALS['status'] = $c; }
function get_option() { return 'UTF-8'; }
function wc_get_page_permalink() { return 'https://shop.test/shop/'; }
function home_url( $p = '' ) { return 'https://shop.test' . $p; }
function wp_make_link_relative( $u ) { return preg_replace( '#^https?://[^/]+#', '', $u ); }
// Catalog: 10 visible, 11 hidden, 12 draft, 13 variation of 10, 14 visible.
$GLOBALS['posts'] = array(
	10 => array( 'type' => 'product', 'status' => 'publish', 'visible' => true ),
	11 => array( 'type' => 'product', 'status' => 'publish', 'visible' => false ),
	12 => array( 'type' => 'product', 'status' => 'draft', 'visible' => true ),
	13 => array( 'type' => 'product_variation', 'status' => 'publish', 'parent' => 10 ),
	14 => array( 'type' => 'product', 'status' => 'publish', 'visible' => true ),
);
function get_post_type( $id ) { return isset( $GLOBALS['posts'][ $id ] ) ? $GLOBALS['posts'][ $id ]['type'] : false; }
function wp_get_post_parent_id( $id ) { return $GLOBALS['posts'][ $id ]['parent'] ?? 0; }
class WP_Query {
	private $ids; private $i = 0;
	function __construct( $args ) {
		$GLOBALS['query_args'] = $args;
		$this->ids = array_values( array_filter( $args['post__in'], function ( $id ) use ( $args ) {
			$p = $GLOBALS['posts'][ $id ] ?? null;
			return $p && $p['type'] === $args['post_type'] && $p['status'] === $args['post_status'];
		} ) );
	}
	function have_posts() { return $this->i < count( $this->ids ); }
	function the_post() { $GLOBALS['current'] = $this->ids[ $this->i++ ]; }
}
function get_the_ID() { return $GLOBALS['current']; }
class Product {
	public $id;
	function __construct( $id ) { $this->id = $id; }
	function get_id() { return $this->id; }
	function is_visible() { return $GLOBALS['posts'][ $this->id ]['visible']; }
}
function wc_get_product( $id ) { return new Product( $id ); }
function wc_setup_loop() {}
function wc_set_loop_prop( $k, $v ) { $GLOBALS['loop_prop'][ $k ] = $v; }
function wc_reset_loop() {}
function wp_reset_postdata() {}
function wc_get_template_part( $slug, $name ) { echo "\n<li class=\"product post-{$GLOBALS['product']->id}\">card</li>\n"; }
class Done extends Exception {}
function wp_send_json( $data ) { $GLOBALS['json'] = json_decode( json_encode( $data ), true ); throw new Done(); }
function check( $ok, $msg ) { if ( ! $ok ) { fwrite( STDERR, "FAIL: $msg\n" ); exit( 1 ); } echo "ok  $msg\n"; }

require dirname( __DIR__ ) . '/semantix-beautics-cards.php';
check( isset( $GLOBALS['actions']['wc_ajax_semantix_cards'] ), 'registers wc_ajax_semantix_cards' );

function run( $get ) {
	$_GET = $get; $GLOBALS['json'] = null;
	try { semantix_btc_endpoint(); } catch ( Done $e ) {}
	return $GLOBALS['json'];
}

$r = run( array( 'ids' => '14, 11,12,13,10,999,abc,14' ) );
check( $r['order'] === array( 14, 10 ), 'keeps request order, variation 13 → parent 10, dedupes' );
check( $r['cards']['14'] === '<li class="product post-14">card</li>', 'card HTML trimmed' );
check( $r['missing'] === array( 11, 12, 999 ), 'hidden, draft and unknown ids reported missing' );

$r = run( array( 'id' => '10' ) );
check( array_keys( $r['cards'] ) === array( 10 ), 'single ?id= works' );

$r = run( array() );
check( $r['order'] === array() && $r['cards'] === array(), 'no ids → empty cards, no query' );

$r = run( array( 'ids' => array( '1' ) ) );
check( $r['order'] === array(), 'array ids ignored' );

$many = implode( ',', range( 1000, 1100 ) );
run( array( 'ids' => $many ) );
check( count( $GLOBALS['query_args']['post__in'] ) === 60, 'caps at 60 ids' );

if ( getenv( 'SEMANTIX_HTML' ) ) {
	$_GET = array( 'id' => getenv( 'SEMANTIX_HTML' ), 'format' => 'html' );
	register_shutdown_function( function () { fwrite( STDERR, 'status=' . $GLOBALS['status'] ); } );
	semantix_btc_endpoint();
}
$out = shell_exec( 'SEMANTIX_HTML=13 ' . escapeshellarg( PHP_BINARY ) . ' ' . escapeshellarg( __FILE__ ) . ' 2>&1' );
check( strpos( $out, '<li class="product post-10">card</li>status=200' ) !== false, 'format=html returns the parent card, 200' );
$out = shell_exec( 'SEMANTIX_HTML=11 ' . escapeshellarg( PHP_BINARY ) . ' ' . escapeshellarg( __FILE__ ) . ' 2>&1' );
check( substr( trim( $out ), -10 ) === 'status=404', 'format=html on a hidden product → 404' );
run( array( 'ids' => '10', 'offset' => '7' ) );
check( $GLOBALS['loop_prop']['loop'] === 7, 'offset continues the loop position' );
