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
  String method = 'COD';
  String? error;
  bool saving = false;
  String? checkoutKey;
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
    setState(() => saving = true);
    try {
      final api = ref.read(authProvider).api;
      final key = checkoutKey ??=
          'mobile-${customer!.id}-${cart.items.map((i) => '${i.product.variantId}:${i.quantity}').join('-')}';
      final orderItems = cart.items
          .map((i) => {
                'variantId': i.product.variantId,
                'quantity': i.quantity,
                'unitPrice': i.product.price
              })
          .toList();
      final response = await api.post('/api/sales/orders', data: {
        'customerId': customer!.id,
        'items': orderItems,
        'idempotencyKey': key
      });
      final order = Map<String, dynamic>.from(response.data as Map);
      if (order['status'] == 'PENDING') {
        await api.patch('/api/sales/orders/${order['orderId']}/status',
            data: {'status': 'CONFIRMED'});
      }
      final paymentResponse = await api.post('/api/sales/payments', data: {
        'orderId': order['orderId'],
        'amount': order['totalAmount'],
        'method': method,
        'status': 'PENDING',
        'idempotencyKey': '$key-payment'
      });
      final payment = Map<String, dynamic>.from(paymentResponse.data as Map);
      if (payment['status'] != 'SUCCESS' && payment['status'] != 'PENDING') {
        throw Exception(
            'Payment is ${payment['status'] ?? 'not confirmed'}; the order was not cleared from your cart.');
      }
      cart.clear();
      if (mounted) context.go('/orders/${order['orderId']}');
    } catch (e) {
      // The backend remains authoritative. Keep the cart and surface the
      // failure; idempotency keys prevent a retry from creating duplicates.
      if (mounted) setState(() => error = e.toString());
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext c) {
    final cart = ref.watch(cartProvider);
    if (error != null) {
      return Scaffold(
          appBar: AppBar(title: const Text('Checkout')),
          body: StatePanel(message: error!));
    }
    return Scaffold(
        appBar: AppBar(title: const Text('Checkout')),
        body: ListView(padding: const EdgeInsets.all(20), children: [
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
