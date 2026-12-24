import '../../../admin/workflows.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../auth/auth.dart';
import '../../data/account_repository.dart';
import '../../../../shared/models/models.dart';
import '../widgets/state_panel.dart';

class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});
  @override
  ConsumerState<NotificationsScreen> createState() => _NotificationsState();
}

class _NotificationsState extends ConsumerState<NotificationsScreen> {
  List<AppNotification>? items;
  String? error;
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final u = ref.read(authProvider).session?.user;
    if (u == null) return;
    try {
      final value =
          await ref.read(accountRepositoryProvider).notifications(u.userId);
      if (mounted) setState(() => items = value);
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    }
  }

  Widget _card(AppNotification n) {
    return Card(
        child: ListTile(
            title: Text(n.read ? 'Read' : 'New'),
            subtitle: Text(n.message),
            trailing: IconButton(
                onPressed: () async {
                  if (n.read) {
                    await ref
                        .read(accountRepositoryProvider)
                        .deleteNotification(n.id);
                  } else {
                    await ref.read(accountRepositoryProvider).markRead(n.id);
                  }
                  _load();
                },
                icon: Icon(n.read ? Icons.delete_outline : Icons.done))));
  }

  @override
  Widget build(BuildContext c) {
    if (error != null) return StatePanel(message: error!, retry: _load);
    if (items == null) return const Center(child: CircularProgressIndicator());
    if (items!.isEmpty) return const Center(child: Text('No notifications.'));
    return ListView(padding: const EdgeInsets.all(16), children: [
      Text('Notifications', style: Theme.of(c).textTheme.headlineSmall),
      ...items!.map(_card)
    ]);
  }
}

class AssetsScreen extends ConsumerWidget {
  const AssetsScreen({super.key});
  @override
  Widget build(BuildContext c, WidgetRef ref) {
    final u = ref.watch(authProvider).session?.user;
    return FutureBuilder<Customer?>(
        future: u == null
            ? null
            : ref.read(accountRepositoryProvider).customer(u.userId),
        builder: (c, s) {
          if (s.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          if (s.hasError || s.data == null) {
            return StatePanel(
                message: s.error?.toString() ?? 'No customer profile found');
          }
          return FutureBuilder<List<ProductUnit>>(
              future: ref.read(accountRepositoryProvider).units(s.data!.id),
              builder: (c, d) {
                if (d.connectionState != ConnectionState.done) {
                  return const Center(child: CircularProgressIndicator());
                }
                if (d.hasError) return StatePanel(message: d.error.toString());
                return ListView(padding: const EdgeInsets.all(16), children: [
                  Text('My devices & warranties',
                      style: Theme.of(c).textTheme.headlineSmall),
                  ...d.data!.map((x) => ListTile(
                      title: Text(x.serial),
                      subtitle: Text('Order item #${x.orderItemId}'),
                      trailing: Text(x.status)))
                ]);
              });
        });
  }
}

class ProfileScreen extends ConsumerStatefulWidget {
  const ProfileScreen({super.key});
  @override
  ConsumerState<ProfileScreen> createState() => _ProfileState();
}

class _ProfileState extends ConsumerState<ProfileScreen> {
  Customer? customer;
  final name = TextEditingController(),
      phone = TextEditingController(),
      address = TextEditingController(),
      email = TextEditingController();
  String? error, message;
  bool saving = false;
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final u = ref.read(authProvider).session?.user;
    if (u == null) return;
    try {
      final value =
          await ref.read(accountRepositoryProvider).customer(u.userId);
      if (value == null) throw Exception('Customer profile not found.');
      customer = value;
      name.text = value.name;
      phone.text = value.phone;
      address.text = value.address;
      email.text = value.email;
      if (mounted) setState(() {});
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    }
  }

