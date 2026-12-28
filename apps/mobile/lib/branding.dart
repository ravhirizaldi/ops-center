part of 'main.dart';

class _OrbitailWordmark extends StatelessWidget {
  const _OrbitailWordmark({this.credit = false, this.onSky = false});
  final bool credit, onSky;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisAlignment: MainAxisAlignment.center,
    children: [
      if (credit) ...[
        Text(
          'Powered by',
          style: TextStyle(
            fontSize: 12,
            color: Theme.of(context).colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(width: 8),
      ],
      _art('mark', width: credit ? 22 : 36),
      SizedBox(width: credit ? 6 : 10),
      Flexible(
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            'Orbitail',
            style: _display(
              credit ? 17 : 30,
              color: onSky ? Colors.white : null,
            ),
          ),
        ),
      ),
    ],
  );
}

class _WorkspaceIdentity extends StatelessWidget {
  const _WorkspaceIdentity(
    this.settings,
    this.logo, {
    this.compact = false,
    this.license = false,
  });
  final RowData settings;
  final Future<Uint8List?>? logo;
  final bool compact, license;

  @override
  Widget build(BuildContext context) {
    final String app = settings['appName'] ?? 'Orbitail';
    final String company = settings['company'] ?? '';
    final size = compact ? 28.0 : 48.0;
    final colors = Theme.of(context).colorScheme;
    final mark = _art('mark', width: size);
    return Row(
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(size * .24),
          child: logo == null
              ? mark
              : FutureBuilder<Uint8List?>(
                  future: logo,
                  key: ObjectKey(logo),
                  builder: (_, snapshot) => snapshot.hasData
                      ? Image.memory(
                          snapshot.data!,
                          width: size,
                          height: size,
                          fit: BoxFit.contain,
                          errorBuilder: (_, _, _) => mark,
                        )
                      : mark,
                ),
        ),
        SizedBox(width: compact ? 8 : 14),
        Expanded(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                license && company.isNotEmpty ? company : app,
                maxLines: compact ? 1 : null,
                overflow: compact ? TextOverflow.ellipsis : null,
                style: _display(compact ? 16 : 21, color: colors.onSurface),
              ),
              if (company.isNotEmpty &&
                  company != app &&
                  (!compact ||
                      MediaQuery.textScalerOf(context).scale(16) <= 21))
                Text(
                  license ? app : company,
                  maxLines: compact ? 1 : null,
                  overflow: compact ? TextOverflow.ellipsis : null,
                  style: TextStyle(
                    fontFamily: 'Inter',
                    fontWeight: FontWeight.w500,
                    fontSize: compact ? 11 : 14,
                    color: colors.onSurfaceVariant,
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

class _OrbitSky extends StatelessWidget {
  const _OrbitSky({required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => Stack(
    fit: StackFit.expand,
    children: [
      SvgPicture.asset(
        'assets/orbit-sky.svg',
        fit: BoxFit.cover,
        excludeFromSemantics: true,
      ),
      child,
    ],
  );
}

Future<void> _aboutOrbitail(
  BuildContext context,
  RowData settings,
  Future<Uint8List?>? logo,
) async {
  final version = native
      .invokeMethod<String>('appVersion')
      .catchError((Object _) => null);
  var flips = 0;
  await workSheet<void>(context, 'About Orbitail', PhosphorIconsDuotone.info, (
    c,
  ) {
    final reduce = MediaQuery.disableAnimationsOf(c);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(24),
          child: SizedBox(
            height: 194,
            child: _OrbitSky(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 16, 0, 16),
                child: Row(
                  children: [
                    Expanded(
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            _art('mark', width: 42),
                            const SizedBox(height: 8),
                            Text(
                              'Orbitail',
                              style: _display(36, color: Colors.white),
                            ),
                            const Text(
                              'ENTERPRISE',
                              style: TextStyle(
                                color: Color(0xffffcf99),
                                letterSpacing: 2.5,
                                fontWeight: FontWeight.w700,
                                fontSize: 12,
                              ),
                            ),
                            const SizedBox(height: 8),
                            const Text(
                              'Keep IT in orbit.',
                              style: TextStyle(color: Colors.white),
                            ),
                          ],
                        ),
                      ),
                    ),
                    Expanded(
                      child: TweenAnimationBuilder<double>(
                        tween: Tween(begin: 0, end: 1),
                        duration: reduce
                            ? Duration.zero
                            : const Duration(milliseconds: 850),
                        curve: Curves.easeOutBack,
                        builder: (_, t, child) => Transform.translate(
                          offset: Offset(128 * (1 - t), 26 * (1 - t)),
                          child: Transform.rotate(
                            angle: .6 * (1 - t),
                            child: child,
                          ),
                        ),
                        child: StatefulBuilder(
                          builder: (context, update) {
                            return Semantics(
                              button: true,
                              label: 'Make Orbi do a space flip',
                              child: GestureDetector(
                                behavior: HitTestBehavior.opaque,
                                onTap: () {
                                  if (reduce) {
                                    notify(
                                      context,
                                      'Orbi says hi!',
                                      kind: Notice.info,
                                    );
                                    return;
                                  }
                                  HapticFeedback.selectionClick();
                                  update(() => flips++);
                                },
                                child: AnimatedRotation(
                                  turns: flips.toDouble(),
                                  duration: reduce
                                      ? Duration.zero
                                      : const Duration(milliseconds: 850),
                                  curve: Curves.easeInOutBack,
                                  child: _art('orbi'),
                                ),
                              ),
                            );
                          },
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        const SizedBox(height: 24),
        Text(
          'Licensed to',
          style: TextStyle(
            color: Theme.of(c).colorScheme.onSurfaceVariant,
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 8),
        _WorkspaceIdentity(settings, logo, license: true),
        const Divider(height: 32),
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            FutureBuilder<String?>(
              future: version,
              builder: (_, snapshot) => Text(
                snapshot.hasData ? 'Android · ${snapshot.data}' : 'Android',
              ),
            ),
            TextButton.icon(
              onPressed: () async {
                try {
                  if (await launchUrl(
                    Uri.parse('https://github.com/ravhirizaldi'),
                    mode: LaunchMode.externalApplication,
                  )) {
                    return;
                  }
                } on PlatformException {
                  // Android may have no app registered for web links.
                }
                if (c.mounted) notify(c, 'Could not open GitHub.');
              },
              icon: const PhosphorIcon(
                PhosphorIconsBold.arrowUpRight,
                size: 16,
              ),
              label: Text('© ${DateTime.now().year} Ravhi Rizaldi'),
            ),
          ],
        ),
      ],
    );
  });
}
