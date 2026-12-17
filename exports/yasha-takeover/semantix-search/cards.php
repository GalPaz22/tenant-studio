<?php
if (!defined('ABSPATH')) exit;
// The store's own result cards for the search engine: GET /?wc-ajax=semantix_cards&ids=1,2,3 returns
// {"cards":{"<id>":"<html>"}} rendered by the active theme's content-product template, in the visitor's own
// session (prices, wishlist and stock as the store shows them). Published, visible products only.
add_action('wc_ajax_semantix_cards', 'semantix_store_cards');
function semantix_store_cards() {
    $raw = isset($_GET['ids']) ? sanitize_text_field(wp_unslash($_GET['ids'])) : '';
    $ids = array_slice(array_values(array_unique(array_filter(array_map('absint', explode(',', $raw))))), 0, 60);
    $cards = array();
    if ($ids) {
        $query = new WP_Query(array('post_type' => 'product', 'post_status' => 'publish', 'post__in' => $ids, 'orderby' => 'post__in',
            'posts_per_page' => count($ids), 'ignore_sticky_posts' => true, 'no_found_rows' => true));
        wc_setup_loop(array('name' => 'search', 'is_search' => true, 'is_paginated' => false, 'total' => count($ids)));
        while ($query->have_posts()) {
            $query->the_post();
            $product = wc_get_product(get_the_ID());
            if (!$product || !$product->is_visible()) continue;
            $GLOBALS['product'] = $product;
            ob_start();
            wc_get_template_part('content', 'product');
            $html = trim(ob_get_clean());
            if ($html !== '') $cards[(string) get_the_ID()] = $html;
        }
        wp_reset_postdata();
        wc_reset_loop();
    }
    nocache_headers();
    wp_send_json(array('cards' => (object) $cards));
}
