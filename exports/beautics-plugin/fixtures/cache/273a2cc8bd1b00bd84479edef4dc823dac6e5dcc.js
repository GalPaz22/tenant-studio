(function($) {

    var wishlist = {

        slug: vibes_wishlist.slug,
        storage: Cookies,
        expires: { expires: 7 },
        data: {},
        counter: $('.matat-wishlist-counter'),
        wishlistPage: $('.header-wishlist-box'),
        button: $('.matat-wishlist-button'),
        productsWrap: $('.shop-products-holder'),
        productItem: $('.product-col'),
        lazyLoaded: false, // HP-003: Track if wishlist content has been loaded

        init: function() {

            this.get();
            this.boot();
            this.events();

            // HP-003 FIX: Don't load wishlist content on init - lazy load on first interaction
            // Only update counter from cookie data (no AJAX)
            if (this.wishlistPage.attr('data-lazy-wishlist') === '1') {
                this.counterRefresh();
            } else {
                // Legacy behavior for non-lazy wishlists
                this.refreshList();
            }

            return this;
        },

        boot: function() {
            var self = this;

            if ( $('body').hasClass('single-product') ) {
                var parameter = document.querySelector('body').className.match(/postid-(\d+)/);
                if ( parameter && parameter[1] ) {
                    var button = $('.cart').find('.matat-wishlist-button');
                    button.attr('data-product_id',parameter[1] );

                    this.changeIcon(button, parameter[1]);
                }
            }

            var parent;
            if ( this.productsWrap.length ) {
                parent = this.productsWrap;
            }

            if ( $('.related-product-slider').length ) {
                parent = $('.related-product-slider');
            }

            if(parent) {

                parent.find(this.productItem).each(function (index,item) {
                    var parameter = item.className.match(/post-(\d+)/);
                    var type = item.className.match(/product-type-([a-z]+)/);
                    var button, productItem;

                    if ( parameter && parameter[1] ) {
                        productItem = $(item);

                        button = productItem.find('.matat-wishlist-button');

                        if ( type[1] == 'simple' ) {
                            button.attr('data-product_id',parameter[1] );
                        } else {
                            button.attr('data-variation_id',parameter[1] );
                        }

                        self.changeIcon(button, parameter[1]);
                    }

                });
            }

        },

        events: function() {

            // HP-003 FIX: Lazy-load wishlist content on first click
            $(document).on('click', '.wishlist_control', function () {
                if (!this.lazyLoaded && this.wishlistPage.attr('data-lazy-wishlist') === '1') {
                    this.lazyLoaded = true;
                    this.refreshList();
                }
            }.bind(this));

            $(document).on('click', '.btn-clear', function (event) {
                event.preventDefault();

                $('.wishlist-items .product-col').each(function(index,item) {
                    $(this).fadeOut('slow', function () {
                        this.remove();
                    });
                })
                $.each(this.data, function(index, product_id){
                    $('.post-'+index).find('.matat-wishlist-button i').removeClass('icon-heart');
                    $('.post-'+index).find('.matat-wishlist-button i').addClass('icon-heart-o');
                });
                this.data = {};
                this.save();
                this.refreshList();
                this.boot();

            }.bind(this));

            $(document).on('click', '.matat-wishlist-button', function (event) {
                event.preventDefault();

                var self = this;
                if(event.target.closest('.matat-wishlist-button').classList.contains('loading')) return;
                event.target.closest('.matat-wishlist-button').classList.add('loading');
                var button = $(event.currentTarget);
                var data = button.data();
                var product_id = ( data.product_id || data.product_id !== undefined ) ? data.product_id : data.variation_id;
                var type = data.product_id ? 'simple' : 'variation';

                if (self.data.hasOwnProperty(product_id) ) {

                    self.remove(product_id);
                    self.refreshList();
                    $(document).trigger('matat-wishlist-item-remove');
                } else {
                    self.add( product_id, type );
                    self.refreshList('add');
                    $(document).trigger('matat-wishlist-item-add');
                }

                self.changeIcon(button, product_id);

                // jQuery('.wishlist_control .icon-heart-o').trigger('click');

            }.bind(this));

            $(document).on('click', '.btn-remove-wishlist', function (event) {
                event.preventDefault();

                var self = this;
                var button = $(event.currentTarget);
                var data = button.data();
                var product_id = data.product_id ? data.product_id : data.variation_id;

                if (self.data.hasOwnProperty(product_id) ) {
                    self.remove(product_id);
                }

                button.closest('.product-col').fadeOut('slow', function () {
                    this.remove();
                });
                self.boot();

                //change icon of corresponding button
                $('.post-'+product_id).find('.matat-wishlist-button i').removeClass('icon-heart');
                $('.post-'+product_id).find('.matat-wishlist-button i').addClass('icon-heart-o');
            }.bind(this));

            $('.variations_form').on('show_variation', function ( event, variation, purchasable) {
                $('.cart').find(this.button).attr('data-variation_id',variation.variation_id );
            }.bind(this));

            $(document).on('vibes_wishlist_refresh', function(event) {
                this.counterRefresh();
            }.bind(this));
        },

        changeIcon: function(button, productId = null) {
            if ( this.data.hasOwnProperty(productId) ) {
                button.find('i').removeClass('icon-heart-o');
                button.find('i').addClass('icon-heart');
                button.addClass('has_in_wishlist');
            } else {
                button.find('i').removeClass('icon-heart');
                button.removeClass('has_in_wishlist');
                button.find('i').addClass('icon-heart-o');
            }

        },

        refreshList: function(action = null) {
            var self = this;
            var data = {
                action: 'matat_refresh_list',
                security: vibes_wishlist.security
            };

            $.post(vibes_wishlist.ajaxurl, data, function(response) {
                if ( response.success && self.wishlistPage.length ) {
                    try {
                        document.querySelector('.matat-wishlist').outerHTML = response.data;
                        jQuery('.matat-wishlist-button').removeClass('loading');

                        setTimeout(()=>{
                            if(action == 'add' && jQuery('.header-wishlist-box .empty-wishlist-info').length == 0) {
                                $(document).trigger('vibes_wishlist_add');
                            }
                        },100);
                    } catch (err) {
                        console.error( 'Matat Wishlist: ' + err );
                    }
                    $(document).trigger('vibes_wishlist_refresh');
                    self.counterRefresh();
                }
            },'json');
        },

        add: function(productId, type) {
            if(productId != undefined && productId !== null){
                this.data[productId] = type;
                this.save();
            }

        },

        load: function() {
            this.data = this.storage.get( this.slug );
        },

        get: function() {
            this.load();
            this.data = this.data ? JSON.parse( this.data ) : {};
        },

        remove: function(productId) {
            if ( this.data.hasOwnProperty(productId) ) {
                delete this.data[productId];
                this.save();
                this.boot();
                this.refreshList();
            }
        },

        save: function() {
            this.storage.set( this.slug, JSON.stringify(this.data), this.expires );
        },

        counterRefresh: function () {
            this.counter.html(Object.keys(this.data).length);
        }

    }

    window.matatWishlist = wishlist.init();
})(jQuery);
