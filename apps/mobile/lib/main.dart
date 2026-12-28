import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;
import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart' show kDebugMode;
import 'package:flutter/cupertino.dart'
    show
        CupertinoDatePicker,
        CupertinoDatePickerMode,
        CupertinoTheme,
        CupertinoThemeData,
        CupertinoTextThemeData;
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import 'package:phosphoricons_flutter/phosphoricons_flutter.dart';
import 'package:timezone/data/latest.dart' as tz;
import 'package:timezone/timezone.dart' as tz;
import 'package:url_launcher/url_launcher.dart';

part 'workspace.dart';
part 'task.dart';
part 'collaboration.dart';
part 'discovery.dart';
part 'calendar.dart';
part 'incident.dart';
part 'activity.dart';
part 'event.dart';
part 'signin.dart';
part 'visuals.dart';
part 'branding.dart';
part 'sheets.dart';
part 'alarm.dart';
part 'settings.dart';

typedef RowData = Map<String, dynamic>;
const native = MethodChannel('ops/device');
const vault = FlutterSecureStorage();
const times = TextStyle(fontFeatures: [FontFeature.tabularFigures()]);
final sessionError = ValueNotifier<String?>(null);
String message(Object e) => e is PlatformException
    ? e.message ?? 'Request failed'
    : 'Could not load data. Try refreshing.';

// Only the native pager needs to keep working behind the lock screen.
class _ScreenTimer with WidgetsBindingObserver {
  _ScreenTimer(this.interval, this.tick) {
    WidgetsBinding.instance.addObserver(this);
    didChangeAppLifecycleState(WidgetsBinding.instance.lifecycleState);
  }
  final Duration interval;
  final void Function(Timer) tick;
  Timer? timer;

  @override
  void didChangeAppLifecycleState(AppLifecycleState? state) {
    timer?.cancel();
    if (state == AppLifecycleState.resumed) {
      timer = Timer.periodic(interval, tick);
    }
  }

  void cancel() {
    WidgetsBinding.instance.removeObserver(this);
    timer?.cancel();
  }
}

Future<dynamic> api(
  String path, {
  String method = 'GET',
  RowData? body,
  Uint8List? photo,
  String? name,
  String? mime,
}) async {
  try {
    final response = await native.invokeMethod<String>('request', {
      'path': path,
      'method': method,
      'body': body == null ? null : jsonEncode(body),
      'photo': photo,
      'name': name,
      'mime': mime,
    });
    return jsonDecode(response!);
  } on PlatformException catch (e) {
    if (e.code == 'expired' || e.code == 'blocked') {
      sessionError.value = message(e);
    }
    rethrow;
  }
}

String dateKey(DateTime date) => DateFormat('yyyy-MM-dd').format(date);
DateTime local(String instant) =>
    tz.TZDateTime.from(DateTime.parse(instant), tz.local);
DateTime now() => tz.TZDateTime.now(tz.local);
String stamp(String instant) =>
    DateFormat('d MMM · HH:mm').format(local(instant));
String clock(String instant) => DateFormat('HH:mm').format(local(instant));
bool covers(RowData item, DateTime at) =>
    !local(item['start']).isAfter(at) && local(item['end']).isAfter(at);

