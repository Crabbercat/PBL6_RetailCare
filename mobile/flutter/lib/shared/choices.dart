import 'package:flutter/material.dart';
import '../app/theme.dart';
import '../features/catalog/catalog.dart';
import 'format.dart';
import 'models/models.dart';

/// One thing people pick by name instead of typing its ID.
class Choice {
  const Choice(this.id, this.label,
      {this.note = '', this.image, this.price, this.stock, this.active = true});
  final int id;
  final String label, note;
  final String? image;
  final double? price;
  final int? stock;
  final bool active;
}

const _accents = {
  'a': 'àáảãạăằắẳẵặâầấẩẫậ',
  'd': 'đ',
  'e': 'èéẻẽẹêềếểễệ',
  'i': 'ìíỉĩị',
  'o': 'òóỏõọôồốổỗộơờớởỡợ',
  'u': 'ùúủũụưừứửữự',
  'y': 'ỳýỷỹỵ'
};

/// Lower case without Vietnamese accents, so "dong ho" finds "Đồng hồ".
String plain(String text) {
  var out = text.toLowerCase();
  _accents.forEach((letter, marked) {
    for (final mark in marked.split('')) {
      out = out.replaceAll(mark, letter);
    }
  });
  return out;
}

bool matchesWords(String text, String query) {
  final value = plain(text);
  return plain(query).split(' ').every(value.contains);
}

/// Product name and version, without repeating the product name.
List<Choice> variantChoices(List<Product> products) {
  String key(String text) =>
      plain(text).replaceAll(RegExp('[^a-z0-9]+'), ' ').trim();
  String label(Product p) {
    final version = p.variantName ?? '';
    if (version.isEmpty) return p.name;
    return key(version).startsWith(key(p.name))
        ? version
        : '${p.name} – $version';
  }

  final sold = products.where((p) => p.variantId != null).toList();
  final uses = <String, int>{};
  for (final p in sold) {
    uses[label(p)] = (uses[label(p)] ?? 0) + 1;
  }
  return [
    for (final p in sold)
      Choice(
          p.variantId!,
          // The SKU is shown only when two versions would look the same.
          uses[label(p)]! > 1 ? '${label(p)} (${p.sku})' : label(p),
          note: 'SKU: ${p.sku ?? '—'}',
          image: p.image,
          price: p.price,
          stock: p.quantity,
          active: p.active)
  ]..sort((a, b) => a.label.compareTo(b.label));
}

/// Loads the names behind the IDs used by staff screens.
class ChoiceLoader {
  ChoiceLoader(this.api);
  final dynamic api;

  Future<List<Choice>> load(String kind) async {
    if (kind == 'variant') {
      return variantChoices(
          await CatalogRepository(api).products(includeInactive: true));
    }
    final path = switch (kind) {
      'category' => '/api/catalog/categories',
      'product' => '/api/catalog/products',
      'supplier' => '/api/catalog/procurement/suppliers',
      'warehouse' => '/api/inventory/warehouses',
      'customer' => '/api/sales/customers',
      'order' => '/api/sales/orders',
      'payment' => '/api/sales/payments',
      'unit' => '/api/sales/product-units',
      'role' => '/api/v1/identity/roles',
      _ => throw ArgumentError(kind)
    };
    final sales = path.startsWith('/api/sales');
    final rows =
        (await api.get(path, query: sales ? {'size': 100} : null)).data as List;
    return [
      for (final r in rows)
        switch (kind) {
          'customer' => Choice(r['customerId'], '${r['fullname']}',
              note: '${r['phone'] ?? ''}'),
          'order' => Choice(r['orderId'], 'Order #${r['orderId']}',
              note: '${r['status']} · ${money(r['totalAmount'] ?? 0)}'),
          'payment' => Choice(r['paymentId'],
              'Payment #${r['paymentId']} · Order #${r['orderId']}',
              note: '${r['status']} · ${money(r['amount'] ?? 0)}'),
          'unit' =>
            Choice(r['unitId'], '${r['serialNumber']}', note: '${r['status']}'),
          'role' => Choice(r['roleId'], '${r['roleName']}',
              note: '${r['description'] ?? ''}'),
          _ => Choice(r['${kind}_id'], '${r['name']}',
              note: '${r['brand'] ?? r['address'] ?? r['description'] ?? ''}',
              active: r['status'] != 'INACTIVE')
        }
    ];
  }

