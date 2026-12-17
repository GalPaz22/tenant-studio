<?php
/**
 * Plugin Name: Semantix Search — Garmin
 * Plugin URI:  https://semantix.example/
 * Description: AI-powered autocomplete + search takeover + concierge side panel for garmin.co.il, plus site-wide cart/checkout attribution tracking and a catalog-change sync webhook.
 * Version:     1.4.9
 * Author:      Semantix
 * License:     GPL-2.0+
 * Text Domain: semantix-garmin
 *
 * @package Semantix_Garmin
 *
 * -----------------------------------------------------------------------------
 * This replaces the previously-deployed "Semantix Autocomplete" plugin on this
 * site. It keeps that plugin's engine (autocomplete dropdown, search-results
 * takeover, concierge chat) and adds what it never had: a site-wide cart/
 * checkout attribution tracker (assets/semantix-commerce-tracking.js) plus
 * server-side WooCommerce order hooks — modeled on semantix-beautics, which
 * already runs this in production.
 *
 * Root causes this is fixing (see the diagnostic report for the evidence):
 *   1. The autocomplete dropdown never reported a suggestion click at all
 *      (assets/semantix-autocomplete.js selectItem() just navigated away).
 *      Fixed: it now reports to /product-click, same as a search-results click.
 *   2. Nothing in the old plugin wrote to `cart` / `checkout_events` — those
 *      collections were entirely dependent on some other, unknown integration.
 *      Fixed: this plugin now owns that tracking itself (client-side add-to-cart
 *      interception + a server-side `woocommerce_thankyou` hook for completed
 *      orders), so it doesn't depend on anything external staying alive.
 *   3. The old query-attribution cookie was sessionStorage-only, which breaks
 *      the moment a product link opens in a new tab — this store's own default.
 *      Fixed: query attribution is now also a first-party cookie.
 *
 * Deliberate divergence from the beautics reference: that version drops an
 * add-to-cart / purchase event entirely when no search query is attributed.
 * Given that a *complete* tracking outage (not just missing attribution) is
 * exactly what happened here for a month, this version always sends the event
 * — with `search_query: null` when there's genuinely no attribution — so a
 * future attribution bug degrades to "can't tell which purchases came from
 * search" instead of "we don't know a purchase happened at all".
 * -----------------------------------------------------------------------------
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit; // No direct access.
}

define( 'SEMANTIX_GP_VERSION', '1.4.9' );
define( 'SEMANTIX_GP_FILE', __FILE__ );
define( 'SEMANTIX_GP_URL', plugin_dir_url( __FILE__ ) );
define( 'SEMANTIX_GP_PATH', plugin_dir_path( __FILE__ ) );

/* Catalog-change webhook that triggers the Garmin sync service. */
require_once SEMANTIX_GP_PATH . 'includes/semantix-catalog-sync.php';

/* WooCommerce must see these declarations before it finishes booting. */
add_action( 'before_woocommerce_init', 'semantix_gp_declare_woocommerce_compatibility' );
function semantix_gp_declare_woocommerce_compatibility() {
	if ( class_exists( '\\Automattic\\WooCommerce\\Utilities\\FeaturesUtil' ) ) {
		\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', SEMANTIX_GP_FILE, true );
		\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'cart_checkout_blocks', SEMANTIX_GP_FILE, true );
	}
}

/**
 * Default settings. These are the only things that must be configured for the
 * plugin to attach to the theme's search box. Carried over as-is from the
 * previously-deployed plugin's saved configuration for this store.
 */
function semantix_gp_defaults() {
	return array(
		'api_base'      => 'https://api.semantix-ai.com',
		'api_key'       => '',
		'selector'      => implode( ', ', array(
			'input[name="s"]',
			'input.search-field',
			'input[type="search"]',
			'form[role="search"] input[type="text"]',
			'.wp-block-search__input',
			'#searchQuery',
			'.jet-search-filter__input',
			'.jet-ajax-search__field',
			'.jet-ajax-search input',
			'.jet-search input',
			'.elementor-search-form__input',
			'.dgwt-wcas-search-input',
			'.ast-search-menu-icon input',
			'.wd-search-element input',
			'.storefront-product-search-field',
			'.et_pb_searchform input',
			'.x-search-input',
			'.header-search-form input',
		) ),
		'min_chars'     => 2,
		'debounce'      => 200,
		'max_height'    => 450,
		'width_mode'    => 'match',
		'fixed_width'   => 400,
		'offset'        => 8,
		'currency'      => semantix_gp_currency_symbol(),
		'click_action'  => 'url',
		'new_tab'       => 1,
		'header_label'  => 'גולשים חיפשו',

		/* ---- Rotating search placeholder (every page) ---- */
		'placeholder_enabled' => 1,
		'placeholder_texts'   => "שעון ריצה עם מפות\nשעון חכם לנשים\nמחשב רכיבה עם GPS\nשעון צלילה\nשעון עם סוללה לשבועות",
		'placeholder_speed'   => 3000,
		'enabled'       => 1,

		/* ---- Search results page takeover ---- */
		'search_enabled'     => 1,
		'content_selector'   => '',
		'search_context'     => '',
		'card_template'      => '',
		'grid_class'         => '',
		'price_decimals'     => '',
		'fallback_image'     => '',
		'loading_text'       => 'מחפש מוצרים...',
		'no_results_text'    => 'לא נמצאו מוצרים',
		'load_more_text'     => 'טען עוד תוצאות',
		'results_count_text' => 'נמצאו {count} תוצאות',
		'sale_label_text'    => 'מבצע',
		'special_label_template' => '<div class="garmin-bs-plp-badge"><span class="garmin-bs-plp-badge__dot" aria-hidden="true"></span><span>זמין גם בסניפי הרשת</span></div>',

		/* ---- Click + commerce tracking ----
		 * One switch: search-result clicks, autocomplete-suggestion clicks, and
		 * the site-wide cart/checkout tracker are all gated on this. */
		'track_clicks' => 1,
		'click_source' => 'ai_search',

		/* ---- 1.4.6: browsing profile (semantix-profile.js) ----
		 * Pages, time on page and meaningful clicks per visitor, kept by the
		 * server as one compact profile document per session. */
		'profile_tracking' => 1,
		'profile_consent'  => 1,

		/* ---- Concierge chat ---- */
		'concierge_enabled'          => 1,
		'concierge_color'            => '#86cdf2',
		'concierge_kicker'           => '✦ AI',
		'concierge_heading'          => 'נעזור לך למצוא את המוצר המתאים',
		'concierge_intro_text'       => 'לא מצאנו התאמה מדויקת, אז אני בודק בקטלוג בשבילך.',
		'concierge_known_weak_text'  => 'הנה כמה דברים שכדאי לדעת על מה שחיפשת.',
		'concierge_rephrased_text'   => 'נראה שאתה מחפש משהו מסוים. בוא נמצא אותו יחד.',
		'concierge_consultative_text' => 'שאלה טובה. בוא נבחר יחד את מה שהכי מתאים לך.',
		'concierge_placeholder'      => 'ספר לי מה אתה מחפש…',
		'concierge_thinking_text'    => 'בודק בקטלוג',
		'concierge_result_count_text' => '{count} מוצרים מתאימים',
		'concierge_error_text'       => 'משהו השתבש. נסה שוב.',
		'concierge_connect_error_text' => 'אין חיבור כרגע. נסה שוב.',

		/* ---- Shopper-started concierge (regular results pages) ---- */
		'concierge_prompt_bar'         => 1,
		'concierge_prompt_text'        => 'לא מצאת את מה שרצית? תכתוב כאן ונעזור לך!',
		'concierge_prompt_placeholder' => 'למשל: שעון ריצה עם מפות',
		'concierge_prompt_button_text' => 'שלח',
		'concierge_nudge'              => 1,
		'concierge_nudge_delay'        => 8,
		'concierge_rephrase'           => 1,
		'concierge_widget_text'        => 'חיפוש חכם',
		// 1.4.0: product categories (slugs, one per line) where the smart search
		// and concierge stay off — the category, its subcategories and products.
		'concierge_excluded_categories' => 'neurobrave',
	);
}

/**
 * Default product card markup. Placeholders: {{id}} {{name}} {{url}} {{image}}
 * {{price}} (the regular price, struck through when on sale), {{salePrice}}
 * (empty unless on sale), {{stockTag}} (the theme's "לא זמין באתר" tag, sold-out only), {{branchBadge}} (the theme's branch-stock chip), {{saleBadge}} (the corner "מבצע" badge, empty unless
 * on sale). Sections: {{#onSale}}…{{/onSale}} and {{^onSale}}…{{/onSale}}.
 */
