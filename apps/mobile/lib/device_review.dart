part of 'main.dart';

class _DeviceReview extends StatelessWidget {
  const _DeviceReview(this.app);
  final _OpsAppState app;

  @override
  Widget build(BuildContext context) {
    final pending = app.review == 'pending';
    final blocked = app.blocked;
    final colors = Theme.of(context).colorScheme;
    return Material(
      color: Colors.black54,
      child: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: Material(
              color: colors.surface,
              borderRadius: BorderRadius.circular(28),
              clipBehavior: Clip.antiAlias,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SizedBox(
                    height: 142,
                    child: _OrbitSky(
                      child: _art(pending ? 'orbi-clock' : 'orbi-service'),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.all(22),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          blocked
                              ? 'Device check failed'
                              : pending
                              ? 'Waiting for approval'
                              : 'Security review needed',
                          style: _display(26),
                        ),
                        const SizedBox(height: 14),
                        Text(
                          app.reviewDetails ?? '',
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            color: blocked ? colors.error : colors.primary,
                          ),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          blocked
                              ? 'This check cannot be overridden. Verify the official APK, Android security updates and screen lock, then try again.'
                              : pending
                              ? 'An administrator must approve this phone. Sign in again after approval to receive and acknowledge pages.'
                              : 'An administrator can grant this phone temporary pager and ACK access only. The full workspace requires a secure device. Your device model and security findings will accompany the request.',
                        ),
                        const SizedBox(height: 24),
                        FilledButton(
                          onPressed: () =>
                              app.dismissReview(!blocked && !pending),
                          child: Text(
                            blocked
                                ? 'Check again'
                                : pending
                                ? 'Return to sign in'
                                : 'Request approval',
                          ),
                        ),
                        if (!blocked && !pending)
                          TextButton(
                            onPressed: () => app.dismissReview(false),
                            child: const Text('Already approved? Sign in'),
                          ),
                      ],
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

class _LimitedPager extends StatefulWidget {
  const _LimitedPager(this.logout);
  final VoidCallback logout;
  @override
  State<_LimitedPager> createState() => _LimitedPagerState();
}

class _LimitedPagerState extends State<_LimitedPager> {
  List<RowData> pages = [];
  String? error;
  bool busy = false;
  @override
  void initState() {
    super.initState();
    refreshSignal.addListener(load);
    load();
  }

  @override
  void dispose() {
    refreshSignal.removeListener(load);
    super.dispose();
  }

  Future<void> load([RowData? page]) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      if (page != null) {
        final path =
            "${page['drill'] == true ? 'drills' : 'alerts'}/${page['id']}";
        final detail = await api(path);
        await api(
          path,
          method: 'PUT',
          body: {
            'version': detail['alert']['version'],
            'action': 'acknowledge',
          },
        );
        await native.invokeMethod('refresh');
      }
      final result = await api('android/pager');
      pages = [
        ...(result['pages'] as List).cast<RowData>(),
        if (result['drill'] != null)
          {...result['drill'] as RowData, 'drill': true},
      ];
    } catch (e) {
      error = message(e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Orbitail Pager'),
      actions: [
        IconButton(
          onPressed: busy ? null : load,
          icon: const Icon(Icons.refresh),
          tooltip: 'Refresh pages',
        ),
        IconButton(
          onPressed: widget.logout,
          icon: const Icon(Icons.logout),
          tooltip: 'Sign out',
        ),
      ],
    ),
    body: ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const _UpdateBanner(),
        Text('Temporary pager access', style: _display(22)),
        const Text('Only your pending pages and drills are available.'),
        const SizedBox(height: 16),
        if (busy) const LinearProgressIndicator(),
        if (error != null)
          Text(error!)
        else if (!busy && pages.isEmpty)
          const Text('No pending pages.'),
        for (final page in pages)
          ListTile(
            title: Text(
              page['drill'] == true
                  ? 'Standby drill'
                  : "${page['severity']} · Incident ${page['id'].toString().substring(0, 8)}",
            ),
            trailing: FilledButton(
              onPressed: busy ? null : () => load(page),
              child: const Text('ACK'),
            ),
          ),
      ],
    ),
  );
}
