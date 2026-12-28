import 'package:flutter/material.dart';

/// A small coloured label for stock, order and payment states.
class StatusPill extends StatelessWidget {
  const StatusPill({required this.text, required this.color, super.key});

  factory StatusPill.status(String status) => StatusPill(
      text: status.replaceAll('_', ' '),
      color: switch (status) {
        'COMPLETED' ||
        'SUCCESS' ||
        'PAID' ||
        'DELIVERED' ||
        'RECEIVED' ||
        'APPROVED' ||
        'ACTIVE' ||
        'RETURNED' =>
          const Color(0xff166534),
        'CANCELLED' ||
        'FAILED' ||
        'EXPIRED' ||
        'REJECTED' ||
        'INACTIVE' ||
        'UNREPAIRABLE' ||
        'DEFECTIVE' =>
          const Color(0xffb91c1c),
        'PENDING' ||
        'DRAFT' ||
        'SUBMITTED' ||
        'REQUESTED' ||
        'WAITING_FOR_CUSTOMER_APPROVAL' =>
          const Color(0xffb45309),
        _ => const Color(0xff1d4ed8)
      });

  final String text;
  final Color color;
  @override
  Widget build(BuildContext c) => Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
          color: color.withValues(alpha: .1),
          borderRadius: BorderRadius.circular(99)),
      child: Text(text,
          style: TextStyle(
              color: color, fontSize: 12, fontWeight: FontWeight.w700)));
}
