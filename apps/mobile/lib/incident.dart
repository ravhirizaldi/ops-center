part of 'main.dart';

const pagerPermissions = {
  'notifications': 'Notifications',
  'channels': 'P1 and P2 alerts',
  'fullScreen': 'Full-screen access',
  'overApps': 'Display over other apps',
  'battery': 'Unrestricted battery',
  'background': 'Background activity',
  'vendorReviewed': 'Phone-specific settings',
};

bool pagerReady(RowData info) =>
    pagerPermissions.keys.every((key) => info[key] == true);

class _PagerSetup extends StatelessWidget {
  const _PagerSetup({
    required this.info,
    required this.refresh,
    required this.logout,
  });
  final RowData info;
  final VoidCallback refresh, logout;
  @override
  Widget build(BuildContext context) {
    final remaining = pagerPermissions.keys.where((key) => info[key] != true);
    final vendor = info['vendor'] ?? '';
    final next = remaining.first;
    final hint = switch (next) {
      'notifications' =>
        'Allow Orbitail to notify you about incoming incidents.',
      'channels' => 'Open notification categories. Allow both P1 and P2 alerts with high importance.',
      'fullScreen' => 'Allow full-screen alarms to wake the display when your phone is locked.',
      'overApps' => 'Choose Orbitail and allow it to show P1 alarms while another app is open.',
      'battery' => 'Allow Orbitail to run without battery optimization so the pager can wake while the phone sleeps.',
      'background' =>
        'Open Battery and remove background restrictions for Orbitail.',
      _ => switch (vendor) {
        'Xiaomi' => 'In Other permissions, allow Show on Lock screen, Open new windows while running in the background and Display pop-up windows. Enable Background autostart if available.',
        'Samsung' => 'In Battery, choose Unrestricted. In Background usage limits, keep Orbitail out of Sleeping and Deep sleeping apps.',
        'Huawei' => 'In App launch, allow auto-launch, secondary launch and running in the background. Allow lock-screen notifications.',
        _ => 'Allow automatic startup, background activity, pop-up alerts and lock-screen notifications wherever available.',
      },
    };
    final colors = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Pager setup'),
        actions: [TextButton(onPressed: logout, child: const Text('Sign out'))],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
          children: [
            _FlightSky(
              'orbi-service',
              Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Set up critical alerts',
                    style: _homeText(25, color: colors.onSurface),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    '${remaining.length} ${remaining.length == 1 ? 'step' : 'steps'} left before you can open the workspace.',
                    style: TextStyle(color: colors.onSurfaceVariant),
                  ),
                ],
              ),
              footer: Padding(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
                child: LinearProgressIndicator(
                  value: 1 - remaining.length / pagerPermissions.length,
                  color: colors.primary,
                  backgroundColor: colors.onSurface.withValues(alpha: .12),
                  minHeight: 8,
                  borderRadius: BorderRadius.circular(8),
                ),
              ),
            ),
            const SizedBox(height: 16),
            Panel(
              Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    next == 'vendorReviewed'
                        ? '$vendor settings'
                        : pagerPermissions[next]!,
                    style: const TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    hint,
                    style: TextStyle(
                      color: colors.onSurfaceVariant,
                      height: 1.5,
                    ),
                  ),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: () => native.invokeMethod('settings', next),
                    child: const Text('Open settings'),
                  ),
                  if (next == 'vendorReviewed') ...[
                    const SizedBox(height: 8),
                    const Text(
                      'Android can’t verify these manufacturer settings. Confirm them on this phone.',
                    ),
                    TextButton(
                      onPressed: () async {
                        await native.invokeMethod('reviewedVendor');
                        if (context.mounted) refresh();
                      },
                      child: const Text('I checked these settings'),
                    ),
                  ],
                ],
              ),
            ),
            for (final entry in pagerPermissions.entries)
              if (entry.key != 'vendorReviewed' || vendor != '')
                ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 8),
                  leading: PhosphorIcon(
                    info[entry.key] == true
                        ? PhosphorIconsDuotone.checkCircle
                        : PhosphorIconsDuotone.circleDashed,
                    color: info[entry.key] == true
                        ? _recoveryColor(colors)
                        : colors.onSurfaceVariant,
                  ),
                  title: Text(entry.value),
                  trailing: info[entry.key] == true
                      ? null
                      : const PhosphorIcon(
                          PhosphorIconsBold.caretRight,
                          size: 16,
                        ),
                  onTap: info[entry.key] == true
                      ? null
                      : () => native.invokeMethod('settings', entry.key),
                ),
          ],
        ),
      ),
      bottomNavigationBar: SafeArea(
        top: false,
        child: TextButton.icon(
          onPressed: refresh,
          icon: const PhosphorIcon(PhosphorIconsDuotone.arrowsClockwise),
          label: const Text('Check again'),
        ),
      ),
    );
  }
}

