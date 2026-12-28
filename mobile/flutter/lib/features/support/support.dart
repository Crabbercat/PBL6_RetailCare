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
      'Need to talk to the team?',
      'Find a RetailCare store near you.',
      '/retail'
    )
  ];

  @override
  Widget build(BuildContext context) =>
      ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 24), children: [
        const Text('RETAILCARE HELP CENTER',
            style: TextStyle(
                color: AppTheme.primary, fontWeight: FontWeight.bold)),
        const SizedBox(height: 10),
        Text('How can we help?',
            style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 14),
        const Text(
            'Choose the path that matches your question. Account-specific requests require sign-in so we can show the right orders, devices and warranty records.'),
        const SizedBox(height: 20),
        for (final (icon, title, text, path) in _topics)
          Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Card(
                  clipBehavior: Clip.antiAlias,
                  child: ListTile(
                      leading: Icon(icon, color: AppTheme.primary),
                      title: Text(title),
                      subtitle: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(text),
                            TextButton(
                                onPressed: () => context.push(path),
                                child: Text(const {
                                  '/orders': 'View orders',
                                  '/assets': 'Open warranty center',
                                  '/repair': 'Request repair',
                                  '/shop': 'Browse products',
                                  '/retail': 'Find a store'
                                }[path]!))
                          ]),
                      trailing: const Icon(Icons.arrow_forward),
                      onTap: () => context.push(path))))
      ]);
}
