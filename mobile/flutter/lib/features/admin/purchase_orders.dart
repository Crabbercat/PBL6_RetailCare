import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../app/theme.dart';
import '../../shared/choices.dart';
import '../../shared/dialogs.dart';
import '../../shared/format.dart';
import '../../shared/status_pill.dart';
import '../auth/auth.dart';
import '../catalog/catalog.dart' show catalogProvider;

const _orders = '/api/catalog/procurement/purchase-orders';
const _receiving = '/api/catalog/admin/receiving';

/// Same limit as the "Only N left" label customers see.
const lowStockLimit = 5;

/// [warehouseId] is null for a product that was never stocked anywhere.
typedef LowStock = ({int variantId, int? warehouseId, int quantity});

List<LowStock> lowStock(List stock, List<Choice> variants) {
  final levels = <(int, int?), int>{};
  for (final row in stock) {
    final key = (row['variant_id'] as int, row['warehouse_id'] as int?);
    levels[key] = (levels[key] ?? 0) + (row['quantity'] as num).toInt();
  }
  final stocked = levels.keys.map((k) => k.$1).toSet();
  for (final v in variants) {
    if (!stocked.contains(v.id)) levels[(v.id, null)] = 0;
  }
  final inactive = {
    for (final v in variants)
      if (!v.active) v.id
  };
  return [
    for (final e in levels.entries)
      if (e.value <= lowStockLimit && !inactive.contains(e.key.$1))
        (variantId: e.key.$1, warehouseId: e.key.$2, quantity: e.value)
  ]..sort((a, b) => a.quantity - b.quantity);
}

class PurchaseOrdersPage extends ConsumerStatefulWidget {
  const PurchaseOrdersPage({super.key});
  @override
  ConsumerState<PurchaseOrdersPage> createState() => _PurchaseOrdersState();
}

class _PurchaseOrdersState extends ConsumerState<PurchaseOrdersPage>
    with PageLoader {
  List orders = [];
  List<LowStock> low = [];
  Map<String, List<Choice>> names = {};
  bool showAllLow = false;

  @override
  void initState() {
    super.initState();
    reload();
  }

  @override
  Future<void> fetch() async {
    final api = ref.read(authProvider).api;
    final values = await Future.wait<dynamic>([
      api.get(_orders),
      api.get('/api/inventory'),
      ChoiceLoader(api).loadAll(['supplier', 'warehouse', 'variant'])
    ]);
    orders = values[0].data as List;
    names = values[2] as Map<String, List<Choice>>;
    low = lowStock(values[1].data as List, names['variant']!);
  }

  Future<void> _open(Widget page) async {
    final id = await Navigator.of(context)
        .push<int>(MaterialPageRoute(builder: (_) => page));
    if (id != null && mounted) {
      await Navigator.of(context)
          .push(MaterialPageRoute(builder: (_) => PurchaseOrderPage(id)));
    }
    if (mounted) reload();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: const Text('Purchase orders')),
      body: page(() => [
            FilledButton.icon(
                onPressed: () => _open(NewPurchaseOrderPage(names)),
                icon: const Icon(Icons.add_rounded),
                label: const Text('New purchase order')),
            const SizedBox(height: 14),
            if (low.isNotEmpty)
              Card(
                  clipBehavior: Clip.antiAlias,
                  child: ExpansionTile(
                      shape: const Border(),
                      leading: const Icon(Icons.warning_amber_rounded,
                          color: Color(0xffb45309)),
                      title: Text('Low stock (${low.length})'),
                      subtitle: const Text(
                          '$lowStockLimit or fewer left in a warehouse'),
                      children: [
                        for (final level in showAllLow ? low : low.take(5))
                          ListTile(
                              title: Text(nameOf(names['variant'],
                                  level.variantId, 'Variant')),
                              subtitle: Text(
                                  '${level.warehouseId == null ? 'Not stocked yet' : nameOf(names['warehouse'], level.warehouseId, 'Warehouse')} · ${level.quantity} left'),
                              trailing: TextButton(
                                  onPressed: () => _open(NewPurchaseOrderPage(
                                      names,
                                      first: level)),
                                  child: const Text('Order more'))),
                        if (low.length > 5)
                          TextButton(
                              onPressed: () =>
                                  setState(() => showAllLow = !showAllLow),
                              child: Text(showAllLow
                                  ? 'Show less'
                                  : 'Show all ${low.length}'))
                      ])),
            const SizedBox(height: 14),
            if (orders.isEmpty) const Text('No purchase orders yet.'),
            for (final o in orders)
              Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Card(
                      clipBehavior: Clip.antiAlias,
                      child: ListTile(
                          title: Text(
                              '#${o['purchase_order_id']} · ${nameOf(names['supplier'], o['supplier_id'], 'Supplier')}'),
                          subtitle: Text(money(o['total_amount'] ?? 0)),
                          trailing: StatusPill.status('${o['status']}'),
                          onTap: () => _open(
                              PurchaseOrderPage(o['purchase_order_id'])))))
          ]));
}

