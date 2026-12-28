import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../auth/auth.dart';
import '../account/account.dart';

part 'editor.dart';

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

  Future<void> deleteInventory(String path, dynamic id) =>
      api.delete('/api/catalog/admin/$path/$id');
  Future<void> createInventory(String path, Map<String, dynamic> data) =>
      api.post('/api/catalog/admin/$path', data: data);
  Future<void> updateInventory(
          String path, dynamic id, Map<String, dynamic> data) =>
      api.put('/api/catalog/admin/$path/$id', data: data);
  Future<List<dynamic>> stock() async =>
      (await api.get('/api/inventory')).data as List;
  Future<void> stockTransaction(Map<String, dynamic> data) =>
      api.post('/api/inventory/transactions', data: data);
}

final adminRepositoryProvider = Provider<AdminRepository>(
    (ref) => AdminRepository(ref.read(authProvider).api));

class AdminDataScreen extends ConsumerStatefulWidget {
  const AdminDataScreen({super.key});
  @override
  ConsumerState<AdminDataScreen> createState() => _AdminState();
}

class _AdminState extends ConsumerState<AdminDataScreen> {
  String selected = 'customers';
  final collections = const {
    'customers': 'Customers',
    'brands': 'Brands',
    'offers': 'Offers',
    'stores': 'Stores',
    'orders': 'Orders',
    'payments': 'Payments',
    'payment-cases': 'Payment cases',
    'product-units': 'Product units',
    'warranties': 'Warranties'
  };
  String? error;
  @override
  Widget build(BuildContext c) {
    return Scaffold(
        body: ListView(padding: const EdgeInsets.all(16), children: [
      Text('Operations workspace', style: Theme.of(c).textTheme.headlineSmall),
      const InventoryMonitor(),
      Align(
          alignment: Alignment.centerRight,
          child: TextButton.icon(
              onPressed: () => c.push('/admin/inventory'),
              icon: const Icon(Icons.inventory_2_outlined),
              label: const Text('Inventory management'))),
      DropdownButtonFormField<String>(
          initialValue: selected,
          items: collections.entries
              .map((e) => DropdownMenuItem(value: e.key, child: Text(e.value)))
              .toList(),
          onChanged: (v) => setState(() => selected = v ?? selected)),
      RecordControls(selected, () => setState(() {}),
          key: ValueKey("add-$selected")),
      FutureBuilder<List<dynamic>>(
          future: ref.read(adminRepositoryProvider).list(selected),
          builder: (c, s) {
            if (s.connectionState != ConnectionState.done) {
              return const Padding(
                  padding: EdgeInsets.all(30),
                  child: CircularProgressIndicator());
            }
            if (s.hasError) return StatePanel(message: s.error.toString());
            final rows = s.data!;
            if (rows.isEmpty) {
              return const Padding(
                  padding: EdgeInsets.all(20),
                  child: Text('No records available.'));
            }
            return Rows(
                key: ValueKey(selected),
                rows: rows,
                table: selected,
                refresh: () => setState(() {}));
          })
    ]));
  }
}

class InventoryScreen extends ConsumerStatefulWidget {
  const InventoryScreen({super.key});
  @override
  ConsumerState<InventoryScreen> createState() => _InventoryState();
}

