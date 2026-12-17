(function ($) {

    jQuery('input#register_phone').attr('type', 'tel');

    jQuery(window).on('load resize', function() {
       if(is_mobile()) {
           jQuery('body').addClass('is-mobile-mode');
       } else {
           jQuery('body').removeClass('is-mobile-mode');
       }

        jQuery('li.menu-item-has-children:not(.mega-menu)').each(function() {
            var bodyOffset = jQuery(this).offset();
            var bodyOffsetLeft = bodyOffset.left;
            var roundOfVal = Math.round(bodyOffsetLeft);
            var selfChildW = jQuery(this).find('.submenu-holder').outerWidth();

            if(roundOfVal < selfChildW) {
                var halfVal = parseInt(selfChildW) - parseInt(bodyOffsetLeft);
                jQuery(this).find('.submenu-holder').css('right', '-' + halfVal + 'px');
            } else {
                jQuery(this).find('.submenu-holder').css('right', '');
            }
        });
    });

    //init flickity in sub category slider
    ResponsiveHelper.addRange({
        '..767': {
            on: function() {

                //sub category slider for mobile
                var subCatSlider = jQuery('.sub-cat-holder-inn:not(.fickity-enabled)');
                var subCatCount = jQuery('.sub-cat-holder .sub-cat-item').length;
                var disableOption = function() {
                    if(subCatCount > 3) {
                        return true;
                    } else {
                        return false;
                    }
                }

                subCatSlider.flickity({
                    rightToLeft: true,
                    imagesLoaded: true,
                    cellAlign: 'left',
                    pageDots: false,
                    wrapAround: true,
                    selectedAttraction: 0.2,
                    friction: 1.2,
                    prevNextButtons: disableOption(),
                    draggable: disableOption()
                });
            },
            off: function() {
                jQuery('.sub-cat-holder-inn').flickity('destroy');
            }
        }
    });

    if (document.body.classList.contains('page-template-page-course-php')) {
        document.addEventListener('DOMContentLoaded', function() {
            // Get the current page URL
            var pageUrl = window.location.href;

            // Contact form 7 - Set the values of the hidden fields
            document.getElementById('pagelink').value = pageUrl;
            document.getElementById('pagename').value = matat_child_obj.pageTitle;
        });
    }

    $(document).on("change", '.header-mini-cart .cart_qty', function (e) {
        window.mini_cart_scroll_pos = jQuery('.header-mini-cart .mini-cart-body').scrollTop();
    });

    jQuery(document).on( 'wc_fragments_refreshed', function(){
        let scrollPos = (window.mini_cart_scroll_pos) ? window.mini_cart_scroll_pos : 0;
        jQuery('.header-mini-cart .mini-cart-body').scrollTop(scrollPos);
    })

    function checkScreenSize() {
        var screenWidth = $(window).width();

        if (screenWidth < 767) {
            $('.course-includes-content .list-check li:gt(10)').hide();
        } else {
            $('.course-includes-content .list-check li').show();
        }
    }

    $('.course-includes-content .show-more').click(function() {
        $('.course-includes-content .list-check li:gt(10)').toggle();
        $(this).toggleClass('active').text(function(i, text) {
            return text === "הראי פחות" ? "הצג עוד" : "הראי פחות";

        });
    });

    // Run the function on page load
    checkScreenSize();

    // Run the function on window resize
    $(window).resize(checkScreenSize);

    function scrollTop() {
        $("html, body").animate({scrollTop: 0}, 500);
    }


    $(document).ready(function () {

        jQuery( document.body ).on( 'click','a.fls-product-link', function(e) {
            e.preventDefault();
           console.log('test');
        });

        $('#btn-course-registration').on('click', function() {
            $('html, body').animate({
                scrollTop: $('.course-registration-form').offset().top
            }, 1000); // Duration of the animation in milliseconds
        });

           /**
         * Correction Product Add to cart
         */
           $(document).on( 'click', '.correction_add_to_cart', function(e){
            e.preventDefault();

            $('.error_msg').empty();

            device_name         = $('#device_name').val();
            fault_desc          = $('#fault_desc').val();
            correction_order_no = $('#correction_order_no').val();
            repair_checkbox     = ( $('#repair_checkbox').is(":checked") ) ? true : false;

            if( !device_name ){
                $('.error_msg').html('אנא בחר מוצר.');
                return false;
            }

            if( !$.trim(fault_desc) ){
                $('.error_msg').html('בבקשה, הוסף תיאור תקלה.');
                return false;
            }

            if( !correction_order_no ){
                $('.error_msg').html('אנא הוסף מזהה הזמנה לתיקון.');
                return false;
            }

            if(!$.isNumeric( correction_order_no )){
                $('.error_msg').html('נא הוסף מזהה הזמנה חוקי כדי לתקן.');
            }

            form_data = new FormData();

            if( $('.invoice_file').get(0).files.length > 0 ){
                file_data = $('.invoice_file').prop('files')[0];
                form_data.append('file', file_data);
            }

            form_data.append('action', 'matat_correction_add_to_cart');
            form_data.append('device_name', device_name);
            form_data.append('fault_desc', fault_desc);
            form_data.append('correction_order_no', correction_order_no);
            form_data.append('repair_checkbox', repair_checkbox);

            $.ajax({
                url: matat_obj.ajaxurl,
                type: 'POST',
                contentType: false,
                processData: false,
                data: form_data,
                dataType: 'json',
                success: function (response) {
                    if( response.status == 'success' ){
                        //success
                        //console.log(response.data);
                        window.location = matat_child_obj.checkout_url;
                        return;
                    }else{
                        console.log(response.error);
                        $('.error_msg').html(response.error);
                    }
                }
            });
        });


        // $(window).scroll(function () {
        //     if (!jQuery('.catalogue-masonry').hasClass('loading')) {

        //         var loadMore = $('#loadMore');
        //         if (loadMore.offset() != undefined) {
        //             var btn = loadMore.offset().top;
        //             var winOffset = $(window).scrollTop();
        //             var winHeight = $(window).height();
        //             var offset = btn - winHeight;


        //             if (winOffset > offset) {
        //                 jQuery('.catalogue-masonry').addClass('loading');
        //                 var grid1 = jQuery('.catalogue-masonry').isotope({
        //                     itemSelector: '.catalogue-item',
        //                     percentPosition: true,
        //                     isOriginLeft: false,
        //                     masonry: {
        //                         columnWidth: '.grid-sizer'
        //                     }
        //                 });

        //                 $.ajax({
        //                     type: 'POST',
        //                     url: matat_obj.ajaxurl,
        //                     data: {
        //                         'action': 'matat_catalog_load_more',
        //                         posttId: loadMore.data('id'),
        //                         stop: loadMore.data('stop'),
        //                         loop: $('.catalogue-item').length,
        //                         security: matat_obj.ajax_nonce
        //                     },
        //                     success: function (response) {

        //                         let obj = $.parseJSON(response);

        //                         if (!obj.more) {
        //                             $('.catalogue-masonry').removeClass('loading');
        //                             $('#loadMore').remove();
        //                         }

        //                         var $newElems = $(obj.content);
        //                         $newElems.imagesLoaded(function () {
        //                             $newElems.fadeIn();
        //                             grid1.append($newElems).isotope('appended', $newElems);
        //                             setTimeout(function () {
        //                                 $('.catalogue-masonry').removeClass('loading');
        //                             }, 100);
        //                         });
        //                     }
        //                 });

        //             }
        //         }

        //     }
        // });

        $('form#reg_pro').on('keyup change', 'input,textarea', function ({target}) {
            if (target.name) {
                $(`.${target.name}-change`).text(target.value);
            }
        }).on('change', '#professionalExp', function ({target}) {
            $('.profession').text(target.value);
        });

        $.ajax({
            type: "GET",
            url: "https://data.gov.il/dataset/3fc54b81-25b3-4ac7-87db-248c3e1602de/resource/a68209f0-8b97-47b1-a242-690fba685c48/download/yeshuvim_20190401.xml",
            cache: true,
            dataType: "xml",
            success: function (xml) {
                let citys = [];
                $(xml).find('ROW').each(function () {
                    $(this).find("שם_ישוב").each(function () {
                        citys.push($(this).text().trim());
                    });
                });
                $("#businessCity").autocomplete({
                    source: citys
                });
            }
        });

        (function () {

            //START images uploade
            var files = [];
            var removedFiles = 0;
            var thumb = $('.dz-preview').clone().show(), gallery = $('.preview-image-list');
            var uploaded = false;

            var uploaded_images = $('#num_of_imgs').val() ? $('#num_of_imgs').val() : 0;


            //once refered,  files are not lost after rechossing files..
            $('#file').change(function (v) {
                $('#loader').removeClass('hidden');
                $.each(v.target.files, function (n, i) {
                    var reader = new FileReader(); //need to create new ones...they get busy..
                    reader.readAsDataURL(i);
                    reader.onload = (function (i) {
                        return function (x) {
                            if ((parseInt(uploaded_images) + files.length - removedFiles) < 4) {
                                files.push(i);
                                updateList(files.length - 1, x.target.result);
                            }
                        }
                    })(i);
                });
                $('#loader').addClass('hidden');

            });

            // update gallery images
            function updateList(n, result) {
                var e = thumb.clone();
                e.find('img').prop('src', result).click(function (e) {
                    $('#comp-img').prop('src', e.target.src);
                    $('.main-img').addClass('hidden');
                    $(e.target).next().removeClass('hidden');
                    $('#set-main-img').val(files[n].name);
                });
                e.find('.dz-remove').click(function () {
                    files[$(this).data('n')] = null;
                    $(this).parent().remove();
                    removedFiles++;

                }).data('n', n);

                if (!uploaded) {
                    e.find('.main-img').removeClass('hidden');
                    $('#comp-img').prop('src', result);
                    $('#set-main-img').val(files[n].name);
                    uploaded = true;
                }
                gallery.append(e);
            }

            //Get clean Array full of files.: no removed files..nullss...
            // function getClean() {
            //     var arr = [];
            //     $.each(files, function (n, i) {
            //         if (i !== null) arr.push(i.file);
            //     });
            //     return arr;
            // }

            //End images uploade


            $('form#reg_pro').submit(function (e) {
                e.preventDefault();
                $('#loader').removeClass('hidden');

                if ($(this).valid()) {
                    var formData = new FormData(this);
                    formData.append('action', 'matat_professional_registration');
                    formData.append('security', matat_obj.ajax_nonce);
                    $.each(files, function (i, file) {
                        if (files[i]) {
                            formData.append("imageup[]", files[i]);
                        }
                    });
                    $.ajax({
                        type: 'POST',
                        url: matat_obj.ajaxurl,
                        async: false,
                        cache: false,
                        contentType: false,
                        enctype: 'multipart/form-data',
                        processData: false,
                        data: formData,
                        success: function (response) {
                            if (response.status == 'success') {
                                $('body').addClass('signup_popup_active');
                                $('#loader').addClass('hidden');
                            } else {
                                //todo
                            }
                        }
                    });
                } else {
                    $('#loader').addClass('hidden');
                }
            }).validate({
                ignore: "not:hidden",
                rules: {}
            });


            $(document).on('click', '.edit-image', function (e) {
                $('#img-main').prop('src', e.target.src);
                $('.selected-img').addClass('hidden');
                $(e.target).next().removeClass('hidden');
                $('.del-image').removeClass('hidden');
                $(e.target).parent('figure').next().addClass('hidden');
                $('#selected-main-img').val(e.target.src);
                initBgImage();
            }).on('click', '.del-image', function (e) {
                $('#loader').removeClass('hidden');
                $.ajax({
                    type: 'POST',
                    url: matat_obj.ajaxurl,
                    async: false,
                    cache: false,
                    data: {
                        action: 'matat_professional_update_delete_image',
                        security: matat_obj.ajax_nonce,
                        imgKey: $(e.target).data('imgkey'),
                        'main_img': $('#selected-main-img').val(),
                        img: $(e.target).data('img')
                    },
                    success: function () {
                        location.reload();
                    }
                });
            }).on('click', '.refresh_update', function () {
                location.reload();
            });

            $('form#update_pro').submit(function (e) {
                e.preventDefault();
                $('#loader').removeClass('hidden');

                if ($(this).valid()) {
                    var formData = new FormData(this);
                    formData.append('action', 'matat_professional_update');
                    formData.append('security', matat_obj.ajax_nonce);

                    $.each(files, function (i, file) {
                        if (files[i]) {
                            formData.append("imageup[]", files[i]);
                        }
                    });

                    console.log(formData);

                    $.ajax({
                        type: 'POST',
                        url: matat_obj.ajaxurl,
                        async: false,
                        cache: false,
                        contentType: false,
                        enctype: 'multipart/form-data',
                        processData: false,
                        data: formData,
                        success: function (response) {
                            if (response.status == 'success') {
                                $('#loader').addClass('hidden');
                                $('body').addClass('signup_popup_active');
                            } else {
                                //todo
                            }
                        }
                    });
                } else {
                    $('#loader').addClass('hidden');
                }
            }).validate({
                ignore: "not:hidden",
                rules: {}
            });


        })();

    });


    $('.worker-map-row .show-num').on('click', function ({target}) {
        $(target).addClass('hidden').next('.tel-no').removeClass('hidden');
        // $.ajax({
        //     type: 'POST',
        //     url: matat_obj.ajaxurl,
        //     data: {
        //         'action': 'matat_get_number_click',
        //         data: {id: jQuery(target).data('id')},
        //         security: matat_obj.ajax_nonce
        //     },
        // });
    });

})
(jQuery);

