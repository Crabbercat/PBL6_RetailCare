import 'package:dio/dio.dart';
import '../../../admin/purchase_orders.dart';
import '../../../admin/workflows.dart';
import '../../../auth/verification.dart';
import '../../../../shared/choices.dart' show ChoiceField, Choice;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../auth/auth.dart';
import '../../data/account_repository.dart';
import '../../../../app/theme.dart';
import '../../../../shared/format.dart';
import '../../../../shared/models/models.dart';
import '../../../../shared/status_pill.dart';
import '../../../catalog/catalog.dart' show catalogProvider;
import '../widgets/state_panel.dart';

String? notificationTarget(String message) {
  final m = RegExp(
          r'^(Order|\u0110\u01a1n h\u00e0ng|Repair|Phi\u1ebfu s\u1eeda ch\u1eefa)\s*#(\d+)\b',
          caseSensitive: false)
      .firstMatch(message.trim());
  if (m == null) return null;
  return ['r', 'p'].contains(m[1]![0].toLowerCase())
      ? '/repair?repair=${m[2]}'
      : '/orders/${m[2]}';
}

final unreadProvider =
    FutureProvider.autoDispose.family<int, int>((ref, id) async {
  final rows = await ref.watch(accountRepositoryProvider).notifications(id);
  return rows.where((n) => !n.read).length;
});

class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});
  @override
  ConsumerState<NotificationsScreen> createState() => _NotificationsState();
}

class _NotificationsState extends ConsumerState<NotificationsScreen> {
  bool unreadOnly = false, busy = false;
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
      if (mounted) {
        setState(() {
          ref.invalidate(unreadProvider(u.userId));
          items = value;
          error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    }
  }

  Future<void> change(AppNotification n, bool remove) async {
    if (busy) return;
    if (remove &&
        await showDialog<bool>(
                context: context,
                builder: (c) => AlertDialog(
                        title: const Text('Delete this notification?'),
                        actions: [
                          TextButton(
                              onPressed: () => Navigator.pop(c),
                              child: const Text('Cancel')),
                          FilledButton(
                              onPressed: () => Navigator.pop(c, true),
                              child: const Text('Delete'))
                        ])) !=
            true) {
      return;
    }
    if (!mounted) return;
    setState(() => busy = true);
    try {
      final repo = ref.read(accountRepositoryProvider);
      if (remove) {
        await repo.deleteNotification(n.id);
      } else {
        await repo.markRead(n.id);
      }
      if (mounted) await _load();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Unable to update notification.')));
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext c) {
    if (error != null) return StatePanel(message: error!, retry: _load);
    if (items == null) return const Center(child: CircularProgressIndicator());
    final unread = items!.where((n) => !n.read).toList();
    final visible = unreadOnly ? unread : items!;
    return ListView(padding: const EdgeInsets.all(16), children: [
      Text('Notifications', style: Theme.of(c).textTheme.headlineSmall),
      SwitchListTile(
          title: const Text('Unread only'),
          subtitle: Text('${unread.length} unread'),
          value: unreadOnly,
          onChanged: (v) => setState(() => unreadOnly = v)),
      if (busy) const LinearProgressIndicator(),
      if (visible.isEmpty) const Center(child: Text('You are all caught up')),
      for (final n in visible)
        Card(
            child: ListTile(
                onTap: busy
                    ? null
                    : () async {
                        final target = notificationTarget(n.message);
                        if (!n.read) await change(n, false);
                        if (c.mounted && target != null) c.push(target);
                      },
                title: Text(n.message,
                    style: TextStyle(
                        fontWeight:
                            n.read ? FontWeight.normal : FontWeight.bold)),
                subtitle: Text(
                    '${n.read ? "Read" : "New"} · ${orderTime(n.createdAt)}'),
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                  if (!n.read)
                    IconButton(
                        tooltip: 'Mark read',
                        onPressed: busy ? null : () => change(n, false),
                        icon: const Icon(Icons.done)),
                  IconButton(
                      tooltip: 'Delete',
                      onPressed: busy ? null : () => change(n, true),
                      icon: const Icon(Icons.delete_outline))
                ])))
    ]);
  }
}

