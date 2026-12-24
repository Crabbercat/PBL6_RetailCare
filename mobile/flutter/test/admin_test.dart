import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:retailcare_mobile/features/admin/admin.dart';

void main() {
  test('inventory IDs and quantities must be positive int32', () {
    expect(validId('1'), isTrue);
    for (final v in ['', '0', '-1', '1.2', '2147483648']) {
      expect(validId(v), isFalse);
    }
  });
  testWidgets('admin can search and expand a record', (tester) async {
    await tester
        .pumpWidget(const MaterialApp(home: Scaffold(body: ListViewHost())));
    await tester.enterText(find.byType(TextField), 'beta');
    await tester.pumpAndSettle();
    expect(find.text('Alpha'), findsNothing);
    await tester.tap(find.text('Beta'));
    await tester.pumpAndSettle();
    expect(find.text('warehouseId'), findsOneWidget);
  });
}

class ListViewHost extends StatelessWidget {
  const ListViewHost({super.key});
  @override
  Widget build(BuildContext context) => ListView(children: const [
        Rows(rows: [
          {'name': 'Alpha'},
          {'name': 'Beta', 'warehouseId': 12}
        ])
      ]);
}
