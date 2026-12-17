<?php
/**
 * Plugin Name: Semantix Search — Beautics
 * Plugin URI:  https://semantix.example/
 * Description: AI autocomplete, zero-results rescue and concierge, preconfigured for beautics-shop.co.il (Vibes theme). Renders results as clones of the theme's own product cards.
 * Version:     1.20.0
 * Author:      Semantix
 * License:     GPL-2.0+
 * Text Domain: semantix-beautics
 *
 * @package Semantix_Beautics
 *
 * -----------------------------------------------------------------------------
 * This is the generic Semantix Autocomplete plugin with the settings for one
 * merchant baked in as defaults. The engine files under assets/ are byte-for-byte
 * copies of the generic plugin's — to pick up an engine fix, re-copy them:
 *
 *   cp ../semantix-autocomplete/assets/*.js ../semantix-autocomplete/assets/*.css assets/
 *
 * Everything merchant-specific lives in semantix_bt_defaults() below, and is
 * overridable from Settings > Semantix Beautics like any other install.
 *
 * Option key, slug, prefixes and text domain all differ from the generic plugin,
 * so both can be active on the same site without colliding.
 * -----------------------------------------------------------------------------
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit; // No direct access.
}

define( 'SEMANTIX_BT_VERSION', '1.20.0' );
define( 'SEMANTIX_BT_FILE', __FILE__ );
define( 'SEMANTIX_BT_URL', plugin_dir_url( __FILE__ ) );
define( 'SEMANTIX_BT_PATH', plugin_dir_path( __FILE__ ) );

/* WooCommerce must see these declarations before it finishes booting. */
add_action( 'before_woocommerce_init', 'semantix_bt_declare_woocommerce_compatibility' );
function semantix_bt_declare_woocommerce_compatibility() {
	if ( class_exists( '\\Automattic\\WooCommerce\\Utilities\\FeaturesUtil' ) ) {
		\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', SEMANTIX_BT_FILE, true );
		\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'cart_checkout_blocks', SEMANTIX_BT_FILE, true );
	}
}

/**
 * Defaults, tuned for beautics-shop.co.il (theme: vibes / vibes-child, WooCommerce).
 */
function semantix_bt_defaults() {
	return array(
		'api_base'      => 'https://api.semantix-ai.com',
		'api_key'       => '',
		// The Vibes header search field, plus the WP/Woo core fallbacks.
		'selector'      => implode( ', ', array(
			'.header-search-form input',
			'.search-form input[name="s"]',
			'input[name="s"]',
			'input.search-field',
			'input[type="search"]',
			'form[role="search"] input[type="text"]',
		) ),
		'min_chars'     => 2,
		'debounce'      => 200,
		'max_height'    => 450,
		'width_mode'    => 'match',
		'fixed_width'   => 400,
		'offset'        => 8,
		'currency'      => semantix_bt_currency_symbol(),
		'click_action'  => 'url',  // a suggestion opens its product page.
		'new_tab'       => 0,      // same-tab, like the theme's own product links.
		'header_label'  => 'גולשים חיפשו',
		'enabled'       => 1,
		// The dropdown under the header search field. It stands in for the theme's
		// own suggestion panel, which is silenced while this is on.
		'ac_enabled'    => 1,
		'native_hide_selector' => '.header-search-drop',
		// Corner pill on on-sale cards and suggestions. Blank hides it.
		'sale_label_text' => 'מבצע',
		'stock_label_text' => 'אזל מהמלאי',

		/* ---- Search results page takeover ---- */
		'search_enabled'   => 1,
		// zero: replace only empty native searches; all: replace every product
		// search; off: leave WooCommerce results untouched.
		'search_mode'      => 'zero',
		// Only the products area is replaced. The theme's breadcrumb, filter bar and
		// sidebar sit outside this wrapper and keep working untouched. (Auto-detect
		// would grab <main> here and wipe the filters with it.)
		'content_selector' => '.shop-products-holder',
		// The theme's product row is a CSS grid: repeat(4, minmax(0,1fr)) at desktop,
		// 3 at tablet, 2 at mobile. Reusing its classes means the cloned cards get the
		// theme's real columns and breakpoints instead of the plugin's flex grid.
		'grid_class'       => 'shop-products-row product_col_count_4',
		'search_context'   => 'חנות מוצרי יופי, ציפורניים ואיפור',
		'card_template'    => '', // empty falls back to semantix_bt_card_template().
		'price_decimals'   => '2', // WooCommerce prints ₪49.00 here, not ₪49.
		// Bundled placeholder shown when the feed has no image or an image fails.
		'fallback_image'   => semantix_bt_placeholder_image(),
		'loading_text'     => 'מחפש מוצרים...',
		'no_results_text'  => 'לא נמצאו מוצרים',
		'load_more_text'   => 'טען עוד תוצאות',
		'results_count_text' => 'נמצאו {count} תוצאות',
		// The theme's promo pill(s). The built-in card shows the sale badge only and
		// has no {{specialLabel}} slot; these rows apply to a custom card template
		// that includes one. A product's specialLabel from the search API is
		// an array of keys (e.g. ["combo10","clubmember"]) rather than a boolean; every
		// key here that also appears in that array has its HTML rendered where the
		// theme puts .custom-label. Keys the API sends that aren't configured here
		// render nothing.
		'special_labels' => array(
			array(
				'key'  => 'default',
				'html' => '<span class="custom-label">10 ב399 ש״ח</span>',
			),
		),

		/* ---- Click tracking ---- */
		'track_clicks' => 1,
		'click_source' => 'ai_search',

		/* ---- Page views (1.20.0) ----
		 * Pages, active time and meaningful clicks per visitor, for the customer
		 * journey in the dashboard (semantix-profile.js → /profile/beacon). */
		'profile_tracking' => 1,
		// Wait for Google Consent Mode analytics_storage=granted. The site sets no
		// Consent Mode today, so on would mean nothing is ever sent.
		'profile_consent'  => 0,

		/* ---- Messaging (1.19.0) ---- */
		// The marketing checkbox at the checkout. Off while Flashy's own checkbox is
		// the one shown; switched on when Semantix takes over the mailing.
		'marketing_consent'      => 0,
		'marketing_consent_text' => 'אני מאשר/ת לקבל מביוטיקס עדכונים ומבצעים במייל וב-SMS',

		/* ---- Catalog sync ---- */
		// This plugin owns the catalog sync. Do not run a second sync plugin
		// against the same store key, or every product change will be sent twice.
		'sync_enabled'    => 1,
		// The sync server that enriches and indexes products. Separate from
		// api_base: that one answers /search, this one ingests the catalog.
		'sync_api_base'   => 'https://noresult-saver.onrender.com',
		'sync_endpoint'   => '/woocommerce/products/sync',
		'delete_endpoint' => '/woocommerce/products/delete',
		// Blank falls back to api_key — set it only when the sync server issued a
		// different key from the one the storefront searches with.
		'sync_api_key'    => '',
		// Products per sync request. The server enriches each product with an AI
		// call plus an embedding, serially, so a batch has to stay small enough
		// to finish well inside the HTTP timeout.
		'sync_batch_size' => 20,
	);
}

/**
 * One product card, cloned from the Vibes theme's search-results markup so the
 * AI results are visually indistinguishable from the theme's own.
 *
 * Deliberately omitted from the clone, because the search API does not return
 * them and faking the rest would be wrong:
 *  - .hover-image / has_hover_image  — needs a second image.
 *  - .gtm4wp_productdata — that payload feeds GA4; emitting invented stock levels
 *    and categories would corrupt the merchant's analytics.
 *
 * Sales: a product whose regular price is above what it sells for gets the
 * theme's own .matat_sale_badge ({{saleBadge}}) and WooCommerce's <del>/<ins>
 * price pair ({{#onSale}}: {{price}} is then the regular price, {{salePrice}}
 * what the shopper pays). Everything else prints the single {{price}}.
 *
 * Out of stock: a product whose stockStatus from /search is "outofstock" gets
 * the theme's .sold-out-label pill ({{stockBadge}}, in place of the sale badge,
 * which sits in the same corner), the .outofstock card class instead of
 * .instock, and WooCommerce's "קרא עוד" product link instead of add-to-cart
 * ({{#outOfStock}}…{{/outOfStock}} / {{^outOfStock}}…{{/outOfStock}}).
 *
 * Add-to-cart is a plain WooCommerce ajax_add_to_cart link — the same markup
 * woocommerce/templates/loop/add-to-cart.php prints for a simple product. It
 * carries no click handler of its own: WooCommerce's core wc-add-to-cart.js is
 * already enqueued site-wide and binds via event delegation on document.body,
 * so it picks up these cards the instant they're injected, same as it would any
 * theme-rendered card. Same story for the theme's own toast, which listens for
 * the `added_to_cart` event and reads `data-success_message`.
 *
 * This assumes the result is a purchasable, in-stock, simple product — /search
 * returns neither type nor stock status (the index has both, see
 * semantix_bt_map_product() in sync.php, but the search response omits them),
 * so that can't be verified here. A variable product degrades safely:
 * WooCommerce's ajax endpoint rejects the add (no variation was chosen) and
 * shows its own inline "please choose product options" notice linking to the
 * product page, rather than adding the wrong variant. An out-of-stock product
 * degrades the same way, via WooCommerce's own stock-check error. Neither case
 * is a broken button — just a WooCommerce notice standing in for the disabled
 * state a real stock/type lookup would have produced.
 *
 * {{productId}} is the WooCommerce post id — use it for anything the storefront
 * acts on. {{id}} is the search index's internal key and is no good here.
 */
