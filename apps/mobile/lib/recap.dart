part of 'main.dart';

bool canSubmitDay(RowData report) =>
    report['submittedAt'] == null &&
    report['reviewedAt'] == null &&
    ((report['count'] ?? 0) > 0 || (report['coverage'] ?? 0) > 0);

class _DaySummary extends StatelessWidget {
  const _DaySummary(this.work);
  final _WorkspaceState work;

  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final r = work.report;
    final count = r['count'] ?? work.activities.length;
    final signed = r['submittedAt'] != null || r['reviewedAt'] != null;
    final empty = count == 0 && (r['duration'] ?? 0) == 0;
    final summary = Text(
      empty
          ? 'No activities logged'
          : '$count ${count == 1 ? 'activity' : 'activities'} · ${_duration(r['duration'])} logged',
      style: _homeText(14, color: c.onSurfaceVariant),
    );
    final action = AnimatedSwitcher(
      duration: motion(context),
      child: canSubmitDay(r)
          ? FilledButton.icon(
              key: const ValueKey('submit-day'),
              style: FilledButton.styleFrom(
                minimumSize: const Size(48, 48),
                padding: const EdgeInsets.symmetric(horizontal: 16),
                backgroundColor: _blue,
                foregroundColor: Colors.white,
                elevation: 0,
                textStyle: _homeText(14),
              ),
              onPressed: work.loading || work.submitting ? null : work.submit,
              iconAlignment: IconAlignment.end,
              icon: const PhosphorIcon(
                PhosphorIconsBold.paperPlaneTilt,
                size: 17,
              ),
              label: const Text('Submit day'),
            )
          : Semantics(
              key: ValueKey(r['status']),
              liveRegion: true,
              child: Wrap(
                spacing: 6,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  if (signed)
                    Icon(
                      Icons.check_circle_rounded,
                      color: _recoveryColor(c),
                      size: 18,
                    ),
                  Text(
                    r['status'],
                    style: _homeText(
                      14,
                      color: signed
                          ? _recoveryColor(c)
                          : r['status'] == 'Missing'
                          ? c.error
                          : c.onSurfaceVariant,
                    ),
                  ),
                ],
              ),
            ),
    );
    return LayoutBuilder(
      builder: (_, b) =>
          b.maxWidth < 325 || MediaQuery.textScalerOf(context).scale(14) > 16
          ? Wrap(
              spacing: 12,
              runSpacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [summary, action],
            )
          : Row(
              children: [
                Expanded(child: summary),
                const SizedBox(width: 8),
                action,
              ],
            ),
    );
  }
}

class _DailyRecap extends StatefulWidget {
  const _DailyRecap(this.report, this.rows, this.send);
  final RowData report;
  final List<RowData> rows;
  final Future<bool> Function() send;
  @override
  State<_DailyRecap> createState() => _DailyRecapState();
}