final contactsProvider = FutureProvider.autoDispose((ref) async => (await ref
        .watch(authProvider)
        .api
        .get<Map<String, dynamic>>('/api/v1/identity/auth/contacts'))
    .data);

String _dates(Warranty w) =>
    '${w.startDate?.split('T').first ?? '—'} – ${w.endDate?.split('T').first ?? '—'}';

class AssetsScreen extends ConsumerStatefulWidget {
  const AssetsScreen({super.key});
  @override
  ConsumerState<AssetsScreen> createState() => _AssetsState();
}

class _AssetsState extends ConsumerState<AssetsScreen> {
  final serial = TextEditingController();
  List<ProductUnit>? units;
  List<Warranty> warranties = [];
  Warranty? found;
  String? error, lookupError;
  bool looking = false;
  String filter = '';
  String coverage(Warranty w) {
    final today = DateTime.now()
        .toUtc()
        .add(const Duration(hours: 7))
        .toIso8601String()
        .split('T')
        .first;
    return w.status != 'VOIDED' &&
            w.endDate != null &&
            w.endDate!.split('T').first.compareTo(today) < 0
        ? 'EXPIRED'
        : w.status;
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final repo = ref.read(accountRepositoryProvider);
    setState(() => error = null);
    try {
      final customer =
          await repo.customer(ref.read(authProvider).session!.user.userId);
      if (customer == null) throw Exception('No customer profile found.');
      final values = await Future.wait(
          [repo.units(customer.id), repo.warranties(customer.id)]);
      if (!mounted) return;
      setState(() {
        units = values[0] as List<ProductUnit>;
        warranties = values[1] as List<Warranty>;
      });
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    }
  }

  Future<void> _lookUp() async {
    final value = serial.text.trim();
    if (value.isEmpty || looking) return;
    setState(() {
      looking = true;
      lookupError = null;
      found = null;
    });
    try {
      final result = await ref.read(accountRepositoryProvider).warranty(value);
      if (mounted) setState(() => found = result);
    } catch (e) {
      if (mounted) {
        final code = e is DioException ? e.response?.statusCode : null;
        setState(() => lookupError = code == 403 || code == 404
            ? 'No warranty found for this serial number on your account.'
            : errorText(e));
      }
    } finally {
      if (mounted) setState(() => looking = false);
    }
  }

