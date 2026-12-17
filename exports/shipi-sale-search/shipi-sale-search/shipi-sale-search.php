<?php
/**
 * Plugin Name: Shipi Sale Search
 * Description: Route Black Friday, Black November and sale searches to Shipi's active sale category.
 * Version: 1.0.0
 */
if (!defined('ABSPATH')) exit;
function shipi_sale_search_target($query) {
    if (!is_string($query) || strlen($query) > 500) return false;
    $query = preg_replace('/[\x{200E}\x{200F}\x{FEFF}]/u', '', $query);
    $query = preg_replace('/[\s\x{2010}-\x{2015}-]+/u', ' ', trim($query));
    $query = preg_replace('/^["“”‘’׳״]+|[!"“”‘’׳״]+$/u', '', $query);
    if (!preg_match('/^(?:בלאק *(?:פריידי|נובמבר)|black *(?:friday|november)|מבצע(?:ים|י נובמבר)?|מבצעים נובמבר)(?: 2026)?$/iu', trim($query))) return false;
    $term = get_term_by('slug', 'black-friday-2026', 'product_cat');
    if (!$term || is_wp_error($term)) return false;
    $target = get_term_link($term, 'product_cat');
    return is_wp_error($target) ? false : $target;
}
add_action('template_redirect', function () {
    if (is_admin() || !is_search() || (defined('REST_REQUEST') && REST_REQUEST)) return;
    if (isset($_GET['post_type']) && $_GET['post_type'] !== 'product') return;
    $target = shipi_sale_search_target(get_search_query(false));
    if (!$target) return;
    wp_safe_redirect($target, 302, 'Shipi Sale Search');
    exit;
}, 1);
