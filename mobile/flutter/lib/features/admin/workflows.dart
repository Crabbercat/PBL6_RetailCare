import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../shared/choices.dart';
import '../../shared/dialogs.dart';
import '../../shared/format.dart';
import '../../shared/status_pill.dart';
import '../auth/auth.dart';
import 'admin.dart';

const _identity = '/api/v1/identity';
const _cases = '/api/sales/payment-cases';
const _sessions = '/api/identity/auth/sessions';

class SessionsPage extends ConsumerStatefulWidget {
  const SessionsPage({super.key});
  @override
  ConsumerState<SessionsPage> createState() => _SessionsState();
}

class _SessionsState extends ConsumerState<SessionsPage> with PageLoader {
  List rows = [];

  @override
  void initState() {
    super.initState();
    reload();
  }

  @override
  Future<void> fetch() async =>
      rows = (await ref.read(authProvider).api.get(_sessions)).data as List;

  Future<void> _revoke(Map row) async {
    if (!await confirm(context, 'Sign out this device?',
        text: 'It can still be used for a few minutes, until its access '
            'expires.',
        action: 'Sign out')) {
      return;
    }
    await run(
        () => ref.read(authProvider).api.delete('$_sessions/${row['jti']}'),
        'Session closed.');
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: const Text('Active sessions')),
      body: page(() => [
            const Text('Every sign-in that is still valid. Close the ones you '
                'do not recognise.'),
            const SizedBox(height: 12),
            for (final r in rows)
              Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Card(
                      child: ListTile(
                          leading: const Icon(Icons.devices_rounded),
                          title:
                              Text('Session ${'${r['jti']}'.split('-').first}'),
                          subtitle:
                              Text('Expires ${orderTime(r['expires_at'])}'),
                          trailing: TextButton(
                              onPressed: busy ? null : () => _revoke(r),
                              child: const Text('Close')))))
          ]));
}

class CasesPage extends ConsumerStatefulWidget {
  const CasesPage({super.key});
  @override
  ConsumerState<CasesPage> createState() => _CasesState();
}

class _CasesState extends ConsumerState<CasesPage> with PageLoader {
  List rows = [];

  @override
  void initState() {
    super.initState();
    reload();
  }

  @override
  Future<void> fetch() async =>
      rows = (await ref.read(authProvider).api.get(_cases)).data as List;

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: const Text('Returns, refunds & disputes')),
      body: page(() => [
            if (rows.isEmpty) const Text('No requests yet.'),
            for (final r in rows)
              Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Card(
                      clipBehavior: Clip.antiAlias,
                      child: ListTile(
                          title: Text(
                              '#${r['caseId']} · ${r['type']} · ${money(r['amount'] ?? 0)}'),
                          subtitle:
                              Text('Order #${r['orderId']} · ${r['reason']}'),
                          trailing: StatusPill.status('${r['status']}'),
                          onTap: () async {
                            await Navigator.of(context).push(MaterialPageRoute(
                                builder: (_) => CasePage(r as Map)));
                            if (mounted) reload();
                          })))
          ]));
}

const _caseActions = {
  'MESSAGE': 'Add message',
  'EVIDENCE': 'Add evidence',
  'RECEIVED': 'Confirm receipt',
  'RESTOCK': 'Restock',
  'HOLD': 'Hold',
  'EXCHANGE': 'Exchange'
};

/// One return, refund or dispute, for the customer and for staff.
class CasePage extends ConsumerStatefulWidget {
  const CasePage(this.row, {super.key});
  final Map row;
  @override
  ConsumerState<CasePage> createState() => _CaseState();
}

class _CaseState extends ConsumerState<CasePage> with PageLoader {
  late Map row = widget.row;
  List notes = [];
  Map? line;
  List? operations;

  String get url => '$_cases/${row['caseId']}';
  bool get staff => ref.read(authProvider).session!.user.roleId != 4;
  bool get open => ['REQUESTED', 'PENDING'].contains(row['status']);

  @override
  void initState() {
    super.initState();
    reload();
  }

  @override
  Future<void> fetch() async {
    final api = ref.read(authProvider).api;
    final values = await Future.wait([
      api.get('$url/activity'),
      api.get('$_cases/order/${row['orderId']}'),
      if (staff) api.get('$url/inventory-operations')
    ]);
    notes = values[0].data['notes'] as List;
    final lines = values[0].data['lines'] as List;
    line = lines.isEmpty ? null : lines.first as Map;
    for (final r in values[1].data as List) {
      if (r['caseId'] == row['caseId']) row = r as Map;
    }
    if (staff) operations = values[2].data as List;
  }

  Future<void> _note(String action) async {
    final body = await askText(context, _caseActions[action]!,
        label: action == 'EVIDENCE' ? 'Reference or link' : 'Note', lines: 2);
    if (body == null) return;
    await run(
        () => ref
            .read(authProvider)
            .api
            .post('$url/activity', data: {'action': action, 'body': body}),
        'Added to the history.');
  }

