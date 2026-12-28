part of 'admin.dart';

const _salesTables = {
  'customers': 'Customers',
  'orders': 'Orders',
  'payments': 'Payments',
  'payment-cases': 'Payment cases',
  'product-units': 'Product units',
  'warranties': 'Warranties',
  'offers': 'Offers',
  'brands': 'Brands',
  'stores': 'Stores'
};

const _inventoryTables = {
  'inventory': 'Stock',
  'inventory_transactions': 'Stock history',
  'products': 'Products',
  'product_variants': 'Variants',
  'product_prices': 'Prices',
  'categories': 'Categories',
  'warehouses': 'Warehouses',
  'suppliers': 'Suppliers',
  'purchase_orders': 'Purchase orders',
  'purchase_order_items': 'Purchase order items'
};

/// Which list holds the name behind an ID column.
const _kindOf = {
  'category_id': 'category',
  'parent_id': 'category',
  'product_id': 'product',
  'variant_id': 'variant',
  'variantId': 'variant',
  'warehouse_id': 'warehouse',
  'supplier_id': 'supplier',
  'customerId': 'customer',
  'orderId': 'order',
  'paymentId': 'payment',
  'unitId': 'unit'
};

const _namesFor = {
  'orders': ['customer'],
  'product-units': ['customer'],
  'warranties': ['unit'],
  'inventory': ['variant', 'warehouse'],
  'inventory_transactions': ['variant', 'warehouse'],
  'products': ['category'],
  'product_variants': ['variant', 'product'],
  'product_prices': ['variant'],
  'categories': ['category'],
  'purchase_orders': ['supplier'],
  'purchase_order_items': ['variant']
};

const _movements = {
  'IN': 'Stock in',
  'OUT': 'Stock out',
  'SEED_OPENING': 'Opening stock'
};

typedef RowInfo = ({String title, String subtitle, String? status});