class _InventoryState extends ConsumerState<InventoryScreen> {
  String? error;
  bool loading = true;
  List<dynamic> rows = [];
  String table = 'inventory';
  static const tables = {
    'inventory': 'Stock',
    'categories': 'Categories',
    'products': 'Products',
    'product_variants': 'Variants',
    'product_prices': 'Prices',
    'warehouses': 'Warehouses',
    'inventory_transactions': 'Transactions',
    'suppliers': 'Suppliers',
    'purchase_orders': 'Purchase orders',
    'purchase_order_items': 'Purchase order items'
  };
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> adjust() async {
    final form = GlobalKey<FormState>();
    final data = <String, dynamic>{'type': 'IN'};
    final confirmed = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
                title: const Text('Stock transaction'),
                content: SingleChildScrollView(
                    child: Form(
                        key: form,
                        child:
                            Column(mainAxisSize: MainAxisSize.min, children: [
                          DropdownButtonFormField<String>(
                              initialValue: 'IN',
                              items: const [
                                DropdownMenuItem(
                                    value: 'IN', child: Text('Stock in')),
                                DropdownMenuItem(
                                    value: 'OUT', child: Text('Stock out'))
                              ],
                              onChanged: (v) => data['type'] = v),
                          for (final field in {
                            'warehouseId': 'Warehouse ID',
                            'variantId': 'Variant ID',
                            'quantity': 'Quantity'
                          }.entries)
                            TextFormField(
                                decoration:
                                    InputDecoration(labelText: field.value),
                                keyboardType: TextInputType.number,
                                validator: (v) => validId(v)
                                    ? null
                                    : 'Enter a positive whole number',
                                onSaved: (v) => data[field.key] = int.parse(v!))
                        ]))),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(c),
                      child: const Text('Cancel')),
                  FilledButton(
                      onPressed: () {
                        if (form.currentState!.validate()) {
                          form.currentState!.save();
                          Navigator.pop(c, true);
                        }
                      },
                      child: const Text('Save transaction'))
                ]));
    if (!mounted || confirmed != true) return;
    setState(() => loading = true);
    try {
      await ref.read(adminRepositoryProvider).stockTransaction(data);
      if (mounted) await _load();
    } catch (_) {
      if (!mounted) return;
      setState(() => loading = false);
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
          content:
              Text('Transaction not confirmed. Check stock before retrying.')));
    }
  }

  Future<void> _load() async {
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final repo = ref.read(adminRepositoryProvider);
      rows = table == 'inventory'
          ? await repo.stock()
          : await repo.inventory(table);
      if (mounted) setState(() => loading = false);
    } catch (e) {
      if (mounted) {
        setState(() {
          error = e.toString();
          loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext c) {
    if (loading) return const Center(child: CircularProgressIndicator());

    return ListView(padding: const EdgeInsets.all(16), children: [
      Text('Inventory', style: Theme.of(c).textTheme.headlineSmall),
      FilledButton.icon(
          onPressed: adjust,
          icon: const Icon(Icons.swap_vert),
          label: const Text('Stock transaction')),
      DropdownButtonFormField<String>(
          initialValue: table,
          items: [
            for (final e in tables.entries)
              DropdownMenuItem(value: e.key, child: Text(e.value))
          ],
          onChanged: (v) {
            if (v != null) {
              table = v;
              _load();
            }
          }),
      if (error != null)
        StatePanel(message: error!, retry: _load)
      else
        Column(children: [
          RecordControls(table, _load),
          Rows(key: ValueKey(table), rows: rows, table: table, refresh: _load)
        ])
    ]);
  }
}

class Rows extends StatefulWidget {
  const Rows({required this.rows, this.table, this.refresh, super.key});
  final String? table;
  final VoidCallback? refresh;
  final List<dynamic> rows;
  @override
  State<Rows> createState() => _RowsState();
}

class _RowsState extends State<Rows> {
  String query = '';
  int limit = 25;
  @override
  Widget build(BuildContext context) {
    final matches = widget.rows
        .whereType<Map>()
        .where((row) =>
            row.values.any((v) => v.toString().toLowerCase().contains(query)))
        .toList();
    return Column(children: [
      TextField(
          decoration: const InputDecoration(
              prefixIcon: Icon(Icons.search),
              labelText: 'Search loaded records'),
          onChanged: (v) => setState(() {
                query = v.trim().toLowerCase();
                limit = 25;
              })),
      if (matches.isEmpty) const Text('No matching records.'),
      for (final row in matches.take(limit))
        Card(
            key: ObjectKey(row),
            child: ExpansionTile(
                title: Text(_title(row)),
                subtitle: Text(_summary(row),
                    maxLines: 2, overflow: TextOverflow.ellipsis),
                children: [
                  if (widget.table != null)
                    RecordControls(widget.table!, widget.refresh!, row: row),
                  for (final field in row.entries)
                    ListTile(
                        dense: true,
                        title: Text(field.key.toString()),
                        subtitle:
                            SelectableText(field.value?.toString() ?? '—'))
                ])),
      if (matches.length > limit)
        TextButton(
            onPressed: () => setState(() => limit += 25),
            child: const Text('Show more'))
    ]);
  }

  String _title(dynamic x) {
    final m = Map<String, dynamic>.from(x as Map);
    return '${m['fullname'] ?? m['serialNumber'] ?? m['orderId'] ?? m['paymentId'] ?? m['caseId'] ?? m['warrantyId'] ?? m['name'] ?? m['product_name'] ?? (m['variantId'] != null ? 'Variant #${m['variantId']}' : m.entries.isEmpty ? 'Record' : m.entries.first.toString())}';
  }

  String _summary(dynamic x) {
    final m = Map<String, dynamic>.from(x as Map);
    return m.entries
        .where((e) => e.key != 'fullname')
        .take(3)
        .map((e) => '${e.key}: ${e.value}')
        .join(' · ');
  }
}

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
