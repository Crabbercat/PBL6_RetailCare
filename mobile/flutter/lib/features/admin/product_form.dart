part of 'admin.dart';

class _VariantDraft {
  final name = TextEditingController(),
      sku = TextEditingController(),
      price = TextEditingController(),
      image = TextEditingController();
}

/// A new product is saved with its versions and prices, so it can be sold
/// right away.
class NewProductPage extends ConsumerStatefulWidget {
  const NewProductPage(this.categories, {super.key});
  final List<Choice> categories;
  @override
  ConsumerState<NewProductPage> createState() => _NewProductState();
}

class _NewProductState extends ConsumerState<NewProductPage> {
  final form = GlobalKey<FormState>();
  final name = TextEditingController(),
      brand = TextEditingController(),
      description = TextEditingController();
  final variants = [_VariantDraft()];
  int? category;
  String status = 'ACTIVE';
  bool saving = false;
  String? error;

  String? _text(TextEditingController c) =>
      c.text.trim().isEmpty ? null : c.text.trim();

  Future<void> _save() async {
    if (!form.currentState!.validate()) return;
    setState(() {
      saving = true;
      error = null;
    });
    try {
      await ref
          .read(authProvider)
          .api
          .post('/api/catalog/admin/products/with-variants', data: {
        'name': _text(name),
        'brand': _text(brand),
        'category_id': category,
        'status': status,
        'description': _text(description),
        'variants': [
          for (final v in variants)
            {
              'name': _text(v.name),
              'sku': _text(v.sku),
              'price': digitsOf(v.price.text),
              'image_url': _text(v.image)
            }
        ]
      });
      if (!mounted) return;
      ref.invalidate(catalogProvider);
      Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Widget _field(TextEditingController controller, String label,
          {bool required = false, bool money = false, int lines = 1}) =>
      Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: TextFormField(
              controller: controller,
              maxLines: lines,
              keyboardType: money ? TextInputType.number : null,
              inputFormatters: money ? [MoneyInput()] : null,
              decoration: InputDecoration(
                  labelText: required ? label : '$label (optional)'),
              validator: (v) => !required
                  ? null
                  : v!.trim().isEmpty
                      ? 'Required'
                      : money && digitsOf(v) == 0
                          ? 'Enter a price above 0'
                          : null));

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: const Text('New product')),
      body: Form(
          key: form,
          child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _field(name, 'Name', required: true),
                    _field(brand, 'Brand'),
                    ChoiceField(
                        label: 'Category',
                        choices: widget.categories,
                        value: category,
                        required: false,
                        onChanged: (v) => category = v),
                    const SizedBox(height: 14),
                    DropdownButtonFormField<String>(
                        initialValue: status,
                        decoration: const InputDecoration(labelText: 'Status'),
                        items: const [
                          DropdownMenuItem(
                              value: 'ACTIVE', child: Text('ACTIVE')),
                          DropdownMenuItem(
                              value: 'INACTIVE', child: Text('INACTIVE'))
                        ],
                        onChanged: (v) => status = v ?? status),
                    const SizedBox(height: 14),
                    _field(description, 'Description', lines: 3),
                    Text('Variants and prices',
                        style: Theme.of(context).textTheme.titleMedium),
                    const Text(
                        'Add one for each colour or size customers can buy.'),
                    const SizedBox(height: 10),
                    for (final (i, v) in variants.indexed)
                      Padding(
                          key: ObjectKey(v),
                          padding: const EdgeInsets.only(bottom: 10),
                          child: Card(
                              child: Padding(
                                  padding:
                                      const EdgeInsets.fromLTRB(14, 6, 14, 0),
                                  child: Column(children: [
                                    Row(children: [
                                      Expanded(child: Text('Variant ${i + 1}')),
                                      IconButton(
                                          tooltip: 'Remove variant ${i + 1}',
                                          onPressed: variants.length == 1
                                              ? null
                                              : () => setState(
                                                  () => variants.remove(v)),
                                          icon: const Icon(Icons.close_rounded))
                                    ]),
                                    _field(v.name, 'Variant name',
                                        required: true),
                                    _field(v.sku, 'SKU', required: true),
                                    _field(v.price, 'Price (VND)',
                                        required: true, money: true),
                                    _field(v.image, 'Image URL')
                                  ])))),
                    OutlinedButton.icon(
                        onPressed: () =>
                            setState(() => variants.add(_VariantDraft())),
                        icon: const Icon(Icons.add_rounded),
                        label: const Text('Add another variant')),
                    if (error != null)
                      Padding(
                          padding: const EdgeInsets.only(top: 12),
                          child: Text(error!,
                              style: TextStyle(
                                  color: Theme.of(context).colorScheme.error))),
                    const SizedBox(height: 16),
                    FilledButton(
                        onPressed: saving ? null : _save,
                        child: Text(saving ? 'Saving...' : 'Save product'))
                  ]))));
}
