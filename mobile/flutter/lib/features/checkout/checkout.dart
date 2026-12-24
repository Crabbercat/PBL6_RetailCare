import 'dart:convert';
import 'dart:math';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../auth/auth.dart';
import '../cart/cart.dart';
import '../account/account.dart';
import '../../shared/models/models.dart';

class CheckoutScreen extends ConsumerStatefulWidget {
  const CheckoutScreen({super.key});
  @override
  ConsumerState<CheckoutScreen> createState() => _CheckoutState();
}

class _CheckoutState extends ConsumerState<CheckoutScreen> {
  Customer? customer;
  String coupon = '';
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
      if (mounted) setState(() => error = e.toString());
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
                    content: Text('Total after discount: ${quote.data} VND'),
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
      context.go('/orders/${checkout['orderId']}');
    } catch (e) {
      // The backend remains authoritative. Keep the cart and surface the
      // failure; idempotency keys prevent a retry from creating duplicates.
      if (mounted) setState(() => error = e.toString());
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

  @override
  Widget build(BuildContext c) {
    final cart = ref.watch(cartProvider);
    return Scaffold(
        appBar: AppBar(title: const Text('Checkout')),
        body: ListView(padding: const EdgeInsets.all(20), children: [
          if (error != null) Text(error!),
          Text('Shipping information',
              style: Theme.of(c).textTheme.headlineSmall),
          if (customer == null)
            const Padding(
                padding: EdgeInsets.symmetric(vertical: 20),
                child: CircularProgressIndicator())
          else ...[
            Text(customer!.name,
                style: const TextStyle(fontWeight: FontWeight.bold)),
            Text(customer!.phone),
            Text(customer!.address.isEmpty
                ? 'No shipping address saved'
                : customer!.address),
            Text(customer!.email)
          ],
          const SizedBox(height: 20),
          TextFormField(
              maxLength: 40,
              decoration: const InputDecoration(labelText: 'Coupon or voucher'),
              onChanged: (v) => coupon = v.trim().toUpperCase()),
          DropdownButtonFormField<String>(
              initialValue: method,
              decoration: const InputDecoration(labelText: 'Payment method'),
              items: const [
                DropdownMenuItem(value: 'COD', child: Text('Cash on delivery')),
                DropdownMenuItem(
                    value: 'BANK_TRANSFER', child: Text('Bank transfer'))
              ],
              onChanged: (v) => setState(() => method = v ?? 'COD')),
          const SizedBox(height: 20),
          Text('Total: ₫${cart.total.toStringAsFixed(0)}',
              style: Theme.of(c).textTheme.titleLarge),
          FilledButton(
              onPressed: saving || customer == null || cart.items.isEmpty
                  ? null
                  : _submit,
              child: Text(saving ? 'Processing...' : 'Place order'))
        ]));
  }
}