  Future<Map<String, List<Choice>>> loadAll(Iterable<String> kinds) async {
    final names = kinds.toList();
    final lists = await Future.wait(names.map(load));
    return Map.fromIterables(names, lists);
  }
}

String nameOf(List<Choice>? choices, Object? id, String kind) {
  for (final c in choices ?? const <Choice>[]) {
    if (c.id == id) return c.label;
  }
  return id == null ? '—' : '$kind #$id';
}

/// A searchable list that fills the screen, easier to use on a phone than a
/// long drop-down.
Future<Choice?> pickOne(
        BuildContext context, String title, List<Choice> choices) =>
    Navigator.of(context, rootNavigator: true).push(MaterialPageRoute(
        fullscreenDialog: true, builder: (_) => _Picker(title, choices)));

class _Picker extends StatefulWidget {
  const _Picker(this.title, this.choices);
  final String title;
  final List<Choice> choices;
  @override
  State<_Picker> createState() => _PickerState();
}

class _PickerState extends State<_Picker> {
  String query = '';
  @override
  Widget build(BuildContext context) {
    final shown = widget.choices
        .where((c) => matchesWords('${c.label} ${c.note}', query))
        .toList();
    return Scaffold(
        appBar: AppBar(title: Text(widget.title)),
        body: Column(children: [
          Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
              child: TextField(
                  autofocus: widget.choices.length > 8,
                  onChanged: (v) => setState(() => query = v.trim()),
                  decoration: const InputDecoration(
                      labelText: 'Search',
                      prefixIcon: Icon(Icons.search_rounded)))),
          Expanded(
              child: shown.isEmpty
                  ? const Center(child: Text('Nothing matches your search.'))
                  : ListView.separated(
                      itemCount: shown.length,
                      separatorBuilder: (_, i) => const Divider(height: 1),
                      itemBuilder: (_, i) {
                        final c = shown[i];
                        final facts = [
                          if (c.price != null) money(c.price!),
                          if (c.stock != null) 'In stock: ${c.stock}',
                          if (c.price == null && c.stock == null) c.note
                        ].where((text) => text.isNotEmpty).join(' · ');
                        return ListTile(
                            title: Text(c.label),
                            subtitle: facts.isEmpty ? null : Text(facts),
                            onTap: () => Navigator.pop(context, c));
                      }))
        ]));
  }
}

/// A form field that shows a name and stores its ID.
class ChoiceField extends StatelessWidget {
  const ChoiceField(
      {required this.label,
      required this.choices,
      this.value,
      this.required = true,
      this.onChanged,
      this.onSaved,
      super.key});
  final String label;
  final List<Choice> choices;
  final int? value;
  final bool required;
  final ValueChanged<int?>? onChanged;
  final FormFieldSetter<int>? onSaved;

  @override
  Widget build(BuildContext context) => FormField<int>(
      key: ValueKey('$label-$value'),
      initialValue: value,
      autovalidateMode: AutovalidateMode.onUserInteraction,
      onSaved: onSaved,
      validator: (v) => required && v == null ? 'Required' : null,
      builder: (field) {
        void change(int? id) {
          field.didChange(id);
          onChanged?.call(id);
        }

        return Semantics(
            button: true,
            label: field.value == null ? 'Choose ${label.toLowerCase()}' : null,
            child: InkWell(
                borderRadius: BorderRadius.circular(10),
                onTap: () async {
                  final picked = await pickOne(context, label, choices);
                  if (picked != null) change(picked.id);
                },
                child: InputDecorator(
                    isEmpty: field.value == null,
                    decoration: InputDecoration(
                        labelText: required ? label : '$label (optional)',
                        errorText: field.errorText,
                        suffixIcon: !required && field.value != null
                            ? IconButton(
                                tooltip: 'Clear',
                                onPressed: () => change(null),
                                icon: const Icon(Icons.close_rounded))
                            : const Icon(Icons.unfold_more_rounded)),
                    child: field.value == null
                        ? null
                        : Text(nameOf(choices, field.value, label),
                            style: const TextStyle(color: AppTheme.text)))));
      });
}
