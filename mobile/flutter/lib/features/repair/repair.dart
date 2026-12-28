import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../app/theme.dart';
import '../../shared/choices.dart';
import '../../shared/dialogs.dart';
import '../../shared/format.dart';
import '../../shared/models/models.dart';
import '../../shared/status_pill.dart';
import '../account/account.dart';
import '../auth/auth.dart';
import 'repair_key.dart';

const _base = '/api/repair/api/repair-service/v1';
const _returnable = ['COMPLETED', 'CANCELLED', 'UNREPAIRABLE'];

/// The repair service answers in snake_case, except for payments.
Map<String, dynamic> camelKeys(Object? row) => {
      for (final e in (row as Map).entries)
        '${e.key}'.replaceAllMapped(
            RegExp('_([a-z])'), (m) => m[1]!.toUpperCase()): e.value
    };

num remainingCost(Map record, List payments) {
  final paid = payments
      .where((p) => p['status'] == 'SUCCESS')
      .fold<num>(0, (sum, p) => sum + (p['amount'] as num? ?? 0));
  return (record['cost'] as num? ?? 0) - paid;
}

/// Customers see their own repairs; staff see and handle all of them.
class RepairScreen extends ConsumerStatefulWidget {
  const RepairScreen({super.key, this.repairId, this.unitId, this.historyUnit});
  final int? repairId, unitId, historyUnit;
  bool get targeted => repairId != null || unitId != null;
  @override
  ConsumerState<RepairScreen> createState() => _RepairState();
}

class _RepairState extends ConsumerState<RepairScreen> with PageLoader {
  Customer? customer;
  List<Choice> customers = [];
  List<Map<String, dynamic>> repairs = [];
  bool openOnly = false, opened = false;
  bool get isStaff => ref.read(authProvider).session!.user.roleId != 4;

  @override
  void initState() {
    super.initState();
    reload();
  }

  @override
  Future<void> fetch() async {
    final api = ref.read(authProvider).api;
    if (isStaff) {
      customers = await ChoiceLoader(api).load('customer');
    } else {
      customer = await ref
          .read(accountRepositoryProvider)
          .customer(ref.read(authProvider).session!.user.userId);
      if (customer == null) {
        throw Exception('Complete your profile first to use repair support.');
      }
    }
    final response = await api.get('$_base/service-requests',
        query: {if (customer != null) 'customer_id': customer!.id});
    repairs = [
      for (final request in response.data as List)
        for (final item in request['items'] as List)
          if (widget.historyUnit == null ||
              camelKeys(item)['unitId'] == widget.historyUnit)
            {...camelKeys(request), ...camelKeys(item)}
    ]..sort((a, b) => (b['repairId'] as int).compareTo(a['repairId'] as int));
  }

  Future<void> _open(Widget page) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => page));
    if (mounted) reload();
  }

  @override
  Widget build(BuildContext c) => page(() {
        if (!isStaff && !opened && widget.targeted) {
          opened = true;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (!mounted) return;
            final match =
                repairs.where((r) => r['repairId'] == widget.repairId);
            if (widget.unitId != null) {
              _open(NewRepairPage(const [],
                  owner: customer!.id, selected: widget.unitId));
            } else if (match.isNotEmpty) {
              _open(RepairDetailPage(match.first));
            } else {
              showMessage(context, 'Repair not found.');
            }
          });
        }
        final shown = openOnly
            ? repairs.where((r) => r['status'] != 'RETURNED').toList()
            : repairs;
        return [
          Text(
              widget.historyUnit != null
                  ? 'Device repairs #${widget.historyUnit}'
                  : isStaff
                      ? 'Repairs'
                      : 'Repair & warranty support',
              style: Theme.of(c).textTheme.headlineSmall),
          const SizedBox(height: 12),
          if (isStaff)
            FilledButton.icon(
                onPressed: () => _open(NewRepairPage(customers)),
                icon: const Icon(Icons.add_rounded),
                label: const Text('New repair request'))
          else
            FilledButton.icon(
                onPressed: () => _open(NewRepairPage(const [],
                    owner: customer!.id, selected: widget.historyUnit)),
                icon: const Icon(Icons.add),
                label: const Text('New repair request')),
          SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Hide returned devices'),
              value: openOnly,
              onChanged: (v) => setState(() => openOnly = v)),
          if (shown.isEmpty) const Text('No repair requests.'),
          for (final r in shown)
            Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Card(
                    clipBehavior: Clip.antiAlias,
                    child: InkWell(
                        onTap: () => _open(RepairDetailPage(r,
                            customerName: isStaff
                                ? nameOf(customers, r['customerId'], 'Customer')
                                : null)),
                        child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('Repair #${r['repairId']}',
                                      style: Theme.of(c).textTheme.titleMedium),
                                  const SizedBox(height: 6),
                                  StatusPill.status('${r['status']}'),
                                  const SizedBox(height: 8),
                                  Text('${r['description']}',
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis),
                                  Text([
                                    if (isStaff)
                                      nameOf(customers, r['customerId'],
                                          'Customer'),
                                    orderTime(r['createdAt'])
                                  ].join(' · '))
                                ])))))
        ];
      });
}