class _Line {
  _Line(this.variant);
  final Choice variant;
  final quantity = TextEditingController(text: '1');
  final price = TextEditingController();
  int get count => int.tryParse(quantity.text) ?? 0;
  int get unitPrice => digitsOf(price.text);
}

class NewPurchaseOrderPage extends ConsumerStatefulWidget {
  const NewPurchaseOrderPage(this.names, {this.first, super.key});
  final Map<String, List<Choice>> names;
  final LowStock? first;
  @override
  ConsumerState<NewPurchaseOrderPage> createState() => _NewOrderState();
}

class _NewOrderState extends ConsumerState<NewPurchaseOrderPage> {
  final form = GlobalKey<FormState>();
  final lines = <_Line>[];
  int? supplier;
  late int? warehouse = widget.first?.warehouseId;
  bool saving = false;
  String? error;

  List<Choice> get variants => widget.names['variant']!;
  int get total =>
      lines.fold(0, (sum, line) => sum + line.count * line.unitPrice);

  @override
  void initState() {
    super.initState();
    final id = widget.first?.variantId;
    lines.addAll(variants.where((v) => v.id == id).map(_Line.new));
  }

  Future<void> _add() async {
    final used = lines.map((line) => line.variant.id).toSet();
    final picked = await pickOne(context, 'Add product',
        variants.where((v) => v.active && !used.contains(v.id)).toList());
    if (picked != null && mounted) setState(() => lines.add(_Line(picked)));
  }

