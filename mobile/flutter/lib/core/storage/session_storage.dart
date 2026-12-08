import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class SessionStorage {
  SessionStorage([FlutterSecureStorage? storage])
      : _storage = storage ?? const FlutterSecureStorage();
  final FlutterSecureStorage _storage;
  static const key = 'retailcare.session';

  Future<Map<String, dynamic>?> read() async {
    final value = await _storage.read(key: key);
    if (value == null) return null;
    try {
      return Map<String, dynamic>.from(jsonDecode(value) as Map);
    } catch (_) {
      return null;
    }
  }

  Future<void> write(Map<String, dynamic> value) =>
      _storage.write(key: key, value: jsonEncode(value));
  Future<void> clear() => _storage.delete(key: key);
}