  @override
  Widget build(BuildContext c) {
    final customer = ref.watch(authProvider).session?.user.roleId == 4;
    final catalog = ref.watch(catalogProvider).valueOrNull ?? const <Product>[];
    final title = Theme.of(c).textTheme.titleMedium;
    return ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          Text('My devices & warranties',
              style: Theme.of(c).textTheme.headlineSmall),
          const SizedBox(height: 16),
          Text('Look up a warranty', style: title),
          const SizedBox(height: 8),
          TextField(
              controller: serial,
              onSubmitted: (_) => _lookUp(),
              decoration: InputDecoration(
                  labelText: 'Serial number',
                  suffixIcon: IconButton(
                      tooltip: 'Check warranty',
                      onPressed: looking ? null : _lookUp,
                      icon: const Icon(Icons.search_rounded)))),
          if (lookupError != null)
            Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(lookupError!,
                    style: TextStyle(color: Theme.of(c).colorScheme.error))),
          if (found != null) _warranty(found!),
          const SizedBox(height: 22),
          Text('Registered devices', style: title),
          if (customer)
            Wrap(spacing: 8, children: [
              for (final e in {
                '': 'All',
                'ACTIVE': 'Active',
                'EXPIRED': 'Expired'
              }.entries)
                ChoiceChip(
                    label: Text(e.value),
                    selected: filter == e.key,
                    onSelected: (_) => setState(() => filter = e.key))
            ]),
          const SizedBox(height: 8),
          if (error != null)
            StatePanel(message: error!, retry: _load)
          else if (units == null)
            const LinearProgressIndicator()
          else if (filter != '' &&
              !warranties.any((w) => coverage(w) == filter))
            const Text('No matching coverage.')
          else if (units!.isEmpty)
            const Text('No registered devices.')
          else
            for (final unit in units!)
              if (filter == '' ||
                  warranties
                      .any((w) => w.unitId == unit.id && coverage(w) == filter))
                Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Card(
                        child: Column(children: [
                      ListTile(
                          leading: const Icon(Icons.devices_other_outlined,
                              color: AppTheme.primary),
                          title: Text(unit.serial),
                          subtitle: customer
                              ? Text(catalog
                                      .where(
                                          (p) => p.variantId == unit.variantId)
                                      .firstOrNull
                                      ?.name ??
                                  'Device #${unit.id}')
                              : Text('Order item #${unit.orderItemId}'),
                          trailing: StatusPill.status(unit.status)),
                      for (final w in warranties)
                        if (w.unitId == unit.id &&
                            (filter == '' || coverage(w) == filter))
                          _warranty(w),
                      if (customer)
                        Wrap(children: [
                          TextButton.icon(
                              icon: const Icon(Icons.history),
                              label: const Text('Repair history'),
                              onPressed: () =>
                                  c.push('/repair?history=${unit.id}')),
                          if (unit.variantId != null)
                            TextButton.icon(
                                icon: const Icon(Icons.build_outlined),
                                label: const Text('Request repair'),
                                onPressed: () =>
                                    c.push('/repair?unit=${unit.id}'))
                        ]),
                      if (!warranties.any((w) => w.unitId == unit.id))
                        const ListTile(title: Text('No warranty found'))
                    ])))
        ]);
  }

  Widget _warranty(Warranty w) => ListTile(
      leading: const Icon(Icons.verified_user_outlined),
      title: Text(w.type.isEmpty ? 'Standard warranty' : w.type),
      subtitle: Text(_dates(w)),
      trailing: StatusPill.status(coverage(w)));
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
  bool ready = false;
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
      if (!mounted) return;
      if (value == null) {
        setState(() {
          email.text = u.email;
          ready = true;
        });
        return;
      }
      ready = true;
      customer = value;
      name.text = value.name;
      phone.text = value.phone;
      address.text = value.address;
      email.text = value.email;
      if (mounted) setState(() {});
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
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
    if (!ready) return;
    setState(() {
      saving = true;
      error = null;
      message = null;
    });
    try {
      customer = await ref.read(accountRepositoryProvider).saveCustomer(
          Customer(
              id: customer?.id ?? 0,
              userId: ref.read(authProvider).session!.user.userId,
              name: name.text.trim(),
              phone: phone.text.trim(),
              address: address.text.trim(),
              email: email.text.trim()));
      if (mounted) setState(() => message = 'Profile saved.');
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Widget _menu(IconData icon, String title, String path) =>
      _item(icon, title, () => context.push(path));

  Widget _item(IconData icon, String title, VoidCallback open) => ListTile(
      leading: Icon(icon, color: AppTheme.primary),
      title: Text(title),
      trailing: const Icon(Icons.chevron_right),
      onTap: open);

  Widget _page(IconData icon, String title, Widget page) =>
      _item(icon, title, () async {
        await Navigator.of(context)
            .push(MaterialPageRoute(builder: (_) => page));
        if (mounted) ref.invalidate(contactsProvider);
      });

  Widget _group(String title, List<Widget> rows) =>
      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const SizedBox(height: 20),
        Text(title, style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 8),
        Card(
            clipBehavior: Clip.antiAlias,
            child: Column(children: [
              for (final (i, row) in rows.indexed) ...[
                if (i > 0) const Divider(height: 1),
                row
              ]
            ]))
      ]);

  @override
  Widget build(BuildContext c) {
    final user = ref.watch(authProvider).session?.user;
    final initial =
        (user?.username ?? '').isEmpty ? '?' : user!.username[0].toUpperCase();
    return ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          if (user?.roleId == 4) ...[
            Container(
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(
                    color: AppTheme.primary,
                    borderRadius: BorderRadius.circular(20)),
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(user!.username,
                          style: Theme.of(c).textTheme.headlineSmall?.copyWith(
                              color: Colors.white,
                              fontWeight: FontWeight.bold)),
                      Text(user.email,
                          style: const TextStyle(color: Colors.white)),
                      const SizedBox(height: 16),
                      Wrap(spacing: 8, runSpacing: 8, children: [
                        for (final shortcut in [
                          ('Orders', Icons.receipt_long, '/orders'),
                          ('Devices', Icons.devices, '/assets'),
                          ('Repairs', Icons.build_outlined, '/repair')
                        ])
                          FilledButton.tonalIcon(
                              onPressed: () => c.push(shortcut.$3),
                              icon: Icon(shortcut.$2, size: 17),
                              label: Text(shortcut.$1))
                      ])
                    ])),
          ] else
            Row(children: [
              CircleAvatar(
                  radius: 28,
                  backgroundColor: AppTheme.primary,
                  child: Text(initial,
                      style: const TextStyle(
                          color: Colors.white,
                          fontSize: 22,
                          fontWeight: FontWeight.w800))),
              const SizedBox(width: 14),
              Expanded(
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                    Text(user?.username ?? '',
                        style: Theme.of(c).textTheme.titleLarge),
                    Text(user?.email ?? '',
                        maxLines: 1, overflow: TextOverflow.ellipsis)
                  ]))
            ]),
          const SizedBox(height: 16),
          Card(
              clipBehavior: Clip.antiAlias,
              child: Column(children: [
                if (user?.roleId != 4) ...[
                  _menu(
                      Icons.receipt_long_outlined, 'Order history', '/orders'),
                  const Divider(height: 1),
                  _menu(Icons.devices_other_outlined, 'My devices & warranties',
                      '/assets'),
                  const Divider(height: 1),
                ] else ...[
                  _menu(Icons.local_offer_outlined, 'Deals', '/deals'),
                  const Divider(height: 1)
                ],
                _menu(Icons.notifications_none_rounded, 'Notifications',
                    '/notifications')
              ])),
          if (user != null && user.roleId != 4)
            _group('Staff workspace', [
              _menu(Icons.build_outlined, 'Repairs', '/repair'),
              _page(Icons.assignment_return_outlined,
                  'Returns, refunds & disputes', const CasesPage()),
              _page(Icons.local_shipping_outlined, 'Purchase orders',
                  const PurchaseOrdersPage()),
              if (user.roleId == 1) ...[
                _menu(Icons.inventory_2_outlined, 'Catalog & inventory',
                    '/admin/inventory'),
                _menu(Icons.admin_panel_settings_outlined, 'Administration',
                    '/admin'),
                _page(
                    Icons.group_outlined, 'Users & access', const AccessPage())
              ]
            ]),
          const SizedBox(height: 24),
          Text('Contact details', style: Theme.of(c).textTheme.titleMedium),
          const SizedBox(height: 12),
          TextField(
              controller: name,
              decoration: const InputDecoration(labelText: 'Full name')),
          const SizedBox(height: 14),
          TextField(
              controller: phone,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(labelText: 'Phone')),
          const SizedBox(height: 14),
          TextField(
              controller: email,
              keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(labelText: 'Email')),
          const SizedBox(height: 14),
          TextField(
              controller: address,
              decoration: const InputDecoration(labelText: 'Address'),
              maxLines: 2),
          const SizedBox(height: 10),
          ref.watch(contactsProvider).maybeWhen(
              data: (v) => Text(
                  "Email: ${v?['emailVerified'] == true ? 'Verified' : 'Unverified'} · Phone: ${v?['verifiedPhone'] ?? 'Unverified'}"),
              orElse: () => const SizedBox.shrink()),
          if (error != null)
            Text(error!,
                style: TextStyle(color: Theme.of(c).colorScheme.error)),
          if (message != null)
            Text(message!,
                style: TextStyle(color: Theme.of(c).colorScheme.primary)),
          const SizedBox(height: 14),
          FilledButton(
              onPressed: saving || !ready ? null : _save,
              child: Text(saving
                  ? 'Saving...'
                  : customer == null
                      ? 'Create profile'
                      : 'Save changes')),
          _group('Security & help', [
            _page(Icons.mark_email_read_outlined, 'Verify email',
                const VerificationScreen(VerificationMode.email)),
            _page(Icons.sms_outlined, 'Verify phone',
                const VerificationScreen(VerificationMode.phone)),
            _page(
                Icons.devices_rounded, 'Active sessions', const SessionsPage()),
            _menu(Icons.help_outline_rounded, 'Help center', '/support')
          ]),
          const SizedBox(height: 14),
          const SizedBox(height: 10),
          OutlinedButton.icon(
              onPressed: () => ref.read(authProvider).logout(),
              icon: const Icon(Icons.logout_rounded),
              label: const Text('Sign out'))
        ]);
  }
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
  Map? checkout;
  Future<Map?> _checkout(int id) async {
    try {
      return (await ref
              .read(authProvider)
              .api
              .get('/api/v1/sales/checkout/$id'))
          .data as Map;
    } catch (_) {
      return null;
    }
  }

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
        repo.paymentCases(id),
        if (isCustomer) _checkout(id)
      ]);
      if (mounted) {
        setState(() {
          error = null;
          checkout = values.length > 5 ? values[5] as Map? : null;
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
          error = errorText(e);
          loading = false;
        });
      }
    }
  }

  Future<void> _caseForm() async {
    final paid =
        payments.where((p) => ['SUCCESS', 'PAID'].contains(p['status']));
    final payment = (paid.isEmpty ? payments.first : paid.first) as Map;
    Map<int, int>? used = {};
    try {
      for (final row in cases
          .where((x) => x['type'] == 'RETURN' && x['status'] != 'REJECTED')) {
        if (!mounted) return;
        final result = await ref
            .read(authProvider)
            .api
            .get('/api/sales/payment-cases/${row['caseId']}/activity');
        for (final line in result.data['lines'] as List) {
          final id = int.parse(line['order_item_id'].toString());
          used.update(id, (v) => v + int.parse(line['quantity'].toString()),
              ifAbsent: () => int.parse(line['quantity'].toString()));
        }
      }
    } catch (_) {
      used = null;
    }
    if (!mounted) return;
    final sent = await showDialog<bool>(
        context: context,
        builder: (_) => _CaseDialog(
            payment: payment,
            payments: payments,
            cases: cases,
            lines: items,
            used: used,
            order: order!,
            items: [
              for (final x in items)
                Choice(x['orderItemId'], _itemName(x['variantId']),
                    note: 'Quantity: ${x['quantity']}')
            ],
            submit: (paymentId, type, amount, reason, itemId, quantity) => ref
                .read(accountRepositoryProvider)
                .createPaymentCase(
                    paymentId: paymentId,
                    type: type,
                    amount: amount,
                    reason: reason,
                    orderItemId: itemId,
                    quantity: quantity)));
    if (sent == true && mounted) await _load();
  }

  Future<void> _cancelOrder() async {
    if (cancelling) return;
    setState(() => cancelling = true);
    try {
      await ref
          .read(authProvider)
          .api
          .post('/api/v1/sales/orders/${widget.id}/cancel');
      ref.invalidate(catalogProvider); // stock has changed
      await _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(errorText(e))));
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
    final title = Theme.of(c).textTheme.titleMedium;
    Widget section(String text, List<Widget> rows) => Padding(
        padding: const EdgeInsets.only(top: 18),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(text, style: title),
          const SizedBox(height: 8),
          Card(clipBehavior: Clip.antiAlias, child: Column(children: rows))
        ]));
    return RefreshIndicator(
        onRefresh: _load,
        child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
            children: [
              Row(children: [
                Expanded(
                    child: Text('Order #${o['orderId']}',
                        style: Theme.of(c).textTheme.headlineSmall)),
                StatusPill.status('${o['status']}')
              ]),
              const SizedBox(height: 4),
              Text(orderTime(o['createdAt'])),
              if (checkout != null)
                Card(
                    child: ListTile(
                        leading: const Icon(Icons.payments_outlined),
                        title: Text('Checkout: ${checkout!['checkoutStatus']}'),
                        subtitle: Text(
                            "Payment: ${checkout!['paymentStatus'] ?? 'Not initialized'}"),
                        trailing: IconButton(
                            onPressed: _load,
                            tooltip: 'Refresh',
                            icon: const Icon(Icons.refresh)))),
              section('Items', [
                for (final x in items)
                  ListTile(
                      title: Text(_itemName(x['variantId'])),
                      subtitle: Text([
                        '${_price(x['unitPrice'])} × ${x['quantity']}',
                        // Staff need this number to register the sold device.
                        if (!isCustomer) 'Order item #${x['orderItemId']}'
                      ].join(' · '))),
                const Divider(height: 1),
                ListTile(
                    title: const Text('Total'),
                    trailing: Text(_price(o['totalAmount']),
                        style: const TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                            color: AppTheme.primary)))
              ]),
              if (payments.isNotEmpty)
                section('Payment', [
                  for (final x in payments)
                    ListTile(
                        leading: const Icon(Icons.payments_outlined),
                        title: Text(x['method'] == 'COD'
                            ? 'Cash on delivery'
                            : '${x['method']}'.replaceAll('_', ' ')),
                        subtitle: Text(_price(x['amount'])),
                        trailing: StatusPill.status('${x['status']}'))
                ]),
              if (history.isNotEmpty)
                section('Status history', [
                  for (final x in history)
                    ListTile(
                        leading: const Icon(Icons.schedule_rounded),
                        title: Text(x['fromStatus'] == null
                            ? '${x['toStatus']}'
                            : '${x['fromStatus']} → ${x['toStatus']}'),
                        subtitle: Text([
                          if ('${x['reason'] ?? ''}'.isNotEmpty) x['reason'],
                          orderTime(x['createdAt'])
                        ].join('\n')))
                ]),
              if (cases.isNotEmpty)
                section('Returns, refunds & disputes', [
                  for (final x in cases)
                    ListTile(
                        onTap: () async {
                          await Navigator.push(
                              context,
                              MaterialPageRoute(
                                  builder: (_) => CasePage(x as Map)));
                          if (mounted) _load();
                        },
                        title: Text('${x['type']}'),
                        subtitle: Text(x['reason'] ?? ''),
                        trailing: StatusPill.status('${x['status']}'))
                ]),
              const SizedBox(height: 18),
              if (isCustomer &&
                  ['PENDING', 'CONFIRMED'].contains(o['status']) &&
                  !payments.any((payment) => ['SUCCESS', 'PAID', 'REFUNDED']
                      .contains(payment['status'])))
                SizedBox(
                    width: double.infinity,
                    child: OutlinedButton(
                        onPressed: cancelling ? null : _cancelOrder,
                        child: const Text('Cancel order'))),
              if (payments.isNotEmpty) ...[
                const SizedBox(height: 10),
                SizedBox(
                    width: double.infinity,
                    child: OutlinedButton(
                        onPressed: _caseForm,
                        child: const Text('Return, refund or dispute')))
              ]
            ]));
  }

  String _price(Object? value) =>
      value is num ? money(value) : '${value ?? ''}';

  String _itemName(Object? variantId) {
    final products = ref.watch(catalogProvider).valueOrNull ?? const [];
    for (final p in products) {
      if (p.variantId == variantId) return p.name;
    }
    return 'Variant #$variantId';
  }
}