  Future<void> _create() async {
    if (!form.currentState!.validate()) return;
    if (lines.isEmpty) {
      setState(() => error = 'Add at least one product to the order.');
      return;
    }
    setState(() {
      saving = true;
      error = null;
    });
    try {
      final order = await ref.read(authProvider).api.post(_orders, data: {
        'supplierId': supplier,
        'warehouseId': warehouse,
        'items': [
          for (final line in lines)
            {
              'variantId': line.variant.id,
              'quantity': line.count,
              'unitPrice': line.unitPrice
            }
        ]
      });
      if (!mounted) return;
      showMessage(context, 'Purchase order created. It waits for approval.');
      Navigator.pop(context, order.data['purchase_order_id'] as int?);
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: const Text('New purchase order')),
      body: Form(
          key: form,
          // Not a lazy list: every field must exist to be validated.
          child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    ChoiceField(
                        label: 'Supplier',
                        choices: widget.names['supplier']!
                            .where((s) => s.active)
                            .toList(),
                        value: supplier,
                        onChanged: (v) => supplier = v),
                    const SizedBox(height: 14),
                    ChoiceField(
                        label: 'Receiving warehouse',
                        choices: widget.names['warehouse']!
                            .where((w) => w.active)
                            .toList(),
                        value: warehouse,
                        onChanged: (v) => warehouse = v),
                    const SizedBox(height: 20),
                    Text('Products',
                        style: Theme.of(context).textTheme.titleMedium),
                    const SizedBox(height: 8),
                    for (final line in lines)
                      Padding(
                          key: ObjectKey(line),
                          padding: const EdgeInsets.only(bottom: 10),
                          child: _lineCard(line)),
                    OutlinedButton.icon(
                        onPressed: _add,
                        icon: const Icon(Icons.add_rounded),
                        label: const Text('Add product')),
                    const SizedBox(height: 20),
                    Row(children: [
                      const Expanded(child: Text('Order total')),
                      Text(money(total),
                          style: const TextStyle(
                              fontSize: 20,
                              fontWeight: FontWeight.w800,
                              color: AppTheme.primary))
                    ]),
                    if (error != null)
                      Padding(
                          padding: const EdgeInsets.only(top: 10),
                          child: Text(error!,
                              style: TextStyle(
                                  color: Theme.of(context).colorScheme.error))),
                    const SizedBox(height: 14),
                    FilledButton(
                        onPressed: saving ? null : _create,
                        child: Text(saving ? 'Creating...' : 'Create order'))
                  ]))));

  Widget _lineCard(_Line line) {
    final selling = line.variant.price;
    return Card(
        child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 6, 6, 14),
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(
                    child: Text(line.variant.label,
                        style: const TextStyle(
                            color: AppTheme.text,
                            fontWeight: FontWeight.w700))),
                IconButton(
                    tooltip: 'Remove product',
                    onPressed: () => setState(() => lines.remove(line)),
                    icon: const Icon(Icons.close_rounded))
              ]),
              Text(
                  'Selling price: ${selling == null ? 'not set' : money(selling)} · In stock: ${line.variant.stock}'),
              const SizedBox(height: 10),
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                SizedBox(
                    width: 90,
                    child: TextFormField(
                        controller: line.quantity,
                            autovalidateMode:
                                AutovalidateMode.onUserInteraction,
                        keyboardType: TextInputType.number,
                        inputFormatters: [
                          FilteringTextInputFormatter.digitsOnly
                        ],
                        decoration:
                            const InputDecoration(labelText: 'Quantity'),
                        validator: (_) => line.count < 1 ? 'Min. 1' : null,
                        onChanged: (_) => setState(() {}))),
                const SizedBox(width: 10),
                Expanded(
                    child: Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: TextFormField(
                            controller: line.price,
                                autovalidateMode:
                                    AutovalidateMode.onUserInteraction,
                            keyboardType: TextInputType.number,
                            inputFormatters: [MoneyInput()],
                            decoration: const InputDecoration(
                                labelText: 'Unit price (VND)'),
                            validator: (v) =>
                                (v ?? '').isEmpty ? 'Required' : null,
                            onChanged: (_) => setState(() {}))))
              ]),
              if (selling != null &&
                  line.unitPrice > 0 &&
                  line.unitPrice >= selling)
                const Padding(
                    padding: EdgeInsets.only(top: 6),
                    child: Text('Unit price is not below the selling price',
                        style: TextStyle(color: Color(0xffb45309)))),
              const SizedBox(height: 6),
              Text('Line total: ${money(line.count * line.unitPrice)}')
            ])));
  }
}

class PurchaseOrderPage extends ConsumerStatefulWidget {
  const PurchaseOrderPage(this.id, {super.key});
  final int id;
  @override
  ConsumerState<PurchaseOrderPage> createState() => _PurchaseOrderState();
}