jQuery(document).on( 'update_checkout updated_checkout wc_fragments_refreshed wc_fragment_refresh wc_fragments_loaded', function(){
    initCustomForms();

    // if (jQuery('.mini-cart-upsell').length && jQuery('.mini-cart-upsell').hasClass('active')) {
    //     jQuery('.mini-cart-body').addClass('has_upsell');
    // } else {
    //     jQuery('.mini-cart-body').removeClass('has_upsell');
    // }

    setTimeout(()=> {
        if(jQuery('h1 .counter').length) {
            jQuery('h1 .counter').text(jQuery('#header .counter').text());
        }
    }, 10)

    var rtlDir = function() {
        if(jQuery('body').hasClass('rtl')) {
            return true;
        } else {
            return false;
        }
    };

    if (jQuery(window).width() > 768) {
        jQuery('.minicart-upsell-slider.slick-initialized').slick('unslick');

        // jQuery('.minicart-upsell-slider:not(.slick-initialized)').slick('unslick');

        jQuery('.shipping-method-holder .minicart-upsell-slider:not(.slick-initialized)').slick({
            rtl: rtlDir(),
            slidesToScroll: 1,
            slidesToShow: 2,
            rows: 0,
            dots: false,
            prevArrow: '<button type="button" class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
            nextArrow: '<button type="button" class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
            speed: 700,
            responsive: [{
                breakpoint: 767,
                settings: 'unslick'
            }]
        });
        jQuery('.header-mini-cart .minicart-upsell-slider:not(.slick-initialized)').slick({
            rtl: rtlDir(),
            slidesToScroll: 1,
            slidesToShow: 3,
            rows: 0,
            dots: false,
            prevArrow: '<button type="button" class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
            nextArrow: '<button type="button" class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
            speed: 700,
            responsive: [{
                breakpoint: 767,
                settings: 'unslick'
            }]
        });
    }
});
jQuery(function() {
    window.initMobileNav = function() {
        return false;
    }
    window.initSlickCarousel = function() {
        return false;
    }
    window.initOpenClose = function() {
        return false;
    }
    window.initAccordion = function() {
        return false;
    }
    initMobileNav();
    initSlickCarousel();
    initOpenClose();
})

