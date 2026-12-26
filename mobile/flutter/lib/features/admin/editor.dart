part of 'admin.dart';

const schemas = {
 'purchase-orders':'purchaseOrderId supplierId variantId quantity unitPrice',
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
  'product_prices': 'price_id variant_id price start_at end_at?',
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
    final path = t=='purchase-orders'?'/api/catalog/procurement/purchase-orders':(t=='roles'||t=='permissions')?'/api/v1/identity/$t':inventory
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
      data = await showDialog<Map<String, dynamic>>(
          context: context, builder: (_) => RecordEditor(t, row));
      if (data == null) return;
    }
    if (!mounted) return;
    setState(() => busy = true);
    final api = ref.read(authProvider).api;
    try {
      if (remove) {
        await api.delete(item);
      } else if (directory || row == null) {
        if(t=='purchase-orders'){data!['createdBy']=ref.read(authProvider).session!.user.userId;} await api.post(path, data: data);
      } else if (statusRoutes.containsKey(t)) {
        await api.patch('$item/${t == "payment-cases" ? "approval" : "status"}',
            data: data);
      } else {
        await api.put(item, data: data);
      }
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text(remove ? 'Record deleted' : 'Record saved')));
        widget.refresh();
      }
    } on DioException catch (e) {
      final body = e.response?.data;
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text(
                (body is Map ? body['message'] ?? body['detail'] : null) ??
                    'Change not confirmed. Refresh before retrying.')));
      }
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

class RecordEditor extends StatefulWidget {
  const RecordEditor(this.table, this.row, {super.key});
  final String table;
  final Map? row;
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
      final label = k
          .replaceAll('_', ' ')
          .replaceAllMapped(RegExp('[A-Z]'), (m) => ' ${m[0]!.toLowerCase()}');
      if (k == 'active') {
        return SwitchListTile(
            title: const Text('Active'),
            value: active,
            onChanged: (v) => setState(() => active = v));
      }
      final list = k == 'status'
          ? options
          : k == 'type' && t == 'payment-cases'
              ? ['RETURN', 'REFUND', 'DISPUTE']
              : k == 'mode'
                  ? ['PERCENT', 'FIXED']
                  : null;
      if (list != null) {
        return DropdownButtonFormField<String>(
            key: ValueKey(k),
            initialValue:
                row?[k] != null && list.contains(row![k]) ? row[k] : null,
            decoration: InputDecoration(labelText: label),
            items: [
              for (final v in list) DropdownMenuItem(value: v, child: Text(v))
            ],
            validator: (v) => v == null ? 'Required' : null,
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
      final date = k.endsWith('Date') ||
          k.endsWith('_at') ||
          k == 'starts' ||
          k == 'ends';
      return TextFormField(
          key: ValueKey(k),
          initialValue: row?[k]?.toString() ??
              (k == 'status' && !spec.endsWith('?') ? 'ACTIVE' : ''),
          decoration: InputDecoration(
              labelText: label,
              hintText: date
                  ? (t == 'offers' ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH:mm')
                  : null),
          keyboardType: integer || money
              ? TextInputType.numberWithOptions(decimal: money)
              : TextInputType.text,
          validator: (value) {
            final v = value!.trim();
            if (v.isEmpty) return spec.endsWith('?') ? null : 'Required';
            if (integer && !validId(v)) return 'Enter a positive whole number';
            if (money &&
                (!RegExp(r'^\d+(\.\d{1,2})?$').hasMatch(v) ||
                    num.parse(v) <
                        (k == 'minimum' || k == 'unitPrice' ? 0 : 0.01))) {
              return 'Invalid amount';
            }
            if (date && DateTime.tryParse(v) == null) return 'Invalid date';
            return null;
          },
          onSaved: (value) {
            final v = value!.trim();
            data[k] = v.isEmpty
                ? null
                : integer
                    ? int.parse(v)
                    : money
                        ? num.parse(v)
                        : date && t != 'offers'
                            ? DateTime.parse(v).toIso8601String()
                            : v;
          });
    }

    return AlertDialog(
        title:
            Text('${row == null ? "Add" : "Edit"} ${t.replaceAll("_", " ")}'),
        content: SingleChildScrollView(
            child: Form(
                key: form,
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  for (final spec in fields)
                    if (t != 'payment-cases' ||
                        choice == 'RETURN' ||
                        !['orderItemId', 'quantity'].contains(spec))
                      field(spec),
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
                      if (row == null && (t == 'orders'||t=='purchase-orders')) {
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