  Future<void> _save() async {
    if (name.text.trim().isEmpty ||
        phone.text.trim().isEmpty ||
        (email.text.isNotEmpty && !email.text.contains('@'))) {
      setState(
          () => error = 'Name and phone are required; email must be valid.');
      return;
    }
    if (customer == null) return;
    setState(() {
      saving = true;
      error = null;
      message = null;
    });
    try {
      await ref.read(accountRepositoryProvider).updateCustomer(Customer(
          id: customer!.id,
          userId: customer!.userId,
          name: name.text.trim(),
          phone: phone.text.trim(),
          address: address.text.trim(),
          email: email.text.trim()));
      if (mounted) setState(() => message = 'Profile updated.');
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext c) =>
      ListView(padding: const EdgeInsets.all(16), children: [
        Text('Profile', style: Theme.of(c).textTheme.headlineSmall),
        TextField(
            controller: name,
            decoration: const InputDecoration(labelText: 'Full name')),
        TextField(
            controller: phone,
            decoration: const InputDecoration(labelText: 'Phone')),
        TextField(
            controller: email,
            decoration: const InputDecoration(labelText: 'Email')),
        TextField(
            controller: address,
            decoration: const InputDecoration(labelText: 'Address'),
            maxLines: 2),
        if (error != null)
          Text(error!, style: TextStyle(color: Theme.of(c).colorScheme.error)),
        if (message != null)
          Text(message!,
              style: TextStyle(color: Theme.of(c).colorScheme.primary)),
        const SizedBox(height: 16),
        FilledButton(
            onPressed: saving ? null : _save,
            child: Text(saving ? 'Saving...' : 'Save changes')),
        const Divider(),
        ListTile(
            title: const Text('My devices & warranties'),
            onTap: () => c.push('/assets')),
        ListTile(
            title: const Text('Notifications'),
            onTap: () => c.push('/notifications')),
        ListTile(
            title: const Text('Repair support'),
            onTap: () => c.push('/repair')),
        ListTile(
            title: const Text('Order history'), onTap: () => c.push('/orders')),
      ]);
}

class OrderDetailScreen extends ConsumerStatefulWidget {
  const OrderDetailScreen({required this.id, super.key});
  final String id;
  @override
  ConsumerState<OrderDetailScreen> createState() => _OrderDetailState();
}

class _OrderDetailState extends ConsumerState<OrderDetailScreen> {
  Map<String, dynamic>? order;
  List<dynamic> items = [], history = [], payments = [], cases = [];
  String? error;
  bool loading = true;
  bool cancelling = false;
  bool get isCustomer => ref.read(authProvider).session?.user.roleId == 4;
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final repo = ref.read(accountRepositoryProvider),
          id = int.parse(widget.id);
      final values = await Future.wait([
        repo.order(id),
        repo.orderItems(id),
        repo.orderHistory(id),
        repo.orderPayments(id),
        repo.paymentCases(id)
      ]);
      if (mounted) {
        setState(() {
          order = values[0] as Map<String, dynamic>;
          items = values[1] as List;
          history = values[2] as List;
          payments = values[3] as List;
          cases = values.length > 4 ? values[4] as List : [];
          loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          error = e.toString();
          loading = false;
        });
      }
    }
  }

  Future<void> _caseForm() async {
    final payment = payments.cast<Map>().firstOrNull;
    if (payment == null) return;
    final amount = TextEditingController(), reason = TextEditingController();
    String type = 'REFUND';
    int? itemId;
    int qty = 1;
    final result = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
                scrollable: true,
                title: const Text('Payment case'),
                content: Column(mainAxisSize: MainAxisSize.min, children: [
                  DropdownButtonFormField<String>(
                      initialValue: type,
                      items: const [
                        DropdownMenuItem(
                            value: 'RETURN', child: Text('Return')),
                        DropdownMenuItem(
                            value: 'REFUND', child: Text('Refund')),
                        DropdownMenuItem(
                            value: 'DISPUTE', child: Text('Dispute'))
                      ],
                      onChanged: (v) => type = v ?? type),
                  DropdownButtonFormField<int>(
                      isExpanded: true,
                      decoration:
                          const InputDecoration(labelText: 'Item for returns'),
                      items: items
                          .map((x) => DropdownMenuItem<int>(
                              value: x['orderItemId'] as int,
                              child: Text('Variant #undefined')))
                          .toList(),
                      onChanged: (v) => itemId = v),
                  TextFormField(
                      initialValue: '1',
                      decoration:
                          const InputDecoration(labelText: 'Return quantity'),
                      keyboardType: TextInputType.number,
                      onChanged: (v) => qty = int.tryParse(v) ?? 0),
                  TextField(
                      controller: amount,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Amount')),
                  TextField(
                      controller: reason,
                      decoration: const InputDecoration(labelText: 'Reason'))
                ]),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(c),
                      child: const Text('Cancel')),
                  FilledButton(
                      onPressed: () {
                        if (double.tryParse(amount.text) != null &&
                            double.parse(amount.text) > 0 &&
                            reason.text.trim().isNotEmpty) {
                          Navigator.pop(c, true);
                        }
                      },
                      child: const Text('Submit'))
                ]));
    if (result == true) {
      try {
        await ref.read(accountRepositoryProvider).createPaymentCase(
            paymentId: payment['paymentId'],
            type: type,
            amount: double.parse(amount.text),
            reason: reason.text.trim(),
            orderItemId: itemId,
            quantity: qty);
        await _load();
      } catch (e) {
        if (mounted) setState(() => error = e.toString());
      }
    }
  }

  Future<void> _cancelOrder() async {
    if (cancelling) return;
    setState(() => cancelling = true);
    try {
      await ref
          .read(authProvider)
          .api
          .post('/api/v1/sales/orders/${widget.id}/cancel');
      await _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => cancelling = false);
    }
  }

  @override
  Widget build(BuildContext c) {
    if (loading) return const Center(child: CircularProgressIndicator());
    if (error != null) return StatePanel(message: error!, retry: _load);
    final o = order!;
    return ListView(padding: const EdgeInsets.all(16), children: [
      Text('Order #${o['orderId']}',
          style: Theme.of(c).textTheme.headlineSmall),
      Text('Status: ${o['status']}'),
      Text('Total: ₫${o['totalAmount']}'),
      const Divider(),
      Text('Items', style: Theme.of(c).textTheme.titleLarge),
      ...items.map((x) => ListTile(
          title: Text('Variant #${x['variantId']} × ${x['quantity']}'),
          subtitle: Text('Unit price: ${x['unitPrice']}'))),
      Text('Payments', style: Theme.of(c).textTheme.titleLarge),
      ...payments.map((x) => ListTile(
          title: Text('${x['method']} · ${x['status']}'),
          subtitle: Text('₫${x['amount']}'))),
      if (isCustomer &&
          ['PENDING', 'CONFIRMED'].contains(o['status']) &&
          !payments.any((payment) =>
              ['SUCCESS', 'PAID', 'REFUNDED'].contains(payment['status'])))
        OutlinedButton(
            onPressed: cancelling ? null : _cancelOrder,
            child: const Text('Cancel order')),
      if (payments.isNotEmpty)
        OutlinedButton(
            onPressed: _caseForm, child: const Text('Create payment case')),
      Text('Status history', style: Theme.of(c).textTheme.titleLarge),
      ...history.map((x) => ListTile(
          title: Text('${x['fromStatus']} → ${x['toStatus']}'),
          subtitle: Text('${x['reason'] ?? ''} · ${x['createdAt'] ?? ''}'))),
      Text('Payment cases', style: Theme.of(c).textTheme.titleLarge),
      ...cases.map((x) => ListTile(
          onTap: () => Navigator.push(
              context,
              MaterialPageRoute(
                  builder: (_) =>
                      WorkflowPage('Activity', caseId: x['caseId']))),
          title: Text('${x['type']} · ${x['status']}'),
          subtitle: Text(x['reason'] ?? '')))
    ]);
  }
}

