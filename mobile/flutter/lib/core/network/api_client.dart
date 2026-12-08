import 'dart:math';
import 'package:dio/dio.dart';
import '../config/app_config.dart';
import '../storage/session_storage.dart';

class ApiClient {
  ApiClient(this.storage) {
    dio = Dio(BaseOptions(
        baseUrl: AppConfig.gatewayUrl,
        connectTimeout: AppConfig.requestTimeout,
        receiveTimeout: AppConfig.requestTimeout,
        headers: {'Content-Type': 'application/json'}));
    dio.interceptors
        .add(InterceptorsWrapper(onRequest: (options, handler) async {
      final session = await storage.read();
      final token = session?['accessToken'];
      if (token is String && token.isNotEmpty) {
        options.headers['Authorization'] = 'Bearer $token';
      }
      options.headers['X-Request-ID'] ??=
          '${DateTime.now().microsecondsSinceEpoch}-${Random().nextInt(99999)}';
      handler.next(options);
    }, onError: (error, handler) async {
      final request = error.requestOptions;
      if (error.response?.statusCode != 401 ||
          request.extra['retried'] == true) {
        return handler.next(error);
      }
      final session = await storage.read();
      final refreshToken = session?['refreshToken'];
      if (refreshToken is! String || refreshToken.isEmpty) {
        return handler.next(error);
      }
      try {
        final refreshClient = Dio(BaseOptions(baseUrl: AppConfig.gatewayUrl));
        final response = await refreshClient.post('/api/identity/auth/refresh',
            data: {'refreshToken': refreshToken});
        final next = Map<String, dynamic>.from(response.data as Map);
        await storage.write(next);
        request.extra['retried'] = true;
        request.headers['Authorization'] = 'Bearer ${next['accessToken']}';
        return handler.resolve(await dio.fetch(request));
      } catch (_) {
        await storage.clear();
        return handler.next(error);
      }
    }));
  }
  final SessionStorage storage;
  late final Dio dio;
  Future<Response<T>> get<T>(String path, {Map<String, dynamic>? query}) =>
      dio.get<T>(path, queryParameters: query);
  Future<Response<T>> post<T>(String path, {Object? data}) =>
      dio.post<T>(path, data: data);
  Future<Response<T>> put<T>(String path, {Object? data}) =>
      dio.put<T>(path, data: data);
  Future<Response<T>> patch<T>(String path, {Object? data}) =>
      dio.patch<T>(path, data: data);
  Future<Response<T>> delete<T>(String path) => dio.delete<T>(path);
}
