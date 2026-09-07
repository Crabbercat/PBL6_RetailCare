import 'package:flutter/material.dart';

void main() {
  runApp(const RetailCareApp());
}

class RetailCareApp extends StatelessWidget {
  const RetailCareApp({super.key});

  @override
  Widget build(BuildContext context) {
    return const MaterialApp(
      home: Scaffold(
        body: Center(
          child: Text('RetailCare mobile scaffold'),
        ),
      ),
    );
  }
}
