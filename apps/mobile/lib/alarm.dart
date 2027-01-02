part of 'main.dart';

const _alarmChannel = MethodChannel('ops/alarm');
const _signal = Color(0xffff5364);

@pragma('vm:entry-point')
void alarmMain() {
  WidgetsFlutterBinding.ensureInitialized();
  installCrashReporting('Pager');
  runApp(
    MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: opsTheme(Brightness.dark),
      home: const AlarmScreen(),
    ),
  );
}

class AlarmScreen extends StatefulWidget {
  const AlarmScreen({
    super.key,
    bool preview = false,
    this.incident,
    this.acknowledge,
    this.details,
    this.busy = false,
    this.canSilence = false,
  }) : preview = kDebugMode && preview;
  final bool preview, busy, canSilence;
  final RowData? incident;
  final VoidCallback? acknowledge, details;
  @override
  State<AlarmScreen> createState() => _AlarmScreenState();
}

class _AlarmScreenState extends State<AlarmScreen> {
  _ScreenTimer? timer;
  String? deadline;
  bool drill = false;
  bool sending = false;
  DateTime? silentUntil;
  bool get locked => widget.incident == null && !widget.preview;
  @override
  void initState() {
    super.initState();
    if (widget.preview) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) playSample();
      });
      deadline = DateTime.now()
          .add(const Duration(minutes: 5))
          .toIso8601String();
    }
    if (locked) readDeadline();
    if (widget.incident == null) {
      timer = _ScreenTimer(const Duration(seconds: 1), (_) {
        if (locked) {
          readDeadline();
        } else {
          setState(() {});
        }
      });
    }
  }

  Future<void> playSample() async {
    try {
      await native.invokeMethod('previewSound');
    } catch (e) {
      if (mounted) notify(context, message(e), kind: Notice.error);
    }
  }

  Future<void> readDeadline() async {
    final value = await _alarmChannel.invokeMapMethod<String, dynamic>(
      'deadline',
    );
    if (mounted) {
      setState(() {
        deadline = value?['deadline'];
        drill = value?['drill'] == true;
      });
    }
  }

  @override
  void dispose() {
    timer?.cancel();
    if (widget.preview) native.invokeMethod('stopPreview');
    super.dispose();
  }

  Future<void> silence() async {
    if (locked) {
      await _alarmChannel.invokeMethod('silence', deadline);
      return;
    }
    await native.invokeMethod('silence', widget.incident!['id']);
    if (mounted) {
      setState(
        () => silentUntil = DateTime.now().add(const Duration(minutes: 1)),
      );
    }
  }

  Future<void> acknowledge() async {
    if (sending) return;
    setState(() => sending = true);
    try {
      if (await _alarmChannel.invokeMethod<bool>('acknowledge', deadline) ==
          true) {
        return;
      }
    } on PlatformException {
      // The alarm remains active until the server confirms the response.
    }
    if (mounted) {
      setState(() => sending = false);
      notify(
        context,
        'Acknowledgement not confirmed. Try again.',
        kind: Notice.error,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final incident = widget.incident;
    if (locked && deadline == null) {
      return const Scaffold(backgroundColor: Color(0xff110d15));
    }
    final rehearsal = drill || incident?['drill'] == true;
    final due = DateTime.tryParse(incident?['deadline'] ?? deadline ?? '');
    final at = DateTime.now();
    final left = due?.difference(at);
    final quiet = silentUntil?.difference(at).inSeconds ?? 0;
    final compact = MediaQuery.sizeOf(context).height < 720;
    final time = due == null
        ? '– – : – – : – –'
        : countdown(due, at).split(' ').first;
    final enabled = due != null && !widget.busy && !sending;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(
        systemNavigationBarColor: Colors.transparent,
      ),
      child: Scaffold(
        backgroundColor: Colors.black,
        body: DecoratedBox(
          decoration: const BoxDecoration(
            gradient: RadialGradient(
              center: Alignment(0, -.44),
              radius: .93,
              colors: [Color(0xff541429), Color(0xff240f19), Colors.black],
              stops: [0, .58, 1],
            ),
          ),
          child: SafeArea(
            child: LayoutBuilder(
              builder: (context, bounds) => SingleChildScrollView(
                physics: const ClampingScrollPhysics(),
                child: ConstrainedBox(
                  constraints: BoxConstraints(minHeight: bounds.maxHeight),
                  child: Center(
                    child: Container(
                      constraints: const BoxConstraints(maxWidth: 520),
                      padding: const EdgeInsets.fromLTRB(24, 16, 24, 16),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          if (!locked)
                            Row(
                              mainAxisAlignment: MainAxisAlignment.end,
                              children: [
                                if (widget.preview)
                                  const Text(
                                    'Preview',
                                    style: TextStyle(
                                      color: Color(0xffffc89e),
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                IconButton(
                                  tooltip: 'Back',
                                  color: Colors.white,
                                  onPressed: () => Navigator.pop(context),
                                  icon: const PhosphorIcon(
                                    PhosphorIconsBold.x,
                                    size: 19,
                                  ),
                                ),
                              ],
                            ),
                          RepaintBoundary(
                            child: SizedBox.square(
                              dimension: compact ? 120 : 184,
                              child: TweenAnimationBuilder<double>(
                                key: ValueKey(
                                  at.millisecondsSinceEpoch ~/ 1000,
                                ),
                                tween: Tween(begin: 0, end: 1),
                                duration:
                                    MediaQuery.disableAnimationsOf(context)
                                    ? Duration.zero
                                    : const Duration(seconds: 1),
                                builder: (_, t, child) => CustomPaint(
                                  painter: _Beacon(t),
                                  child: child,
                                ),
                                child: Center(
                                  child: _art(
                                    'radio',
                                    width: compact ? 78 : 116,
                                  ),
                                ),
                              ),
                            ),
                          ),
                          Text(
                            rehearsal ? 'DRILL · P1' : 'P1 · CRITICAL',
                            style: const TextStyle(
                              color: Color(0xffff8590),
                              fontSize: 15,
                              letterSpacing: 2.2,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            rehearsal
                                ? 'Standby rehearsal'
                                : incident?['source'] ?? 'Critical incident',
                            textAlign: TextAlign.center,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: _display(34, color: Colors.white),
                          ),
                          if (widget.preview ||
                              incident == null ||
                              incident['title'] != incident['source']) ...[
                            const SizedBox(height: 8),
                            Text(
                              widget.preview
                                  ? 'Preview only. No incident was created.'
                                  : incident == null
                                  ? rehearsal
                                        ? 'No live incident. Confirm you received this page.'
                                        : 'Acknowledge to take responsibility for this incident.'
                                  : incidentTitle(incident, incident['source']),
                              textAlign: TextAlign.center,
                              maxLines: 3,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: Color(0xffefcbd3),
                                fontSize: 16,
                                height: 1.4,
                              ),
                            ),
                          ],
                          SizedBox(height: compact ? 18 : 32),
                          Text(
                            left?.isNegative == true
                                ? 'Acknowledgement overdue by'
                                : 'Time to acknowledge',
                            style: const TextStyle(
                              color: Color(0xffe1b9c3),
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            child: Text(
                              time,
                              style: times.copyWith(
                                fontSize: 60,
                                letterSpacing: -2,
                                color: Colors.white,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                          SizedBox(height: compact ? 20 : 34),
                          SizedBox(
                            width: double.infinity,
                            child: FilledButton.icon(
                              style: FilledButton.styleFrom(
                                minimumSize: const Size(48, 60),
                                backgroundColor: _signal,
                                foregroundColor: const Color(0xff230713),
                                shape: const StadiumBorder(),
                              ),
                              onPressed: !enabled
                                  ? null
                                  : widget.preview
                                  ? () => Navigator.pop(context)
                                  : locked
                                  ? acknowledge
                                  : widget.acknowledge,
                              icon: const PhosphorIcon(
                                PhosphorIconsDuotone.checkCircle,
                              ),
                              label: Text(
                                widget.preview
                                    ? 'End preview'
                                    : sending || widget.busy
                                    ? 'Acknowledging…'
                                    : rehearsal
                                    ? 'Acknowledge drill'
                                    : 'Acknowledge',
                              ),
                            ),
                          ),
                          const SizedBox(height: 8),
                          if (locked || widget.canSilence)
                            TextButton.icon(
                              style: TextButton.styleFrom(
                                foregroundColor: Colors.white,
                                disabledForegroundColor: Colors.white70,
                              ),
                              onPressed: !enabled || quiet > 0 ? null : silence,
                              icon: const PhosphorIcon(
                                PhosphorIconsDuotone.speakerSlash,
                                size: 20,
                              ),
                              label: Text(
                                quiet > 0
                                    ? 'Silenced · ${quiet}s'
                                    : 'Silence 1 min',
                              ),
                            ),
                          if (widget.details != null || (locked && !rehearsal))
                            TextButton(
                              onPressed: !enabled
                                  ? null
                                  : locked
                                  ? () => _alarmChannel.invokeMethod(
                                      'review',
                                      deadline,
                                    )
                                  : widget.details,
                              style: TextButton.styleFrom(
                                foregroundColor: const Color(0xffffbbc4),
                              ),
                              child: Text(
                                locked
                                    ? 'Unlock for details'
                                    : 'Incident details',
                              ),
                            ),
                          if (locked && !rehearsal)
                            const Text(
                              'Silencing does not stop escalation.',
                              textAlign: TextAlign.center,
                              style: TextStyle(color: Colors.white70),
                            ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Beacon extends CustomPainter {
  const _Beacon(this.phase);
  final double phase;
  @override
  void paint(Canvas canvas, Size size) {
    final center = size.center(Offset.zero), r = size.shortestSide / 2;
    final p = Paint()..color = _signal.withValues(alpha: .18);
    canvas.drawCircle(center, r * .49, p);
    p
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5;
    for (final f in [.49, .65, .86]) {
      p.color = _signal.withValues(alpha: 1 - f);
      canvas.drawCircle(center, r * f, p);
    }
    p.color = _signal.withValues(alpha: (1 - phase) * .6);
    canvas.drawCircle(center, r * (.49 + .51 * phase), p);
    for (var i = 0; i < 60; i++) {
      final direction = Offset.fromDirection(math.pi * i / 30);
      p.color = _signal.withValues(alpha: i % 5 == 0 ? .95 : .42);
      canvas.drawLine(
        center + direction * r * .88,
        center + direction * r * (i % 5 == 0 ? .96 : .91),
        p,
      );
    }
  }

  @override
  bool shouldRepaint(_Beacon oldDelegate) => phase != oldDelegate.phase;
}