/// What a person needs to recognise a record, instead of raw columns.
RowInfo describeRow(String table, Map r, Map<String, List<Choice>> names) {
  String name(String kind, Object? id) =>
      nameOf(names[kind], id, '${kind[0].toUpperCase()}${kind.substring(1)}');
  String join(List<Object?> parts) =>
      parts.where((p) => p != null && '$p'.isNotEmpty && p != '—').join(' · ');
  String day(Object? value) => orderTime(value).split(' ').first;
  final published = r['active'] == false ? 'HIDDEN' : 'PUBLISHED';
  final status = r['status']?.toString();
  return switch (table) {
    'customers' => (
        title: '${r['fullname']}',
        subtitle: join([r['phone'], r['email'], r['address']]),
        status: null
      ),
    'orders' => (
        title: 'Order #${r['orderId']} · ${money(r['totalAmount'] ?? 0)}',
        subtitle: join(
            [name('customer', r['customerId']), orderTime(r['createdAt'])]),
        status: status
      ),
    'payments' => (
        title: 'Payment #${r['paymentId']} · ${money(r['amount'] ?? 0)}',
        subtitle: join(['Order #${r['orderId']}', r['method']]),
        status: status
      ),
    'payment-cases' => (
        title: '#${r['caseId']} · ${r['type']} · ${money(r['amount'] ?? 0)}',
        subtitle: join(['Order #${r['orderId']}', r['reason']]),
        status: status
      ),
    'product-units' => (
        title: '${r['serialNumber']}',
        subtitle: join([
          name('customer', r['customerId']),
          'Order item #${r['orderItemId']}'
        ]),
        status: status
      ),
    'warranties' => (
        title: name('unit', r['unitId']),
        subtitle: join([
          r['type'],
          if (r['startDate'] != null) 'from ${day(r['startDate'])}',
          if (r['endDate'] != null) 'to ${day(r['endDate'])}'
        ]),
        status: status
      ),
    'offers' => (
        title: '${r['name']} · ${r['code']}',
        subtitle: join([
          r['mode'] == 'PERCENT'
              ? '${r['amount']}% off'
              : '${money(r['amount'] ?? 0)} off',
          'min. ${money(r['minimum'] ?? 0)}',
          '${r['used']} / ${r['quota']} used',
          '${r['starts']} – ${r['ends']}'
        ]),
        status: published
      ),
    'brands' || 'stores' => (
        title: '${r['name']}',
        subtitle: join([r['description'], r['hours']]),
        status: published
      ),
    'inventory' => (
        title: name('variant', r['variant_id']),
        subtitle: join([
          '${r['quantity']} in ${name('warehouse', r['warehouse_id'])}',
          if (r['updated_at'] != null) orderTime(r['updated_at'])
        ]),
        status: null
      ),
    'inventory_transactions' => (
        title:
            '${r['type'] == 'OUT' ? '−' : '+'}${r['quantity']} · ${name('variant', r['variant_id'])}',
        subtitle: join([
          _movements[r['type']] ?? r['type'],
          name('warehouse', r['warehouse_id']),
          movementSource(r),
          if (r['created_at'] != null) orderTime(r['created_at'])
        ]),
        status: null
      ),
    'products' => (
        title: '${r['name']}',
        subtitle: join([r['brand'], name('category', r['category_id'])]),
        status: status
      ),
    'product_variants' => (
        title: name('variant', r['variant_id']),
        subtitle: join(['SKU: ${r['sku']}', r['specifications']]),
        status: status
      ),
    'product_prices' => (
        title: name('variant', r['variant_id']),
        subtitle: join([
          money(r['price'] ?? 0),
          if (r['start_at'] != null) 'from ${day(r['start_at'])}',
          if (r['end_at'] != null) 'to ${day(r['end_at'])}'
        ]),
        status: null
      ),
    'categories' => (
        title: '${r['name']}',
        subtitle: join([
          if (r['parent_id'] != null) 'In ${name('category', r['parent_id'])}',
          r['description']
        ]),
        status: null
      ),
    'warehouses' || 'suppliers' => (
        title: '${r['name']}',
        subtitle: join([r['phone'], r['email'], r['address']]),
        status: status
      ),
    'purchase_orders' => (
        title:
            '#${r['purchase_order_id']} · ${name('supplier', r['supplier_id'])}',
        subtitle: money(r['total_amount'] ?? 0),
        status: status
      ),
    'purchase_order_items' => (
        title: name('variant', r['variant_id']),
        subtitle: join([
          'Purchase order #${r['purchase_order_id']}',
          '${money(r['unit_price'] ?? 0)} × ${r['quantity']}'
        ]),
        status: null
      ),
    _ => (title: '${r.values.firstOrNull}', subtitle: '', status: status)
  };
}

String? movementSource(Map row) {
  if (row['order_id'] != null) return 'Customer order #${row['order_id']}';
  final receipt =
      RegExp(r'^receipt:(\d+):').firstMatch('${row['idempotency_key'] ?? ''}');
  return receipt == null ? null : 'Purchase order #${receipt[1]}';
}

/// Drop-downs above the list: a label and the text each row is grouped by.
Map<String, String Function(Map)> _filters(
        String table, Map<String, List<Choice>> names) =>
    {
      if (['inventory', 'inventory_transactions'].contains(table))
        'All warehouses': (r) =>
            nameOf(names['warehouse'], r['warehouse_id'], 'Warehouse'),
      if (table == 'inventory_transactions')
        'All types': (r) => _movements[r['type']] ?? '${r['type']}',
      if (table == 'products')
        'All categories': (r) =>
            nameOf(names['category'], r['category_id'], 'Category'),
      if ([
        'orders',
        'payments',
        'payment-cases',
        'product-units',
        'products',
        'product_variants',
        'purchase_orders'
      ].contains(table))
        'All statuses': (r) => '${r['status'] ?? '—'}'
    };

