import 'package:flutter/foundation.dart';

class AppConfig {
  const AppConfig._();
  static final gatewayUrl = const String.fromEnvironment('API_GATEWAY_URL',
      defaultValue: kIsWeb ? 'http://localhost:8100' : 'http://10.0.2.2:8100');
  static const requestTimeout = Duration(seconds: 15);
}
