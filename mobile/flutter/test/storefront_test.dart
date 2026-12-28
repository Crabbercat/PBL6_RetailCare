import 'package:flutter_test/flutter_test.dart';
import 'package:retailcare_mobile/app/app.dart';
import 'package:retailcare_mobile/features/cart/cart.dart';
import 'package:retailcare_mobile/shared/format.dart';
import 'package:retailcare_mobile/shared/models/models.dart';
import 'package:shared_preferences/shared_preferences.dart';

Product item(int id, String name, {int product = 1, int quantity = 5}) =>
    Product(
        id: id,
        variantId: id,
        productId: product,
        name: name,
        price: 100,
        quantity: quantity);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('money groups thousands with dots', () {
    expect(money(0), '0 ₫');
    expect(money(950), '950 ₫');
    expect(money(25990000), '25.990.000 ₫');
  });

  test('order times without a zone are read as UTC', () {
    expect(orderTime('2026-12-26T15:01:27.22'),
        orderTime('2026-12-26T15:01:27.22Z'));
  });

  test('shop shows a product once and prefers a variant in stock', () {
    final shown = onePerProduct([
      item(1, 'Phone - Red', quantity: 0),
      item(2, 'Phone - Blue'),
      item(3, 'Watch', product: 2)
    ]);
    expect(shown.map((p) => p.id), [2, 3]);
  });

  test('variant labels keep only what differs', () {
    final variants = [
      item(1, 'iPhone 18 Pro 256GB - Bạc'),
      item(2, 'iPhone 18 Pro 1TB - Bạc')
    ];
    expect(variants.map((p) => variantLabel(p, variants)),
        ['256GB - Bạc', '1TB - Bạc']);
  });

  test('cart quantity stays between one and the stock', () {
    final cart = CartController();
    final phone = item(1, 'Phone', quantity: 3);
    cart.add(phone);
    cart.setQuantity(phone, 9);
    expect(cart.count, 3);
    cart.setQuantity(phone, 0);
    expect(cart.count, 1);
  });
}