jQuery(window).on('load', function () {
	initMaps();
});

//custom map marker and popup
function initMaps() {
	if (jQuery('#customMap').length) {
		var centerLat = jQuery('#mapDataList').data('center-lat');
		var centerLng = jQuery('#mapDataList').data('center-lng');
		var currWindow = false;
		var map = new google.maps.Map(document.getElementById('customMap'), {
			zoom: 9,
			center: new google.maps.LatLng(centerLat, centerLng),
			mapTypeId: google.maps.MapTypeId.ROADMAP,
			mapTypeControl: false,
			scaleControl: false,
			scrollwheel: false,
			streetViewControl: false,
			rotateControl: false,
			fullscreenControl: false,
			styles: [{
				"featureType": "administrative.country",
				"elementType": "geometry",
				"stylers": [{"visibility": "simplified"}, {"hue": "#ff0000"}]
			}]
		});
		var infoWindows = [];
		var markers = [];
		var markerList = [];


		jQuery('#mapDataList li').each(function (index, el) {
			var markerData = jQuery(this);
			if (markerData.attr('id') != undefined) {
				var markerId = markerData.attr('id');
				var markerLat = markerData.data('marker-lat');
				var markerLng = markerData.data('marker-lng');
				var markerIcon = markerData.data('marker-icon');
				var markerImage = markerData.data('marker-image');
				var markerName = markerData.data('marker-name');
				var markerDesc = markerData.data('marker-desc');
				var markerAddress = markerData.data('marker-address');
				var markerSpecialization = markerData.data('marker-specialization');
				var markerPhone = markerData.data('marker-phone');
				var markerUrl = markerData.data('marker-url');
				var city = markerData.data('marker-city');
				var post = markerData.data('marker-post');

				var markerCustomPos = new google.maps.LatLng(markerLat, markerLng);

				var marker = new google.maps.Marker({
					position: markerCustomPos,
					id: markerData.attr('id'),
					map: map,
					icon: markerIcon
				});


				var boxText = '<div class="map-popup">';
				boxText += '<div class="intro-row">';
				boxText += '<div class="map-image">';
				boxText += '<img src="' + markerImage + '" alt="image">';
				boxText += '</div>';
				boxText += '<strong class="map-name">' + markerName + '</strong>';
				boxText += '</div>';
				boxText += '<div class="map-desc-text">' + markerDesc + '</div>';
				boxText += '<ul class="map-desc-list">';
				boxText += '<li>';
				boxText += '<span class="contact-title">כתובת:</span> ' + markerAddress;
				boxText += '</li>';
				boxText += '<li>';
				boxText += '<span class="contact-title">התמחות:</span> ' + markerSpecialization;
				boxText += '</li>';
				boxText += '<li class="phone-no">';
				boxText += '<span class="contact-title">טלפון:</span> <a href="#" class="show-num" data-id="' + post + '">הצג מספר</a><a href="tel:' + markerPhone + '" class="tel-no">' + markerPhone + '</a>';
				boxText += '</li>';
				boxText += '</ul>';
				boxText += '<a href="' + markerUrl + '" class="btn-more-info">למידע נוסף</a>';
				boxText += '</div>';

				var myOptions = {
					id: markerId,
					content: boxText,
					disableAutoPan: false,
					alignBottom: true,
					pixelOffset: new google.maps.Size(-133, 250),
					boxClass: 'infoBox ' + markerId,
					closeBoxMargin: 0,
					boxStyle: {
						width: '265px'
					},
					closeBoxURL: 'https://www.beautics-shop.co.il/wp-content/themes/matat-child/assets/images/map-close.svg'
				};

				var infowindow = new InfoBox(myOptions);
				infoWindows.push(infowindow);
				markers.push(marker);

				markerList.push({
					marker,
					city,
					markerSpecialization
				});


				google.maps.event.addListener(marker, 'click', function () {
					if (currWindow) {
						currWindow.close();
					}
					currWindow = infowindow;
					infowindow.open(map, marker);
				});

				google.maps.event.addListener(map, 'click', function () {
					infowindow.close()
					return false;
				});

				infowindow.addListener("domready", function () {
					jQuery(".map-desc-list .show-num").on("click", function (e) {
						e.preventDefault();
						jQuery(this).closest('li').addClass('phone-active');
						jQuery.ajax({
							 type: 'POST',
							 url: matat_obj.ajaxurl,
							 data: {
								 'action': 'matat_get_number_click',
								 data: {id: jQuery(e.target).data('id')},
								 security: matat_obj.ajax_nonce
							 },
						 });
					});
				});

				jQuery(this).on('click', function (event) {
					event.preventDefault();
					var curMarker = null;
					var curInfoWindow = null;

					jQuery.each(markers, function () {
						if (markerData.attr('id') === this.id) {
							curMarker = this;
						}
					});

					jQuery.each(infoWindows, function () {
						if (this.boxClass_.indexOf(markerData.attr('id')) >= 0) {
							curInfoWindow = this;
						}
					});
					closeAllInfoWindows(infoWindows);
					showPopupEvent(infowindow, map, curMarker);
				});
			}
		});

		const show_per_page = Infinity;
		var geocoder = new google.maps.Geocoder();
		var mapInput = document.getElementById('searchLocality');
		new google.maps.places.Autocomplete(mapInput);
		jQuery(mapInput).add('#searchSpecialty').on('change', function () {
			let currentSpecialization = document.getElementById('searchSpecialty').value;
			geocoder.geocode({'address': mapInput.value}, function (results, status) {
				let count = 0;
				if (status === 'OK') {
					map.setCenter(results[0].geometry.location);
					map.setZoom(14);
					let currentCity = mapInput.value.split(",")[0];
							console.log(currentSpecialization);
					for (mark of markerList) {

						if (count < show_per_page && currentCity == mark.city) {

							console.log('1 ');
							//jQuery(`#${mark.marker.id}`).removeClass('hidden');
							if ( currentSpecialization == "הכל") {
								jQuery(`#${mark.marker.id}`).removeClass('hidden');
								mark.marker.setVisible(true);
								count++;
							} else if ( mark.markerSpecialization == currentSpecialization) {
								console.log('2 ');
								jQuery(`#${mark.marker.id}`).removeClass('hidden');
								mark.marker.setVisible(true);
								count++;
							} else {
								console.log('3 ');
								jQuery(`#${mark.marker.id}`).addClass('hidden');
								mark.marker.setVisible(false);
							}
							//count++;
						} else {
							console.log('4 ');
							jQuery(`#${mark.marker.id}`).addClass('hidden');
						}
					}
				} else {
					for (mark of markerList) {
						if (count < show_per_page) {
							// jQuery(`#${mark.marker.id}`).removeClass('hidden');
							// count++;


							if ( currentSpecialization == "הכל") {
								console.log('5 ');
								jQuery(`#${mark.marker.id}`).removeClass('hidden');
								mark.marker.setVisible(true);
								count++;
							} else if ( mark.markerSpecialization == currentSpecialization) {
								console.log('6');
								jQuery(`#${mark.marker.id}`).removeClass('hidden');
								mark.marker.setVisible(true);
								count++;
							} else {
								console.log('7 ');
								jQuery(`#${mark.marker.id}`).addClass('hidden');
								mark.marker.setVisible(false);
							}
						} else {
							console.log('8 ');
							jQuery(`#${mark.marker.id}`).addClass('hidden');
						}
					}
				}
			});
		});

		// jQuery('#searchSpecialty').on('change', function ({target}) {
		// 	let currentSpecialization = target.value;
		// 	let count = 0;
		// 	for (mark of markerList) {
		//
		// 		if (count < show_per_page && currentSpecialization == "הכל") {
		// 			jQuery(`#${mark.marker.id}`).removeClass('hidden');
		// 			mark.marker.setVisible(true);
		// 			count++;
		// 		} else if (count < show_per_page && mark.markerSpecialization == currentSpecialization) {
		// 			jQuery(`#${mark.marker.id}`).removeClass('hidden');
		// 			mark.marker.setVisible(true);
		// 			count++;
		// 		} else {
		// 			jQuery(`#${mark.marker.id}`).addClass('hidden');
		// 			mark.marker.setVisible(false);
		// 		}
		// 	}
		// });

		function closeAllInfoWindows(infoWindows) {
			for (var i = 0; i < infoWindows.length; i++) {
				infoWindows[i].close();
			}
		}

		function showPopupEvent(infowindow, map, curMarker) {
			infowindow.open(map, curMarker);
		}
	}
}
(function( $ ) {

    /**
     * initMap
     *
     * Renders a Google Map onto the selected jQuery element
     *
     * @date    22/10/19
     * @since   5.8.6
     *
     * @param   jQuery $el The jQuery element.
     * @return  object The map instance.
     */
    function initMap( $el ) {

        // Find marker elements within map.
        var $markers = $el.find('.marker');

        // Create gerenic map.
        var mapArgs = {
            zoom        : $el.data('zoom') || 16,
            mapTypeControl: false,
              scaleControl: false,
              scrollwheel: false,
              streetViewControl: false,
              rotateControl: false,
              fullscreenControl: false,
            mapTypeId   : google.maps.MapTypeId.ROADMAP
        };
        var map = new google.maps.Map( $el[0], mapArgs );

        // Add markers.
        map.markers = [];
        $markers.each(function(){
            initMarker( $(this), map );
        });

        // Center map based on markers.
        centerMap( map );

        // Return map instance.
        return map;
    }

    /**
     * initMarker
     *
     * Creates a marker for the given jQuery element and map.
     *
     * @date    22/10/19
     * @since   5.8.6
     *
     * @param   jQuery $el The jQuery element.
     * @param   object The map instance.
     * @return  object The marker instance.
     */
    function initMarker( $marker, map ) {

        // Get position from marker.
        var lat = $marker.data('lat');
        var lng = $marker.data('lng');
        var latLng = {
            lat: parseFloat( lat ),
            lng: parseFloat( lng )
        };

        // Create marker instance.
        var marker = new google.maps.Marker({
            position : latLng,
            map: map
        });

        // Append to reference for later use.
        map.markers.push( marker );

        // If marker contains HTML, add it to an infoWindow.
        if( $marker.html() ){

            // Create info window.
            var infowindow = new google.maps.InfoWindow({
                content: $marker.html()
            });

            // Show info window when marker is clicked.
            google.maps.event.addListener(marker, 'click', function() {
                infowindow.open( map, marker );
            });
        }
    }
    /**
     * centerMap
     *
     * Centers the map showing all markers in view.
     *
     * @date    22/10/19
     * @since   5.8.6
     *
     * @param   object The map instance.
     * @return  void
     */
    function centerMap( map ) {

        // Create map boundaries from all map markers.
        var bounds = new google.maps.LatLngBounds();
        map.markers.forEach(function( marker ){
            bounds.extend({
                lat: marker.position.lat(),
                lng: marker.position.lng()
            });
        });

        // Case: Single marker.
        if( map.markers.length == 1 ){
            map.setCenter( bounds.getCenter() );

        // Case: Multiple markers.
        } else{
            map.fitBounds( bounds );
        }
    }

    // Render maps on page load.
    $(document).ready(function(){
        $('[data-googlemap="true"]').each(function(){
            var map = initMap( $(this) );
        });
    });

    })(jQuery);