class AdminDataScreen extends StatelessWidget {
  const AdminDataScreen({super.key});
  @override
  Widget build(BuildContext c) =>
      const _RecordsScreen('Administration', _salesTables);
}

class InventoryScreen extends StatelessWidget {
  const InventoryScreen({super.key});
  @override
  Widget build(BuildContext c) =>
      const _RecordsScreen('Catalog & inventory', _inventoryTables);
}

class _RecordsScreen extends ConsumerStatefulWidget {
  const _RecordsScreen(this.title, this.tables);
  final String title;
  final Map<String, String> tables;
  @override
  ConsumerState<_RecordsScreen> createState() => _RecordsState();
}

class _RecordsState extends ConsumerState<_RecordsScreen> with PageLoader {
  late String table = widget.tables.keys.first;
  List<dynamic> rows = [];
  Map<String, List<Choice>> names = {};
  bool get isInventory => widget.tables.containsKey('inventory');

  @override
  void initState() {
    super.initState();
    reload();
  }

  @override
  Future<void> fetch() async {
    final wanted = table;
    final repo = ref.read(adminRepositoryProvider);
    final values = await Future.wait<dynamic>([
      isInventory ? repo.inventory(wanted) : repo.list(wanted),
      ChoiceLoader(repo.api).loadAll(_namesFor[wanted] ?? const [])
    ]);
    if (wanted != table) return; // another list was chosen meanwhile
    rows = List.of(values[0] as List);
    names = values[1] as Map<String, List<Choice>>;
    if (wanted == 'inventory') {
      String title(Object? r) => describeRow(wanted, r as Map, names).title;
      rows.sort((a, b) => title(a).compareTo(title(b)));
    } else {
      num id(Object? r) =>
          ((r as Map).values.whereType<num>().firstOrNull) ?? 0;
      rows.sort((a, b) => id(b).compareTo(id(a)));
    }
  }

  void _select(String next) {
    setState(() {
      table = next;
      loading = true;
      error = null;
    });
    reload();
  }

  @override
  Widget build(BuildContext c) => Column(children: [
        Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(widget.title, style: Theme.of(c).textTheme.headlineSmall),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                  key: ValueKey(table),
                  initialValue: table,
                  decoration: const InputDecoration(labelText: 'Show'),
                  items: [
                    for (final e in widget.tables.entries)
                      DropdownMenuItem(value: e.key, child: Text(e.value))
                  ],
                  onChanged: (v) {
                    if (v != null && v != table) _select(v);
                  })
            ])),
        Expanded(
            child: page(() => [
                  if (table == 'customers') ...[
                    const InventoryMonitor(),
                    const SizedBox(height: 10)
                  ],
                  if (table.startsWith('inventory'))
                    FilledButton.icon(
                        onPressed: () async {
                          await Navigator.of(context).push(MaterialPageRoute(
                              builder: (_) => const StockTransactionPage()));
                          if (mounted) reload();
                        },
                        icon: const Icon(Icons.swap_vert_rounded),
                        label: const Text('Stock transaction')),
                  if (table.startsWith('purchase_order'))
                    OutlinedButton.icon(
                        onPressed: () async {
                          await Navigator.of(context).push(MaterialPageRoute(
                              builder: (_) => const PurchaseOrdersPage()));
                          if (mounted) reload();
                        },
                        icon: const Icon(Icons.local_shipping_outlined),
                        label: const Text('Create, approve and receive')),
                  RecordControls(table, reload, key: ValueKey('add-$table')),
                  const SizedBox(height: 12),
                  Rows(
                      key: ValueKey(table),
                      rows: rows,
                      table: table,
                      refresh: reload,
                      names: names,
                      filters: _filters(table, names))
                ]))
      ]);
}

