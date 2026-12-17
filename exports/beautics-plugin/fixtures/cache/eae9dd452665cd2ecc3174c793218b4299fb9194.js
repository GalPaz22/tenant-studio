(function ($) {

    $(document).on('click', '.mini-upsell-item .btn-add-cart, .single_add_to_cart_button, .move-to-bag', function (e) {
        e.preventDefault();

        if( $(this).is(".disabled") ) return;
        $('.header-mini-cart, .checkout-review').addClass('ajax_loading');

        var $thisbutton = $(this),
            $form = $thisbutton.closest('form.cart'),
            id = $thisbutton.val(),
            product_qty = $form.find('input[name=quantity]').val() || 1,
            product_id = $form.find('input[name=product_id]').val() || id,
            variation_id = $form.find('input[name=variation_id]').val() || 0;

        if ( $(this).hasClass('wishlist-bag') ) {
            product_id = $(this).data('id');
            product_qty = $(this).closest(".product-detail").find('input[name=quantity]').val();

        }

        const $isGiftCard = $(this).closest("form").find(".giftcard_wrapper")[0];
        if ($isGiftCard) {
            if( ! giftcard_validation() ) return;
        }
        if( $(this).hasClass('search_add_cart')){
            product_id = $(this).data('id');
            product_qty = $(this).closest(".product-detail").find('input[name=quantity]').val();
        }
        if( $(this).hasClass('simple_type_product')){
            product_id = $(this).data('productid');
            product_qty = 1;

        }
        var upsells = $('.upsells-product-row').find('select, textarea, input').serialize();

        const $isBundlePType = $(this).closest(".productpage_gift_main").find(".bundle-content").length;

        if($isBundlePType){
            var bundleRadio = $('#bundleRadio:checked').val();
            var bundleProducts = {};
            var bundleProd = [];
            $(".bundleProducts").each(function(index, el) {
                if (el.checked) {
                    var id = $(el).data("id");
                    var val = $(el).data('value');
                    if (!bundleProducts[id]) bundleProducts[id] = [];
                    bundleProd.push(val);
                    bundleProducts[id] += val+'--';
                }
            });
            let bundleCheck = true;
            jQuery('.bulletcheckWrapper .boxes').each(function(index, el) {
                var self = jQuery(this);
                var minLength = parseInt(self.attr('data-totalbundle'));
                var checkedItemLength = self.find('input.bundleProducts:checked').length;
                if(minLength != checkedItemLength) {
                    bundleCheck = false;
                }
            });
            if(jQuery('input#bundleRadio1').is(':checked')) {
                if(bundleCheck){
                    $('.bordered-notice').addClass('hidden');
                }else{
                    $('.bordered-notice').removeClass('hidden');
                    return false;
                }
            }
        }
        var sendVoucher = '';
        if (jQuery('input[name="send_vouncher[]"]').length > 1) {
            $('input[name="send_vouncher[]"]').each(function(){
                if($(this).is(':checked')){
                    sendVoucher += $(this).val();
                    sendVoucher += ' , ';
                }
            });

        } else {
            $('input[name="send_vouncher[]"]').each(function(){
                var self = jQuery(this);
                if(self.attr('checked') == 'checked'){
                    sendVoucher += self.val();
                }
            });
        }

        let giftcard_featured = $('input[name="giftcard_featured"]').val();
        if($('input[name="giftcard_featured"]').attr('type') != 'hidden'){
            giftcard_featured = $('input[name="giftcard_featured"]:checked').val();
        }

        let giftcard_gifttype = $('input[name="giftcard_gifttype"]').val();
        if($('input[name="giftcard_gifttype"]').attr('type') != 'hidden'){
            giftcard_gifttype = $('input[name="giftcard_gifttype"]:checked').val();
        }

        let data = {
            action: 'woocommerce_ajax_add_to_cart',
            product_id: product_id,
            product_sku: '',
            quantity: product_qty,
            variation_id: variation_id,
            'upsells': upsells,
            giftcard_price: $('#giftcard_price').val(),
            giftcard_from: $('#giftcard_to').val(),
            giftcard_to: $('#giftcard_to').val(),
            giftcard_to_email: $('#giftcard_to_email').val(),
            giftcard_note: $('#giftcard_note').val(),
            giftcard_phone: $('#giftcard_phone').val(),
            giftcard_featured: giftcard_featured,
            giftcard_gifttype: giftcard_gifttype,
            send_vouncher: sendVoucher,
            giftcard_dob: $('input[name="giftcard_dob"]').val(),
            giftcard_time: $('input[name="giftcard_time"]').val(),
            extaData: $(this).closest('form').serialize(),
            bundleProducts: bundleProducts,
            bundleRadio: bundleRadio,
        };

        //get all key-values from select field with name="attributes*"
        let all_pa = {};
        $(this).closest('form').find('select').each(function(){
            var self = jQuery(this);
            var name = self.attr('name');
            var value = self.val();
            if(value != ''){
                if(!all_pa[name]) all_pa[name] = [];
                all_pa[name] += value;
            }
        })
        for (let key in all_pa) {
            data[key] = all_pa[key];
        }



        $(document.body).trigger('adding_to_cart', [$thisbutton, data]);

        $.ajax({
            type: 'post',
            url: wc_add_to_cart_params.ajax_url,
            data: data,
            beforeSend: function (response) {
                // $thisbutton.removeClass('added').addClass('loading');
            },
            complete: function (response) {
                // $thisbutton.addClass('added').removeClass('loading');
            },
            success: function (response) {

                $('.header-mini-cart, .checkout-review').removeClass('ajax_loading');

                if (response.success ==  false) {
                    if(jQuery(window).width() > 767) {
                        $('.woocommerce-notices-wrapper').addClass('container d-flex flex-column flex-md-row align-items-center py-2 py-md-3 justify-content-center').html(response.data);
                        $('.woocommerce-notices-wrapper .button.wc-forward').remove();
                    } else {
                        $('<div class="mt-n2 pb-3 mobile_var_error text-center">'+response.data+'</div>').insertAfter('.single-product-summary table.variations');
                        $('.mobile_var_error .button.wc-forward').remove();
                    }
                } else {
                    $('body').addClass('mini_cart_active');
                    lockBody();

                    // jQuery('.cart_item_counter').removeClass('zero_cart_item');

                    $('#productQuickView').modal('hide');

                    $(document.body).trigger('added_to_cart', [response.fragments, response.cart_hash, $thisbutton]);
                    initCustomForms();
                    $('.header-mini-cart').removeClass('cart-empty');
                }
            },
        });

        return false;
    });

    function giftcard_validation() {
        let valid = true;

        if(!$('#giftcard_price').val()){
            if($('#giftcard_price').next('span.error_info.error').length) {
                $('#giftcard_price').next('span.error_info.error').html('זה שדה חובה');
            } else {
                $('<span class="error_info error">זה שדה חובה</span>').insertAfter('#giftcard_price');
            }
            valid = false;
        }

        if(!$('#giftcard_from').val()) {
            if($('#giftcard_from').next('span.error_info.error').length) {
                $('#giftcard_from').next('span.error_info.error').html('זה שדה חובה');
            } else {
                $('<span class="error_info error">זה שדה חובה</span>').insertAfter('#giftcard_from');
            }
            valid = false;
        }

        if(!$('#giftcard_to').val()) {
            if($('#giftcard_to').next('span.error_info.error').length) {
                $('#giftcard_to').next('span.error_info.error').html('זה שדה חובה');
            } else {
                $('<span class="error_info error">זה שדה חובה</span>').insertAfter('#giftcard_to');
            }
            valid = false;
        }

        if(!$('#giftcard_to_email').val()) {
            if($('#giftcard_to_email').next('span.error_info.error').length) {
                $('#giftcard_to_email').next('span.error_info.error').html('זה שדה חובה');
            } else {
                $('<span class="error_info error">זה שדה חובה</span>').insertAfter('#giftcard_to_email');
            }
            valid = false;
        }

        if(!$('#giftcard_note').val()) {
            if($('#giftcard_note').next('span.error_info.error').length) {
                $('#giftcard_note').next('span.error_info.error').html('זה שדה חובה');
            } else {
                $('<span class="error_info error">זה שדה חובה</span>').insertAfter('#giftcard_note');
            }
            valid = false;
        }

        var email = $('#giftcard_to_email').val();
        function emailIsValid (email) {
            return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        }
        if(!emailIsValid(email)) {
            if($('#giftcard_to_email').next('span.error_info.error').length) {
                $('#giftcard_to_email').next('span.error_info.error').html('יש להזין כתובת מייל תקינה');
            } else {
                $('<span class="error_info error">יש להזין כתובת מייל תקינה</span>').insertAfter('#giftcard_to_email');
            }
            valid = false;
        }

        if($('#giftcard_phone').length > 0){
            var phone = $('#giftcard_phone').val();
            var isNum = /^\d+$/.test(phone);
            if( !phone || phone.length != 10 || ! isNum ) {
                if($('#giftcard_phone').next('span.error_info.error').length) {
                    $('#giftcard_phone').next('span.error_info.error').html('מספר טלפון לא תקין.');
                } else {
                    $('<span class="error_info error">מספר טלפון לא תקין.</span>').insertAfter('#giftcard_phone');
                }
                valid = false;
            }
        }

        return valid;
    }

    $('.giftcard_wrapper input, .giftcard_wrapper textarea').on('keyup', function(event) {
        if($(this).next('span.error_info.error').length) {
            $(this).next('span.error_info.error').remove();
        }
    });

})(jQuery);
