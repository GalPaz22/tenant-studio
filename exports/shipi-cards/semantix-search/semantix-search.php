<?php
/**
 * Plugin Name: Semantix Search
 * Description: Search takeover and session analytics for WooCommerce: clicks, successful carts and paid orders.
 * Version: 1.4.20261207
 * Requires Plugins: woocommerce
 */
if (!defined('ABSPATH')) exit;
define('SEMANTIX_API_BASE', 'https://api.semantix-ai.com');
define('SEMANTIX_SITE_KEY', 'afb5c48b36459af837fdbd6fedb67c49e4ab41108a0a2442b173f257d308d26d');
define('SEMANTIX_PRODUCT_ID_PREFIX', '');
// Staff who also see sold-out products in search (after the in-stock ones). The signed-in account's e-mail must be on this
// list; the server only ever receives a signed, expiring token, never the e-mail. The secret must equal the server's
// SEMANTIX_STAFF_SECRET.
define('SEMANTIX_STAFF_EMAILS', 'ori@shipi.co.il,m@shipi.co.il,a@shipi.co.il,steve@shipi.co.il,hi@shipi.co.il');
define('SEMANTIX_STAFF_SECRET', '2023c0dcff8fd8d606e5bd992a84cec0b28d3b6d2f9afd3165b6b847faf472c7');
function semantix_staff_token() {
    if (!is_user_logged_in()) return '';
    $user = wp_get_current_user();
    $email = strtolower(trim((string) $user->user_email));
    $list = array_map('strtolower', array_map('trim', explode(',', SEMANTIX_STAFF_EMAILS)));
    if ($email === '' || !in_array($email, $list, true)) return '';
    $exp = (time() + 12 * 3600) * 1000;
    return $exp . '.' . hash_hmac('sha256', 'semantix-staff:' . $exp, SEMANTIX_STAFF_SECRET);
}
require_once __DIR__ . '/commerce.php';
require_once __DIR__ . '/cards.php';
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
    echo '<script>window.SemantixWooTracking=' . wp_json_encode($tracking, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) . ';</script>' . "\n";
    $staff = semantix_staff_token();
    if ($staff !== '') {
        // A page with a staff token is private to that signed-in user: tell page caches not to store it.
        if (!defined('DONOTCACHEPAGE')) define('DONOTCACHEPAGE', true);
        echo '<script>window.SemantixStaffToken=' . wp_json_encode($staff) . ';</script>' . "\n";
    }
    echo '<style id="semantix-oos-tag">.product-item .product-img:has(.btn-add-cart[data-semantix-atc-oos="true"]){position:relative}.product-item .product-img:has(.btn-add-cart[data-semantix-atc-oos="true"])::after{content:"אזל במלאי";position:absolute;top:8px;right:8px;z-index:3;background:#d32f2f;color:#fff;font-size:12px;line-height:1;padding:4px 8px;border-radius:3px;pointer-events:none}</style>' . "\n";
    echo '<script src="' . esc_url(plugins_url('assets/semantix-commerce.js', __FILE__) . '?v=4443cca3dfc9-cards1') . '"></script>' . "\n";
    echo '<script src="' . esc_url(plugins_url('assets/semantix-config.js', __FILE__) . '?v=4443cca3dfc9-cards1') . '"></script>' . "\n";
}, 1);
