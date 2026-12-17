<?php
/**
 * Plugin Name: Semantix Search for Carmella
 * Description: Loads the Semantix search engine on every page of the site. Until a rollout split is set in the Semantix studio every shopper keeps the store's own search (measured in the background); only the pinned test browser gets Semantix.
 * Version: 1.0.0
 * Author: Semantix
 * Requires PHP: 7.4
 */
if (!defined('ABSPATH')) exit;

const SEMANTIX_CARMELLA_OPTION = 'semantix_carmella_enabled';
const SEMANTIX_CARMELLA_BUILD  = '52a92123f878';

add_action('wp_head', function () {
    if (is_admin() || is_feed() || is_customize_preview()) return;
    if (get_option(SEMANTIX_CARMELLA_OPTION, '1') !== '1') return;
    // The bundle carries the site key, configuration and engine. Excluded from optimizers so it runs as written.
    echo '<script async data-no-optimize="1" data-no-defer="1" data-no-minify="1" data-cfasync="false" src="'
        . esc_url(plugins_url('assets/semantix.js', __FILE__) . '?v=' . SEMANTIX_CARMELLA_BUILD) . '"></script>' . "\n";
}, 1);

add_action('admin_menu', function () {
    add_options_page('Semantix', 'Semantix', 'manage_options', 'semantix-carmella', function () {
        if (!current_user_can('manage_options')) return;
        if (isset($_POST['semantix_save']) && check_admin_referer('semantix_carmella')) {
            update_option(SEMANTIX_CARMELLA_OPTION, empty($_POST['enabled']) ? '0' : '1');
            echo '<div class="notice notice-success"><p>Saved.</p></div>';
        }
        $on = get_option(SEMANTIX_CARMELLA_OPTION, '1') === '1';
        echo '<div class="wrap"><h1>Semantix Search</h1><form method="post">';
        wp_nonce_field('semantix_carmella');
        echo '<label><input type="checkbox" name="enabled" value="1"' . checked($on, true, false) . '> Load Semantix on the site</label>';
        echo '<p>Build ' . esc_html(SEMANTIX_CARMELLA_BUILD) . '. To test as a shopper, open any page once with <code>?semantix_vid=vis-test-carmella</code>. After changing settings, purge the site cache.</p>';
        submit_button('Save', 'primary', 'semantix_save');
        echo '</form></div>';
    });
});
