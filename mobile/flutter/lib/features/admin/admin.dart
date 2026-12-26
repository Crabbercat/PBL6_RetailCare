import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../auth/auth.dart';
import '../account/account.dart';

class AdminRepository {
  AdminRepository(this.api);
  final dynamic api;
  Future<List<dynamic>> list(String path) async {
    final r =
        await api.get('/api/sales/$path', query: {'page': 1, 'size': 100});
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
            return Rows(rows: rows);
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
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      rows = await ref.read(adminRepositoryProvider).stock();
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
    if (error != null) return StatePanel(message: error!, retry: _load);
    return ListView(padding: const EdgeInsets.all(16), children: [
      Text('Inventory', style: Theme.of(c).textTheme.headlineSmall),
      const Text(
          'Stock changes must be submitted through the backend transaction contract.'),
      ...rows.map((x) {
        final m = Map<String, dynamic>.from(x as Map);
        return Card(
            child: ListTile(
                title: Text('Variant #${m['variantId'] ?? ''}'),
                subtitle: Text(
                    'Quantity: ${m['quantity'] ?? 0} · Warehouse: ${m['warehouseId'] ?? ''}')));
      })
    ]);
  }
}

class Rows extends StatelessWidget {
  const Rows({required this.rows, super.key});
  final List<dynamic> rows;
  @override
  Widget build(BuildContext c) => Column(
      children: rows
          .map((row) => Card(
              child: ListTile(
                  title: Text(_title(row)), subtitle: Text(_summary(row)))))
          .toList());
  String _title(dynamic x) {
    final m = Map<String, dynamic>.from(x as Map);
    return '${m['fullname'] ?? m['serialNumber'] ?? m['orderId'] ?? m['paymentId'] ?? m['caseId'] ?? m['warrantyId'] ?? 'Record'}';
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