double returnAmount(List lines, int? id, num total, int used, int quantity) {
  final subtotal = lines.fold<num>(0, (sum, l) => sum + (l['subtotal'] as num));
  if (subtotal <= 0 || quantity < 1 || used < 0) return 0;
  num before = 0;
  for (final l in lines) {
    final price = l['subtotal'] as num;
    if (l['orderItemId'] == id) {
      final count = l['quantity'] as int;
      if (used + quantity > count) return 0;
      int cumulative(int n) =>
          ((total * 100).round() * ((before + price * n / count) / subtotal))
              .round();
      return (cumulative(used + quantity) - cumulative(used)) / 100;
    }
    before += price;
  }
  return 0;
}

class _CaseDialog extends StatefulWidget {
  const _CaseDialog(
      {required this.payment,
      required this.payments,
      required this.cases,
      required this.lines,
      required this.used,
      required this.order,
      required this.items,
      required this.submit});
  final Map payment, order;
  final List payments, cases, lines;
  final Map<int, int>? used;
  final List<Choice> items;
  final Future<void> Function(int paymentId, String type, double amount,
      String reason, int? itemId, int quantity) submit;
  @override
  State<_CaseDialog> createState() => _CaseDialogState();
}

class _CaseDialogState extends State<_CaseDialog> {
  final form = GlobalKey<FormState>();
  late Map payment = widget.payment;
  final amount = TextEditingController();
  @override
  void dispose() {
    amount.dispose();
    reason.dispose();
    quantity.dispose();
    super.dispose();
  }