String pagerStatus(RowData info) {
  if (info['notifications'] == false) return 'Alerts off';
  if (info.isEmpty) return 'Connecting';
  if (info['running'] != true) return 'Reconnecting';
  if ((info['lastSync'] ?? 0) == 0) return 'Connecting';
  if (DateTime.now().millisecondsSinceEpoch - info['lastSync'] > 95000) {
    return 'Offline';
  }
  if (!pagerReady(info) ||
      info['registered'] == false ||
      ['enabled', 'sound', 'dndOff'].any((key) => info[key] != true)) {
    return 'Check pager';
  }
  return 'Connected';
}

class PagerHealth extends StatefulWidget {
  const PagerHealth({super.key});
  @override
  State<PagerHealth> createState() => _PagerHealthState();
}

class _PagerHealthState extends State<PagerHealth> {
  RowData info = {};
  _ScreenTimer? timer;
  bool busy = false;
  @override
  void initState() {
    super.initState();
    read();
    timer = _ScreenTimer(const Duration(seconds: 3), (_) => read());
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  Future<void> read() async {
    final result = await native.invokeMapMethod<String, dynamic>('health');
    if (mounted) setState(() => info = result ?? {});
  }

  Future<void> testAlarm() async {
    setState(() => busy = true);
    try {
      await api('android/test', method: 'POST', body: {});
      if (mounted) notify(context, 'Test sent. Wait for this phone to ring.');
    } catch (e) {
      if (mounted) notify(context, message(e), kind: Notice.error);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget access(String title, PhosphorDuotoneIconData icon, List<String> keys) {
    final colors = Theme.of(context).colorScheme;
    final missing = keys.where((k) => info[k] != true);
    return ExpansionTile(
      key: ValueKey((title, missing.isEmpty)),
      initiallyExpanded: missing.isNotEmpty,
      tilePadding: EdgeInsets.zero,
      shape: const Border(),
      leading: PhosphorIcon(icon, color: colors.onSurface),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
      subtitle: Text(
        missing.isEmpty
            ? '${keys.length} checks complete'
            : 'Check ${pagerPermissions[missing.first]!.toLowerCase()}',
        style: TextStyle(
          color: missing.isEmpty ? _recoveryColor(colors) : colors.error,
        ),
      ),
      children: [
        for (final key in keys)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: PhosphorIcon(
              info[key] == true
                  ? PhosphorIconsDuotone.checkCircle
                  : PhosphorIconsDuotone.warningCircle,
              color: info[key] == true ? _recoveryColor(colors) : colors.error,
              semanticLabel: info[key] == true ? 'Checked' : 'Needs attention',
            ),
            title: Text(
              key == 'vendorReviewed'
                  ? '${info['vendor']} settings'
                  : pagerPermissions[key]!,
            ),
            subtitle: key == 'overApps' && info[key] == false
                ? const Text(
                    'Allow P1 alarms and drills to appear over other apps.',
                  )
                : key == 'vendorReviewed'
                ? Text(
                    info[key] == true
                        ? 'Reviewed manually on this phone'
                        : 'Review settings on this phone',
                  )
                : null,
            trailing: const PhosphorIcon(
              PhosphorIconsBold.caretRight,
              size: 16,
            ),
            onTap: () => native.invokeMethod('settings', key),
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final running = info['running'] == true;
    final colors = Theme.of(context).colorScheme;
    final sky = colors.brightness == Brightness.light ? _morning : _space;
    final status = pagerStatus(info);
    final last = info['lastSync'] ?? 0;
    final volume = info['volume'] as int?;
    final maxVolume = info['maxVolume'] as int?;
    final dnd = info['dndOff'] == false;
    final warning = running && info['enabled'] == false && last != 0
        ? 'Workspace alerts are off. Contact an administrator.'
        : running && info['registered'] == false
        ? 'Alerts may arrive late. Check your internet connection and Google Play services.'
        : status == 'Offline'
        ? 'Check your internet connection. The pager will retry automatically.'
        : null;
    return Scaffold(
      appBar: AppBar(
        backgroundColor: sky,
        foregroundColor: colors.onSurface,
        title: Text(
          'Pager health',
          style: _homeText(24, color: colors.onSurface),
        ),
      ),
      body: SafeArea(
        child: ListView(
          padding: EdgeInsets.zero,
          children: [
            ColoredBox(
              color: sky,
              child: LayoutBuilder(
                builder: (context, box) => Stack(
                  alignment: Alignment.bottomCenter,
                  children: [
                    _art('relay', width: box.maxWidth),
                    Padding(
                      padding: EdgeInsets.fromLTRB(
                        16,
                        8,
                        box.maxWidth * .39,
                        box.maxWidth * .28,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            alignment: Alignment.centerLeft,
                            child: Text(
                              status,
                              style: _homeText(34, color: colors.onSurface),
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            last > 0
                                ? 'Last check ${DateFormat.Hms().format(DateTime.fromMillisecondsSinceEpoch(last))}'
                                : 'Waiting for a server check',
                            style: times.copyWith(
                              color: colors.onSurfaceVariant,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            if (info.isEmpty)
              const LinearProgressIndicator()
            else
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (warning != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 16),
                        child: Text(
                          warning,
                          style: TextStyle(
                            color: colors.error,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    Panel(
                      Column(
                        children: [
                          InkWell(
                            onTap: () =>
                                native.invokeMethod('settings', 'sound'),
                            child: Column(
                              children: [
                                Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        'Alarm volume',
                                        style: _display(22),
                                      ),
                                    ),
                                    if (volume != null && maxVolume != null)
                                      Text(
                                        '$volume / $maxVolume',
                                        style: times.copyWith(
                                          fontSize: 16,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    const SizedBox(width: 8),
                                    const PhosphorIcon(
                                      PhosphorIconsBold.caretRight,
                                      size: 16,
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 16),
                                if (volume != null &&
                                    maxVolume != null &&
                                    maxVolume > 0)
                                  Row(
                                    children: [
                                      for (var i = 0; i < maxVolume; i++)
                                        Expanded(
                                          child: AnimatedContainer(
                                            duration: motion(context),
                                            height: 20,
                                            margin: EdgeInsets.symmetric(
                                              horizontal: maxVolume > 32
                                                  ? .5
                                                  : 1.5,
                                            ),
                                            decoration: BoxDecoration(
                                              color: i < volume
                                                  ? colors.primary
                                                  : Theme.of(context)
                                                        .progressIndicatorTheme
                                                        .linearTrackColor,
                                              borderRadius:
                                                  BorderRadius.circular(4),
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                if (info['sound'] == false)
                                  Text(
                                    'Turn up alarm volume to hear pages.',
                                    style: TextStyle(color: colors.error),
                                  ),
                                const SizedBox(height: 16),
                              ],
                            ),
                          ),
                          const Divider(height: 1),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: const PhosphorIcon(
                              PhosphorIconsDuotone.moon,
                            ),
                            title: const Text('Do Not Disturb'),
                            trailing: Text(
                              dnd ? 'On' : 'Off',
                              style: TextStyle(
                                fontWeight: FontWeight.w600,
                                color: dnd ? colors.error : colors.onSurface,
                              ),
                            ),
                            subtitle: dnd
                                ? const Text('May silence alarms')
                                : null,
                            onTap: () =>
                                native.invokeMethod('settings', 'sound'),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text('Phone settings', style: _display(23)),
                    const SizedBox(height: 8),
                    access(
                      'Notifications & display',
                      PhosphorIconsDuotone.bellRinging,
                      ['notifications', 'channels', 'fullScreen', 'overApps'],
                    ),
                    const Divider(height: 1),
                    access(
                      'Background access',
                      PhosphorIconsDuotone.batteryCharging,
                      [
                        'battery',
                        'background',
                        if ((info['vendor'] ?? '') != '') 'vendorReviewed',
                      ],
                    ),
                    const SizedBox(height: 16),
                    Text(
                      'P1 and P2 alarms repeat until handled. Battery restrictions or a lost connection can delay alerts.',
                      style: TextStyle(
                        color: colors.onSurfaceVariant,
                        height: 1.45,
                      ),
                    ),
                    if (kDebugMode)
                      TextButton.icon(
                        onPressed: () => Navigator.push(
                          context,
                          workPage<void>(const AlarmScreen(preview: true)),
                        ),
                        icon: const PhosphorIcon(PhosphorIconsDuotone.siren),
                        label: const Text('Test P1 screen & sound'),
                      ),
                    if (kDebugMode && running)
                      TextButton(
                        onPressed:
                            busy ||
                                info['enabled'] != true ||
                                info['registered'] != true
                            ? null
                            : testAlarm,
                        child: const Text('Test alarm · 10 seconds'),
                      ),
                    if (kDebugMode && (info['tested'] ?? 0) > 0)
                      Text(
                        'Test received · ${DateFormat.Hms().format(DateTime.fromMillisecondsSinceEpoch(info['tested']))}',
                      ),
                    if (kDebugMode)
                      const Text(
                        'The test pages this phone without creating an incident.',
                      ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class Severity extends StatelessWidget {
  const Severity(this.value, {super.key});
  final String value;
  @override
  Widget build(BuildContext context) {
    final color = switch (value) {
      'P1' => Theme.of(context).colorScheme.error,
      'P2' =>
        Theme.of(context).brightness == Brightness.dark
            ? const Color(0xffffbf84)
            : const Color(0xff934500),
      _ => Theme.of(context).colorScheme.onSurfaceVariant,
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: .10),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        value,
        style: TextStyle(fontWeight: FontWeight.w600, color: color),
      ),
    );
  }
}

String countdown(DateTime deadline, DateTime at) {
  final delta = deadline.difference(at);
  final d = delta.abs();
  final time = [
    d.inHours,
    d.inMinutes % 60,
    d.inSeconds % 60,
  ].map((n) => n.toString().padLeft(2, '0')).join(':');
  return delta.isNegative ? '$time overdue' : time;
}

class _SlaClock extends StatefulWidget {
  const _SlaClock(this.deadline, {required this.urgent});
  final DateTime deadline;
  final bool urgent;
  @override
  State<_SlaClock> createState() => _SlaClockState();
}

class _SlaClockState extends State<_SlaClock> {
  late final _ScreenTimer timer;
  @override
  void initState() {
    super.initState();
    timer = _ScreenTimer(const Duration(seconds: 1), (_) => setState(() {}));
  }

  @override
  void dispose() {
    timer.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final at = now();
    final c = Theme.of(context).colorScheme;
    final urgent = widget.urgent || at.isAfter(widget.deadline);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Wrap(
        spacing: 12,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Text('Response SLA', style: TextStyle(color: c.onSurfaceVariant)),
          Text(
            countdown(widget.deadline, at),
            style: times.copyWith(
              fontSize: 24,
              fontWeight: FontWeight.w700,
              color: urgent ? c.error : c.onSurface,
            ),
          ),
        ],
      ),
    );
  }
}

String incidentTitle(RowData alert, String? source) {
  final title = alert['title'] as String;
  if (title == source) return '';
  final prefix = '$source · ';
  return source != null && title.startsWith(prefix)
      ? title.substring(prefix.length)
      : title;
}

Color _recoveryColor(ColorScheme colors) => colors.brightness == Brightness.dark
    ? const Color(0xff52dbac)
    : const Color(0xff09563b);

class _IncidentSummary extends StatelessWidget {
  const _IncidentSummary(this.data, this.project, this.name);
  final RowData data;
  final String project;
  final String Function(dynamic) name;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final muted = times.copyWith(color: colors.onSurfaceVariant, fontSize: 13);
    final a = data['alert'] as RowData;
    final source = data['source'] as String?;
    final title = incidentTitle(a, source);
    final recovered = a['recoveredAt'] != null;
    final claimed = a['responder'] != null;
    final (status, icon, ink) = recovered
        ? (
            a['closedAt'] == null ? 'Recovered' : 'Closed',
            PhosphorIconsDuotone.checkCircle,
            _recoveryColor(colors),
          )
        : claimed
        ? ('Acknowledged', PhosphorIconsDuotone.userCheck, colors.primary)
        : ('Active', PhosphorIconsDuotone.pulse, colors.error);
    final at = now();
    final elapsed = (recovered ? local(a['recoveredAt']) : at).difference(
      local(a['openedAt']),
    );
    final duration = elapsed.inHours > 0
        ? '${elapsed.inHours}h ${elapsed.inMinutes % 60}m'
        : '${elapsed.inMinutes}m ${elapsed.inSeconds % 60}s';
    Widget metric(String label, String value) => Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: muted),
        const SizedBox(height: 4),
        Text(
          value,
          style: times.copyWith(fontSize: 15, fontWeight: FontWeight.w600),
        ),
      ],
    );
    return Panel(
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              PhosphorIcon(icon, color: ink, size: 22),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  status,
                  style: TextStyle(
                    color: ink,
                    fontSize: 16,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              Severity(a['severity']),
            ],
          ),
          const SizedBox(height: 16),
          Text(source ?? title, style: _homeText(24)),
          if (source != null && title.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              title,
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w500),
            ),
          ],
          const SizedBox(height: 4),
          Text(project, style: muted),
          if ((a['message'] as String).isNotEmpty) ...[
            const SizedBox(height: 8),
            SelectableText(a['message'], style: const TextStyle(height: 1.45)),
          ],
          const SizedBox(height: 16),
          if (!recovered && !claimed && a['deadline'] != null) ...[
            Text('Acknowledge by ${stamp(a['deadline'])}', style: muted),
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                countdown(local(a['deadline']), at),
                style: _homeText(
                  32,
                  color: ink,
                ).copyWith(fontFeatures: times.fontFeatures),
              ),
            ),
          ],
          Divider(height: 28, color: colors.outlineVariant),
          Wrap(
            spacing: 24,
            runSpacing: 8,
            children: [
              metric('Opened', stamp(a['openedAt'])),
              metric('Duration', duration),
              metric('Occurrences', '${a['occurrences']}'),
            ],
          ),
          if (claimed) ...[
            const SizedBox(height: 8),
            Text('Responder · ${name(a['responder'])}', style: muted),
          ],
        ],
      ),
    );
  }
}

class _TimelineItem extends StatelessWidget {
  const _TimelineItem(this.event, this.name, this.last);
  final RowData event;
  final String Function(dynamic) name;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final action = event['action'] as String;
    final (icon, ink) = switch (action) {
      'Recovered' || 'Closure confirmed' => (
        PhosphorIconsDuotone.checkCircle,
        _recoveryColor(colors),
      ),
      'Problem detected' ||
      'Problem repeated' => (PhosphorIconsDuotone.warningCircle, colors.error),
      'Added work note' => (PhosphorIconsDuotone.notePencil, colors.primary),
      'Routed to Backup' ||
      'Routed to PM/PIC' => (PhosphorIconsDuotone.siren, colors.error),
      'Acknowledged' || 'Acknowledged in Telegram' => (
        PhosphorIconsDuotone.userCheck,
        colors.primary,
      ),
      _ => (PhosphorIconsDuotone.broadcast, colors.onSurfaceVariant),
    };
    final detail = [
      if (event['actor'] != null) name(event['actor']),
      if (event['note'] != '') event['note'],
      if (event['activityTitle'] != null) event['activityTitle'],
    ].join(' · ');
    return Stack(
      children: [
        if (!last)
          Positioned(
            left: 17,
            top: 36,
            bottom: 0,
            width: 2,
            child: ColoredBox(color: colors.outlineVariant),
          ),
        CircleAvatar(
          radius: 18,
          backgroundColor: ink.withValues(alpha: .1),
          child: PhosphorIcon(icon, color: ink, size: 21),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(48, 8, 0, 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      action,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    stamp(event['createdAt']),
                    style: times.copyWith(
                      fontSize: 12,
                      color: colors.onSurfaceVariant,
                    ),
                  ),
                ],
              ),
              if (detail.isNotEmpty) ...[
                const SizedBox(height: 4),
                SelectableText(
                  detail,
                  style: TextStyle(
                    color: colors.onSurfaceVariant,
                    height: 1.45,
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

class Incident extends StatefulWidget {
  const Incident({
    super.key,
    required this.id,
    required this.project,
    required this.name,
  });
  final String id;
  final String Function(dynamic) project, name;
  @override
  State<Incident> createState() => _IncidentState();
}

class _IncidentState extends State<Incident> {
  bool get drill => widget.id.startsWith('drill:');
  String get path =>
      drill ? 'drills/${widget.id.substring(6)}' : 'alerts/${widget.id}';
  final note = TextEditingController();
  RowData? data;
  String? error;
  bool busy = false, fetching = false, refreshPending = false;
  bool viewingDetails = false;
  int eventLimit = 50;
  _ScreenTimer? timer;
  void _onRefresh() {
    if (!mounted || ModalRoute.of(context)?.isActive != true) return;
    if (fetching || busy) {
      refreshPending = true;
      return;
    }
    load();
  }

  @override
  void initState() {
    super.initState();
    refreshSignal.addListener(_onRefresh);
    load();
    timer = _ScreenTimer(const Duration(seconds: 1), (t) {
      if (t.tick % 10 == 0 && !busy && data?['alert']['closedAt'] == null) {
        load();
      }
      if (data != null && data!['alert']['recoveredAt'] == null) {
        setState(() {});
      }
    });
  }

  void finishDrill(String result) {
    final route = ModalRoute.of(context)!;
    if (!route.isActive) return;
    notify(
      context,
      result,
      kind: result == 'Drill acknowledged' ? Notice.success : Notice.info,
    );
    if (route.isCurrent) {
      Navigator.pop(context);
    } else {
      Navigator.of(context).removeRoute(route);
    }
  }

  @override
  void dispose() {
    refreshSignal.removeListener(_onRefresh);
    timer?.cancel();
    note.dispose();
    super.dispose();
  }

  Future<void> load() async {
    if (fetching) {
      refreshPending = true;
      return;
    }
    refreshPending = false;
    fetching = true;
    try {
      final result = await api(
        drill || eventLimit == 50 ? path : '$path?limit=$eventLimit',
      );
      if (mounted) {
        if (drill && result['canClaim'] != true) {
          finishDrill(result['result']);
          return;
        }
        setState(() {
          data = result;
          error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => error = message(e));
    } finally {
      fetching = false;
      if (refreshPending && !busy) _onRefresh();
    }
  }

  Future<void> addNote() async {
    final save = await workSheet<bool>(
      context,
      'Add work note',
      (_) => _WorkField(
        label: 'Work performed',
        hint: 'e.g. Restarted the service. Checking error rates.',
        controller: note,
        lines: 4,
      ),
      icon: PhosphorIconsDuotone.notePencil,
      footer: (c) => SizedBox(
        width: double.infinity,
        child: ValueListenableBuilder(
          valueListenable: note,
          builder: (_, value, _) => FilledButton.icon(
            onPressed: value.text.trim().isEmpty
                ? null
                : () => Navigator.pop(c, true),
            icon: const PhosphorIcon(PhosphorIconsDuotone.paperPlaneTilt),
            label: const Text('Save note'),
          ),
        ),
      ),
    );
    if (mounted && save == true) await send('note');
  }

  Future<void> send(String action) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      await api(
        path,
        method: 'PUT',
        body: {
          'version': data!['alert']['version'],
          'action': action,
          if (action == 'note') 'note': note.text.trim(),
        },
      );
      await native.invokeMethod(
        'refresh',
        action == 'acknowledge' ? widget.id : null,
      );
      if (mounted) {
        if (drill) {
          finishDrill('Drill acknowledged');
          return;
        }
        if (action == 'note') note.clear();
        notify(context, switch (action) {
          'acknowledge' => 'Acknowledged',
          'close' => 'Closure confirmed',
          _ => 'Work note saved',
        }, kind: Notice.success);
      }
    } catch (e) {
      if (mounted) notify(context, message(e), kind: Notice.error);
    } finally {
      if (mounted && ModalRoute.of(context)!.isActive) {
        await load();
        if (mounted) setState(() => busy = false);
        if (refreshPending) _onRefresh();
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final a = data?['alert'];
    final waiting =
        a != null && a['responder'] == null && a['recoveredAt'] == null;
    final claim = waiting && data!['canClaim'] == true;
    final edit = data?['assigned'] == true && a['closedAt'] == null;
    final close = edit && a['recoveredAt'] != null;
    if (claim && a['severity'] == 'P1' && !viewingDetails && error == null) {
      return FutureBuilder<bool>(
        future: silenceAvailable,
        builder: (_, snapshot) => AlarmScreen(
          incident: {
            ...a,
            'source': data!['source'],
            'id': widget.id,
            'drill': drill,
          },
          busy: busy,
          canSilence: snapshot.data == true,
          acknowledge: () => send('acknowledge'),
          details: drill ? null : () => setState(() => viewingDetails = true),
        ),
      );
    }
    if (drill) {
      return Scaffold(
        appBar: AppBar(title: const Text('Standby drill')),
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: error == null
                ? const SingleChildScrollView(child: _LoadingRows())
                : Panel(
                    Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          error!,
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                        const SizedBox(height: 16),
                        FilledButton(
                          onPressed: load,
                          child: const Text('Retry'),
                        ),
                      ],
                    ),
                  ),
          ),
        ),
      );
    }
    final colors = Theme.of(context).colorScheme;
    final sky = _WorkspaceSky.alerts(context);
    return Scaffold(
      appBar: AppBar(
        backgroundColor: sky.top,
        titleSpacing: 0,
        title: Text('Incident', style: _homeText(24, color: colors.onSurface)),
        actions: [
          TextButton.icon(
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: widget.id));
              if (context.mounted) {
                notify(context, 'Incident ID copied', kind: Notice.info);
              }
            },
            icon: const PhosphorIcon(PhosphorIconsDuotone.copy, size: 18),
            label: Text('#${widget.id.substring(0, 8)}', style: times),
          ),
          const SizedBox(width: 8),
        ],
      ),
      bottomNavigationBar: !claim && !close
          ? null
          : Material(
              color: colors.surface,
              elevation: 8,
              shadowColor: const Color(0x33143161),
              child: SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                  child: FilledButton.icon(
                    onPressed: busy
                        ? null
                        : () => send(claim ? 'acknowledge' : 'close'),
                    icon: const PhosphorIcon(PhosphorIconsDuotone.checkCircle),
                    label: Text(claim ? 'Acknowledge' : 'Confirm closure'),
                  ),
                ),
              ),
            ),
      body: SafeArea(
        child: CustomPaint(
          painter: sky,
          child: RefreshIndicator(
            onRefresh: load,
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
              children: [
                if (error != null)
                  ListTile(
                    title: Text(error!),
                    trailing: TextButton(
                      onPressed: load,
                      child: const Text('Retry'),
                    ),
                  ),
                if (a == null && error == null) const _LoadingRows(),
                if (a != null) ...[
                  _IncidentSummary(
                    data!,
                    widget.project(a['project']),
                    widget.name,
                  ),
                  if (waiting && ['P1', 'P2'].contains(a['severity']))
                    FutureBuilder<bool>(
                      future: silenceAvailable,
                      builder: (context, snapshot) => snapshot.data == true
                          ? TextButton.icon(
                              onPressed: () async {
                                await native.invokeMethod('silence', widget.id);
                                if (context.mounted) {
                                  notify(
                                    context,
                                    'Silence applies to this phone only. Escalation continues.',
                                  );
                                }
                              },
                              icon: const PhosphorIcon(
                                PhosphorIconsDuotone.speakerSlash,
                              ),
                              label: const Text('Silence 1 min'),
                            )
                          : const SizedBox.shrink(),
                    ),
                  Row(
                    children: [
                      Expanded(child: Text('Timeline', style: _homeText(20))),
                      if (edit)
                        TextButton.icon(
                          onPressed: busy ? null : addNote,
                          icon: const PhosphorIcon(
                            PhosphorIconsDuotone.notePencil,
                            size: 19,
                          ),
                          label: const Text('Add note'),
                        ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  if (a['stage'] != null && a['stage'] > 0)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                        'Escalation · ${a['stage'] == 3
                            ? 'PM/PIC'
                            : a['stage'] == 2
                            ? 'Backup'
                            : a['routedTo'] == null
                            ? 'Project team'
                            : 'L1'}',
                      ),
                      subtitle: Text(
                        '${a['routedTo'] == null ? '' : nameForRoute(a)}Response due ${stamp(a['deadline'])}',
                      ),
                    ),
                  for (final (i, e) in (data!['events'] as List).indexed)
                    _TimelineItem(
                      e,
                      widget.name,
                      i == data!['events'].length - 1,
                    ),
                  if (data!['more'] == true && eventLimit < 250)
                    TextButton(
                      onPressed: fetching
                          ? null
                          : () {
                              eventLimit = math.min(250, eventLimit + 50);
                              load();
                            },
                      child: const Text('Older events'),
                    ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  String nameForRoute(RowData a) => '${widget.name(a['routedTo'])} · ';

  late final Future<bool> silenceAvailable = native
      .invokeMapMethod<String, dynamic>('health')
      .then((v) => v?['running'] == true);
}
