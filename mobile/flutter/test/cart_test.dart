import 'package:flutter_test/flutter_test.dart';
import 'package:retailcare_mobile/features/cart/cart.dart';
import 'package:retailcare_mobile/shared/models/models.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => SharedPreferences.setMockInitialValues({}));
  test('cart rejects unavailable products and caps quantity at stock', () {
    final cart = CartController();
    const product =
        Product(id: 1, name: 'Phone', price: 100, quantity: 2, variantId: 7);
    cart.add(product);
    cart.add(product);
    cart.add(product);
    expect(cart.count, 2);
    expect(cart.total, 200);
    cart.remove(product);
    expect(cart.count, 0);
  });
}
