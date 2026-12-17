(function ($) {

    vibes_deferred_cart_fragments();
    vibes_minimal_fragment_handler();

})(jQuery);

/**
 * HP-007: Deferred Cart Fragments Loading
 *
 * Loads WooCommerce's wc-cart-fragments.js AFTER window.load
 * to improve initial page load performance.
 *
 * For empty carts: No script loaded at all
 * For non-empty carts: Native WC script loaded after page ready
 */
function vibes_deferred_cart_fragments() {
    // Check if we have cart items and a fragments URL from PHP
    if (typeof vibes_cart_config === 'undefined' || !vibes_cart_config.cart_has_items) {
        return; // Empty cart - don't load fragments script
    }

    var fragmentsUrl = vibes_cart_config.cart_fragments_url;
    if (!fragmentsUrl) {
        return;
    }

    // Function to load the cart fragments script
    var loadFragments = function() {
        // Set WooCommerce cart fragment params BEFORE loading the script
        // (normally WP prints this, but we dequeued the script)
        if (vibes_cart_config.wc_cart_fragments_params && typeof wc_cart_fragments_params === 'undefined') {
            window.wc_cart_fragments_params = vibes_cart_config.wc_cart_fragments_params;
        }

        var script = document.createElement('script');
        script.src = fragmentsUrl;
        script.async = true;
        document.body.appendChild(script);
    };

    // Schedule loading after page is ready
    var scheduleLoad = function() {
        if ('requestIdleCallback' in window) {
            requestIdleCallback(loadFragments, { timeout: 2000 });
        } else {
            setTimeout(loadFragments, 100);
        }
    };

    // Check if page already loaded (edge case: script loaded after window.load)
    if (document.readyState === 'complete') {
        scheduleLoad();
    } else {
        jQuery(window).on('load', scheduleLoad);
    }
}

/**
 * HP-007: Minimal fragment handler for empty cart users
 * When cart starts empty, we don't load wc-cart-fragments.js
 * This handler processes fragments from add-to-cart AJAX responses
 */
function vibes_minimal_fragment_handler() {
    jQuery(document.body).on('added_to_cart removed_from_cart', function(e, fragments) {
        // If the full cart-fragments script is loaded, let it handle this
        if (typeof wc_cart_fragments_params !== 'undefined') {
            return;
        }

        // Handle fragments from AJAX response
        if (fragments) {
            jQuery.each(fragments, function(key, value) {
                jQuery(key).replaceWith(value);
            });
        }

        // Remove cart-empty class since we just added/removed items
        jQuery('.header-mini-cart').removeClass('cart-empty');

        // Trigger event for other scripts
        jQuery(document.body).trigger('wc_fragments_refreshed');
    });
}

