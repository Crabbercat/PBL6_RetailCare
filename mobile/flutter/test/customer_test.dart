import 'package:flutter_test/flutter_test.dart';
import 'package:retailcare_mobile/features/account/account.dart';

void main() {
  test('Notification links only match known prefixes', () {
    expect(notificationTarget('Order #42 shipped'), '/orders/42');
    expect(notificationTarget('Phiếu sửa chữa #7 đã xong'), '/repair?repair=7');
    expect(notificationTarget('See Order #1'), isNull);
  });

  test('Partial returns preserve discounts and rounding across lines', () {
    const lines = [
      {'orderItemId': 1, 'quantity': 2, 'subtotal': 200},
      {'orderItemId': 2, 'quantity': 1, 'subtotal': 100},
    ];
    expect(returnAmount(lines, 1, 250, 0, 1), 83.33);
    expect(returnAmount(lines, 1, 250, 1, 1), 83.34);
    expect(returnAmount(lines, 2, 250, 0, 1), 83.33);
    expect(returnAmount(lines, 1, 250, 1, 2), 0);
  });
}
