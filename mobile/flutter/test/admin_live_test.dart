import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:retailcare_mobile/features/admin/admin.dart';
import 'package:retailcare_mobile/features/auth/auth.dart';
import 'package:retailcare_mobile/core/network/api_client.dart';
import 'package:retailcare_mobile/core/storage/session_storage.dart';

class MemoryStorage extends SessionStorage {
  Map<String, dynamic>? value;
  @override
  Future<Map<String, dynamic>?> read() async => value;
  @override
  Future<void> write(Map<String, dynamic> data) async {
    value = data;
  }

  @override
  Future<void> clear() async {
    value = null;
  }
}

void main() {
  final original = HttpOverrides.current;
  testWidgets(
      'local gateway: create, edit, delete a disposable category through Flutter',
      (tester) async {
    final storage = MemoryStorage();
    final client = ApiClient(storage);
    client.dio.options.baseUrl = 'http://localhost:8100';
    final auth = AuthController(client, storage);
    final name = 'RC_UI_${DateTime.now().microsecondsSinceEpoch}';
    const path = '/api/catalog/admin/categories';
    Future<dynamic> findRecord(String label) async {
      final response = await client.get(path);
      return (response.data as List)
          .where((r) => r['name'] == label)
          .firstOrNull;
    }

    await tester.runAsync(() async {
      final previous = HttpOverrides.current;
      HttpOverrides.global = original;
      addTearDown(() {
        HttpOverrides.global = previous;
      });
      try {
        await auth.login(
            'test.admin', Platform.environment['RC_TEST_PASSWORD']!);
        expect(auth.isAdmin, true);
        Future<void> show(Map? row) async {
          await tester.pumpWidget(ProviderScope(
              overrides: [authProvider.overrideWith((ref) => auth)],
              child: MaterialApp(
                  home: Scaffold(
                      body: RecordControls('categories', () {},
                          row: row, key: UniqueKey())))));
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 400));
          await tester.pump();
        }

        Future<void> click(String text) async {
          await tester.tap(find.text(text).last);
          await tester.pump();
          await Future<void>.delayed(const Duration(milliseconds: 500));
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 400));
          await tester.pump();
        }

        await show(null);
        await click('Add record');
        await tester.enterText(find.byType(TextFormField).first, name);
        await click('Save');
        final created = await findRecord(name);
        expect(created, isNotNull);
        await show(created);
        await click('Edit');
        await tester.enterText(
            find.byType(TextFormField).first, '${name}_edited');
        await click('Save');
        final updated = await findRecord('${name}_edited');
        expect(updated['category_id'], created['category_id']);
        await show(updated);
        await click('Delete');
        await tester.tap(find.widgetWithText(FilledButton, 'Delete'));
        await tester.pump();
        await Future<void>.delayed(const Duration(milliseconds: 500));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 400));
        await tester.pump();
        expect(await findRecord('${name}_edited'), isNull);
      } finally {
        if (auth.isAdmin) {
          for (final label in [name, '${name}_edited']) {
            final row = await findRecord(label);
            if (row != null) await client.delete("$path/${row['category_id']}");
          }
          await auth.logout();
        }
      }
    });
  }, skip: Platform.environment['RC_TEST_PASSWORD'] == null);
}
