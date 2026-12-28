import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../app/theme.dart';

class SupportScreen extends StatelessWidget {
  const SupportScreen({super.key});

  static const _topics = [
    (
      Icons.inventory_2_outlined,
      'Orders, returns and delivery',
      'Review your orders and get help with a purchase.',
      '/orders'
    ),
    (
      Icons.verified_user_outlined,
      'Warranty',
      'See your devices or check a warranty by serial number.',
      '/assets'
    ),
    (
      Icons.build_outlined,
      'Repairs',
      'Follow a repair, approve a quote and pay for it.',
      '/repair'
    ),
    (
      Icons.chat_bubble_outline_rounded,
      'Product questions',
      'Browse the catalog before you decide what to buy.',
      '/shop'
    ),
    (
      Icons.storefront_outlined,
      'Talk to the team',
      'Find a RetailCare store near you.',
      '/retail'
    )
  ];

  @override
  Widget build(BuildContext context) =>
      ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 24), children: [
        Text('How can we help?',
            style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 14),
        for (final (icon, title, text, path) in _topics)
          Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Card(
                  clipBehavior: Clip.antiAlias,
                  child: ListTile(
                      leading: Icon(icon, color: AppTheme.primary),
                      title: Text(title),
                      subtitle: Text(text),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => context.push(path))))
      ]);
}
