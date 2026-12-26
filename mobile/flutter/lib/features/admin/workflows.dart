import '../repair/repair_key.dart';
import 'admin.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../auth/auth.dart';

class WorkflowPage extends ConsumerStatefulWidget {
  const WorkflowPage(this.section, {super.key, this.caseId});
  final String section;
  final int? caseId;
  @override
  ConsumerState<WorkflowPage> createState() => _WorkflowState();
}

class _WorkflowState extends ConsumerState<WorkflowPage> {
  static const identity = '/api/v1/identity';
  static const cases = '/api/sales/payment-cases';
  static const receipts = '/api/catalog/admin/receiving';
  static const sessions = '/api/identity/auth/sessions';
  static const repair = '/api/repair/api/repair-service/v1';
  final paths = {
    'Technician': '$repair/service-requests',
    'Access': '$identity/users',
    'Cases': cases,
    'Purchase orders': '/api/catalog/procurement/purchase-orders',
    'Sessions': sessions
  };
  List rows = [], roles = [], permissions = [], grants = [];
  Map? detail;
  int? selected;
  bool busy = false;
  String error = '';
  String get tab => widget.section;
  String get activity => '$cases/${widget.caseId}/activity';
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load([Future<dynamic> Function()? change]) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = '';
    });
    final api = ref.read(authProvider).api;
    try {
      if (change != null) await change();
      if (widget.caseId != null) {
        detail = (await api.get(activity)).data as Map;
        rows = detail!['notes'] as List;
      } else {
        rows = (await api.get(paths[tab]!)).data as List;
        if (tab == 'Access') {
          roles = (await api.get('$identity/roles')).data as List;
          permissions = (await api.get('$identity/permissions')).data as List;
          if (selected != null) {
            grants = (await api.get('$identity/roles/$selected/permissions'))
                .data as List;
          }
        }
        if (tab == 'Purchase orders' && selected != null) {
          detail = (await api.get('$receipts/$selected')).data as Map;
        }
      }
    } catch (e) {
      error = 'Request failed. Check access and current status, then refresh.';
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<Map<String, String>?> ask(String title, List<String> fields) async {
    final values = <String, String>{};
    final form = GlobalKey<FormState>();
    return showDialog<Map<String, String>>(
        context: context,
        builder: (c) => AlertDialog(
                scrollable: true,
                title: Text(title),
                content: Form(
                    key: form,
                    child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: fields
                            .map((key) => TextFormField(
                                decoration: InputDecoration(labelText: key),
                                obscureText: key == 'password',
                                validator: (v) => v == null || v.trim().isEmpty
                                    ? 'Required'
                                    : (key.endsWith('Id') ||
                                                key == 'quantity') &&
                                            (int.tryParse(v) ?? 0) < 1
                                        ? 'Positive integer required'
                                        : null,
                                onSaved: (v) => values[key] =
                                    key == 'password' ? v! : v!.trim()))
                            .toList())),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(c),
                      child: const Text('Cancel')),
                  FilledButton(
                      onPressed: () {
                        if (form.currentState!.validate()) {
                          form.currentState!.save();
                          Navigator.pop(c, values);
                        }
                      },
                      child: const Text('Confirm'))
                ]));
  }

  Widget action(String label, VoidCallback handler) =>
      TextButton(onPressed: busy ? null : handler, child: Text(label));

  @override
  Widget build(BuildContext context) {
    final auth = ref.read(authProvider);
    final api = auth.api;
    final staff = [1, 2, 3].contains(auth.session?.user.roleId);
    final state = detail?['order']?['status'];
    final line = (detail?['lines'] as List?)?.firstOrNull;
    return Scaffold(
        appBar: AppBar(title: Text(tab), actions: [
          IconButton(
              onPressed: busy ? null : () => load(),
              icon: const Icon(Icons.refresh))
        ]),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          if (busy) const LinearProgressIndicator(),
          if (error.isNotEmpty) Text(error),
          if (tab == 'Technician' && staff)
            for (final request in rows)
              for (final item in request['items'] as List)
                ListTile(
                    title: Text(
                        "Repair #${item['repair_id'] ?? item['repairId']} - ${item['status']}"),
                    subtitle: Text(
                        "${request['description']} / ${item['condition']}"),
                    trailing: PopupMenuButton<String>(
                        enabled: !busy,
                        itemBuilder: (_) => [
                              for (final a in [
                                'DIAGNOSING',
                                'REPAIR',
                                'WARRANTY',
                                'REPAIRING',
                                'UNREPAIRABLE',
                                'COMPLETED',
                                'RETURNED',
                                'CANCELLED'
                              ])
                                PopupMenuItem(
                                    value: a,
                                    child: Text(a == 'DIAGNOSING'
                                        ? 'Take job'
                                        : a == 'REPAIR' || a == 'WARRANTY'
                                            ? 'Diagnosis: $a'
                                            : a))
                            ],
                        onSelected: (a) async {
                          final id = item['repair_id'] ?? item['repairId'];
                          final diagnosis = a == 'REPAIR' || a == 'WARRANTY';
                          final done = a == 'COMPLETED';
                          final f = await ask(a, [
                            if (diagnosis) ...['Diagnosis', 'Cost'] else 'Note'
                          ]);
                          if (f == null || !mounted) return;
                          final cost = num.tryParse(f['Cost'] ?? '0');
                          if (cost == null || !cost.isFinite || cost < 0) {
                            setState(
                                () => error = 'Enter a non-negative cost.');
                            return;
                          }
                          final path = diagnosis
                              ? 'diagnosis'
                              : done
                                  ? 'completion'
                                  : 'status';
                          await load(() => api.dio.request(
                                  '$repair/repair-records/$id/$path',
                                  options: Options(
                                      method:
                                          path == 'status' ? 'PATCH' : 'PUT',
                                      headers: {
                                        'Idempotency-Key': repairKey()
                                      }),
                                  data: {
                                    'repair_id': id,
                                    'updated_by': auth.session!.user.userId,
                                    if (diagnosis) ...{
                                      'diagnosis': f['Diagnosis'],
                                      'cost': cost,
                                      'type': a
                                    } else if (done)
                                      'repair_result': f['Note']
                                    else ...{
                                      'status': a,
                                      'note': f['Note']
                                    }
                                  }));
                        })),
          if (widget.caseId != null) ...[
            if (line != null)
              Text(
                  "Item #${line['order_item_id']} × ${line['quantity']} · ${line['disposition']}"),
            for (final n in rows)
              ListTile(
                  title: Text("${n['action']} · #${n['author_id']}"),
                  subtitle: Text("${n['body']} · ${n['created_at']}")),
            for (final a in [
              'MESSAGE',
              'EVIDENCE',
              if (staff && line?['disposition'] == 'REQUESTED') 'RECEIVED',
              if (staff && line?['disposition'] == 'RECEIVED') ...[
                'RESTOCK',
                'HOLD',
                'EXCHANGE'
              ]
            ])
              action(a, () async {
                final f = await ask(a, ['Note or evidence URL']);
                if (f != null && mounted) {
                  await load(() => api.post(activity,
                      data: {'action': a, 'body': f.values.first}));
                }
              }),
          ],
          if (tab == 'Sessions')
            for (final r in rows)
              ListTile(
                  title: Text("Expires ${r['expires_at']}"),
                  trailing: action('Revoke',
                      () => load(() => api.delete("$sessions/${r['jti']}")))),
          if (tab == 'Cases' && staff)
            for (final r in rows)
              Card(
                  child: Column(children: [
                ListTile(
                    title:
                        Text("#${r['caseId']} · ${r['type']} · ${r['status']}"),
                    subtitle: Text("${r['amount']} · ${r['reason']}"),
                    onTap: () => Navigator.push(
                        context,
                        MaterialPageRoute(
                            builder: (_) => WorkflowPage('Activity',
                                caseId: r['caseId'])))),
                action('Inventory history', () async {
                  try {
                    final response = await api
                        .get("$cases/${r['caseId']}/inventory-operations");
                    if (!context.mounted) return;
                    await showDialog<void>(
                        context: context,
                        builder: (c) => AlertDialog(
                                title: const Text('Inventory history'),
                                content: SingleChildScrollView(
                                    child: Rows(rows: response.data as List)),
                                actions: [
                                  TextButton(
                                      onPressed: () => Navigator.pop(c),
                                      child: const Text('Close'))
                                ]));
                  } catch (_) {
                    if (context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
                          content: Text('Cannot load inventory history.')));
                    }
                  }
                }),
                if (['REQUESTED', 'PENDING'].contains(r['status']))
                  Wrap(children: [
                    for (final a in ['Approve', 'Reject'])
                      action(a, () async {
                        final f = await ask(a, ['Reason']);
                        if (f != null && mounted) {
                          await load(() => api.patch(
                                  "$cases/${r['caseId']}/approval",
                                  data: {
                                    'approved': a == 'Approve',
                                    'decisionReason': f['Reason']
                                  }));
                        }
                      })
                  ]),
                if (r['status'] == 'APPROVED')
                  action(
                      'Retry inventory sync',
                      () => load(() => api.post(
                          "$cases/${r['caseId']}/inventory-operations/retry"))),
              ])),
          if (tab == 'Purchase orders' && auth.isAdmin) ...[
            RecordControls('purchase-orders', () => load()),
            for (final r in rows)
              ListTile(
                  title: Text("PO #${r['purchase_order_id']} · ${r['status']}"),
                  selected: selected == r['purchase_order_id'],
                  onTap: busy
                      ? null
                      : () {
                          selected = r['purchase_order_id'];
                          detail = null;
                          load();
                        }),
            if (detail != null) ...[
              Text('Purchase order #$selected · $state'),
              for (final a in [
                if (state == 'DRAFT') 'SUBMIT',
                if (state == 'SUBMITTED') ...['APPROVE', 'REJECT']
              ])
                action(a, () async {
                  if (await ask(a, []) != null && mounted) {
                    await load(() =>
                        api.post('$receipts/$selected', data: {'action': a}));
                  }
                }),
              for (final item in detail!['items'])
                ListTile(
                    title: Text(
                        "Variant #${item['variant_id']} · ${item['received']}/${item['ordered']}"),
                    trailing: ['APPROVED', 'PARTIAL'].contains(state)
                        ? action('Receive', () async {
                            final f = await ask('Receive stock',
                                ['warehouseId', 'quantity', 'receiptKey']);
                            if (f != null && mounted) {
                              await load(
                                  () => api.post('$receipts/$selected', data: {
                                        'action': 'RECEIVE',
                                        'variantId': item['variant_id'],
                                        'quantity': int.parse(f['quantity']!),
                                        'warehouseId':
                                            int.parse(f['warehouseId']!),
                                        'receiptKey': f['receiptKey']
                                      }));
                            }
                          })
                        : null),
              for (final h in detail!['history'])
                Text("${h['action']} · #${h['actor_id']} · ${h['created_at']}"),
            ]
          ],
          if (tab == 'Access' && auth.isAdmin) ...[
            for (final r in rows)
              ListTile(
                  title: Text("${r['username']} · Role #${r['roleId']}"),
                  subtitle: Text(r['email'] ?? ''),
                  trailing: action('Notify', () async {
                    final f = await ask("Notify ${r['username']}", ['Message']);
                    if (f != null && mounted) {
                      await load(() => api.post(
                          "$identity/users/${r['userId']}/notifications",
                          data: {'message': f['Message']}));
                    }
                  })),
            for (final k in ['user', 'role', 'permission'])
              action('Create $k', () async {
                final f = await ask(
                    'New $k',
                    k == 'user'
                        ? ['username', 'email', 'password', 'roleId']
                        : ['${k}Name']);
                if (f != null && mounted) {
                  await load(() => api.post('$identity/${k}s', data: {
                        ...f,
                        if (k == 'user') 'roleId': int.parse(f['roleId']!)
                      }));
                }
              }),
            for (final p in permissions)
              ListTile(
                  title: Text(p['permissionName']),
                  subtitle:
                      RecordControls('permissions', () => load(), row: p)),
            for (final r in roles)
              ListTile(
                  title: Text("#${r['roleId']} · ${r['roleName']}"),
                  subtitle: RecordControls('roles', () {
                    selected = null;
                    load();
                  }, row: r),
                  selected: selected == r['roleId'],
                  onTap: busy
                      ? null
                      : () {
                          selected = r['roleId'];
                          grants = [];
                          load();
                        }),
            if (selected != null)
              for (final p in permissions)
                CheckboxListTile(
                    title: Text(p['permissionName']),
                    value: grants
                        .any((g) => g['permissionId'] == p['permissionId']),
                    onChanged: busy
                        ? null
                        : (grant) {
                            final url =
                                "$identity/roles/$selected/permissions/${p['permissionId']}";
                            load(() =>
                                grant == true ? api.put(url) : api.delete(url));
                          }),
          ]
        ]));
  }
}
