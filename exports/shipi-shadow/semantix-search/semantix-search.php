<?php
/**
 * Plugin Name: Semantix Shadow — shipi
 * Description: Measurement only: native searches, clicks, successful carts and paid orders. Does not replace search or autocomplete.
 * Version: 1.2.20261021
 * Requires Plugins: woocommerce
 */
if (!defined('ABSPATH')) exit;
define('SEMANTIX_API_BASE', 'https://api.semantix-ai.com');
define('SEMANTIX_SITE_KEY', 'afb5c48b36459af837fdbd6fedb67c49e4ab41108a0a2442b173f257d308d26d');
define('SEMANTIX_PRODUCT_ID_PREFIX', '');
define('SEMANTIX_SHADOW_MODE', true);
require_once __DIR__ . '/commerce.php';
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
    $tracking = array('apiBase' => $options['api_base'], 'apiKey' => $options['api_key'], 'shadowMode' => true, 'serverCartTracking' => true, 'nativeClickTracking' => true, 'productIdPrefix' => SEMANTIX_PRODUCT_ID_PREFIX);
    $tracking = array_merge($tracking, json_decode('{"queryParams":["s"],"productCardSelectors":["div.product-col"],"searchSelectors":{"resultsGrid":["div.products-row"],"productCard":["div.product-col"],"noResults":["div.woocommerce-no-products-found","div.woocommerce-info"],"searchInput":"#header_search_input","root":"#main"}}', true));
    echo '<script>window.SemantixWooTracking=' . wp_json_encode($tracking, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) . ';</script>' . "\n";
    echo '<script src="' . esc_url(plugins_url('assets/semantix-commerce.js', __FILE__) . '?v=83336a620ca8') . '"></script>' . "\n";
    echo '<script src="' . esc_url(plugins_url('assets/semantix-shadow.js', __FILE__) . '?v=83336a620ca8') . '"></script>' . "\n";
}, 1);
