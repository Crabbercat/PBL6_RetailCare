import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:dio/dio.dart';
import 'auth.dart';

enum VerificationMode {
  password('Reset password', 'forgot-password', 'reset-password'),
  email('Verify email', 'request-email-verification', 'verify-email'),
  phone('Verify phone', 'request-phone-verification', 'verify-phone');

  const VerificationMode(this.title, this.request, this.confirm);
  final String title, request, confirm;
}

class VerificationScreen extends ConsumerStatefulWidget {
  const VerificationScreen(this.mode, {super.key});
  final VerificationMode mode;

  @override
  ConsumerState<VerificationScreen> createState() => _VerificationState();
}

class _VerificationState extends ConsumerState<VerificationScreen> {
  final destination = TextEditingController();
  final code = TextEditingController();
  final password = TextEditingController();
  bool sent = false, busy = false, done = false;
  String message = '';
  bool get phone => widget.mode == VerificationMode.phone;
  bool get reset => widget.mode == VerificationMode.password;

  @override
  void dispose() {
    destination.dispose();
    code.dispose();
    password.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    final to = destination.text.trim();
    if (to.isEmpty ||
        (sent &&
            (code.text.trim().isEmpty ||
                (reset && password.text.length < 8)))) {
      setState(() => message = 'Complete the required fields.');
      return;
    }
    setState(() => busy = true);
    final action = sent ? widget.mode.confirm : widget.mode.request;
    try {
      final response = await ref.read(authProvider).api.post(
        '/api/identity/auth/$action',
        data: {
          if (phone) 'phone': to,
          if (!sent && !phone) 'email': to,
          if (sent && phone) 'code': code.text.trim(),
          if (sent && !phone) 'token': code.text.trim(),
          if (sent && reset) 'newPassword': password.text,
        },
      );
      if (!mounted) return;
      final dev = response.data['devToken'];
      done = sent;
      sent = true;
      message = done
          ? (reset ? 'Password updated.' : 'Verification successful.')
          : dev != null
              ? 'Sandbox code: $dev'
              : phone
                  ? 'Check your SMS. Code valid for 5 minutes.'
                  : 'If the account exists, check your email.';
    } on DioException catch (error) {
      message = error.response?.statusCode == 429
          ? 'Wait one minute before requesting another code.'
          : (error.response?.statusCode ?? 500) >= 500
              ? 'Delivery unavailable. Please try again later.'
              : sent
              ? 'Invalid or expired code. Please try again.'
              : 'Check your details or try again later.';
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.mode.title)),
        body: ListView(padding: const EdgeInsets.all(24), children: [
          if (!done) ...[
            TextField(
                controller: destination,
                readOnly: sent || busy,
                keyboardType:
                    phone ? TextInputType.phone : TextInputType.emailAddress,
                decoration: InputDecoration(
                    labelText: phone ? 'Phone (+84912345678)' : 'Email')),
            if (sent)
              TextField(
                  controller: code,
                  decoration:
                      const InputDecoration(labelText: 'Verification code')),
            if (sent && reset)
              TextField(
                  controller: password,
                  obscureText: true,
                  decoration: const InputDecoration(
                      labelText: 'New password (8+ characters)')),
            const SizedBox(height: 20),
            FilledButton(
                onPressed: busy ? null : submit,
                child: Text(sent ? widget.mode.title : 'Send code')),
            if (sent)
              TextButton(
                  onPressed: busy
                      ? null
                      : () => setState(() {
                            sent = false;
                            code.clear();
                            password.clear();
                            message = '';
                          }),
                  child: const Text('Request another code')),
          ],
          SelectableText(message),
          if (done)
            TextButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Back')),
        ]),
      );
}