ThemeData opsTheme(Brightness brightness) {
  final dark = brightness == Brightness.dark;
  final canvas = dark ? Colors.black : _paper;
  final colors =
      ColorScheme.fromSeed(seedColor: _violet, brightness: brightness).copyWith(
        primary: dark ? const Color(0xffb7c6ff) : _violet,
        onPrimary: dark ? Colors.black : Colors.white,
        surface: dark ? const Color(0xff101726) : Colors.white,
        surfaceContainerLowest: dark ? Colors.black : Colors.white,
        onSurface: dark ? _paper : _ink,
        onSurfaceVariant: dark
            ? const Color(0xffb5bfd6)
            : const Color(0xff485774),
        outlineVariant: dark
            ? const Color(0xff27334b)
            : const Color(0xffdae2ef),
      );
  return ThemeData(
    fontFamily: 'Inter',
    textTheme: TextTheme(
      headlineLarge: _display(32),
      headlineSmall: _display(24),
      titleLarge: _display(18),
      titleMedium: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
      bodyLarge: const TextStyle(fontSize: 16, height: 1.4),
      bodyMedium: const TextStyle(fontSize: 14, height: 1.4),
      bodySmall: const TextStyle(fontSize: 12, height: 1.4),
      labelLarge: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
      labelMedium: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
    ),
    splashFactory: NoSplash.splashFactory,
    highlightColor: colors.primary.withValues(alpha: .08),
    actionIconTheme: ActionIconThemeData(
      backButtonIconBuilder: (_) => const _Glass(
        child: SizedBox.square(
          dimension: 40,
          child: Center(
            child: PhosphorIcon(PhosphorIconsBold.arrowLeft, size: 20),
          ),
        ),
      ),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(
      color: colors.primary,
      refreshBackgroundColor: colors.surface,
    ),
    colorScheme: colors,
    chipTheme: ChipThemeData(
      backgroundColor: colors.surface,
      selectedColor: colors.primary,
      labelStyle: TextStyle(
        fontFamily: 'Inter',
        fontSize: 14,
        color: colors.onSurface,
        fontWeight: FontWeight.w600,
      ),
      secondaryLabelStyle: TextStyle(
        fontFamily: 'Inter',
        fontSize: 14,
        color: colors.onPrimary,
        fontWeight: FontWeight.w600,
      ),
      side: BorderSide.none,
      shape: const StadiumBorder(),
      showCheckmark: false,
    ),
    useMaterial3: true,
    scaffoldBackgroundColor: canvas,
    appBarTheme: AppBarTheme(
      systemOverlayStyle:
          (dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark)
              .copyWith(
                statusBarColor: Colors.transparent,
                systemNavigationBarColor: Colors.transparent,
                systemNavigationBarContrastEnforced: false,
              ),
      backgroundColor: canvas,
      elevation: 0,
      scrolledUnderElevation: 6,
      shadowColor: dark ? Colors.black : const Color(0x80152140),
      surfaceTintColor: Colors.transparent,
      centerTitle: false,
      titleTextStyle: _display(24, color: colors.onSurface),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(48, 48),
        textStyle: _display(18),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: colors.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      hintStyle: TextStyle(
        color: colors.onSurfaceVariant,
        fontSize: 16,
        fontWeight: FontWeight.w400,
        letterSpacing: 0,
      ),
      prefixIconColor: colors.onSurfaceVariant,
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(16),
        borderSide: BorderSide(color: colors.outlineVariant),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(16),
        borderSide: BorderSide(color: colors.primary, width: 1.5),
      ),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(16),
        borderSide: BorderSide(color: colors.outlineVariant),
      ),
    ),
    dividerColor: colors.outlineVariant,
  );
}

class Panel extends StatelessWidget {
  const Panel(this.child, {super.key, this.tap});
  final Widget child;
  final VoidCallback? tap;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: Material(
      color: Theme.of(context).colorScheme.surface,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(
          color: Theme.of(context).colorScheme.outlineVariant
              .withValues(alpha: .65),
        ),
      ),
      child: InkWell(
        onTap: tap,
        child: Padding(padding: const EdgeInsets.all(16), child: child),
      ),
    ),
  );
}

class _Ticket extends StatelessWidget {
  const _Ticket(this.tint, this.child);
  final Color tint;
  final Widget child;
  @override
  Widget build(BuildContext context) => ClipRRect(
    borderRadius: BorderRadius.circular(16),
    child: _LightField(
      tint,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
        child: child,
      ),
    ),
  );
}

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  tz.initializeTimeZones();
  runApp(const OpsApp());
  restoreAppearance();
}

class OpsApp extends StatefulWidget {
  const OpsApp({super.key});
  @override
  State<OpsApp> createState() => _OpsAppState();
}

