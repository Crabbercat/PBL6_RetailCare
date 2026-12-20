import 'package:flutter/material.dart';

class StatePanel extends StatelessWidget {
  const StatePanel({required this.message, this.retry, super.key});
  final String message;
  final VoidCallback? retry;
  @override
  Widget build(BuildContext c) => Center(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
        Padding(
            padding: const EdgeInsets.all(20),
            child: Text(message, textAlign: TextAlign.center)),
        if (retry != null)
          TextButton(onPressed: retry, child: const Text('Try again'))
      ]));
}