class Rows extends StatefulWidget {
  const Rows(
      {required this.rows,
      this.table,
      this.refresh,
      this.names = const {},
      this.filters = const {},
      super.key});
  final String? table;
  final VoidCallback? refresh;
  final List<dynamic> rows;
  final Map<String, List<Choice>> names;
  final Map<String, String Function(Map)> filters;
  @override
  State<Rows> createState() => _RowsState();
}

class _RowsState extends State<Rows> {
  String query = '';
  int limit = 25;
  final chosen = <String, String?>{};

  RowInfo _info(Map row) => widget.table == null
      ? (
          title: '${row['name'] ?? row.entries.first}',
          subtitle: '',
          status: null
        )
      : describeRow(widget.table!, row, widget.names);

  String _value(MapEntry field) {
    final key = '${field.key}', value = field.value;
    if (value == null) return '—';
    final kind = _kindOf[key];
    if (kind != null && widget.names.containsKey(kind)) {
      return '${nameOf(widget.names[kind], value, kind)} (#$value)';
    }
    if (value is String && RegExp('(_at|At|Date)\$').hasMatch(key)) {
      return orderTime(value);
    }
    return '$value';
  }

  @override
  Widget build(BuildContext context) {
    final matches = widget.rows.whereType<Map>().where((row) {
      final info = _info(row);
      return matchesWords(
              '${info.title} ${info.subtitle} ${row.values.join(' ')}',
              query) &&
          widget.filters.entries.every(
              (f) => chosen[f.key] == null || f.value(row) == chosen[f.key]);
    }).toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      TextField(
          decoration: const InputDecoration(
              prefixIcon: Icon(Icons.search), labelText: 'Search'),
          onChanged: (v) => setState(() {
                query = v.trim();
                limit = 25;
              })),
      for (final f in widget.filters.entries)
        Padding(
            padding: const EdgeInsets.only(top: 10),
            child: DropdownButtonFormField<String?>(
                isExpanded: true,
                initialValue: chosen[f.key],
                items: [
                  DropdownMenuItem(value: null, child: Text(f.key)),
                  for (final v
                      in (widget.rows
                          .whereType<Map>()
                          .map(f.value)
                          .toSet()
                          .toList()
                        ..sort()))
                    DropdownMenuItem(value: v, child: Text(v))
                ],
                onChanged: (v) => setState(() {
                      chosen[f.key] = v;
                      limit = 25;
                    }))),
      Padding(
          padding: const EdgeInsets.symmetric(vertical: 10),
          child: Text(matches.isEmpty
              ? 'No matching records.'
              : '${matches.length} records')),
      for (final row in matches.take(limit)) _card(row),
      if (matches.length > limit)
        Center(
            child: TextButton(
                onPressed: () => setState(() => limit += 25),
                child: const Text('Show more')))
    ]);
  }

  Widget _card(Map row) {
    final info = _info(row);
    return Padding(
        key: ObjectKey(row),
        padding: const EdgeInsets.only(bottom: 10),
        child: Card(
            clipBehavior: Clip.antiAlias,
            child: ExpansionTile(
                shape: const Border(),
                title: Text(info.title),
                subtitle: info.subtitle.isEmpty && info.status == null
                    ? null
                    : Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                            if (info.subtitle.isNotEmpty) Text(info.subtitle),
                            if (info.status != null)
                              Padding(
                                  padding: const EdgeInsets.only(top: 6),
                                  child: StatusPill.status(info.status!))
                          ]),
                children: [
                  if (widget.table != null)
                    RecordControls(widget.table!, widget.refresh!, row: row),
                  if (widget.table == 'orders')
                    TextButton.icon(
                        onPressed: () =>
                            context.push('/orders/${row['orderId']}'),
                        icon: const Icon(Icons.open_in_new_rounded),
                        label: const Text('Open order')),
                  for (final field in row.entries)
                    ListTile(
                        dense: true,
                        title: Text(widget.table == null
                            ? '${field.key}'
                            : fieldLabel('${field.key}')),
                        subtitle: SelectableText(_value(field)))
                ])));
  }
}
