part of 'main.dart';

class _OrbitScanner extends StatelessWidget {
  const _OrbitScanner({
    required this.active,
    this.login = false,
    this.cover = false,
    this.cursor = 0,
  });
  final bool active, login, cover;
  final int cursor;
  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    return SizedBox(
      width: 336,
      height: 232,
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: 1),
        duration: motion(context) * 6,
        curve: Curves.easeOutCubic,
        builder: (_, flight, face) => TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: active ? 1 : 0),
          duration: motion(context) * 2,
          curve: Curves.easeOutCubic,
          builder: (_, focus, _) => CustomPaint(
            painter: _Rings(flight, focus, c.primary),
            child: Center(
              child: FractionallySizedBox(
                widthFactor: .84,
                heightFactor: .82,
                child: Transform.translate(
                  offset: Offset(
                    128 * (flight - 1),
                    -36 * math.sin(math.pi * flight) - focus * 8,
                  ),
                  child: Transform.rotate(
                    angle: (flight - 1) * .45 + .12 * focus,
                    child: Transform.scale(scale: 1 - focus * .12, child: face),
                  ),
                ),
              ),
            ),
          ),
        ),
        child: login
            ? FittedBox(
                child: SizedBox(
                  width: 520,
                  height: 500,
                  child: TweenAnimationBuilder<double>(
                    tween: Tween(end: cover ? 1 : 0),
                    duration: motion(context),
                    builder: (_, closed, child) =>
                        TweenAnimationBuilder<double>(
                          tween: Tween(end: (cursor.clamp(0, 20) - 10) * .9),
                          duration: motion(context),
                          builder: (_, x, _) => CustomPaint(
                            foregroundPainter: _Gaze(x, closed),
                            child: child,
                          ),
                        ),
                    child: _art('orbi'),
                  ),
                ),
              )
            : _art('orbi-wave'),
      ),
    );
  }
}

class _Gaze extends CustomPainter {
  const _Gaze(this.x, this.closed);
  final double x, closed;
  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.translate(255, 250);
    canvas.rotate(-11 * math.pi / 180);
    canvas.translate(-255, -250);
    final ink = Paint()
      ..color = const Color(0xff281c46)
      ..strokeWidth = 12
      ..strokeCap = StrokeCap.round;
    for (final cx in [208.0, 296.0]) {
      canvas.drawCircle(
        Offset(cx, 168),
        17,
        Paint()..color = const Color(0xffffac50),
      );
      final pupil = Offset(cx + x * (1 - closed), 171);
      final axis = Offset(10 * closed, 5 * (1 - closed));
      canvas.drawLine(pupil - axis, pupil + axis, ink);
      if (closed > 0) {
        final paw = Offset(cx, 263 - 94 * closed);
        canvas.drawCircle(paw, 31, ink);
        canvas.drawCircle(paw, 25, Paint()..color = const Color(0xfffff9ef));
        canvas.drawCircle(paw, 10, Paint()..color = const Color(0xffff9b57));
      }
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_Gaze old) => old.x != x || old.closed != closed;
}

class _Rings extends CustomPainter {
  const _Rings(this.flight, this.focus, this.color);
  final double flight, focus;
  final Color color;
  @override
  void paint(Canvas canvas, Size size) {
    canvas.translate(size.width / 2, size.height / 2);
    for (int i = 0; i < 3; i++) {
      canvas.save();
      canvas.rotate(
        (i - 1) * (.38 + focus * .5) +
            math.pi * (1 - flight) * (i.isEven ? 1 : -1),
      );
      final r = Rect.fromCenter(
        center: Offset.zero,
        width:
            math.min(size.width * .95, size.height * 1.4) * (1 - focus * .24),
        height: size.height * (.46 + i * .13),
      );
      final p = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.5
        ..color = color.withValues(alpha: .21);
      final a = math.pi * (flight * (i + 1) + focus + .2 * i);
      canvas.drawArc(r, a, math.pi * 2 * flight, false, p);
      p.color = i == 1 ? _sun : color;
      canvas.drawArc(r, a - .85, .85 * flight, false, p);
      canvas.drawCircle(
        Offset(math.cos(a) * r.width / 2, math.sin(a) * r.height / 2),
        i == 1 ? 6 : 4,
        p..style = PaintingStyle.fill,
      );
      canvas.restore();
    }
  }

  @override
  bool shouldRepaint(_Rings old) =>
      old.flight != flight || old.focus != focus || old.color != color;
}

class _SignIn extends StatefulWidget {
  const _SignIn({required this.state});
  final _OpsAppState state;

  @override
  State<_SignIn> createState() => _SignInState();
}

class _SignInState extends State<_SignIn> {
  _OpsAppState get state => widget.state;
  final secretFocus = FocusNode();
  @override
  void dispose() {
    secretFocus.dispose();
    super.dispose();
  }