  Future<void> _decide(bool approve) async {
    final reason = await askText(
        context, approve ? 'Approve request' : 'Reject request',
        label: 'Reason', action: approve ? 'Approve' : 'Reject', lines: 2);
    if (reason == null) return;
    await run(
        () => ref.read(authProvider).api.patch('$url/approval',
            data: {'approved': approve, 'decisionReason': reason}),
        approve ? 'Request approved.' : 'Request rejected.');
  }

  @override
  Widget build(BuildContext context) {
    final title = Theme.of(context).textTheme.titleMedium;
    final state = line?['disposition'];
    return Scaffold(
        appBar: AppBar(title: Text('Request #${row['caseId']}')),
        body: page(() => [
              Card(
                  child: Column(children: [
                ListTile(
                    title: Text('${row['type']}'),
                    subtitle: Text('Order #${row['orderId']}'),
                    trailing: StatusPill.status('${row['status']}')),
                ListTile(
                    title: const Text('Amount'),
                    trailing: Text(money(row['amount'] ?? 0))),
                ListTile(
                    title: const Text('Reason'),
                    subtitle: Text('${row['reason'] ?? '—'}')),
                if (row['decisionReason'] != null)
                  ListTile(
                      title: const Text('Decision'),
                      subtitle: Text('${row['decisionReason']}')),
                if (line != null)
                  ListTile(
                      title: const Text('Returned item'),
                      subtitle: Text(
                          'Order item #${line!['order_item_id']} × ${line!['quantity']}'),
                      trailing: StatusPill.status('$state'))
              ])),
              if (open) ...[
                const SizedBox(height: 14),
                Wrap(spacing: 10, runSpacing: 10, children: [
                  for (final action in [
                    'MESSAGE',
                    'EVIDENCE',
                    if (staff && state == 'REQUESTED') 'RECEIVED',
                    if (staff && state == 'RECEIVED') ...[
                      'RESTOCK',
                      'HOLD',
                      'EXCHANGE'
                    ]
                  ])
                    OutlinedButton(
                        onPressed: busy ? null : () => _note(action),
                        child: Text(_caseActions[action]!))
                ]),
                if (staff) ...[
                  const SizedBox(height: 14),
                  Row(children: [
                    Expanded(
                        child: OutlinedButton(
                            onPressed: busy ? null : () => _decide(false),
                            child: const Text('Reject'))),
                    const SizedBox(width: 10),
                    Expanded(
                        child: FilledButton(
                            onPressed: busy ? null : () => _decide(true),
                            child: const Text('Approve')))
                  ])
                ]
              ],
              const SizedBox(height: 18),
              Text('History', style: title),
              if (notes.isEmpty) const Text('Nothing yet.'),
              for (final n in notes)
                ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text('${n['body']}'),
                    subtitle: Text(
                        '${n['action']} · User #${n['author_id']} · ${orderTime(n['created_at'])}')),
              if (operations != null) ...[
                const SizedBox(height: 18),
                Text('Inventory sync', style: title),
                if (operations!.isEmpty) const Text('No inventory operations.'),
                for (final o in operations!)
                  ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                          '#${o['operationId']} · ${o['operationType'] ?? ''}'),
                      subtitle: o['lastError'] == null
                          ? null
                          : Text('${o['lastError']}'),
                      trailing: StatusPill.status('${o['status']}')),
                if (row['status'] == 'APPROVED' &&
                    operations!.any((o) => o['status'] != 'SUCCEEDED'))
                  OutlinedButton(
                      onPressed: busy
                          ? null
                          : () => run(
                              () => ref
                                  .read(authProvider)
                                  .api
                                  .post('$url/inventory-operations/retry'),
                              'Sync started again.'),
                      child: const Text('Retry inventory sync'))
              ]
            ]));
  }
}

class AccessPage extends ConsumerStatefulWidget {
  const AccessPage({super.key});
  @override
  ConsumerState<AccessPage> createState() => _AccessState();
}

class _AccessState extends ConsumerState<AccessPage> with PageLoader {
  List users = [], roles = [], permissions = [];
  String query = '';

  dynamic get api => ref.read(authProvider).api;

  @override
  void initState() {
    super.initState();
    reload();
  }

  @override
  Future<void> fetch() async {
    final values = await Future.wait<dynamic>([
      api.get('$_identity/users'),
      api.get('$_identity/roles'),
      api.get('$_identity/permissions')
    ]);
    users = values[0].data as List;
    roles = values[1].data as List;
    permissions = values[2].data as List;
  }

  Future<void> _newUser() async {
    final data = await showDialog<Map<String, dynamic>>(
        context: context,
        builder: (_) => _UserDialog(
            [for (final r in roles) Choice(r['roleId'], '${r['roleName']}')]));
    if (data == null) return;
    await run(() => api.post('$_identity/users', data: data), 'User created.');
  }

  Future<void> _notify(Map user) async {
    final message = await askText(context, 'Notify ${user['username']}',
        label: 'Message', action: 'Send', lines: 3);
    if (message == null) return;
    await run(
        () => api.post('$_identity/users/${user['userId']}/notifications',
            data: {'message': message}),
        'Notification sent.');
  }

