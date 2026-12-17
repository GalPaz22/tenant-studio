<?php
/**
 * Plugin Name: Semantix Beautics — Category Control
 * Description: Lets the store choose what each product category page shows: pinned products first (in her order), products hidden from a category, sold-out last, and how the rest are sorted. Products → סידור קטגוריות.
 * Version:     0.2.0
 * Author:      Semantix
 * License:     GPL-2.0+
 * Text Domain: semantix-beautics-category
 * Requires Plugins: woocommerce
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'SEMANTIX_BTCAT_VERSION', '0.2.0' );
define( 'SEMANTIX_BTCAT_OPTIONS', 'semantix_btcat_options' );
define( 'SEMANTIX_BTCAT_META', '_semantix_btcat' );
define( 'SEMANTIX_BTCAT_MAX_PINNED', 200 );
define( 'SEMANTIX_BTCAT_MAX_LIST', 800 );

add_action( 'before_woocommerce_init', function () {
	if ( class_exists( '\\Automattic\\WooCommerce\\Utilities\\FeaturesUtil' ) ) {
		\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', __FILE__, true );
	}
} );

/* -------------------------------------------------------------------------
 * Rules (one set per category, stored as term meta)
 * ---------------------------------------------------------------------- */

function semantix_btcat_rest_modes() {
	return array(
		'default'    => 'ברירת המחדל של האתר',
		'popularity' => 'הנמכרים ביותר',
		'date'       => 'החדשים ביותר',
		'sale'       => 'מוצרים במבצע קודם',
		'price'      => 'מחיר: מהנמוך לגבוה',
		'price-desc' => 'מחיר: מהגבוה לנמוך',
	);
}

function semantix_btcat_empty_rules() {
	return array(
		'pinned'       => array(),
		'hidden'       => array(),
		'soldout_last' => false,
		'rest'         => 'default',
		'foryou'       => 'inherit',
		'updated'      => 0,
		'updated_by'   => '',
	);
}

function semantix_btcat_get_rules( $term_id ) {
	$saved = get_term_meta( (int) $term_id, SEMANTIX_BTCAT_META, true );
	$rules = semantix_btcat_empty_rules();
	if ( is_array( $saved ) ) {
		$rules = array_merge( $rules, array_intersect_key( $saved, $rules ) );
	}
	$rules['pinned']       = semantix_btcat_int_list( $rules['pinned'] );
	$rules['hidden']       = semantix_btcat_int_list( $rules['hidden'] );
	$rules['soldout_last'] = (bool) $rules['soldout_last'];
	if ( ! isset( semantix_btcat_rest_modes()[ $rules['rest'] ] ) ) {
		$rules['rest'] = 'default';
	}
	if ( ! in_array( $rules['foryou'], array( 'inherit', 'on', 'off' ), true ) ) {
		$rules['foryou'] = 'inherit';
	}
	return $rules;
}

/** Store-wide settings of the "just for you" row. */
function semantix_btcat_options() {
	$saved = get_option( SEMANTIX_BTCAT_OPTIONS, array() );
	$opts  = array_merge(
		array(
			'foryou_default' => 'off',
			'foryou_title'   => 'במיוחד בשבילך',
			'foryou_count'   => 8,
			'store_secret'   => '',
		),
		is_array( $saved ) ? $saved : array()
	);
	$opts['foryou_count'] = max( 4, min( 12, (int) $opts['foryou_count'] ) );
	return $opts;
}

/** The Semantix API address and public key, from the Semantix Beautics plugin's settings. */
function semantix_btcat_api() {
	$opts = function_exists( 'semantix_bt_get_options' ) ? semantix_bt_get_options() : get_option( 'semantix_bt_options', array() );
	$base = ! empty( $opts['api_base'] ) ? rtrim( $opts['api_base'], '/' ) : 'https://api.semantix-ai.com';
	return array(
		'base' => (string) apply_filters( 'semantix_btcat_api_base', $base ),
		'key'  => isset( $opts['api_key'] ) ? (string) $opts['api_key'] : '',
	);
}

/** The cards endpoint of semantix-beautics-cards (the store's own product cards by id), or '' when it is not active. */
function semantix_btcat_cards_url() {
	$url = ( function_exists( 'semantix_btc_endpoint' ) && class_exists( 'WC_AJAX' ) ) ? WC_AJAX::get_endpoint( 'semantix_cards' ) : '';
	return (string) apply_filters( 'semantix_btcat_cards_url', $url );
}

