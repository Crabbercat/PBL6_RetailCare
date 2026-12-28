import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/material.dart';
import 'package:retailcare_mobile/shared/models/models.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:retailcare_mobile/app/app.dart';
import 'package:retailcare_mobile/features/catalog/catalog.dart';

void main() {
  const products = [
    Product(
        id: 1,
        productId: 1,
        variantId: 1,
        brand: 'Acer',
        name: 'PC',
        specifications: '128GB',
        price: 200,
        quantity: 1),
    Product(
        id: 2,
        productId: 1,
        variantId: 2,
        brand: 'Acer',
        name: 'PC',
        specifications: '256GB',
        price: 300,
        quantity: 2,
        sku: 'PC256'),
    Product(
        id: 3,
        productId: 2,
        variantId: 3,
        brand: 'Xiaomi',
        name: 'Phone',
        price: 100,
        quantity: 1),
  ];
  Future<void> screen(WidgetTester t, Widget page) async {
    t.view.physicalSize = const Size(360, 780);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.resetPhysicalSize);
    addTearDown(t.view.resetDevicePixelRatio);
    await t.pumpWidget(ProviderScope(
        overrides: [catalogProvider.overrideWith((_) async => products)],
        child: MaterialApp(home: Scaffold(body: page))));
    await t.pumpAndSettle();
  }

  testWidgets('Brands counts models, not variants, and filters by name',
      (t) async {
    await screen(t, const BrandsScreen());
    expect(find.text('Brands (2)'), findsOneWidget);
    expect(find.text('1 product'), findsNWidgets(2));
    await t.enterText(find.byType(TextField), 'ACER');
    await t.pump();
    expect(find.text('Xiaomi'), findsNothing);
    expect(find.text('Acer'), findsOneWidget);
  });
  testWidgets('Customers must choose storage before adding a variant',
      (t) async {
    await screen(t, const ProductDetailScreen(id: '1'));
    expect(find.text('Select options'), findsOneWidget);
    await t.tap(find.byType(DropdownButtonFormField<String>));
    await t.pumpAndSettle();
    await t.tap(find.text('256GB').last);
    await t.pumpAndSettle();
    expect(find.text('SKU: PC256'), findsOneWidget);
    expect(find.text('Add to cart'), findsOneWidget);
  });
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

  testWidgets('Customer sidebar matches the web navigation', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(ProviderScope(
      overrides: [
        catalogProvider.overrideWith((ref) async => const []),
        categoriesProvider.overrideWith((ref) async => const [])
      ],
      child: const RetailCareApp(),
    ));
    await tester.pump();
    await tester.tap(find.byTooltip('Open navigation menu'));
    await tester.pumpAndSettle();

    final drawer = find.byType(Drawer);
    final links = find.descendant(of: drawer, matching: find.byType(ListTile));
    expect(links, findsNWidgets(6));
    for (final label in ['Home', 'Products', 'Brands', 'Deals', 'Support']) {
      expect(find.descendant(of: drawer, matching: find.text(label)),
          findsOneWidget);
    }
    for (final label in ['Categories', 'Retail locations', 'Cart', 'Account']) {
      expect(find.descendant(of: drawer, matching: find.text(label)),
          findsNothing);
    }
    expect(find.descendant(of: drawer, matching: find.text('Theme')),
        findsOneWidget);
    await tester.tap(find.descendant(of: drawer, matching: find.text('Dark')));
    await tester.pumpAndSettle();
    expect(find.descendant(of: drawer, matching: find.text('Light')),
        findsOneWidget);
    await tester
        .tap(find.descendant(of: drawer, matching: find.text('Brands')));
    await tester.pumpAndSettle();
    expect(find.byType(Drawer), findsNothing);
    expect(find.text('Brands (0)'), findsOneWidget);
  });

  testWidgets('Customer home remains readable on a narrow phone',
      (tester) async {
    tester.view.physicalSize = const Size(320, 700);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(ProviderScope(
      overrides: [
        catalogProvider.overrideWith((ref) async => products),
        categoriesProvider.overrideWith((ref) async => const [
              Category(id: 1, name: 'Phones', description: 'Smart devices'),
              Category(id: 2, name: 'Laptops', description: 'Work anywhere'),
            ])
      ],
      child: const RetailCareApp(),
    ));
    await tester.pumpAndSettle();
    final home = find.byType(ListView).first;
    await tester.scrollUntilVisible(find.text('Phones'), 400,
        scrollable: find.byType(Scrollable).first);
    expect(find.text('Phones'), findsOneWidget);
    for (var i = 0; i < 4; i++) {
      await tester.drag(home, const Offset(0, -550));
      await tester.pumpAndSettle();
    }
  });
}
