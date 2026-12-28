part of 'admin.dart';

const schemas = {
 'roles':'roleId roleName','permissions':'permissionId permissionName',
  'customers': 'customerId fullname phone address? email?',
  'orders': 'orderId customerId variantId quantity unitPrice',
  'payments': 'paymentId orderId amount method',
  'payment-cases': 'caseId paymentId type amount reason orderItemId quantity',
  'product-units': 'serialNumber orderItemId customerId? serialNumber',
  'warranties': 'warrantyId unitId type? startDate? endDate? status?',
  'categories': 'category_id name parent_id? description?',
  'products': 'product_id category_id name brand? description? status',
  'product_variants':
      'variant_id product_id sku name specifications? status image_url?',
  'product_prices': 'price_id variant_id price start_at? end_at?',
  'warehouses': 'warehouse_id name address? status',
  'suppliers': 'supplier_id name phone? email? address? status',
  'brands': 'id name description? active',
  'stores': 'id name description hours active',
  'offers':
      'id name description? code mode amount minimum quota starts ends active'
};

const statusRoutes = {
  'orders': {
    'PENDING': ['CONFIRMED', 'CANCELLED'],
    'CONFIRMED': ['PROCESSING', 'CANCELLED'],
    'PROCESSING': ['COMPLETED']
  },
  'product-units': {
    'REGISTERED': ['SOLD', 'RETIRED'],
    'SOLD': ['RETURNED', 'DEFECTIVE'],
    'RETURNED': ['REGISTERED', 'RETIRED'],
    'DEFECTIVE': ['RETIRED']
  },
  'payment-cases': {
    'REQUESTED':['APPROVED','REJECTED'], 'PENDING': ['APPROVED', 'REJECTED']
  },
  'payments': {
    'PENDING': ['SUCCESS', 'FAILED', 'CANCELLED']
  }
};

List<String>? transitions(String table, Map row) {
  final routes = statusRoutes[table];
  if (routes == null) return null;
  return (routes[row['status']] ?? <String>[])
      .where((s) => s != 'SUCCESS' || row['method'] == 'COD')
      .toList();
}

class RecordControls extends ConsumerStatefulWidget {
  const RecordControls(this.table, this.refresh, {this.row, super.key});
  final String table;
  final VoidCallback refresh;
  final Map? row;
  @override
  ConsumerState<RecordControls> createState() => _RecordControlsState();
}