class _OpsAppState extends State<OpsApp> with WidgetsBindingObserver {
  final workspace = GlobalKey<_WorkspaceState>();
  bool connected = false,
      blocked = false,
      busy = true,
      checking = false,
      again = false;
  String? error, pendingId, pendingShortcut, firstName;
  RowData? pagerAccess;
  bool workspaceOpened = false;
  final username = TextEditingController(), password = TextEditingController();
  bool locked = false,
      prompting = false,
      submitting = false,
      showPassword = false;
  DateTime? left;
  int generation = 0;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    sessionError.addListener(expired);
    native.setMethodCallHandler((call) async {
      if (call.method == 'open' &&
          WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed) {
        await check();
      }
      if (call.method == 'pagerChanged') await check();
    });
    check();
  }

  @override
  void dispose() {
    username.dispose();
    password.dispose();
    sessionError.removeListener(expired);
    WidgetsBinding.instance.removeObserver(this);
    native.setMethodCallHandler(null);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused && connected && !prompting) {
      left = DateTime.now();
    }
    if (state == AppLifecycleState.resumed && !prompting && !submitting) {
      if (left != null && DateTime.now().difference(left!).inSeconds >= 60) {
        setState(() => locked = true);
      }
      left = null;
      check();
    }
  }

  void expired() {
    if (sessionError.value != null) reset(sessionError.value);
  }

  void reset(String? text) {
    setState(() {
      generation++;
      connected = false;
      workspaceOpened = false;
      pagerAccess = null;
      pendingId = null;
      pendingShortcut = null;
      firstName = null;
      locked = false;
      showPassword = false;
      password.clear();
      busy = false;
      error = text;
    });
    sessionError.value = null;
  }

  Future<void> check({bool authenticate = false}) async {
    if (checking) {
      again = true;
      return;
    }
    checking = true;
    try {
      final signed = await native.invokeMethod<bool>('check') == true;
      final intent = await native.invokeMapMethod<String, dynamic>(
        'intent',
        connected && !locked,
      );
      pendingId = intent?['id'] ?? pendingId;
      pendingShortcut = intent?['shortcut'] ?? pendingShortcut;
      if (!mounted) return;
      if (connected && !signed) reset('Session expired. Sign in again.');
      setState(() {
        if (signed && !connected) locked = true;
        connected = signed;
        busy = false;
        blocked = false;
        if (signed) error = null;
      });
      if (signed) {
        if (intent?['showingAlarm'] == true) return;
        try {
          await native.invokeMethod<void>('ensurePager');
        } on PlatformException {
          // A notification permission failure must not invalidate a signed session.
        }
        if (!mounted || !connected) return;
        if (locked && !authenticate) {
          final name = await native.invokeMethod<String>('welcome');
          if (mounted && connected && locked) setState(() => firstName = name);
          return;
        }
        if (locked && !await unlock()) return;
        if (!mounted || !connected) return;
        final access =
            await native.invokeMapMethod<String, dynamic>('health') ?? {};
        if (!mounted || !connected) return;
        final ready = pagerReady(access);
        setState(() {
          pagerAccess = access;
          if (ready) workspaceOpened = true;
        });
        if (!ready) return;
        WidgetsBinding.instance.ensureVisualUpdate();
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted || !connected || locked || setup) return;
          final id = pendingId;
          final shortcut = pendingShortcut;
          pendingId = null;
          pendingShortcut = null;
          if (id != null) {
            workspace.currentState?.incident(id);
          } else if (shortcut != null) {
            workspace.currentState?.quickAction(shortcut);
          }
          workspace.currentState?.health();
        });
      }
    } catch (e) {
      if (!mounted) return;
      blocked = e is PlatformException && e.code == 'blocked';
      reset(message(e));
    } finally {
      checking = false;
      if (again && mounted) {
        again = false;
        check();
      }
    }
  }

  Future<bool> unlock() async {
    if (prompting) return false;
    final current = generation;
    setState(() => prompting = true);
    try {
      final ok = await native.invokeMethod<bool>('unlock') == true;
      if (!mounted || !connected || generation != current) return false;
      setState(() => locked = !ok);
      return ok;
    } finally {
      if (mounted) setState(() => prompting = false);
    }
  }

  void togglePassword() => setState(() => showPassword = !showPassword);
  Future<void> login() async {
    if (submitting) return;
    if (username.text.trim().isEmpty || password.text.isEmpty) {
      setState(() => error = 'Enter your username and password.');
      return;
    }
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      submitting = true;
      error = null;
    });
    try {
      await native.invokeMethod('login', {
        'username': username.text.trim(),
        'password': password.text,
      });
      if (!mounted) return;
      password.clear();
      setState(() {
        connected = true;
        locked = false;
        showPassword = false;
      });
      await check();
    } catch (e) {
      if (mounted) {
        setState(() {
          blocked = e is PlatformException && e.code == 'blocked';
          error = message(e);
        });
      }
    } finally {
      if (mounted) setState(() => submitting = false);
    }
  }

  Future<void> logout() async {
    final revoked = await native.invokeMethod<bool>('logout');
    if (mounted) {
      reset(
        revoked == true ? null : 'Signed out locally. The server session will expire automatically.',
      );
    }
  }

  @override
  Widget build(BuildContext context) => ValueListenableBuilder(
    valueListenable: appearance,
    builder: (_, prefs, _) => MaterialApp(
      key: ValueKey(generation),
      debugShowCheckedModeBanner: false,
      title: 'Orbitail',
      scrollBehavior: const MaterialScrollBehavior().copyWith(
        overscroll: false,
        physics: const ClampingScrollPhysics(),
      ),
      theme: opsTheme(Brightness.light),
      darkTheme: opsTheme(Brightness.dark),
      themeMode: prefs.theme,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(
          disableAnimations:
              prefs.reduceMotion || MediaQuery.disableAnimationsOf(context),
        ),
        child: Stack(
          fit: StackFit.expand,
          children: [
            Offstage(
              offstage: locked || setup,
              child: TickerMode(enabled: !locked && !setup, child: child!),
            ),
            if (!locked && setup)
              _PagerSetup(info: pagerAccess!, refresh: check, logout: logout),
            if (busy || locked || (connected && !workspaceOpened && !setup))
              _Arrival(
                unlock: locked ? () => check(authenticate: true) : null,
                name: firstName,
                prompting: prompting,
              ),
          ],
        ),
      ),
      home: workspaceOpened && connected
          ? Workspace(key: workspace, logout: logout)
          : !busy && !connected
          ? _SignIn(state: this)
          : const SizedBox.shrink(),
    ),
  );
  bool get setup =>
      connected && pagerAccess != null && !pagerReady(pagerAccess!);
}