class _PurchaseOrderState extends ConsumerState<PurchaseOrderPage>
    with PageLoader {
  late Map detail, order;
  Map<String, List<Choice>> names = {};
  int? chosen;

  String get status => '${detail['order']['status']}';
  List get items => detail['items'] as List;
  int? get warehouse => detail['order']['warehouse_id'] ?? chosen;
  String get warehouseName =>
      nameOf(names['warehouse'], warehouse, 'Warehouse');

  @override
  void initState() {
    super.initState();
    reload();
  }

  @override
  Future<void> fetch() async {
    final api = ref.read(authProvider).api;
    final values = await Future.wait<dynamic>([
      api.get('$_receiving/${widget.id}'),
      api.get(_orders),
      ChoiceLoader(api).loadAll(['supplier', 'warehouse', 'variant'])
    ]);
    detail = values[0].data as Map;
    order = (values[1].data as List)
        .firstWhere((o) => o['purchase_order_id'] == widget.id) as Map;
    names = values[2] as Map<String, List<Choice>>;
  }

  Future<void> _post(Map<String, dynamic> data) =>
      ref.read(authProvider).api.post('$_receiving/${widget.id}', data: data);

  Future<void> _decide(String action) async {
    final approve = action == 'APPROVE';
    if (!await confirm(
        context, approve ? 'Approve this order?' : 'Reject this order?',
        action: approve ? 'Approve' : 'Reject')) {
      return;
    }
    await run(() async {
      if (status == 'DRAFT') await _post({'action': 'SUBMIT'});
      await _post({'action': action});
    }, approve ? 'Order approved.' : 'Order rejected.');
  }

  Future<void> _receive() async {
    final target = warehouse;
    if (target == null) {
      showMessage(context, 'Choose the receiving warehouse first.');
      return;
    }
    if (!await confirm(context, 'Receive this order?',
        text: 'All products are added to $warehouseName.', action: 'Receive')) {
      return;
    }
    await run(() async {
      for (final item in items) {
        final received = (item['received'] as num).toInt();
        final left = (item['ordered'] as num).toInt() - received;
        if (left < 1) continue;
        // The key repeats when the same receipt is retried, so stock is
        // added only once.
        await _post({
          'action': 'RECEIVE',
          'variantId': item['variant_id'],
          'warehouseId': target,
          'quantity': left,
          'receiptKey': 'app:${widget.id}:${item['variant_id']}:$received'
        });
      }
    }, 'Order received. Stock was added to $warehouseName.');
    ref.invalidate(catalogProvider); // the shop shows the new stock
  }

  @override
  Widget build(BuildContext context) {
    final role = ref.read(authProvider).session?.user.roleId ?? 4;
    final title = Theme.of(context).textTheme.titleMedium;
    return Scaffold(
        appBar: AppBar(title: Text('Purchase order #${widget.id}')),
        body: page(() => [
              Card(
                  child: Column(children: [
                ListTile(
                    title: const Text('Status'),
                    trailing: StatusPill.status(status)),
                ListTile(
                    title: const Text('Supplier'),
                    subtitle: Text(nameOf(
                        names['supplier'], order['supplier_id'], 'Supplier'))),
                ListTile(
                    title: const Text('Receiving warehouse'),
                    subtitle:
                        Text(warehouse == null ? 'Not chosen' : warehouseName)),
                ListTile(
                    title: const Text('Created by'),
                    subtitle: Text(order['created_by'] == null
                        ? '—'
                        : 'User #${order['created_by']}'))
              ])),
              const SizedBox(height: 18),
              Text('Products', style: title),
              const SizedBox(height: 8),
              Card(
                  child: Column(children: [
                for (final item in items)
                  ListTile(
                      title: Text(nameOf(
                          names['variant'], item['variant_id'], 'Variant')),
                      subtitle: Text([
                        if (item['line_total'] != null)
                          '${money((item['line_total'] as num) / (item['ordered'] as num))} × ${item['ordered']}'
                        else
                          'Quantity: ${item['ordered']}',
                        'Received: ${item['received']}'
                      ].join('\n')),
                      trailing: item['line_total'] == null
                          ? null
                          : Text(money(item['line_total']))),
                const Divider(height: 1),
                ListTile(
                    title: const Text('Order total'),
                    trailing: Text(money(order['total_amount'] ?? 0),
                        style: const TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                            color: AppTheme.primary)))
              ])),
              const SizedBox(height: 14),
              if (['DRAFT', 'SUBMITTED'].contains(status))
                if (role <= 2)
                  Row(children: [
                    Expanded(
                        child: OutlinedButton(
                            onPressed: busy ? null : () => _decide('REJECT'),
                            child: const Text('Reject'))),
                    const SizedBox(width: 10),
                    Expanded(
                        child: FilledButton(
                            onPressed: busy ? null : () => _decide('APPROVE'),
                            child: const Text('Approve')))
                  ])
                else
                  const Text('Waiting for a manager to approve.'),
              if (['APPROVED', 'PARTIAL'].contains(status)) ...[
                if (detail['order']['warehouse_id'] == null) ...[
                  ChoiceField(
                      label: 'Receiving warehouse',
                      choices:
                          names['warehouse']!.where((w) => w.active).toList(),
                      value: chosen,
                      onChanged: (v) => setState(() => chosen = v)),
                  const SizedBox(height: 10)
                ],
                FilledButton(
                    onPressed: busy ? null : _receive,
                    child: Text(warehouse == null
                        ? 'Receive order'
                        : 'Receive into $warehouseName'))
              ],
              if ((detail['history'] as List).isNotEmpty) ...[
                const SizedBox(height: 18),
                Text('History', style: title),
                for (final h in detail['history'])
                  ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text([
                        h['action'],
                        if (h['variant_id'] != null)
                          '${h['quantity']} × ${nameOf(names['variant'], h['variant_id'], 'Variant')}'
                      ].join(' ')),
                      subtitle: Text(
                          '${orderTime(h['created_at'])} · User #${h['actor_id']}'))
              ]
            ]));
  }
}
