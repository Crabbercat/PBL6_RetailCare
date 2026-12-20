import 'package:flutter/material.dart';
import 'dart:math';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../auth/auth.dart';
import '../account/account.dart';
import '../../shared/models/models.dart';

class RepairScreen extends ConsumerStatefulWidget {
  const RepairScreen({super.key});
  @override
  ConsumerState<RepairScreen> createState() => _RepairState();
}

class _RepairState extends ConsumerState<RepairScreen> {
  Customer? customer;
  List<ProductUnit> units = [];
  List<dynamic> requests = [], history = [], payments = [];
  Map<String, dynamic>? detail;
  final description = TextEditingController();
  int? unit;
  String? error;
  bool loading = true, saving = false;
  dynamic get api => ref.read(authProvider).api;
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final u = ref.read(authProvider).session!.user;
      final repo = ref.read(accountRepositoryProvider);
      customer = await repo.customer(u.userId);
      if (customer == null) {
        throw Exception('No customer profile is linked to this account.');
      }
      units = await repo.units(customer!.id);
      final response = await api.get(
          '/api/repair/api/repair-service/v1/service-requests',
          query: {'customer_id': customer!.id});
      requests = response.data as List;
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

  Future<void> _create() async {
    if (customer == null || unit == null || description.text.trim().isEmpty) {
      return;
    }
    setState(() => saving = true);
    try {
      final u = ref.read(authProvider).session!.user;
      final random = Random.secure();
      final bytes = List<int>.generate(16, (_) => random.nextInt(256));
      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;
      final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
      final key =
          '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
      final selectedUnit = units.firstWhere((x) => x.id == unit);
      await api.dio.post('/api/repair/api/repair-service/v1/service-requests',
          options: Options(headers: {'Idempotency-Key': key}),
          data: {
            'created_by': u.userId,
            'customer_id': customer!.id,
            'description': description.text.trim(),
            'items': [
              {
                'unit_id': unit,
                'serial_number': selectedUnit.serial,
                'variant_id': selectedUnit.variantId,
                'condition': 'Device is not working properly'
              }
            ]
          });
      description.clear();
      unit = null;
      await _load();
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> _select(dynamic request) async {
    final m = Map<String, dynamic>.from(request as Map);
    final id = m['repairId'] ?? m['requestId'];
    if (id == null || customer == null) return;
    try {
      final values = await Future.wait<dynamic>([
        api.get('/api/repair/api/repair-service/v1/repair-records/$id',
            query: {'customer_id': customer!.id}),
        api.get('/api/repair/api/repair-service/v1/repair-records/$id/history'),
        api.get('/api/repair/api/repair-service/v1/repair-records/$id/payments',
            query: {'customerId': customer!.id})
      ]);
      if (mounted) {
        setState(() {
          detail = Map<String, dynamic>.from(values[0].data as Map);
          history = values[1].data as List;
          payments = values[2].data as List;
        });
      }
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    }
  }

  Future<void> _decision(String decision) async {
    final id = detail?['repairId'];
    if (id == null) return;
    try {
      await api
          .post('/api/repair-service/v1/repair-records/$id/decision', data: {
        'repairId': id,
        'customerId': customer!.id,
        'decision': decision,
        'idempotencyKey': 'mobile-decision-$id-$decision'
      });
      await _select({'repairId': id});
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    }
  }

  Future<void> _pay() async {
    final id = detail?['repairId'];
    final cost =
        ((detail?['repairCost'] ?? detail?['cost'] ?? 0) as num).toDouble();
    final paid = payments
        .where((x) => (x as Map)['status'] == 'SUCCESS')
        .fold<double>(
            0, (s, x) => s + (((x as Map)['amount'] ?? 0) as num).toDouble());
    if (id == null || cost - paid <= 0) return;
    try {
      await api
          .post('/api/repair-service/v1/repair-records/$id/payments', data: {
        'customerId': customer!.id,
        'amount': cost - paid,
        'idempotencyKey': 'mobile-repair-payment-$id'
      });
      await _select({'repairId': id});
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    }
  }

  @override
  Widget build(BuildContext c) {
    if (loading) return const Center(child: CircularProgressIndicator());
    if (error != null && requests.isEmpty) {
      return StatePanel(message: error!, retry: _load);
    }
    return ListView(padding: const EdgeInsets.all(16), children: [
      Text('Repair support', style: Theme.of(c).textTheme.headlineSmall),
      DropdownButtonFormField<int>(
          initialValue: unit,
          decoration: const InputDecoration(labelText: 'Registered device'),
          items: units
              .map((x) => DropdownMenuItem(value: x.id, child: Text(x.serial)))
              .toList(),
          onChanged: (v) => setState(() => unit = v)),
      TextField(
          controller: description,
          maxLines: 3,
          decoration: const InputDecoration(labelText: 'Describe the issue')),
      const SizedBox(height: 8),
      FilledButton(
          onPressed: saving ? null : _create,
          child: Text(saving ? 'Submitting...' : 'Submit repair request')),
      if (error != null)
        Text(error!, style: TextStyle(color: Theme.of(c).colorScheme.error)),
      const Divider(),
      if (requests.isEmpty)
        const Text('No repair requests.')
      else
        ...requests.map((x) {
          final m = Map<String, dynamic>.from(x as Map);
          return Card(
              child: ListTile(
                  title: Text('Repair #${m['repairId'] ?? m['requestId']}'),
                  subtitle:
                      Text('${m['status'] ?? ''} · ${m['createdAt'] ?? ''}'),
                  onTap: () => _select(m)));
        }),
      if (detail != null) ...[
        const Divider(),
        Text('Repair details', style: Theme.of(c).textTheme.titleLarge),
        Text('Status: ${detail!['status']}'),
        Text('Diagnosis: ${detail!['diagnosis'] ?? 'Pending'}'),
        Text('Cost: ${detail!['repairCost'] ?? detail!['cost'] ?? 0}'),
        if (detail!['status'] == 'WAITING_FOR_CUSTOMER_APPROVAL')
          Row(children: [
            Expanded(
                child: OutlinedButton(
                    onPressed: () => _decision('APPROVE'),
                    child: const Text('Approve'))),
            Expanded(
                child: OutlinedButton(
                    onPressed: () => _decision('REJECT'),
                    child: const Text('Reject')))
          ]),
        if (detail!['status'] == 'REPAIRING')
          FilledButton(
              onPressed: _pay, child: const Text('Pay repair balance')),
        Text('History', style: Theme.of(c).textTheme.titleLarge),
        ...history.map((x) {
          final m = Map<String, dynamic>.from(x as Map);
          return ListTile(
              title: Text(
                  '${m['fromStatus'] ?? ''} → ${m['toStatus'] ?? m['status'] ?? ''}'),
              subtitle: Text('${m['createdAt'] ?? ''}'));
        }),
        Text('Payments', style: Theme.of(c).textTheme.titleLarge),
        ...payments.map((x) {
          final m = Map<String, dynamic>.from(x as Map);
          return ListTile(
              title: Text('${m['status'] ?? ''}'),
              subtitle: Text('${m['amount'] ?? ''}'));
        })
      ]
    ]);
  }
}