  Widget _named(String kind, Map row, {VoidCallback? onTap}) => ListTile(
      title: Text('${row['${kind}Name']}'),
      subtitle: Wrap(children: [
        RecordControls('${kind}s', reload, row: row),
        if (onTap != null)
          TextButton.icon(
              onPressed: onTap,
              icon: const Icon(Icons.key_rounded),
              label: const Text('Permissions'))
      ]));

  @override
  Widget build(BuildContext context) => DefaultTabController(
      length: 3,
      child: Scaffold(
          appBar: AppBar(
              title: const Text('Users & access'),
              bottom: const TabBar(tabs: [
                Tab(text: 'Users'),
                Tab(text: 'Roles'),
                Tab(text: 'Permissions')
              ])),
          body: TabBarView(children: [
            page(() => [
                  FilledButton.icon(
                      onPressed: busy ? null : _newUser,
                      icon: const Icon(Icons.person_add_alt_rounded),
                      label: const Text('Create user')),
                  const SizedBox(height: 12),
                  TextField(
                      onChanged: (v) => setState(() => query = v.trim()),
                      decoration: const InputDecoration(
                          labelText: 'Search users',
                          prefixIcon: Icon(Icons.search_rounded))),
                  for (final u in users.where((u) =>
                      matchesWords('${u['username']} ${u['email']}', query)))
                    ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text('${u['username']}'),
                        subtitle: Text('${_role(u['roleId'])} · ${u['email']}'),
                        trailing: IconButton(
                            tooltip: 'Notify ${u['username']}',
                            onPressed: busy ? null : () => _notify(u),
                            icon: const Icon(Icons.notification_add_outlined)))
                ]),
            page(() => [
                  RecordControls('roles', reload),
                  for (final r in roles)
                    _named('role', r,
                        onTap: () => Navigator.of(context).push(
                            MaterialPageRoute(
                                builder: (_) =>
                                    RolePermissionsPage(r, permissions))))
                ]),
            page(() => [
                  RecordControls('permissions', reload),
                  for (final p in permissions) _named('permission', p)
                ])
          ])));

  String _role(Object? id) {
    for (final r in roles) {
      if (r['roleId'] == id) return '${r['roleName']}';
    }
    return 'Role #$id';
  }
}

class RolePermissionsPage extends ConsumerStatefulWidget {
  const RolePermissionsPage(this.role, this.permissions, {super.key});
  final Map role;
  final List permissions;
  @override
  ConsumerState<RolePermissionsPage> createState() => _RolePermissionsState();
}

class _RolePermissionsState extends ConsumerState<RolePermissionsPage>
    with PageLoader {
  Set granted = {};
  String get url => '$_identity/roles/${widget.role['roleId']}/permissions';

  @override
  void initState() {
    super.initState();
    reload();
  }

  @override
  Future<void> fetch() async => granted = {
        for (final p
            in (await ref.read(authProvider).api.get(url)).data as List)
          p['permissionId']
      };

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: Text('${widget.role['roleName']} permissions')),
      body: page(() => [
            for (final p in widget.permissions)
              SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text('${p['permissionName']}'),
                  value: granted.contains(p['permissionId']),
                  onChanged: busy
                      ? null
                      : (grant) {
                          final api = ref.read(authProvider).api;
                          final item = '$url/${p['permissionId']}';
                          run(
                              () => grant ? api.put(item) : api.delete(item),
                              grant
                                  ? 'Permission granted.'
                                  : 'Permission removed.');
                        })
          ]));
}

class _UserDialog extends StatefulWidget {
  const _UserDialog(this.roles);
  final List<Choice> roles;
  @override
  State<_UserDialog> createState() => _UserDialogState();
}

class _UserDialogState extends State<_UserDialog> {
  final form = GlobalKey<FormState>();
  final data = <String, dynamic>{};

  Widget _field(String key, String label, String? Function(String) problem,
          {bool secret = false}) =>
      Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: TextFormField(
              obscureText: secret,
              decoration: InputDecoration(labelText: label),
              validator: (v) => problem(v!.trim()),
              onSaved: (v) => data[key] = secret ? v : v!.trim()));

  @override
  Widget build(BuildContext context) => AlertDialog(
          scrollable: true,
          title: const Text('Create user'),
          content: Form(
              key: form,
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                _field('username', 'Username',
                    (v) => v.length < 3 ? 'At least 3 characters' : null),
                _field('email', 'Email',
                    (v) => v.contains('@') ? null : 'Enter a valid email'),
                _field('password', 'Password',
                    (v) => v.length < 8 ? 'At least 8 characters' : null,
                    secret: true),
                ChoiceField(
                    label: 'Role',
                    choices: widget.roles,
                    onSaved: (v) => data['roleId'] = v)
              ])),
          actions: [
            TextButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Cancel')),
            FilledButton(
                onPressed: () {
                  if (!form.currentState!.validate()) return;
                  form.currentState!.save();
                  Navigator.pop(context, data);
                },
                child: const Text('Create'))
          ]);
}