class _RecordControlsState extends ConsumerState<RecordControls> {
  bool busy = false;
  Future<void> submit(bool remove) async {
    final t = widget.table;
    final row = widget.row;
    final key = schemas[t]!.split(' ').first;
    final inventory = key.endsWith('_id');
    final directory = key == 'id';
    final id = row?[key];
    final path = (t == 'roles' || t == 'permissions')
        ? '/api/v1/identity/$t'
        : inventory
        ? '/api/catalog/admin/$t'
        : directory
            ? '/api/v1/sales/directory/manage/$t'
            : '/api/v1/sales/$t';
    final item = '$path/${Uri.encodeComponent(id.toString())}';
    Map<String, dynamic>? data;
    if (remove) {
      if (await showDialog<bool>(
              context: context,
              builder: (c) => AlertDialog(
                      title: Text('Delete $t #$id?'),
                      content: const Text('This action cannot be undone.'),
                      actions: [
                        TextButton(
                            onPressed: () => Navigator.pop(c),
                            child: const Text('Cancel')),
                        FilledButton(
                            onPressed: () => Navigator.pop(c, true),
                            child: const Text('Delete'))
                      ])) !=
          true) {
        return;
      }
    } else {
      final kinds = row != null && statusRoutes.containsKey(t)
          ? <String>{}
          : {
              for (final spec in schemas[t]!.split(' ').skip(1))
                if (_kindOf[spec.replaceAll('?', '')] != null)
                  _kindOf[spec.replaceAll('?', '')]!
            };
      final Map<String, List<Choice>> names;
      setState(() => busy = true);
      try {
        names = await ChoiceLoader(ref.read(authProvider).api).loadAll(kinds);
      } catch (e) {
        if (mounted) showMessage(context, errorText(e));
        return;
      } finally {
        if (mounted) setState(() => busy = false);
      }
      if (!mounted) return;
      if (t == 'products' && row == null) {
        final saved = await Navigator.of(context).push<bool>(MaterialPageRoute(
            builder: (_) => NewProductPage(names['category']!)));
        if (saved == true && mounted) {
          showMessage(context, 'Record saved');
          widget.refresh();
        }
        return;
      }
      data = await showDialog<Map<String, dynamic>>(
          context: context, builder: (_) => RecordEditor(t, row, names: names));
      if (data == null) return;
    }
    if (!mounted) return;
    setState(() => busy = true);
    final api = ref.read(authProvider).api;
    try {
      if (remove) {
        await api.delete(item);
      } else if (directory || row == null) {
        await api.post(path, data: data);
      } else if (statusRoutes.containsKey(t)) {
        await api.patch('$item/${t == "payment-cases" ? "approval" : "status"}',
            data: data);
      } else {
        await api.put(item, data: data);
      }
      if (mounted) {
        showMessage(context, remove ? 'Record deleted' : 'Record saved');
        if (inventory) ref.invalidate(catalogProvider);
        widget.refresh();
      }
    } catch (e) {
      if (mounted) showMessage(context, errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = widget.table;
    if (!schemas.containsKey(t)) return const SizedBox.shrink();
    if (busy) return const LinearProgressIndicator();
    if (widget.row == null) {
      return OutlinedButton.icon(
          onPressed: () => submit(false),
          icon: const Icon(Icons.add),
          label: const Text('Add record'));
    }
    if (widget.row![schemas[t]!.split(' ').first] == null) {
      return const SizedBox.shrink();
    }
    return Wrap(children: [
      if (transitions(t, widget.row!)?.isEmpty != true)
        TextButton.icon(
            onPressed: () => submit(false),
            icon: const Icon(Icons.edit_outlined),
            label:
                Text(statusRoutes.containsKey(t) ? 'Change status' : 'Edit')),
      if (t == 'roles'||t=='permissions'||t == 'customers' || schemas[t]!.split(' ').first.endsWith('_id'))
        TextButton.icon(
            onPressed: () => submit(true),
            icon: const Icon(Icons.delete_outline),
            label: const Text('Delete'))
    ]);
  }
}

const _labels = {
  'fullname': 'Full name',
  'variantId': 'Product',
  'variant_id': 'Product',
  'parent_id': 'Parent category',
  'product_id': 'Product',
  'image_url': 'Image URL',
  'sku': 'SKU',
  'start_at': 'Starts',
  'end_at': 'Ends',
  'quota': 'Total uses allowed',
  'minimum': 'Minimum order (VND)',
  'mode': 'Discount type',
  'orderItemId': 'Order item ID',
  'unitId': 'Device',
  'hours': 'Opening hours'
};

/// "warehouse_id" -> "Warehouse", "serialNumber" -> "Serial number".
String fieldLabel(String key) {
  if (_labels[key] != null) return _labels[key]!;
  final words = (_kindOf.containsKey(key)
          ? key.replaceFirst(RegExp(r'(_id|Id)$'), '')
          : key)
      .replaceAll('_', ' ')
      .replaceAllMapped(RegExp('[A-Z]'), (m) => ' ${m[0]!.toLowerCase()}');
  return words.isEmpty ? key : words[0].toUpperCase() + words.substring(1);
}

bool _isDate(String key) =>
    key.endsWith('Date') ||
    key.endsWith('_at') ||
    key == 'starts' ||
    key == 'ends';

/// Picks a date, and a time when [withTime] is set. Saves UTC with a zone, or
/// a plain date.
class DateField extends StatelessWidget {
  const DateField(
      {required this.label,
      required this.withTime,
      required this.required,
      required this.onSaved,
      this.value,
      super.key});
  final String label;
  final String? value;
  final bool withTime, required;
  final FormFieldSetter<String> onSaved;

  @override
  Widget build(BuildContext context) => FormField<DateTime>(
      initialValue:
          withTime ? parseTime(value) : DateTime.tryParse(value ?? ''),
      validator: (v) => required && v == null ? 'Required' : null,
      onSaved: (v) => onSaved(v == null
          ? null
          : withTime
              ? v.toUtc().toIso8601String()
              : _dayOf(v)),
      builder: (field) => InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: () async {
            final now = field.value ?? DateTime.now();
            final day = await showDatePicker(
                context: context,
                initialDate: now,
                firstDate: DateTime(2000),
                lastDate: DateTime(2100));
            if (day == null || !context.mounted) return;
            if (!withTime) return field.didChange(day);
            final time = await showTimePicker(
                context: context, initialTime: TimeOfDay.fromDateTime(now));
            if (time == null) return;
            field.didChange(DateTime(
                day.year, day.month, day.day, time.hour, time.minute));
          },
          child: InputDecorator(
              isEmpty: field.value == null,
              decoration: InputDecoration(
                  labelText: required ? label : '$label (optional)',
                  errorText: field.errorText,
                  suffixIcon: !required && field.value != null
                      ? IconButton(
                          tooltip: 'Clear',
                          onPressed: () => field.didChange(null),
                          icon: const Icon(Icons.close_rounded))
                      : const Icon(Icons.event_rounded)),
              child: field.value == null
                  ? null
                  : Text(
                      withTime
                          ? orderTime(field.value!.toUtc().toIso8601String())
                          : _dayOf(field.value!),
                      style: const TextStyle(color: AppTheme.text)))));
}

String _dayOf(DateTime d) => d.toIso8601String().split('T').first;

class RecordEditor extends StatefulWidget {
  const RecordEditor(this.table, this.row,
      {this.names = const {}, super.key});
  final String table;
  final Map? row;
  final Map<String, List<Choice>> names;
  @override
  State<RecordEditor> createState() => _EditorState();
}

class _EditorState extends State<RecordEditor> {
  final form = GlobalKey<FormState>();
  String? choice;
  bool confirmed = false;
  late bool active = widget.row?['active'] ?? true;
  @override
  Widget build(BuildContext context) {
    final t = widget.table;
    final row = widget.row;
    final options = row == null ? null : transitions(t, row);
    final fields = options == null
        ? schemas[t]!.split(' ').skip(1)
        : ['status', if (t == 'payment-cases') 'decisionReason?'];
    final data = <String, dynamic>{};
    final approval = choice == 'RETIRED' || choice == 'REGISTERED';
    Widget field(String spec) {
      final k = spec.replaceAll('?', '');
      final label = fieldLabel(k);
      if (k == 'active') {
        return SwitchListTile(
            title: const Text('Active'),
            value: active,
            onChanged: (v) => setState(() => active = v));
      }
      if (_kindOf[k] != null && widget.names[_kindOf[k]] != null) {
        final kind = _kindOf[k]!;
        return ChoiceField(
            label: label,
            // A category cannot be its own parent.
            choices: widget.names[kind]!
                .where((c) => k != 'parent_id' || c.id != row?['category_id'])
                .toList(),
            value: row?[k],
            required: !spec.endsWith('?'),
            onSaved: (v) => data[k] = v);
      }
      if (_isDate(k)) {
        return DateField(
            label: label,
            value: row?[k]?.toString(),
            withTime: t != 'offers',
            required: !spec.endsWith('?'),
            onSaved: (v) => data[k] = v);
      }
      final list = k == 'status'
          ? options ??
              (t == 'warranties'
                  ? row == null
                      ? ['PENDING']
                      : ['PENDING', 'ACTIVE', 'EXPIRED', 'VOIDED']
                  : ['ACTIVE', 'INACTIVE'])
          : k == 'method'
          ? ['COD', 'BANK_TRANSFER']
          : k == 'type' && t == 'payment-cases'
              ? ['RETURN', 'REFUND', 'DISPUTE']
              : k == 'mode'
                  ? ['PERCENT', 'FIXED']
                  : null;
      if (list != null) {
        final current = row?[k] ?? (k == 'status' ? list.first : null);
        return DropdownButtonFormField<String>(
            key: ValueKey(k),
            initialValue: list.contains(current) ? current : null,
            decoration: InputDecoration(labelText: label),
            items: [
              for (final v in list) DropdownMenuItem(value: v, child: Text(v))
            ],
            validator: (v) =>
                v == null && !spec.endsWith('?') ? 'Required' : null,
            onChanged: (v) => setState(() {
                  choice = v;
                  confirmed = false;
                }),
            onSaved: (v) => data[k] = v);
      }
      final integer = k.endsWith('Id') ||
          k.endsWith('_id') ||
          k == 'quantity' ||
          k == 'quota';
      final money = ['price', 'amount', 'minimum', 'unitPrice'].contains(k);
      final grouped = ['price', 'unitPrice', 'minimum'].contains(k);
      return TextFormField(
          key: ValueKey(k),
          initialValue: grouped && row?[k] is num
              ? vnd(row![k])
              : row?[k]?.toString() ?? '',
          decoration: InputDecoration(
              labelText: spec.endsWith('?') ? '$label (optional)' : label),
          inputFormatters: grouped ? [MoneyInput()] : null,
          keyboardType: integer || money
              ? TextInputType.numberWithOptions(decimal: money)
              : TextInputType.text,
          validator: (value) {
            var v = value!.trim();
            if (grouped) v = v.replaceAll('.', '');
            if (v.isEmpty) return spec.endsWith('?') ? null : 'Required';
            if (integer && !validId(v)) return 'Enter a positive whole number';
            if (money &&
                (!RegExp(r'^\d+(\.\d{1,2})?$').hasMatch(v) ||
                    num.parse(v) <
                        (k == 'minimum' || k == 'unitPrice' ? 0 : 0.01))) {
              return 'Invalid amount';
            }
            return null;
          },
          onSaved: (value) {
            var v = value!.trim();
            if (grouped) v = v.replaceAll('.', '');
            data[k] = v.isEmpty
                ? null
                : integer
                    ? int.parse(v)
                    : money
                        ? num.parse(v)
                        : v;
          });
    }

    return AlertDialog(
        title:
            Text(
            '${row == null ? "Add" : "Edit"}: ${(_salesTables[t] ?? _inventoryTables[t] ?? t).toLowerCase()}'),
        content: SingleChildScrollView(
            child: Form(
                key: form,
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  for (final spec in fields)
                    if (t != 'payment-cases' ||
                        choice == 'RETURN' ||
                        !['orderItemId', 'quantity'].contains(spec))
                      Padding(
                          padding: const EdgeInsets.only(top: 12),
                          child: field(spec)),
                  if (approval)
                    CheckboxListTile(
                        value: confirmed,
                        title: Text(choice == 'RETIRED'
                            ? 'Retirement approved'
                            : 'Inspection passed'),
                        onChanged: (v) => setState(() => confirmed = v!))
                ]))),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel')),
          FilledButton(
              onPressed: approval && !confirmed
                  ? null
                  : () {
                      if (!form.currentState!.validate()) return;
                      form.currentState!.save();
                      if (fields.contains('active')) {
                        data['active'] = active;
                        if (row != null) data['id'] = row['id'];
                      }
                      if (row == null && t == 'orders') {
                        data['items'] = [
                          {
                            for (final k in [
                              'variantId',
                              'quantity',
                              'unitPrice'
                            ])
                              k: data.remove(k)
                          }
                        ];
                      }
                      if (row == null && t == 'payments') {
                        data['status'] = 'PENDING';
                      }
                      if (row != null && t == 'payment-cases') {
                        data['approved'] = data.remove('status') == 'APPROVED';
                      }
                      if (approval) {
                        data[choice == 'RETIRED'
                            ? 'retirementApproved'
                            : 'inspectionPassed'] = true;
                      }
                      Navigator.pop(context, data);
                    },
              child: const Text('Save'))
        ]);
  }
}