// mobile menu init
function initMobileNav() {
    jQuery('body').mobileNav({
        menuActiveClass: 'header_contact_active',
        menuOpener: '.contact_menu_opener',
        hideOnClickOutside: true,
        menuDrop: '.header_contact_menu'
    });
    jQuery('body').mobileNav({
        menuActiveClass: 'sidebar_filter_active',
        menuOpener: '.filter_control',
        hideOnClickOutside: true,
        menuDrop: '.shop-sidebar-filter'
    });
    jQuery('body').mobileNav({
        menuActiveClass: 'header_contact_active',
        menuOpener: '.header-contact-opener',
        hideOnClickOutside: true,
        menuDrop: '.header-contact'
    });
    jQuery('body').mobileNav({
        menuActiveClass: 'shop_popup_active',
        menuOpener: '.shop_popup_control',
        hideOnClickOutside: true,
        menuDrop: '.shop-popup .popup-content'
    });

    jQuery('html').on('click', '.mini_cart_control', function(event) {
        event.preventDefault();
        jQuery(document).trigger('add_body_padding');
        jQuery('body').toggleClass('mini_cart_active');

        if(jQuery('body').hasClass('mini_cart_active')) {
            lockBody();
        } else {
            unlockBody();
        }
    });

    jQuery('html').on('click', '.header_search_control', function(event) {
        event.preventDefault();
        jQuery('body').toggleClass('header_search_active');

        if(jQuery('body').hasClass('header_search_active')) {
            lockBody();
        } else {
            unlockBody();
        }
    });

    jQuery('html').on('click', '.search_drop_control', function(event) {
        event.preventDefault();
        jQuery('.header-search-drop').toggleClass('search_drop_active');
        jQuery('body').toggleClass('search_four_drop');
    });

    jQuery(document).on('vibes_wishlist_add matat_wishlist_add', function(event) {
        jQuery(document).trigger('add_body_padding');
        jQuery('body').toggleClass('wishlist_active');
    });

    jQuery('html').on('click', '.wishlist_control', function(event) {
        event.preventDefault();
        jQuery(document).trigger('add_body_padding');
        jQuery('body').toggleClass('wishlist_active');

        if(jQuery('body').hasClass('wishlist_active')) {
            lockBody();
        } else {
            unlockBody();
        }
    });
    jQuery('html').on('click', '.club_popup_control', function(event) {
        event.preventDefault();
        jQuery('body').toggleClass('join_popup_active');
    });

    jQuery('html').on('click', '.js_cart_opener', function(event) {
        event.preventDefault();
        jQuery('body').toggleClass('drop_cart_active');
    });

    jQuery('html').on('click touchstart pointerdown MSPointerDown', function(event) {
        var target = jQuery(event.target);
        if(!target.closest('.mini_cart_control').length && !target.closest('.header-mini-cart').length) {
            if(document.body.classList.contains('body-locked') && document.body.classList.contains('mini_cart_active')) {
                unlockBody();
            }

            jQuery('body').removeClass('mini_cart_active');
        }
        if(!target.closest('.wishlist_control').length && !target.closest('.header-wishlist-box').length) {
            if(document.body.classList.contains('body-locked') && document.body.classList.contains('wishlist_active')) {
                unlockBody();
            }
            jQuery('body').removeClass('wishlist_active');
        }
        if(!target.closest('.header_search_control').length && !target.closest('.header-search .search-suggest-wrap-main').length && !target.closest('.wishlist_control.wishlist-close').length) {
            if(document.body.classList.contains('body-locked') && document.body.classList.contains('header_search_active')) {
                unlockBody();
            }
            jQuery('body').removeClass('header_search_active');
        }
        if(!target.closest('.search_drop_control').length && !target.closest('.header-search').length && !target.closest('.wishlist_control.wishlist-close').length && !target.closest('.header-search-drop').length) {
            jQuery('.header-search-drop').removeClass('search_drop_active');
            jQuery('body').removeClass('search_four_drop');
        }

        if(!target.closest('.mini_cart_control').length && !target.closest('.header-mini-cart').length && !target.closest('.wishlist_control').length && !target.closest('.header-wishlist-box').length) {
            jQuery('body').css('padding-right', '0');
            if(document.body.classList.contains('body-locked') && document.body.classList.contains('wishlist_active')) {
                unlockBody();
            }
            jQuery('body').removeClass('wishlist_active');
        }
        if(!target.closest('.club_popup_control').length && !target.closest('.member-popup-wrapper').length && !target.closest('.jcf-select-drop').length) {
            jQuery('body').removeClass('join_popup_active');
        }
        if(!target.closest('.nav_control').length && !target.closest('#primary-nav').length && !target.closest('.mobile-menu-wrapper').length) {
            if(document.body.classList.contains('body-locked') && document.body.classList.contains('nav-active')) {
                unlockBody();
            }
            jQuery('body').removeClass('nav-active');
        }
        if(!target.closest('.js_cart_opener').length && !target.closest('.mb_cart_drop').length) {
            jQuery('body').removeClass('drop_cart_active');
        }
    });
    function dynamicOffsetTop() {
        if(is_mobile()) {
            jQuery('#header').each(function() {
                var $box = jQuery(this);
                var stickyInstance = $box.data('StickyScrollBlock');
                if ($box.css("position") !== "fixed") {
                    var windowScrollTop = jQuery(window).scrollTop();
                    var totalOffset = $box.offset().top + $box.find('.header-holder').outerHeight();
                    var cssTop = totalOffset - windowScrollTop;
                    if(jQuery('#header .header-offer-bar').length) {
                        cssTop += jQuery('#header .header-offer-bar').outerHeight();
                    }
                    jQuery('.header-layout-default .header-search, #primary-nav, .header-wishlist-box, .header-layout-three #header .header-search, .header-layout-two .header-search, .header-layout-four .header-search-drop, .header-layout-five .header-search-drop').css('top', cssTop+'px');
                } else {
                    var cssTop = $box.find('.header-holder').outerHeight();
                    if(jQuery('#header .header-offer-bar').length) {
                        cssTop += jQuery('#header .header-offer-bar').outerHeight();
                    }
                    jQuery('.header-layout-default .header-search, #primary-nav, .header-wishlist-box, .header-layout-three #header .header-search, .header-layout-two .header-search, .header-layout-four .header-search-drop, .header-layout-five .header-search-drop').css('top', cssTop+'px');
                }
            });
        } else {
            jQuery('#primary-nav, .header-layout-three #header .header-search, .header-layout-two .header-search').css('top', '');

            jQuery('#header').each(function() {
                var $box = jQuery(this);
                var stickyInstance = $box.data('StickyScrollBlock');
                if ($box.css("position") !== "fixed") {
                    var windowScrollTop = jQuery(window).scrollTop();
                    var totalOffset = $box.offset().top + $box.find('.header-holder').outerHeight();
                    var cssTop = totalOffset - windowScrollTop;
                    if(jQuery('#header .header-offer-bar').length) {
                        cssTop += jQuery('#header .header-offer-bar').outerHeight();
                    }
                    jQuery('.header-wishlist-box').css('top', cssTop+'px');
                } else {
                    var cssTop = $box.find('.header-holder').outerHeight();
                    if(jQuery('#header .header-offer-bar').length) {
                        cssTop += jQuery('#header .header-offer-bar').outerHeight();
                    }
                    jQuery('.header-wishlist-box').css('top', cssTop+'px');
                }
            });
        }
    }

    // screen.orientation.addEventListener('change', function(e) {
    //   dynamicOffsetTop();
    // });

    jQuery(window).on('load scroll resize', function(event) {
        dynamicOffsetTop();
    });

    jQuery(document).on('vibes_wishlist_refresh matat_wishlist_refresh', function(event) {
        dynamicOffsetTop();
    });
}

