import 'package:flutter/material.dart';
import 'format.dart';

void showMessage(BuildContext context, String text) =>
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text)));

Future<bool> confirm(BuildContext context, String title,
        {String? text, String action = 'Confirm'}) async =>
    await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
                title: Text(title),
                content: text == null ? null : Text(text),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(c),
                      child: const Text('Cancel')),
                  FilledButton(
                      onPressed: () => Navigator.pop(c, true),
                      child: Text(action))
                ])) ==
    true;

/// Asks for one piece of text. Returns null when the person cancels.
Future<String?> askText(BuildContext context, String title,
    {required String label,
    String action = 'Save',
    String initial = '',
    int lines = 1}) {
  final form = GlobalKey<FormState>();
  var value = initial;
  return showDialog<String>(
      context: context,
      builder: (c) => AlertDialog(
              scrollable: true,
              title: Text(title),
              content: Form(
                  key: form,
                  child: TextFormField(
                      initialValue: initial,
                      autofocus: true,
                      maxLines: lines,
                      decoration: InputDecoration(labelText: label),
                      onChanged: (v) => value = v,
                      validator: (v) =>
                          v == null || v.trim().isEmpty ? 'Required' : null)),
              actions: [
                TextButton(
                    onPressed: () => Navigator.pop(c),
                    child: const Text('Cancel')),
                FilledButton(
                    onPressed: () {
                      if (form.currentState!.validate()) {
                        Navigator.pop(c, value.trim());
                      }
                    },
                    child: Text(action))
              ]));
}

/// Loading, error and refresh handling shared by the staff screens.
mixin PageLoader<T extends StatefulWidget> on State<T> {
  bool loading = true, busy = false;
  String? error;

  Future<void> fetch();

  Future<void> reload() async {
    try {
      await fetch();
      if (mounted) setState(() => error = null);
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  /// Runs a change, says what happened and shows fresh data. Returns whether
  /// the change was saved.
  Future<bool> run(Future<void> Function() change, String done) async {
    if (busy) return false;
    setState(() => busy = true);
    var saved = false;
    try {
      await change();
      saved = true;
      if (mounted) showMessage(context, done);
    } catch (e) {
      if (mounted) showMessage(context, errorText(e));
    }
    if (mounted) await reload();
    if (mounted) setState(() => busy = false);
    return saved;
  }

  /// The page body, or a spinner or error until there is something to show.
  Widget page(List<Widget> Function() children) {
    if (loading) return const Center(child: CircularProgressIndicator());
    if (error != null) {
      return Center(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
        Padding(
            padding: const EdgeInsets.all(20),
            child: Text(error!, textAlign: TextAlign.center)),
        TextButton(
            onPressed: () {
              setState(() => loading = true);
              reload();
            },
            child: const Text('Try again'))
      ]));
    }
    return Column(children: [
      SizedBox(height: 3, child: busy ? const LinearProgressIndicator() : null),
      Expanded(
          child: RefreshIndicator(
              onRefresh: reload,
              child: ListView(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
                  physics: const AlwaysScrollableScrollPhysics(),
                  children: children())))
    ]);
  }
}
