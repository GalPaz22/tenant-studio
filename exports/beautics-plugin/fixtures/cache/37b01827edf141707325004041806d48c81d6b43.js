(function ($) {

	function scrollTop() {
		$("html, body").animate({scrollTop: 0}, 500);
	}

	var wpcf7Elm = document.querySelector( '.wpcf7' );
	if(jQuery('.wpcf7').length) {
		wpcf7Elm.addEventListener('wpcf7mailsent',function(event){
			$('.wpcf7-response-output').show();
		});
		wpcf7Elm.addEventListener('wpcf7spam',function(event){
			$('.wpcf7-response-output').show();
		});
		wpcf7Elm.addEventListener('wpcf7mailfailed',function(event){
			$('.wpcf7-response-output').show();
		});
		wpcf7Elm.addEventListener( 'wpcf7invalid', function( event ) {
			// $('.wpcf7-response-output').hide();
		}, false );
	}

	function validatePhone(txtPhone) {
		var a = document.getElementById(txtPhone).value;
		var filter = /^((\+[1-9]{1,4}[ \-]*)|(\([0-9]{2,3}\)[ \-]*)|([0-9]{2,4})[ \-]*)*?[0-9]{3,4}?[ \-]*[0-9]{3,4}?$/;
		if (filter.test(a)) {
			return true;
		}
		else {
			return false;
		}
	}

	$(document).ready(function () {

		// if GET request contains pa_color then set all swatches of the value selected
		// if vibez_get_request('pa_color%5B%5D') has value

		vibez_filter_selected()
		// on click li.variable-item add class selected
		$(document).on('wvs-selected-item', function (value, select, element) {
			let target = value.target;
			$(target).addClass('selected');
		});


		if( matat_obj.out_of_stock_msg ){
			//if out of stock then append a msg out of stock
			$(document).on('wvs-item-updated woo_variation_swatches_loaded wvs-selected-item', function(e, data){
				vibes_wvs_update_out_of_stock_msg (e, data);
			});
			function vibes_wvs_update_out_of_stock_msg(e, data){
				// jQuery(e.target).closest('table.variations').find('.woo-variation-items-wrapper').each(function() {
				// 	let element = jQuery(this);
				// 	console.log( element );
				// 	element.find('.woo-variation-raw-select option').each(function(index) {
				// 		console.log(index);
				// 		if(!jQuery(this).hasClass('out-of-stock')) {
				// 			element.find('.variable-items-wrapper li').eq(index).removeClass('out-of-stock');
				// 		}
				// 	});
				// });
				$('html').find('.single-product-detail li.variable-item').each(function (index, el) {
					if ($(el).hasClass('no-stock')) {
						if($(el).find('.out-of-stock-msg').length < 1){
							$(el).append('<span class="out-of-stock-msg">' + matat_obj.out_of_stock_notify_msg + '</span>');
						}
					} else {
						$(el).find('.out-of-stock-msg').remove();
					}
				});
				$('html').find('.single-product-detail select.woo-variation-raw-select option').each(function (index, el) {
					if ($(el).hasClass('no-stock') || $(el).hasClass('out-of-stock')) {
						if($(el).find('.out-of-stock-msg').length < 1){
							$(el).append('<span class="out-of-stock-msg">' + matat_obj.out_of_stock_notify_msg + '</span>');
						}
					} else {
						$(el).find('.out-of-stock-msg').remove();
					}
				});

				jQuery(document).on('reset_data', '.single-product-summary .variations_form.cart', (e,variation)=> {
					jQuery('.single-product-summary .variable-item').removeClass('out-of-stock');
					jQuery('.out-of-stock-msg').remove();
				});

				let enable_swatches = matat_obj.enable_swatches;
				//if matat_obj.enable_swatches is false then remove the swatches
				if (enable_swatches.enable === false && $('.single-product-summary form.variations_form').length) {
					let dropdown_attributes = enable_swatches.dropdown_attributes;
					//remove the swatches
					dropdown_attributes.map(function (item, index) {
						//set display: block to the dropdown with id = pa+item
						let item_name = encodeURIComponent(item).toLowerCase();

						$('html').find('.single-product-detail select[name="attribute_pa_' + item_name + '"]').css('display', 'block');
						$('html').find('.single-product-detail select[name="attribute_pa_' + item_name + '"]').next('.jcf-select').css('display', 'block');

						//display none to the swatches
						let swatch_wrap = $('html').find('.single-product-detail .single-product-variable-items[data-attribute_name="attribute_pa_' + item_name + '"]');
						//add class to the swatch_wrap
						swatch_wrap.addClass('hidden');
					});
				}
			}
		}


		/*
		* Function to change image
		* */
		/**
		 * @todo After discussing with Niket, commented this code for now.
		 * Initially this code was added to prevent the double loading of image.
		 * For now commented this code to fix OOS variation as disabled in category page.
		 */
		//$('html').off('change', '.product-item select.color-selection');


		/**/
		$('.vibez_tags_list_item input, .vibez_tags_list_item span').on('click', function () {
			let type = $(this).parent().data('value');
			let vibez_tags_list = $('input[name="vibez_tags_list[]"]:checked');
			let vibez_tags_list_val = [];
			var slug = ( matat_obj.post_name ) ? matat_obj.post_name : 'blogs';
			for(var i=0; i<vibez_tags_list.length; i++){
				vibez_tags_list_val.push($(vibez_tags_list[i]).val());
			}
			if(vibez_tags_list_val.length > 0){
				window.location.href = '/'+slug+'?' + type + '='+vibez_tags_list_val.join(',');
			}
			else{
				window.location.href = '/'+slug;
			}
			//redirect to blogs page with term

		});


		var matatWindowWidth = $(window).width();
		$(window).resize(function () {
			matatWindowWidth = $(window).width();
		}).resize();

        if( matat_obj.disable_addtocart_js ){
            $('body').on( 'added_to_cart', function(){
                if(!$('body').hasClass('mini_cart_active')) {
                    $('body').addClass('mini_cart_active');
                    lockBody();
                }
                if (jQuery('#productQuickView').hasClass('show')) {
                    jQuery('#productQuickView').hide();
                    jQuery('#productQuickView').removeClass('show');
                    jQuery('body').removeClass('modal-open');
                    jQuery('#productQuickView').trigger('quick_modal_close');
                }
            });
        }

		if(Cookies.get('vibes_wishlist') != null) {
			let wishlist = Cookies.get('vibes_wishlist');
			wishlist = JSON.parse(wishlist);
			$.each(wishlist, function (index, value) {
				//change class of i to fa-heart-o
				$('.wish_product_' + index + ' i').addClass('icon-heart');
				$('.wish_product_' + index + ' i').removeClass('icon-heart-o');
			});
		}


		$(document).on("focusout blur", '.couponCode', function (e) {
			$('#coupon_code').val($(this).val());
			jQuery(this).removeClass('error');
		});

		$('body').on('removed_coupon_in_checkout removed_coupon applied_coupon_in_checkout applied_coupon', function() {
			$('body').trigger( 'wc_fragment_refresh' );
		});

		//on click .apply_matat_mini_coupon_code button apply coupon code with ajax
		$(document).on("click", '.apply_matat_mini_coupon_code', function (e) {
			e.preventDefault();
			var inputItem = jQuery(this).closest('.cart-coupon-form').find('.couponCode');
			var codeVal = inputItem.val();
			var parentForm = jQuery(this).closest('.cart-coupon-form');
            
            if( codeVal.length > 0 ){
				//call ajax
				$.ajax({
					type: 'POST',
					url: matat_obj.ajaxurl,
					data: {
						action: 'matat_mini_coupon_code',
						coupon_code: codeVal,
						security: matat_obj.ajax_nonce
					},
					success: function (response) {
						var obj = response;
						if(obj.error == true) {
							parentForm.find('.coupon_success').remove();
							if(!parentForm.find('.coupon_error').length) {
								parentForm.append('<div class="coupon_error error">'+obj.error_message+'</div>');
							} else {
								parentForm.find('.coupon_error').text(obj.error_message);
							}
						} else {
							$('.counter').text(obj.count);
							$('.cart-counter').text(obj.count);
							$('.cart_amount').text('').append(obj.total);
							if (obj.diff !== '-0₪') {
								$('.minicart-discount').removeClass('hidden');
								$('.discount-amount').text('').append(obj.diff);
							} else {
								$('.minicart-discount').addClass('hidden');
							}
							$('.regularPrice').text('').append(obj.regularPrice);
							$('.mini-cart-total').text('').append(obj.total);

							$('body').trigger('update_checkout');
							$('body').trigger( 'wc_fragment_refresh' );
							parentForm.find('.coupon_error').remove();
							if(!parentForm.find('.coupon_success').length) {
								parentForm.append('<div class="coupon_success">'+obj.text+'</div>');
							} else {
								parentForm.find('.coupon_success').text(obj.text);
							}

							if(jQuery('body').hasClass('woocommerce-cart')) {
								jQuery( '.woocommerce-cart-form' ).trigger( 'submit' );
							}

							// $('.header-mini-cart .mini-cart-coupon').html('<div class="mini-cart-coupon-code"><code></code> </div>');

							jQuery('.header-mini-cart').removeClass('ajax_loading');
							jQuery('.checkout-review').removeClass('ajax_loading');
						}
					}
				});
			} else {
				inputItem.addClass('error');
			}
		});

		//Remove coupon code
		$(document).on( 'click', '.woocommerce-remove-coupon', function(e){
			e.preventDefault();
			var coupon = $(this).data('coupon');
			var parentForm = jQuery(this).closest('.cart-coupon-form');

			if( coupon ){
				$.ajax({
					type: 'POST',
					url: matat_obj.ajaxurl,
					data: {
						action: 'matat_remove_mini_coupon_code',
						coupon_code: coupon,
						security: matat_obj.ajax_nonce
					},
					success: function (response) {
						var obj = response;
						if(obj.error == true) {
							parentForm.find('.coupon_success').remove();
							if(!parentForm.find('.coupon_error').length) {
								parentForm.append('<div class="coupon_error error">'+obj.error_message+'</div>');
							} else {
								parentForm.find('.coupon_error').text(obj.error_message);
							}
						} else {
							$('.counter').text(obj.count);
							$('.cart-counter').text(obj.count);

							$('.regularPrice').text('').append(obj.regularPrice);
							$('.mini-cart-total').text('').append(obj.total);
							$('.minicart-coupon').remove();
							$('body').trigger('update_checkout');
							$('body').trigger( 'wc_fragment_refresh' );
							parentForm.find('.coupon_error').remove();
							if(!parentForm.find('.coupon_success').length) {
								parentForm.append('<div class="coupon_success">'+obj.text+'</div>');
							} else {
								parentForm.find('.coupon_success').text(obj.text);
							}

							if(jQuery('body').hasClass('woocommerce-cart')) {
								jQuery( '.woocommerce-cart-form' ).trigger( 'submit' );
							}

							jQuery('.header-mini-cart').removeClass('ajax_loading');
							jQuery('.checkout-review').removeClass('ajax_loading');
						}
					}
				});
			}
		});

		if($('body').hasClass('header-layout-four') || $('body').hasClass('header-layout-five')) {
			$(document).on('click', 'button.btn-results', function(event) {
				event.preventDefault();
				location.href = $(this).attr('data-href');
			});
		}

		var searchDebounceTimer = null;
		$('#header_search_input').keyup(function (e) {
			e.preventDefault();
			if (matatWindowWidth <= 740) {
				var number = 4;
			} else {
				var number = 3;
			}
			let self = $(this);
			var parent = self.parents('form');
			if($('body').hasClass('header-layout-four') || $('body').hasClass('header-layout-five')) {
				parent = $('.header-search-drop');
			}
			let data = $(this).val();
			if (data.length >= 2) {
				parent.find('.search-product-wrapper').find('.product-row').html('');
				parent.find('.search-product-wrapper').removeClass('hidden');
				$('.noresult_info').addClass('hidden');
				$('.header-search-drop').addClass('search_drop_active');
				$('body').addClass('search_four_drop');
				$('.search-product-wrapper .btn-wrapper').addClass('hidden');

				clearTimeout(searchDebounceTimer);
				searchDebounceTimer = setTimeout(function () {
				if (data == self.val()) {
					$.ajax({
						type: "POST",
						async: true,
						url: matat_obj.ajaxurl,
						data: {
							'action': 'matat_autocomplete_search',
							'data': data,
							'number': number,
							'security': matat_obj.ajax_nonce
						},
						beforeSend: function () {
							$('.search-product-wrapper').find('.css-loader').removeClass('hidden');
						},
						success: function (response) {
							var obj = jQuery.parseJSON(response);
							$('.search-product-wrapper').find('.css-loader').addClass('hidden');
							if (obj.total > 0) {
								$('.noresult_info').addClass('hidden');
								parent.find('.product-row').text('').append(obj.result);
								parent.find('.btn-results').attr('data-href', obj.url);
								parent.find('.ajax-srch-inner-btn').attr('data-href', obj.url);
								parent.find('.btn-results').closest('.btn-wrapper').removeClass('hidden');
								parent.find('.product-item.product-type-variable .btn-icon-var.quick_add_control').attr('href', 'javascript:void(0);');
								initCustomForms();

								setTimeout(()=> {
									$('.search-product-wrapper .matat_wvs_mod_pa_sizes li').removeClass('selected');
								},500);

								$('html').on('wvs-selected-item', '.search-product-wrapper .matat_wvs_mod_pa_sizes li', function(value) {
									$('.search-product-wrapper .matat_wvs_mod_pa_sizes li').removeClass('selected');
								});

								$.event.trigger({
									type: "vibesAjaxSearch",
									message: "Ajax Search",
									time: new Date()
								});

							} else {
								$('.search-product-wrapper').removeClass('hidden');
								$('.search-product-wrapper').find('.noresult_info').removeClass('hidden');
								parent.find('.btn-results').attr('data-href', obj.url);
								parent.find('.ajax-srch-inner-btn').attr('data-href', obj.url);
								parent.find('.btn-results').closest('.btn-wrapper').addClass('hidden');
							}

						}
					});
				}
				}, 400);

			} else {
				parent.find('.search-product-wrapper').addClass('hidden');
				parent.find('.search-product-wrapper').removeClass('no_result');
				//  parent.find('.search-product-wrapper').removeClass('ajax_loading');
			}
		});

		if( matat_obj.disable_cat_filter_js ){
			$('.filerForm').on('submit', function(e) {
				e.preventDefault();
                if( $('.shop-products-row').hasClass('temp_ajaxrunning') ){
                    //do nothing;
                }else if( $('.shop-products-row').hasClass('ajaxrunning') ){
                    return false;
                } 

				$('.show_opened_sidebar .shop-sidebar-filter').stickyScrollBlock('update');
				$('.loader').removeClass('hidden');
				
                var data     = $(this).serialize();
                var parentId = catID;
                var orderby  = $('.sort-wrapper .orderby').val();
                var reset    = false;
                var paged    = $('#archive_paged').val();

                if( $('.shop-products-row').hasClass('filter_triggered') ){
                    $('.shop-products-row').text('');
                    paged = 1;
                }

				// Extract search parameters from original URL to preserve them
				var urlParams = new URLSearchParams(window.location.search);
				var searchQuery = urlParams.get('s');
				var postType = urlParams.get('post_type');

				// Prepare AJAX data - include search parameters for server-side processing
				var ajaxData = data;
				if (typeof searchQuery !== 'undefined' && searchQuery) {
					ajaxData += (ajaxData ? '&' : '') + 's=' + encodeURIComponent(searchQuery);
				}
				if (typeof postType !== 'undefined' && postType) {
					ajaxData += (ajaxData ? '&' : '') + 'post_type=' + encodeURIComponent(postType);
				}

				/* update url */
				if (!$(this).hasClass('reset_everything')) {
					// Start with clean pathname (remove any /page/X)
					var path = window.location.pathname.replace(/\/page\/\d+/g, '');
					
					// Build URL using the same data we're sending to AJAX
					var url = path + '?filter=category';
					if (ajaxData != '') {
						url += '&' + ajaxData;
					}
					
					window.history.pushState("", "", url);
				} else {
					window.history.pushState("", "", window.location.href.split('?')[0]);
                    reset = true;
				}

				var ajaxRequestData = {
					'action': 'matat_filter',
					data    : ajaxData,
					parentId: parentId,
					orderby : orderby,
					security: matat_obj.ajax_nonce,
					reset   : reset,
					paged   : paged
				};
				
				$('body').removeClass('sidebar_filter_active');
				$.ajax({
					type: 'POST',
					url: matat_obj.ajaxurl,
					data: ajaxRequestData,
                    beforeSend: function(){                
                        $('#archive_loading_post').val(1);
                        $('.shop-products-row').addClass('ajaxrunning');
                        // Add loading state to pagination as well (if it exists)
                        $('.woocommerce-pagination, .shop-pagination-container').addClass('ajaxrunning');
                    },
					success: function (response) {
						$('.btn_pc_filter').addClass('black-btn');
						$('.loader').addClass('hidden');
                        
                        // Replace product content
                        $('.shop-products-row').html(response.data);

                        // Find or create pagination container
                        var paginationContainer = $('.shop-pagination-container'); 
                        if (!paginationContainer.length) {
                            // If container doesn't exist, create it after the product row
                            $('.shop-products-row').after('<div class="shop-pagination-container"></div>');
                            paginationContainer = $('.shop-pagination-container'); // Re-select the newly created container
                        }

                        if (paginationContainer.length && typeof response.pagination_html !== 'undefined') {
                             // Update the content within the container (created or existing)
                            paginationContainer.html(response.pagination_html);
                        } else {
                            // If no pagination HTML received, clear the container if it exists
                            paginationContainer.empty(); 
                        }

                        // Remove loading state from pagination
                         $('.woocommerce-pagination, .shop-pagination-container').removeClass('ajaxrunning');

                        $('#archive_paged').val(response.paged);
                        $('#archive_max_page').val(response.max_num);
                        $('#archive_loading_post').val(0);

						$('.shop-products-row').removeClass('ajaxrunning');
                        $('.shop-products-row').removeClass('temp_ajaxrunning');						

                        setTimeout(()=> {
							$('.matat_wvs_mod_pa_sizes li').removeClass('selected');
						},100)

						setTimeout(()=> {
							$('.matat_wvs_mod_pa_sizes li').removeClass('selected');
						},500);

						$('html').on('wvs-selected-item', '.shop-products-row .matat_wvs_mod_pa_sizes li', function(value) {
							$('.shop-products-row .matat_wvs_mod_pa_sizes li').removeClass('selected');
						});
                        $('.filerForm').removeClass('reset_everything');
						jQuery('.show_opened_sidebar .shop-sidebar-filter').stickyScrollBlock('update');

						jQuery('.shop-products-row .product-col').each(function(index, el) {
							let slideWrapper = jQuery(this).find('[data-matat-slick]');
							if(!slideWrapper.hasClass('slick-initialized')) {
							let slick_option = slideWrapper.data('matat-slick');
							slideWrapper.slick(slick_option);
						}
						});

						if(jQuery(window).width() < 768) {
							jQuery('.shop-products-row .product-col').each(function(index, el) {
								let __this = jQuery(this);
								let leftOffet = __this.offset().left;

								if(leftOffet < 10) {
									__this.addClass('left_aligned');
								} else {
									__this.addClass('right_aligned');
								}
							});
						}
						vibez_filter_selected();
						jQuery(document.body).trigger('matat_filter_finished');
					}
				});
			});

			/*
			* Clear all the input fields in the form .filerform on click on .clear_filter
			* */
			$('.clear_filter').on('click', function (e) {
				e.preventDefault();

                $('#archive_paged').val(1);
                $('#archive_max_page').val(0);
                $('#archive_loading_post').val(0);

				//reset form
				$('.filerForm').trigger('reset');
				$('.filerForm').find('input[type="checkbox"]').prop('checked', false);

				jQuery('.shop-sidebar-filter button.btn').prop('disabled', true);

				setTimeout(()=> {
					jQuery("#priceRange").each( function() {
						var sliderBlock = jQuery(this);

						var initialMinValue = parseInt(sliderBlock.attr('data-initial-min'));
						var initialMaxValue = parseInt(sliderBlock.attr('data-initial-max'));

						jQuery( "#minPrice" ).val(initialMinValue);
						jQuery( "#maxPrice" ).val(initialMaxValue);
					});

					jQuery('.filtered_items').each(function(index, el) {
						jQuery(this).text(jQuery(this).attr('data-default'));
					});

					//refresh #priceRange
					initRangeSlider();
				},50);

				$('.filerForm').addClass('reset_everything').submit();
                location.reload();
			});

			$('.btn_pc_filter').on('click', function(event) {
				event.preventDefault();
                $('.shop-products-row').addClass('filter_triggered');
				$('.filerForm').submit();
				jQuery('.filter-option-list > li.filter-drop-active:not(.option_price_filter)').openClose('hideSlide');
			});

            $('.btn-filter').on('click', function(e){
                e.preventDefault();
                $('.shop-products-row').addClass('filter_triggered');
                $('.filerForm').submit();
            });
		}

		// Add click handler for AJAX pagination links
		$(document).on('click', '.woocommerce-pagination a.page-numbers, .shop-pagination-container a.page-numbers', function(e) { 
            e.preventDefault();

            // Prevent clicking if already loading
            if ($('.shop-products-row').hasClass('ajaxrunning')) {
                return false;
            }

            var $this = $(this);
            var pageNum = 1;
            var url = $this.attr('href');

            // Extract page number from URL
            var pagedMatch = url.match(/\/page\/(\d+)/);
            var queryMatch = url.match(/[?&]paged=(\d+)/);

            if (pagedMatch) {
                pageNum = parseInt(pagedMatch[1], 10);
            } else if (queryMatch) {
                pageNum = parseInt(queryMatch[1], 10);
            }

            // Update hidden input
            $('#archive_paged').val(pageNum);

            // Remove filter trigger class if it exists (since this is pagination)
            $('.shop-products-row').removeClass('filter_triggered');

            // Submit the form to trigger the AJAX call
            $('.filerForm').submit();

            // Optional: Scroll to top of products
            $('html, body').animate({
                // scrollTop: $('.shop-products-holder').offset().top - 100 
                scrollTop: 0 
            }, 500);
        });

		$(document).on('change', '.orderby', function (e) {
			e.preventDefault();
			var url = window.location.href;
			var orderby = $(this).val();
			if (url.indexOf("orderby=") > -1) {
				var spliturl = url.split('?');
				var lastPart = spliturl[1];
				var lpArr = lastPart.split('&');
				var newLastpart = [];
				$.each(lpArr, function (i, v) {
					if (v.indexOf('orderby') > -1) {
						v = 'orderby=' + orderby;
					}
					newLastpart.push(v);
				});
				newLastpart = newLastpart.join('&');
				var newurl = spliturl[0] + '?' + newLastpart;
			} else {
				var spliturl = url.split('?');
				var newurl = spliturl[0] + '?orderby=' + orderby;
				if (typeof spliturl[1] != 'undefined') {
					newurl = newurl + '&' + spliturl[1];
				}
			}
			window.location.href = newurl;
		});

		if( matat_obj.disable_change_qty_js ){
			/**
			 * Change cart qty
			 */
			$(document).on("change keyup", '.cart_qty', function (e) {
                e.preventDefault();
            
                const maxVal = parseInt($(this).attr('max'), 10);
                let qty = parseInt($(this).val(), 10);
            
                if (maxVal && qty > maxVal) {
                    qty = maxVal;
                    $(this).val(qty); 
                }
            
                if (!$(this).siblings('.update-cart-btn').length) {
                    $(this).after('<button class="btn btn-outline update-stock update-cart-btn">עדכן</button>');
                }
            });
            

            $(document).on("click", '.update-cart-btn', function (e) {
                e.preventDefault();
				jQuery('.header-mini-cart').addClass('ajax_loading');
				jQuery('.checkout-review').addClass('ajax_loading');

				var qty = $(this).siblings('.cart_qty').val();
                let key = $(this).siblings('.cart_qty').data('key');

                // If key is undefined, get it from the attribute name
                if (typeof key == 'undefined') {
                    key = $(this).siblings('.cart_qty').attr('name');
                    key = key.replace('cart[', '').replace('][qty]', '');
                }

				$.ajax({
					type: "POST",
					url: matat_obj.ajaxurl,
					data: {
						'action': 'matat_change_qty',
						'key': key,
						'qty': qty,
						'security': matat_obj.ajax_nonce
					},
					success: function (response) {
						var obj = response;
						// $('.counter').text(obj.count);
						// $('.cart-counter').text(obj.count);
						// $('.cart_amount').text('').append(obj.total);
						// if (obj.diff !== '-0₪') {
						//     $('.minicart-discount').removeClass('hidden');
						//     $('.discount-amount').text('').append(obj.diff);
						// } else {
						//     $('.minicart-discount').addClass('hidden');
						// }
						// $('.regularPrice').text('').append(obj.regularPrice);
						// $('.mini-cart-total').text('').append(obj.total);
						if (!response || response.error)
							return;


						var fragments = response.fragments;

						// Replace fragments
						if (fragments) {
							$.each(fragments, function (key, value) {
								$(key).replaceWith(value);
							});
						}

						$('body').trigger('update_checkout');
						$('.header-mini-cart').removeClass('ajax_loading');
						$('.checkout-review').removeClass('ajax_loading');

						if( response.fragments.cart_empty == true ){
							$('.header-mini-cart').addClass('cart-empty');
						}
					}
				})
                $(this).hide();
			});
		}

		$('.shopping-link').on('click', function(e) {
			e.preventDefault();
			$('body').removeClass('mini_cart_active');
		});

		if( matat_obj.disable_remove_product_js ){
			/**
			 * Custom remove product from cart
			 */
			$('html').on("click", ".cart-remove", function (e) {
				e.preventDefault();
				jQuery('.header-mini-cart').addClass('ajax_loading');
				var key = $(this).data('key');
				var pointer = $(this);

				$.ajax({
					type: "POST",
					url: matat_obj.ajaxurl,
					data: {
						'action': 'matat_remove_from_cart',
						'key': key,
						'security': matat_obj.ajax_nonce
					},
					/*
					@todo: rectify if any portion of code is important from this comment block
					@for: @KishanAlpode


					success: function (response) {
						var row = pointer.closest('.mini_cart_item');
						row.fadeTo("slow", 0.3, function () {
							row.remove();
						});

						var obj = jQuery.parseJSON(response);
						$('.counter').text(obj.count);
						$('.mini-cart-total').text('').append(obj.total);
						$('.header-mini-cart').addClass(obj.class);
						$('.category-cart-popup').addClass(obj.class);
						$('.cart_amount').text('').append(obj.total);
						$('body').trigger('update_checkout');
						if (obj.diff !== '-0₪') {
							$('.minicart-discount').removeClass('hidden');
							$('.discount-amount').text('').append(obj.diff);
						} else {
							$('.minicart-discount').addClass('hidden');
						}
						$('.regularPrice').text('').append(obj.regularPrice);
						$('.header-mini-cart').removeClass('ajax_loading');

					}
					*/
					success: function (response) {
						var row = pointer.closest(".mini-cart-item");
						row.fadeTo("slow", 0.3, function () {
							row.remove();
						});

						if (!response || response.error) {
							$(".header-mini-cart, .checkout-review").removeClass("ajax_loading");
							return;
						}

						var fragments = response.fragments;

						// Replace fragments
						if (fragments) {
							$.each(fragments, function (key, value) {
								$(key).replaceWith(value);
							});
						}

						var count = jQuery(".btn-cart .counter").text();

						jQuery(".btn-cart .counter, h1 .counter").text(count);


						$("body").trigger("update_checkout");
						$(".header-mini-cart, .checkout-review").removeClass("ajax_loading");
						initCustomForms();

						if( response.fragments.cart_empty == true ){
							$('.header-mini-cart').addClass('cart-empty');

							if($(document.body).hasClass('woocommerce-checkout')) {
								window.location = response.fragments.cart_page_url;
							}
						}
					},
				})
			});
		}

        if( matat_obj.disable_phone_login_js ){
            /**
             * Phone Login
             */
            $('#phone_login_btn').on('click',function(e){
                e.preventDefault();

                var self = $(this);

                const phone = $('#login_phone').val();

                if(phone == ''){
                    $('#errorsms_msg').html('');
                    $('#errorsms_msg').removeClass('d-none').html('נדרש מספר טלפון.');
                    return false;
                }else{
                    if(validatePhone('login_phone')){
                        $('#errorsms_msg').html('');
                    }else{
                        $('#errorsms_msg').html('');
                        $('#errorsms_msg').removeClass('d-none').html('יש להזין מספר טלפון');
                        return false;
                    }
                }
                $.ajax({
                    type: "POST",
                    url: matat_obj.ajaxurl,
                    data: {
                        action:'matat_textme_sendSms',
                        phone:phone
                    },
                    beforeSend: function() {
                        self.attr("disabled", true);
                    },
                    success: function(result) {
                        if (result.success==true) {
                            jQuery('.sms_form_phone').hide();
                            jQuery('.register-pop-wrapper').show();
                            $('#errorsms_msg').addClass('d-none');
                        }else{
                            var obj = jQuery.parseJSON(result);
                            if(obj.empty == 'yes' && obj.success == false){
                                $('#errorsms_msg').html(obj.message);
                                $('#errorsms_msg').removeClass('d-none');
                                self.attr("disabled", false);
                            }
                        }
                    }
                });
            });

            $('#submit_phone_login').on('click',function(e) {
                e.preventDefault();
                const phone = $('#user_code').val();
                $.ajax({
                    type: "POST",
                    url: matat_obj.ajaxurl,
                    data: {
                        action:'matat_validate_sms',
                        phone:phone
                    },
                    beforeSend: function() {
                        $('#errormsg').addClass('hidden');
                        $(this).attr("disabled", true);
                    },
                    success: function(result) {
                        if (result.success==true) {
                            $('#errormsg').addClass('hidden');
                            location.reload();
                        }
                        else if(result.success==false){
                            $('#errormsg').removeClass('hidden');
                            $(this).attr("disabled", false);
                        }
                    }
                })
            });
        }

        if( matat_obj.disable_login_js ){
            $('.loginform').on('submit', function (e) {
                e.preventDefault();
                if ($(this).valid()) {
                    var form = $(this);
                    var data = form.serialize();
                    var errors = form.find('.errors');
                    $.post(matat_obj.ajaxurl, {
                            action: 'matat_user_login',
                            data: data,
                            security: $('#login_security').val()
                        }, function (result) {
                            errors.removeClass('alert-danger');

                            if (result.success) {
                                errors.addClass('alert-success');

                                setTimeout(function () {
                                    location.reload();
                                }, 1250);

                            } else {
                                errors.addClass('alert-danger');
                            }

                            errors.html(result.data);

                        }
                    );
                }
            }).validate({
                ignore: "not:hidden",
                rules: {
                    login_email: {
                        required: true
                    },
                    login_password: {
                        required: true,
                        minlength: 6
                    }
                }
            });
        }

        if( matat_obj.disable_registration_js ){
            $('#user-register-form').on('submit', function (e) {
                e.preventDefault();
                if ($(this).valid()) {
                    var form = $(this);
                    var data = form.serialize();
                    var errors = form.find('.errors');
                    $.post(matat_obj.ajaxurl, {
                        action: 'matat_user_register',
                        data: data,
                        security: $('#register_security').val()
                    }, function (result) {
                        errors.removeClass('alert-danger');

                        if (result.success) {
                            errors.addClass('alert-success');
                            setTimeout(function () {
                                location.reload()
                            }, 1200);
                        } else {
                            errors.addClass('alert-danger');
                        }

                        errors.html(result.data);
                    })
                }
            }).validate({
                ignore: "not:hidden",
                rules: {
                    register_first_name: {
                        required: true,
                        minlength: 2,
                        maxlength: 10,
                    },
                    register_last_name: {
                        required: true,
                        minlength: 2,
                        maxlength: 10,
                    },
                    register_password: {
                        required: true,
                        minlength: 6,
                    },
                    register_confirm_password: {
                        required: true,
                        minlength: 6,
                        equalTo: "#register_password"
                    },
                    register_email: {
                        required: true,
                    },
                    register_phone: {
                        required: true,
                        minlength: 10,
                        maxlength: 10,
                        number: true,
                    }
                }
            });
        }

		//page-return-order
		$('.orderConfirmForm').submit(function (e) {
			e.preventDefault();
			$('.login_error').addClass('hidden');
			var orderConfirm = $('#return_order_confirm').val();
			$.ajax({
				type: 'POST',
				url: matat_obj.ajaxurl,
				data: {
					'action': 'vibes_return_order_confirm',
					orderConfirm: orderConfirm,
					security: matat_obj.ajax_nonce
				},
				success: function (response) {
					var obj=JSON.parse(response);
					if (obj.status == '0') {
						$('.login_error').removeClass('hidden');
						$('.login_error').text('שם משתמש או סיסמה שגויים');
					} else if (obj.status == '2') {
						$('.login_error').removeClass('hidden');
						$('.login_error').text('שלום, לא ניתן להתחבר לאתר זה. לפרטים נוספים יש לפנות ללשכת רו"ח');
					} else if(obj.status=='1'){
						$('.orderConfirmForm').addClass('hidden');
						$('.phone_auth').removeClass('hidden');
					}else if(response=='4'){
						$('.login_error').removeClass('hidden');
						$('.login_error').text('המשתמש נעול, פנה לתמיכה לעוד פרטים.');
					}
				}
			});

		});

		$('.orderCodeForm').submit(function (e) {
			e.preventDefault();
			$('.phone_code_error').addClass('hidden');
			var otpCode= $('#order_phone_code').val();
			$.ajax({
				type:'POST',
				url: matat_obj.ajaxurl,
				data: {
					'action': 'vibes_return_order_otp',
					code: otpCode,
					security: matat_obj.ajax_nonce
				},success: function (response) {
					if(response=='1') {
						$('.phone_login_btn').html('התחברת בהצלחה');
						$('.orderCodeForm').addClass('hidden');
						$('.card_auth').removeClass('hidden');
					}else if(response=='2'){
						$('.phone_code_error').removeClass('hidden');
						$('.phone_code_error').html('הקוד שגוי.');
					}
				}
			})
		});

		$('html').on('click', '.failedSms a:not(.disabled)', function(){
			$(this).addClass('disabled');
			$.ajax({
				type:'POST',
				url: matat_obj.ajaxurl,
				data: {
					'action': 'vibes_return_order_email_otp',
					security: matat_obj.ajax_nonce
				},success: function (response){
					if(response=="1"){
						$('#codeoremail').html('הקוד נשלח לתיבת הדואר האלקטרוני שאיתו נרשמת.');
					}
				}
			})
		});

		$('.orderCardForm').submit(function (e) {
			e.preventDefault();
			$('.order_card_error').addClass('hidden');
			$.ajax({
				type:'POST',
				url: matat_obj.ajaxurl,
				data: {
					'action': 'vibes_return_order_card',
					security: matat_obj.ajax_nonce
				},success: function (response) {
					if(response=='1') {
						$('.orderCardForm').addClass('hidden');
						$('.product_auth').removeClass('hidden');
					}else if(response=='2'){
						$('.order_card_error').removeClass('hidden');
						$('.order_card_error').html('הקוד שגוי.');
					}
				}
			})
		});

		$('.orderProductForm').submit(function (e) {
			e.preventDefault();
			$('.order_product_error').addClass('hidden');
			$.ajax({
				type:'POST',
				url: matat_obj.ajaxurl,
				data: {
					'action': 'vibes_return_order_product_list',
					security: matat_obj.ajax_nonce
				},success: function (response) {
					if(response=='1') {
						$('.orderProductForm').addClass('hidden');
						$('.final_auth').removeClass('hidden');
					}else if(response=='2'){
						$('.order_product_error').removeClass('hidden');
						$('.order_product_error').html('הקוד שגוי.');
					}
				}
			})
		});

		$('.orderFinalForm').submit(function (e) {
			e.preventDefault();
			$('.order_final_error').addClass('hidden');
			$.ajax({
				type:'POST',
				url: matat_obj.ajaxurl,
				data: {
					'action': 'vibes_return_order_email_confirmation',
					security: matat_obj.ajax_nonce
				},success: function (response) {
					if(response=='1') {
						setTimeout(function () {
							// location.reload();
							window.location.href ="https://stg.vibez-store.com/";
						}, 1000);
					}else if(response=='2'){
						$('.order_final_error').removeClass('hidden');
						$('.order_final_error').html('הקוד שגוי.');
					}
				}
			})
		});

		//page-return-order-end

		// ajax for best selling section
		$i = 0;
		var myarray = [];
		$('.nav-link').on( 'click', function(){
			let __this = $(this);
			var data_id = $(this).attr('data-id');
			var data_pId = $(this).attr('data-pId');
			var data_getCat = JSON.parse($(this).attr('data-getCat'));
			var first_data_id = $('.nav-link:eq(0)').attr('data-id');

			$('.nav-link').removeClass('active');
			$(this).addClass('active');

			if( myarray.indexOf(data_id) != -1 ) {
				$('.tab-pane').removeClass('active show');
				$('#tab_'+data_id).addClass('active show');
				return;
			}
			myarray[$i] = data_id;
			if( $i == 0 ) {
				$i++;
				myarray.unshift( first_data_id );
			}
			$i++;

			__this.closest('.best-selling-section').addClass('ajax_loading');

			$.ajax({
				type: 'POST',
				url: matat_obj.ajaxurl, // AJAX handler
				data: {
					'action': 'vibes_best_selling_ajax_handler',
					data_id : data_id,
					data_pId : data_pId,
					data_getCat : data_getCat,
				}, //send post_id and nonce back to above main php function

				success : function( response ){
					if( response ) {
						__this.closest('.best-selling-section').removeClass('ajax_loading');
						$('.tab-content').append( response );
						$('.tab-pane').removeClass('active show');
						$('#tab_'+data_id).addClass('active show');

						let best_selling_slider = $('#tab_'+data_id+' .best-selling-slider');
						let best_slider_count = Number(best_selling_slider.data('slide'));
						let rtlDir = function() {
							if(jQuery('body').hasClass('rtl')) {
								return true;
							} else {
								return false;
							}
						};

						best_selling_slider.slick({
							rtl: rtlDir(),
							slidesToScroll: 1,
							rows: 0,
							prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
							nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
							speed: 800,
							mobileFirst: false,
							slidesToShow: best_slider_count,
							responsive: [
								{
									breakpoint: 1200,
									settings: {
										slidesToShow: 4
									}
								},
								{
									breakpoint: 992,
									settings: {
										slidesToShow: 3
									}
								},
								{
									breakpoint: 768,
									settings: 'unslick'
								}
							]
						}).on('beforeChange', function(event, slick, currentSlide, nextSlide){
							slick.$slider.find('.slick-cloned').each(function(index, el) {
								if(!jQuery(this).find('.color-variable-items-wrapper .selected').length) {
									jQuery(this).find('.color-variable-items-wrapper li:eq(0)').addClass('selected');
								}
							});
						});

						setTimeout(()=>{
							best_selling_slider.find('[data-matat-slick]:not(.slick-initialized)').each(function(index, el) {
								let __this = jQuery(this);
								let slick_option = __this.data('matat-slick');
								__this.slick(slick_option);
							});
						},150);
					}
				}
			});
		});

		// end ajax for best selling section

		//new address add/edit/delete
		$('.remove-address').on('click', function (e) {
			e.preventDefault();

			let col = $(this).closest('.address-col');
			let address_id = $(this).data('id');

			$.post(matat_obj.ajaxurl, {action: 'matat_remove_address_book', 'address_id' : address_id, security: matat_obj.ajax_nonce}, function (response) {
				if ( response.success ) {
					col.fadeOut();

					if ( ! $('.address-col').length ) {
						location.reload();
					}
				}
			},'json');
		});

		$('.save-address-form').on('submit', function (e) {
			e.preventDefault();

			let form = $(this);
			let data = form.serialize();
			// let button = form.find('button[type="submit"]');

			// button.button('loading');

			$.post( matat_obj.ajaxurl, {action: 'save_address_form', data: data, security: matat_obj.ajax_nonce}, function (response) {
				location.reload();
			}, 'json');

		});

		$('.set_default_address').on('change', function (e) {

			$('.set_default_address').not(this).prop('checked', false);

			let data = [];
			let self = $(this);
			let address_id = self.data('id');
			let checked = self.is(":checked");

			data.push({
				address_id: address_id,
				state: checked
			});

			let addresses = $('.set-default-address');

			addresses.each( function (index,element) {
				let address = $(element);

				if ( address[0] !== self[0] ) {
					let address_id = address.data('id');
					let input = address.prev('input[type="checkbox"]');
					let state = input.is(":checked");

					data.push({
						address_id,state
					});
				}
			});

			$.post(matat_obj.ajaxurl, {action: 'matat_set_default_address', data, security: matat_obj.ajax_nonce}, function (response) {
				if ( response.success ) {
					//TODO: fire a toast or anything beautiful
					$(document).trigger('matat_address_changed');
					alert(matat_obj.default_address_changed_message);
				}
			},'json');
		});

		//new address add/edit/delete

		(function (factory) {
			if (typeof define === "function" && define.amd) {
				define(["jquery", "../jquery.validate"], factory);
			} else if (typeof module === "object" && module.exports) {
				module.exports = factory(require("jquery"));
			} else {
				factory(jQuery);
			}
		}(function ($) {

			/*
			 * Translated default messages for the jQuery validation plugin.
			 * Locale: HE (Hebrew; עברית)
			 */
			$.extend($.validator.messages, {
				required: "השדה הזה הינו שדה חובה",
				remote: "נא לתקן שדה זה",
				email: "נא למלא כתובת דוא\"ל חוקית",
				url: "נא למלא כתובת אינטרנט חוקית",
				date: "נא למלא תאריך חוקי",
				dateISO: "נא למלא תאריך חוקי (ISO)",
				number: "נא למלא מספר",
				digits: "נא למלא רק מספרים",
				creditcard: "נא למלא מספר כרטיס אשראי חוקי",
				equalTo: "הסיסמה שהוזנה לא זהה",
				extension: "נא למלא ערך עם סיומת חוקית",
				maxlength: $.validator.format(".נא לא למלא יותר מ- {0} תווים"),
				minlength: $.validator.format("נא למלא לפחות {0} תווים"),
				rangelength: $.validator.format("נא למלא ערך בין {0} ל- {1} תווים"),
				range: $.validator.format("נא למלא ערך בין {0} ל- {1}"),
				max: $.validator.format("נא למלא ערך קטן או שווה ל- {0}"),
				min: $.validator.format("נא למלא ערך גדול או שווה ל- {0}")
			});
			return $;
		}));


		// change image color variation product  hover on the card product in the categories
		function changeImageColorVariationOnProductCard() {
			var allVariationOnThePage = $('a.variation-color');
			if (allVariationOnThePage.length) {
				allVariationOnThePage.on('hover', function(event) {
					var productContainer = $(this).parents('.product-item').eq(0);
					var defaultImageWrapper = productContainer.find('.normal-image');

					var dynamicColorVariationImage = $(this).find('.color-variation-product-hover');
					var clonedDynamicColorVariationImage = dynamicColorVariationImage.clone();
					defaultImageWrapper.append(clonedDynamicColorVariationImage);

				}, function () {
					var defaultImageWrapper = $(this).parents('.product-item').eq(0).find('.normal-image');
					defaultImageWrapper.find('.color-variation-product-hover').remove();
				});
			}
		}

		changeImageColorVariationOnProductCard();

		// selected color variable on product
		function autoselectColorOnProductPage() {
			var queryParam = new URLSearchParams(window.location.search);
			var activeColorAttribute = queryParam.get('color_active');
			if (activeColorAttribute !== null) {
				var encodeActiveColorAttribute = encodeURI(activeColorAttribute).toLowerCase();
				var colorActive = $('.color-variable-wrapper');
				var selectedClass = 'selected';
				colorActive.find('li.' + selectedClass).removeClass(selectedClass);
				colorActive.find('li[data-value="' + encodeActiveColorAttribute + '"]').click();
				$('.single-slider-wrapper--load').removeClass('single-slider-wrapper--load');
			}
		}

		var colorSelectAutomatical = document.querySelectorAll('.color-variable-wrapper li');
		const config = {
			attributes: true,
		};

		var isMutated = 0;
		var $countMutate = 0;
		const callbackMutationColorProductVariable = function (mutationsList, observer) {
			if (!isMutated) {
				for (let mutation of mutationsList) {
					if (mutation.type === 'attributes') {
						for (let itemTarget of mutationsList) {
							if ($(itemTarget.target).hasClass('color-variable-item')) {
								isMutated = 1;
								if ($countMutate === 0) {
									autoselectColorOnProductPage();
								}
								$countMutate++;
							}
						}
					}
				}
			}
		};

		const observer = new MutationObserver(callbackMutationColorProductVariable);

		colorSelectAutomatical.forEach((product) => {
			observer.observe(product, config);
		});
		// END selected color variable on product

		//on click on btn-submit button
		$('.newsletter-form .btn-submit').on('click', function (e) {
			//if wpcf7-validation-errors class exist in the form, change .wpcf7-not-valid-tip display style to block
			if ($('.newsletter-form').find('.wpcf7-not-valid-tip').length) {
				e.preventDefault();
				$('.newsletter-form').find('.wpcf7-not-valid-tip').css('display', 'block');
			}
		});

		function fetchQuickView(productId, callback) {
			$.ajax({
				type: 'POST',
				url: matat_obj.ajaxurl,
				data: {
					productId,
					action: 'vibez_product_quick_view'
				},
				dataType: 'json',
				complete: function( response ) {
					try {
						$('#productQuickView').html(response.responseText);

						jcf.replace($('.quick-popup .add-cart-quick .qty'), 'Number');
						jcf.replace(jQuery(".quick-popup .variations select"), "Select");

						var rtlDir = function () {
							if (jQuery("body").hasClass("rtl")) {
								return true;
							} else {
								return false;
							}
						};

						jQuery('#productQuickView .quick-thumb-slider').slick({
							rtl: rtlDir(),
							slidesToScroll: 1,
							rows: 0,
							prevArrow: '<button class="slick-prev" type="button" aria-label="Previous"><i class="icon-angle-right"></i></button>',
							nextArrow: '<button class="slick-next" type="button" aria-label="Next"><i class="icon-angle-left"></i></button>',
							speed: 800,
						});


						jQuery('[rel="slickLightbox"]').slickLightbox({
							lazy: true
						});
					} catch (e) {
						console.error(e);
					}

					const product = $("#productQuickView .modal-dialog");
					const originalImage = product.find('.quick-thumb-slider .slick-current a').html();
					const originalPrice = product.find(".product-price").html();
					$('#productQuickView form.variations_form').on('found_variation', function (event, variation) {
						if (variation.price_html != '') {
							product.find(".product-price").html(variation.price_html);
						}

						if (variation.image.src) {
							$("#productQuickView .quick-thumb-slider .slick-current a").html('<img class="main-image" src="'+variation.image.src+'" alt="" />');
						} else {
							jQuery('#productQuickView .quick-thumb-slider .slick-current a').html(originalImage);
						}
					});

					jQuery(document).on('reset_data', '#productQuickView .variations_form.cart', (e,variation)=> {
						jQuery('#productQuickView .quick-thumb-slider .slick-current a').html(originalImage);
					});
				}
			});
		}

		jQuery("#productQuickView").on('quick_modal_close', function (e) {
			jQuery('#productQuickView').html('<div class="modal-dialog"><div class="modal-content"><div class="modal-body"><div class="css-loader"></div></div></div></div>')
		});

		jQuery(document).on('click','.quick_view_control',function(){
			if (!jQuery('#productQuickView').hasClass('show')) {
				jQuery('#productQuickView').show();
				jQuery('#productQuickView').addClass('show');
				jQuery('body').addClass('modal-open');
			}

			var productId = $(this).attr('data-id');
			fetchQuickView(productId);

		});

		jQuery(document).on('click touchstart pointerdown MSPointerDown', 'button.quick_close', function(event) {
			if (jQuery('#productQuickView').hasClass('show')) {
				jQuery('#productQuickView').hide();
				jQuery('#productQuickView').removeClass('show');
				jQuery('body').removeClass('modal-open');
				jQuery('#productQuickView').trigger('quick_modal_close');
			}
		});

		jQuery(document).on('click touchstart pointerdown MSPointerDown', function(event) {
			var target = jQuery(event.target);
			if (!target.closest(".modal-content, .quick_close , .quick_view_control, .jcf-select-drop").length && jQuery('#productQuickView').hasClass('show')) {
				jQuery('#productQuickView').hide();
				jQuery('#productQuickView').removeClass('show');
				jQuery('body').removeClass('modal-open');
				jQuery('#productQuickView').trigger('quick_modal_close');
			}
		});

		$('.wlb-marker').each(function(){
			$(this).removeClass('wlb-ajax');
		});

		$(document).on( 'click', '.wlb-marker', function(e){
			e.preventDefault();

			pid = $(this).data('pid');

			if (!jQuery('#productQuickView').hasClass('show')) {
				jQuery('#productQuickView').show();
				jQuery('#productQuickView').addClass('show');
				jQuery('body').addClass('modal-open');
			}
			fetchQuickView(pid);
		});

		$(document).on( 'click', '.matat_wishlict_cart', function(e){
			setTimeout( function(){
				$(document).trigger('add_body_padding');
				$('body').toggleClass('wishlist_active');
			}, 1400 );
		});

		// Preventing submission of form with coupon code with enter.
		$(document).on('keydown', '.couponCode', function(e){
			if( e.key == "Enter" ){
				e.preventDefault();
			}
		});
	});

	// Add bundle to the cart
	$(document).on( 'click', '.bundle-checkbox .button-holder .text-holder', function(e){
		$('.button-holder .error_msg').text('');
		e.preventDefault();
		var keys = [];
		$('.bundle-checkbox .check-wrap .bundled_checkbox').each(function(){
			if( $(this).is(':checked') ){
				keys.push(
					{
						id:$(this).data('id'),
						price:$(this).data('bundled_price')
					}
				);
			}
		});
		var parent_id = $(this).data('parent_id');

		if( keys.length > 0 ){
			$.ajax({
				type: 'post',
				url: wc_add_to_cart_params.ajax_url,
				data: {
					'action'   : 'bundled_ajax_add_to_cart',
					'keys'     : keys,
					'parent_id': parent_id,
				},
				success: function (response){
					$('.header-mini-cart, .checkout-review').removeClass('ajax_loading');
					if( response.error == true ) {
						$('.button-holder .error_msg').text(response.message);
					} else {
						$('body').addClass('mini_cart_active');
						lockBody();
						if (jQuery('#productQuickView').hasClass('show')) {
							jQuery('#productQuickView').hide();
							jQuery('#productQuickView').removeClass('show');
							jQuery('body').removeClass('modal-open');
							jQuery('#productQuickView').trigger('quick_modal_close');
						}
						$(document.body).trigger('added_to_cart', [response.fragments, response.cart_hash]);
						initCustomForms();
						$('.header-mini-cart').removeClass('cart-empty');
					}
				},
			});
			return false;
		}else{
			$('.button-holder .error_msg').text('Please, check the boxes.');
		}
	});

	$(document).on( 'click', '.bundled_checkbox', function( ){
		var keys = [];
		var regular_price = 0;
		var bundled_price = 0;
		var savings = 0;
		var prodcut_id = $(this).data('id');

		$('.bundle-checkbox .check-wrap .bundled_checkbox').each(function(){
			if( $(this).is(':checked') ){
				keys.push(
					{
						regular_price:$(this).data('regular_price'),
						bundled_price:$(this).data('bundled_price'),
						prodcut_id:$(this).data('id'),
					}
				);
			}
		});

		$.each( keys, function( key, value ){
			regular_price += value.regular_price;
			bundled_price += value.bundled_price;
			savings += (value.regular_price - value.bundled_price);
		});


		$('.bundle-checkbox .button-holder .main-price').text('₪'+regular_price);
		$('.bundle-checkbox .button-holder .bundled-price').text('₪'+bundled_price);
		$('.bundle-img-wrap .total-sum .savings').text('₪'+savings);
		$('.button-holder .total-sum .savings').text('₪'+savings);

		if( $(this).is(':checked') ){
			$('#img_'+prodcut_id).show();
		}else{
			$('#img_'+prodcut_id).hide();
			$('#img_'+prodcut_id).next('.icon-holder').addClass('hidden');
		}

		$('.bundle-img-wrap .img-holder:visible').each(function(index, el) {
			var self = $(this);
			if($('.bundle-img-wrap .img-holder:visible').length-1 != index) {
				self.next('.icon-holder').removeClass('hidden');
			} else {
				self.next('.icon-holder').addClass('hidden');
			}
		});

		if( keys.length == 0 ){
			$('.bundle-img-wrap .sum').addClass('hidden');
		}else{
			$('.bundle-img-wrap .sum').removeClass('hidden');
		}
	});

	//trigger modal
	jQuery("html").on("click", "body:not(.textme_inactive) .oos_button", function (e) {
		e.preventDefault();
		//get product id
		var product_id = jQuery(this).data('product_id');
		//add data-product_id to .matat-stock-notify-submit
		jQuery('#oos_modal .matat-stock-notify-submit').attr('data-product_id', product_id);
		jQuery('#oos_modal .matat-stock-notify-submit').attr('data-id', product_id);
		// jQuery('#oos_modal').modal('show');
		jQuery('#oos_modal').show();
		jQuery('#oos_modal').addClass('show');
		jQuery('body').addClass('modal-open');
	});

	jQuery("html").on("click", "#oos_modal_close", function (e) {
		e.preventDefault();
		// jQuery('#oos_modal').modal('hide');
		if (jQuery('#oos_modal').hasClass('show')) {
			jQuery('#oos_modal').hide();
			jQuery('#oos_modal').removeClass('show');
			jQuery('body').removeClass('modal-open');
		}
	});

	jQuery("html").on(
		"click touchstart pointerdown MSPointerDown",
		function (event) {
			var target = jQuery(event.target);
			if (!target.closest(".stock-alert-row, .oos_button").length) {
				if (jQuery('#oos_modal').hasClass('show')) {
					jQuery('#oos_modal').hide();
					jQuery('#oos_modal').removeClass('show');
					jQuery('body').removeClass('modal-open');
				}
			}
		}
	);

	/*
	*
	* */
	$("#giftcard_price").on('change keyup', function(){
		$(".product-price").html(matat_obj.currency_symbol + $("#giftcard_price").val());
		$("input[name='giftAmount']").prop('checked', false);
	});
	//on click input inside .btn_gift_amount
	$(".btn_gift_amount").on('click', function(){
		$(".product-price").html(matat_obj.currency_symbol + $("#giftcard_price").val());
	});

	// Set sku for default variation on page load
	$(window).on('load', function(){
		if( $('body').hasClass('single_product_type_variable') ){
			var allVariations = $('.single-product-summary .variations_form').data('product_variations');
			let sku = null;

            var keys = {};

            $('.matat-variation-select-wrap tr').each(function(){
                var att = $(this).find('.variable-items-wrapper').data('attribute_name');
                var val = $(this).find('.variable-items-wrapper li.selected').data('value');
                if( typeof(val) !== 'undefined' ) keys[att] = val.toString();
            });

			$(allVariations).each(function() {
				if( _.isEqual(this.attributes, keys) ){
                    sku = this.sku;
                    $('.single-product-summary .sku_info .sku').text(sku);
                }
			});
		}
	});

	//Set sku on seleted varation.
	$('html').on('click', '.single-product-summary select.woo-variation-raw-select', function(){
		var allVariations = $(this).closest('.variations_form').data('product_variations');
		let sku = null;

        var keys = {};

        $('.matat-variation-select-wrap tr').each(function(){
            var att = $(this).find('.variable-items-wrapper').data('attribute_name');
            var val = $(this).find('.variable-items-wrapper li.selected').data('value');            
            if( typeof(val) !== 'undefined' ) keys[att] = val.toString();            
        });

		$(allVariations).each(function() {
            if( _.isEqual(this.attributes, keys) ){
                sku = this.sku;
				$('.single-product-summary .sku_info .sku').text(sku);
            }
		});
	});

	if( matat_obj.disable_upsell_js ){
		//get form values from .upsell_form
		$("html").on("click", "#upsell_add_to_cart", function (e) {
			e.preventDefault();

			if($(this).hasClass('disabled')){
				return false;
			}
			
			$('.fcn-upsell-error').css("display", "none");
			var form_data = $('.upsell_form').serializeArray();
			$form = $('.upsell_form');

			//loop through array
			let product_ids = [];
			let flag = 0;
			let final_products = [];

			form_data.forEach(function (element) {
				//add each element to form_data
				if(element.name == 'upsell_added_product'){
					product_ids.push(element.value);
				}
			});

			var attribute_pa_color = 'false';
			var attribute_pa_size = 'false';
			var attribute_key_pa_color = 'false';
			var attribute_key_pa_size = 'false';

			if( product_ids.length > 0 ){
				product_ids.forEach(function(e){
					var_id = $('#variation_id_'+e).val();
					if( var_id == 0 ){
						flag = 1;
					}

					if( var_id > 0 ){
						attribute_pa_color = $('#attribute_pa_color_'+e).val();
						attribute_pa_size = $('#attribute_pa_size_'+e).val();
						attribute_key_pa_color = $('#attributes_pa_color_'+e).val();
						attribute_key_pa_size = $('#attributes_pa_size_'+e).val();
					}

					final_products.push(
						{
							product_id : e,
							variation_id : var_id,
							attribute_pa_color: attribute_pa_color,
							attribute_pa_size: attribute_pa_size,
							attribute_key_pa_color: attribute_key_pa_color,
							attribute_key_pa_size: attribute_key_pa_size
						}
					);
					attribute_pa_color = 'false';
					attribute_pa_size = 'false';
				});
				// console.log(final_products);
			}else{
				$('.fcn-upsell-error').css("display", "block");
				return false;
			}

			if( flag ){
				$('.fcn-upsell-error').css("display", "block");
				return false;
			}else{
				if( final_products.length > 0 ){
					//prepare ajax to add to cart
					$.ajax({
						type: 'post',
						url: wc_add_to_cart_params.ajax_url,
						data: {
							'action'   : 'look_book_add_to_cart',
							'final_products' : final_products,
						},
						success: function (response){
							$('.header-mini-cart, .checkout-review').removeClass('ajax_loading');
							if( response.error == true ) {
								$('.fcn-upsell-error').text(response.message);
							} else {
								$('body').addClass('mini_cart_active');
								lockBody();
								if (jQuery('#productQuickView').hasClass('show')) {
									jQuery('#productQuickView').hide();
									jQuery('#productQuickView').removeClass('show');
									jQuery('body').removeClass('modal-open');
									jQuery('#productQuickView').trigger('quick_modal_close');
								}
								$(document.body).trigger('added_to_cart', [response.fragments, response.cart_hash]);
								initCustomForms();
								$('.header-mini-cart').removeClass('cart-empty');
							}
						}
					});
					return false;
				}
			}
		});

		//on change checkbox check out of stock
		$('input[name="upsell_added_product"]').on('change', function() {
			if (!$(this).is(':checked')) {
				$('#upsell_add_to_cart').removeClass('disabled');
				$(this).closest('.fcn-prdt-single-inn').find('.fcn-prdt-single-vars-wrap .fcn-upsell-error').remove();
			} else {
				if($(this).closest('.fcn-prdt-single-inn').find('.variation_id_upsell').hasClass('outofstock')){
					$('#upsell_add_to_cart').addClass('disabled');
					if($(this).closest('.fcn-prdt-single-inn').find('.fcn-prdt-single-vars-wrap .fcn-upsell-error').length === 0){
						$(this).closest('.fcn-prdt-single-inn').find('.fcn-prdt-single-vars-wrap').append('<div class="fcn-upsell-error">המוצר חסר במלאי!</div>');
					}
					}else{
					$('#upsell_add_to_cart').removeClass('disabled');
					$(this).closest('.fcn-prdt-single-inn').find('.fcn-prdt-single-vars-wrap .fcn-upsell-error').remove();
					}
				
			}
		});

		//Set variation id on seleted varation.
		$('html').on('change', '.fcn-prdt-var-single select', function(){
			//$('.fcn-upsell-error').css("display", "none");
			var $this = $(this);
			var self  = $(this);

			var id = $this.attr('id');
			var other_id =  $this.parent('.fcn-prdt-single-vars-list').siblings('.fcn-prdt-single-vars-list').find('.jcf-hidden').attr('id');
			var val = $this.siblings('.jcf-select').find('.jcf-select-text').find('span').html();
			var other_val = $this.parent('.fcn-prdt-single-vars-list').siblings('.fcn-prdt-single-vars-list').find('.jcf-select').find('.jcf-select-text').find('span').html();
			var allVariations = $this.parents('.fcn-prdt-var-single').data('product_variations');

			var selectValue = $( '#' + CSS.escape( id ) + ' option' ).filter(function() {
				return $(this).text() === val;
			});

			if( selectValue.length ){
				selectValue = selectValue.val();
			}else{
				selectValue = '';
			}

			var selectOtherValue = $( '#' + CSS.escape( other_id ) + ' option' ).filter(function() {
				return $(this).text() === other_val;
			});

			if( selectOtherValue.length ){
				selectOtherValue = selectOtherValue.val();
			}else{
				selectOtherValue = '';
			}

			let first = $this.data('attribute_name');
			let second = $this.parent('.fcn-prdt-single-vars-list').siblings('.fcn-prdt-single-vars-list').find('.jcf-hidden').data('attribute_name');

			$this.parent('.fcn-prdt-single-vars-list').siblings( '.' + CSS.escape( first ) ).val( selectValue );
			$this.parent('.fcn-prdt-single-vars-list').siblings( '.' + CSS.escape( second ) ).val( selectOtherValue );

			let variation_id = null;

			var checked = self.closest('.fcn-prdt-single-inn').find('input[name="upsell_added_product"]:checked').length;

			$(allVariations).each(function() {
				var img_src = matat_obj.default_woo_image;

				if(this.image.src.length > 0 ){
					img_src = this.image.src;
				}

				variation_id = this.variation_id;
				if(checked){
					if(!this.is_in_stock){
						  self.closest('.fcn-prdt-single-vars-wrap').find('.variation_id_upsell').addClass('outofstock');
						  if(self.closest('.fcn-prdt-single-vars-wrap').find('.fcn-upsell-error').length === 0){
							  self.closest('.fcn-prdt-single-vars-wrap').append('<div class="fcn-upsell-error">המוצר חסר במלאי!</div>');
							  $('#upsell_add_to_cart').addClass('disabled');
						  }
					  }else{
						  self.closest('.fcn-prdt-single-vars-wrap').find('.variation_id_upsell').removeClass('outofstock');
						  if(self.closest('.fcn-prdt-single-vars-wrap').find('.fcn-upsell-error').length != 0){
							  self.closest('.fcn-prdt-single-vars-wrap').find('.fcn-upsell-error').remove();
							  $('#upsell_add_to_cart').removeClass('disabled');
						  }
					  }
				}
				
				if(typeof(second) == 'undefined'){
					if (this.attributes[first] == selectValue) {
						variation_id = this.variation_id;
						$this.parent('.fcn-prdt-single-vars-list').siblings('.variation_id_upsell').val(variation_id);
						$this.parents('.fcn-prdt-single-vars-wrap').siblings('.fcn-prdt-single-image').find('img').attr('src', img_src);
					}
				}else{
					if (this.attributes[first] == selectValue && this.attributes[second] == selectOtherValue) {
						variation_id = this.variation_id;
						$this.parent('.fcn-prdt-single-vars-list').siblings('.variation_id_upsell').val(variation_id);
						$this.parents('.fcn-prdt-single-vars-wrap').siblings('.fcn-prdt-single-image').find('img').attr('src', img_src);
					}
				}
			});
		});
	}

	$('.video-layout .col-item').on({
		mouseover: function () {
			if ($(this).find('.video-frame').length) {
				$(this).closest('.viewport-item').find('.video-frame').addClass("play-video");
				var oldSrc = $(this).closest('.viewport-item').find(".defer_iframe").attr("src"); //Get the src of the iframe
				var newSrc = oldSrc.replace("autoplay=0", "autoplay=1"); //Replace "autoplay=1" by "autoplay=0"
				$(this).closest('.viewport-item').find(".defer_iframe").attr("src", newSrc); //Change the src attr to the new value
				$(this).closest('.viewport-item').find(".defer_iframe").attr("data-src", newSrc); //Change the src attr to the new value
			}
		},
		mouseout: function () {
			if ($(this).find('.video-frame').length) {
				$(this).closest('.viewport-item').find('.video-frame').removeClass("play-video");
				var oldSrc = $(this).closest('.viewport-item').find(".defer_iframe").attr("src"); //Get the src of the iframe
				var newSrc = oldSrc.replace("autoplay=1", "autoplay=0"); //Replace "autoplay=1" by "autoplay=0"
				$(this).closest('.viewport-item').find(".defer_iframe").attr("src", newSrc); //Change the src attr to the new value
				$(this).closest('.viewport-item').find(".defer_iframe").attr("data-src", newSrc); //Change the src attr to the new value
			}
		}
	});

	$(document.body).on('updated_checkout', function(){
		$( document.body ).trigger( 'wc_fragment_refresh' );
	});

	//Check Gift Card Amount
	$(document).on('submit', '.check-gift-form', function(e){
		e.preventDefault();
		$('.check-gift-form').find('.error').addClass('hidden');
		var val = $(this).find ('.form-control').val();

		if( val.length > 0 ){
			$.ajax({
				type: 'post',
				url: wc_add_to_cart_params.ajax_url,
				data: {
					'action'   : 'check_gift_card_amount',
					'gift_code': val,
				},
				success: function (response){
					// console.log(response);
					if( response.error == true ) {
						$('.check-gift-form').find('.error').removeClass('hidden');
						$('.check-gift-form').find('.error').text(response.message);
					}else{
						$('.check-gift-form').addClass('hidden');
						$('.gift-final-amount').removeClass('hidden');
						$('.gift-final-amount .gift-amount-status').text('₪'+response.amount);
						if( response.amount > 0 ){
							$('.gift-final-amount .amount-stat').text('איזה כיף!');
						}else{
							$('.gift-final-amount .amount-stat').text('אופס...');
						}
					}
				},
			});

		}else{
			$('.check-gift-form').find('.error').removeClass('hidden');
			$('.check-gift-form').find('.error').text(matat_obj.giftcard_add_code_msg);
		}
	});

	//trigger on added to cart
	$(document).on('added_to_cart', function(e, fragments, cart_hash, $thisbutton){
		$(document.body).trigger('wc_fragment_refresh');
		$(document.body).trigger("update_checkout");
	});

	$(document).on('woo_variation_swatches_loaded', function(e, data){
		let variations_form = data.$element;
		let size = (variations_form[0].classList.contains('single_detail_variations_form')) ? $(variations_form).find('.single-product-variable-items[data-attribute_name="attribute_pa_size"]') : $(variations_form).find('.matat_wvs_mod_pa_sizes');
		let selected_color = $(variations_form).find('#pa_color').val();
		var allVariations = $(variations_form).data('product_variations');
		let class_list = (variations_form[0].classList.contains('single_detail_variations_form')) ? 'no-stock out-of-stock' : 'no-stock out-of-stock disabled';

		if( typeof(size) !== 'undefined' ){ //If no size attribute bail out.
			$(allVariations).each(function () {
				if( 'attribute_pa_color' in this.attributes ){ //If there is color attribute bail out.
					if (this.attributes['attribute_pa_color'] == selected_color) {
						if(this.is_in_stock) {
							size.find('.variable-item[data-value="'+this.attributes['attribute_pa_size']+'"]').removeClass(class_list).addClass('in-stock');
						} else {
							size.find('.variable-item[data-value="'+this.attributes['attribute_pa_size']+'"]').removeClass('in-stock').addClass(class_list);
						}
					}
				}
			});
		}
        
        if( size.length == 0 ){
            $(allVariations).each(function(){
                if(this.is_in_stock) {
                    $(variations_form).find('.matat_wvs_mod_pa_color').find('.variable-item[data-value="'+this.attributes['attribute_pa_color']+'"]').removeClass('no-stock out-of-stock').addClass('in-stock');
                } else {
                    $(variations_form).find('.matat_wvs_mod_pa_color').find('.variable-item[data-value="'+this.attributes['attribute_pa_color']+'"]').removeClass('in-stock').addClass('no-stock out-of-stock');
                }
            });
        }
	});

	$(document).on('wvs-item-updated wvs-selected-item', function(e, data){
		let variations_form = e.target.closest('.variations_form');
		let size = (variations_form.classList.contains('single_detail_variations_form')) ? $(variations_form).find('.single-product-variable-items[data-attribute_name="attribute_pa_size"]') : $(variations_form).find('.matat_wvs_mod_pa_sizes');
		let selected_color = $(variations_form).find('#pa_color').val();
		var allVariations = $(variations_form).data('product_variations');
		let class_list = (variations_form.classList.contains('single_detail_variations_form')) ? 'no-stock out-of-stock' : 'no-stock out-of-stock disabled';
        
		if( typeof(size) !== 'undefined' ){ //If no size attribute bail out.
			$(allVariations).each(function () {
				if( 'attribute_pa_color' in this.attributes ){ //If there is color attribute bail out.
					if (this.attributes['attribute_pa_color'] == selected_color) {
						if(this.is_in_stock) {
							size.find('.variable-item[data-value="'+this.attributes['attribute_pa_size']+'"]').removeClass(class_list).addClass('in-stock');
						} else {
							size.find('.variable-item[data-value="'+this.attributes['attribute_pa_size']+'"]').removeClass('in-stock').addClass(class_list);
						}
					}
				}
			});
		}

        if( size.length == 0 ){
            $(allVariations).each(function(){
                if(this.is_in_stock) {
                    $(variations_form).find('.matat_wvs_mod_pa_color').find('.variable-item[data-value="'+this.attributes['attribute_pa_color']+'"]').removeClass('no-stock out-of-stock').addClass('in-stock');
                } else {
                    $(variations_form).find('.matat_wvs_mod_pa_color').find('.variable-item[data-value="'+this.attributes['attribute_pa_color']+'"]').removeClass('in-stock').addClass('no-stock out-of-stock');
                }
            });
        }
	});

	$(document).on('wvs-item-updated woo_variation_swatches_loaded wvs-selected-item', function(e, data){
		vibes_wvs_oos_paint_on_single_page (e, data);
	});

	function vibes_wvs_oos_paint_on_single_page(e, data){

		if ($(e.target).closest('.single-product-container').length) {

			let wrapper = $(e.target).closest('.single-product-container');

			// foreach .woo-variation-raw-select inside wrapper
			wrapper.find('.woo-variation-raw-select').each(function(index, element){
				// get data-attribute_name from element
				let attribute_name = $(element).data('attribute_name');

				// find corresponding ul with same data-attribute_name
				let ul = wrapper.find('ul[data-attribute_name="'+attribute_name+'"]');

				// if any option of element has class out-of-stock, then add class out-of-stock to corresponding li
				$(element).find('option').each(function(index, option){
					if( $(option).hasClass('out-of-stock') ){
						ul.find('li[data-value="'+$(option).val()+'"]').addClass('out-of-stock');
						ul.find('li[data-value="'+$(option).val()+'"]').addClass('no-stock');
					}
				});

			});

		}


	}

	$(document).on('wvs-item-updated', '.color-variable-item, .image-variable-item', function () {
		vibez_change_variable_image_on_swatches_click($(this));
	});
	function vibez_change_variable_image_on_swatches_click( $this ){
		$this.siblings().removeClass('selected');
		$this.addClass('selected');
		var self = $this;
		var selectedColor = $this.data('value');
		let product_id = $this.closest('.product-col').find('.variations_form').data('product_id');
		let data = 'action=' + 'vibez_variation_gallery_get_images';
		data += '&product_id=' + product_id;
		data += '&attribute_pa_size' + '=' + '';
		data += '&quantity' + '=' + '1';
		data += '&variation_id' + '=' + '';
		data += '&sizes' + '=' + 'full';
		data += '&attribute_pa_color' + '=' + selectedColor;

		if(product_id && product_id != 0) {
			$.ajax({
				url: wc_additional_variation_images_local.ajaxurl,
				type: 'GET',
				data: data,
				success: function(data) {
					if(data.status == 'success') {
						//get the first image
						let images = data.images;
						// convert images to array with only values
						images = Object.values(images);

						//if gallery is enabled
						let image_wrappper = self.closest('.product-col').find('.product-img');
						let gallery = image_wrappper.find('.archive_product_item_slider');

						if(gallery.length > 0 && images.length > 0) {
							let item_link = gallery.find('.slide.slick-current a').attr('href');
							let newSlide = '';

							$.each(images, function(key, value) {
								let fullSource = value.full;
								let imageAlt = value.alt;

								if(value.type == 'video') {
									newSlide += `<div class="slide">
													<a class="d-block" href="${item_link}">
														<div class="slide-img-wrap bg-light overflow-hidden">
															<iframe class="position-absolute" loading="lazy" src="${fullSource}?background=1&amp;title=0&amp;byline=0&amp;portrait=0&amp;autoplay=1&amp;controls=0&amp;muted=1&amp;loop=1" width="640" height="564" frameborder="0" title="video" webkitallowfullscreen="" mozallowfullscreen="" allowfullscreen="" style="
																top: 50%;
																right: 50%;
																height: 120%;
																width: 120%;
																transform: translate(50%, -50%);
																pointer-events: none;
															"></iframe>
														</div>
													</a>
												</div>`
								} else {
									newSlide += `<div class="slide">
													<a class="d-block" href="${item_link}">
														<div class="slide-img-wrap">
															<img src="${fullSource}" alt="${imageAlt}">
														</div>
													</a>
												</div>`
								}
							});
							if(gallery[0].slick) {
								gallery.slick('removeSlide', null, null, true);
								gallery.slick('slickAdd', (newSlide));
								gallery.slick('refresh');
							}
						} else {
							if(images.length > 0) {
								let img = images[0].full;
								//find img in image_holder
								let img_in_image_holder = self.closest('.product-col').find('.normal-image').find('img');

								if(img_in_image_holder.length > 0) {
									img_in_image_holder.attr('src', img);
									img_in_image_holder.attr('srcset', img);
								}
							}
						}

						jQuery(document).trigger('vibez_change_variable_image',images);
					}
				}
			});
		}
	}


	function vibez_get_request(name){
		name = name.replace(/[\[]/, '\\[').replace(/[\]]/, '\\]');
		var regex = new RegExp('[\\?&]' + name + '=([^&#]*)', 'g');
		var results = [];
		var match;

		while ((match = regex.exec(location.search)) !== null) {
			results.push(decodeURIComponent(match[1].replace(/\+/g, ' ')));
		}
		return results;
	}

	function vibez_filter_selected(){
		if (vibez_get_request('pa_color%5B%5D').length) {
			let colors = vibez_get_request('pa_color%5B%5D');

			colors.map(function (item, index) {
				// send ajax request to get the swatch of the color
				$.ajax({
					type: 'POST',
					url: matat_obj.ajaxurl,
					data: {
						action: 'get_attribute_slug',
						attribute_id: item,
					},
					success: function (response) {
						if(response.success){
							let selected = response.data;
							//set the swatch selected
							// if there is a swatch with the same color
							if($('html').find('.product.product-type-variable .matat_wvs_mod_pa_color[data-attribute_name="attribute_pa_color"] li[data-value="' + selected + '"]').length){
								$('html').find('.product.product-type-variable .matat_wvs_mod_pa_color[data-attribute_name="attribute_pa_color"] li[data-value="' + selected + '"]').trigger('click');
							}
						}
					}
				});
			});

		}
	}

    //Custom trigger to reflect changes on checkout page when changing country field
    $(document).on('change', '#billing_country, #shipping_country', function(){
        $('body').trigger('update_checkout');
    });

    /**
     * Product Archive Infinie scroll
    */
    if( matat_obj.pagination == 'infinite_scroll' ){
        var pageNumm       = parseInt(matat_obj.startPage) + 1;
        var maxx           = parseInt(matat_obj.maxPages);
        var nextLink       = matat_obj.nextLink;
        var loading_postss = false;
        var last_posts     = false;

        if( $('.search').length > 0 || $('.archive').length > 0 ){
            $(window).on('scroll', function (){                
                var loading_posts = ( parseInt($('#archive_loading_post').val()) == 1 ) ? true : false;
                $('.shop-products-row').removeClass('filter_triggered');
                var pageNum = parseInt($('#archive_paged').val());
                var max = parseInt($('#archive_max_page').val());        
                if (!loading_posts) {
                    var lastPostVisible = $('.latest_post').last().isOnScreen();
                    if (lastPostVisible){
                        if (pageNum <= max) {
                            $('.filerForm').submit();
                        }
                    }
                }
                
                if (!loading_postss && !last_posts){
                    var lastPostVisible = $('.latest_post').last().isOnScreen();
                    if (lastPostVisible) {
                        if (pageNumm <= maxx) {
                            loading_postss = true;
                            $('.shop-page-container .loader').removeClass('hidden');
                            
                            $('.pagination_holder').load(nextLink + ' .latest_post', function () {
                                // Update page number and nextLink.
                                pageNumm++;
                                
                                loading_postss = false;
                                
                                nextLink = nextLink.replace(/(\/?)page(\/|d=)[0-9]+/, '$1page$2' + pageNumm);

                                //Temporary hold the post from pagination and append it to #main
                                var load_html = $('.pagination_holder').html();
                                $('.pagination_holder').html('');

                                // Make jQuery object from HTML string
                                $('.shop-page-container .shop-products-row .latest_post:last').after(load_html);
                                $('.shop-page-container .loader').addClass('hidden');
                                $(document).trigger('woo_variation_swatches_pro_init');
                            });
                        } else {
                            // no more posts
                            last_posts = true;
                            $('.shop-page-container .loader').addClass('hidden');
                            $(document).trigger('woo_variation_swatches_pro_init');
                        }
                    }
                }                
            });
        }
    }

	jQuery(document.body).on('updated_checkout',hideErrorOfSelectShippingMethod);

})(jQuery);

/*! .isOnScreen() returns bool */
jQuery.fn.isOnScreen = function () {

    var win = jQuery(window);

    var viewport = {
        top: win.scrollTop(),
        left: win.scrollLeft()
    };
    viewport.right = viewport.left + win.width();
    viewport.bottom = viewport.top + win.height();

    var bounds = this.offset();
    bounds.right = bounds.left + this.outerWidth();
    bounds.bottom = bounds.top + this.outerHeight();

    return (!(viewport.right < bounds.left || viewport.left > bounds.right || viewport.bottom < bounds.top || viewport.top > bounds.bottom));

};

function hideErrorOfSelectShippingMethod(){
	const errorItems = document.querySelectorAll('.woocommerce-error li');

	errorItems.forEach(function (li) {
		if (li.textContent.trim() === 'Please select a shipping method.') {
			li.style.display = 'none';

			const ul = li.closest('.woocommerce-error');
			// Check if UL has any visible LI children left
			const visibleLis = Array.from(ul.children).filter(child =>
				child.tagName === 'LI' && child.style.display !== 'none'
			);
			if (visibleLis.length === 0) {
				ul.style.display = 'none';
			}
		}
	});
}