// slick init
function initSlickCarousel() {
    var rtlDir = function() {
        if(jQuery('body').hasClass('rtl')) {
            return true;
        } else {
            return false;
        }
    };

    jQuery('[data-matat-slick]').each(function(index, el) {
        let __this = jQuery(this);
        let slick_option = __this.data('matat-slick');
        __this.slick(slick_option);
    });

    jQuery(".offer-slider.slider").slick({
        rtl: rtlDir(),
        dots: false,
        rows: 0,
        autoplay: true,
        infinite: true,
        slidesToShow: 1,
        slideswToScroll: 1,
        arrows: true,
        speed: 2000,
        autoplaySpeed: 3000,
        prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
        nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
    });

    jQuery('.hero-banner-slider').slick({
        rtl: rtlDir(),
        slidesToScroll: 1,
        rows: 0,
        prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
        nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
        useTransform: false,
        speed: 700,
        autoplay: true,
        autoplaySpeed: 7000,
        arrows: false,
        dots: true,
        responsive: [
            {
                breakpoint: 768,
                settings: {
                    speed: 100
                }
            }
        ]
    });

    jQuery('#primary-nav .mega-menu-two .menu-banner-row').slick({
        rtl: rtlDir(),
        slidesToScroll: 1,
        rows: 0,
        slidesToShow: 1,
        arrows: false,
        dots: true,
        autoplay: true
    });

    jQuery('.matat-instagram-row').each(function(index, el) {
        let $carousel = jQuery(this);
        let cellsWidth = 0;
        $carousel.find('.insta-col').each( function( i, cell ) {
            cellsWidth += jQuery( cell ).outerWidth();
        });
        let autoPlay = false;
        let prevNextButtons = false;
        let freeScroll = false;
        let wrapAround = false;
        let contain = true;
        if ( cellsWidth > $carousel.innerWidth() ) {
            autoPlay = true;
            prevNextButtons = true;
            freeScroll = true;
            wrapAround = true;
            contain = false;
        }
        $carousel.flickity({
            watchCSS: true,
            rightToLeft: true,
            freeScroll: freeScroll,
            wrapAround: wrapAround,
            contain: contain,
            autoPlay: autoPlay,
            prevNextButtons: prevNextButtons,
            pageDots: false,
            selectedAttraction: 0.01,
            friction: 0.25
        });
    });

    jQuery('.story-circles-row.has_slider').slick({
        rtl: rtlDir(),
        slidesToScroll: 1,
        rows: 0,
        prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
        nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
        useTransform: false,
        slidesToShow: 9,
        speed: 700,
        autoplaySpeed: 3000,
        responsive: [
            {
                breakpoint: 1440,
                settings: {
                    slidesToShow: 7,
                }
            },
            {
                breakpoint: 1300,
                settings: {
                    slidesToShow: 6,
                }
            },
            {
                breakpoint: 1200,
                settings: {
                    slidesToShow: 5,
                }
            },
            {
                breakpoint: 992,
                settings: {
                    slidesToShow: 4,
                }
            },
            {
                breakpoint: 767,
                settings: 'unslick'
            }
        ]
    });

    jQuery('.home-layout-five.has_slider').slick({
        rtl: rtlDir(),
        slidesToScroll: 1,
        rows: 0,
        prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
        nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
        slidesToShow: 2,
        speed: 700,
        responsive: [
            {
                breakpoint: 767,
                settings: 'unslick'
            }
        ]
    });

    jQuery('.home-layout-three.has_slider').slick({
        rtl: rtlDir(),
        slidesToScroll: 1,
        rows: 0,
        prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
        nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
        useTransform: false,
        slidesToShow: 3,
        speed: 700,
        responsive: [
            {
                breakpoint: 992,
                settings: {
                    slidesToShow: 2,
                }
            },
            {
                breakpoint: 767,
                settings: 'unslick'
            }
        ]
    });

    var slideshow = jQuery('.video-layout .four_banner');
    if(slideshow.length > 0 && jQuery(document).width() < 767) {
        slideshow.on('init', function(event, slick){
            for (var i = 0; i < slick.$slides.length; i++) {
                var slide_item = jQuery(slick.$slides[i]);

                if(slide_item.find('.video-frame').length > 0 && slide_item.hasClass('slick-current')) {
                    let video_frame = slide_item.find(".defer_iframe");
                    video_frame.on('custom_iframe_loaded', function(event) {
                        let __this = jQuery(this);
                        slide_item.find('.video-frame').addClass("play-video");
                        var oldSrc = __this.attr("src"); //Get the src of the iframe
                        var newSrc = oldSrc.replace("autoplay=0", "autoplay=1"); //Replace "autoplay=1" by "autoplay=0"
                        __this.attr("src", newSrc); //Change the src attr to the new value
                    });
                }
            }
        });
    }
    jQuery('.video-layout .four_banner').slick({
        rtl: rtlDir(),
        slidesToScroll: 1,
        slidesToShow: 4,
        rows: 0,
        prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
        nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
        useTransform: false,
        speed: 700,
        autoplay: false,
        autoplaySpeed: 3000,
        responsive: [
            {
                breakpoint: 992,
                settings: {
                    slidesToShow: 2,
                }
            },
            {
                breakpoint: 768,
                settings: 'unslick'
            }
        ]
    }).on('afterChange', function(event, slick, currentSlide, nextSlide){
    }).on('beforeChange', function(event, slick, currentSlide, nextSlide){
        if (jQuery(document).width() < 767) {
            var slide_item = jQuery(slick.$slides[nextSlide]);
            if(slide_item.find('.video-frame').length > 0) {
                let video_frame = slide_item.find(".defer_iframe");
                video_frame.closest('.video-frame').addClass("play-video");
                var oldSrc = video_frame.attr("src"); //Get the src of the iframe
                var newSrc = oldSrc.replace("autoplay=0", "autoplay=1"); //Replace "autoplay=1" by "autoplay=0"
                video_frame.attr("src", newSrc); //Change the src attr to the new value
            }
        }
    });

    jQuery('.home-layout-two.has_slider, .home-layout-six.has_slider').slick({
        rtl: rtlDir(),
        slidesToScroll: 1,
        rows: 0,
        arrows: false,
        dots: true,
        adaptiveHeight: true,
        useTransform: false,
        speed: 700
    });

    jQuery('.home-layout-four.has_slider').slick({
        rtl: rtlDir(),
        slidesToScroll: 1,
        rows: 0,
        prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
        nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
        useTransform: false,
        slidesToShow: 4,
        speed: 700,
        autoplay: true,
        autoplaySpeed: 3000,
        responsive: [
            {
                breakpoint: 992,
                settings: {
                    slidesToShow: 3,
                }
            },
            {
                breakpoint: 767,
                settings: 'unslick'
            }
        ]
    });

    ResponsiveHelper.addRange({
        '768..': {
            on: function() {
                jQuery('.related-product-slider').each(function(index, el) {
                    let self = jQuery(this);

                    let related_slider_count = Number(jQuery(this).data('slide')) || 4;

                    self.slick({
                        rtl: rtlDir(),
                        slidesToScroll: 1,
                        rows: 0,
                        prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
                        nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
                        dots: true,
                        speed: 800,
                        slidesToShow: related_slider_count,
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
                    });
                });

                jQuery('.best-selling-slider.has_slider').each(function(index, el) {
                    var self = jQuery(this);

                    var best_slider_count = Number(jQuery(this).data('slide'));

                    self.slick({
                        rtl: rtlDir(),
                        slidesToScroll: 1,
                        rows: 0,
                        prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
                        nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
                        speed: 300,
                        mobileFirst: false,
                        slidesToShow: best_slider_count,
                        touchThreshold: 70,
                        autoplay: true,
                        autoplaySpeed: 3000,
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
                    jQuery('.tab-btn a[data-toggle="tab"]').on('shown.bs.tab', function (e) {
                        jQuery('.best-selling-slider.has_slider').slick('refresh');
                        jQuery('.best-selling-slider.has_slider').slick('refresh');
                    })
                });

                jQuery('.category-logos-row.has_slider').slick({
                    rtl: rtlDir(),
                    slidesToScroll: 1,
                    rows: 0,
                    prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
                    nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
                    speed: 800,
                    slidesToShow: 6,
                    responsive: [
                        {
                            breakpoint: 1300,
                            settings: {
                                slidesToShow: 5
                            }
                        },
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
                });
            },
            off: function() {
                jQuery('.best-selling-slider.has_slider').slick('unslick');
                jQuery('.related-product-slider').slick('unslick');
                jQuery('.category-logos-row').slick('unslick');
            }
        },
        '..767': {
            on: function() {
                if (jQuery('body').hasClass('single-product-layout-default')) {
                    jQuery('.single-product-slider').slick({
                        rtl: rtlDir(),
                        slidesToScroll: 1,
                        rows: 0,
                        slidesToShow: 1,
                        arrows: false,
                        speed: 600,
                        useTransform: false,
                        dots: true
                    });
                }
            },
            off: function() {
                if (jQuery('body').hasClass('single-product-layout-default')) {
                    jQuery('.single-product-slider').slick('unslick');
                }
            }
        }
    });

    if (jQuery('body').hasClass('single-product-layout-default__back')) {
        jQuery('.single-product-slider').slickLightbox({
            src: function(element) {
                return jQuery(element).data('zoom_src');
            },
            itemSelector: '.img-wrap',
            slick: {
                rtl: rtlDir(),
                prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
                nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
                speed: 1000
            }
        }).on('shown.slickLightbox', function(event) {
            jQuery('.slick-lightbox-slick-item-inner').each(function() {
                var zoomBlock = jQuery(this);
                var imgUrl = zoomBlock.find('img').attr('src');
                zoomBlock.zoom({
                    url: imgUrl
                });
            });
        });
    } else {
        jQuery(".single-product-slider").slickLightbox({
            src: function(element) {
                return jQuery(element).next('.img-wrap').data('zoom_src');
            },
            layouts: {
                closeButton:
                    '<button class="slick-lightbox-close" type="button"><i class="icon-close"></i></button>',
            },
            itemSelector: ".slide .button-zoom",
            slick: {
                rtl: rtlDir(),
                prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
                nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
                speed: 1000
            },
        }).on({
            'show.slickLightbox': function(){jQuery('body').addClass('overflow-hidden');},
            'shown.slickLightbox': function(){lockBody();},
            'hide.slickLightbox': function(){ unlockBody(); jQuery('body').removeClass('overflow-hidden')}
        });
    }

    if (jQuery('body').hasClass('single-product-layout-two')) {
        let slidetoShow = 4;
        let slidetoShowSmall = 4;
        if(jQuery('body').hasClass('single_gallery_size_big')) {
            slidetoShow = 4;
            slidetoShowSmall = 4;
        }
        jQuery(".pagination-slider")
            .slick({
                rtl: rtlDir(),
                dots: true,
                slidesToScroll: 1,
                rows: 0,
                slidesToShow: slidetoShowSmall,
                prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
                nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
                arrows: false,
                infinite: true,
                speed: 600,
                mobileFirst: true,
                useTransform: false,
                focusOnSelect: true,
                asNavFor: ".single-product-slider",
                responsive: [
                    {
                        breakpoint: 767,
                        settings: {
                            rtl: false,
                            verticalSwiping: true,
                            vertical: true,
                            slidesToShow: 3,
                        },
                    },
                    {
                        breakpoint: 991,
                        settings: {
                            rtl: false,
                            verticalSwiping: true,
                            vertical: true,
                            slidesToShow: 3,
                        },
                    },
                    {
                        breakpoint: 1299,
                        settings: {
                            rtl: false,
                            verticalSwiping: true,
                            vertical: true,
                            slidesToShow: slidetoShow,
                        },
                    }
                ],
            })
            .on("afterChange", function (event) {
                jQuery(".single-product-slider .slick-list").css({ "min-height": "" });
            });

        jQuery(".single-product-slider").on('init',()=> {
            ResponsiveHelper.addRange({
                '768..': {
                    on: function() {
                        if(jQuery('body').hasClass('single-product-layout-two')) {
                            let summaryHeight = jQuery('.single-product-summary').outerHeight();
                            let sliderHeight = jQuery('.single-slider-wrapper').outerHeight();
                            if(summaryHeight > sliderHeight) {
                                jQuery('.single-slider-wrapper').stickyScrollBlock({
                                    setBoxHeight: true,
                                    activeClass: 'fixed-position',
                                    positionType: 'fixed',
                                    container: '.single-product-detail-wrap',
                                    extraTop: function() {
                                        var totalHeight = 0;
                                        jQuery('#header').each(function() {
                                            totalHeight += jQuery(this).outerHeight();
                                            totalHeight += 12;
                                        });
                                        return totalHeight;
                                    },
                                    extraBottom: 20,
                                    animDelay: 0,
                                    animSpeed: 0
                                });
                            } else {
                                jQuery('.single_gallery_size_big .single-product-summary').stickyScrollBlock({
                                    setBoxHeight: true,
                                    activeClass: 'fixed-position',
                                    positionType: 'fixed',
                                    container: '.single-product-container',
                                    extraTop: function() {
                                        var totalHeight = 0;
                                        jQuery('#header').each(function() {
                                            totalHeight += jQuery(this).outerHeight();
                                            // if(jQuery('.club-banner-row').length) {
                                            //   totalHeight += jQuery('.club-banner-row').outerHeight();
                                            // }
                                            totalHeight += 12;
                                        });
                                        return totalHeight;
                                    }
                                });
                            }
                        }
                    },
                    off: function() {
                    }
                }
            });
            if(jQuery('body').hasClass('single-product-layout-two') && !jQuery('body').hasClass('single_gallery_size_big')) {
                let summaryHeight = jQuery('.single-product-summary').outerHeight();
            }
        }).slick({
            rtl: rtlDir(),
            slidesToScroll: 1,
            rows: 0,
            prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right-thin"></i></button>',
            nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left-thin"></i></button>',
            slidesToShow: 1,
            speed: 600,
            dots: true,
            focusOnSelect: true,
            useTransform: false,
            mobileFirst: true,
            adaptiveHeight: true
        });
    }

    jQuery(".product-bottom-image-slider:not(.slick-initialized)").slick({
        rtl: rtlDir(),
        slidesToScroll: 1,
        slidesToShow: 5,
        rows: 0,
        prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right-thin"></i></button>',
        nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left-thin"></i></button>',
        dots: true,
        useTransform: false,
        speed: 400,
        responsive: [
            {
                breakpoint: 992,
                settings: {
                    slidesToShow: 3
                }
            },
            {
                breakpoint: 768,
                settings: {
                    slidesToShow: 1,
                    speed: 200
                }
            }
        ]
    });

    jQuery('.home-reviews-slider').slick({
        rtl: rtlDir(),
        slidesToScroll: 1,
        slidesToShow: 4,
        rows: 0,
        prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
        nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
        dots: true,
        useTransform: false,
        speed: 400,
        responsive: [
            {
                breakpoint: 992,
                settings: {
                    slidesToShow: 2
                }
            },
            {
                breakpoint: 768,
                settings: {
                    slidesToShow: 1,
                    speed: 200
                }
            }
        ]
    });

    jQuery('.course-slider').slick({
        rtl: rtlDir(),
        slidesToScroll: 1,
        slidesToShow: 4,
        rows: 0,
        prevArrow: '<button class="slick-prev" aria-label="Previous" ><i class="icon-angle-right"></i></button>',
        nextArrow: '<button class="slick-next" aria-label="Next" ><i class="icon-angle-left"></i></button>',
        dots: true,
        useTransform: false,
        speed: 400,
        responsive: [
            {
                breakpoint: 992,
                settings: {
                    slidesToShow: 2
                }
            },
            {
                breakpoint: 768,
                settings: 'unslick'
            }
        ]
    });

    jQuery('.worker-gallery').slick({
		rtl: rtlDir(),
		slidesToScroll: 1,
		speed: 1200,
		rows: 0,
		slidesToShow: 4,
		adaptiveHeight: true,
		prevArrow: '<button type="button" class="slick-prev"><i class="icon-angle-right"></i></button>',
		nextArrow: '<button type="button" class="slick-next"><i class="icon-angle-left"></i></button>',
		// autoplay: true,
		autoplaySpeed: 3000,
		responsive: [
			{
				breakpoint: 992,
				settings: {
					slidesToShow: 3,
				}
			},
			{
				breakpoint: 768,
				settings: {
					slidesToShow: 1,
					centerPadding: '0px',
					centerMode: true,
					variableWidth: true,
				}
			}
		]
	});
}

// open-close init
function initOpenClose() {
    jQuery('.filter-option-list > li:not(.option_price_filter)').openClose({
        activeClass: 'filter-drop-active',
        opener: '.filter-group-title',
        slider: '.drop-slide',
        animSpeed: 400,
        effect: 'slide',
        animEnd : ()=> {
            jQuery('.show_opened_sidebar .shop-sidebar-filter .widget-item').stickyScrollBlock('update');
        }
    });
}

jQuery(document).ready(function($) {

    //change flashy product carousel position in checkout page
    if ($('script[src*="flashy"]').length > 0) {
        setTimeout(function () {
            jQuery('.woocommerce-shipping-fields flashy-popup').insertAfter('.checkout-container .checkout-detail-container');
        }, 1500);

    }
});

function initMarquee() {
    var initial_count = jQuery('.line-box .line-wrap > .slide').length;
    if (initial_count > 0 && initial_count < 20) {
        for (let i = 0; i < 20; i += jQuery('.line-box .line-wrap > .slide').length) {
            jQuery('.line-box .line-wrap').append(jQuery('.line-box .line-wrap').html());
        }
    }

    jQuery('.line-box').marquee({
        line: '.line-wrap',
        pauseOnHover: true,
        direction: 'right',
        animSpeed: 50,
    });
}
