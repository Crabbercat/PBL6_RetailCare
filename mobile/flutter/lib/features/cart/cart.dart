import 'dart:convert';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../shared/models/models.dart';

final cartProvider = ChangeNotifierProvider<CartController>(
    (ref) => CartController()..restore());

class CartController extends ChangeNotifier {
  static const storageKey = 'retailcare.cart';
  final items = <CartItem>[];
  Future<void> restore() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(storageKey);
    if (raw == null) return;
    try {
      final list = jsonDecode(raw) as List;
      items.addAll(list.map((x) {
        final entry = Map<String, dynamic>.from(x);
        return CartItem(
            product:
                Product.fromJson(Map<String, dynamic>.from(entry['product'])),
            quantity: entry['quantity'] as int);
      }));
      notifyListeners();
    } catch (_) {
      await prefs.remove(storageKey);
    }
  }

  Future<void> _persist() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
        storageKey,
        jsonEncode(items
            .map((x) => {
                  'quantity': x.quantity,
                  'product': {
                    'id': x.product.id,
                    'product_id': x.product.productId,
                    'name': x.product.name,
                    'price': x.product.price,
                    'quantity': x.product.quantity,
                    'variant_id': x.product.variantId,
                    'brand': x.product.brand,
                    'description': x.product.description,
                    'image': x.product.image,
                    'sku': x.product.sku,
                    'variant_name': x.product.variantName,
                    'specifications': x.product.specifications
                  }
                })
            .toList()));
  }

  int get count => items.fold(0, (s, i) => s + i.quantity);
  double get total =>
      items.fold(0, (s, i) => s + (i.product.price ?? 0) * i.quantity);
  void add(Product p) {
    if (p.variantId == null || p.price == null || p.quantity < 1) return;
    final i =
        items.where((x) => x.product.variantId == p.variantId).firstOrNull;
    if (i == null) {
      items.add(CartItem(product: p));
    } else {
      i.quantity = (i.quantity + 1).clamp(1, p.quantity).toInt();
    }
    notifyListeners();
    _persist();
  }

  void setQuantity(Product p, int quantity) {
    final i =
        items.where((x) => x.product.variantId == p.variantId).firstOrNull;
    if (i == null || p.quantity < 1) return;
    i.quantity = quantity.clamp(1, p.quantity).toInt();
    notifyListeners();
    _persist();
  }

  void remove(Product p) {
    items.removeWhere((x) => x.product.variantId == p.variantId);
    notifyListeners();
    _persist();
  }

  void clear() {
    items.clear();
    notifyListeners();
    _persist();
  }
}

extension CartFirst<T> on Iterable<T> {
  T? get firstOrNull => isEmpty ? null : first;
}