class NewRepairPage extends ConsumerStatefulWidget {
  const NewRepairPage(this.customers, {super.key, this.owner, this.selected});
  final int? owner, selected;
  final List<Choice> customers;
  @override
  ConsumerState<NewRepairPage> createState() => _NewRepairState();
}

class _NewRepairState extends ConsumerState<NewRepairPage> {
  final form = GlobalKey<FormState>();
  final condition =
      TextEditingController(text: 'Device is not working properly');
  final description = TextEditingController();
  final key = repairKey(); // the same request is never created twice
  List<ProductUnit>? units;
  int? customerId, unitId;
  bool saving = false;
  String? error;

  @override
  void initState() {
    super.initState();
    if (widget.owner != null) {
      condition.clear();
      _customer(widget.owner);
    }
  }

  @override
  void dispose() {
    condition.dispose();
    description.dispose();
    super.dispose();
  }

  Future<void> _customer(int? id) async {
    setState(() {
      customerId = id;
      unitId = null;
      units = null;
      error = null;
    });
    if (id == null) return;
    try {
      final found = await ref.read(accountRepositoryProvider).units(id);
      if (mounted && customerId == id) {
        setState(() {
          units = found.where((u) => u.variantId != null).toList();
          if (units!.any((u) => u.id == widget.selected))
            unitId = widget.selected;
        });
      }
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    }
  }

  Future<void> _create() async {
    if (!form.currentState!.validate()) return;
    setState(() {
      saving = true;
      error = null;
    });
    final auth = ref.read(authProvider);
    final unit = units!.firstWhere((u) => u.id == unitId);
    try {
      await auth.api.dio.post('$_base/service-requests',
          options: Options(headers: {'Idempotency-Key': key}),
          data: {
            'created_by': auth.session!.user.userId,
            'customer_id': customerId,
            'description': description.text.trim(),
            'items': [
              {
                'unit_id': unit.id,
                'serial_number': unit.serial,
                'variant_id': unit.variantId,
                'condition': condition.text.trim()
              }
            ]
          });
      if (!mounted) return;
      showMessage(context, 'Repair request created.');
      Navigator.pop(context);
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: const Text('New repair request')),
      body: Form(
          key: form,
          child: ListView(padding: const EdgeInsets.all(16), children: [
            if (widget.owner == null)
              ChoiceField(
                  label: 'Customer',
                  choices: widget.customers,
                  value: customerId,
                  onChanged: _customer),
            const SizedBox(height: 14),
            if (customerId != null && units == null && error == null)
              const LinearProgressIndicator(),
            if (units != null)
              units!.isEmpty
                  ? const Text('This customer has no registered device.')
                  : ChoiceField(
                      label: 'Registered device',
                      choices: [
                        for (final u in units!)
                          Choice(u.id, u.serial, note: u.status)
                      ],
                      value: unitId,
                      onChanged: (v) => unitId = v),
            const SizedBox(height: 14),
            TextFormField(
                controller: condition,
                validator: _required,
                decoration: const InputDecoration(labelText: 'Condition')),
            const SizedBox(height: 14),
            TextFormField(
                controller: description,
                maxLines: 4,
                validator: _required,
                decoration: const InputDecoration(
                    labelText: 'Describe the issue', alignLabelWithHint: true)),
            if (error != null)
              Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: Text(error!,
                      style: TextStyle(
                          color: Theme.of(context).colorScheme.error))),
            const SizedBox(height: 16),
            FilledButton(
                onPressed:
                    saving || units == null || units!.isEmpty ? null : _create,
                child: Text(saving ? 'Creating...' : 'Create request'))
          ])));
}

String? _required(String? v) =>
    v == null || v.trim().isEmpty ? 'Required' : null;

class RepairDetailPage extends ConsumerStatefulWidget {
  const RepairDetailPage(this.request, {this.customerName, super.key});
  final Map<String, dynamic> request;
  final String? customerName;
  @override
  ConsumerState<RepairDetailPage> createState() => _RepairDetailState();
}

