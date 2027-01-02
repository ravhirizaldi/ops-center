import 'dart:async';
import 'dart:convert';
import 'dart:io' show File;
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart' show CupertinoPicker;
import 'package:flutter/foundation.dart'
    show SynchronousFuture, kDebugMode, kReleaseMode;
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_crashlytics/firebase_crashlytics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart' show DateFormat;
import 'package:phosphoricons_flutter/phosphoricons_flutter.dart';
import 'package:timezone/data/latest.dart' as tz;
import 'package:timezone/timezone.dart' as tz;
import 'package:url_launcher/url_launcher.dart';

part 'workspace.dart';
part 'home.dart';
part 'recap.dart';
part 'orbital.dart';
part 'timeline.dart';
part 'task.dart';
part 'collaboration.dart';
part 'discovery.dart';
part 'calendar.dart';
part 'incident.dart';
part 'activity.dart';
part 'event.dart';
part 'minutes.dart';
part 'signin.dart';
part 'visuals.dart';
part 'branding.dart';
part 'updates.dart';
part 'device_review.dart';
part 'sheets.dart';
part 'moment.dart';
part 'alarm.dart';
part 'settings.dart';

typedef RowData = Map<String, dynamic>;
const native = MethodChannel('ops/device');
const vault = FlutterSecureStorage();
const times = TextStyle(fontFeatures: [FontFeature.tabularFigures()]);
final sessionError = ValueNotifier<String?>(null);
final refreshSignal = ValueNotifier((revision: 0, alertsOnly: false));
final minutesSignal = ValueNotifier('');
final inboxSignal = ValueNotifier(0);

void refreshViews({bool alertsOnly = false}) {
  refreshSignal.value = (
    revision: refreshSignal.value.revision + 1,
    alertsOnly: alertsOnly,
  );
}

String draftKey(String scope, String user, [String id = 'new']) =>
    'draft:$scope:$user:$id';
Future<String?> readDraft(String key) async {
  try {
    return await vault.read(key: key);
  } catch (_) {
    return null;
  }
}

void writeDraft(String key, String value) {
  vault.write(key: key, value: value).catchError((Object _) {});
}

void clearDraft(String key) {
  vault.delete(key: key).catchError((Object _) {});
}

RowData? recordDraft(BuildContext context, RowData? row, String? raw) {
  if (raw == null) return null;
  final draft = jsonDecode(raw) as RowData;
  if (row == null || draft['version'] == row['version']) return draft;
  notify(
    context,
    'This record changed. Your older local draft was not applied.',
  );
  return null;
}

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
  bool live = false,
  Uint8List? photo,
  String? name,
  String? mime,
}) async {
  try {
    final response = await native.invokeMethod<String>('request', {
      'path': path,
      'method': method,
      'live': live,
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

ThemeData opsTheme(Brightness brightness, {bool highContrast = false}) {
  final dark = brightness == Brightness.dark;
  final canvas = dark ? Colors.black : _paper;
  final colors =
      ColorScheme.fromSeed(
        seedColor: _blue,
        brightness: brightness,
        contrastLevel: highContrast ? 1 : 0,
      ).copyWith(
        primary: dark ? const Color(0xff9dc0ff) : _blue,
        onPrimary: dark ? Colors.black : Colors.white,
        surface: dark ? const Color(0xff1c1c23) : Colors.white,
        surfaceContainerLowest: dark ? Colors.black : Colors.white,
        onSurface: dark ? _paper : _ink,
        onSurfaceVariant: highContrast
            ? (dark ? Colors.white : _ink)
            : dark
            ? const Color(0xffcbc4df)
            : const Color(0xff4c4560),
        error: dark ? const Color(0xffffb4ab) : const Color(0xff9e1628),
        onError: dark ? const Color(0xff4b0010) : Colors.white,
        outlineVariant: highContrast
            ? (dark ? _lilac : _ink)
            : dark
            ? const Color(0xff413958)
            : const Color(0xffe4dff3),
      );
  return ThemeData(
    fontFamily: 'Inter',
    splashFactory: NoSplash.splashFactory,
    highlightColor: colors.primary.withValues(alpha: .08),
    actionIconTheme: ActionIconThemeData(
      backButtonIconBuilder: (_) =>
          const PhosphorIcon(PhosphorIconsBold.arrowLeft),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(
      color: colors.primary,
      refreshBackgroundColor: colors.surface,
      borderRadius: BorderRadius.circular(8),
      linearTrackColor: dark
          ? const Color(0xff413958)
          : const Color(0xffe4dff3),
      linearMinHeight: 6,
      strokeCap: StrokeCap.round,
    ),
    checkboxTheme: CheckboxThemeData(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
      side: BorderSide(width: 1.5, color: colors.onSurfaceVariant),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: colors.surface,
      surfaceTintColor: Colors.transparent,
      titleTextStyle: _homeText(22, color: colors.onSurface),
      contentTextStyle: TextStyle(
        fontFamily: 'Inter',
        fontSize: 15,
        height: 1.45,
        color: colors.onSurfaceVariant,
      ),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
    ),
    popupMenuTheme: PopupMenuThemeData(
      color: colors.surface,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
    ),
    datePickerTheme: DatePickerThemeData(
      backgroundColor: colors.surface,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
      headerBackgroundColor: colors.surface,
      headerForegroundColor: colors.primary,
      headerHeadlineStyle: _homeText(28, color: colors.primary),
      dayStyle: times.copyWith(fontSize: 14, fontWeight: FontWeight.w600),
      todayBorder: BorderSide(color: colors.primary),
    ),
    timePickerTheme: TimePickerThemeData(
      backgroundColor: colors.surface,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
      dialBackgroundColor: colors.primary.withValues(alpha: .08),
      dialHandColor: colors.primary,
      hourMinuteShape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
      ),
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
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: _display(26, color: colors.onSurface),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        elevation: 2,
        shadowColor: const Color(0x44181828),
        minimumSize: const Size(48, 52),
        textStyle: _homeText(17),
        shape: const StadiumBorder(),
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
        fontSize: 15,
        fontWeight: FontWeight.w400,
        letterSpacing: 0,
      ),
      prefixIconColor: colors.onSurfaceVariant,
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: colors.outline),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: colors.primary, width: 1.5),
      ),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: colors.outline),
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
    padding: const EdgeInsets.only(bottom: 16),
    child: Material(
      color: Theme.of(context).colorScheme.surface,
      shadowColor: const Color(0x3321184d),
      elevation: tap == null ? 0 : 4,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
      child: InkWell(
        onTap: tap,
        child: Padding(padding: const EdgeInsets.all(16), child: child),
      ),
    ),
  );
}