function semantix_btcat_foryou_on( $term_id, $rules = null ) {
	$rules = $rules ? $rules : semantix_btcat_get_rules( $term_id );
	if ( 'inherit' === $rules['foryou'] ) {
		return 'on' === semantix_btcat_options()['foryou_default'];
	}
	return 'on' === $rules['foryou'];
}

/** The category's products for the row to choose from: the page's own order, hidden ones left out. Cached 1 h. */
function semantix_btcat_candidates( $term_id ) {
	$key  = 'semantix_btcat_cand_' . (int) $term_id;
	$list = get_transient( $key );
	if ( ! is_array( $list ) ) {
		$list = array_slice( semantix_btcat_ordered_ids( $term_id ), 0, 300 );
		set_transient( $key, $list, HOUR_IN_SECONDS );
	}
	return $list;
}

function semantix_btcat_has_rules( $rules ) {
	return ! empty( $rules['pinned'] ) || ! empty( $rules['hidden'] ) || $rules['soldout_last'] || 'default' !== $rules['rest'];
}

function semantix_btcat_int_list( $value ) {
	if ( is_string( $value ) ) {
		$value = explode( ',', $value );
	}
	if ( ! is_array( $value ) ) {
		return array();
	}
	$out = array();
	foreach ( $value as $v ) {
		$id = absint( $v );
		if ( $id && ! in_array( $id, $out, true ) ) {
			$out[] = $id;
		}
	}
	return $out;
}

/* -------------------------------------------------------------------------
 * Storefront: the category page's main product query
 * ---------------------------------------------------------------------- */

/**
 * Category pages only. Hidden products are always left out; the order is
 * applied only while the shopper has not picked a sort of their own.
 */
