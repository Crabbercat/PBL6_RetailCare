import 'package:flutter/material.dart';

class AppTheme {
  static const primary = Color(0xff1d4ed8);
  static const primaryHover = Color(0xff1e40af);
  static const background = Color(0xfffcfcfc);
  static const surfaceSecondary = Color(0xffdbeafe);
  static const text = Color(0xff1f2937);
  static const textSecondary = Color(0xff4b5563);
  static const border = Color(0xffe5e7eb);
  static const success = Color(0xff248a3d);

  static final ThemeData dark = ThemeData(
      useMaterial3: true,
      fontFamily: 'Inter',
      fontFamilyFallback: const ['Be Vietnam Pro', 'system-ui', 'Arial'],
      colorScheme:
          ColorScheme.fromSeed(seedColor: primary, brightness: Brightness.dark),
      scaffoldBackgroundColor: const Color(0xff111827),
      appBarTheme: const AppBarTheme(
          backgroundColor: Color(0xff111827),
          foregroundColor: Colors.white,
          scrolledUnderElevation: 0,
          surfaceTintColor: Colors.transparent));

  static ThemeData light = ThemeData(
      useMaterial3: true,
      fontFamily: 'Inter',
      fontFamilyFallback: const ['Be Vietnam Pro', 'system-ui', 'Arial'],
      visualDensity: VisualDensity.standard,
      textTheme: const TextTheme(
          displaySmall: TextStyle(
              fontSize: 42,
              height: 1.02,
              letterSpacing: -1.8,
              fontWeight: FontWeight.w800,
              color: text),
          headlineMedium: TextStyle(
              fontSize: 30,
              height: 1.1,
              letterSpacing: -1.1,
              fontWeight: FontWeight.w800,
              color: text),
          headlineSmall: TextStyle(
              fontSize: 22,
              height: 1.2,
              letterSpacing: -.5,
              fontWeight: FontWeight.w800,
              color: text),
          titleMedium: TextStyle(
              fontSize: 16,
              letterSpacing: 0,
              fontWeight: FontWeight.w700,
              color: text),
          titleLarge: TextStyle(
              fontSize: 20,
              letterSpacing: -.4,
              fontWeight: FontWeight.w700,
              color: text),
          bodyLarge: TextStyle(
              fontSize: 16, height: 1.5, letterSpacing: 0, color: text),
          bodyMedium: TextStyle(
              fontSize: 14,
              height: 1.45,
              letterSpacing: 0,
              color: textSecondary)),
      colorScheme: const ColorScheme.light(
          primary: primary,
          onPrimary: Colors.white,
          primaryContainer: surfaceSecondary,
          onPrimaryContainer: text,
          secondary: textSecondary,
          secondaryContainer: surfaceSecondary,
          onSecondaryContainer: text,
          onErrorContainer: Color(0xffb91c1c),
          outline: Color(0xff9ca3af),
          outlineVariant: border,
          surface: background,
          onSurface: text,
          error: Color(0xffdc2626)),
      scaffoldBackgroundColor: background,
      appBarTheme: const AppBarTheme(
          backgroundColor: background,
          foregroundColor: text,
          elevation: 0,
          scrolledUnderElevation: 0,
          centerTitle: false,
          surfaceTintColor: Colors.transparent),
      dividerTheme: const DividerThemeData(color: border),
      snackBarTheme: const SnackBarThemeData(
          behavior: SnackBarBehavior.floating,
          backgroundColor: text,
          actionTextColor: surfaceSecondary),
      chipTheme: const ChipThemeData(
          backgroundColor: Colors.white,
          selectedColor: surfaceSecondary,
          side: BorderSide(color: border),
          labelStyle: TextStyle(
              color: text, fontWeight: FontWeight.w600, letterSpacing: 0)),
      cardTheme: CardThemeData(
          color: Colors.white,
          elevation: 0,
          margin: EdgeInsets.zero,
          shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.all(Radius.circular(18)),
              side: BorderSide(color: border))),
      inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: Colors.white,
          contentPadding:
              const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10),
              borderSide: const BorderSide(color: border)),
          enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10),
              borderSide: const BorderSide(color: border)),
          focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10),
              borderSide: const BorderSide(color: primary, width: 2))),
      elevatedButtonTheme: ElevatedButtonThemeData(
          style: ElevatedButton.styleFrom(
              backgroundColor: primary,
              foregroundColor: Colors.white,
              minimumSize: const Size(0, 44),
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 11),
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12)))),
      filledButtonTheme: FilledButtonThemeData(
          style: FilledButton.styleFrom(
              backgroundColor: primary,
              foregroundColor: Colors.white,
              minimumSize: const Size(0, 44),
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 11),
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12)))),
      outlinedButtonTheme:
          OutlinedButtonThemeData(style: OutlinedButton.styleFrom(foregroundColor: text, minimumSize: const Size(0, 44), side: const BorderSide(color: border), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)))),
      navigationBarTheme: const NavigationBarThemeData(backgroundColor: background, indicatorColor: surfaceSecondary, height: 72, labelBehavior: NavigationDestinationLabelBehavior.alwaysShow, labelTextStyle: WidgetStatePropertyAll(TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: textSecondary))));
}