function semantix_gp_default_card_template() {
	return <<<'HTML'
<div data-direction="" class="css-article-product grow group justify-start max-w-[281px] w-full flex flex-col items-center bg-white mt-[0px] pb-[21px] md:max-w-[163px] md:pb-[7px]"
     data-semantix-custom="1"
     data-semantix-ai="1"
     data-semantix-injected="1"
     data-semantix-pid="{{id}}"
     data-semantix-name="{{name}}"
     style="opacity: 1;">

  <div class="css-image-wrapper w-full py-10 h-[280px] relative md:h-[160px]">
    {{saleBadge}}
    <a class="flex h-full" href="{{url}}">
      <picture class="relative w-full h-full [&>img]:w-full [&>img]:h-full [&>img]:object-contain md:max-h-[125px]">
        <img fetchpriority="high" width="300" height="300" src="{{image}}" alt="{{name}}">
      </picture>
    </a>
    {{stockTag}}
    {{branchBadge}}
  </div>

  {{specialLabel}}

  <div class="css-card-item-content flex flex-col grow justify-between group-data-[direction=changed]:ml-4 md:group-data-[direction=changed]:ml-0 group-data-[direction=changed]:h-full group-data-[direction=changed]:justify-between text-center w-full md:group-data-[direction=changed]:flex-col">

    <div class="mt-1 group-data-[direction=changed]:max-w-[707px] group-data-[direction=changed]:text-right group-data-[direction=changed]:mr-6 md:group-data-[direction=changed]:text-center group-data-[direction=changed]:my-2 md:group-data-[direction=changed]:mx-2">
      <a class="text-black" href="{{url}}">
        <div class="text-center px-6 group-data-[direction=changed]:min-h-[70px] group-data-[direction=changed]:mb-0 group-data-[direction=changed]:text-2xl font-text text-[20px] leading-[120%] font-bold mb-4 md:pt-2 md:group-data-[direction=changed]:text-lg md:px-1 break-words">
          {{name}}
        </div>
      </a>
    </div>

    <div class="group-data-[direction=changed]:max-w-[253px] group-data-[direction=changed]:w-full group-data-[direction=changed]:self-center group-data-[direction=changed]:mr-6 group-data-[direction=changed]:min-h-[126px] md:group-data-[direction=changed]:m-0 md:group-data-[direction=changed]:mt-2 md:group-data-[direction=changed]:max-w-[310px]">
      <div class="group-data-[direction=changed]:mb-[14px] flex flex-row-reverse items-baseline justify-center mb-[19px] md:flex-wrap md:mb-[9px] md:min-h-[62px] md:flex-row">
        <div class="font-text text-[22px] font-bold semantix-price">
          {{#onSale}}
          <del aria-hidden="true"><span class="woocommerce-Price-amount amount"><bdi><span class="woocommerce-Price-currencySymbol">₪</span>{{price}}</bdi></span></del>
          <ins><span class="woocommerce-Price-amount amount"><bdi><span class="woocommerce-Price-currencySymbol">₪</span>{{salePrice}}</bdi></span></ins>
          {{/onSale}}
          {{^onSale}}
          <span class="woocommerce-Price-amount amount"><bdi><span class="woocommerce-Price-currencySymbol">₪</span>{{price}}</bdi></span>
          {{/onSale}}
        </div>
      </div>

      <form class="group-data-[direction=changed]:max-w-full max-w-[210px] w-full m-auto md:max-w-[121px]" method="post" enctype="multipart/form-data">
        <a href="{{url}}" rel="nofollow" class="css-out-of-stock-button font-text button w-full block text-lg font-bold py-1.5 leading-normal ease-in duration-100 md:py-1.5">
          לצפייה במוצר
        </a>
      </form>
    </div>

  </div>
</div>
HTML;
}

function semantix_gp_currency_symbol() {
	if ( function_exists( 'get_woocommerce_currency_symbol' ) ) {
		return html_entity_decode( get_woocommerce_currency_symbol() );
	}
	return '₪';
}

/**
 * Merge stored options over defaults.
 */
/**
 * Whether this page belongs to a product category the concierge stays off on:
 * the category archive or one of its subcategories, or a product in any of them.
 */
function semantix_gp_concierge_excluded_here( $opts ) {
	if ( ! taxonomy_exists( 'product_cat' ) ) {
		return false;
	}
	$slugs = array_filter( preg_split( '/[\s,]+/', (string) ( $opts['concierge_excluded_categories'] ?? '' ) ) );
	if ( ! $slugs ) {
		return false;
	}
	$ids = array();
	foreach ( $slugs as $slug ) {
		$term = get_term_by( 'slug', $slug, 'product_cat' );
		if ( $term && ! is_wp_error( $term ) ) {
			$ids[] = (int) $term->term_id;
			$children = get_term_children( $term->term_id, 'product_cat' );
			if ( ! is_wp_error( $children ) ) {
				$ids = array_merge( $ids, array_map( 'intval', $children ) );
			}
		}
	}
	if ( ! $ids ) {
		return false;
	}
	if ( is_tax( 'product_cat' ) ) {
		return in_array( (int) get_queried_object_id(), $ids, true );
	}
	if ( function_exists( 'is_product' ) && is_product() ) {
		return has_term( $ids, 'product_cat', get_queried_object_id() );
	}
	return false;
}

function semantix_gp_get_options() {
	$stored = get_option( 'semantix_gp_options', array() );
	if ( ! is_array( $stored ) ) {
		$stored = array();
	}
	// A site that ran 1.0.x may still have that version's untouched English
	// concierge defaults (and its brown accent) saved. Those were never the
	// merchant's own choice, so they give way to the current Hebrew defaults.
	$legacy = array(
		'concierge_color'              => '#8b7355',
		'concierge_kicker'             => 'AI CONCIERGE',
		'concierge_heading'            => "Let's find the right fit",
		'concierge_intro_text'         => "We couldn't find an exact match, so I'm searching more broadly for you.",
		'concierge_placeholder'        => 'Tell me more about what you\'re looking for…',
		'concierge_thinking_text'      => 'Checking the catalog for you',
		'concierge_result_count_text'  => '{count} matching results',
		'concierge_error_text'         => 'Something went wrong. Please try again.',
		'concierge_connect_error_text' => "Couldn't connect right now. Please try again.",
		'concierge_nudge_delay'        => 10,
	);
	foreach ( $legacy as $key => $old_default ) {
		if ( isset( $stored[ $key ] ) && (string) $stored[ $key ] === (string) $old_default ) {
			unset( $stored[ $key ] );
		}
	}
	return wp_parse_args( $stored, semantix_gp_defaults() );
}

/* -------------------------------------------------------------------------
 * Front-end: enqueue assets and pass config to JS.
 * ---------------------------------------------------------------------- */

add_action( 'wp_enqueue_scripts', 'semantix_gp_enqueue' );
function semantix_gp_enqueue() {
	$opts = semantix_gp_get_options();

	if ( empty( $opts['enabled'] ) || empty( $opts['api_base'] ) ) {
		return;
	}

	/* ---- Site-wide cart/checkout attribution ----
	 * Has to run on every page, not just search pages: a shopper searches on
	 * one page, adds the item from its product page (possibly a new tab), then
	 * checks out somewhere else entirely. This is the piece the previously-
	 * deployed plugin never had — see the file header. */
	if ( class_exists( 'WooCommerce' ) && ! empty( $opts['track_clicks'] ) ) {
		$product_id   = '';
		$product_name = '';
		if ( function_exists( 'is_product' ) && is_product() && function_exists( 'wc_get_product' ) ) {
			$product = wc_get_product( get_queried_object_id() );
			if ( $product ) {
				$product_id   = (string) $product->get_id();
				$product_name = $product->get_name();
			}
		}

		wp_enqueue_script(
			'semantix-gp-commerce-tracking',
			SEMANTIX_GP_URL . 'assets/semantix-commerce-tracking.js',
			array(),
			SEMANTIX_GP_VERSION,
			true
		);

		wp_localize_script(
			'semantix-gp-commerce-tracking',
			'SemantixCommerceTracking',
			array(
				'apiBase'     => rtrim( $opts['api_base'], '/' ),
				'apiKey'      => $opts['api_key'],
				'platform'    => 'woocommerce',
				'siteUrl'     => home_url( '/' ),
				'currency'    => function_exists( 'get_woocommerce_currency' ) ? get_woocommerce_currency() : 'ILS',
				'productId'   => $product_id,
				'productName' => $product_name,
				// Sent with every cart/checkout event next to the localStorage
				// session_id, so logged-in activity is tied to the customer.
				'userId'      => get_current_user_id() ?: '',
			)
		);
	}

	semantix_gp_enqueue_profile( $opts );

	wp_enqueue_style(
		'semantix-gp-ac',
		SEMANTIX_GP_URL . 'assets/semantix-autocomplete.css',
		array(),
		SEMANTIX_GP_VERSION
	);

	wp_enqueue_script(
		'semantix-gp-ac',
		SEMANTIX_GP_URL . 'assets/semantix-autocomplete.js',
		array(),
		SEMANTIX_GP_VERSION,
		true
	);

	if ( ! empty( $opts['placeholder_enabled'] ) ) {
		wp_enqueue_script(
			'semantix-gp-placeholder',
			SEMANTIX_GP_URL . 'assets/semantix-placeholder.js',
			array(),
			SEMANTIX_GP_VERSION,
			true
		);
		wp_localize_script(
			'semantix-gp-placeholder',
			'SemantixPlaceholder',
			array(
				'selector' => $opts['selector'],
				'texts'    => array_values( array_filter( array_map( 'trim', preg_split( '/\r\n|\r|\n/', (string) $opts['placeholder_texts'] ) ) ) ),
				'speed'    => (int) $opts['placeholder_speed'],
			)
		);
	}

	wp_localize_script(
		'semantix-gp-ac',
		'SemantixAC',
		array(
			'apiBase'     => rtrim( $opts['api_base'], '/' ),
			'apiKey'      => $opts['api_key'],
			'selector'    => $opts['selector'],
			'minChars'    => (int) $opts['min_chars'],
			'debounce'    => (int) $opts['debounce'],
			'maxHeight'   => (int) $opts['max_height'],
			'widthMode'   => $opts['width_mode'],
			'fixedWidth'  => (int) $opts['fixed_width'],
			'offset'      => (int) $opts['offset'],
			'currency'    => $opts['currency'],
			'clickAction' => $opts['click_action'],
			'newTab'      => (int) $opts['new_tab'],
			'headerLabel' => $opts['header_label'],
			'saleLabelText' => $opts['sale_label_text'],
			'priceDecimals' => $opts['price_decimals'],
			'searchUrl'   => home_url( '/' ),
			// Previously missing: without these, a suggestion click was never
			// reported to /product-click at all (see file header, fix #1).
			'trackClicks' => (int) $opts['track_clicks'],
			'clickSource' => $opts['click_source'],
			'userId'      => get_current_user_id() ?: '',
			'platform'    => class_exists( 'WooCommerce' ) ? 'woocommerce' : 'wordpress',
		)
	);

	/* ---- Search results page takeover (search pages), and the smart-search
	 * widget + concierge (every page) ---- */
	$is_search_page = ! empty( $opts['search_enabled'] ) && is_search();
	// 1.4.0: no smart search or concierge on excluded sections (NeuroBrave).
	if ( ! $is_search_page && semantix_gp_concierge_excluded_here( $opts ) ) {
		$opts['concierge_enabled'] = 0;
	}
	if ( ! $is_search_page && empty( $opts['concierge_enabled'] ) ) {
		return;
	}

	global $wp_query;
	$is_empty_search = $is_search_page && $wp_query instanceof WP_Query && 0 === (int) $wp_query->post_count;

	$page_product_id = '';
	if ( function_exists( 'is_product' ) && is_product() ) {
		$page_product_id = (string) get_queried_object_id();
	}

	$card_template = trim( $opts['card_template'] ) !== '' ? $opts['card_template'] : semantix_gp_default_card_template();

	wp_enqueue_style(
		'semantix-gp-search',
		SEMANTIX_GP_URL . 'assets/semantix-search.css',
		array(),
		SEMANTIX_GP_VERSION
	);

	wp_enqueue_script(
		'semantix-gp-search',
		SEMANTIX_GP_URL . 'assets/semantix-search.js',
		array(),
		SEMANTIX_GP_VERSION,
		true
	);

	wp_localize_script(
		'semantix-gp-search',
		'SemantixSearch',
		array(
			'apiBase'          => rtrim( $opts['api_base'], '/' ),
			'apiKey'           => $opts['api_key'],
			'isSearch'         => $is_search_page ? 1 : 0,
			'query'            => $is_search_page ? get_search_query() : '',
			'pageProductId'    => $page_product_id,
			'context'          => $opts['search_context'],
			'contentSelector'  => $opts['content_selector'],
			'cardTemplate'     => $card_template,
			'gridClass'        => $opts['grid_class'],
			'priceDecimals'    => $opts['price_decimals'],
			'specialLabelTemplate' => $opts['special_label_template'],
			'saleLabelText'    => $opts['sale_label_text'],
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

			/* ---- Concierge chat ---- */
			'conciergeEnabled'          => (int) $opts['concierge_enabled'],
			'conciergeColor'            => $opts['concierge_color'],
			'conciergeKicker'           => $opts['concierge_kicker'],
			'conciergeHeading'          => $opts['concierge_heading'],
			'conciergeIntroText'        => $opts['concierge_intro_text'],
			'conciergeKnownWeakText'    => $opts['concierge_known_weak_text'],
			'conciergeRephrasedText'    => $opts['concierge_rephrased_text'],
			'conciergeConsultativeText' => $opts['concierge_consultative_text'],
			'conciergePlaceholder'      => $opts['concierge_placeholder'],
			'conciergeThinkingText'     => $opts['concierge_thinking_text'],
			'conciergeResultCountText'  => $opts['concierge_result_count_text'],
			'currencySymbol'            => semantix_gp_currency_symbol(),
			'conciergeErrorText'        => $opts['concierge_error_text'],
			'conciergeConnectErrorText' => $opts['concierge_connect_error_text'],
			'conciergePromptBar'         => (int) $opts['concierge_prompt_bar'],
			'conciergePromptText'        => $opts['concierge_prompt_text'],
			'conciergePromptPlaceholder' => $opts['concierge_prompt_placeholder'],
			'conciergePromptButtonText'  => $opts['concierge_prompt_button_text'],
			'conciergeNudge'             => (int) $opts['concierge_nudge'],
			'conciergeNudgeDelay'        => (int) $opts['concierge_nudge_delay'],
			'conciergeRephrase'          => (int) $opts['concierge_rephrase'],
			'conciergeWidgetText'        => $opts['concierge_widget_text'],
		)
	);
}

/* -------------------------------------------------------------------------
 * Server-side completed-order tracking.
 * This is fix #2 from the file header: a reliable, server-rendered source for
 * `checkout_events` (funnel_stage: purchase) that doesn't depend on any
 * client-side script surviving the checkout flow. Modeled on semantix-beautics,
 * which already runs this in production.
 * ---------------------------------------------------------------------- */

add_action( 'woocommerce_checkout_create_order', 'semantix_gp_attach_order_attribution', 20, 2 );
add_action( 'woocommerce_store_api_checkout_update_order_from_request', 'semantix_gp_attach_order_attribution', 20, 2 );
add_action( 'woocommerce_thankyou', 'semantix_gp_track_order_completed', 20, 1 );
add_action( 'template_redirect', 'semantix_gp_maybe_track_order_received', 20 );
add_action( 'template_redirect', 'semantix_gp_link_account_session', 30 );

function semantix_gp_tracking_cookie( $name ) {
	if ( ! isset( $_COOKIE[ $name ] ) ) {
		return '';
	}
	return sanitize_text_field( wp_unslash( $_COOKIE[ $name ] ) );
}

/**
 * 1.4.0: a signed-in customer's details for their browser session, sent
 * server-side once per session (never printed into the page). Non-blocking, so
 * the page never waits on it.
 */
function semantix_gp_link_account_session() {
	if ( is_admin() || wp_doing_ajax() || ! is_user_logged_in() ) {
		return;
	}
	$opts = semantix_gp_get_options();
	if ( empty( $opts['enabled'] ) || empty( $opts['track_clicks'] ) || empty( $opts['api_base'] ) ) {
		return;
	}
	$session = semantix_gp_tracking_cookie( 'semantix_sid' );
	if ( ! preg_match( '/^(sess|user)-[A-Za-z0-9-]{1,180}$/', $session ) ) {
		return;
	}
	$user_id = get_current_user_id();
	if ( get_user_meta( $user_id, '_semantix_gp_linked_session', true ) === $session ) {
		return;
	}
	$user  = wp_get_current_user();
	$email = $user->user_email;
	$first = $user->first_name;
	$phone = '';
	if ( class_exists( 'WC_Customer' ) ) {
		try {
			$customer = new WC_Customer( $user_id );
			$email    = $customer->get_billing_email() ?: $email;
			$first    = $customer->get_billing_first_name() ?: $first;
			$phone    = $customer->get_billing_phone();
		} catch ( Exception $e ) {
			// Fall back to the WordPress account fields.
		}
	}
	if ( ! $email && ! $phone ) {
		return;
	}
	update_user_meta( $user_id, '_semantix_gp_linked_session', $session );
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

/**
 * Persist browser attribution on the order for classic and block checkout, so
 * it survives to the thank-you page even if the cookie has since expired.
 */
function semantix_gp_attach_order_attribution( $order, $request = null ) {
	if ( ! is_a( $order, 'WC_Order' ) ) {
		return;
	}
	$query   = semantix_gp_tracking_cookie( 'semantix_last_search' );
	$session = semantix_gp_tracking_cookie( 'semantix_sid' );
	if ( $query ) {
		$order->update_meta_data( '_semantix_gp_search_query', substr( $query, 0, 500 ) );
	}
	if ( preg_match( '/^(sess|user)-[A-Za-z0-9-]{1,180}$/', $session ) ) {
		$order->update_meta_data( '_semantix_gp_session_id', $session );
	}
}

/**
 * Catch block Order Confirmation pages, which do not always fire the legacy
 * woocommerce_thankyou template hook.
 */
function semantix_gp_maybe_track_order_received() {
	if ( is_admin() || ! function_exists( 'is_order_received_page' ) || ! is_order_received_page() ) {
		return;
	}
	$order_id = absint( get_query_var( 'order-received' ) );
	if ( ! $order_id && isset( $_GET['order'] ) ) {
		$order_id = absint( wp_unslash( $_GET['order'] ) );
	}
	if ( $order_id ) {
		semantix_gp_track_order_completed( $order_id );
	}
}

/**
 * Report a completed order once. Order meta is used for dedup so this works
 * with both classic storage and HPOS.
 *
 * Unlike the beautics reference this fires regardless of whether a search
 * query was attributed — see the file header for why. `search_query` is null
 * on an unattributed order instead of the whole order going unreported.
 */
function semantix_gp_track_order_completed( $order_id ) {
	$opts = semantix_gp_get_options();
	if ( ! $order_id || empty( $opts['enabled'] ) || empty( $opts['track_clicks'] ) || empty( $opts['api_base'] ) || ! function_exists( 'wc_get_order' ) ) {
		return;
	}

	$order = wc_get_order( $order_id );
	if ( ! $order || ! is_a( $order, 'WC_Order' ) || $order->get_meta( '_semantix_gp_purchase_tracked' ) ) {
		return;
	}
	// 1.4.7: a thank-you page reopened days later is not a new purchase.
	$created = $order->get_date_created();
	if ( $created && $created->getTimestamp() < time() - 2 * DAY_IN_SECONDS ) {
		return;
	}

	// The thank-you page is the shopper's own request, so their cookies are a
	// valid fallback here (never in the ERP paths below, which run as admin,
	// webhook or cron requests).
	$query = (string) $order->get_meta( '_semantix_gp_search_query' );
	if ( ! $query ) {
		$query = semantix_gp_tracking_cookie( 'semantix_last_search' );
	}
	$session = (string) $order->get_meta( '_semantix_gp_session_id' );
	if ( ! preg_match( '/^(sess|user)-[A-Za-z0-9-]{1,180}$/', $session ) ) {
		$session = semantix_gp_tracking_cookie( 'semantix_sid' );
	}

	$erp      = semantix_gp_find_erp_number( $order, false );
	$document = semantix_gp_order_document( $order, $query, $session );
	$document = array_merge(
		$document,
		array(
			'event_type'          => 'checkout_completed',
			'original_event_type' => 'purchase',
			// 1.4.5: the ERP order number (SO-…) when it is already on the order.
			// Usually it arrives later; then order_erp_confirmed reports it.
			'erp_number'          => $erp ? $erp['number'] : null,
			// 1.4.0: who bought, so the session's searches and concierge
			// conversations are tied to the customer. Server-side only.
			'customer'            => array(
				'email'      => $order->get_billing_email(),
				'first_name' => $order->get_billing_first_name(),
				'phone'      => $order->get_billing_phone(),
			),
			'source'              => 'woocommerce_thankyou',
			'page_url'            => home_url( add_query_arg( array(), isset( $_SERVER['REQUEST_URI'] ) ? wp_unslash( $_SERVER['REQUEST_URI'] ) : '' ) ),
			'user_agent'          => isset( $_SERVER['HTTP_USER_AGENT'] ) ? sanitize_text_field( wp_unslash( $_SERVER['HTTP_USER_AGENT'] ) ) : null,
		)
	);

	if ( semantix_gp_send_tracking_event( $opts, $document, 5, $order_id ) ) {
		$order->update_meta_data( '_semantix_gp_purchase_tracked', gmdate( 'c' ) );
		semantix_gp_mark_attribution_sent( $order, $document );
		$order->save();
		if ( $erp ) {
			semantix_gp_confirm_erp_order( $order_id );
		}
	}
}

/**
 * Order fields shared by the purchase event and the ERP confirmation.
 */
function semantix_gp_order_document( $order, $query, $session ) {
	$items      = array();
	$cart_count = 0;
	foreach ( $order->get_items() as $item ) {
		$product     = $item->get_product();
		$quantity    = (int) $item->get_quantity();
		$cart_count += $quantity;
		$items[]     = array(
			'product_id'   => $product ? (string) $product->get_id() : '',
			'product_name' => $item->get_name(),
			'quantity'     => $quantity,
			'price'        => (float) $order->get_line_total( $item, false, false ),
		);
	}
	$user_id = $order->get_customer_id();
	return array(
		'search_query'   => $query ? substr( $query, 0, 500 ) : null,
		'session_id'     => $session ?: null,
		'sessionId'      => $session ?: null,
		'user_id'        => $user_id ? (string) $user_id : null,
		'is_logged_in'   => (bool) $user_id,
		'order_id'       => (string) $order->get_id(),
		'order_number'   => (string) $order->get_order_number(),
		'order_status'   => $order->get_status(),
		'is_paid'        => (bool) $order->is_paid(),
		'order_total'    => (float) $order->get_total(),
		'currency'       => $order->get_currency(),
		'cart_count'     => $cart_count,
		'cart_items'     => $items,
		'payment_method' => $order->get_payment_method(),
		'platform'       => 'woocommerce',
		'site_url'       => home_url( '/' ),
		'order_created'  => $order->get_date_created() ? $order->get_date_created()->date( 'c' ) : null,
		'timestamp'      => gmdate( 'c' ),
		// 1.4.9: where the buyer came from and which city they buy from.
		'attribution'    => semantix_gp_order_attribution( $order ),
		'buyer_location' => semantix_gp_order_location( $order ),
	);
}

/* -------------------------------------------------------------------------
 * 1.4.9: campaign source and buyer city.
 * WooCommerce Order Attribution (on at garmin.co.il) stores on every order
 * the visit that led to it: source type, referrer, UTM fields, landing page,
 * pages and visits. We read that meta and send it with the order events.
 * Nothing new runs in the browser. Landing page and referrer lose their
 * query string except utm_* fields; ad click ids (gclid, fbclid…) are kept
 * only as their names, never their values.
 * Location = billing / shipping city and country. No street, no postcode.
 * ---------------------------------------------------------------------- */

/** Ad click-id parameter names reported by name only. */
function semantix_gp_click_id_names() {
	return array( 'gclid', 'gbraid', 'wbraid', 'gad_source', 'fbclid', 'ttclid', 'msclkid', 'li_fat_id', 'twclid', 'sccid', 'epik' );
}

/**
 * A URL cut down to scheme, host, path and its utm_* parameters.
 * Returns [ url, click id names found ].
 */
function semantix_gp_clean_attribution_url( $url ) {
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
			if ( in_array( $key, semantix_gp_click_id_names(), true ) ) {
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
function semantix_gp_order_attribution( $order ) {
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
			list( $url, $ids ) = semantix_gp_clean_attribution_url( $raw[ $field ] );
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
function semantix_gp_order_location( $order ) {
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
function semantix_gp_mark_attribution_sent( $order, $document ) {
	if ( ! empty( $document['attribution'] ) || ! empty( $document['buyer_location'] ) ) {
		$order->update_meta_data( '_semantix_gp_attr_tracked', gmdate( 'c' ) );
	}
}

/**
 * Older orders (up to 90 days), walked newest to oldest, 60 per hourly run
 * and never past 20 seconds. The cursor is the oldest creation time done.
 */
function semantix_gp_attribution_backfill() {
	if ( ! function_exists( 'wc_get_orders' ) ) {
		return;
	}
	$cursor = (int) get_option( 'semantix_gp_attr_backfill_cursor', 0 );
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
		update_option( 'semantix_gp_attr_backfill_cursor', -1, false );
		return;
	}
	$started = time();
	foreach ( (array) $ids as $id ) {
		if ( time() - $started > 20 ) {
			break;
		}
		semantix_gp_report_attribution( $id );
		$order = wc_get_order( $id );
		if ( $order && $order->get_date_created() ) {
			$cursor = min( $cursor, $order->get_date_created()->getTimestamp() );
		}
	}
	update_option( 'semantix_gp_attr_backfill_cursor', $cursor, false );
}

/**
 * Backfill: orders placed before 1.4.9 already reported their payment, so
 * their source and city would never arrive. The hourly sweep sends them once
 * per order as event order_attribution (event_id attr-<order>).
 */
function semantix_gp_report_attribution( $order_id ) {
	$opts = semantix_gp_get_options();
	if ( ! $order_id || empty( $opts['enabled'] ) || empty( $opts['track_clicks'] ) || empty( $opts['api_base'] ) || ! function_exists( 'wc_get_order' ) ) {
		return false;
	}
	$order = wc_get_order( $order_id );
	if ( ! $order || ! is_a( $order, 'WC_Order' ) || $order->get_meta( '_semantix_gp_attr_tracked' ) ) {
		return false;
	}
	$session = (string) $order->get_meta( '_semantix_gp_session_id' );
	if ( ! preg_match( '/^(sess|user)-[A-Za-z0-9-]{1,180}$/', $session ) ) {
		$session = '';
	}
	$document = array_merge(
		semantix_gp_order_document( $order, (string) $order->get_meta( '_semantix_gp_search_query' ), $session ),
		array(
			'event_type' => 'order_attribution',
			'event_id'   => 'attr-' . $order->get_id(),
			'source'     => 'order_attribution',
		)
	);
	if ( empty( $document['attribution'] ) && empty( $document['buyer_location'] ) ) {
		// Nothing to tell yet; mark it so the sweep does not reload it hourly.
		$order->update_meta_data( '_semantix_gp_attr_tracked', 'empty' );
		$order->save();
		return false;
	}
	if ( ! semantix_gp_send_tracking_event( $opts, $document, 3, $order_id ) ) {
		return false;
	}
	$order->update_meta_data( '_semantix_gp_attr_tracked', gmdate( 'c' ) );
	$order->save();
	return true;
}

/**
 * POST one event to /search-to-cart. True on a 2xx answer.
 */
function semantix_gp_send_tracking_event( $opts, $document, $timeout, $order_id ) {
	$headers = array( 'Content-Type' => 'application/json' );
	if ( ! empty( $opts['api_key'] ) ) {
		$headers['X-API-Key'] = $opts['api_key'];
	}
	$response = wp_remote_post(
		rtrim( $opts['api_base'], '/' ) . '/search-to-cart',
		array(
			'timeout' => $timeout,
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
			return true;
		}
		// Surface delivery failures in the debug log instead of failing silently —
		// this endpoint going dark for a month is exactly what we're trying to
		// stop happening again unnoticed.
		if ( defined( 'WP_DEBUG' ) && WP_DEBUG ) {
			error_log( sprintf( '[Semantix Garmin] /search-to-cart rejected %s for order %d: HTTP %s', $document['event_type'], $order_id, $code ) );
		}
	} elseif ( defined( 'WP_DEBUG' ) && WP_DEBUG ) {
		error_log( sprintf( '[Semantix Garmin] /search-to-cart request failed for %s, order %d: %s', $document['event_type'], $order_id, $response->get_error_message() ) );
	}
	return false;
}

/* -------------------------------------------------------------------------
 * 1.4.5: ERP confirmation.
 * Only an order that received an ERP number (SO-…) is a real purchase:
 * the thank-you page also shows for orders whose payment failed or is still
 * pending. The ERP writes its number some time after payment, and we do not
 * know under which meta key, so every order meta value (including stored
 * ERP responses) is searched for SO-, and the key that held it is reported.
 * Three ways in, all ending in semantix_gp_confirm_erp_order() once per order:
 *   - any order save (woocommerce_update_order: classic and HPOS),
 *   - direct post meta writes on classic order storage,
 *   - an hourly sweep over the last 14 days (also backfills on install).
 * ---------------------------------------------------------------------- */

add_action( 'woocommerce_update_order', 'semantix_gp_queue_erp_check', 20, 1 );
add_action( 'added_post_meta', 'semantix_gp_erp_meta_written', 20, 4 );
add_action( 'updated_post_meta', 'semantix_gp_erp_meta_written', 20, 4 );
add_action( 'shutdown', 'semantix_gp_run_erp_checks', 5 );
add_action( 'semantix_gp_erp_sweep', 'semantix_gp_erp_sweep' );
add_action( 'init', 'semantix_gp_schedule_erp_sweep' );
register_deactivation_hook( __FILE__, 'semantix_gp_unschedule_erp_sweep' );

/** The ERP number inside any text: SO- followed by letters, digits, - _ / . */
function semantix_gp_match_erp_number( $text ) {
	if ( ! is_string( $text ) || false === strpos( $text, 'SO-' ) ) {
		return '';
	}
	if ( preg_match( '~(?<![A-Za-z0-9])SO-[A-Za-z0-9][A-Za-z0-9_/-]{0,60}~', $text, $m ) ) {
		return $m[0];
	}
	return '';
}

/** Arrays and objects (a stored ERP response) are searched as JSON. */
function semantix_gp_meta_text( $value ) {
	if ( is_string( $value ) ) {
		return $value;
	}
	if ( is_scalar( $value ) ) {
		return (string) $value;
	}
	$json = wp_json_encode( $value );
	return is_string( $json ) ? $json : '';
}

/**
 * @return array|null { number, source } — source names the meta key or "note".
 */
function semantix_gp_find_erp_number( $order, $with_notes ) {
	foreach ( $order->get_meta_data() as $meta ) {
		$data = $meta->get_data();
		$key  = (string) $data['key'];
		if ( 0 === strpos( $key, '_semantix_gp_' ) ) {
			continue;
		}
		$number = semantix_gp_match_erp_number( semantix_gp_meta_text( $data['value'] ) );
		if ( $number ) {
			return array( 'number' => $number, 'source' => 'meta:' . substr( $key, 0, 120 ) );
		}
	}
	if ( $with_notes && function_exists( 'wc_get_order_notes' ) ) {
		foreach ( wc_get_order_notes( array( 'order_id' => $order->get_id(), 'limit' => 30 ) ) as $note ) {
			$number = semantix_gp_match_erp_number( (string) $note->content );
			if ( $number ) {
				return array( 'number' => $number, 'source' => 'note' );
			}
		}
	}
	return null;
}

function semantix_gp_queue_erp_check( $order_id ) {
	$order_id = absint( $order_id );
	if ( $order_id ) {
		$GLOBALS['semantix_gp_erp_queue'][ $order_id ] = true;
	}
}

function semantix_gp_erp_meta_written( $meta_id, $object_id, $meta_key, $meta_value ) {
	if ( 0 === strpos( (string) $meta_key, '_semantix_gp_' ) ) {
		return;
	}
	if ( ! semantix_gp_match_erp_number( semantix_gp_meta_text( $meta_value ) ) ) {
		return;
	}
	if ( 'shop_order' === get_post_type( $object_id ) ) {
		semantix_gp_queue_erp_check( $object_id );
	}
}

/** Checks run at the end of the request, never inside the order save itself. */
function semantix_gp_run_erp_checks() {
	if ( empty( $GLOBALS['semantix_gp_erp_queue'] ) ) {
		return;
	}
	$ids                              = array_slice( array_keys( $GLOBALS['semantix_gp_erp_queue'] ), 0, 20 );
	$GLOBALS['semantix_gp_erp_queue'] = array();
	foreach ( $ids as $id ) {
		semantix_gp_confirm_erp_order( $id );
	}
}

/**
 * Report an order's ERP number once (event order_erp_confirmed). The fixed
 * event_id makes the server ignore any resend of the same order.
 */
function semantix_gp_confirm_erp_order( $order_id, $with_notes = false ) {
	$opts = semantix_gp_get_options();
	if ( ! $order_id || empty( $opts['enabled'] ) || empty( $opts['track_clicks'] ) || empty( $opts['api_base'] ) || ! function_exists( 'wc_get_order' ) ) {
		return false;
	}
	$order = wc_get_order( $order_id );
	if ( ! $order || ! is_a( $order, 'WC_Order' ) || $order->get_meta( '_semantix_gp_erp_tracked' ) ) {
		return false;
	}
	$erp = semantix_gp_find_erp_number( $order, $with_notes );
	if ( ! $erp ) {
		return false;
	}

	// Attribution only from the order: this request is not the shopper's.
	$session = (string) $order->get_meta( '_semantix_gp_session_id' );
	if ( ! preg_match( '/^(sess|user)-[A-Za-z0-9-]{1,180}$/', $session ) ) {
		$session = '';
	}
	$created  = $order->get_date_created();
	$document = array_merge(
		semantix_gp_order_document( $order, (string) $order->get_meta( '_semantix_gp_search_query' ), $session ),
		array(
			'event_type'    => 'order_erp_confirmed',
			'event_id'      => 'erp-' . $order->get_id(),
			'erp_number'    => $erp['number'],
			'erp_source'    => $erp['source'],
			'source'        => 'erp_number',
		)
	);

	if ( ! semantix_gp_send_tracking_event( $opts, $document, 3, $order_id ) ) {
		return false;
	}
	$order->update_meta_data( '_semantix_gp_erp_tracked', $erp['number'] );
	$order->save();
	return true;
}

function semantix_gp_schedule_erp_sweep() {
	if ( ! wp_next_scheduled( 'semantix_gp_erp_sweep' ) ) {
		wp_schedule_event( time() + 300, 'hourly', 'semantix_gp_erp_sweep' );
	}
}

function semantix_gp_unschedule_erp_sweep() {
	wp_clear_scheduled_hook( 'semantix_gp_erp_sweep' );
}

/** Hourly: the newest 300 orders of the last 14 days not yet confirmed. */
function semantix_gp_erp_sweep() {
	if ( ! function_exists( 'wc_get_orders' ) ) {
		return;
	}
	$ids = wc_get_orders(
		array(
			'type'         => 'shop_order',
			'limit'        => 300,
			'orderby'      => 'date',
			'order'        => 'DESC',
			'return'       => 'ids',
			'date_created' => '>' . ( time() - 14 * DAY_IN_SECONDS ),
		)
	);
	foreach ( (array) $ids as $id ) {
		semantix_gp_report_payment_state( $id );
		semantix_gp_confirm_erp_order( $id, true );
		semantix_gp_report_attribution( $id );
	}
	semantix_gp_attribution_backfill();
}

/* -------------------------------------------------------------------------
 * 1.4.7: payment state straight from WooCommerce.
 * The thank-you page is not proof of payment (it shows for failed Pelecard
 * payments too) and some shoppers never reach it. When an order becomes
 * paid, fails, is cancelled or refunded, event order_payment reports it once
 * per state (event_id pay-<order>-<state>, so the server drops resends).
 * Sent at the end of the request, from order meta only (the request may be
 * the payment gateway's callback, not the shopper). The hourly sweep
 * reports the same for the last 14 days, so orders from before install and
 * missed callbacks are covered.
 * ---------------------------------------------------------------------- */

add_action( 'woocommerce_payment_complete', 'semantix_gp_queue_payment_check', 20, 1 );
add_action( 'woocommerce_order_status_changed', 'semantix_gp_queue_payment_check', 20, 1 );
add_action( 'shutdown', 'semantix_gp_run_payment_checks', 6 );

function semantix_gp_queue_payment_check( $order_id ) {
	$order_id = absint( $order_id );
	if ( $order_id ) {
		$GLOBALS['semantix_gp_payment_queue'][ $order_id ] = true;
	}
}

function semantix_gp_run_payment_checks() {
	if ( empty( $GLOBALS['semantix_gp_payment_queue'] ) ) {
		return;
	}
	$ids                                  = array_slice( array_keys( $GLOBALS['semantix_gp_payment_queue'] ), 0, 20 );
	$GLOBALS['semantix_gp_payment_queue'] = array();
	foreach ( $ids as $id ) {
		semantix_gp_report_payment_state( $id );
	}
}

/** paid | failed | cancelled | refunded, or '' while pending / on hold. */
function semantix_gp_payment_state( $order ) {
	$status = $order->get_status();
	if ( 'refunded' === $status ) {
		return 'refunded';
	}
	if ( 'cancelled' === $status || 'failed' === $status ) {
		return $status;
	}
	return $order->is_paid() ? 'paid' : '';
}

function semantix_gp_report_payment_state( $order_id ) {
	$opts = semantix_gp_get_options();
	if ( ! $order_id || empty( $opts['enabled'] ) || empty( $opts['track_clicks'] ) || empty( $opts['api_base'] ) || ! function_exists( 'wc_get_order' ) ) {
		return false;
	}
	$order = wc_get_order( $order_id );
	if ( ! $order || ! is_a( $order, 'WC_Order' ) ) {
		return false;
	}
	$state = semantix_gp_payment_state( $order );
	if ( ! $state ) {
		return false;
	}
	$sent = array_filter( explode( ',', (string) $order->get_meta( '_semantix_gp_payment_tracked' ) ) );
	if ( in_array( $state, $sent, true ) ) {
		return false;
	}

	$session = (string) $order->get_meta( '_semantix_gp_session_id' );
	if ( ! preg_match( '/^(sess|user)-[A-Za-z0-9-]{1,180}$/', $session ) ) {
		$session = '';
	}
	$paid     = $order->get_date_paid();
	$document = array_merge(
		semantix_gp_order_document( $order, (string) $order->get_meta( '_semantix_gp_search_query' ), $session ),
		array(
			'event_type'    => 'order_payment',
			'event_id'      => 'pay-' . $order->get_id() . '-' . $state,
			'payment_state' => $state,
			'date_paid'     => $paid ? $paid->date( 'c' ) : null,
			'transaction'   => $order->get_transaction_id() ? true : false,
			'source'        => 'order_status',
		)
	);
	if ( ! semantix_gp_send_tracking_event( $opts, $document, 3, $order_id ) ) {
		return false;
	}
	$sent[] = $state;
	$order->update_meta_data( '_semantix_gp_payment_tracked', implode( ',', $sent ) );
	semantix_gp_mark_attribution_sent( $order, $document );
	$order->save();
	return true;
}

/* -------------------------------------------------------------------------
 * Admin: settings page.
 * ---------------------------------------------------------------------- */

add_action( 'admin_menu', 'semantix_gp_admin_menu' );
function semantix_gp_admin_menu() {
	add_options_page(
		__( 'Semantix Garmin', 'semantix-garmin' ),
		__( 'Semantix Garmin', 'semantix-garmin' ),
		'manage_options',
		'semantix-garmin',
		'semantix_gp_settings_page'
	);
}

add_action( 'admin_init', 'semantix_gp_register_settings' );
function semantix_gp_register_settings() {
	register_setting( 'semantix_gp_group', 'semantix_gp_options', 'semantix_gp_sanitize' );
}

function semantix_gp_sanitize( $input ) {
	$defaults = semantix_gp_defaults();
	$out      = array();

	$out['enabled']      = empty( $input['enabled'] ) ? 0 : 1;
	$out['new_tab']      = empty( $input['new_tab'] ) ? 0 : 1;
	$out['header_label'] = sanitize_text_field( $input['header_label'] ?? $defaults['header_label'] );
	$out['placeholder_enabled'] = empty( $input['placeholder_enabled'] ) ? 0 : 1;
	$out['placeholder_texts']   = sanitize_textarea_field( $input['placeholder_texts'] ?? $defaults['placeholder_texts'] );
	$out['placeholder_speed']   = max( 1500, min( 15000, (int) ( $input['placeholder_speed'] ?? $defaults['placeholder_speed'] ) ) );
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
	$out['click_action'] = in_array( $input['click_action'] ?? '', array( 'url', 'search', 'fill' ), true ) ? $input['click_action'] : 'url';

	/* ---- Search results page takeover ---- */
	$out['search_enabled']     = empty( $input['search_enabled'] ) ? 0 : 1;
	$out['track_clicks']       = empty( $input['track_clicks'] ) ? 0 : 1;
	$out['click_source']       = sanitize_text_field( $input['click_source'] ?? $defaults['click_source'] );
	$out['profile_tracking']   = empty( $input['profile_tracking'] ) ? 0 : 1;
	$out['profile_consent']    = empty( $input['profile_consent'] ) ? 0 : 1;
	$out['content_selector']   = sanitize_text_field( $input['content_selector'] ?? '' );
	$out['grid_class']         = sanitize_text_field( $input['grid_class'] ?? '' );
	$out['price_decimals']     = ( isset( $input['price_decimals'] ) && $input['price_decimals'] !== '' )
		? (string) max( 0, min( 3, (int) $input['price_decimals'] ) )
		: '';
	$out['search_context']     = sanitize_text_field( $input['search_context'] ?? '' );
	$out['fallback_image']     = esc_url_raw( trim( $input['fallback_image'] ?? '' ) );
	$out['loading_text']       = sanitize_text_field( $input['loading_text'] ?? $defaults['loading_text'] );
	$out['no_results_text']    = sanitize_text_field( $input['no_results_text'] ?? $defaults['no_results_text'] );
	$out['load_more_text']     = sanitize_text_field( $input['load_more_text'] ?? $defaults['load_more_text'] );
	$out['results_count_text'] = sanitize_text_field( $input['results_count_text'] ?? $defaults['results_count_text'] );
	$out['sale_label_text']    = sanitize_text_field( $input['sale_label_text'] ?? $defaults['sale_label_text'] );
	$out['card_template']      = isset( $input['card_template'] ) ? trim( wp_unslash( $input['card_template'] ) ) : '';
	$out['special_label_template'] = isset( $input['special_label_template'] ) ? trim( wp_unslash( $input['special_label_template'] ) ) : $defaults['special_label_template'];

	/* ---- Concierge chat ---- */
	$out['concierge_enabled']          = empty( $input['concierge_enabled'] ) ? 0 : 1;
	$out['concierge_color']            = sanitize_hex_color( $input['concierge_color'] ?? '' ) ?: $defaults['concierge_color'];
	$out['concierge_kicker']           = sanitize_text_field( $input['concierge_kicker'] ?? $defaults['concierge_kicker'] );
	$out['concierge_heading']          = sanitize_text_field( $input['concierge_heading'] ?? $defaults['concierge_heading'] );
	$out['concierge_intro_text']       = sanitize_text_field( $input['concierge_intro_text'] ?? $defaults['concierge_intro_text'] );
	$out['concierge_known_weak_text']  = sanitize_text_field( $input['concierge_known_weak_text'] ?? $defaults['concierge_known_weak_text'] );
	$out['concierge_rephrased_text']   = sanitize_text_field( $input['concierge_rephrased_text'] ?? $defaults['concierge_rephrased_text'] );
	$out['concierge_consultative_text'] = sanitize_text_field( $input['concierge_consultative_text'] ?? $defaults['concierge_consultative_text'] );
	$out['concierge_placeholder']      = sanitize_text_field( $input['concierge_placeholder'] ?? $defaults['concierge_placeholder'] );
	$out['concierge_thinking_text']    = sanitize_text_field( $input['concierge_thinking_text'] ?? $defaults['concierge_thinking_text'] );
	$out['concierge_result_count_text'] = sanitize_text_field( $input['concierge_result_count_text'] ?? $defaults['concierge_result_count_text'] );
	$out['concierge_error_text']       = sanitize_text_field( $input['concierge_error_text'] ?? $defaults['concierge_error_text'] );
	$out['concierge_connect_error_text'] = sanitize_text_field( $input['concierge_connect_error_text'] ?? $defaults['concierge_connect_error_text'] );
	$out['concierge_prompt_bar']         = empty( $input['concierge_prompt_bar'] ) ? 0 : 1;
	$out['concierge_prompt_text']        = sanitize_text_field( $input['concierge_prompt_text'] ?? $defaults['concierge_prompt_text'] );
	$out['concierge_prompt_placeholder'] = sanitize_text_field( $input['concierge_prompt_placeholder'] ?? $defaults['concierge_prompt_placeholder'] );
	$out['concierge_prompt_button_text'] = sanitize_text_field( $input['concierge_prompt_button_text'] ?? $defaults['concierge_prompt_button_text'] );
	$out['concierge_nudge']              = empty( $input['concierge_nudge'] ) ? 0 : 1;
	$out['concierge_nudge_delay']        = max( 3, min( 120, (int) ( $input['concierge_nudge_delay'] ?? $defaults['concierge_nudge_delay'] ) ) );
	$out['concierge_rephrase']           = empty( $input['concierge_rephrase'] ) ? 0 : 1;
	$out['concierge_widget_text']        = sanitize_text_field( $input['concierge_widget_text'] ?? $defaults['concierge_widget_text'] );
	$out['concierge_excluded_categories'] = implode( "\n", array_filter( array_map( 'sanitize_title', preg_split( '/[\s,]+/', (string) ( $input['concierge_excluded_categories'] ?? $defaults['concierge_excluded_categories'] ) ) ) ) );

	return $out;
}

function semantix_gp_settings_page() {
	$o = semantix_gp_get_options();
	?>
	<div class="wrap">
		<h1><?php esc_html_e( 'Semantix Garmin', 'semantix-garmin' ); ?></h1>
		<p><?php esc_html_e( 'Autocomplete, AI search results, concierge chat, and site-wide cart/checkout attribution tracking for garmin.co.il.', 'semantix-garmin' ); ?></p>
		<form method="post" action="options.php">
			<?php settings_fields( 'semantix_gp_group' ); ?>
			<table class="form-table" role="presentation">

				<tr>
					<th scope="row"><?php esc_html_e( 'Enabled', 'semantix-garmin' ); ?></th>
					<td><label><input type="checkbox" name="semantix_gp_options[enabled]" value="1" <?php checked( $o['enabled'], 1 ); ?>> <?php esc_html_e( 'Load autocomplete on the front-end', 'semantix-garmin' ); ?></label></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_api_base"><?php esc_html_e( 'API Base URL', 'semantix-garmin' ); ?></label></th>
					<td>
						<input type="text" id="sgp_api_base" class="regular-text" name="semantix_gp_options[api_base]" value="<?php echo esc_attr( $o['api_base'] ); ?>">
						<p class="description"><?php esc_html_e( 'Suggestions are fetched from {API Base}/autocomplete?query=...', 'semantix-garmin' ); ?></p>
					</td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_api_key"><?php esc_html_e( 'API Key', 'semantix-garmin' ); ?></label></th>
					<td>
						<input type="text" id="sgp_api_key" class="regular-text" name="semantix_gp_options[api_key]" value="<?php echo esc_attr( $o['api_key'] ); ?>">
						<p class="description"><?php esc_html_e( 'Sent as the X-API-Key request header.', 'semantix-garmin' ); ?></p>
					</td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_selector"><?php esc_html_e( 'Search input selector', 'semantix-garmin' ); ?></label></th>
					<td>
						<input type="text" id="sgp_selector" class="large-text code" name="semantix_gp_options[selector]" value="<?php echo esc_attr( $o['selector'] ); ?>">
					</td>
				</tr>

				<tr>
					<th scope="row"><?php esc_html_e( 'Dropdown width', 'semantix-garmin' ); ?></th>
					<td>
						<label><input type="radio" name="semantix_gp_options[width_mode]" value="match" <?php checked( $o['width_mode'], 'match' ); ?>> <?php esc_html_e( 'Match the search input width', 'semantix-garmin' ); ?></label><br>
						<label><input type="radio" name="semantix_gp_options[width_mode]" value="fixed" <?php checked( $o['width_mode'], 'fixed' ); ?>> <?php esc_html_e( 'Fixed width', 'semantix-garmin' ); ?></label>
						<input type="number" min="100" name="semantix_gp_options[fixed_width]" value="<?php echo esc_attr( $o['fixed_width'] ); ?>" class="small-text"> px
					</td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_max_height"><?php esc_html_e( 'Dropdown max height', 'semantix-garmin' ); ?></label></th>
					<td><input type="number" id="sgp_max_height" min="100" name="semantix_gp_options[max_height]" value="<?php echo esc_attr( $o['max_height'] ); ?>" class="small-text"> px</td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_offset"><?php esc_html_e( 'Vertical offset', 'semantix-garmin' ); ?></label></th>
					<td><input type="number" id="sgp_offset" min="0" name="semantix_gp_options[offset]" value="<?php echo esc_attr( $o['offset'] ); ?>" class="small-text"> px</td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_min_chars"><?php esc_html_e( 'Minimum characters', 'semantix-garmin' ); ?></label></th>
					<td><input type="number" id="sgp_min_chars" min="1" name="semantix_gp_options[min_chars]" value="<?php echo esc_attr( $o['min_chars'] ); ?>" class="small-text"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_debounce"><?php esc_html_e( 'Debounce (ms)', 'semantix-garmin' ); ?></label></th>
					<td><input type="number" id="sgp_debounce" min="0" name="semantix_gp_options[debounce]" value="<?php echo esc_attr( $o['debounce'] ); ?>" class="small-text"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_currency"><?php esc_html_e( 'Currency symbol', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_currency" name="semantix_gp_options[currency]" value="<?php echo esc_attr( $o['currency'] ); ?>" class="small-text"></td>
				</tr>

				<tr>
					<th scope="row"><?php esc_html_e( 'On suggestion click', 'semantix-garmin' ); ?></th>
					<td>
						<label><input type="radio" name="semantix_gp_options[click_action]" value="url" <?php checked( $o['click_action'], 'url' ); ?>> <?php esc_html_e( 'Open product URL (fall back to search)', 'semantix-garmin' ); ?></label><br>
						<label><input type="radio" name="semantix_gp_options[click_action]" value="search" <?php checked( $o['click_action'], 'search' ); ?>> <?php esc_html_e( 'Submit the search form with the suggestion text', 'semantix-garmin' ); ?></label><br>
						<label><input type="radio" name="semantix_gp_options[click_action]" value="fill" <?php checked( $o['click_action'], 'fill' ); ?>> <?php esc_html_e( 'Only fill the input', 'semantix-garmin' ); ?></label><br>
						<label style="margin-top:6px;display:inline-block"><input type="checkbox" name="semantix_gp_options[new_tab]" value="1" <?php checked( $o['new_tab'], 1 ); ?>> <?php esc_html_e( 'Open product URL in a new tab', 'semantix-garmin' ); ?></label>
					</td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_header_label"><?php esc_html_e( 'Suggestions header label', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_header_label" class="regular-text" name="semantix_gp_options[header_label]" value="<?php echo esc_attr( $o['header_label'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><?php esc_html_e( 'Rotating placeholder', 'semantix-garmin' ); ?></th>
					<td><label><input type="checkbox" name="semantix_gp_options[placeholder_enabled]" value="1" <?php checked( $o['placeholder_enabled'], 1 ); ?>> <?php esc_html_e( 'Cycle example searches in every search field on the site', 'semantix-garmin' ); ?></label></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_placeholder_texts"><?php esc_html_e( 'Placeholder texts', 'semantix-garmin' ); ?></label></th>
					<td>
						<textarea id="sgp_placeholder_texts" name="semantix_gp_options[placeholder_texts]" rows="6" class="large-text"><?php echo esc_textarea( $o['placeholder_texts'] ); ?></textarea>
						<p class="description"><?php esc_html_e( 'One example search per line.', 'semantix-garmin' ); ?></p>
					</td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_placeholder_speed"><?php esc_html_e( 'Placeholder change every', 'semantix-garmin' ); ?></label></th>
					<td><input type="number" id="sgp_placeholder_speed" min="1500" max="15000" step="500" name="semantix_gp_options[placeholder_speed]" value="<?php echo esc_attr( $o['placeholder_speed'] ); ?>" class="small-text"> <?php esc_html_e( 'milliseconds', 'semantix-garmin' ); ?></td>
				</tr>

			</table>

			<hr>
			<h2><?php esc_html_e( 'Search results page', 'semantix-garmin' ); ?></h2>
			<table class="form-table" role="presentation">

				<tr>
					<th scope="row"><?php esc_html_e( 'Enabled', 'semantix-garmin' ); ?></th>
					<td><label><input type="checkbox" name="semantix_gp_options[search_enabled]" value="1" <?php checked( $o['search_enabled'], 1 ); ?>> <?php esc_html_e( 'Take over the search results page', 'semantix-garmin' ); ?></label></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_content_selector"><?php esc_html_e( 'Content container selector', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_content_selector" class="large-text code" name="semantix_gp_options[content_selector]" value="<?php echo esc_attr( $o['content_selector'] ); ?>" placeholder="<?php esc_attr_e( 'leave blank to auto-detect', 'semantix-garmin' ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_grid_class"><?php esc_html_e( 'Grid CSS classes', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_grid_class" class="large-text code" name="semantix_gp_options[grid_class]" value="<?php echo esc_attr( $o['grid_class'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_price_decimals"><?php esc_html_e( 'Price decimals', 'semantix-garmin' ); ?></label></th>
					<td><input type="number" id="sgp_price_decimals" min="0" max="3" name="semantix_gp_options[price_decimals]" value="<?php echo esc_attr( $o['price_decimals'] ); ?>" class="small-text" placeholder="auto"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_search_context"><?php esc_html_e( 'Search context', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_search_context" class="regular-text" name="semantix_gp_options[search_context]" value="<?php echo esc_attr( $o['search_context'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_fallback_image"><?php esc_html_e( 'Fallback image URL', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_fallback_image" class="regular-text" name="semantix_gp_options[fallback_image]" value="<?php echo esc_attr( $o['fallback_image'] ); ?>" placeholder="https://..."></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_card_template"><?php esc_html_e( 'Product card template', 'semantix-garmin' ); ?></label></th>
					<td><textarea id="sgp_card_template" name="semantix_gp_options[card_template]" rows="14" class="large-text code" placeholder="<?php esc_attr_e( 'leave blank to use the built-in template', 'semantix-garmin' ); ?>"><?php echo esc_textarea( $o['card_template'] ); ?></textarea></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_special_label_template"><?php esc_html_e( 'Special label HTML', 'semantix-garmin' ); ?></label></th>
					<td><textarea id="sgp_special_label_template" name="semantix_gp_options[special_label_template]" rows="6" class="large-text code"><?php echo esc_textarea( $o['special_label_template'] ); ?></textarea></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_sale_label_text"><?php esc_html_e( 'Sale badge text', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_sale_label_text" class="regular-text" name="semantix_gp_options[sale_label_text]" value="<?php echo esc_attr( $o['sale_label_text'] ); ?>">
					<p class="description"><?php esc_html_e( 'Shown in the corner of on-sale cards and autocomplete thumbnails. Leave blank to hide the badge.', 'semantix-garmin' ); ?></p></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_loading_text"><?php esc_html_e( 'Loading text', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_loading_text" class="regular-text" name="semantix_gp_options[loading_text]" value="<?php echo esc_attr( $o['loading_text'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_no_results_text"><?php esc_html_e( 'No results text', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_no_results_text" class="regular-text" name="semantix_gp_options[no_results_text]" value="<?php echo esc_attr( $o['no_results_text'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_results_count_text"><?php esc_html_e( 'Results count text', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_results_count_text" class="regular-text" name="semantix_gp_options[results_count_text]" value="<?php echo esc_attr( $o['results_count_text'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_load_more_text"><?php esc_html_e( 'Load more button text', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_load_more_text" class="regular-text" name="semantix_gp_options[load_more_text]" value="<?php echo esc_attr( $o['load_more_text'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><?php esc_html_e( 'Click + commerce tracking', 'semantix-garmin' ); ?></th>
					<td>
						<label><input type="checkbox" name="semantix_gp_options[track_clicks]" value="1" <?php checked( $o['track_clicks'], 1 ); ?>> <?php esc_html_e( 'Report search clicks, suggestion clicks, add-to-cart and completed orders', 'semantix-garmin' ); ?></label>
						<p class="description"><?php esc_html_e( 'One switch for /product-click, /search-to-cart (add-to-cart + checkout) reporting. Needed for the dashboard\'s search-to-cart and search-to-purchase conversion numbers.', 'semantix-garmin' ); ?></p>
					</td>
				</tr>

				<tr>
					<th scope="row"><?php esc_html_e( 'Browsing profiles', 'semantix-garmin' ); ?></th>
					<td>
						<label><input type="checkbox" name="semantix_gp_options[profile_tracking]" value="1" <?php checked( $o['profile_tracking'], 1 ); ?>> <?php esc_html_e( 'Record pages, time on page and meaningful clicks per visitor', 'semantix-garmin' ); ?></label><br>
						<label><input type="checkbox" name="semantix_gp_options[profile_consent]" value="1" <?php checked( $o['profile_consent'], 1 ); ?>> <?php esc_html_e( 'Only for visitors who accepted analytics cookies (Google Consent Mode: analytics_storage granted)', 'semantix-garmin' ); ?></label>
						<p class="description"><?php esc_html_e( 'One small request when a page is left. Products viewed, categories, visits and the last 40 pages and clicks are kept per visitor on the Semantix server.', 'semantix-garmin' ); ?></p>
					</td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_click_source"><?php esc_html_e( 'Click source label', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_click_source" class="regular-text" name="semantix_gp_options[click_source]" value="<?php echo esc_attr( $o['click_source'] ); ?>"></td>
				</tr>

			</table>

			<hr>
			<h2><?php esc_html_e( 'Concierge chat', 'semantix-garmin' ); ?></h2>
			<table class="form-table" role="presentation">

				<tr>
					<th scope="row"><?php esc_html_e( 'Enabled', 'semantix-garmin' ); ?></th>
					<td><label><input type="checkbox" name="semantix_gp_options[concierge_enabled]" value="1" <?php checked( $o['concierge_enabled'], 1 ); ?>> <?php esc_html_e( 'Show the concierge side panel when the search server requests it', 'semantix-garmin' ); ?></label>
						<p class="description"><?php esc_html_e( 'Emergency switch. Who sees the concierge (on, off, or an A/B split) is set on the search server, in the store record\'s conciergeExperiment field.', 'semantix-garmin' ); ?></p></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_concierge_excluded"><?php esc_html_e( 'Not on these categories', 'semantix-garmin' ); ?></label></th>
					<td><textarea id="sgp_concierge_excluded" name="semantix_gp_options[concierge_excluded_categories]" rows="3" class="regular-text" dir="ltr"><?php echo esc_textarea( $o['concierge_excluded_categories'] ); ?></textarea>
						<p class="description"><?php esc_html_e( 'Product category slugs, one per line. The smart search and the concierge stay off on these category pages, their subcategories and their products.', 'semantix-garmin' ); ?></p></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_concierge_color"><?php esc_html_e( 'Accent color', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_concierge_color" name="semantix_gp_options[concierge_color]" value="<?php echo esc_attr( $o['concierge_color'] ); ?>" class="small-text"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_concierge_kicker"><?php esc_html_e( 'Panel tag text', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_concierge_kicker" class="regular-text" name="semantix_gp_options[concierge_kicker]" value="<?php echo esc_attr( $o['concierge_kicker'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_concierge_heading"><?php esc_html_e( 'Heading', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_concierge_heading" class="regular-text" name="semantix_gp_options[concierge_heading]" value="<?php echo esc_attr( $o['concierge_heading'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_concierge_intro_text"><?php esc_html_e( 'Intro text', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_concierge_intro_text" class="regular-text" name="semantix_gp_options[concierge_intro_text]" value="<?php echo esc_attr( $o['concierge_intro_text'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_concierge_known_weak_text"><?php esc_html_e( 'Intro text: known non-converting search', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_concierge_known_weak_text" class="regular-text" name="semantix_gp_options[concierge_known_weak_text]" value="<?php echo esc_attr( $o['concierge_known_weak_text'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_concierge_rephrased_text"><?php esc_html_e( 'Intro text: rephrased repeat search', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_concierge_rephrased_text" class="regular-text" name="semantix_gp_options[concierge_rephrased_text]" value="<?php echo esc_attr( $o['concierge_rephrased_text'] ); ?>"></td>
				</tr>
				<tr>
					<th scope="row"><label for="sgp_concierge_consultative_text"><?php esc_html_e( 'Intro text: advice question in the search box', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_concierge_consultative_text" class="regular-text" name="semantix_gp_options[concierge_consultative_text]" value="<?php echo esc_attr( $o['concierge_consultative_text'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_concierge_placeholder"><?php esc_html_e( 'Message input placeholder', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_concierge_placeholder" class="regular-text" name="semantix_gp_options[concierge_placeholder]" value="<?php echo esc_attr( $o['concierge_placeholder'] ); ?>"></td>
				</tr>



				<tr>
					<th scope="row"><label for="sgp_concierge_thinking_text"><?php esc_html_e( 'Thinking indicator text', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_concierge_thinking_text" class="regular-text" name="semantix_gp_options[concierge_thinking_text]" value="<?php echo esc_attr( $o['concierge_thinking_text'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_concierge_result_count_text"><?php esc_html_e( 'Recommendation count text', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_concierge_result_count_text" class="regular-text" name="semantix_gp_options[concierge_result_count_text]" value="<?php echo esc_attr( $o['concierge_result_count_text'] ); ?>"></td>
				</tr>


				<tr>
					<th scope="row"><label for="sgp_concierge_error_text"><?php esc_html_e( 'Error message', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_concierge_error_text" class="regular-text" name="semantix_gp_options[concierge_error_text]" value="<?php echo esc_attr( $o['concierge_error_text'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_concierge_connect_error_text"><?php esc_html_e( 'Connection error message', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_concierge_connect_error_text" class="regular-text" name="semantix_gp_options[concierge_connect_error_text]" value="<?php echo esc_attr( $o['concierge_connect_error_text'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><?php esc_html_e( 'Prompt bar under results', 'semantix-garmin' ); ?></th>
					<td><label><input type="checkbox" name="semantix_gp_options[concierge_prompt_bar]" value="1" <?php checked( $o['concierge_prompt_bar'], 1 ); ?>> <?php esc_html_e( 'Show an "ask the concierge" bar at the bottom of every results page', 'semantix-garmin' ); ?></label></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_concierge_prompt_text"><?php esc_html_e( 'Prompt text', 'semantix-garmin' ); ?></label></th>
					<td>
						<input type="text" id="sgp_concierge_prompt_text" class="large-text" name="semantix_gp_options[concierge_prompt_text]" value="<?php echo esc_attr( $o['concierge_prompt_text'] ); ?>">
						<p class="description"><?php esc_html_e( 'Shown on the prompt bar and on the no-click pop-up.', 'semantix-garmin' ); ?></p>
					</td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_concierge_prompt_placeholder"><?php esc_html_e( 'Prompt input placeholder', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_concierge_prompt_placeholder" class="large-text" name="semantix_gp_options[concierge_prompt_placeholder]" value="<?php echo esc_attr( $o['concierge_prompt_placeholder'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_concierge_prompt_button_text"><?php esc_html_e( 'Prompt button text', 'semantix-garmin' ); ?></label></th>
					<td><input type="text" id="sgp_concierge_prompt_button_text" class="regular-text" name="semantix_gp_options[concierge_prompt_button_text]" value="<?php echo esc_attr( $o['concierge_prompt_button_text'] ); ?>"></td>
				</tr>

				<tr>
					<th scope="row"><?php esc_html_e( 'No-click pop-up', 'semantix-garmin' ); ?></th>
					<td>
						<label><input type="checkbox" name="semantix_gp_options[concierge_nudge]" value="1" <?php checked( $o['concierge_nudge'], 1 ); ?>> <?php esc_html_e( 'Pop up the prompt when a search gets no result click', 'semantix-garmin' ); ?></label><br>
						<label style="margin-top:6px;display:inline-block"><?php esc_html_e( 'after', 'semantix-garmin' ); ?> <input type="number" min="3" max="120" name="semantix_gp_options[concierge_nudge_delay]" value="<?php echo esc_attr( $o['concierge_nudge_delay'] ); ?>" class="small-text"> <?php esc_html_e( 'seconds', 'semantix-garmin' ); ?></label>
						<p class="description"><?php esc_html_e( 'Shown once per search; closing it keeps it closed for that search.', 'semantix-garmin' ); ?></p>
					</td>
				</tr>

				<tr>
					<th scope="row"><?php esc_html_e( 'Rephrased searches', 'semantix-garmin' ); ?></th>
					<td>
						<label><input type="checkbox" name="semantix_gp_options[concierge_rephrase]" value="1" <?php checked( $o['concierge_rephrase'], 1 ); ?>> <?php esc_html_e( 'Open the concierge panel when a shopper repeats a search in other words within 3 minutes without clicking a result', 'semantix-garmin' ); ?></label>
					</td>
				</tr>

				<tr>
					<th scope="row"><label for="sgp_concierge_widget_text"><?php esc_html_e( 'Smart-search widget text', 'semantix-garmin' ); ?></label></th>
					<td>
						<input type="text" id="sgp_concierge_widget_text" class="regular-text" name="semantix_gp_options[concierge_widget_text]" value="<?php echo esc_attr( $o['concierge_widget_text'] ); ?>">
						<p class="description"><?php esc_html_e( 'Bottom-right button that opens the concierge. It hides while the no-click pop-up is showing.', 'semantix-garmin' ); ?></p>
					</td>
				</tr>

			</table>
			<?php do_action( 'semantix_gp_settings_after' ); ?>
			<?php submit_button(); ?>
		</form>
	</div>
	<?php
}

/* Convenience "Settings" link on the plugins list. */
add_filter( 'plugin_action_links_' . plugin_basename( __FILE__ ), 'semantix_gp_action_links' );
function semantix_gp_action_links( $links ) {
	$url = admin_url( 'options-general.php?page=semantix-garmin' );
	array_unshift( $links, '<a href="' . esc_url( $url ) . '">' . esc_html__( 'Settings', 'semantix-garmin' ) . '</a>' );
	return $links;
}

/* -------------------------------------------------------------------------
 * 1.4.6: browsing profile.
 * What the page is, from WordPress itself, so the script never has to read the
 * theme's markup. Only page facts go into the page: nothing about the visitor,
 * so full-page caches stay safe.
 * ---------------------------------------------------------------------- */
function semantix_gp_page_context() {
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
	} elseif ( function_exists( 'is_shop' ) && is_shop() ) {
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

function semantix_gp_enqueue_profile( $opts ) {
	if ( empty( $opts['profile_tracking'] ) || empty( $opts['api_key'] ) || is_admin() ) {
		return;
	}
	wp_enqueue_script( 'semantix-gp-profile', SEMANTIX_GP_URL . 'assets/semantix-profile.js', array(), SEMANTIX_GP_VERSION, true );
	wp_localize_script( 'semantix-gp-profile', 'SemantixProfile', array(
		'apiBase' => rtrim( $opts['api_base'], '/' ),
		'apiKey'  => $opts['api_key'],
		'consent' => (int) $opts['profile_consent'],
		'page'    => semantix_gp_page_context(),
	) );
}