add_action( 'woocommerce_product_query', function ( $q ) {
	if ( ! is_product_category() ) {
		return;
	}
	$term = get_queried_object();
	if ( ! $term || empty( $term->term_id ) ) {
		return;
	}
	$rules = semantix_btcat_get_rules( $term->term_id );
	if ( ! semantix_btcat_has_rules( $rules ) ) {
		return;
	}
	if ( $rules['hidden'] ) {
		$q->set( 'post__not_in', array_values( array_unique( array_merge( (array) $q->get( 'post__not_in' ), $rules['hidden'] ) ) ) );
	}
	$picked = isset( $_GET['orderby'] ) ? wc_clean( wp_unslash( $_GET['orderby'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	if ( '' === $picked || 'menu_order' === $picked ) {
		$q->set( 'semantix_btcat_term', (int) $term->term_id );
	}
}, 20 );

/**
 * Prepends the category's order to ORDER BY: pinned (in her order), then
 * sold-out last, then the chosen sort for the rest, then the site's own order.
 */
add_filter( 'posts_clauses', function ( $clauses, $q ) {
	$term_id = (int) $q->get( 'semantix_btcat_term' );
	if ( ! $term_id ) {
		return $clauses;
	}
	global $wpdb;
	$rules  = semantix_btcat_get_rules( $term_id );
	$posts  = $wpdb->posts;
	$order  = array();
	$lookup = 'semantix_btcat_lk';

	if ( $rules['pinned'] ) {
		$ids     = array_reverse( $rules['pinned'] );
		$order[] = "FIELD({$posts}.ID, " . implode( ',', array_map( 'intval', $ids ) ) . ') DESC';
	}

	$needs_lookup = $rules['soldout_last'] || in_array( $rules['rest'], array( 'popularity', 'sale', 'price', 'price-desc' ), true );
	if ( $needs_lookup ) {
		$table             = isset( $wpdb->wc_product_meta_lookup ) ? $wpdb->wc_product_meta_lookup : $wpdb->prefix . 'wc_product_meta_lookup';
		$clauses['join']  .= " LEFT JOIN {$table} {$lookup} ON {$lookup}.product_id = {$posts}.ID ";
	}
	if ( $rules['soldout_last'] ) {
		$order[] = "(COALESCE({$lookup}.stock_status, '') = 'outofstock') ASC";
	}
	switch ( $rules['rest'] ) {
		case 'popularity':
			$order[] = "COALESCE({$lookup}.total_sales, 0) DESC";
			break;
		case 'date':
			$order[] = "{$posts}.post_date DESC";
			break;
		case 'sale':
			$order[] = "COALESCE({$lookup}.onsale, 0) DESC";
			break;
		case 'price':
			$order[] = "COALESCE({$lookup}.min_price, 0) ASC";
			break;
		case 'price-desc':
			$order[] = "COALESCE({$lookup}.max_price, 0) DESC";
			break;
	}

	if ( $order ) {
		$existing           = trim( (string) $clauses['orderby'] );
		$clauses['orderby'] = implode( ', ', $order ) . ( '' !== $existing ? ', ' . $existing : '' );
	}
	return $clauses;
}, 20, 2 );

/**
 * The "just for you" row above the category grid. The page itself stays the same for everyone (cache-safe):
 * the browser asks Semantix which of the category's products fit this shopper, then gets the store's own
 * cards for them.
 */
add_action( 'wp_enqueue_scripts', function () {
	if ( ! is_product_category() || is_paged() ) {
		return;
	}
	$term = get_queried_object();
	if ( ! $term || empty( $term->term_id ) || ! semantix_btcat_foryou_on( $term->term_id ) ) {
		return;
	}
	$api   = semantix_btcat_api();
	$cards = semantix_btcat_cards_url();
	if ( '' === $api['key'] || '' === $cards ) {
		return;
	}
	$candidates = semantix_btcat_candidates( $term->term_id );
	if ( count( $candidates ) < 4 ) {
		return;
	}
	$opts = semantix_btcat_options();
	$base = plugin_dir_url( __FILE__ ) . 'assets/';
	wp_enqueue_style( 'semantix-btcat-foryou', $base . 'foryou.css', array(), SEMANTIX_BTCAT_VERSION );
	wp_enqueue_script( 'semantix-btcat-foryou', $base . 'foryou.js', array(), SEMANTIX_BTCAT_VERSION, true );
	wp_localize_script( 'semantix-btcat-foryou', 'semantixBtcatForyou', array(
		'api'        => $api['base'] . '/personalize/category',
		'key'        => $api['key'],
		'cards'      => $cards,
		'term'       => (int) $term->term_id,
		'termName'   => $term->name,
		'title'      => $opts['foryou_title'],
		'count'      => $opts['foryou_count'],
		'candidates' => $candidates,
		'grid'       => (string) apply_filters( 'semantix_btcat_grid_selector', '.shop-products-row, ul.products, .wc-block-product-template, .products' ),
	) );
} );

/* -------------------------------------------------------------------------
 * What shoppers see, computed the same way for the admin screen
 * ---------------------------------------------------------------------- */

/**
 * Product ids of the category page in the order shoppers get with the
 * default sort. $hidden_too keeps products hidden by these rules in the list.
 */
function semantix_btcat_ordered_ids( $term_id, $rules = null, $hidden_too = false ) {
	$rules = $rules ? $rules : semantix_btcat_get_rules( $term_id );
	$tax   = array(
		'relation' => 'AND',
		array(
			'taxonomy'         => 'product_cat',
			'field'            => 'term_id',
			'terms'            => array( (int) $term_id ),
			'include_children' => true,
		),
	);
	$visibility = function_exists( 'wc_get_product_visibility_term_ids' ) ? wc_get_product_visibility_term_ids() : array();
	$not_in     = array();
	if ( ! empty( $visibility['exclude-from-catalog'] ) ) {
		$not_in[] = $visibility['exclude-from-catalog'];
	}
	if ( 'yes' === get_option( 'woocommerce_hide_out_of_stock_items' ) && ! empty( $visibility['outofstock'] ) ) {
		$not_in[] = $visibility['outofstock'];
	}
	if ( $not_in ) {
		$tax[] = array(
			'taxonomy' => 'product_visibility',
			'field'    => 'term_taxonomy_id',
			'terms'    => $not_in,
			'operator' => 'NOT IN',
		);
	}
	$args = array(
		'post_type'           => 'product',
		'post_status'         => 'publish',
		'posts_per_page'      => SEMANTIX_BTCAT_MAX_LIST,
		'fields'              => 'ids',
		'no_found_rows'       => true,
		'ignore_sticky_posts' => true,
		'suppress_filters'    => false,
		'orderby'             => array(
			'menu_order' => 'ASC',
			'title'      => 'ASC',
		),
		'tax_query'           => $tax, // phpcs:ignore WordPress.DB.SlowDBQuery
		'semantix_btcat_term' => (int) $term_id,
	);
	if ( ! $hidden_too && $rules['hidden'] ) {
		$args['post__not_in'] = $rules['hidden'];
	}
	$query = new WP_Query( $args );
	return array_map( 'intval', $query->posts );
}

function semantix_btcat_product_row( $id ) {
	$product = wc_get_product( $id );
	if ( ! $product ) {
		return null;
	}
	if ( $product->is_type( 'variation' ) ) {
		$product = wc_get_product( $product->get_parent_id() );
		if ( ! $product ) {
			return null;
		}
	}
	$image = $product->get_image_id() ? wp_get_attachment_image_url( $product->get_image_id(), 'thumbnail' ) : '';
	$price = trim( preg_replace( '/\s+/u', ' ', html_entity_decode( wp_strip_all_tags( preg_replace( '#<span class="screen-reader-text">.*?</span>#s', '', $product->get_price_html() ) ), ENT_QUOTES, 'UTF-8' ) ) );
	return array(
		'id'     => $product->get_id(),
		'title'  => html_entity_decode( wp_strip_all_tags( $product->get_name() ), ENT_QUOTES, 'UTF-8' ),
		'sku'    => (string) $product->get_sku(),
		'img'    => $image ? $image : wc_placeholder_img_src( 'thumbnail' ),
		'price'  => $price,
		'stock'  => $product->get_stock_status(),
		'sales'  => (int) $product->get_total_sales(),
		'onsale' => (bool) $product->is_on_sale(),
		'status' => $product->get_status(),
		'inCat'  => semantix_btcat_in_term( $product->get_id() ),
		'edit'   => get_edit_post_link( $product->get_id(), 'raw' ),
		'url'    => get_permalink( $product->get_id() ),
	);
}

/** Whether the product belongs to the screen's category or one of its children. */
function semantix_btcat_in_term( $product_id ) {
	$term_id = isset( $GLOBALS['semantix_btcat_screen_term'] ) ? (int) $GLOBALS['semantix_btcat_screen_term'] : 0;
	if ( ! $term_id ) {
		return false;
	}
	$ids = wp_get_post_terms( $product_id, 'product_cat', array( 'fields' => 'ids' ) );
	if ( is_wp_error( $ids ) ) {
		return false;
	}
	foreach ( $ids as $tid ) {
		if ( (int) $tid === $term_id || term_is_ancestor_of( $term_id, (int) $tid, 'product_cat' ) ) {
			return true;
		}
	}
	return false;
}

function semantix_btcat_screen_data( $term_id ) {
	$GLOBALS['semantix_btcat_screen_term'] = (int) $term_id;
	$rules   = semantix_btcat_get_rules( $term_id );
	$ordered = semantix_btcat_ordered_ids( $term_id, $rules );
	$pinned  = array();
	$rest    = array();
	foreach ( $rules['pinned'] as $id ) {
		$row = semantix_btcat_product_row( $id );
		if ( $row && ! in_array( $id, $rules['hidden'], true ) ) {
			$row['showing'] = in_array( $id, $ordered, true );
			$pinned[]       = $row;
		}
	}
	foreach ( $ordered as $id ) {
		if ( in_array( $id, $rules['pinned'], true ) ) {
			continue;
		}
		$row = semantix_btcat_product_row( $id );
		if ( $row ) {
			$rest[] = $row;
		}
	}
	$hidden = array();
	foreach ( $rules['hidden'] as $id ) {
		$row = semantix_btcat_product_row( $id );
		if ( $row ) {
			$hidden[] = $row;
		}
	}
	$term = get_term( $term_id, 'product_cat' );
	return array(
		'term'      => array(
			'id'    => (int) $term_id,
			'name'  => $term && ! is_wp_error( $term ) ? $term->name : '',
			'url'   => $term && ! is_wp_error( $term ) ? get_term_link( $term ) : '',
			'count' => $term && ! is_wp_error( $term ) ? (int) $term->count : 0,
		),
		'rules'     => array(
			'soldout_last' => $rules['soldout_last'],
			'rest'         => $rules['rest'],
			'foryou'       => $rules['foryou'],
			'foryou_on'    => semantix_btcat_foryou_on( $term_id, $rules ),
			'updated'      => $rules['updated'] ? wp_date( 'd.m.Y H:i', $rules['updated'] ) : '',
			'updated_by'   => $rules['updated_by'],
		),
		'pinned'    => $pinned,
		'rest'      => $rest,
		'hidden'    => $hidden,
		'truncated' => count( $ordered ) >= SEMANTIX_BTCAT_MAX_LIST,
	);
}

/* -------------------------------------------------------------------------
 * Admin screen: Products → סידור קטגוריות
 * ---------------------------------------------------------------------- */

add_action( 'admin_menu', function () {
	add_submenu_page(
		'edit.php?post_type=product',
		'סידור קטגוריות',
		'סידור קטגוריות',
		'manage_woocommerce',
		'semantix-category-control',
		'semantix_btcat_render_page'
	);
} );

/** "סדר מוצרים" link on each row of Products → Categories. */
add_filter( 'product_cat_row_actions', function ( $actions, $term ) {
	if ( current_user_can( 'manage_woocommerce' ) ) {
		$url                        = admin_url( 'edit.php?post_type=product&page=semantix-category-control&term=' . (int) $term->term_id );
		$actions['semantix_btcat'] = '<a href="' . esc_url( $url ) . '">סדר מוצרים</a>';
	}
	return $actions;
}, 10, 2 );

add_action( 'admin_enqueue_scripts', function ( $hook ) {
	if ( 'product_page_semantix-category-control' !== $hook ) {
		return;
	}
	$base = plugin_dir_url( __FILE__ ) . 'assets/';
	wp_enqueue_style( 'semantix-btcat', $base . 'admin.css', array(), SEMANTIX_BTCAT_VERSION );
	wp_enqueue_script( 'semantix-btcat', $base . 'admin.js', array( 'jquery', 'jquery-ui-sortable' ), SEMANTIX_BTCAT_VERSION, true );
	$term_id = isset( $_GET['term'] ) ? absint( $_GET['term'] ) : 0; // phpcs:ignore WordPress.Security.NonceVerification
	wp_localize_script( 'semantix-btcat', 'semantixBtcat', array(
		'ajax'  => admin_url( 'admin-ajax.php' ),
		'nonce' => wp_create_nonce( 'semantix_btcat' ),
		'modes' => semantix_btcat_rest_modes(),
		'opts'  => array_merge( semantix_btcat_options(), array( 'store_secret' => '' !== semantix_btcat_options()['store_secret'] ? 'saved' : '' ) ),
		'ready' => array(
			'key'   => '' !== semantix_btcat_api()['key'],
			'cards' => '' !== semantix_btcat_cards_url(),
		),
		'data'  => $term_id && term_exists( $term_id, 'product_cat' ) ? semantix_btcat_screen_data( $term_id ) : null,
	) );
} );

function semantix_btcat_render_page() {
	if ( ! current_user_can( 'manage_woocommerce' ) ) {
		return;
	}
	$term_id = isset( $_GET['term'] ) ? absint( $_GET['term'] ) : 0; // phpcs:ignore WordPress.Security.NonceVerification
	$with    = array();
	foreach ( get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => false, 'meta_key' => SEMANTIX_BTCAT_META, 'fields' => 'ids' ) ) as $tid ) { // phpcs:ignore WordPress.DB.SlowDBQuery
		if ( semantix_btcat_has_rules( semantix_btcat_get_rules( $tid ) ) ) {
			$with[] = (int) $tid;
		}
	}
	?>
	<div class="wrap semantix-btcat" dir="rtl">
		<h1>סידור מוצרים בדפי קטגוריה</h1>
		<p class="semantix-btcat-lead">בחרי קטגוריה, הצמידי מוצרים לראש הדף בסדר שלך, הסתירי מוצרים שלא צריכים להופיע בה וקבעי איך יסודרו כל השאר. השינויים חלים על דף הקטגוריה באתר (כולל מוצרים מתתי־הקטגוריות שלה שמופיעים בו), כל עוד הלקוחה לא בחרה מיון אחר בעצמה. מוצר מוסתר נעלם רק מהקטגוריה הזו, ונשאר באתר ובחיפוש.</p>
		<form method="get" class="semantix-btcat-picker">
			<input type="hidden" name="post_type" value="product" />
			<input type="hidden" name="page" value="semantix-category-control" />
			<label for="semantix-btcat-term"><strong>קטגוריה:</strong></label>
			<?php
			wp_dropdown_categories( array(
				'taxonomy'          => 'product_cat',
				'name'              => 'term',
				'id'                => 'semantix-btcat-term',
				'hierarchical'      => true,
				'show_count'        => true,
				'hide_empty'        => false,
				'selected'          => $term_id,
				'show_option_none'  => '— בחרי קטגוריה —',
				'option_none_value' => 0,
				'orderby'           => 'name',
			) );
			?>
			<button class="button">פתח</button>
		</form>
		<?php if ( $with ) : ?>
			<p class="semantix-btcat-with">קטגוריות עם סידור מותאם:
				<?php
				$links = array();
				foreach ( $with as $tid ) {
					$t = get_term( $tid, 'product_cat' );
					if ( $t && ! is_wp_error( $t ) ) {
						$links[] = '<a href="' . esc_url( admin_url( 'edit.php?post_type=product&page=semantix-category-control&term=' . $tid ) ) . '">' . esc_html( $t->name ) . '</a>';
					}
				}
				echo implode( ' · ', $links ); // phpcs:ignore WordPress.Security.EscapeOutput
				?>
			</p>
		<?php endif; ?>
		<div id="semantix-btcat-app"></div>
	</div>
	<?php
}

function semantix_btcat_check_ajax() {
	if ( ! current_user_can( 'manage_woocommerce' ) || ! check_ajax_referer( 'semantix_btcat', 'nonce', false ) ) {
		wp_send_json_error( array( 'message' => 'אין הרשאה' ), 403 );
	}
}

/** Save the category's rules; products added from other categories join the category. */
add_action( 'wp_ajax_semantix_btcat_save', function () {
	semantix_btcat_check_ajax();
	$term_id = isset( $_POST['term'] ) ? absint( $_POST['term'] ) : 0;
	if ( ! $term_id || ! term_exists( $term_id, 'product_cat' ) ) {
		wp_send_json_error( array( 'message' => 'קטגוריה לא נמצאה' ), 400 );
	}
	$published = function ( $ids ) {
		return array_values( array_filter( $ids, function ( $id ) {
			return 'product' === get_post_type( $id );
		} ) );
	};
	$hidden = $published( semantix_btcat_int_list( isset( $_POST['hidden'] ) ? wp_unslash( $_POST['hidden'] ) : '' ) );
	$pinned = $published( semantix_btcat_int_list( isset( $_POST['pinned'] ) ? wp_unslash( $_POST['pinned'] ) : '' ) );
	$pinned = array_slice( array_values( array_diff( $pinned, $hidden ) ), 0, SEMANTIX_BTCAT_MAX_PINNED );
	$add    = $published( semantix_btcat_int_list( isset( $_POST['add'] ) ? wp_unslash( $_POST['add'] ) : '' ) );
	$rest   = isset( $_POST['rest'] ) ? sanitize_key( wp_unslash( $_POST['rest'] ) ) : 'default';
	$foryou = isset( $_POST['foryou'] ) ? sanitize_key( wp_unslash( $_POST['foryou'] ) ) : 'inherit';
	$user   = wp_get_current_user();

	foreach ( $add as $id ) {
		wp_set_object_terms( $id, array( $term_id ), 'product_cat', true );
		if ( function_exists( 'wc_delete_product_transients' ) ) {
			wc_delete_product_transients( $id );
		}
	}

	$rules = array(
		'pinned'       => $pinned,
		'hidden'       => $hidden,
		'soldout_last' => ! empty( $_POST['soldout_last'] ) && 'false' !== $_POST['soldout_last'],
		'rest'         => isset( semantix_btcat_rest_modes()[ $rest ] ) ? $rest : 'default',
		'foryou'       => in_array( $foryou, array( 'inherit', 'on', 'off' ), true ) ? $foryou : 'inherit',
		'updated'      => time(),
		'updated_by'   => $user && $user->exists() ? $user->display_name : '',
	);
	delete_transient( 'semantix_btcat_cand_' . $term_id );
	if ( semantix_btcat_has_rules( $rules ) || 'inherit' !== $rules['foryou'] ) {
		update_term_meta( $term_id, SEMANTIX_BTCAT_META, $rules );
	} else {
		delete_term_meta( $term_id, SEMANTIX_BTCAT_META );
	}
	semantix_btcat_purge( $term_id );
	wp_send_json_success( semantix_btcat_screen_data( $term_id ) );
} );

/** Find products by name or SKU, to pin one from another category. */
add_action( 'wp_ajax_semantix_btcat_search', function () {
	semantix_btcat_check_ajax();
	$q       = isset( $_GET['q'] ) ? wc_clean( wp_unslash( $_GET['q'] ) ) : '';
	$term_id = isset( $_GET['term'] ) ? absint( $_GET['term'] ) : 0;
	$GLOBALS['semantix_btcat_screen_term'] = $term_id;
	$out = array();
	if ( mb_strlen( $q ) >= 2 ) {
		$store = WC_Data_Store::load( 'product' );
		$ids   = $store->search_products( $q, '', false, false, 20 );
		foreach ( array_filter( array_map( 'intval', $ids ) ) as $id ) {
			$row = semantix_btcat_product_row( $id );
			if ( $row && 'publish' === $row['status'] && ! isset( $out[ $row['id'] ] ) ) {
				$out[ $row['id'] ] = $row;
			}
		}
	}
	wp_send_json_success( array_values( $out ) );
} );

/** Store-wide row settings. The secret is write-only: an empty field keeps the saved one. */
add_action( 'wp_ajax_semantix_btcat_settings', function () {
	semantix_btcat_check_ajax();
	$opts                   = semantix_btcat_options();
	$opts['foryou_default'] = ( isset( $_POST['foryou_default'] ) && 'on' === $_POST['foryou_default'] ) ? 'on' : 'off';
	$title                  = isset( $_POST['foryou_title'] ) ? sanitize_text_field( wp_unslash( $_POST['foryou_title'] ) ) : '';
	$opts['foryou_title']   = '' !== $title ? $title : 'במיוחד בשבילך';
	$opts['foryou_count']   = isset( $_POST['foryou_count'] ) ? max( 4, min( 12, absint( $_POST['foryou_count'] ) ) ) : 8;
	$secret                 = isset( $_POST['store_secret'] ) ? trim( sanitize_text_field( wp_unslash( $_POST['store_secret'] ) ) ) : '';
	if ( '' !== $secret ) {
		$opts['store_secret'] = $secret;
	}
	update_option( SEMANTIX_BTCAT_OPTIONS, $opts, false );
	foreach ( get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => false, 'fields' => 'ids' ) ) as $tid ) {
		semantix_btcat_purge( (int) $tid );
	}
	$opts['store_secret'] = '' !== $opts['store_secret'] ? 'saved' : '';
	wp_send_json_success( $opts );
} );