void installCrashReporting(String screen) {
  if (!kReleaseMode) return;
  // Never block the first alarm frame on Firebase or include exception payloads.
  final ready = Firebase.initializeApp().then(
    (_) => true,
    onError: (Object _) => false,
  );
  Future<void> report(Object error, StackTrace? stack, bool fatal) async {
    try {
      if (await ready) {
        await FirebaseCrashlytics.instance.recordError(
          '$screen: ${error.runtimeType}',
          stack,
          fatal: fatal,
          printDetails: false,
        );
      }
    } catch (_) {
      // A telemetry failure must not recursively report itself.
    }
  }

  FlutterError.onError = (details) =>
      unawaited(report(details.exception, details.stack, false));
  WidgetsBinding.instance.platformDispatcher.onError = (error, stack) {
    unawaited(report(error, stack, true));
    return true;
  };
}

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  installCrashReporting('Workspace');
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
      again = false,
      workspaceLoaded = false,
      workspaceLaunch = false;
  bool _resumeRefresh = false;
  Timer? _liveTimer;
  Timer? _workTimer;
  bool _workChanged = false;
  bool _alertsOnly = true;

  void _live(bool alertsOnly) {
    _alertsOnly = _alertsOnly && alertsOnly;
    // Bound bursts without postponing refresh indefinitely on a busy workspace.
    _liveTimer ??= Timer(const Duration(milliseconds: 350), () {
      _liveTimer = null;
      final only = _alertsOnly;
      _alertsOnly = true;
      if (!mounted ||
          !connected ||
          locked ||
          setup ||
          !workspaceOpened ||
          _resumeRefresh ||
          WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed) {
        return;
      }
      refreshViews(alertsOnly: only);
    });
  }

  String? error, pendingId, pendingShortcut, firstName;
  RowData? pagerAccess;
  bool workspaceOpened = false;
  final username = TextEditingController(), password = TextEditingController();
  final reason = TextEditingController();
  String? review, reviewDetails;
  bool requesting = false;
  void dismissReview(bool request) {
    setState(() {
      review = null;
      error = null;
      requesting = request;
    });
    if (blocked) check();
  }

  void deviceFailure(Object e) {
    if (e is! PlatformException ||
        !const ['blocked', 'review', 'pending'].contains(e.code)) {
      return;
    }
    review = e.code;
    reviewDetails = message(e);
    blocked = e.code == 'blocked';
    requesting = false;
    password.clear();
    reason.clear();
  }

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
      if (call.method == 'downloadProgress') {
        _updates.progress(call.arguments as int);
      }
      if (call.method == 'releaseChecked' && connected && !locked) {
        unawaited(_updates.check());
      }
      if (call.method == 'live') _live(call.arguments == true);
      if (call.method == 'workspaceChange' &&
          connected &&
          !locked &&
          workspaceOpened) {
        final change = call.arguments as String;
        if (change.startsWith('minutes:')) {
          minutesSignal.value = change;
          return;
        }
        if (change.startsWith('move:{')) {
          try {
            final delta = jsonDecode(change.substring(5)) as RowData;
            if (workspace.currentState?.applyMoveDelta(delta) != true) {
              _workChanged = true;
            }
          } catch (_) {
            _workChanged = true;
          }
        } else if (change == 'move') {
          _workChanged = true;
        }
        _workTimer ??= Timer(const Duration(milliseconds: 180), () {
          _workTimer = null;
          final changed = _workChanged;
          _workChanged = false;
          if (!mounted ||
              !connected ||
              locked ||
              !workspaceOpened ||
              _resumeRefresh ||
              WidgetsBinding.instance.lifecycleState !=
                  AppLifecycleState.resumed) {
            return;
          }
          if (changed) {
            workspace.currentState?.load(silent: true, workOnly: true);
          }
          inboxSignal.value++;
        });
      }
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
    _liveTimer?.cancel();
    _workTimer?.cancel();
    username.dispose();
    reason.dispose();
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
      _resumeRefresh = true;
      check();
    }
  }

  void expired() {
    if (sessionError.value != null) reset(sessionError.value);
  }

  void reset(String? text) {
    _workTimer?.cancel();
    _workTimer = null;
    _workChanged = false;
    _liveTimer?.cancel();
    _liveTimer = null;
    _alertsOnly = true;
    setState(() {
      generation++;
      connected = false;
      workspaceOpened = false;
      workspaceLoaded = false;
      workspaceLaunch = false;
      _resumeRefresh = false;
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
        review = null;
        if (signed) {
          error = null;
          requesting = false;
        }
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
          if (ready && !workspaceOpened) {
            workspaceLoaded = false;
            workspaceLaunch = false;
          }
          if (ready) workspaceOpened = true;
          if (ready && access['pagerOnly'] == true) workspaceLoaded = true;
        });
        if (!ready) return;
        unawaited(_updates.check());
        if (_resumeRefresh && !locked) {
          _resumeRefresh = false;
          refreshViews();
        }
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
      _resumeRefresh = false;
      deviceFailure(e);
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
    if (requesting && reason.text.trim().length < 8) {
      setState(() => error = 'Enter a reason of at least 8 characters.');
      return;
    }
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
        if (requesting) 'reason': reason.text.trim(),
      });
      if (!mounted) return;
      password.clear();
      reason.clear();
      setState(() {
        connected = true;
        locked = false;
        showPassword = false;
      });
      await check();
    } catch (e) {
      if (mounted) {
        setState(() {
          deviceFailure(e);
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
      highContrastTheme: opsTheme(Brightness.light, highContrast: true),
      highContrastDarkTheme: opsTheme(Brightness.dark, highContrast: true),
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
              child: TickerMode(
                enabled: !locked && !setup,
                child: TweenAnimationBuilder<double>(
                  tween: Tween(begin: 0, end: locked || setup ? 0 : 1),
                  duration:
                      locked ||
                          setup ||
                          prefs.reduceMotion ||
                          MediaQuery.disableAnimationsOf(context)
                      ? Duration.zero
                      : const Duration(milliseconds: 430),
                  curve: Curves.easeOutCubic,
                  builder: (_, t, page) => Transform.scale(
                    scale: .92 + .08 * t,
                    child: Opacity(opacity: t, child: page),
                  ),
                  child: child!,
                ),
              ),
            ),
            if (!locked && setup)
              _PagerSetup(info: pagerAccess!, refresh: check, logout: logout),
            if (!busy && !connected && review != null) _DeviceReview(this),
            if (busy ||
                locked ||
                (connected && !setup && (!workspaceOpened || !workspaceLoaded)))
              _Arrival(
                unlock: locked ? () => check(authenticate: true) : null,
                name: firstName,
                prompting: prompting,
                complete: workspaceLaunch,
                onLaunched: () {
                  if (mounted) {
                    setState(() {
                      workspaceLoaded = true;
                      workspaceLaunch = false;
                    });
                  }
                },
              ),
          ],
        ),
      ),
      home: workspaceOpened && connected
          ? (pagerAccess?['pagerOnly'] == true)
                ? _LimitedPager(logout)
                : Workspace(
                    key: workspace,
                    logout: logout,
                    onLoaded: (ok) {
                      if (!mounted || !connected || !workspaceOpened) return;
                      setState(() {
                        if (ok) {
                          workspaceLaunch = true;
                        } else {
                          workspaceLoaded = true;
                          workspaceLaunch = false;
                        }
                      });
                    },
                  )
          : !busy && !connected
          ? _SignIn(state: this)
          : const SizedBox.shrink(),
    ),
  );
  bool get setup =>
      connected && pagerAccess != null && !pagerReady(pagerAccess!);
}