  double get limit {
    final reserved = widget.cases
        .where((x) =>
            x['paymentId'] == payment['paymentId'] &&
            x['type'] == 'REFUND' &&
            x['status'] != 'REJECTED')
        .fold<int>(0, (sum, x) => sum + ((x['amount'] as num) * 100).round());
    return (((payment['amount'] as num) * 100).round() -
            (type == 'REFUND' ? reserved : 0)) /
        100;
  }

  double get value => type == 'RETURN'
      ? returnAmount(widget.lines, itemId, widget.order['totalAmount'],
          widget.used?[itemId] ?? 0, int.tryParse(quantity.text) ?? 0)
      : digitsOf(amount.text).toDouble();
  String? get blocked {
    if (type != 'DISPUTE' && !['SUCCESS', 'PAID'].contains(payment['status']))
      return 'A successful payment is required.';
    if (type == 'RETURN') {
      if (widget.order['status'] != 'COMPLETED')
        return 'Returns are available after delivery.';
      if (widget.used == null)
        return 'Unable to verify previous returns. Refresh and retry.';
      if (value <= 0) return 'Select an item and a valid remaining quantity.';
    }
    if (limit <= 0) return 'No amount remaining.';
    if (value > limit) return 'Amount exceeds payment balance.';
    return null;
  }

