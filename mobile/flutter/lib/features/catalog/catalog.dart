import 'english.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_client.dart';
import '../../core/storage/session_storage.dart';
import '../../shared/models/models.dart';

final catalogProvider = FutureProvider<List<Product>>(
    (ref) async => CatalogRepository(ApiClient(SessionStorage())).products());
final categoriesProvider = FutureProvider<List<Category>>(
    (ref) async => CatalogRepository(ApiClient(SessionStorage())).categories());

class CatalogRepository {
  CatalogRepository(this.api);
  final ApiClient api;
  Future<List<Category>> categories() async {
    final r = await api.get('/api/catalog/categories');
    return (r.data as List)
        .map((e) => Category.fromJson({
              ...Map<String, dynamic>.from(e),
              'name': categoriesEnglish[e['name']?.toString().toLowerCase()] ??
                  e['name']
            }))
        .toList();
  }

  /// Staff also need the products that customers no longer see.
  Future<List<Product>> products({bool includeInactive = false}) async {
    final responses = await Future.wait([
      api.get('/api/catalog/products'),
      api.get('/api/catalog/product_variants'),
      api.get('/api/catalog/product_prices'),
      api.get('/api/inventory')
    ]);
    final variants = (responses[1].data as List)
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    final prices = (responses[2].data as List)
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    final stock = (responses[3].data as List)
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    final now = DateTime.now().toUtc();
    final activePrices = prices.where((x) {
      final start = DateTime.tryParse(x['start_at']?.toString() ?? '') ??
          DateTime.fromMillisecondsSinceEpoch(0, isUtc: true);
      final end = DateTime.tryParse(x['end_at']?.toString() ?? '') ??
          DateTime.utc(9999, 12, 31);
      return !now.isBefore(start) && now.isBefore(end);
    }).toList()
      ..sort((a, b) {
        final left = DateTime.tryParse(a['start_at']?.toString() ?? '') ??
            DateTime.fromMillisecondsSinceEpoch(0, isUtc: true);
        final right = DateTime.tryParse(b['start_at']?.toString() ?? '') ??
            DateTime.fromMillisecondsSinceEpoch(0, isUtc: true);
        return right.compareTo(left);
      });
    final result = <Product>[];
    for (final raw in (responses[0].data as List)) {
      final p = Map<String, dynamic>.from(raw);
      final pv = variants.where((v) => v['product_id'] == p['product_id']);
      if (pv.isEmpty) {
        result.add(Product.fromJson(p));
        continue;
      }
      // Customers only see variants that are still sold, as on the web.
      for (final v in pv) {
        final active =
            p['status'] != 'INACTIVE' && (v['status'] ?? 'ACTIVE') == 'ACTIVE';
        if (!active && !includeInactive) continue;
        final price = activePrices
            .where(
                (x) => x['variant_id'].toString() == v['variant_id'].toString())
            .cast<Map<String, dynamic>>()
            .firstOrNull;
        final regular = price?['end_at'] == null
            ? null
            : activePrices
                .where((x) =>
                    x['variant_id'] == v['variant_id'] && x['end_at'] == null)
                .firstOrNull;
        final q = stock
            .where(
                (x) => x['variant_id'].toString() == v['variant_id'].toString())
            .fold<int>(
                0,
                (sum, x) =>
                    sum +
                    (x['quantity'] is num
                        ? (x['quantity'] as num).toInt()
                        : int.tryParse(x['quantity']?.toString() ?? '') ?? 0));
        final rawImage = v['image_url']?.toString();
        result.add(Product.fromJson({
          ...p,
          ...v,
          'price': price?['price'],
          if (regular != null &&
              (double.tryParse(regular['price'].toString()) ?? 0) >
                  (double.tryParse((price?['price']).toString()) ??
                      double.infinity))
            'oldPrice': regular['price'],
          'quantity': q,
          'image': rawImage == null || rawImage.isEmpty
              ? null
              : rawImage.startsWith('/products/')
                  ? 'assets$rawImage'
                  : rawImage,
          'id': v['variant_id'],
          'active': active,
          'name': includeInactive ? p['name'] : englishName(p['name'] ?? ''),
          'variant_name': v['name']
        }));
      }
    }
    return result;
  }
}

extension FirstOrNull<T> on Iterable<T> {
  T? get firstOrNull => isEmpty ? null : first;
}
