import 'dart:convert';
import 'dart:math';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../auth/auth.dart';
import '../cart/cart.dart';
import '../catalog/catalog.dart' show catalogProvider;
import '../account/account.dart';
import '../../app/theme.dart';
import '../../shared/action_bar.dart';
import '../../shared/format.dart';
import '../../shared/models/models.dart';

class CheckoutScreen extends ConsumerStatefulWidget {
  const CheckoutScreen({super.key, this.initialCoupon = ''});
  final String initialCoupon;
  @override
  ConsumerState<CheckoutScreen> createState() => _CheckoutState();
}

class _CheckoutState extends ConsumerState<CheckoutScreen> {
  Customer? customer;
  bool loaded = false;
  late String coupon = widget.initialCoupon;
  String method = 'COD';
  String? error;
  bool saving = false;
  String? checkoutKey;
  String? checkoutFingerprint;
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final u = ref.read(authProvider).session?.user;
    if (u == null) return;
    try {
      final v = await ref.read(accountRepositoryProvider).customer(u.userId);
      if (mounted) setState(() => customer = v);
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => loaded = true);
    }
  }

  num? quoted;
  String? quotedFor;
  Future<void> _apply() async {
    final cart = ref.read(cartProvider);
    final key = jsonEncode([
      coupon,
      method,
      for (final i in cart.items) [i.product.variantId, i.quantity]
    ]);
    setState(() {
      saving = true;
      error = null;
      quoted = null;
    });
    try {
      final response = await ref
          .read(authProvider)
          .api
          .dio
          .post('/api/v1/sales/directory/quote', data: {
        'items': [
          for (final i in cart.items)
            {'variantId': i.product.variantId, 'quantity': i.quantity}
        ],
        'paymentMethod': method,
        'coupon': coupon
      });
      if (mounted)
        setState(() {
          quoted = num.parse(response.data.toString());
          quotedFor = key;
        });
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> _submit() async {
    final cart = ref.read(cartProvider);
    if (customer == null || cart.items.isEmpty) return;
    setState(() {
      saving = true;
      error = null;
    });
    try {
      final api = ref.read(authProvider).api;
      final orderItems = cart.items
          .map((item) => {
                'variantId': item.product.variantId,
                'quantity': item.quantity,
              })
          .toList();
      final payload = {
        'items': orderItems,
        'paymentMethod': method,
        if (coupon.isNotEmpty) 'coupon': coupon
      };
      final fingerprint = jsonEncode([customer!.id, payload]);
      if (checkoutFingerprint != fingerprint) {
        checkoutFingerprint = fingerprint;
        checkoutKey = _newCheckoutKey();
      }
      if (coupon.isNotEmpty) {
        final quote =
            await api.dio.post('/api/v1/sales/directory/quote', data: payload);
        if (!mounted) return;
        final confirmed = await showDialog<bool>(
            context: context,
            builder: (c) => AlertDialog(
                    title: const Text('Confirm discount'),
                    content: Text(
                        'Total after discount: ${quote.data is num ? money(quote.data as num) : quote.data}'),
                    actions: [
                      TextButton(
                          onPressed: () => Navigator.pop(c, false),
                          child: const Text('Cancel')),
                      FilledButton(
                          onPressed: () => Navigator.pop(c, true),
                          child: const Text('Place order'))
                    ]));
        if (confirmed != true || !mounted) return;
        payload['expectedTotal'] = quote.data;
      }
      const path = '/api/v1/sales/checkout';
      final response = await api.dio.post(path,
          options: Options(headers: {'Idempotency-Key': checkoutKey}),
          data: payload);
      var checkout = Map<String, dynamic>.from(response.data as Map);
      for (var check = 0;
          mounted && checkout['checkoutStatus'] == 'RESERVING' && check < 8;
          check++) {
        await Future<void>.delayed(const Duration(seconds: 1));
        if (!mounted) return;
        final status = await api.get('$path/${checkout['orderId']}');
        checkout = Map<String, dynamic>.from(status.data as Map);
      }
      if (checkout['checkoutStatus'] == 'INVENTORY_FAILED') {
        checkoutFingerprint = null;
        throw StateError(
            'Could not allocate stock. Check availability before trying again.');
      }
      if (checkout['paymentId'] == null) {
        throw StateError(
            'Stock allocation is still pending. Submit again to check the same order.');
      }
      if (!mounted) return;
      checkoutFingerprint = null;
      cart.clear();
      ref.invalidate(catalogProvider); // stock has changed
      context.go('/orders/${checkout['orderId']}');
    } catch (e) {
      // The backend remains authoritative. Keep the cart and surface the
      // failure; idempotency keys prevent a retry from creating duplicates.
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  String _newCheckoutKey() {
    final random = Random.secure();
    final bytes = List.generate(16, (_) => random.nextInt(256));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    final hex =
        bytes.map((byte) => byte.toRadixString(16).padLeft(2, '0')).join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-'
        '${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
  }

  Widget _section(String title, Widget child) => Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 8),
        Card(child: SizedBox(width: double.infinity, child: child))
      ]));

  Widget _payment(String value, IconData icon, String title, String note) =>
      ListTile(
          selected: method == value,
          leading: Icon(icon),
          title: Text(title),
          subtitle: Text(note),
          trailing: Icon(method == value
              ? Icons.radio_button_checked
              : Icons.radio_button_off),
          onTap: saving ? null : () => setState(() => method = value));

  @override
  Widget build(BuildContext c) {
    final cart = ref.watch(cartProvider);
    final person = customer;
    final estimate = quotedFor ==
            jsonEncode([
              coupon,
              method,
              for (final i in cart.items) [i.product.variantId, i.quantity]
            ])
        ? quoted
        : null;
    if (cart.items.isEmpty)
      return Center(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
        const Text('Your cart is empty.'),
        FilledButton(
            onPressed: () => c.go('/shop'),
            child: const Text('Continue shopping'))
      ]));
    return Column(children: [
      Expanded(
          child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
              children: [
            Text('Checkout', style: Theme.of(c).textTheme.titleLarge),
            const SizedBox(height: 14),
            _section(
                'Shipping information',
                !loaded
                    ? const Padding(
                        padding: EdgeInsets.all(20),
                        child: Center(child: CircularProgressIndicator()))
                    : person == null
                        ? ListTile(
                            leading: const Icon(Icons.person_add_alt),
                            title: const Text('Complete your profile'),
                            subtitle: const Text(
                                'We need a name, phone and address to deliver.'),
                            trailing: const Icon(Icons.chevron_right),
                            onTap: () => c.go('/profile'))
                        : ListTile(
                            leading: const Icon(Icons.location_on_outlined,
                                color: AppTheme.primary),
                            title: Text('${person.name} · ${person.phone}'),
                            subtitle: Text(person.address.isEmpty
                                ? 'No shipping address saved'
                                : person.address),
                            trailing: TextButton(
                                onPressed: () => c.go('/profile'),
                                child: const Text('Edit')))),
            _section(
                'Your items',
                Column(children: [
                  for (final i in cart.items)
                    ListTile(
                        title: Text(i.product.name,
                            maxLines: 2, overflow: TextOverflow.ellipsis),
                        subtitle: Text('Quantity: ${i.quantity}'),
                        trailing: Text(
                            money((i.product.price ?? 0) * i.quantity),
                            style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                                color: AppTheme.text)))
                ])),
            _section(
                'Payment method',
                Column(children: [
                  _payment(
                      'COD',
                      Icons.payments_outlined,
                      'Cash on delivery (mock)',
                      'Pay when you receive the order'),
                  const Divider(height: 1),
                  _payment('BANK_TRANSFER', Icons.account_balance_outlined,
                      'Bank transfer (mock)', 'Items are held while you pay')
                ])),
            TextFormField(
                initialValue: coupon,
                maxLength: 40,
                textCapitalization: TextCapitalization.characters,
                decoration: const InputDecoration(
                    labelText: 'Coupon or voucher (optional)',
                    counterText: '',
                    prefixIcon: Icon(Icons.local_offer_outlined)),
                enabled: !saving,
                onChanged: (v) =>
                    setState(() => coupon = v.trim().toUpperCase())),
            const SizedBox(height: 12),
            OutlinedButton(
                onPressed: saving || coupon.isEmpty ? null : _apply,
                child: const Text('Apply code')),
            if (estimate != null) Text('Before discount: ${money(cart.total)}'),
            const Text(
                'Payment is created as pending. Confirmation requires a payment provider or an enabled development mock webhook.')
          ])),
      if (error != null)
        Container(
            width: double.infinity,
            color: const Color(0xfffee2e2),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child:
                Text(error!, style: const TextStyle(color: Color(0xff991b1b)))),
      ActionBar(
          label: 'Total',
          value: money(estimate ?? cart.total),
          button: FilledButton(
              onPressed: saving || customer == null || cart.items.isEmpty
                  ? null
                  : _submit,
              child: Text(saving ? 'Processing...' : 'Place order')))
    ]);
  }
}
