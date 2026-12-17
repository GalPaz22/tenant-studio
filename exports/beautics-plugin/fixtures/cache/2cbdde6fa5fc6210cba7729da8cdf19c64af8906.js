jQuery( document ).ready( function( $ ) {
	'use strict';

	//call ajax
	$( 'form.variations_form' ).on( 'show_variation wvs-item-updated', function( e ) {

		let sizes = $(this).data('thumbnails') ?? 'woocommerce_thumbnail';	//data-thumbnails to form should be added eg: data-thumbnails="shop_single,full"
		let product_id = $( 'form.variations_form input[name="product_id"]' ).val();

		//serialize this form
		let data = $(this).serialize();

		/*
		* Remove add-to-cart from data || if add-to-cart is not removed, then it will add the product to cart twice / without clicking add to cart
		* */
		data = data.replace( 'add-to-cart=' + product_id + '&', '' );

		//add action to data
		// data += '&action=' + 'vibez_variation_gallery_get_images';
		data += '&sizes=' + sizes;

		if(product_id && product_id != 0) {
			$.ajax({
				url: wc_additional_variation_images_local.rest_api_url,
				type: 'GET',
				data: data,
				success: function(data) {
					if(data.status == 'success') {
						//make a trigger
						$( 'body' ).trigger( 'vibez_variation_gallery_data', [ data.images, data.defaults, data.position ] );
					}
				}
			});
		}

	});


	/*Handle images in archive*/
	// $('html').off('change', '.product-item select.color-selection');
	// $('.color-variable-item').on('click', function () {
	// 	var self = $(this);
	// 	var selectedColor = $(this).data('value');
	// 	let product_id = $(this).closest('.product-col').find('.variations_form').data('product_id');
	// 	let data = 'action=' + 'vibez_variation_gallery_get_images';
	// 	data += '&product_id=' + product_id;
	// 	data += '&attribute_pa_size' + '=' + '';
	// 	data += '&quantity' + '=' + '1';
	// 	data += '&variation_id' + '=' + '';
	// 	data += '&sizes' + '=' + 'full';
	// 	data += '&attribute_pa_color' + '=' + selectedColor;

	// 	if(product_id && product_id != 0) {
	// 		// TODO: add a loader
	// 		// TODO: save already loaded images in local storage
	// 		$.ajax({
	// 			url: wc_additional_variation_images_local.ajaxurl,
	// 			type: 'POST',
	// 			data: data,
	// 			success: function(data) {
	// 				if(data.status == 'success') {
	// 					//get the first image
	// 					var images = data.images;
	// 					// convert images to array with only values
	// 					images = Object.values(images);
	// 					// get the first image
	// 					var img = images[0].full;
	// 					//find img in image_holder
	// 					var img_in_image_holder = self.closest('.product-col').find('.normal-image').find('img');

	// 					if(img_in_image_holder.length > 0) {
	// 						img_in_image_holder.attr('src', img);
	// 						img_in_image_holder.attr('srcset', img);
	// 					}
	// 				}
	// 			}
	// 		});
	// 	}
	// });

// end document ready
});