class _DailyRecapState extends State<_DailyRecap>
    with SingleTickerProviderStateMixin {
  late final flight = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1050),
  );
  bool busy = false, sent = false;

  @override
  void dispose() {
    flight.dispose();
    super.dispose();
  }

  Future<void> send() async {
    if (busy) return;
    setState(() => busy = true);
    final ok = await widget.send();
    if (!mounted || ModalRoute.isCurrentOf(context) != true) return;
    if (!ok) {
      Navigator.pop(context);
      return;
    }
    setState(() => sent = true);
    if (!MediaQuery.disableAnimationsOf(context)) {
      await flight.forward();
    }
    if (mounted && ModalRoute.isCurrentOf(context) == true) {
      Navigator.pop(context);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final r = widget.report, rows = widget.rows;
    final done = rows.where((a) => a['status'] == 'Completed').length;
    final date = DateFormat('EEEE, d MMMM y').format(DateTime.parse(r['date']));
    final reduced = MediaQuery.disableAnimationsOf(context);
    return PopScope(
      canPop: !busy,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Flexible(
            child: SingleChildScrollView(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(date, style: _homeText(15, color: c.onSurfaceVariant)),
                    const SizedBox(height: 16),
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              FittedBox(
                                fit: BoxFit.scaleDown,
                                child: Text(
                                  _duration(r['duration']),
                                  style: times.copyWith(
                                    fontSize: 46,
                                    fontWeight: FontWeight.w400,
                                    height: 1.1,
                                    letterSpacing: -1.5,
                                  ),
                                ),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                'Time worked',
                                style: _homeText(14, color: c.onSurfaceVariant),
                              ),
                            ],
                          ),
                        ),
                        AnimatedBuilder(
                          animation: flight,
                          builder: (_, child) {
                            final wave = math.sin(math.pi * flight.value);
                            return Transform.translate(
                              offset: Offset(0, -8 * wave),
                              child: Transform.rotate(
                                angle: -.15 * wave,
                                child: child,
                              ),
                            );
                          },
                          child: _art(
                            sent ? 'orbi-salute' : 'orbi-logbook',
                            width: 88,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    if (rows.isNotEmpty)
                      _Segments(done, rows.length, accent: c.primary),
                    const SizedBox(height: 16),
                    for (final (name, value) in [
                      ('Activities', '${r['count']}'),
                      ('Completed', '$done'),
                      (
                        'Follow-ups',
                        '${rows.where((a) => a['required'] == true).length}',
                      ),
                      if ((r['coverage'] ?? 0) > 0)
                        ('Standby coverage', _duration(r['coverage'])),
                    ])
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 7),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text(
                                name,
                                style: const TextStyle(fontSize: 16),
                              ),
                            ),
                            Text(value, style: _homeText(17)),
                          ],
                        ),
                      ),
                    const Divider(height: 28),
                    Text(
                      'Later changes reopen this report.',
                      style: TextStyle(color: c.onSurfaceVariant),
                    ),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(height: 20),
          LayoutBuilder(
            builder: (_, b) => AnimatedBuilder(
              animation: flight,
              builder: (_, _) {
                final t = flight.value;
                final u = Curves.easeOut.transform((t / .72).clamp(0, 1));
                final angle = u * math.pi * 2;
                final arrived = sent && (reduced || t > .68);
                return Stack(
                  alignment: Alignment.center,
                  clipBehavior: Clip.none,
                  children: [
                    AnimatedContainer(
                      duration: motion(context),
                      curve: Curves.easeOutCubic,
                      width: busy ? 56 : b.maxWidth,
                      height: 56,
                      decoration: BoxDecoration(
                        color: arrived ? _recoveryColor(c) : _blue,
                        borderRadius: BorderRadius.circular(32),
                      ),
                      child: busy
                          ? Center(
                              child: arrived
                                  ? Semantics(
                                      liveRegion: true,
                                      label: 'Day submitted',
                                      child: Icon(
                                        Icons.check_rounded,
                                        color: c.brightness == Brightness.dark
                                            ? _ink
                                            : Colors.white,
                                        size: 30,
                                      ),
                                    )
                                  : !sent
                                  ? const SizedBox.square(
                                      dimension: 22,
                                      child: CircularProgressIndicator(
                                        semanticsLabel: 'Submitting day',
                                        strokeWidth: 2,
                                        color: Colors.white,
                                      ),
                                    )
                                  : null,
                            )
                          : TextButton.icon(
                              style: TextButton.styleFrom(
                                foregroundColor: Colors.white,
                              ),
                              onPressed: send,
                              iconAlignment: IconAlignment.end,
                              icon: const PhosphorIcon(
                                PhosphorIconsBold.paperPlaneTilt,
                                size: 20,
                              ),
                              label: Text('Submit day', style: _homeText(17)),
                            ),
                    ),
                    if (sent && !arrived)
                      IgnorePointer(
                        child: Transform.translate(
                          offset: Offset(
                            math.sin(angle) * b.maxWidth * .36,
                            -54 * (1 - math.cos(angle)),
                          ),
                          child: Transform.rotate(
                            angle: -angle,
                            child: const CircleAvatar(
                              radius: 19,
                              backgroundColor: _blue,
                              child: PhosphorIcon(
                                PhosphorIconsFill.paperPlaneTilt,
                                color: Colors.white,
                                size: 22,
                              ),
                            ),
                          ),
                        ),
                      ),
                  ],
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
