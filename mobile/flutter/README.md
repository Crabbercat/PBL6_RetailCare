# RetailCare Mobile

The app talks to the API Gateway, not directly to Sales or Inventory. Flutter
Web defaults to the Nginx proxy at `http://localhost:8080`; the Android
emulator defaults to `http://10.0.2.2:8100`.
For another device or environment, set `--dart-define=API_GATEWAY_URL=<gateway-url>`
to a Gateway address the device can reach.

## Checkout

1. Sign in as a customer with a linked Sales profile.
2. Choose COD or bank transfer. The app sends variant IDs and quantities to
   `POST /api/v1/sales/checkout`; Sales sets the actual prices and total.
3. The app polls `GET /api/v1/sales/checkout/{orderId}` while stock is being
   allocated. If it is still pending, retry from the same screen without changing
   the cart or method to reuse the key. The key is in memory, not persisted
   across app restarts.
4. When Sales initializes the payment, the app clears the cart and opens the
   order. A pending payment does not mean the order is paid. On an eligible
   order, the order detail screen can request cancellation.

See [the API contract](../../docs/api/README.md) and
[Gateway/Sales configuration](../../docs/deployment/README.md). Never pass
`CHECKOUT_GATEWAY_TOKEN` to Flutter.
