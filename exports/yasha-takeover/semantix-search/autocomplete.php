<?php
/*
 * Autocomplete (was the standalone plugin semantix-autocomplete-six 1.1.0): the theme's header dropdown shows 6 cards
 * chosen by Semantix with the same rules as the full search, rendered with the theme's own card.
 * If the standalone plugin is still active it answers instead and this file stays out of the way.
 */
if (!defined('ABSPATH')) exit;
// The standalone plugin defines SEMANTIX_AC_COUNT when it loads (before plugins_loaded).
if (defined('SEMANTIX_AC_COUNT')) return;

define('SEMANTIX_AC_COUNT', 6);
define('SEMANTIX_AC_API', SEMANTIX_API_BASE . '/autocomplete');
define('SEMANTIX_AC_KEY', SEMANTIX_SITE_KEY);
define('SEMANTIX_AC_TIMEOUT', 2.5);
define('SEMANTIX_AC_CACHE_SECONDS', 600);

/*
 * The theme (Matat vibes) asks admin-ajax for `matat_autocomplete_search` (data = typed text, number = 3 desktop / 4 mobile,
 * hard-coded in its JS) and expects {"total", "result" (cards HTML), "url"}.
 * We answer first (priority 0) with Semantix's products in Semantix's order, rendered by the theme's content-product
 * template — the same card the theme's dropdown prints. If Semantix does not answer or finds nothing, we step aside
 * and the theme's own handler answers as before (with 6 cards).
 */
add_action('wp_ajax_matat_autocomplete_search', 'semantix_search_ac_handle', 0);
add_action('wp_ajax_nopriv_matat_autocomplete_search', 'semantix_search_ac_handle', 0);

function semantix_search_ac_handle() {
    $n = isset($_POST['number']) ? (int) $_POST['number'] : 0;
    if ($n < SEMANTIX_AC_COUNT) {
        $_POST['number'] = (string) SEMANTIX_AC_COUNT;
        $_REQUEST['number'] = (string) SEMANTIX_AC_COUNT;
    }

    $q = isset($_POST['data']) ? trim(sanitize_text_field(wp_unslash($_POST['data']))) : '';
    if (mb_strlen($q) < 2 || !function_exists('wc_get_product')) return;

    $ids = semantix_search_ac_ids($q);
    if (!$ids) return;

    $html = semantix_search_ac_cards($ids, SEMANTIX_AC_COUNT);
    if (!$html['count']) return;

    nocache_headers();
    echo wp_json_encode(array(
        'total'  => $html['count'],
        'result' => $html['html'],
        'url'    => add_query_arg(array('s' => rawurlencode($q), 'post_type' => 'product'), home_url('/')),
        'source' => 'semantix',
    ));
    wp_die();
}

/* Product ids for a query, in Semantix's order. Cached briefly per query; cards are rendered fresh every time. */
function semantix_search_ac_ids($q) {
    $key = 'semantix_ac_' . md5(mb_strtolower($q));
    $cached = get_transient($key);
    if (is_array($cached)) return $cached;

    $url = add_query_arg(array('query' => rawurlencode($q), 'limit' => 14), SEMANTIX_AC_API);
    $res = wp_remote_get($url, array(
        'timeout' => SEMANTIX_AC_TIMEOUT,
        'headers' => array('X-API-Key' => SEMANTIX_AC_KEY, 'Accept' => 'application/json'),
    ));
    if (is_wp_error($res) || (int) wp_remote_retrieve_response_code($res) !== 200) return array();

    $rows = json_decode(wp_remote_retrieve_body($res), true);
    if (isset($rows['products']) && is_array($rows['products'])) $rows = $rows['products'];
    if (!is_array($rows)) return array();

    $ids = array();
    foreach ($rows as $row) {
        if (!is_array($row) || !empty($row['hidden'])) continue;
        $id = isset($row['id']) ? absint($row['id']) : 0;
        if ($id && !in_array($id, $ids, true)) $ids[] = $id;
    }
    if ($ids) set_transient($key, $ids, SEMANTIX_AC_CACHE_SECONDS);
    return $ids;
}

/* The theme's own product card for each id (published + visible only), up to $limit. */
function semantix_search_ac_cards($ids, $limit) {
    $query = new WP_Query(array(
        'post_type' => 'product', 'post_status' => 'publish', 'post__in' => $ids, 'orderby' => 'post__in',
        'posts_per_page' => count($ids), 'ignore_sticky_posts' => true, 'no_found_rows' => true,
    ));
    wc_setup_loop(array('name' => 'search', 'is_search' => true, 'is_paginated' => false, 'total' => $limit));
    $out = '';
    $count = 0;
    while ($query->have_posts() && $count < $limit) {
        $query->the_post();
        $product = wc_get_product(get_the_ID());
        if (!$product || !$product->is_visible()) continue;
        $GLOBALS['product'] = $product;
        ob_start();
        wc_get_template_part('content', 'product');
        $card = trim(ob_get_clean());
        if ($card === '') continue;
        $out .= $card . "\n";
        $count++;
    }
    wp_reset_postdata();
    wc_reset_loop();
    return array('html' => $out, 'count' => $count);
}

/* Layout for six cards: printed inline so there is no extra request and nothing for the cache plugin to combine. */
function semantix_search_ac_styles() {
    $css = @file_get_contents(__DIR__ . '/assets/autocomplete-six.css');
    if ($css) {
        echo "<style id=\"semantix-autocomplete-six\" data-no-optimize=\"1\">\n" . $css . "</style>\n";
    }
}
add_action('wp_head', 'semantix_search_ac_styles', 99);