/** Customers by name, e-mail or phone: registered accounts and order billing details on this site. */
add_action( 'wp_ajax_semantix_btcat_customers', function () {
	semantix_btcat_check_ajax();
	$q   = isset( $_GET['q'] ) ? trim( wc_clean( wp_unslash( $_GET['q'] ) ) ) : '';
	$out = array();
	if ( mb_strlen( $q ) < 2 ) {
		wp_send_json_success( array() );
	}
	$add = function ( $email, $name, $source ) use ( &$out ) {
		$email = strtolower( trim( (string) $email ) );
		if ( ! is_email( $email ) ) {
			return;
		}
		if ( ! isset( $out[ $email ] ) ) {
			$out[ $email ] = array( 'email' => $email, 'name' => trim( (string) $name ), 'orders' => 0, 'account' => false );
		}
		if ( 'account' === $source ) {
			$out[ $email ]['account'] = true;
		} else {
			$out[ $email ]['orders']++;
		}
		if ( '' === $out[ $email ]['name'] && '' !== trim( (string) $name ) ) {
			$out[ $email ]['name'] = trim( (string) $name );
		}
	};
	foreach ( get_users( array( 'search' => '*' . $q . '*', 'search_columns' => array( 'user_email', 'display_name', 'user_login' ), 'number' => 15 ) ) as $user ) {
		$add( $user->user_email, trim( $user->first_name . ' ' . $user->last_name ) ?: $user->display_name, 'account' );
	}
	if ( function_exists( 'wc_order_search' ) ) {
		foreach ( array_slice( wc_order_search( $q ), 0, 40 ) as $order_id ) {
			$order = wc_get_order( $order_id );
			if ( $order && method_exists( $order, 'get_billing_email' ) ) {
				$add( $order->get_billing_email(), trim( $order->get_billing_first_name() . ' ' . $order->get_billing_last_name() ), 'order' );
			}
		}
	}
	wp_send_json_success( array_slice( array_values( $out ), 0, 15 ) );
} );

