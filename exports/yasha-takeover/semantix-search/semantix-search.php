<?php
/**
 * Plugin Name: Semantix Search
 * Description: Search takeover (infinite scroll on results) and Semantix autocomplete in the theme dropdown, plus session analytics for WooCommerce: clicks, successful carts and paid orders.
 * Version: 1.2.20261207
 * Requires Plugins: woocommerce
 */
if (!defined('ABSPATH')) exit;
define('SEMANTIX_API_BASE', 'https://api.semantix-ai.com');
define('SEMANTIX_SITE_KEY', '79c6a55506c202c165639275eed346c930002da4c20eb902771ed39f63db2d46');
define('SEMANTIX_PRODUCT_ID_PREFIX', '');
require_once __DIR__ . '/commerce.php';
require_once __DIR__ . '/cards.php';
// The standalone plugin loads before us (alphabetical), so its guard check is reliable on plugins_loaded.
add_action('plugins_loaded', function () { require_once __DIR__ . '/autocomplete.php'; }, 20);
add_action('before_woocommerce_init', function () {
    $util = '\Automattic\WooCommerce\Utilities\FeaturesUtil';
    if (class_exists($util)) {
        $util::declare_compatibility('custom_order_tables', __FILE__, true);
    }
});
add_action('wp_head', function () {
    if (is_admin()) return;
    $options = semantix_tracking_options();
    if (empty($options['api_key'])) return;
    $tracking = array('apiBase' => $options['api_base'], 'apiKey' => $options['api_key'], 'serverCartTracking' => true, 'nativeClickTracking' => true, 'productIdPrefix' => SEMANTIX_PRODUCT_ID_PREFIX);
    echo '<script data-no-optimize="1" data-no-defer="1" data-cfasync="false">window.SemantixWooTracking=' . wp_json_encode($tracking, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) . ';</script>' . "\n";
    echo '<script data-no-optimize="1" data-no-defer="1" data-cfasync="false" src="' . esc_url(plugins_url('assets/semantix-commerce.js', __FILE__) . '?v=108aa25a65a8') . '"></script>' . "\n";
    echo '<script data-no-optimize="1" data-no-defer="1" data-cfasync="false" src="' . esc_url(plugins_url('assets/semantix-config.js', __FILE__) . '?v=108aa25a65a8-20261207') . '"></script>' . "\n";
}, 1);

add_action('wp_head', function () {
    echo '<style id="semantix-noresult">.noresult_info{font-size:0!important;line-height:0!important}.noresult_info{text-align:center}.noresult_info::after{content:"לחצו Enter לחיפוש AI ✨";font-size:15px;line-height:1.5;display:block;font-weight:600;color:#000;padding:10px 0}</style>' . "\n";
}, 30);

// The store's BeRocket "Load More Products" (berocket_lmp_js, infinite scroll) would keep appending WooCommerce's own
// /page/N search results under the Semantix grid and rewrite the address bar. Semantix loads its own pages on search, so
// BeRocket is left out there; the theme's code only reads the_lmp_js_data behind typeof checks. Without our engine the
// theme's plain pagination links still work.
function semantix_skip_berocket_on_search() {
    if (is_admin() || !is_search()) return;
    wp_dequeue_script('berocket_lmp_js');
}
add_action('wp_enqueue_scripts', 'semantix_skip_berocket_on_search', 999);
// BeRocket prints in the footer and may enqueue late; wp_print_footer_scripts runs at wp_footer 20.
add_action('wp_footer', 'semantix_skip_berocket_on_search', 1);
