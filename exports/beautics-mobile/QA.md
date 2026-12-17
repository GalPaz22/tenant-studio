# Beautics concierge mobile QA

Connected Studio project: b553bbf7-58f9-4412-b0d9-9a11fad0697b.
Plugin source revision: 2. Package: semantix-beautics-mobile.zip. Not deployed.

Local fixture uses the connected plugin stylesheet and representative RTL chat/product markup.
Browser checks passed at 320, 390, 430 and 1024 px: no horizontal document overflow, scrollable long thread, 44 px send control, 16 px mobile input; one product column at 320 and two at 390/430.
Text entry passed. Six plugin workspace/API tests passed.

This fixture does not validate live theme overrides, the concierge endpoint, real mobile keyboards, cart behavior or WordPress installation. On WooCommerce staging, install the ZIP, clear asset caches, trigger concierge from search, send a message, scroll to the last recommendation, test add-to-cart and switching back to search, and test an iOS/Android keyboard plus portrait/landscape.