function semantix_bt_card_template() {
	// The theme's own mobile add-to-cart icon (Vibes prints it on every card; phones hide the other button).
	$bag = esc_url( get_template_directory_uri() . '/assets/images/shopping-bag.svg' );
	return <<<HTML
<div class="product-col">
  <div class="product-item product type-product post-{{productId}} status-publish {{#outOfStock}}outofstock{{/outOfStock}}{{^outOfStock}}instock{{/outOfStock}} shipping-taxable purchasable"
       data-semantix-ai="1"
       data-semantix-pid="{{productId}}">
    <div class="simple_product product_type">
      <div class="variations">

        <div class="matat-wishlist-button-wrap woocommerce wish_product_{{productId}}">
          <a role="button" class="matat-wishlist-button matat-wishlist-action btn-add-wishlist" data-product_id="{{productId}}">
            <i class="icon-heart-o"></i>
            <span class="sr-only">Add wishlist</span>
          </a>
        </div>

        <div class="product-img">
          {{stockBadge}}{{storeLabels}}{{saleBadge}}
          <a href="{{url}}" title="{{name}}">
            <span class="normal-image">
              <img width="1000" height="1000" src="{{image}}" class="attachment-full size-full wvs-archive-product-image" alt="{{name}}" decoding="async" loading="lazy" />
            </span>
          </a>
          {{^outOfStock}}
          <div class="product-vars">
            <a href="{{url}}?add-to-cart={{productId}}" class="product_type_simple add_to_cart_button ajax_add_to_cart d-md-flex align-items-center justify-content-center" data-quantity="1" data-product_id="{{productId}}" title="הוספה לסל" rel="nofollow">הוספה לסל<i class="icon-plus"></i></a>
          </div>
          {{/outOfStock}}
        </div>

        <div class="product-detail">
          {{^outOfStock}}
          <a href="javascript:void(0);" class="btn-icon-var trigger_add_to_cart_without_sizes product_type_simple add_to_cart_button ajax_add_to_cart" title="הוספה לסל" data-id="{{productId}}">
            <img src="{$bag}" alt="">
          </a>
          {{/outOfStock}}
          <h2 class="product-title woocommerce-loop-product__title"><a href="{{url}}">{{name}}</a></h2>

          <span class="price">
            {{#onSale}}
            <del><span class="woocommerce-Price-amount amount"><bdi><span class="woocommerce-Price-currencySymbol">&#8362;</span>{{price}}</bdi></span></del>
            <ins><span class="woocommerce-Price-amount amount"><bdi><span class="woocommerce-Price-currencySymbol">&#8362;</span>{{salePrice}}</bdi></span></ins>
            {{/onSale}}
            {{^onSale}}
            <span class="woocommerce-Price-amount amount">
              <bdi><span class="woocommerce-Price-currencySymbol">&#8362;</span>{{price}}</bdi>
            </span>
            {{/onSale}}
          </span>

          {{^outOfStock}}
          <a href="{{url}}?add-to-cart={{productId}}" data-quantity="1" class="button product_type_simple add_to_cart_button ajax_add_to_cart" data-product_id="{{productId}}" aria-label="הוספה לעגלת הקניות: {{name}}" rel="nofollow" data-success_message="הפריט &quot;{{name}}&quot; נוסף לעגלת הקניות">הוספה לסל</a>
          {{/outOfStock}}
          {{#outOfStock}}
          <a href="{{url}}" class="button product_type_simple" aria-label="קראו עוד על &quot;{{name}}&quot;" rel="nofollow">קרא עוד</a>
          {{/outOfStock}}
        </div>

      </div>
    </div>
  </div>
</div>
HTML;
}

/**
 * Where the store renders its own product cards by id: the wc-ajax endpoint of the
 * semantix-beautics-cards plugin. Empty (template cards) when that plugin is not active.
 */
function semantix_bt_store_cards_url() {
	$url = '';
	if ( function_exists( 'semantix_btc_endpoint' ) && class_exists( 'WC_AJAX' ) ) {
		$url = WC_AJAX::get_endpoint( 'semantix_cards' );
	}
	return (string) apply_filters( 'semantix_bt_store_cards_url', $url );
}

/**
 * The bundled product placeholder, used when a result has no image.
 */
function semantix_bt_placeholder_image() {
	return SEMANTIX_BT_URL . 'assets/semantix-no-image.png';
}

/**
 * WooCommerce may not be active; fall back to the shekel sign.
 */
function semantix_bt_currency_symbol() {
	if ( function_exists( 'get_woocommerce_currency_symbol' ) ) {
		return html_entity_decode( get_woocommerce_currency_symbol() );
	}
	return '₪';
}

/* Catalog push sync: product mapper, batch walker, REST routes, change queue. */
require_once SEMANTIX_BT_PATH . 'sync.php';
require_once SEMANTIX_BT_PATH . 'conversation-log.php';
require_once SEMANTIX_BT_PATH . 'messaging.php';

/* The change queue is drained hourly; a full catalog sync is run from the
 * settings screen. Both are no-ops until the sync server key is set. */
register_activation_hook( SEMANTIX_BT_FILE, 'semantix_bt_activate' );
function semantix_bt_activate() {
	semantix_bt_install_conversation_log();
	if ( ! wp_next_scheduled( 'semantix_bt_process_queue_event' ) ) {
		wp_schedule_event( time() + 120, 'hourly', 'semantix_bt_process_queue_event' );
	}
}

register_deactivation_hook( SEMANTIX_BT_FILE, 'semantix_bt_deactivate' );
function semantix_bt_deactivate() {
	wp_clear_scheduled_hook( 'semantix_bt_process_queue_event' );
	wp_clear_scheduled_hook( 'semantix_bt_attr_sweep' );
}

/**
 * Merge stored options over defaults.
 */
function semantix_bt_get_options() {
	$stored = get_option( 'semantix_bt_options', array() );
	if ( ! is_array( $stored ) ) {
		$stored = array();
	}
	$options = wp_parse_args( $stored, semantix_bt_defaults() );
	// Settings saved before 1.8.0 (no ac_enabled key yet) carry the suggestion-click
	// choice from when the dropdown was switched off: "run the full search". Until
	// the settings screen is saved again, a suggestion opens its product instead.
	if ( $stored && ! array_key_exists( 'ac_enabled', $stored ) ) {
		$options['click_action'] = 'url';
	}
	// Upgrade the former WooCommerce placeholder automatically while preserving
	// genuinely custom fallback URLs selected by an administrator.
	if ( empty( $options['fallback_image'] ) || false !== strpos( $options['fallback_image'], 'woocommerce-placeholder' ) ) {
		$options['fallback_image'] = semantix_bt_placeholder_image();
	}
	return $options;
}

/**
 * (key, html) rows -> a key => html map, the shape the JS looks templates up by.
 *
 * @param array $rows Rows shaped like semantix_bt_defaults()['special_labels'].
 * @return array<string,string>
 */
function semantix_bt_special_labels_map( $rows ) {
	$map = array();
	foreach ( (array) $rows as $row ) {
		if ( ! empty( $row['key'] ) ) {
			$map[ $row['key'] ] = $row['html'] ?? '';
		}
	}
	return $map;
}

/* -------------------------------------------------------------------------
 * Front-end: enqueue assets and pass config to JS.
 * ---------------------------------------------------------------------- */

add_action( 'wp_enqueue_scripts', 'semantix_bt_enqueue' );
function semantix_bt_enqueue() {
	$opts = semantix_bt_get_options();

	if ( empty( $opts['enabled'] ) || empty( $opts['api_base'] ) ) {
		return;
	}

	semantix_bt_enqueue_profile( $opts );

	/* Commerce attribution has to run site-wide: a shopper searches on one page,
	 * adds the selected item from its product page, then checks out elsewhere. */
	if ( class_exists( 'WooCommerce' ) && ! empty( $opts['track_clicks'] ) ) {
		$product_id   = '';
		$product_name = '';
		$variation_parents = array();
		if ( function_exists( 'is_product' ) && is_product() && function_exists( 'wc_get_product' ) ) {
			$product = wc_get_product( get_queried_object_id() );
			if ( $product ) {
				$product_id   = (string) $product->get_id();
				$product_name = $product->get_name();
				if ( $product->is_type( 'variable' ) ) {
					foreach ( $product->get_children() as $variation_id ) {
						$variation_parents[ (string) $variation_id ] = $product_id;
					}
				}
			}
		}
		if ( function_exists( 'WC' ) && WC()->cart ) {
			foreach ( WC()->cart->get_cart() as $cart_item ) {
				if ( ! empty( $cart_item['variation_id'] ) ) {
					$variation_parents[ (string) $cart_item['variation_id'] ] = (string) $cart_item['product_id'];
				}
			}
		}

		wp_enqueue_script(
			'semantix-bt-commerce-tracking',
			SEMANTIX_BT_URL . 'assets/semantix-commerce-tracking.js',
			array(),
			SEMANTIX_BT_VERSION,
			true
		);

		wp_localize_script(
			'semantix-bt-commerce-tracking',
			'SemantixCommerceTracking',
			array(
				'apiBase'     => rtrim( $opts['api_base'], '/' ),
				'apiKey'      => $opts['api_key'],
				'platform'    => 'woocommerce',
				'siteUrl'     => home_url( '/' ),
				'currency'    => function_exists( 'get_woocommerce_currency' ) ? get_woocommerce_currency() : 'ILS',
				'productId'   => $product_id,
				'productName' => $product_name,
				'variationParents' => (object) $variation_parents,
				'serverCartTracking' => true,
			)
		);
	}

	// Suggestions under the header search field, in place of the theme's own.
	if ( ! empty( $opts['ac_enabled'] ) ) {
		wp_enqueue_style(
			'semantix-bt-ac',
			SEMANTIX_BT_URL . 'assets/semantix-autocomplete.css',
			array(),
			SEMANTIX_BT_VERSION
		);

		wp_enqueue_script(
			'semantix-bt-ac',
			SEMANTIX_BT_URL . 'assets/semantix-autocomplete.js',
			array(),
			SEMANTIX_BT_VERSION,
			true
		);

		wp_localize_script(
			'semantix-bt-ac',
			'SemantixAC',
			array(
				'apiBase'       => rtrim( $opts['api_base'], '/' ),
				'apiKey'        => $opts['api_key'],
				'selector'      => $opts['selector'],
				'minChars'      => (int) $opts['min_chars'],
				'debounce'      => (int) $opts['debounce'],
				'maxHeight'     => (int) $opts['max_height'],
				'widthMode'     => $opts['width_mode'],
				'fixedWidth'    => (int) $opts['fixed_width'],
				'offset'        => (int) $opts['offset'],
				'currency'      => $opts['currency'],
				'priceDecimals' => $opts['price_decimals'],
				'saleLabelText' => $opts['sale_label_text'],
				'clickAction'   => $opts['click_action'],
				'newTab'        => (int) $opts['new_tab'],
				'headerLabel'   => $opts['header_label'],
				// Same arguments the theme's own search form submits, so a full search
				// from the dropdown lands on the product results page.
				'searchUrl'     => add_query_arg( 'post_type', 'product', home_url( '/' ) ),
				'silenceNative' => 1,
				'nativeHide'    => $opts['native_hide_selector'],
				'trackClicks'   => (int) $opts['track_clicks'],
				'clickSource'   => $opts['click_source'],
				'platform'      => class_exists( 'WooCommerce' ) ? 'woocommerce' : 'wordpress',
			)
		);
	}

	/* ---- Search rescue (only for empty WooCommerce product searches) ---- */
	global $wp_query;
	$post_type = $wp_query instanceof WP_Query ? $wp_query->get( 'post_type' ) : null;
	$is_product_search = 'product' === $post_type || ( is_array( $post_type ) && in_array( 'product', $post_type, true ) );
	$is_empty_search   = $wp_query instanceof WP_Query && 0 === (int) $wp_query->post_count;

	$search_mode = $opts['search_mode'] ?? ( empty( $opts['search_enabled'] ) ? 'off' : 'zero' );

	/* Native-result analytics. The takeover script below owns any page it replaces
	 * and its AI-card clicks; this small tracker covers searches for which
	 * WooCommerce already rendered products. */
	if ( class_exists( 'WooCommerce' ) && is_search() && $is_product_search && ! $is_empty_search && 'all' !== $search_mode ) {
		wp_enqueue_script(
			'semantix-bt-tracking',
			SEMANTIX_BT_URL . 'assets/semantix-tracking.js',
			array(),
			SEMANTIX_BT_VERSION,
			true
		);

		wp_localize_script(
			'semantix-bt-tracking',
			'SemantixTracking',
			array(
				'apiBase' => rtrim( $opts['api_base'], '/' ),
				'apiKey'  => $opts['api_key'],
				'query'   => get_search_query(),
				'userId'  => get_current_user_id() ?: '',
				'platform' => 'woocommerce',
			)
		);
	}

	if (
		'off' === $search_mode ||
		! class_exists( 'WooCommerce' ) ||
		! is_search() ||
		! $is_product_search ||
		( 'zero' === $search_mode && ! $is_empty_search )
	) {
		return;
	}

	$card_template = trim( $opts['card_template'] ) !== '' ? $opts['card_template'] : semantix_bt_card_template();

	wp_enqueue_style(
		'semantix-bt-search',
		SEMANTIX_BT_URL . 'assets/semantix-search.css',
		array(),
		SEMANTIX_BT_VERSION
	);

	// Loaded after the shared stylesheet so it can neutralise the generic chrome.
	wp_enqueue_style(
		'semantix-bt-theme',
		SEMANTIX_BT_URL . 'assets/semantix-beautics.css',
		array( 'semantix-bt-search' ),
		SEMANTIX_BT_VERSION
	);

	wp_enqueue_script(
		'semantix-bt-search',
		SEMANTIX_BT_URL . 'assets/semantix-search.js',
		array(),
		SEMANTIX_BT_VERSION,
		true
	);

	wp_localize_script(
		'semantix-bt-search',
		'SemantixSearch',
		array(
			'apiBase'          => rtrim( $opts['api_base'], '/' ),
			'apiKey'           => $opts['api_key'],
			'query'            => get_search_query(),
			'context'          => $opts['search_context'],
			'contentSelector'  => $opts['content_selector'],
			'cardTemplate'     => $card_template,
			// The store's own cards (plugin semantix-beautics-cards); the template above is the fallback.
			'storeCardsUrl'    => semantix_bt_store_cards_url(),
			'storeCardsTimeout' => 3000,
			'gridClass'        => $opts['grid_class'],
			'priceDecimals'    => $opts['price_decimals'],
			'specialLabelTemplates' => semantix_bt_special_labels_map( $opts['special_labels'] ),
			'saleLabelText'    => $opts['sale_label_text'],
			'stockLabelText'   => $opts['stock_label_text'],
			// Store labels arrive as text in each result's `badges` (scanned from the shop grid by the studio); this is
			// the theme's markup they are drawn in. {{text}} is the label text, escaped.
			'storeLabelTemplate' => apply_filters( 'semantix_bt_store_label_template', '<span class="custom-label semantix-store-label">{{text}}</span>' ),
			'fallbackImage'    => $opts['fallback_image'],
			'trackClicks'      => (int) $opts['track_clicks'],
			'clickSource'      => $opts['click_source'],
			'userId'           => get_current_user_id() ?: '',
			'platform'         => class_exists( 'WooCommerce' ) ? 'woocommerce' : 'wordpress',
			'loadingText'      => $opts['loading_text'],
			'noResultsText'    => $opts['no_results_text'],
			'loadMoreText'     => $opts['load_more_text'],
			'resultsCountText' => $opts['results_count_text'],
			'nativeZero'       => $is_empty_search ? 1 : 0,
			'conversationLogUrl' => rest_url( 'semantix-beautics/v1/conversation' ),
		)
	);
}

/* -------------------------------------------------------------------------
 * No flash of the theme's own results.
 * WooCommerce renders its native grid into the page HTML; the takeover script
 * runs from the footer, so until then a shopper saw the native products for a
 * moment. From the first paint the grid is hidden (only while JS runs: the class
 * is set by script, and dropped after 8 s whatever happens), and the /search
 * request starts here in <head>, in parallel with the page load, instead of
 * after DOMContentLoaded.
 * ---------------------------------------------------------------------- */

function semantix_bt_takeover_active() {
	$opts = semantix_bt_get_options();
	if ( empty( $opts['enabled'] ) || empty( $opts['api_base'] ) || ! class_exists( 'WooCommerce' ) || ! is_search() ) {
		return false;
	}
	global $wp_query;
	if ( ! ( $wp_query instanceof WP_Query ) ) {
		return false;
	}
	$post_type = $wp_query->get( 'post_type' );
	$is_product_search = 'product' === $post_type || ( is_array( $post_type ) && in_array( 'product', $post_type, true ) );
	$search_mode = $opts['search_mode'] ?? ( empty( $opts['search_enabled'] ) ? 'off' : 'zero' );
	if ( 'off' === $search_mode || ! $is_product_search || '' === trim( get_search_query( false ) ) ) {
		return false;
	}
	return 'all' === $search_mode || 0 === (int) $wp_query->post_count;
}

add_action( 'wp_head', 'semantix_bt_print_takeover_head', 1 );
function semantix_bt_print_takeover_head() {
	if ( ! semantix_bt_takeover_active() ) {
		return;
	}
	$opts     = semantix_bt_get_options();
	$selector = trim( str_replace( array( '<', '>', '{', '}' ), '', (string) $opts['content_selector'] ) );
	if ( '' === $selector ) {
		$selector = '.shop-products-holder';
	}
	$early = array(
		'apiBase' => rtrim( $opts['api_base'], '/' ),
		'apiKey'  => $opts['api_key'],
		'query'   => trim( get_search_query( false ) ),
		'context' => $opts['search_context'],
	);
	?>
<style id="semantix-bt-pending">
html.semantix-sr-pending <?php echo $selector; // phpcs:ignore WordPress.Security.EscapeOutput -- stripped above. ?>{visibility:hidden!important;min-height:60vh}
html.semantix-sr-pending .woocommerce-pagination,html.semantix-sr-pending .woocommerce-info{visibility:hidden!important}
</style>
<script id="semantix-bt-early">
(function(){var d=document.documentElement;d.classList.add('semantix-sr-pending');
window.__semantixRevealNative=function(){d.classList.remove('semantix-sr-pending');};
setTimeout(window.__semantixRevealNative,8000);
var C=<?php echo wp_json_encode( $early ); ?>;if(!C.query||!window.fetch){return;}
try{var re=/^vis-[A-Za-z0-9-]{8,180}$/,c=[];try{c.push(localStorage.getItem('semantix_visitor_id'),localStorage.getItem('semantix_session_id'));}catch(e){}
var m=document.cookie.match('(?:^|; *)semantix_sid=([^;]*)');c.push(m?decodeURIComponent(m[1]):null);
var id=c.filter(function(v){return re.test(v||'');})[0]||('vis-'+Date.now()+'-'+Math.random().toString(36).substr(2,9));
window.__semantixVisitorId=id;
var b={query:C.query,session_id:id,modern:true};if(C.context){b.context=C.context;}
var h={'Content-Type':'application/json'};if(C.apiKey){h['X-API-Key']=C.apiKey;}
window.__semantixEarlySearch={query:C.query,session_id:id,response:fetch(C.apiBase+'/search',{method:'POST',headers:h,body:JSON.stringify(b)})};
}catch(e){}})();
</script>
	<?php
}

/* -------------------------------------------------------------------------
 * Server-side completed-order tracking.
 * ---------------------------------------------------------------------- */

add_action( 'woocommerce_checkout_create_order', 'semantix_bt_attach_order_attribution', 20, 2 );
add_action( 'woocommerce_init', 'semantix_bt_capture_attribution', 20 );
add_action( 'woocommerce_cart_loaded_from_session', 'semantix_bt_capture_attribution', 20 );
add_action( 'woocommerce_store_api_checkout_update_order_from_request', 'semantix_bt_attach_order_attribution', 20, 2 );
add_action( 'woocommerce_add_to_cart', 'semantix_bt_track_sitewide_add_to_cart', 20, 6 );
add_action( 'woocommerce_thankyou', 'semantix_bt_track_order_completed', 20, 1 );
add_action( 'woocommerce_payment_complete', 'semantix_bt_track_order_completed', 20, 1 );
add_action( 'woocommerce_order_status_processing', 'semantix_bt_track_order_completed', 20, 1 );
add_action( 'woocommerce_order_status_completed', 'semantix_bt_track_order_completed', 20, 1 );
add_action( 'template_redirect', 'semantix_bt_maybe_track_order_received', 20 );
add_action( 'template_redirect', 'semantix_bt_link_account_session', 30 );
add_action( 'semantix_bt_attr_sweep', 'semantix_bt_attr_sweep' );
add_action( 'init', 'semantix_bt_schedule_attr_sweep' );

/**
 * Read and sanitise one first-party tracking cookie.
 */
function semantix_bt_tracking_cookie( $name ) {
	if ( ! isset( $_COOKIE[ $name ] ) || ! is_string( $_COOKIE[ $name ] ) ) {
		return '';
	}
	return sanitize_text_field( wp_unslash( $_COOKIE[ $name ] ) );
}

/**
 * Which engine ran the last search and which products were opened from Semantix
 * results (set by the search scripts). Falls back to the cart session so quick-buy
 * and payment redirects keep it. Returns array( engine, ids ); engine is
 * 'semantix' | 'native' | 'unknown' (a search with no engine recorded) | ''.
 */
function semantix_bt_attribution_context( $query ) {
	$wc_session = function_exists( 'WC' ) && WC() ? WC()->session : null;
	$engine = semantix_bt_tracking_cookie( 'semantix_engine' );
	$raw    = semantix_bt_tracking_cookie( 'semantix_attr_ids' );
	if ( ! $engine && $wc_session ) {
		$engine = (string) $wc_session->get( 'semantix_bt_engine', '' );
	}
	if ( ! $raw && $wc_session ) {
		$raw = (string) $wc_session->get( 'semantix_bt_attr_ids', '' );
	}
	$engine = in_array( $engine, array( 'semantix', 'native' ), true ) ? $engine : ( $query ? 'unknown' : '' );
	$ids    = array_values( array_unique( array_filter( array_map( 'absint', explode( ',', $raw ) ) ) ) );
	$ids    = array_slice( $ids, -30 );
	if ( $wc_session ) {
		$wc_session->set( 'semantix_bt_engine', 'unknown' === $engine ? '' : $engine );
		$wc_session->set( 'semantix_bt_attr_ids', implode( ',', $ids ) );
	}
	return array( 'engine' => $engine, 'ids' => $ids );
}

/** Keep browser attribution in the cart session across quick-buy and payment redirects. */
function semantix_bt_capture_attribution() {
	$opts = semantix_bt_get_options();
	if ( empty( $opts['enabled'] ) || empty( $opts['track_clicks'] ) ) {
		return array( 'session' => '', 'query' => '' );
	}
	$wc_session = function_exists( 'WC' ) && WC() ? WC()->session : null;
	$session = semantix_bt_tracking_cookie( 'semantix_sid' );
	$query = semantix_bt_tracking_cookie( 'semantix_last_search' );
	if ( ! preg_match( '/^vis-[A-Za-z0-9-]{8,180}$/', $session ) ) {
		$session = isset( $_POST['semantix_session_id'] ) && is_string( $_POST['semantix_session_id'] )
			? sanitize_text_field( wp_unslash( $_POST['semantix_session_id'] ) ) : '';
	}
	if ( ! $query && isset( $_POST['semantix_search_query'] ) && is_string( $_POST['semantix_search_query'] ) ) {
		$query = sanitize_text_field( wp_unslash( $_POST['semantix_search_query'] ) );
	}
	$stored_session = $wc_session ? (string) $wc_session->get( 'semantix_bt_session_id', '' ) : '';
	if ( ! preg_match( '/^vis-[A-Za-z0-9-]{8,180}$/', $session ) ) {
		$session = preg_match( '/^vis-[A-Za-z0-9-]{8,180}$/', $stored_session ) ? $stored_session : '';
	}
	if ( $session && ! headers_sent() && function_exists( 'wc_setcookie' ) && semantix_bt_tracking_cookie( 'semantix_sid' ) !== $session ) {
		wc_setcookie( 'semantix_sid', $session, time() + YEAR_IN_SECONDS, is_ssl(), false );
		$_COOKIE['semantix_sid'] = $session;
	}
	if ( $wc_session && $session ) {
		// Never attach a previous visitor's query when the browser identity changes.
		if ( $stored_session && $stored_session !== $session ) {
			$wc_session->set( 'semantix_bt_search_query', '' );
		}
		$wc_session->set( 'semantix_bt_session_id', $session );
		if ( $query ) {
			$wc_session->set( 'semantix_bt_search_query', substr( $query, 0, 500 ) );
		} else {
			$query = (string) $wc_session->get( 'semantix_bt_search_query', '' );
		}
	}
	return array( 'session' => $session, 'query' => substr( $query, 0, 500 ) );
}

/**
 * 1.15.0: a signed-in customer's details for their browser session, sent
 * server-side once per session (never printed into the page). Non-blocking, so
 * the page never waits on it.
 */
function semantix_bt_link_account_session() {
	if ( is_admin() || wp_doing_ajax() || ! is_user_logged_in() ) {
		return;
	}
	$opts = semantix_bt_get_options();
	if ( empty( $opts['enabled'] ) || empty( $opts['track_clicks'] ) || empty( $opts['api_base'] ) ) {
		return;
	}
	$session = semantix_bt_tracking_cookie( 'semantix_sid' );
	if ( ! preg_match( '/^vis-[A-Za-z0-9-]{8,180}$/', $session ) ) {
		return;
	}
	$user_id = get_current_user_id();
	if ( get_user_meta( $user_id, '_semantix_bt_linked_session', true ) === $session ) {
		return;
	}
	$user  = wp_get_current_user();
	$email = $user->user_email;
	$first = $user->first_name;
	$phone = '';
	if ( class_exists( 'WC_Customer' ) ) {
		try {
			$customer = new WC_Customer( $user_id );
			$email    = $customer->get_billing_email() ? $customer->get_billing_email() : $email;
			$first    = $customer->get_billing_first_name() ? $customer->get_billing_first_name() : $first;
			$phone    = $customer->get_billing_phone();
		} catch ( Exception $e ) {
			// Fall back to the WordPress account fields.
		}
	}
	if ( ! $email && ! $phone ) {
		return;
	}
	update_user_meta( $user_id, '_semantix_bt_linked_session', $session );
	$headers = array( 'Content-Type' => 'application/json' );
	if ( ! empty( $opts['api_key'] ) ) {
		$headers['X-API-Key'] = $opts['api_key'];
	}
	wp_remote_post(
		rtrim( $opts['api_base'], '/' ) . '/concierge/identify',
		array(
			'timeout'  => 2,
			'blocking' => false,
			'headers'  => $headers,
			'body'     => wp_json_encode(
				array(
					'session_id' => $session,
					'user_id'    => (string) $user_id,
					'customer'   => array( 'email' => $email, 'first_name' => $first, 'phone' => $phone ),
				)
			),
		)
	);
}

/** Catalog sync indexes parent WooCommerce products, not variation IDs. */
function semantix_bt_analytics_product_id( $product_id ) {
	$product_id = absint( $product_id );
	return $product_id ? 'woo_product_' . $product_id : '';
}

/**
 * Report successful WooCommerce add-to-cart actions. The browser only persists
 * attribution; this hook owns the event to avoid duplicate/failed-intent carts.
 */
function semantix_bt_track_sitewide_add_to_cart( $cart_item_key, $product_id, $quantity, $variation_id = 0, $variation = array(), $cart_item_data = array() ) {
	$opts = semantix_bt_get_options();
	if ( empty( $opts['enabled'] ) || empty( $opts['track_clicks'] ) || empty( $opts['api_base'] ) ) {
		return;
	}

	$attribution = semantix_bt_capture_attribution();
	$query      = $attribution['query'];
	$session    = $attribution['session'];
	$context    = semantix_bt_attribution_context( $query );
	$tracked_id = $variation_id ? $variation_id : $product_id;
	$product    = function_exists( 'wc_get_product' ) ? wc_get_product( $tracked_id ) : null;
	$document   = array(
		'event_type'         => 'add_to_cart',
		'search_query'       => $query ? substr( $query, 0, 500 ) : null,
		'attribution_source' => $query ? 'search' : 'sitewide',
		'search_engine'      => $context['engine'] ? $context['engine'] : null,
		'semantix_attributed' => in_array( absint( $product_id ), $context['ids'], true ),
		'session_id'         => preg_match( '/^vis-[A-Za-z0-9-]{8,180}$/', $session ) ? $session : null,
		'product_id'         => semantix_bt_analytics_product_id( $product_id ),
		'product_name'       => $product ? $product->get_name() : null,
		'quantity'           => max( 1, (int) $quantity ),
		'price'              => $product ? (float) $product->get_price() : null,
		'currency'           => function_exists( 'get_woocommerce_currency' ) ? get_woocommerce_currency() : null,
		'source'             => 'woocommerce_add_to_cart',
		'platform'           => 'woocommerce',
		'site_url'           => home_url( '/' ),
		'timestamp'          => gmdate( 'c' ),
	);

	semantix_bt_queue_datalayer_cart( $cart_item_key, $product_id, $variation_id, $document );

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
}

/**
 * Persist browser attribution on the order for classic and block checkout.
 */
function semantix_bt_attach_order_attribution( $order, $request = null ) {
	if ( ! is_a( $order, 'WC_Order' ) ) {
		return;
	}
	$attribution = semantix_bt_capture_attribution();
	$query   = $attribution['query'];
	$session = $attribution['session'];
	$existing_session = (string) $order->get_meta( '_semantix_bt_session_id' );
	if ( preg_match( '/^vis-[A-Za-z0-9-]{8,180}$/', $existing_session ) && $existing_session !== $session ) {
		return; // An existing order owns its attribution, including payment retries.
	}
	if ( $query ) {
		$order->update_meta_data( '_semantix_bt_search_query', substr( $query, 0, 500 ) );
	}
	$context = semantix_bt_attribution_context( $query );
	if ( $context['engine'] ) {
		$order->update_meta_data( '_semantix_bt_engine', $context['engine'] );
	}
	if ( $context['ids'] ) {
		$order->update_meta_data( '_semantix_bt_attr_ids', implode( ',', $context['ids'] ) );
	}
	if ( preg_match( '/^vis-[A-Za-z0-9-]{8,180}$/', $session ) ) {
		$order->update_meta_data( '_semantix_bt_session_id', $session );
	}
}

/**
 * Catch block Order Confirmation pages, which do not always fire the legacy
 * woocommerce_thankyou template hook.
 */
function semantix_bt_maybe_track_order_received() {
	if ( is_admin() || ! function_exists( 'is_order_received_page' ) || ! is_order_received_page() ) {
		return;
	}
	$order_id = absint( get_query_var( 'order-received' ) );
	if ( ! $order_id && isset( $_GET['order'] ) ) {
		$order_id = absint( wp_unslash( $_GET['order'] ) );
	}
	if ( $order_id ) {
		semantix_bt_track_order_completed( $order_id );
	}
}

/**
 * Report every completed order once. Search attribution is optional; Woo order
 * meta is used for deduplication so this works with classic storage and HPOS.
 */
function semantix_bt_track_order_completed( $order_id ) {
	$opts = semantix_bt_get_options();
	if ( ! $order_id || empty( $opts['enabled'] ) || empty( $opts['track_clicks'] ) || empty( $opts['api_base'] ) || ! function_exists( 'wc_get_order' ) ) {
		return;
	}

	$order = wc_get_order( $order_id );
	if ( ! $order || ! $order->is_paid() || $order->get_meta( '_semantix_bt_purchase_tracked' ) ) {
		return;
	}

	$query = (string) $order->get_meta( '_semantix_bt_search_query' );

	$session = (string) $order->get_meta( '_semantix_bt_session_id' );
	if ( ! preg_match( '/^vis-[A-Za-z0-9-]{8,180}$/', $session ) ) {
		$session = null;
	}

	$items = array();
	foreach ( $order->get_items() as $item ) {
		$items[] = array(
			'product_id'   => semantix_bt_analytics_product_id( $item->get_product_id() ),
			'product_name' => $item->get_name(),
			'quantity'     => (int) $item->get_quantity(),
			'price'        => (float) $order->get_line_total( $item, false, false ),
		);
	}

	$document = array(
		'event_type'         => 'checkout_completed',
		'original_event_type' => 'purchase',
		'search_query'       => $query ? substr( $query, 0, 500 ) : null,
		'attribution_source' => $query ? 'search' : 'sitewide',
		'session_id'         => $session,
		'order_id'           => (string) $order->get_id(),
		'order_total'        => (float) $order->get_total(),
		'currency'           => $order->get_currency(),
		'items'              => $items,
		'order_created'      => $order->get_date_created() ? $order->get_date_created()->date( 'c' ) : null,
		// 1.18.0: where the buyer came from and which city they buy from.
		'attribution'        => semantix_bt_order_attribution( $order ),
		'buyer_location'     => semantix_bt_order_location( $order ),
		// 1.19.0: the marketing checkbox, when shown and ticked (proof of consent).
		'marketing_consent'  => function_exists( 'semantix_bt_order_marketing_consent' ) ? semantix_bt_order_marketing_consent( $order ) : null,
		// 1.15.0: who bought, so the session's searches and concierge
		// conversations are tied to the customer. Server-side only.
		'customer'           => array(
			'email'      => $order->get_billing_email(),
			'first_name' => $order->get_billing_first_name(),
			'phone'      => $order->get_billing_phone(),
		),
		'source'             => 'woocommerce_order_completed',
		'platform'           => 'woocommerce',
		'site_url'           => home_url( '/' ),
		'page_url'           => home_url( add_query_arg( array(), isset( $_SERVER['REQUEST_URI'] ) ? wp_unslash( $_SERVER['REQUEST_URI'] ) : '' ) ),
		'timestamp'          => gmdate( 'c' ),
	);

	$headers = array( 'Content-Type' => 'application/json' );
	if ( ! empty( $opts['api_key'] ) ) {
		$headers['X-API-Key'] = $opts['api_key'];
	}
	$response = wp_remote_post(
		rtrim( $opts['api_base'], '/' ) . '/search-to-cart',
		array(
			'timeout' => 5,
			'headers' => $headers,
			'body'    => wp_json_encode(
				array(
					'document' => $document,
					'site_url' => home_url( '/' ),
					'platform' => 'woocommerce',
				)
			),
		)
	);

	if ( ! is_wp_error( $response ) ) {
		$code = wp_remote_retrieve_response_code( $response );
		if ( $code >= 200 && $code < 300 ) {
			$order->update_meta_data( '_semantix_bt_purchase_tracked', gmdate( 'c' ) );
			semantix_bt_mark_attribution_sent( $order, $document );
			$order->save();
		}
	}
}

/* -------------------------------------------------------------------------
 * 1.18.0: campaign source and buyer city (same as Garmin plugin 1.4.9).
 * WooCommerce Order Attribution stores on every order the visit that led to
 * it: source type, referrer, UTM fields, landing page, pages and visits. We
 * read that meta and send it with checkout_completed. Nothing new runs in the
 * browser. Landing page and referrer lose their query string except utm_*
 * fields; ad click ids (gclid, fbclid…) are kept only as their names, never
 * their values. Location = billing / shipping city and country only.
 * Orders that were reported before 1.18.0 (up to 90 days back) are sent once
 * as event order_attribution (event_id attr-<order>) by an hourly sweep.
 * ---------------------------------------------------------------------- */

/** Ad click-id parameter names reported by name only. */
function semantix_bt_click_id_names() {
	return array( 'gclid', 'gbraid', 'wbraid', 'gad_source', 'fbclid', 'ttclid', 'msclkid', 'li_fat_id', 'twclid', 'sccid', 'epik' );
}

/**
 * A URL cut down to scheme, host, path and its utm_* parameters.
 * Returns [ url, click id names found ].
 */
function semantix_bt_clean_attribution_url( $url ) {
	$url = trim( (string) $url );
	if ( '' === $url || '(none)' === $url ) {
		return array( null, array() );
	}
	$parts = wp_parse_url( $url );
	if ( ! is_array( $parts ) || empty( $parts['host'] ) ) {
		return array( substr( sanitize_text_field( $url ), 0, 120 ), array() );
	}
	$clean = ( isset( $parts['scheme'] ) ? $parts['scheme'] : 'https' ) . '://' . strtolower( $parts['host'] ) . ( isset( $parts['path'] ) ? $parts['path'] : '/' );
	$kept  = array();
	$ids   = array();
	if ( ! empty( $parts['query'] ) ) {
		parse_str( $parts['query'], $params );
		foreach ( (array) $params as $key => $value ) {
			$key = strtolower( (string) $key );
			if ( in_array( $key, semantix_bt_click_id_names(), true ) ) {
				$ids[] = $key;
			} elseif ( 0 === strpos( $key, 'utm_' ) && is_scalar( $value ) ) {
				$kept[ $key ] = substr( (string) $value, 0, 200 );
			}
		}
	}
	if ( $kept ) {
		$clean .= '?' . http_build_query( $kept );
	}
	return array( substr( $clean, 0, 500 ), $ids );
}

/** The order's WooCommerce Order Attribution data, or null when it has none. */
function semantix_bt_order_attribution( $order ) {
	if ( ! method_exists( $order, 'get_meta_data' ) ) {
		return null;
	}
	$prefix = '_wc_order_attribution_';
	$raw    = array();
	foreach ( $order->get_meta_data() as $meta ) {
		$data = $meta->get_data();
		$key  = (string) $data['key'];
		if ( 0 !== strpos( $key, $prefix ) || ! is_scalar( $data['value'] ) ) {
			continue;
		}
		$raw[ substr( $key, strlen( $prefix ) ) ] = trim( (string) $data['value'] );
	}
	if ( ! $raw ) {
		return null;
	}

	$out = array();
	// Text fields as WooCommerce stores them ('(none)' means empty there).
	$fields = array( 'source_type', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id', 'utm_source_platform', 'utm_creative_format', 'utm_marketing_tactic', 'device_type', 'session_start_time' );
	foreach ( $fields as $field ) {
		if ( isset( $raw[ $field ] ) && '' !== $raw[ $field ] && '(none)' !== $raw[ $field ] ) {
			$out[ $field ] = substr( sanitize_text_field( $raw[ $field ] ), 0, 300 );
		}
	}
	foreach ( array( 'session_pages', 'session_count' ) as $field ) {
		if ( isset( $raw[ $field ] ) && is_numeric( $raw[ $field ] ) ) {
			$out[ $field ] = (int) $raw[ $field ];
		}
	}
	$click_ids = array();
	foreach ( array( 'session_entry' => 'landing_page', 'referrer' => 'referrer' ) as $field => $name ) {
		if ( isset( $raw[ $field ] ) ) {
			list( $url, $ids ) = semantix_bt_clean_attribution_url( $raw[ $field ] );
			if ( $url ) {
				$out[ $name ] = $url;
			}
			$click_ids = array_merge( $click_ids, $ids );
		}
	}
	if ( $click_ids ) {
		$out['click_ids'] = array_values( array_unique( $click_ids ) );
	}
	return $out ? $out : null;
}

/** Billing and shipping city + country, or null when the order has none. */
function semantix_bt_order_location( $order ) {
	$out = array();
	$map = array(
		'city'             => 'get_billing_city',
		'country'          => 'get_billing_country',
		'shipping_city'    => 'get_shipping_city',
		'shipping_country' => 'get_shipping_country',
	);
	foreach ( $map as $name => $method ) {
		if ( method_exists( $order, $method ) ) {
			$value = trim( (string) $order->$method() );
			if ( '' !== $value ) {
				$out[ $name ] = substr( sanitize_text_field( $value ), 0, 80 );
			}
		}
	}
	if ( isset( $out['shipping_city'], $out['city'] ) && $out['shipping_city'] === $out['city'] ) {
		unset( $out['shipping_city'] );
	}
	if ( isset( $out['shipping_country'], $out['country'] ) && $out['shipping_country'] === $out['country'] ) {
		unset( $out['shipping_country'] );
	}
	return $out ? $out : null;
}

/** An order event that carried source or city makes the backfill event unneeded. */
function semantix_bt_mark_attribution_sent( $order, $document ) {
	if ( ! empty( $document['attribution'] ) || ! empty( $document['buyer_location'] ) ) {
		$order->update_meta_data( '_semantix_bt_attr_tracked', gmdate( 'c' ) );
	}
}

/**
 * Send one order's source and city as event order_attribution (event_id
 * attr-<order>, so the server drops resends). No customer details.
 */
function semantix_bt_report_attribution( $order_id ) {
	$opts = semantix_bt_get_options();
	if ( ! $order_id || empty( $opts['enabled'] ) || empty( $opts['track_clicks'] ) || empty( $opts['api_base'] ) || ! function_exists( 'wc_get_order' ) ) {
		return false;
	}
	$order = wc_get_order( $order_id );
	if ( ! $order || ! is_a( $order, 'WC_Order' ) || $order->get_meta( '_semantix_bt_attr_tracked' ) ) {
		return false;
	}
	$attribution = semantix_bt_order_attribution( $order );
	$location    = semantix_bt_order_location( $order );
	if ( ! $attribution && ! $location ) {
		// Nothing to tell; mark it so the sweep does not reload it hourly.
		$order->update_meta_data( '_semantix_bt_attr_tracked', 'empty' );
		$order->save();
		return false;
	}
	$session = (string) $order->get_meta( '_semantix_bt_session_id' );
	$query   = (string) $order->get_meta( '_semantix_bt_search_query' );
	$created = $order->get_date_created();
	$document = array(
		'event_type'         => 'order_attribution',
		'event_id'           => 'attr-' . $order->get_id(),
		'order_id'           => (string) $order->get_id(),
		'order_status'       => $order->get_status(),
		'is_paid'            => (bool) $order->is_paid(),
		'order_total'        => (float) $order->get_total(),
		'currency'           => $order->get_currency(),
		'order_created'      => $created ? $created->date( 'c' ) : null,
		'search_query'       => $query ? substr( $query, 0, 500 ) : null,
		'session_id'         => preg_match( '/^vis-[A-Za-z0-9-]{8,180}$/', $session ) ? $session : null,
		'attribution'        => $attribution,
		'buyer_location'     => $location,
		'source'             => 'order_attribution',
		'platform'           => 'woocommerce',
		'site_url'           => home_url( '/' ),
		'timestamp'          => gmdate( 'c' ),
	);

	$headers = array( 'Content-Type' => 'application/json' );
	if ( ! empty( $opts['api_key'] ) ) {
		$headers['X-API-Key'] = $opts['api_key'];
	}
	$response = wp_remote_post(
		rtrim( $opts['api_base'], '/' ) . '/search-to-cart',
		array(
			'timeout' => 3,
			'headers' => $headers,
			'body'    => wp_json_encode(
				array(
					'document' => $document,
					'site_url' => home_url( '/' ),
					'platform' => 'woocommerce',
				)
			),
		)
	);
	if ( is_wp_error( $response ) ) {
		return false;
	}
	$code = wp_remote_retrieve_response_code( $response );
	if ( $code < 200 || $code >= 300 ) {
		return false;
	}
	$order->update_meta_data( '_semantix_bt_attr_tracked', gmdate( 'c' ) );
	$order->save();
	return true;
}

function semantix_bt_schedule_attr_sweep() {
	if ( function_exists( 'wp_next_scheduled' ) && ! wp_next_scheduled( 'semantix_bt_attr_sweep' ) ) {
		wp_schedule_event( time() + 300, 'hourly', 'semantix_bt_attr_sweep' );
	}
}

/**
 * Hourly: the last 3 days' orders whose order event carried no source (for
 * example orders that are never paid on the thank-you page), then the backfill.
 */
function semantix_bt_attr_sweep() {
	if ( ! function_exists( 'wc_get_orders' ) ) {
		return;
	}
	$ids = wc_get_orders(
		array(
			'type'         => 'shop_order',
			'limit'        => 100,
			'orderby'      => 'date',
			'order'        => 'DESC',
			'return'       => 'ids',
			'date_created' => '>' . ( time() - 3 * DAY_IN_SECONDS ),
		)
	);
	foreach ( (array) $ids as $id ) {
		semantix_bt_report_attribution( $id );
	}
	semantix_bt_attribution_backfill();
}

/**
 * Older orders (up to 90 days), walked newest to oldest, 60 per hourly run
 * and never past 20 seconds. The cursor is the oldest creation time done;
 * -1 means the backfill is finished.
 */
function semantix_bt_attribution_backfill() {
	if ( ! function_exists( 'wc_get_orders' ) ) {
		return;
	}
	$cursor = (int) get_option( 'semantix_bt_attr_backfill_cursor', 0 );
	if ( -1 === $cursor ) {
		return;
	}
	if ( ! $cursor ) {
		$cursor = time();
	}
	$floor = time() - 90 * DAY_IN_SECONDS;
	$ids   = wc_get_orders(
		array(
			'type'         => 'shop_order',
			'limit'        => 60,
			'orderby'      => 'date',
			'order'        => 'DESC',
			'return'       => 'ids',
			'date_created' => $floor . '...' . ( $cursor - 1 ),
		)
	);
	if ( empty( $ids ) ) {
		update_option( 'semantix_bt_attr_backfill_cursor', -1, false );
		return;
	}
	$started = time();
	foreach ( (array) $ids as $id ) {
		if ( time() - $started > 20 ) {
			break;
		}
		semantix_bt_report_attribution( $id );
		$order = wc_get_order( $id );
		if ( $order && $order->get_date_created() ) {
			$cursor = min( $cursor, $order->get_date_created()->getTimestamp() );
		}
	}
	update_option( 'semantix_bt_attr_backfill_cursor', $cursor, false );
}

/**
 * Leave a confirmed add in the semantix_bt_dl cookie; semantix-commerce-tracking.js
 * pushes it to the dataLayer after the add-to-cart response (AJAX, Store API) or
 * on the next page (classic form post), then clears it. At most four entries,
 * names trimmed, so the cookie stays far below browser limits.
 */
function semantix_bt_queue_datalayer_cart( $cart_item_key, $product_id, $variation_id, $document ) {
	if ( headers_sent() ) {
		return;
	}
	$queue = array();
	if ( isset( $_COOKIE['semantix_bt_dl'] ) && is_string( $_COOKIE['semantix_bt_dl'] ) ) {
		$decoded = json_decode( wp_unslash( $_COOKIE['semantix_bt_dl'] ), true );
		$queue   = is_array( $decoded ) ? $decoded : array();
	}
	$queue[] = array(
		'event_id'     => substr( md5( $cart_item_key . '|' . microtime( true ) . '|' . wp_rand() ), 0, 12 ),
		'product_id'   => (string) absint( $product_id ),
		'variation_id' => $variation_id ? (string) absint( $variation_id ) : '',
		'product_name' => $document['product_name'] ? mb_substr( (string) $document['product_name'], 0, 80 ) : null,
		'quantity'     => $document['quantity'],
		'price'        => $document['price'],
		'currency'     => $document['currency'],
		'search_query' => $document['search_query'] ? mb_substr( (string) $document['search_query'], 0, 80 ) : null,
		'session_id'   => $document['session_id'],
		'search_engine' => $document['search_engine'],
		'semantix_attributed' => $document['semantix_attributed'] ? 1 : 0,
	);
	$value = wp_json_encode( array_slice( $queue, -4 ), JSON_UNESCAPED_UNICODE );
	// rawurlencode, not setcookie's urlencode: the browser reads it with decodeURIComponent.
	setrawcookie( 'semantix_bt_dl', rawurlencode( $value ), array( 'expires' => time() + 600, 'path' => '/', 'secure' => is_ssl(), 'httponly' => false, 'samesite' => 'Lax' ) );
	$_COOKIE['semantix_bt_dl'] = wp_slash( $value );
}

/**
 * Google dataLayer: the browser scripts push every search, click, cart and
 * checkout event as semantix_<name> (carts only once Woo confirms them). A completed order is only known on the
 * server, so the order-received page prints semantix_purchase once per order.
 */
add_action( 'wp_footer', 'semantix_bt_datalayer_purchase', 20 );
function semantix_bt_datalayer_purchase() {
	$opts = semantix_bt_get_options();
	if ( empty( $opts['enabled'] ) || empty( $opts['track_clicks'] ) || ! function_exists( 'is_order_received_page' ) || ! is_order_received_page() ) {
		return;
	}
	$order_id = absint( get_query_var( 'order-received' ) );
	if ( ! $order_id && isset( $_GET['order'] ) ) {
		$order_id = absint( wp_unslash( $_GET['order'] ) );
	}
	$order = $order_id ? wc_get_order( $order_id ) : null;
	$key   = isset( $_GET['key'] ) ? wc_clean( wp_unslash( $_GET['key'] ) ) : '';
	// Only the shopper holding the order key sees it; a reload does not push again.
	if ( ! $order || ! $key || ! hash_equals( $order->get_order_key(), $key ) || $order->get_meta( '_semantix_bt_datalayer_pushed' ) ) {
		return;
	}

	$attr_ids = array_filter( array_map( 'absint', explode( ',', (string) $order->get_meta( '_semantix_bt_attr_ids' ) ) ) );
	$items    = array();
	$attributed_items = array();
	foreach ( $order->get_items() as $item ) {
		$from_semantix = in_array( absint( $item->get_product_id() ), $attr_ids, true );
		if ( $from_semantix ) {
			$attributed_items[] = (string) $item->get_product_id();
		}
		$items[] = array(
			'product_id'   => (string) $item->get_product_id(),
			'variation_id' => (string) $item->get_variation_id(),
			'product_name' => $item->get_name(),
			'quantity'     => (int) $item->get_quantity(),
			'price'        => (float) $order->get_line_total( $item, false, false ),
			'from_semantix' => $from_semantix,
		);
	}
	$engine = (string) $order->get_meta( '_semantix_bt_engine' );
	$query   = (string) $order->get_meta( '_semantix_bt_search_query' );
	$session = (string) $order->get_meta( '_semantix_bt_session_id' );
	$params  = array(
		'order_id'           => (string) $order->get_id(),
		'order_total'        => (float) $order->get_total(),
		'currency'           => $order->get_currency(),
		'paid'               => (bool) $order->is_paid(),
		'items'              => $items,
		'search_query'       => $query ? substr( $query, 0, 500 ) : null,
		'attribution_source' => $query ? 'search' : 'sitewide',
		'search_engine'      => $engine ? $engine : null,
		'semantix_attributed' => (bool) $attributed_items,
		'attributed_item_ids' => $attributed_items,
		'session_id'         => preg_match( '/^vis-[A-Za-z0-9-]{8,180}$/', $session ) ? $session : null,
	);
	$params = apply_filters( 'semantix_bt_datalayer_purchase', $params, $order );

	$order->update_meta_data( '_semantix_bt_datalayer_pushed', gmdate( 'c' ) );
	$order->save();

	echo "<script>(function(){try{var l=window.dataLayer=window.dataLayer||[];l.push({semantix:null});l.push({event:'semantix_purchase',semantix:" .
		wp_json_encode( $params, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE ) .
		"});}catch(e){}})();</script>\n";
}

/* -------------------------------------------------------------------------
 * Admin: settings page.
 * ---------------------------------------------------------------------- */

add_action( 'admin_menu', 'semantix_bt_admin_menu' );
function semantix_bt_admin_menu() {
	add_options_page(
		__( 'Semantix Beautics', 'semantix-beautics' ),
		__( 'Semantix Beautics', 'semantix-beautics' ),
		'manage_options',
		'semantix-beautics',
		'semantix_bt_settings_page'
	);
}

add_action( 'admin_init', 'semantix_bt_register_settings' );
function semantix_bt_register_settings() {
	register_setting( 'semantix_bt_group', 'semantix_bt_options', 'semantix_bt_sanitize' );
}

add_action( 'admin_enqueue_scripts', 'semantix_bt_admin_enqueue' );
function semantix_bt_admin_enqueue( $hook ) {
	if ( 'settings_page_semantix-beautics' !== $hook ) {
		return;
	}

	wp_enqueue_script(
		'semantix-bt-sync',
		SEMANTIX_BT_URL . 'assets/semantix-bt-sync.js',
		array(),
		SEMANTIX_BT_VERSION,
		true
	);

	wp_localize_script(
		'semantix-bt-sync',
		'SemantixBTSync',
		array(
			'syncUrl'  => rest_url( 'semantix-beautics/v1/sync' ),
			'queueUrl' => rest_url( 'semantix-beautics/v1/queue' ),
			'nonce'    => wp_create_nonce( 'wp_rest' ),
		)
	);
}

function semantix_bt_sanitize( $input ) {
	$defaults = semantix_bt_defaults();
	$out      = array();

	$out['enabled']      = empty( $input['enabled'] ) ? 0 : 1;
	$out['ac_enabled']   = empty( $input['ac_enabled'] ) ? 0 : 1;
	// A CSS selector: tags are stripped, but ">" and quotes have to survive.
	$out['native_hide_selector'] = trim( wp_strip_all_tags( wp_unslash( $input['native_hide_selector'] ?? $defaults['native_hide_selector'] ) ) );
	$out['sale_label_text'] = sanitize_text_field( $input['sale_label_text'] ?? $defaults['sale_label_text'] );
	$out['stock_label_text'] = sanitize_text_field( $input['stock_label_text'] ?? $defaults['stock_label_text'] );
	$out['new_tab']      = empty( $input['new_tab'] ) ? 0 : 1;
	$out['header_label'] = sanitize_text_field( $input['header_label'] ?? $defaults['header_label'] );
	$out['api_base']     = esc_url_raw( trim( $input['api_base'] ?? $defaults['api_base'] ) );
	$out['api_key']      = sanitize_text_field( $input['api_key'] ?? '' );
	$out['selector']     = sanitize_text_field( $input['selector'] ?? $defaults['selector'] );
	$out['min_chars']    = max( 1, (int) ( $input['min_chars'] ?? $defaults['min_chars'] ) );
	$out['debounce']     = max( 0, (int) ( $input['debounce'] ?? $defaults['debounce'] ) );
	$out['max_height']   = max( 100, (int) ( $input['max_height'] ?? $defaults['max_height'] ) );
	$out['fixed_width']  = max( 100, (int) ( $input['fixed_width'] ?? $defaults['fixed_width'] ) );
	$out['offset']       = max( 0, (int) ( $input['offset'] ?? $defaults['offset'] ) );
	$out['currency']     = sanitize_text_field( $input['currency'] ?? $defaults['currency'] );
	$out['width_mode']   = in_array( $input['width_mode'] ?? '', array( 'match', 'fixed' ), true ) ? $input['width_mode'] : 'match';
	$out['click_action'] = in_array( $input['click_action'] ?? '', array( 'url', 'search', 'fill' ), true ) ? $input['click_action'] : $defaults['click_action'];

	/* ---- Search results page takeover ---- */
	$out['search_enabled']   = empty( $input['search_enabled'] ) ? 0 : 1;
	$out['search_mode']      = in_array( $input['search_mode'] ?? '', array( 'off', 'zero', 'all' ), true )
		? $input['search_mode']
		: ( empty( $input['search_enabled'] ) ? 'off' : 'zero' );
	$out['search_enabled']   = 'off' === $out['search_mode'] ? 0 : 1;
	$out['content_selector'] = sanitize_text_field( $input['content_selector'] ?? $defaults['content_selector'] );
	$out['grid_class']       = sanitize_text_field( $input['grid_class'] ?? $defaults['grid_class'] );
	$out['search_context']   = sanitize_text_field( $input['search_context'] ?? '' );
	// Saving the form with this field cleared must not leave results with no image
	// at all — wp_parse_args only fills in missing keys, not empty ones.
	$out['fallback_image']   = esc_url_raw( trim( $input['fallback_image'] ?? '' ) );
	if ( '' === $out['fallback_image'] ) {
		$out['fallback_image'] = $defaults['fallback_image'];
	}
	$out['loading_text']     = sanitize_text_field( $input['loading_text'] ?? $defaults['loading_text'] );
	$out['no_results_text']  = sanitize_text_field( $input['no_results_text'] ?? $defaults['no_results_text'] );
	$out['load_more_text']   = sanitize_text_field( $input['load_more_text'] ?? $defaults['load_more_text'] );
	$out['results_count_text'] = sanitize_text_field( $input['results_count_text'] ?? $defaults['results_count_text'] );
	$out['price_decimals']   = ( isset( $input['price_decimals'] ) && $input['price_decimals'] !== '' )
		? (string) max( 0, min( 3, (int) $input['price_decimals'] ) )
		: '';

	/* ---- Click tracking ---- */
	$out['track_clicks'] = empty( $input['track_clicks'] ) ? 0 : 1;
	$out['click_source'] = sanitize_text_field( $input['click_source'] ?? $defaults['click_source'] );
	$out['profile_tracking'] = empty( $input['profile_tracking'] ) ? 0 : 1;
	$out['profile_consent']  = empty( $input['profile_consent'] ) ? 0 : 1;
	$out['marketing_consent']      = empty( $input['marketing_consent'] ) ? 0 : 1;
	$out['marketing_consent_text'] = sanitize_text_field( $input['marketing_consent_text'] ?? $defaults['marketing_consent_text'] );

	/* ---- Catalog sync ---- */
	$out['sync_enabled']    = empty( $input['sync_enabled'] ) ? 0 : 1;
	$out['sync_api_base']   = esc_url_raw( rtrim( trim( $input['sync_api_base'] ?? $defaults['sync_api_base'] ), '/' ) );
	$out['sync_endpoint']   = '/' . ltrim( sanitize_text_field( $input['sync_endpoint'] ?? $defaults['sync_endpoint'] ), '/' );
	$out['delete_endpoint'] = '/' . ltrim( sanitize_text_field( $input['delete_endpoint'] ?? $defaults['delete_endpoint'] ), '/' );
	$out['sync_api_key']    = sanitize_text_field( $input['sync_api_key'] ?? '' );
	$out['sync_batch_size'] = max( 1, min( 100, (int) ( $input['sync_batch_size'] ?? $defaults['sync_batch_size'] ) ) );

	// Card markup is trusted admin-authored HTML (manage_options only); store raw.
	$out['card_template'] = isset( $input['card_template'] ) ? trim( wp_unslash( $input['card_template'] ) ) : '';

	// Special-label repeater: parallel key[]/html[] arrays from the admin rows.
	// HTML is trusted admin-authored markup (manage_options only); store raw.
	// Blank-key rows are dropped; falling back to the defaults if none are left
	// avoids ever leaving {{specialLabel}} pointed at zero templates.
	$sl_keys = isset( $input['special_label_keys'] ) ? (array) $input['special_label_keys'] : array();
	$sl_html = isset( $input['special_label_html'] ) ? (array) $input['special_label_html'] : array();
	$out['special_labels'] = array();
	foreach ( $sl_keys as $i => $key ) {
		$key = sanitize_key( wp_unslash( $key ) );
		if ( '' === $key ) {
			continue;
		}
		$out['special_labels'][] = array(
			'key'  => $key,
			'html' => isset( $sl_html[ $i ] ) ? trim( wp_unslash( $sl_html[ $i ] ) ) : '',
		);
	}
	if ( ! $out['special_labels'] ) {
		$out['special_labels'] = $defaults['special_labels'];
	}

	return $out;
}

function semantix_bt_settings_page() {
	$o = semantix_bt_get_options();
	?>
	<div class="wrap">
		<h1><?php esc_html_e( 'Semantix Search — Beautics', 'semantix-beautics' ); ?></h1>
		<p><?php esc_html_e( 'Preconfigured for this store: the results page renders clones of the theme\'s own product cards inside the theme\'s product grid. Set the API key and you are done — the rest is already tuned.', 'semantix-beautics' ); ?></p>
		<form method="post" action="options.php">
			<?php settings_fields( 'semantix_bt_group' ); ?>

			<h2><?php esc_html_e( 'Connection', 'semantix-beautics' ); ?></h2>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row"><?php esc_html_e( 'Enabled', 'semantix-beautics' ); ?></th>
					<td><label><input type="checkbox" name="semantix_bt_options[enabled]" value="1" <?php checked( $o['enabled'], 1 ); ?>> <?php esc_html_e( 'Load on the front-end', 'semantix-beautics' ); ?></label></td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_api_base"><?php esc_html_e( 'API Base URL', 'semantix-beautics' ); ?></label></th>
					<td><input type="text" id="sbt_api_base" class="regular-text" name="semantix_bt_options[api_base]" value="<?php echo esc_attr( $o['api_base'] ); ?>"></td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_api_key"><?php esc_html_e( 'API Key', 'semantix-beautics' ); ?></label></th>
					<td>
						<input type="text" id="sbt_api_key" class="regular-text" name="semantix_bt_options[api_key]" value="<?php echo esc_attr( $o['api_key'] ); ?>">
						<p class="description"><?php esc_html_e( 'Sent as the X-API-Key request header.', 'semantix-beautics' ); ?></p>
					</td>
				</tr>
			</table>

			<hr>
			<h2><?php esc_html_e( 'Autocomplete dropdown', 'semantix-beautics' ); ?></h2>
			<p><?php esc_html_e( "Product suggestions under the header search field while the shopper types, in place of the theme's own suggestion panel.", 'semantix-beautics' ); ?></p>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row"><?php esc_html_e( 'Dropdown enabled', 'semantix-beautics' ); ?></th>
					<td>
						<label><input type="checkbox" name="semantix_bt_options[ac_enabled]" value="1" <?php checked( $o['ac_enabled'], 1 ); ?>> <?php esc_html_e( 'Show Semantix suggestions under the search field', 'semantix-beautics' ); ?></label>
						<p class="description"><?php esc_html_e( "Unticking brings back the theme's own suggestions.", 'semantix-beautics' ); ?></p>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_native_hide"><?php esc_html_e( "Theme's suggestion panel", 'semantix-beautics' ); ?></label></th>
					<td>
						<input type="text" id="sbt_native_hide" class="large-text code" name="semantix_bt_options[native_hide_selector]" value="<?php echo esc_attr( $o['native_hide_selector'] ); ?>">
						<p class="description"><?php echo wp_kses_post( __( "Hidden while the dropdown is enabled. Preset to <code>.header-search-drop</code>, the panel the Vibes theme opens as the shopper types.", 'semantix-beautics' ) ); ?></p>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_sale_label_text"><?php esc_html_e( 'Sale badge text', 'semantix-beautics' ); ?></label></th>
					<td>
						<input type="text" id="sbt_sale_label_text" class="regular-text" name="semantix_bt_options[sale_label_text]" value="<?php echo esc_attr( $o['sale_label_text'] ); ?>">
						<p class="description"><?php esc_html_e( 'Shown on on-sale result cards and suggestions, next to the struck-through regular price. Leave blank to hide the badge.', 'semantix-beautics' ); ?></p>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_stock_label_text"><?php esc_html_e( 'Out of stock badge text', 'semantix-beautics' ); ?></label></th>
					<td>
						<input type="text" id="sbt_stock_label_text" class="regular-text" name="semantix_bt_options[stock_label_text]" value="<?php echo esc_attr( $o['stock_label_text'] ); ?>">
						<p class="description"><?php esc_html_e( 'Shown on result cards of out-of-stock products, in place of the sale badge. Leave blank to hide the badge.', 'semantix-beautics' ); ?></p>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_selector"><?php esc_html_e( 'Search input selector', 'semantix-beautics' ); ?></label></th>
					<td>
						<input type="text" id="sbt_selector" class="large-text code" name="semantix_bt_options[selector]" value="<?php echo esc_attr( $o['selector'] ); ?>">
						<p class="description"><?php esc_html_e( "Preset for this theme's header search field. Comma-separate to add more.", 'semantix-beautics' ); ?></p>
					</td>
				</tr>
				<tr>
					<th scope="row"><?php esc_html_e( 'Dropdown width', 'semantix-beautics' ); ?></th>
					<td>
						<label><input type="radio" name="semantix_bt_options[width_mode]" value="match" <?php checked( $o['width_mode'], 'match' ); ?>> <?php esc_html_e( 'Match the search input width', 'semantix-beautics' ); ?></label><br>
						<label><input type="radio" name="semantix_bt_options[width_mode]" value="fixed" <?php checked( $o['width_mode'], 'fixed' ); ?>> <?php esc_html_e( 'Fixed width', 'semantix-beautics' ); ?></label>
						<input type="number" min="100" name="semantix_bt_options[fixed_width]" value="<?php echo esc_attr( $o['fixed_width'] ); ?>" class="small-text"> px
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_max_height"><?php esc_html_e( 'Dropdown max height', 'semantix-beautics' ); ?></label></th>
					<td><input type="number" id="sbt_max_height" min="100" name="semantix_bt_options[max_height]" value="<?php echo esc_attr( $o['max_height'] ); ?>" class="small-text"> px</td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_offset"><?php esc_html_e( 'Vertical offset', 'semantix-beautics' ); ?></label></th>
					<td><input type="number" id="sbt_offset" min="0" name="semantix_bt_options[offset]" value="<?php echo esc_attr( $o['offset'] ); ?>" class="small-text"> px</td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_min_chars"><?php esc_html_e( 'Minimum characters', 'semantix-beautics' ); ?></label></th>
					<td><input type="number" id="sbt_min_chars" min="1" name="semantix_bt_options[min_chars]" value="<?php echo esc_attr( $o['min_chars'] ); ?>" class="small-text"></td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_debounce"><?php esc_html_e( 'Debounce (ms)', 'semantix-beautics' ); ?></label></th>
					<td><input type="number" id="sbt_debounce" min="0" name="semantix_bt_options[debounce]" value="<?php echo esc_attr( $o['debounce'] ); ?>" class="small-text"></td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_currency"><?php esc_html_e( 'Currency symbol', 'semantix-beautics' ); ?></label></th>
					<td><input type="text" id="sbt_currency" name="semantix_bt_options[currency]" value="<?php echo esc_attr( $o['currency'] ); ?>" class="small-text"></td>
				</tr>
				<tr>
					<th scope="row"><?php esc_html_e( 'On suggestion click', 'semantix-beautics' ); ?></th>
					<td>
						<label><input type="radio" name="semantix_bt_options[click_action]" value="search" <?php checked( $o['click_action'], 'search' ); ?>> <?php esc_html_e( 'Run the full search', 'semantix-beautics' ); ?></label><br>
						<label><input type="radio" name="semantix_bt_options[click_action]" value="url" <?php checked( $o['click_action'], 'url' ); ?>> <?php esc_html_e( 'Open the product page (recommended)', 'semantix-beautics' ); ?></label><br>
						<label><input type="radio" name="semantix_bt_options[click_action]" value="fill" <?php checked( $o['click_action'], 'fill' ); ?>> <?php esc_html_e( 'Only fill the input', 'semantix-beautics' ); ?></label><br>
						<label style="margin-top:6px;display:inline-block"><input type="checkbox" name="semantix_bt_options[new_tab]" value="1" <?php checked( $o['new_tab'], 1 ); ?>> <?php esc_html_e( 'Open product URL in a new tab', 'semantix-beautics' ); ?></label>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_header_label"><?php esc_html_e( 'Suggestions header label', 'semantix-beautics' ); ?></label></th>
					<td><input type="text" id="sbt_header_label" class="regular-text" name="semantix_bt_options[header_label]" value="<?php echo esc_attr( $o['header_label'] ); ?>"></td>
				</tr>
			</table>

			<hr>
			<h2><?php esc_html_e( 'Search results page', 'semantix-beautics' ); ?></h2>
			<p><?php esc_html_e( 'Choose whether Semantix rescues only empty searches or takes over every WooCommerce product search.', 'semantix-beautics' ); ?></p>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row"><label for="sbt_search_mode"><?php esc_html_e( 'Takeover mode', 'semantix-beautics' ); ?></label></th>
					<td>
						<select id="sbt_search_mode" name="semantix_bt_options[search_mode]">
							<option value="off" <?php selected( $o['search_mode'], 'off' ); ?>><?php esc_html_e( 'Off — use native results', 'semantix-beautics' ); ?></option>
							<option value="zero" <?php selected( $o['search_mode'], 'zero' ); ?>><?php esc_html_e( 'Empty searches only', 'semantix-beautics' ); ?></option>
							<option value="all" <?php selected( $o['search_mode'], 'all' ); ?>><?php esc_html_e( 'All product searches', 'semantix-beautics' ); ?></option>
						</select>
						<p class="description"><?php esc_html_e( 'All product searches replaces the complete product-results wrapper, including native products and pagination.', 'semantix-beautics' ); ?></p>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_content_selector"><?php esc_html_e( 'Products wrapper selector', 'semantix-beautics' ); ?></label></th>
					<td>
						<input type="text" id="sbt_content_selector" class="large-text code" name="semantix_bt_options[content_selector]" value="<?php echo esc_attr( $o['content_selector'] ); ?>">
						<p class="description"><?php echo wp_kses_post( __( 'Preset to <code>.shop-products-holder</code> — the wrapper holding the product row and the pagination. Do not leave this blank on this theme: auto-detect would match <code>&lt;main&gt;</code> and wipe the filters with it.', 'semantix-beautics' ) ); ?></p>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_grid_class"><?php esc_html_e( 'Grid CSS classes', 'semantix-beautics' ); ?></label></th>
					<td>
						<input type="text" id="sbt_grid_class" class="large-text code" name="semantix_bt_options[grid_class]" value="<?php echo esc_attr( $o['grid_class'] ); ?>">
						<p class="description"><?php echo wp_kses_post( __( "The theme's own product row. <code>product_col_count_4</code> gives 4 columns on desktop, and the theme's media queries drop it to 3 and 2 on smaller screens.", 'semantix-beautics' ) ); ?></p>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_card_template"><?php esc_html_e( 'Product card template', 'semantix-beautics' ); ?></label></th>
					<td>
						<textarea id="sbt_card_template" name="semantix_bt_options[card_template]" rows="16" class="large-text code" placeholder="<?php esc_attr_e( "leave blank to use the built-in clone of the theme's card", 'semantix-beautics' ); ?>"><?php echo esc_textarea( $o['card_template'] ); ?></textarea>
						<p class="description"><?php echo wp_kses_post( __( 'Blank uses the built-in clone of this theme\'s card. Placeholders: <code>{{productId}}</code> <code>{{name}}</code> <code>{{url}}</code> <code>{{image}}</code> <code>{{price}}</code> <code>{{salePrice}}</code> <code>{{saleBadge}}</code> <code>{{stockBadge}}</code> <code>{{storeLabels}}</code> (the store labels from search, in the theme\'s .custom-label) <code>{{specialLabel}}</code>. Out-of-stock products: <code>{{#outOfStock}}...{{/outOfStock}}</code> / <code>{{^outOfStock}}...{{/outOfStock}}</code>. On-sale products: wrap the price pair in <code>{{#onSale}}...{{/onSale}}</code> (inside it <code>{{price}}</code> is the regular price and <code>{{salePrice}}</code> the current one) and the single price in <code>{{^onSale}}...{{/onSale}}</code>; a template without these still gets the badge and the struck-through price added automatically. Use <code>{{productId}}</code> for add-to-cart controls — it is the WooCommerce post id. <code>{{id}}</code> is the search index\'s internal key and means nothing to the storefront. Conditional block: <code>{{#specialLabel}}...{{/specialLabel}}</code> renders its contents only when the API\'s <code>specialLabel</code> array for that product is non-empty (<code>{{^specialLabel}}</code> for the inverse).', 'semantix-beautics' ) ); ?></p>
					</td>
				</tr>
				<tr>
					<th scope="row"><?php esc_html_e( 'Promo labels', 'semantix-beautics' ); ?></th>
					<td>
						<table id="sbt-special-labels" class="widefat" style="max-width:900px">
							<thead>
								<tr>
									<th style="width:160px"><?php esc_html_e( 'Key', 'semantix-beautics' ); ?></th>
									<th><?php esc_html_e( 'HTML', 'semantix-beautics' ); ?></th>
									<th style="width:40px"></th>
								</tr>
							</thead>
							<tbody>
								<?php foreach ( $o['special_labels'] as $row ) : ?>
								<tr class="sbt-special-label-row">
									<td><input type="text" class="regular-text" name="semantix_bt_options[special_label_keys][]" value="<?php echo esc_attr( $row['key'] ); ?>" placeholder="e.g. combo10"></td>
									<td><textarea class="large-text code" rows="2" name="semantix_bt_options[special_label_html][]"><?php echo esc_textarea( $row['html'] ); ?></textarea></td>
									<td><button type="button" class="button sbt-remove-label" aria-label="<?php esc_attr_e( 'Remove', 'semantix-beautics' ); ?>">&times;</button></td>
								</tr>
								<?php endforeach; ?>
							</tbody>
						</table>
						<p><button type="button" id="sbt-add-label" class="button"><?php esc_html_e( '+ Add label', 'semantix-beautics' ); ?></button></p>
						<p class="description"><?php echo wp_kses_post( __( 'Each row\'s key is matched against the array the search API returns as a product\'s <code>specialLabel</code> (e.g. <code>["combo10","clubmember"]</code>) — every matching key\'s HTML is rendered where the theme puts <code>.custom-label</code>, in the order configured here. Keys the API sends that aren\'t configured here render nothing.', 'semantix-beautics' ) ); ?></p>
						<script>
						(function () {
							var tbody = document.querySelector( '#sbt-special-labels tbody' );
							function bindRemove( btn ) {
								btn.addEventListener( 'click', function () {
									btn.closest( 'tr' ).remove();
								} );
							}
							document.querySelectorAll( '.sbt-remove-label' ).forEach( bindRemove );
							document.getElementById( 'sbt-add-label' ).addEventListener( 'click', function () {
								var tr = document.createElement( 'tr' );
								tr.className = 'sbt-special-label-row';
								tr.innerHTML = '<td><input type="text" class="regular-text" name="semantix_bt_options[special_label_keys][]" placeholder="e.g. combo10"></td>'
									+ '<td><textarea class="large-text code" rows="2" name="semantix_bt_options[special_label_html][]"></textarea></td>'
									+ '<td><button type="button" class="button sbt-remove-label" aria-label="<?php echo esc_js( __( 'Remove', 'semantix-beautics' ) ); ?>">&times;</button></td>';
								tbody.appendChild( tr );
								bindRemove( tr.querySelector( '.sbt-remove-label' ) );
							} );
						})();
						</script>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_price_decimals"><?php esc_html_e( 'Price decimals', 'semantix-beautics' ); ?></label></th>
					<td>
						<input type="number" id="sbt_price_decimals" min="0" max="3" name="semantix_bt_options[price_decimals]" value="<?php echo esc_attr( $o['price_decimals'] ); ?>" class="small-text" placeholder="auto">
						<p class="description"><?php esc_html_e( 'Set to 2 so prices read ₪49.00, like the ones the theme prints.', 'semantix-beautics' ); ?></p>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_search_context"><?php esc_html_e( 'Search context', 'semantix-beautics' ); ?></label></th>
					<td><input type="text" id="sbt_search_context" class="regular-text" name="semantix_bt_options[search_context]" value="<?php echo esc_attr( $o['search_context'] ); ?>"></td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_fallback_image"><?php esc_html_e( 'Fallback image URL', 'semantix-beautics' ); ?></label></th>
					<td><input type="text" id="sbt_fallback_image" class="regular-text" name="semantix_bt_options[fallback_image]" value="<?php echo esc_attr( $o['fallback_image'] ); ?>" placeholder="https://..."></td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_results_count_text"><?php esc_html_e( 'Results count text', 'semantix-beautics' ); ?></label></th>
					<td><input type="text" id="sbt_results_count_text" class="regular-text" name="semantix_bt_options[results_count_text]" value="<?php echo esc_attr( $o['results_count_text'] ); ?>"></td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_loading_text"><?php esc_html_e( 'Loading text', 'semantix-beautics' ); ?></label></th>
					<td><input type="text" id="sbt_loading_text" class="regular-text" name="semantix_bt_options[loading_text]" value="<?php echo esc_attr( $o['loading_text'] ); ?>"></td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_no_results_text"><?php esc_html_e( 'No results text', 'semantix-beautics' ); ?></label></th>
					<td><input type="text" id="sbt_no_results_text" class="regular-text" name="semantix_bt_options[no_results_text]" value="<?php echo esc_attr( $o['no_results_text'] ); ?>"></td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_load_more_text"><?php esc_html_e( 'Load more button text', 'semantix-beautics' ); ?></label></th>
					<td><input type="text" id="sbt_load_more_text" class="regular-text" name="semantix_bt_options[load_more_text]" value="<?php echo esc_attr( $o['load_more_text'] ); ?>"></td>
				</tr>
			</table>

			<hr>
			<h2><?php esc_html_e( 'Search and commerce tracking', 'semantix-beautics' ); ?></h2>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row"><?php esc_html_e( 'Tracking enabled', 'semantix-beautics' ); ?></th>
					<td>
						<label><input type="checkbox" name="semantix_bt_options[track_clicks]" value="1" <?php checked( $o['track_clicks'], 1 ); ?>> <?php esc_html_e( 'Report result clicks, add-to-cart, checkout and completed-order events', 'semantix-beautics' ); ?></label>
						<p class="description"><?php esc_html_e( 'Loads the commerce tracker site-wide so attribution continues from search results through the product page and checkout.', 'semantix-beautics' ); ?></p>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_click_source"><?php esc_html_e( 'Click source label', 'semantix-beautics' ); ?></label></th>
					<td><input type="text" id="sbt_click_source" class="regular-text" name="semantix_bt_options[click_source]" value="<?php echo esc_attr( $o['click_source'] ); ?>"></td>
				</tr>
				<tr>
					<th scope="row"><?php esc_html_e( 'Page views (customer journey)', 'semantix-beautics' ); ?></th>
					<td>
						<label><input type="checkbox" name="semantix_bt_options[profile_tracking]" value="1" <?php checked( $o['profile_tracking'], 1 ); ?>> <?php esc_html_e( 'Record pages, time on page and meaningful clicks per visitor', 'semantix-beautics' ); ?></label><br>
						<label><input type="checkbox" name="semantix_bt_options[profile_consent]" value="1" <?php checked( $o['profile_consent'], 1 ); ?>> <?php esc_html_e( 'Only for visitors who accepted analytics cookies (Google Consent Mode: analytics_storage granted)', 'semantix-beautics' ); ?></label>
					</td>
				</tr>
				<tr>
					<th scope="row"><?php esc_html_e( 'Marketing consent at checkout', 'semantix-beautics' ); ?></th>
					<td>
						<label><input type="checkbox" name="semantix_bt_options[marketing_consent]" value="1" <?php checked( $o['marketing_consent'], 1 ); ?>> <?php esc_html_e( 'Show an unticked e-mail + SMS marketing checkbox above the order button', 'semantix-beautics' ); ?></label>
						<p class="description"><?php esc_html_e( 'Leave off while another mailing plugin (Flashy) shows its own checkbox. The shopper\'s answer and these exact words are sent to Semantix as proof of consent.', 'semantix-beautics' ); ?></p>
						<p><input type="text" class="large-text" name="semantix_bt_options[marketing_consent_text]" value="<?php echo esc_attr( $o['marketing_consent_text'] ); ?>"></p>
					</td>
				</tr>
			</table>

			<?php submit_button(); ?>
		</form>

		<hr>
		<h2><?php esc_html_e( 'Catalog sync', 'semantix-beautics' ); ?></h2>
		<p><?php esc_html_e( 'Pushes the published catalog to the sync server, which classifies and embeds each product into the search index. The catalog goes out in batches, so leave this page open until it reports done. Product edits after that are queued and drained hourly.', 'semantix-beautics' ); ?></p>
		<form method="post" action="options.php">
			<?php settings_fields( 'semantix_bt_group' ); ?>
			<?php semantix_bt_render_hidden_options( $o, array( 'sync_enabled', 'sync_api_base', 'sync_endpoint', 'delete_endpoint', 'sync_api_key', 'sync_batch_size' ) ); ?>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row"><?php esc_html_e( 'Enabled', 'semantix-beautics' ); ?></th>
					<td><label><input type="checkbox" name="semantix_bt_options[sync_enabled]" value="1" <?php checked( $o['sync_enabled'], 1 ); ?>> <?php esc_html_e( 'Allow catalog sync and queued product updates', 'semantix-beautics' ); ?></label></td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_sync_api_base"><?php esc_html_e( 'Sync server URL', 'semantix-beautics' ); ?></label></th>
					<td><input type="text" id="sbt_sync_api_base" class="regular-text" name="semantix_bt_options[sync_api_base]" value="<?php echo esc_attr( $o['sync_api_base'] ); ?>"></td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_sync_api_key"><?php esc_html_e( 'Sync API key', 'semantix-beautics' ); ?></label></th>
					<td>
						<input type="text" id="sbt_sync_api_key" class="regular-text" name="semantix_bt_options[sync_api_key]" value="<?php echo esc_attr( $o['sync_api_key'] ); ?>">
						<p class="description"><?php esc_html_e( 'Leave blank to reuse the search API key above. Set it only if the sync server issued a different key — products are written to whichever store that key belongs to.', 'semantix-beautics' ); ?></p>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="sbt_sync_batch_size"><?php esc_html_e( 'Products per request', 'semantix-beautics' ); ?></label></th>
					<td>
						<input type="number" id="sbt_sync_batch_size" min="1" max="100" name="semantix_bt_options[sync_batch_size]" value="<?php echo esc_attr( $o['sync_batch_size'] ); ?>">
						<p class="description"><?php esc_html_e( 'Lower this if batches time out; raise it to sync faster.', 'semantix-beautics' ); ?></p>
					</td>
				</tr>
			</table>
			<?php submit_button( __( 'Save sync settings', 'semantix-beautics' ), 'secondary' ); ?>
		</form>

		<?php if ( ! class_exists( 'WooCommerce' ) ) : ?>
			<div class="notice notice-warning inline"><p><?php esc_html_e( 'WooCommerce is not active, so there is no catalog to sync.', 'semantix-beautics' ); ?></p></div>
		<?php else : ?>
			<?php
			$last_sync = get_option( SEMANTIX_BT_LAST_SYNC, array() );
			$queue     = get_option( SEMANTIX_BT_SYNC_QUEUE, array() );
			?>
			<p>
				<button type="button" class="button button-primary" id="sbt-sync-all"><?php esc_html_e( 'Sync full catalog', 'semantix-beautics' ); ?></button>
				<button type="button" class="button" id="sbt-sync-queue"><?php esc_html_e( 'Sync queued changes', 'semantix-beautics' ); ?></button>
			</p>
			<p class="description">
				<?php
				printf(
					/* translators: 1: last sync timestamp, 2: number of queued changes. */
					esc_html__( 'Last request: %1$s. Queued changes: %2$d.', 'semantix-beautics' ),
					esc_html( $last_sync['at'] ?? __( 'never', 'semantix-beautics' ) ),
					(int) count( is_array( $queue ) ? $queue : array() )
				);
				?>
			</p>
			<div id="sbt-sync-output" class="sbt-sync-output"></div>
		<?php endif; ?>
	</div>
	<?php
}

/**
 * The sync settings live in their own form, and options.php replaces the whole
 * option on save — so the fields the other form owns have to ride along, or
 * saving one form would wipe the other's values.
 *
 * @param array    $o    Current options.
 * @param string[] $skip Keys rendered as real inputs by the calling form.
 */
function semantix_bt_render_hidden_options( $o, $skip ) {
	foreach ( $o as $key => $value ) {
		if ( in_array( $key, $skip, true ) || is_array( $value ) ) {
			continue;
		}
		printf(
			'<input type="hidden" name="semantix_bt_options[%s]" value="%s">',
			esc_attr( $key ),
			esc_attr( (string) $value )
		);
	}
}

/* Convenience "Settings" link on the plugins list. */
add_filter( 'plugin_action_links_' . plugin_basename( __FILE__ ), 'semantix_bt_action_links' );
function semantix_bt_action_links( $links ) {
	$url = admin_url( 'options-general.php?page=semantix-beautics' );
	array_unshift( $links, '<a href="' . esc_url( $url ) . '">' . esc_html__( 'Settings', 'semantix-beautics' ) . '</a>' );
	return $links;
}

/* -------------------------------------------------------------------------
 * 1.20.0: page views for the customer journey.
 * What the page is, from WordPress itself, so the script never reads the
 * theme's markup. Only page facts go into the page, nothing about the visitor,
 * so full-page caches stay safe.
 * ---------------------------------------------------------------------- */
function semantix_bt_page_context() {
	$context = array( 'type' => 'other' );
	if ( is_front_page() ) {
		$context['type'] = 'home';
	} elseif ( function_exists( 'is_product' ) && is_product() ) {
		$context['type'] = 'product';
		$product = function_exists( 'wc_get_product' ) ? wc_get_product( get_queried_object_id() ) : null;
		if ( $product ) {
			$context['product'] = array(
				'id'       => (string) $product->get_id(),
				'name'     => wp_strip_all_tags( $product->get_name() ),
				'price'    => (float) wc_get_price_to_display( $product ),
				'sku'      => (string) $product->get_sku(),
				'in_stock' => $product->is_in_stock(),
			);
			$terms = get_the_terms( $product->get_id(), 'product_cat' );
			if ( is_array( $terms ) ) {
				$context['categories'] = array_slice( array_map( function ( $term ) {
					return array( 'slug' => urldecode( $term->slug ), 'name' => html_entity_decode( $term->name ) );
				}, $terms ), 0, 6 );
			}
		}
	} elseif ( function_exists( 'is_product_taxonomy' ) && is_product_taxonomy() ) {
		$context['type'] = 'category';
		$term = get_queried_object();
		if ( $term && isset( $term->slug ) ) {
			$context['categories'] = array( array( 'slug' => urldecode( $term->slug ), 'name' => html_entity_decode( $term->name ) ) );
		}
	} elseif ( function_exists( 'is_shop' ) && is_shop() && ! is_search() ) {
		$context['type'] = 'category';
	} elseif ( is_search() ) {
		$context['type']  = 'search';
		$context['query'] = get_search_query();
	} elseif ( function_exists( 'is_cart' ) && is_cart() ) {
		$context['type'] = 'cart';
	} elseif ( function_exists( 'is_order_received_page' ) && is_order_received_page() ) {
		$context['type'] = 'thankyou';
	} elseif ( function_exists( 'is_checkout' ) && is_checkout() ) {
		$context['type'] = 'checkout';
	} elseif ( function_exists( 'is_account_page' ) && is_account_page() ) {
		$context['type'] = 'account';
	} elseif ( is_page() || is_single() ) {
		$context['type'] = 'page';
	}
	return $context;
}

function semantix_bt_enqueue_profile( $opts ) {
	if ( empty( $opts['profile_tracking'] ) || empty( $opts['api_key'] ) || is_admin() ) {
		return;
	}
	wp_enqueue_script( 'semantix-bt-profile', SEMANTIX_BT_URL . 'assets/semantix-profile.js', array(), SEMANTIX_BT_VERSION, true );
	wp_localize_script( 'semantix-bt-profile', 'SemantixProfile', array(
		'apiBase' => rtrim( $opts['api_base'], '/' ),
		'apiKey'  => $opts['api_key'],
		'consent' => (int) $opts['profile_consent'],
		'page'    => semantix_bt_page_context(),
	) );
}
