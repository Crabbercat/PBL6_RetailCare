import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../auth/auth.dart';
import '../account/account.dart';
import '../catalog/catalog.dart' show catalogProvider;
import '../repair/repair_key.dart';
import 'purchase_orders.dart';
import '../../app/theme.dart';
import '../../shared/choices.dart';
import '../../shared/dialogs.dart';
import '../../shared/format.dart';
import '../../shared/status_pill.dart';

part 'editor.dart';
part 'product_form.dart';
part 'records.dart';
part 'stock_form.dart';

class AdminRepository {
  AdminRepository(this.api);
  final dynamic api;
  Future<List<dynamic>> list(String path) async {
    final r = await api.get(
        ['brands', 'stores', 'offers'].contains(path)
            ? '/api/v1/sales/directory/manage/$path'
            : '/api/v1/sales/$path',
        query: {'page': 1, 'size': 100});
    return r.data as List;
  }

  Future<List<dynamic>> inventory(String path) async {
    final r = await api.get('/api/catalog/admin/$path');
    return r.data as List;
  }

  Future<void> stockTransaction(Map<String, dynamic> data) =>
      api.post('/api/inventory/transactions', data: data);
}

final adminRepositoryProvider = Provider<AdminRepository>(
    (ref) => AdminRepository(ref.read(authProvider).api));

bool validId(String? value) {
  final id = int.tryParse(value ?? '', radix: 10);
  return id != null && id > 0 && id <= 2147483647;
}

class InventoryMonitor extends ConsumerStatefulWidget {
  const InventoryMonitor({super.key});
  @override
  ConsumerState<InventoryMonitor> createState() => _MonitorState();
}

class _MonitorState extends ConsumerState<InventoryMonitor> {
  String input = '';
  Future<dynamic>? result;
  int? order;
  void fetch(int? id) {
    final api = ref.read(authProvider).api;
    setState(() {
      order = id;
      result = api
          .get(id == null
              ? '/api/v1/sales/outbox/monitoring'
              : '/api/v1/sales/orders/$id/inventory-operations')
          .then((r) => r.data);
    });
  }

  @override
  Widget build(BuildContext context) => Card(
          child: ExpansionTile(
          shape: const Border(),
              title: const Text('Inventory monitoring'),
              leading: const Icon(Icons.sync),
              onExpansionChanged: (open) {
                if (open && result == null) fetch(null);
              },
              childrenPadding: const EdgeInsets.all(12),
              children: [
            TextField(
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(labelText: 'Order ID'),
                onChanged: (v) => setState(() => input = v)),
            Wrap(children: [
              TextButton(
                  onPressed: () => fetch(null),
                  child: const Text('Refresh overview')),
              FilledButton(
                  onPressed:
                      validId(input) ? () => fetch(int.parse(input)) : null,
                  child: const Text('Check history'))
            ]),
            if (result != null)
              FutureBuilder<dynamic>(
                  future: result,
                  builder: (c, s) {
                    if (s.connectionState != ConnectionState.done) {
                      return const LinearProgressIndicator();
                    }
                    if (s.hasError) {
                      return StatePanel(
                          message: 'Unable to load inventory operations.',
                          retry: () => fetch(order));
                    }
                    final data = s.data;
                    final List rows =
                        order == null ? data['staleFailed'] : data;
                    return Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (order == null) ...[
                            Wrap(spacing: 6, children: [
                              for (final r in data['statuses'])
                                Chip(
                                    label:
                                        Text("${r['status']}: ${r['count']}"))
                            ]),
                            Text("Retry attempts: ${data['retryAttempts']}"),
                            Text(
                                "Failures older than ${data['staleFailedSeconds']}s: ${rows.length}")
                          ] else
                            Text('Order #$order · ${rows.length} operations'),
                          for (final r in rows)
                            ListTile(
                                contentPadding: EdgeInsets.zero,
                                title: Text(
                                    "#${r['operationId']} · ${r['operationType'] ?? 'Order'} ${r['status'] ?? r['orderId']}"),
                                subtitle: Text([
                                  if (r['caseId'] != null)
                                    "Case #${r['caseId']}",
                                  if (r['variantId'] != null)
                                    "Variant #${r['variantId']} × ${r['quantity']}",
                                  "Attempts: ${r['attempts']}",
                                  if (r['nextAttemptAt'] != null &&
                                      r['status'] == 'RETRY')
                                    "Next: ${r['nextAttemptAt']}",
                                  if (r['lastError'] != null) r['lastError']
                                ].join(' · ')))
                        ]);
                  })
          ]));
}
