//jquery no conflict
(function ($) {

	//remove selected from child of .matat_wvs_mod_pa_sizes on page load
	// $('.size-selection').find('option').removeAttr('selected');
	// $('.matat_wvs_mod_pa_sizes').find('li').removeClass('selected');

	// //click on first child of matat_wvs_mod_pa_color class on loop on matat_wvs_mod_pa_color load
	// setTimeout(() => {
	// 	$('.product-item select.color-selection').each(function() {
	// 		var self = $(this);
	// 		if(!self.val()) {
	// 			var value = self.find('option:not(:first-child):not([disabled]):first').attr('value');
	// 			if(value) {
	// 				self.val(value).trigger('change');
	// 			}
	// 		}
	// 	});
	// }, 1000);

	/*$(document).on("vibesAjaxSearch", function(e){
         /*
         * Added this piece of code here to again trigger variation swatches in archive pages
         * for the products that are loaded through ajax calls.
        *
        //remove selected from child of .matat_wvs_mod_pa_sizes on page load
		$('.size-selection').find('option').removeAttr('selected');
		$('.matat_wvs_mod_pa_sizes').find('li').removeClass('selected');

		//click on first child of matat_wvs_mod_pa_color class on loop on matat_wvs_mod_pa_color load
		setTimeout(() => {
			$('.product-item select.color-selection').each(function() {
				var self = $(this);
				if(!self.val()) {
					var value = self.find('option:not(:first-child):not([disabled]):first').attr('value');
					if(value) {
						self.val(value).trigger('change');
					}
				}
			});
		}, 100);
    });*/

    /*
     * Trigger to change the url of product in category page
     * so that the selecte color attribute get selected when
     * viewing product page.
    */
    $(window).on('load ajaxComplete', function(){
        $('.product-col .woo-variation-items-wrapper').each(function(){
			let value = $(this).find('.variable-items-wrapper li.selected').data('value');
            let self = $(this);
			let isSingle = $(this).closest('.single_detail_variations_form');
			if( typeof(value) !== 'undefined' && !isSingle ){
                let href = self.closest('.product-col').find('.product-img a').attr('href').split('?')[0];
                let new_href = href + '?attribute_pa_color=' + value;
                self.closest('.product-col').find('.product-img a').attr('href', new_href);
                self.closest('.product-col').find('.product-title a').attr('href', new_href);
            }
        });
    });

    $(document).on('wvs-selected-item', '.variable-items-wrapper li', function(){
		let value = $(this).data('value');
        let self = $(this);
		let isSingle = $(this).closest('.single_detail_variations_form');
        if( typeof(value) !== 'undefined' && !isSingle ){
            let href = self.closest('.product-col').find('.product-img a').attr('href').split('?')[0];
            let new_href = href + '?attribute_pa_color=' + value;
            self.closest('.product-col').find('.product-img a').attr('href', new_href);
            self.closest('.product-col').find('.product-title a').attr('href', new_href);
        }
    });

	/** Add disabled class in size attribute */
	$(window).on('load ajaxComplete', function () {
		$('.product-col .variations_form').each( function(){
			let variations_form = this;
			let size = $(this).find('.matat_wvs_mod_pa_sizes');
			let selected_color = $(this).find('#pa_color').val();
			var allVariations = $(this).data('product_variations');

			if( typeof(size) !== 'undefined' ){ //If no size attribute bail out.
				$(allVariations).each(function () {
					if( 'attribute_pa_color' in this.attributes ){ //If there is color attribute bail out.
						if (this.attributes['attribute_pa_color'] == selected_color) {
							if(this.is_in_stock) {
								size.find('.variable-item[data-value="'+this.attributes['attribute_pa_size']+'"]').removeClass('no-stock out-of-stock disabled').addClass('in-stock');
							} else {
								size.find('.variable-item[data-value="'+this.attributes['attribute_pa_size']+'"]').removeClass('in-stock').addClass('no-stock out-of-stock disabled');
							}
						}
					}
				});
			}
		});
	});

	jQuery('html').on('wvs-selected-item', '.slick-cloned .variations_form .color-variable-items-wrapper li', function(e,value) {
		var self = jQuery(this);
		self.siblings().removeClass('selected');
		var product_parent = self.closest('.product-item');
		var post_id = product_parent[0].className.match(/post-(\d+)/)[0];
		var slider_parent = product_parent.closest('.slick-slider');
		var identical_product = slider_parent.find('.product-col:not(.slick-cloned) .product-item.'+post_id);
		var identical_variation = identical_product.find('.product-detail .color-variable-items-wrapper li[data-value="'+value+'"]');
		identical_variation.trigger('click.wvs')
	});

	jQuery('html').on('wvs-selected-item', '.slick-slider .product-col:not(.slick-cloned) .variations_form .color-variable-items-wrapper li', function(e,value) {
		var self = jQuery(this);
		var product_parent = self.closest('.product-item');
		var post_id = product_parent[0].className.match(/post-(\d+)/)[0];
		var slider_parent = product_parent.closest('.slick-slider');
		var identical_product = slider_parent.find('.product-col.slick-cloned .product-item.'+post_id);
		var identical_variation = identical_product.find('.product-detail .color-variable-items-wrapper li[data-value="'+value+'"]');
		identical_variation.addClass('selected');
		identical_variation.siblings().removeClass('selected');
	});

	// $('html').on('change', '.product-item select.color-selection', function(event) {
	// 	var self = $(this);
	//
	// 	var allVariations = self.closest('.product-col').find('.variations_form').data('product_variations');
	// 	var selectedColor = self.val();
	// 	var attr_name = self.attr('data-attribute_name');
	// 	let attr_size = self.closest('.product-col').find('.size-selection').data('attribute_name');
	// 	var oos_size = [];
	//
	// 	jQuery(allVariations).each(function() {
	// 		var $this = this;
	//
	// 		if (this.attributes[attr_name] == selectedColor) {
	// 			if(this.image['url'] != ''){
	// 				var img = this.image['url'];
	// 				var ext = img.substr(img.lastIndexOf('.') + 1);
	// 				var output = img.substr(0, img.lastIndexOf('.')) || img;
	// 				// var bigFileName = output+"-652x780."+ext;
	// 				var bigFileName = output+"."+ext;
	// 				self.closest('.product-col').find('.img_anchor source').attr('src',bigFileName);
	// 				self.closest('.product-col').find('.img_anchor source').attr('srcset',bigFileName);
	// 				self.closest('.product-col').find('.img_anchor img').attr('src',bigFileName);
	// 				self.closest('.product-col').find('.img_anchor img').attr('srcset',bigFileName);
	// 				self.closest('.product-col').find('.hover-image').attr('src',bigFileName);
	// 				self.closest('.product-col').find('.normal-image img').attr('src',bigFileName);
	// 				self.closest('.product-col').find('.normal-image img').attr('srcset',bigFileName);
	// 				self.closest('.product-col').find('picture source').attr('srcset',bigFileName);
	//
	// 			}
	// 			if($this.is_in_stock == false){
	// 				oos_size.push(this.attributes[attr_size]);
	// 			}
	//
	// 			self.closest('.product-col').find('.product-vars').find('.matat_wvs_mod_pa_sizes li').each(function(){
	// 				var cur = String($(this).data('value'));
    //                 if($.inArray(cur, oos_size) !== -1) {
	// 					$(this).removeClass('enabled').addClass('disabled').addClass('no-stock out-of-stock');
	// 					$(this).addClass('no-stock out-of-stock');
	//
	// 					// create a trigger named 'oos_class_assign'
	// 					jQuery('html').trigger('oos_class_assign', this);
	// 				}
	// 			});
	// 		}
	// 	});
	// });

	// catch trigger oos_class_assign and add the no-stock class
	jQuery('html').on('oos_class_assign', function(e, value) {
		setTimeout(function() {
			value.classList.add('no-stock');
			value.classList.add('out-of-stock');
		}, 300);
	});


	$('.product-item a.wvs_ajax_add_to_cart').on('click', function(event) {
		event.preventDefault();
	});

	$('body').on('click', '.trigger_add_to_cart_without_sizes', function(event) {
		let product =  $(this).data('id')
		vibes_quick_add_to_cart( product );
	});

	$('html').on('wvs-selected-item', '.matat_wvs_mod_pa_sizes li', function(value) {
		let product =  $(this).parent().parent().parent().data('id');
		if(!jQuery(this).hasClass('no-stock')) {
			vibes_quick_add_to_cart(product);
		}
	});

	function vibes_quick_add_to_cart(product) {
		//get anchor with data-id as product
		let btn = $('body').find('.post-'+product + ' .wvs_ajax_add_to_cart')

		//parse product_variations from variations_form
		let allVariations = btn.closest('.product-col').find('.variations_form').data('product_variations');
		let selectedColor = btn.closest('.product-col').find('.matat_wvs_mod_pa_color li.selected').data('value');
		let color = btn.closest('.product-col').find('.matat_wvs_mod_pa_color').data('attribute_name');
		let selectedSize = btn.closest('.product-col').find('.matat_wvs_mod_pa_sizes li.selected').data('value');
		let size = btn.closest('.product-col').find('.matat_wvs_mod_pa_sizes').data('attribute_name');

		let variation_id = null;
		jQuery(allVariations).each(function() {
			if (this.attributes[color] == selectedColor && this.attributes[size] == selectedSize) {
				variation_id = this.variation_id;
				let o_href = btn.data('o_href');

				//append selectedColor and selectedSize to href
				let href = o_href + '/?' + color + '=' + selectedColor + '&' + size + '=' + selectedSize + '&add-to-cart=' + product + '&variation_id=' + variation_id;
				btn.attr('href', href);

				//add data-variation_id to btn
				btn.data('variation_id', variation_id);
				//add data-variation to btn
				btn.data('variation', this.attributes[color] + ' ' + this.attributes[size]);
			}
		});

		let data = {
			security: matat_obj.ajax_nonce,
			action: 'woocommerce_ajax_add_to_cart',
			product_id: product,
			variation_id: btn.data('variation_id'),
			quantity: 1
		}

		$('body').addClass('quick_add_loading');
		$(document.body).trigger('adding_to_cart', [btn, data]);

		setTimeout(() => {
			//ajax add to cart
			$.ajax({
				url: matat_obj.ajaxurl,
				method: 'POST',
				data: data
			}).done(function(response) {
				$('body').removeClass('quick_add_loading');
				if (response.success ==  false) {
					if(jQuery(window).width() > 767) {
						$('.woocommerce-notices-wrapper').addClass('container d-flex flex-column flex-md-row align-items-center py-2 py-md-3 justify-content-center').html(response.data.error[0].notice);
						$('.woocommerce-notices-wrapper .button.wc-forward').remove();
					} else {
						$('<div class="mt-n2 pb-3 mobile_var_error text-center">'+response.data.error[0].notice+'</div>').insertAfter('.single-product-summary table.variations');
						$('.mobile_var_error .button.wc-forward').remove();
					}
				}
				else{
					$(document.body).trigger('added_to_cart', [response.fragments, response.cart_hash]);
					$('.header-mini-cart').removeClass('cart-empty');
				}
			});
		}, 100);
	}

	$('html').on('wvs-selected-item', '.product-detail .color-variable-wrapper li', function(value) {
		$('.matat_wvs_mod_pa_sizes li').removeClass('selected');
	});

	$(document).on('click', '.product-detail .quick_add_control:not(.product_type_simple)', function(event) {
		var size_Var = $(this).closest('.variations').find('.product-img .product-vars').html();
		$('#product_mob_ver .mob_var_data').html(size_Var);
		$('body').addClass('mob_variation_active');
		$(this).closest('.product-item').addClass('mob_var_active');

		var selfParent = jQuery('.mob_var_data');

		var listContainer = selfParent.find('ul.variable-items-wrapper');
		if(listContainer.length) {
			var scrollHeight = listContainer[0].scrollHeight;
			var clientHeight = listContainer[0].clientHeight;

			if(scrollHeight > clientHeight) {
				selfParent.find('.product-vars-inner .woo-variation-items-wrapper').addClass('scroll-enabled');
				if(!selfParent.find('.product-vars-inner .woo-variation-items-wrapper .quick_scroll_indicator').length) {
					selfParent.find('.product-vars-inner .woo-variation-items-wrapper').append( '<button class="quick_scroll_indicator position-absolute d-flex align-items-center justify-content-center" type="button"><i class="icon-angle-down-thin"></i></strong>' );
				}
			} else {
				selfParent.find('.product-vars-inner .woo-variation-items-wrapper').removeClass('scroll-enabled');
				selfParent.find('.product-vars-inner .woo-variation-items-wrapper .quick_scroll_indicator').remove()
			}
		}
	});

	jQuery(document).on('click', '.quick_scroll_indicator', function(event) {
		event.preventDefault();
		var self = jQuery(this);
		var scrollElement = self.closest('.woo-variation-items-wrapper').find('ul.variable-items-wrapper');
		var scrollheight = scrollElement.find('li').outerHeight() * 4;
		jQuery(scrollElement).animate({ scrollTop: scrollElement[0].scrollTop+scrollheight }, 400);
		if( (scrollElement[0].scrollTop+scrollheight+scrollElement[0].clientHeight) >= scrollElement[0].scrollHeight) {
			self.addClass('no_more_scroll');
		}
	});

	jQuery('html').on('click touchstart pointerdown MSPointerDown', function(event) {
		var target = jQuery(event.target);
		if(!target.closest('.mob_var_data').length && !target.closest('.quick_add_control').length) {
			jQuery('body').removeClass('mob_variation_active');
			$('#product_mob_ver .mob_var_data').html('');
			$('.product-item').removeClass('mob_var_active');
			$('.quick_scroll_indicator').removeClass('no_more_scroll');
		}
	});

	$(document).on('click', '.quick_add_control.quick-close', function(event) {
		jQuery('body').removeClass('mob_variation_active');
		$('#product_mob_ver .mob_var_data').html('');
		$('.product-item').removeClass('mob_var_active');
		$('.quick_scroll_indicator').removeClass('no_more_scroll');
	});

	jQuery('html').on('click touchstart pointerdown MSPointerDown', '#product_mob_ver .matat_wvs_mod_pa_sizes li', function(){
		//get data-id from clicked li .product-vars-inner
		let id = $(this).parent().parent().parent().data('id');
		//get data-value from clicked li .product-vars-inner
		let value = $(this).data('value');


		//trigger
		if(!jQuery(this).hasClass('no-stock')) {
			$('.product-item.mob_var_active.post-'+id+' .matat_wvs_mod_pa_sizes li[data-value="'+value+'"]').trigger('click');
		}
	});

	$(document).on('click', '.addToCartWithoutSize', function(){
		//get data-id from clicked li .product-vars-inner
		let btn = $(this).parent();
		btn = $(btn).siblings('.wvs_ajax_add_to_cart');
		$(btn).attr('href', 'javascript:void(0);');
		$('body').addClass('quick_add_loading');
		setTimeout(() => {
			$(btn).trigger('click.wvs');
			$( document.body ).on( 'added_to_cart', function(){
				if(!jQuery('body').is('.woocommerce-checkout, .mini_cart_active')) {
					$('body').addClass('mini_cart_active');
				}

				setTimeout(function(){
					$('body').removeClass('mini_cart_active');
					$('body').removeClass('mini_wishlist_active');
				}, 3000);
			});
		}, 100);
	});
	//for mobile
	$(document).on('click', '.addToCartWithoutSizeMobile', function(e){
		e.preventDefault();
		let id = $(this).data('id');
		//trigger
		$('.product-col.post-'+id+' .addToCartWithoutSize').trigger('click');
	});

	$( document.body ).on( 'added_to_cart', function(){
		$('body').removeClass('mob_variation_active');
		$('body').removeClass('quick_add_loading');
		$('.matat_wvs_mod_pa_sizes li').removeClass('selected');
	});

})(jQuery);
