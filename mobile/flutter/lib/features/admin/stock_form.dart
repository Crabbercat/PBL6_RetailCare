part of 'admin.dart';

/// Moves stock in or out of a warehouse by hand.
class StockTransactionPage extends ConsumerStatefulWidget {
  const StockTransactionPage({super.key});
  @override
  ConsumerState<StockTransactionPage> createState() => _StockFormState();
}

class _StockFormState extends ConsumerState<StockTransactionPage>
    with PageLoader {
  final form = GlobalKey<FormState>();
  final quantity = TextEditingController();
  Map<String, List<Choice>> names = {};
  List stock = [];
  String type = 'IN';
  int? warehouse, variant;
  // A retry of the same movement keeps its key, so stock moves only once.
  String? sentAs, key;

  @override
  void initState() {
    super.initState();
    reload();
  }

  @override
  Future<void> fetch() async {
    final repo = ref.read(adminRepositoryProvider);
    names = await ChoiceLoader(repo.api).loadAll(['variant', 'warehouse']);
    stock = await repo.inventory('inventory');
  }

  int get available => stock
      .where(
          (r) => r['variant_id'] == variant && r['warehouse_id'] == warehouse)
      .fold(0, (sum, r) => sum + (r['quantity'] as num).toInt());

  Future<void> _save() async {
    if (!form.currentState!.validate()) return;
    final movement = '$type:$warehouse:$variant:${quantity.text}';
    if (sentAs != movement) {
      sentAs = movement;
      key = 'app-stock:${repairKey()}';
    }
    final saved = await run(
        () => ref.read(adminRepositoryProvider).stockTransaction({
              'warehouse_id': warehouse,
              'variant_id': variant,
              'quantity': int.parse(quantity.text),
              'type': type,
              'idempotency_key': key
            }),
        '${quantity.text} ${type == 'IN' ? 'added to' : 'removed from'} '
        '${nameOf(names['warehouse'], warehouse, 'Warehouse')}.');
    if (!saved || !mounted) return;
    ref.invalidate(catalogProvider); // the shop shows the new stock
    setState(() {
      sentAs = null;
      quantity.clear();
    });
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: const Text('Stock transaction')),
      body: Form(
          key: form,
          child: page(() => [
                SegmentedButton<String>(segments: const [
                  ButtonSegment(value: 'IN', label: Text('Stock in')),
                  ButtonSegment(value: 'OUT', label: Text('Stock out'))
                ], selected: {
                  type
                }, onSelectionChanged: (v) => setState(() => type = v.first)),
                const SizedBox(height: 16),
                ChoiceField(
                    label: 'Warehouse',
                    choices:
                        names['warehouse']!.where((w) => w.active).toList(),
                    value: warehouse,
                    onChanged: (v) => setState(() => warehouse = v)),
                const SizedBox(height: 14),
                ChoiceField(
                    label: 'Product',
                    choices: names['variant']!,
                    value: variant,
                    onChanged: (v) => setState(() => variant = v)),
                const SizedBox(height: 14),
                TextFormField(
                    controller: quantity,
                    autovalidateMode: AutovalidateMode.onUserInteraction,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(
                        labelText: 'Quantity',
                        helperText: warehouse == null || variant == null
                            ? null
                            : '$available in this warehouse now'),
                    validator: (v) =>
                        validId(v) ? null : 'Enter a positive whole number'),
                const SizedBox(height: 18),
                FilledButton(
                    onPressed: busy ? null : _save,
                    child: Text(busy ? 'Saving...' : 'Save transaction'))
              ])));
}