  final reason = TextEditingController();
  final quantity = TextEditingController(text: '1');
  late int? itemId = widget.items.firstOrNull?.id;
  late String type = !['SUCCESS', 'PAID'].contains(widget.payment['status'])
      ? 'DISPUTE'
      : widget.order['status'] == 'COMPLETED'
          ? 'RETURN'
          : 'REFUND';
  bool sending = false;
  String? error;

  Future<void> _send() async {
    if (!form.currentState!.validate()) return;
    setState(() {
      sending = true;
      error = null;
    });
    try {
      await widget.submit(payment['paymentId'], type, value, reason.text.trim(),
          itemId, digitsOf(quantity.text));
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
          scrollable: true,
          title: const Text('New request'),
          content: Form(
              key: form,
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                DropdownButtonFormField<int>(
                    initialValue: payment['paymentId'],
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Payment'),
                    items: [
                      for (final p in widget.payments)
                        DropdownMenuItem(
                            value: p['paymentId'] as int,
                            child: Text(
                                '#${p['paymentId']} - ${p['status']} - ${money(p['amount'])}'))
                    ],
                    onChanged: (id) => setState(() => payment = widget.payments
                        .firstWhere((p) => p['paymentId'] == id))),
                const SizedBox(height: 14),
                DropdownButtonFormField<String>(
                    initialValue: type,
                    decoration: const InputDecoration(labelText: 'Type'),
                    items: const [
                      DropdownMenuItem(value: 'RETURN', child: Text('Return')),
                      DropdownMenuItem(value: 'REFUND', child: Text('Refund')),
                      DropdownMenuItem(value: 'DISPUTE', child: Text('Dispute'))
                    ],
                    onChanged: (v) => setState(() => type = v ?? type)),
                if (type == 'RETURN') ...[
                  const SizedBox(height: 14),
                  ChoiceField(
                      label: 'Item to return',
                      choices: widget.items,
                      value: itemId,
                      onChanged: (v) => setState(() => itemId = v)),
                  const SizedBox(height: 14),
                  TextFormField(
                      controller: quantity,
                      onChanged: (_) => setState(() {}),
                      keyboardType: TextInputType.number,
                      validator: (v) => digitsOf(v!) < 1 ? 'At least 1' : null,
                      decoration: const InputDecoration(labelText: 'Quantity'))
                ],
                const SizedBox(height: 14),
                if (type == 'RETURN')
                  Text('Return amount: ${money(value)}')
                else
                  TextFormField(
                      onChanged: (_) => setState(() {}),
                      controller: amount,
                      keyboardType: TextInputType.number,
                      inputFormatters: [MoneyInput()],
                      validator: (v) =>
                          digitsOf(v!) < 1 ? 'Enter an amount above 0' : null,
                      decoration:
                          const InputDecoration(labelText: 'Amount (VND)')),
                const SizedBox(height: 14),
                TextFormField(
                    controller: reason,
                    maxLines: 2,
                    maxLength: 500,
                    validator: (v) => v!.trim().isEmpty ? 'Required' : null,
                    decoration: const InputDecoration(labelText: 'Reason')),
                Text(blocked ?? 'Payment limit: ${money(limit)}'),
                if (error != null)
                  Text(error!,
                      style:
                          TextStyle(color: Theme.of(context).colorScheme.error))
              ])),
          actions: [
            TextButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Cancel')),
            FilledButton(
                onPressed: sending || blocked != null ? null : _send,
                child: const Text('Submit'))
          ]);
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
                message: (s.error == null ? null : errorText(s.error!)) ??
                    'No customer profile found');
          }
          return FutureBuilder<List<Order>>(
              future: ref.read(accountRepositoryProvider).orders(s.data!.id),
              builder: (c, d) {
                if (d.connectionState != ConnectionState.done) {
                  return const Center(child: CircularProgressIndicator());
                }
                if (d.hasError) return StatePanel(message: errorText(d.error!));
                return ListView(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                    children: [
                      Text('Order history',
                          style: Theme.of(c).textTheme.headlineSmall),
                      const SizedBox(height: 12),
                      if (d.data!.isEmpty) const Text('No orders yet.'),
                      for (final o in d.data!)
                        Padding(
                            padding: const EdgeInsets.only(bottom: 10),
                            child: Card(
                                clipBehavior: Clip.antiAlias,
                                child: InkWell(
                                    onTap: () => c.push('/orders/${o.id}'),
                                    child: Padding(
                                        padding: const EdgeInsets.all(16),
                                        child: Column(children: [
                                          Row(children: [
                                            Expanded(
                                                child: Text('Order #${o.id}',
                                                    style: Theme.of(c)
                                                        .textTheme
                                                        .titleMedium)),
                                            StatusPill.status(o.status)
                                          ]),
                                          const SizedBox(height: 8),
                                          Row(children: [
                                            Expanded(
                                                child: Text(
                                                    orderTime(o.createdAt))),
                                            Text(money(o.total),
                                                style: const TextStyle(
                                                    fontSize: 16,
                                                    fontWeight: FontWeight.w800,
                                                    color: AppTheme.primary))
                                          ])
                                        ])))))
                    ]);
              });
        });
  }
}
