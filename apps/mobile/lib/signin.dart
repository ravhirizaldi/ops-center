part of 'main.dart';

class _SignIn extends StatelessWidget {
  const _SignIn({required this.state});
  final _OpsAppState state;

  Widget field(
    BuildContext context,
    String label,
    TextEditingController controller, {
    bool secret = false,
  }) {
    final colors = Theme.of(context).colorScheme;
    final shape = OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: BorderSide(color: colors.outlineVariant),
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
            fillColor: colors.surface.withValues(alpha: .78),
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
    final reduce = MediaQuery.disableAnimationsOf(context);
    final top = MediaQuery.paddingOf(context).top;
    final height = MediaQuery.sizeOf(context).height;
    final artHeight = (height - 480).clamp(210.0, 380.0);
    // Follow Android's animated IME inset without resizing or remounting the artwork.
    final sheetTop = (artHeight - MediaQuery.viewInsetsOf(context).bottom)
        .clamp(top + 80, artHeight);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(
        statusBarColor: Colors.transparent,
        systemNavigationBarColor: Colors.transparent,
        systemNavigationBarContrastEnforced: false,
        systemNavigationBarIconBrightness: theme.brightness == Brightness.dark
            ? Brightness.light
            : Brightness.dark,
      ),
      child: Scaffold(
        backgroundColor: const Color(0xff1a1236),
        body: LayoutBuilder(
          builder: (context, bounds) {
            return SingleChildScrollView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              child: TweenAnimationBuilder<double>(
                tween: Tween(begin: 0, end: 1),
                duration: reduce
                    ? Duration.zero
                    : const Duration(milliseconds: 650),
                curve: Curves.easeOutCubic,
                builder: (context, t, child) => Stack(
                  children: [
                    Positioned(
                      top: 0,
                      left: 0,
                      right: 0,
                      height: artHeight + 40,
                      child: const _OrbitSky(child: SizedBox.shrink()),
                    ),
                    Positioned(
                      top: top + 68,
                      left: 24,
                      right: 24,
                      height: artHeight - top - 68,
                      child: Transform.translate(
                        offset: Offset(70 * (1 - t), 32 * (1 - t)),
                        child: Transform.rotate(
                          angle: .32 * (1 - t),
                          child: _art(state.blocked ? 'radio' : 'orbi'),
                        ),
                      ),
                    ),
                    Positioned(
                      top: top + 16,
                      left: 0,
                      right: 0,
                      child: const Center(
                        child: _OrbitailWordmark(onSky: true),
                      ),
                    ),
                    Padding(
                      padding: EdgeInsets.only(top: sheetTop + 16 * (1 - t)),
                      child: _Glass(
                        radius: const BorderRadius.vertical(
                          top: Radius.circular(32),
                        ),
                        child: Container(
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              begin: Alignment.topCenter,
                              end: Alignment.bottomCenter,
                              colors: [
                                theme.scaffoldBackgroundColor.withValues(
                                  alpha: .75,
                                ),
                                theme.scaffoldBackgroundColor,
                              ],
                              stops: const [0, .26],
                            ),
                          ),
                          width: bounds.maxWidth,
                          constraints: BoxConstraints(
                            minHeight:
                                (bounds.maxHeight - sheetTop).clamp(
                                  0,
                                  double.infinity,
                                ) +
                                1,
                          ),
                          alignment: Alignment.topCenter,
                          child: SafeArea(
                            top: false,
                            child: Padding(
                              padding: const EdgeInsets.fromLTRB(
                                32,
                                32,
                                32,
                                24,
                              ),
                              child: ConstrainedBox(
                                constraints: const BoxConstraints(
                                  maxWidth: 420,
                                ),
                                child: Opacity(opacity: t, child: child),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                child: AutofillGroup(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        state.blocked ? 'Device check failed' : 'Sign in',
                        style: _display(32),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        state.blocked
                            ? 'Use the signed app on a secure Android device with a screen lock.'
                            : 'Use your workspace account.',
                        style: TextStyle(
                          color: colors.onSurfaceVariant,
                          fontSize: 14,
                        ),
                      ),
                      const SizedBox(height: 24),
                      if (kDebugMode)
                        TextButton.icon(
                          onPressed: () => Navigator.push(
                            context,
                            workPage<void>(const AlarmScreen(preview: true)),
                          ),
                          icon: const PhosphorIcon(PhosphorIconsDuotone.siren),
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
                      ],
                      if (state.error != null) ...[
                        const SizedBox(height: 16),
                        Semantics(
                          liveRegion: true,
                          child: Text(
                            state.error!,
                            style: TextStyle(color: colors.error),
                          ),
                        ),
                      ],
                      const SizedBox(height: 24),
                      _EntryPass(
                        state.blocked
                            ? 'Check again'
                            : state.submitting
                            ? 'Verifying phone…'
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
            );
          },
        ),
      ),
    );
  }
}
