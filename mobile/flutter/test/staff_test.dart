import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:retailcare_mobile/features/admin/admin.dart';
import 'package:retailcare_mobile/features/admin/purchase_orders.dart';
import 'package:retailcare_mobile/features/repair/repair.dart';
import 'package:retailcare_mobile/shared/choices.dart';
import 'package:retailcare_mobile/shared/format.dart';
import 'package:retailcare_mobile/shared/models/models.dart';

void main() {
  test('search ignores case and Vietnamese accents', () {
    expect(matchesWords('Đồng hồ Garmin Fenix', 'dong ho fenix'), isTrue);
    expect(matchesWords('Đồng hồ Garmin Fenix', 'dong ho apple'), isFalse);
  });

  test('variant names do not repeat the product name', () {
    Product item(int id, String version) => Product(
        id: id,
        variantId: id,
        name: 'iPhone 18',
        variantName: version,
        sku: 'SKU-$id',
        price: 1,
        quantity: 1);
    final labels = variantChoices(
            [item(1, 'iPhone 18 256GB'), item(2, 'Red'), item(3, 'Red')])
        .map((c) => c.label);
    expect(labels, [
      'iPhone 18 256GB',
      'iPhone 18 – Red (SKU-2)',
      'iPhone 18 – Red (SKU-3)'
    ]);
  });

  test('low stock counts each warehouse and skips inactive products', () {
    final low = lowStock([
      {'variant_id': 1, 'warehouse_id': 1, 'quantity': 5},
      {'variant_id': 1, 'warehouse_id': 2, 'quantity': 6},
      {'variant_id': 2, 'warehouse_id': 1, 'quantity': 0}
    ], const [
      Choice(1, 'Phone'),
      Choice(2, 'Old phone', active: false),
      Choice(3, 'New phone')
    ]);
    expect(low, [
      (variantId: 3, warehouseId: null, quantity: 0),
      (variantId: 1, warehouseId: 1, quantity: 5)
    ]);
  });

  test('only successful payments reduce the repair balance', () {
    expect(
        remainingCost({
          'cost': 500
        }, [
          {'status': 'SUCCESS', 'amount': 200},
          {'status': 'FAILED', 'amount': 300}
        ]),
        300);
  });

  test('stock history names the order that moved the stock', () {
    expect(movementSource({'order_id': 12}), 'Customer order #12');
    expect(movementSource({'idempotency_key': 'receipt:9:app:9:1:0'}),
        'Purchase order #9');
    expect(movementSource({'idempotency_key': 'app-stock:x'}), isNull);
  });

  test('money input groups thousands and reads back the number', () {
    final typed = MoneyInput().formatEditUpdate(
        TextEditingValue.empty, const TextEditingValue(text: '25990000'));
    expect(typed.text, '25.990.000');
    expect(digitsOf(typed.text), 25990000);
  });
}