class OrdersScreen extends ConsumerWidget {
  const OrdersScreen({super.key});
  @override
  Widget build(BuildContext c, WidgetRef ref) {
    final u = ref.watch(authProvider).session?.user;
    return FutureBuilder<Customer?>(
        future: u == null
            ? null
            : ref.read(accountRepositoryProvider).customer(u.userId),
        builder: (c, s) {
          if (s.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          if (s.hasError || s.data == null) {
            return StatePanel(
                message: s.error?.toString() ?? 'No customer profile found');
          }
          return FutureBuilder<List<Order>>(
              future: ref.read(accountRepositoryProvider).orders(s.data!.id),
              builder: (c, d) {
                if (d.connectionState != ConnectionState.done) {
                  return const Center(child: CircularProgressIndicator());
                }
                if (d.hasError) return StatePanel(message: d.error.toString());
                return ListView(padding: const EdgeInsets.all(16), children: [
                  Text('Order history',
                      style: Theme.of(c).textTheme.headlineSmall),
                  ...d.data!.map((o) => Card(
                      child: ListTile(
                          title: Text('Order #${o.id}'),
                          subtitle: Text('${o.status} · ${o.createdAt}'),
                          trailing: Text('₫${o.total.toStringAsFixed(0)}'),
                          onTap: () => c.push('/orders/${o.id}'))))
                ]);
              });
        });
  }
}
