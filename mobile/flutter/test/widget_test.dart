import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:retailcare_mobile/app/app.dart';
import 'package:retailcare_mobile/features/catalog/catalog.dart';

void main() {
  testWidgets('RetailCare starts on the storefront', (tester) async {
    await tester.pumpWidget(ProviderScope(
      overrides: [
        catalogProvider.overrideWith((ref) async => const []),
        categoriesProvider.overrideWith((ref) async => const [])
      ],
      child: const RetailCareApp(),
    ));
    await tester.pump();

    expect(find.text('Technology at its best'), findsOneWidget);
    expect(find.text('Explore products'), findsOneWidget);
  });
}
