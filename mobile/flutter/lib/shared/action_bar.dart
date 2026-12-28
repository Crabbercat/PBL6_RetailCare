import 'package:flutter/material.dart';
import '../app/theme.dart';

/// Buttons that stay in reach at the bottom while the page scrolls.
class ActionBar extends StatelessWidget {
  const ActionBar(
      {required this.label,
      required this.value,
      required this.button,
      super.key});
  final String label, value;
  final Widget button;
  @override
  Widget build(BuildContext c) => Container(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
      decoration: const BoxDecoration(
          color: Colors.white,
          border: Border(top: BorderSide(color: AppTheme.border))),
      child: Row(children: [
        Expanded(
            child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
              Text(label, style: const TextStyle(fontSize: 12)),
              FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(value,
                      style: const TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w800,
                          color: AppTheme.primary)))
            ])),
        const SizedBox(width: 12),
        button
      ]));
}