class _RepairDetailState extends ConsumerState<RepairDetailPage>
    with PageLoader {
  Map<String, dynamic> record = {};
  List<Map<String, dynamic>> history = [], payments = [];

  int get id => widget.request['repairId'];
  int get customerId => widget.request['customerId'];
  User get user => ref.read(authProvider).session!.user;
  bool get isCustomer => user.roleId == 4;
  String get status => '${record['status']}';
  num get remaining => remainingCost(record, payments);

  @override
  void initState() {
    super.initState();
    reload();
  }

  @override
  Future<void> fetch() async {
    final api = ref.read(authProvider).api;
    final values = await Future.wait([
      api.get('$_base/repair-records/$id', query: {'customer_id': customerId}),
      api.get('$_base/repair-records/$id/history'),
      api.get('$_base/repair-records/$id/payments',
          query: {'customerId': customerId})
    ]);
    record = camelKeys(values[0].data);
    history = (values[1].data as List).map(camelKeys).toList();
    payments = (values[2].data as List).map(camelKeys).toList();
  }

  Future<void> _send(
          String method, String path, Map<String, dynamic> data, String done) =>
      run(
          () => ref.read(authProvider).api.dio.request(
              '$_base/repair-records/$id/$path',
              options: Options(
                  method: method, headers: {'Idempotency-Key': repairKey()}),
              data: data),
          done);

  Future<void> _status(String next, String done, {String? note}) => _send(
      'PATCH',
      'status',
      {
        'repair_id': id,
        'updated_by': user.userId,
        'status': next,
        if (note != null) 'note': note
      },
      done);

  Future<void> _decide(bool approve) async {
    if (!await confirm(
        context, approve ? 'Approve the quote?' : 'Reject the quote?',
        text: approve
            ? 'The technician starts the repair for ${money(record['cost'] ?? 0)}.'
            : 'The repair is cancelled.',
        action: approve ? 'Approve' : 'Reject')) {
      return;
    }
    await _send(
        'POST',
        'decision',
        {
          'repair_id': id,
          'customer_id': customerId,
          'decision': approve ? 'APPROVE' : 'REJECT'
        },
        approve ? 'Quote approved.' : 'Quote rejected.');
  }

  Future<void> _pay() async {
    final amount = remaining;
    if (!await confirm(context, 'Pay ${money(amount)}?', action: 'Pay')) return;
    await _send('POST', 'payments',
        {'customerId': customerId, 'amount': amount}, 'Payment recorded.');
  }

  Future<void> _return() async {
    if (!await confirm(context,
        isCustomer ? 'Did you get your device back?' : 'Device handed over?',
        text: isCustomer
            ? null
            : 'The customer is asked to confirm. Without an answer the system '
                'confirms after 24 hours.')) {
      return;
    }
    await _status(
        'RETURNED', isCustomer ? 'Receipt confirmed.' : 'Handover confirmed.');
  }

  Future<void> _unrepairable() async {
    final note =
        await askText(context, 'Cannot be repaired', label: 'Reason', lines: 2);
    if (note != null) {
      await _status('UNREPAIRABLE', 'Repair closed.', note: note);
    }
  }

  Future<void> _complete() async {
    final result = await askText(context, 'Complete the repair',
        label: 'What was done', lines: 2);
    if (result == null) return;
    await _send(
        'PUT',
        'completion',
        {'repair_id': id, 'updated_by': user.userId, 'repair_result': result},
        'Repair completed.');
  }

  Future<void> _diagnose() async {
    final data = await showDialog<Map<String, dynamic>>(
        context: context, builder: (_) => const _DiagnosisDialog());
    if (data == null) return;
    await _send(
        'PUT',
        'diagnosis',
        {'repair_id': id, 'updated_by': user.userId, ...data},
        'Quote sent to the customer.');
  }

  List<Widget> _actions() {
    Widget main(String text, VoidCallback action) =>
        FilledButton(onPressed: busy ? null : action, child: Text(text));
    Widget other(String text, VoidCallback action) =>
        OutlinedButton(onPressed: busy ? null : action, child: Text(text));
    final handedOver = record['handedOverAt'] != null;
    final paid = status != 'COMPLETED' || remaining <= 0;

    if (isCustomer) {
      return [
        if (status == 'RECEIVED' && record['technicianId'] == null)
          other('Cancel request', () async {
            if (await confirm(context, 'Cancel repair #$id?',
                    action: 'Cancel request') &&
                mounted) {
              await _send(
                  'POST',
                  'decision',
                  {
                    'repair_id': id,
                    'customer_id': customerId,
                    'decision': 'CANCEL',
                    'note': 'Cancelled before technician assignment'
                  },
                  'Repair cancelled.');
            }
          }),
        if (status == 'WAITING_FOR_CUSTOMER_APPROVAL') ...[
          main('Approve quote', () => _decide(true)),
          other('Reject quote', () => _decide(false))
        ],
        if (remaining > 0 && ['REPAIRING', 'COMPLETED'].contains(status))
          main('Pay ${money(remaining)}', _pay),
        if (_returnable.contains(status))
          if (!handedOver)
            const Text('The technician confirms the handover at the store '
                'first. Then you confirm that you have the device.')
          else if (paid)
            main('I have my device back', _return)
      ];
    }
    final mine = record['technicianId'] == user.userId;
    if (status == 'RECEIVED') {
      return [
        main('Take job', () => _status('DIAGNOSING', 'You took this job.'))
      ];
    }
    if (status == 'RETURNED') return [];
    if (!mine) {
      return [
        Text(record['technicianId'] == null
            ? 'No technician is assigned.'
            : 'Assigned to user #${record['technicianId']}. Only they can update this repair.')
      ];
    }
    return [
      if (status == 'DIAGNOSING') main('Send diagnosis and quote', _diagnose),
      if (status == 'WAITING_FOR_CUSTOMER_APPROVAL')
        const Text('Waiting for the customer to approve the quote.'),
      if (status == 'REPAIRING') main('Complete repair', _complete),
      if (['DIAGNOSING', 'REPAIRING'].contains(status))
        other('Cannot be repaired', _unrepairable),
      if (_returnable.contains(status))
        if (handedOver)
          Text('Handed over ${orderTime(record['handedOverAt'])}. Waiting for '
              'the customer to confirm.')
        else if (paid)
          main('Confirm handover', _return)
        else
          Text('The customer still has to pay ${money(remaining)}.')
    ];
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: Text('Repair #$id')),
      body: page(() {
        final title = Theme.of(context).textTheme.titleMedium;
        Widget fact(String label, String? value) => ListTile(
            dense: true,
            title: Text(label),
            subtitle: Text(value ?? '—',
                style: const TextStyle(fontSize: 15, color: AppTheme.text)));
        return [
          Card(
              child: Column(children: [
            ListTile(
                title: const Text('Status'),
                trailing: StatusPill.status(status)),
            if (widget.customerName != null)
              fact('Customer', widget.customerName),
            fact('Issue', '${widget.request['description']}'),
            fact('Condition', '${widget.request['condition'] ?? '—'}'),
            fact('Type', record['type'] ?? 'Waiting for diagnosis'),
            fact('Diagnosis', record['diagnosis'] ?? 'Waiting for diagnosis'),
            if (record['cost'] != null) fact('Cost', money(record['cost'])),
            if (record['repairResult'] != null)
              fact('Result', record['repairResult'])
          ])),
          const SizedBox(height: 14),
          for (final action in _actions())
            Padding(padding: const EdgeInsets.only(bottom: 10), child: action),
          if (payments.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text('Payments', style: title),
            for (final p in payments)
              ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(money(p['amount'] ?? 0)),
                  subtitle: Text(orderTime(p['createdAt'])),
                  trailing: StatusPill.status('${p['status']}'))
          ],
          const SizedBox(height: 8),
          Text('History', style: title),
          for (final h in history)
            ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.schedule_rounded),
                title: Text('${h['status']}'.replaceAll('_', ' ')),
                subtitle: Text([
                  if ('${h['note'] ?? ''}'.isNotEmpty) h['note'],
                  orderTime(h['createdAt'])
                ].join('\n')))
        ];
      }));
}

