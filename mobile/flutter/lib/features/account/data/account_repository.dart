import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/auth.dart';
import '../../../shared/models/models.dart';

class AccountRepository {
  AccountRepository(this.api);
  final dynamic api;
  Future<Customer?> customer(int userId) async {
    final r = await api.get('/api/sales/customers', query: {'size': 100});
    final list = (r.data as List)
        .map((x) => Customer.fromJson(Map<String, dynamic>.from(x)));
    return list.where((x) => x.userId == userId).firstOrNull;
  }

  Future<List<Order>> orders(int id) async {
    final r = await api
        .get('/api/sales/orders', query: {'customerId': id, 'size': 100});
    return (r.data as List)
        .map((x) => Order.fromJson(Map<String, dynamic>.from(x)))
        .toList();
  }

  Future<List<ProductUnit>> units(int id) async {
    final r = await api.get('/api/sales/product-units',
        query: {'customerId': id, 'size': 100});
    return (r.data as List)
        .map((x) => ProductUnit.fromJson(Map<String, dynamic>.from(x)))
        .toList();
  }

  Future<List<Warranty>> warranties(int id) async {
    final r = await api
        .get('/api/sales/warranties', query: {'customerId': id, 'size': 100});
    return (r.data as List)
        .map((x) => Warranty.fromJson(Map<String, dynamic>.from(x)))
        .toList();
  }

  Future<Warranty> warranty(String serial) async => Warranty.fromJson(Map<
      String, dynamic>.from((await api.get(
          '/api/sales/product-units/${Uri.encodeComponent(serial)}/warranty'))
      .data));

  Future<List<AppNotification>> notifications(int id) async {
    final r = await api.get('/api/identity/v1/users/$id/notifications');
    return (r.data as List)
        .map((x) => AppNotification.fromJson(Map<String, dynamic>.from(x)))
        .toList();
  }

  Future<void> markRead(int id) =>
      api.patch('/api/identity/v1/notifications/$id/read');
  Future<void> deleteNotification(int id) =>
      api.delete('/api/identity/v1/notifications/$id');

  Future<Customer> saveCustomer(Customer customer) async {
    final data = {
      'fullname': customer.name,
      'phone': customer.phone,
      'address': customer.address,
      'email': customer.email
    };
    final response = customer.id == 0
        ? await api.post('/api/sales/customers', data: data)
        : await api.put('/api/sales/customers/${customer.id}', data: data);
    return Customer.fromJson(Map<String, dynamic>.from(response.data));
  }

  Future<Map<String, dynamic>> order(int id) async => Map<String, dynamic>.from(
      (await api.get('/api/sales/orders/$id')).data as Map);
  Future<List<dynamic>> orderItems(int id) async =>
      (await api.get('/api/sales/orders/$id/items')).data as List;
  Future<List<dynamic>> orderHistory(int id) async =>
      (await api.get('/api/sales/orders/$id/status-history')).data as List;
  Future<List<dynamic>> orderPayments(int id) async =>
      (await api.get('/api/sales/orders/$id/payments')).data as List;
  Future<List<dynamic>> paymentCases(int id) async =>
      (await api.get('/api/sales/payment-cases/order/$id')).data as List;
  Future<void> createPaymentCase(
          {required int paymentId,
          required String type,
          required double amount,
          required String reason,
          int? orderItemId,
          int? quantity}) =>
      api.post('/api/sales/payment-cases', data: {
        'paymentId': paymentId,
        'type': type,
        'amount': amount,
        'reason': reason,
        if (type == 'RETURN') 'orderItemId': orderItemId,
        if (type == 'RETURN') 'quantity': quantity
      });
}

extension AccountFirst<T> on Iterable<T> {
  T? get firstOrNull => isEmpty ? null : first;
}

final accountRepositoryProvider = Provider<AccountRepository>(
    (ref) => AccountRepository(ref.read(authProvider).api));
