import 'package:dio/dio.dart';
import 'package:flutter/services.dart';

/// 25990000 -> "25.990.000 ₫", the same format as the web store.
String money(num value) => '${vnd(value)} ₫';

/// The same without the currency sign, for input boxes.
String vnd(num value) {
  final digits = value.round().abs().toString();
  final out = StringBuffer(value < 0 ? '-' : '');
  for (var i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) out.write('.');
    out.write(digits[i]);
  }
  return '$out';
}

/// Sales stores times in UTC but sends them without a time zone.
DateTime? parseTime(Object? value) {
  final raw = value?.toString() ?? '';
  final hasZone = RegExp(r'(Z|[+-]\d\d:?\d\d)$').hasMatch(raw);
  return DateTime.tryParse(hasZone ? raw : '${raw}Z')?.toLocal();
}

String orderTime(Object? value) {
  final time = parseTime(value);
  if (time == null) return value?.toString() ?? '';
  String two(int n) => n.toString().padLeft(2, '0');
  return '${two(time.day)}/${two(time.month)}/${time.year} '
      '${two(time.hour)}:${two(time.minute)}';
}

/// A short message for people instead of the raw exception text.
String errorText(Object error) {
  if (error is DioException) {
    final data = error.response?.data;
    if (data is Map) {
      final message = data['message'] ?? data['detail'] ?? data['error'];
      if (message is String && message.isNotEmpty) return message;
    }
    if (error.response == null) {
      return 'Cannot reach RetailCare. Check your connection and try again.';
    }
    if (error.response?.statusCode == 409) {
      return 'This record is still in use, or it already exists.';
    }
    return 'Something went wrong (${error.response?.statusCode}). Try again.';
  }
  return error.toString().replaceFirst(RegExp(r'^(Bad state|Exception): '), '');
}

int digitsOf(String text) =>
    int.tryParse(text.replaceAll(RegExp('[^0-9]'), '')) ?? 0;

/// Groups thousands while typing: 25990000 -> 25.990.000.
class MoneyInput extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(
      TextEditingValue oldValue, TextEditingValue newValue) {
    if (newValue.text.isEmpty) return newValue;
    final value = digitsOf(newValue.text);
    if (value > 999999999999) return oldValue;
    final text = vnd(value);
    return TextEditingValue(
        text: text, selection: TextSelection.collapsed(offset: text.length));
  }
}