class _DiagnosisDialog extends StatefulWidget {
  const _DiagnosisDialog();
  @override
  State<_DiagnosisDialog> createState() => _DiagnosisState();
}

class _DiagnosisState extends State<_DiagnosisDialog> {
  final form = GlobalKey<FormState>();
  final diagnosis = TextEditingController();
  final cost = TextEditingController(text: '0');
  String type = 'REPAIR';
  @override
  Widget build(BuildContext context) => AlertDialog(
          scrollable: true,
          title: const Text('Diagnosis and quote'),
          content: Form(
              key: form,
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                SegmentedButton<String>(segments: const [
                  ButtonSegment(value: 'REPAIR', label: Text('Repair')),
                  ButtonSegment(value: 'WARRANTY', label: Text('Warranty'))
                ], selected: {
                  type
                }, onSelectionChanged: (v) => setState(() => type = v.first)),
                const SizedBox(height: 14),
                TextFormField(
                    controller: diagnosis,
                    maxLines: 2,
                    validator: _required,
                    decoration: const InputDecoration(labelText: 'Diagnosis')),
                const SizedBox(height: 14),
                TextFormField(
                    controller: cost,
                    keyboardType: TextInputType.number,
                    inputFormatters: [MoneyInput()],
                    validator: _required,
                    decoration: const InputDecoration(labelText: 'Cost (VND)'))
              ])),
          actions: [
            TextButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Cancel')),
            FilledButton(
                onPressed: () {
                  if (!form.currentState!.validate()) return;
                  Navigator.pop(context, {
                    'type': type,
                    'diagnosis': diagnosis.text.trim(),
                    'cost': digitsOf(cost.text)
                  });
                },
                child: const Text('Send'))
          ]);
}