  Widget field(
    BuildContext context,
    String label,
    TextEditingController controller, {
    bool secret = false,
  }) {
    final colors = Theme.of(context).colorScheme;
    final shape = OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: BorderSide(color: colors.outline),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: controller,
          focusNode: secret ? secretFocus : null,
          enabled: !state.submitting,
          autocorrect: false,
          enableSuggestions: false,
          obscureText: secret && !state.showPassword,
          textInputAction: secret ? TextInputAction.done : TextInputAction.next,
          autofillHints: [
            secret ? AutofillHints.password : AutofillHints.username,
          ],
          onSubmitted: secret ? (_) => state.login() : null,
          decoration: InputDecoration(
            enabledBorder: shape,
            border: shape,
            focusedBorder: shape.copyWith(
              borderSide: BorderSide(color: colors.primary, width: 1.5),
            ),
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 16,
              vertical: 16,
            ),
            fillColor: colors.surface,
            prefixIcon: PhosphorIcon(
              secret
                  ? PhosphorIconsDuotone.lockKey
                  : PhosphorIconsDuotone.userCircle,
              size: 22,
            ),
            suffixIcon: secret
                ? IconButton(
                    tooltip: state.showPassword
                        ? 'Hide password'
                        : 'Show password',
                    onPressed: state.togglePassword,
                    icon: PhosphorIcon(
                      state.showPassword
                          ? PhosphorIconsDuotone.eyeSlash
                          : PhosphorIconsDuotone.eye,
                      size: 21,
                    ),
                  )
                : null,
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context), colors = theme.colorScheme;
    final compact = MediaQuery.viewInsetsOf(context).bottom > 0;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 16, 24, 24),
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                children: [
                  const _OrbitailWordmark(),
                  AnimatedContainer(
                    duration: motion(context),
                    curve: Curves.easeOutCubic,
                    height: compact ? 116 : 224,
                    child: ListenableBuilder(
                      listenable: Listenable.merge([
                        secretFocus,
                        state.username,
                      ]),
                      builder: (context, _) => _OrbitScanner(
                        active: state.submitting,
                        login: !state.blocked,
                        cover: secretFocus.hasFocus && !state.showPassword,
                        cursor: state.username.selection.extentOffset,
                      ),
                    ),
                  ),
                  _Rise(
                    1,
                    AutofillGroup(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(
                            state.blocked
                                ? 'Device check failed'
                                : state.requesting
                                ? 'Request access'
                                : 'Sign in',
                            style: _display(36),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            state.blocked
                                ? 'Use the signed app on a secure Android device with a screen lock.'
                                : state.requesting
                                ? 'Verify your account to request temporary pager access.'
                                : 'Use your workspace account.',
                            style: TextStyle(
                              color: colors.onSurfaceVariant,
                              fontSize: 15,
                            ),
                          ),
                          const SizedBox(height: 24),
                          if (kDebugMode)
                            TextButton.icon(
                              onPressed: () => Navigator.push(
                                context,
                                workPage<void>(
                                  const AlarmScreen(preview: true),
                                ),
                              ),
                              icon: const PhosphorIcon(
                                PhosphorIconsDuotone.siren,
                              ),
                              label: const Text('Test P1 screen & sound'),
                            ),
                          if (!state.blocked) ...[
                            field(context, 'Username', state.username),
                            const SizedBox(height: 16),
                            field(
                              context,
                              'Password',
                              state.password,
                              secret: true,
                            ),
                            if (state.requesting) ...[
                              const SizedBox(height: 16),
                              TextField(
                                controller: state.reason,
                                maxLength: 400,
                                minLines: 2,
                                maxLines: 4,
                                decoration: const InputDecoration(
                                  labelText: 'Reason for request',
                                ),
                              ),
                              TextButton(
                                onPressed: () => setState(() {
                                  state.requesting = false;
                                  state.reason.clear();
                                }),
                                child: const Text('Back to sign in'),
                              ),
                            ],
                          ],
                          if (state.error != null) ...[
                            const SizedBox(height: 16),
                            Semantics(
                              liveRegion: true,
                              child: TweenAnimationBuilder<double>(
                                key: ValueKey(state.error),
                                tween: Tween(begin: 0, end: 1),
                                duration: motion(context) * 2,
                                builder: (_, t, child) => Transform.translate(
                                  offset: Offset(
                                    10 * (1 - t) * math.sin(t * math.pi * 5),
                                    0,
                                  ),
                                  child: child,
                                ),
                                child: Text(
                                  state.error!,
                                  style: TextStyle(color: colors.error),
                                ),
                              ),
                            ),
                          ],
                          const SizedBox(height: 24),
                          _EntryPass(
                            state.blocked
                                ? 'Check again'
                                : state.submitting
                                ? 'Verifying phone…'
                                : state.requesting
                                ? 'Send request'
                                : 'Sign in',
                            state.blocked
                                ? state.check
                                : state.submitting
                                ? null
                                : state.login,
                          ),
                          const SizedBox(height: 24),
                          Text(
                            'Orbitail Enterprise  ·  Keep IT in orbit.',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 12,
                              color: colors.onSurfaceVariant,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