/** What this category's row shows a given customer (asked from Semantix server to server, with the store secret). */
add_action( 'wp_ajax_semantix_btcat_preview', function () {
	semantix_btcat_check_ajax();
	$term_id = isset( $_POST['term'] ) ? absint( $_POST['term'] ) : 0;
	$email   = isset( $_POST['email'] ) ? sanitize_email( wp_unslash( $_POST['email'] ) ) : '';
	$opts    = semantix_btcat_options();
	$api     = semantix_btcat_api();
	if ( ! $term_id || ! is_email( $email ) ) {
		wp_send_json_error( array( 'message' => 'חסרים קטגוריה או אימייל' ), 400 );
	}
	if ( '' === $api['key'] || '' === $opts['store_secret'] ) {
		wp_send_json_error( array( 'message' => 'חסר מפתח חנות (store secret) בהגדרות' ), 400 );
	}
	$response = wp_remote_post( $api['base'] . '/personalize/preview', array(
		'timeout' => 8,
		'headers' => array( 'Content-Type' => 'application/json', 'X-API-Key' => $api['key'], 'X-Store-Secret' => $opts['store_secret'] ),
		'body'    => wp_json_encode( array( 'email' => $email, 'candidates' => semantix_btcat_candidates( $term_id ), 'limit' => $opts['foryou_count'] ) ),
	) );
	if ( is_wp_error( $response ) ) {
		wp_send_json_error( array( 'message' => 'Semantix לא ענה: ' . $response->get_error_message() ), 502 );
	}
	$code = wp_remote_retrieve_response_code( $response );
	$body = json_decode( wp_remote_retrieve_body( $response ), true );
	if ( 200 !== $code || ! is_array( $body ) ) {
		wp_send_json_error( array( 'message' => 401 === $code ? 'מפתח החנות לא נכון' : 'Semantix החזיר שגיאה ' . $code ), 502 );
	}
	$GLOBALS['semantix_btcat_screen_term'] = $term_id;
	$rows = array();
	foreach ( isset( $body['ids'] ) ? (array) $body['ids'] : array() as $id ) {
		$row = semantix_btcat_product_row( absint( $id ) );
		if ( $row ) {
			$row['reason'] = isset( $body['reasons'][ $id ] ) ? $body['reasons'][ $id ] : 'interest';
			$rows[]        = $row;
		}
	}
	wp_send_json_success( array(
		'personalized' => ! empty( $body['personalized'] ),
		'products'     => $rows,
		'sessions'     => isset( $body['sessions'] ) ? (int) $body['sessions'] : 0,
		'interests'    => isset( $body['interests'] ) ? array_map( 'sanitize_text_field', (array) $body['interests'] ) : array(),
		'carted'       => isset( $body['carted'] ) ? (int) $body['carted'] : 0,
	) );
} );

/** Page caches: the category page and its parents (they list the same products). */
function semantix_btcat_purge( $term_id ) {
	$terms = array_merge( array( (int) $term_id ), get_ancestors( $term_id, 'product_cat', 'taxonomy' ) );
	foreach ( $terms as $tid ) {
		$link = get_term_link( (int) $tid, 'product_cat' );
		if ( is_wp_error( $link ) ) {
			continue;
		}
		if ( function_exists( 'rocket_clean_files' ) ) {
			rocket_clean_files( array( $link ) );
		}
		do_action( 'litespeed_purge_url', $link );
	}
	if ( function_exists( 'rocket_clean_term' ) ) {
		foreach ( $terms as $tid ) {
			rocket_clean_term( (int) $tid, 'product_cat' );
		}
	}
	do_action( 'semantix_btcat_purged', $terms );
}
