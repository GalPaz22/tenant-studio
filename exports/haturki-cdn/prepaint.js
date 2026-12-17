// Pre-paint (built into dist/semantix-haturki.js ahead of the engine by build-bundle.mjs): on /search-results hide the
// site's own results grid for up to 5 s, until Semantix's results replace it. A visitor in the native-search group
// (semantix_fx, written by the engine on the previous page view) is never hidden.
(function(){var fx={};try{fx=JSON.parse(localStorage.getItem("semantix_fx")||"null")||{}}catch(e){}if(/^\/search-results/.test(location.pathname)&&fx.fullReplace!==false){var a=document.createElement("style");a.id="semantix-antiflicker";a.textContent="main div.grid:has(>article):not(:has(>.semantix-product-card)){visibility:hidden!important}";document.head.appendChild(a);setTimeout(function(){a.remove()},5000)}})();
