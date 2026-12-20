import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/foundation.dart';
import '../../core/network/api_client.dart';
import '../../core/storage/session_storage.dart';
import '../../shared/models/models.dart';

final authProvider = ChangeNotifierProvider<AuthController>((ref) {
  final storage = SessionStorage();
  return AuthController(ApiClient(storage), storage)..restore();
});

class AuthController extends ChangeNotifier {
  AuthController(this.api, this.storage);
  final ApiClient api;
  final SessionStorage storage;
  Session? session;
  bool loading = false;
  bool get isAdmin => session?.user.roleId == 1;
  Future<void> restore() async {
    final raw = await storage.read();
    if (raw != null) {
      session = Session.fromJson(raw);
      notifyListeners();
    }
  }

  Future<void> login(String username, String password) async {
    loading = true;
    notifyListeners();
    try {
      final r = await api.post('/api/identity/auth/login',
          data: {'username': username, 'password': password});
      session = Session.fromJson(Map<String, dynamic>.from(r.data as Map));
      await storage.write(session!.toJson());
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  Future<void> register(String username, String email, String password) async {
    final r = await api.post('/api/identity/auth/register',
        data: {'username': username, 'email': email, 'password': password});
    session = Session.fromJson(Map<String, dynamic>.from(r.data as Map));
    await storage.write(session!.toJson());
    notifyListeners();
  }

  Future<void> logout() async {
    try {
      await api.post('/api/identity/auth/logout',
          data: {'refreshToken': session?.refreshToken});
    } catch (_) {}
    session = null;
    await storage.clear();
    notifyListeners();
  }
}
