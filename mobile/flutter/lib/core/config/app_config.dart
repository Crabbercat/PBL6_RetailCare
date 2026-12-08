class AppConfig {
  const AppConfig._();
  static const gatewayUrl = String.fromEnvironment('API_GATEWAY_URL',
      defaultValue: 'http://10.0.2.2:8081');
  static const requestTimeout = Duration(seconds: 15);
}
