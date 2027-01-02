part of 'main.dart';

final _updates = _AppUpdates();

class _AppUpdates extends ChangeNotifier {
  final restricted = ValueNotifier(false);
  RowData? release;
  String? error, hint;
  int? percent;
  bool checking = false, preparing = false;
  bool get busy => checking || preparing || percent != null;
  bool get downloaded => release?['downloaded'] == true;

  Future<void> _read(bool force) async {
    final raw = await native.invokeMethod<String>('checkUpdate', force);
    final next = raw == null ? null : jsonDecode(raw) as RowData;
    if (release?['sha256'] != next?['sha256']) hint = null;
    release = next;
    restricted.value = next?['required'] == true;
  }

  Future<void> check({bool force = false}) async {
    if (busy) return;
    checking = true;
    if (force) error = null;
    notifyListeners();
    try {
      await _read(force);
      error = null;
    } catch (e) {
      error = message(e);
    } finally {
      checking = false;
      notifyListeners();
    }
  }

  void progress(int value) {
    if (percent == null) return;
    percent = value;
    notifyListeners();
  }

  Future<void> proceed(BuildContext sheet) async {
    final data = release;
    if (busy || data == null) return;
    error = hint = null;
    preparing = downloaded;
    if (!preparing) percent = 0;
    notifyListeners();
    try {
      if (!preparing) {
        await native.invokeMethod<void>('downloadUpdate', data['sha256']);
        data['downloaded'] = true;
        return;
      }
      await native.invokeMethod<void>('prepareUpdate', data['sha256']);
      // A page, lock or dismissed sheet must never bring up an installer later.
      if (!sheet.mounted ||
          ModalRoute.of(sheet)?.isCurrent != true ||
          WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed) {
        return;
      }
      if (await native.invokeMethod<bool>('installUpdate') == false) {
        hint = 'Allow installs from Orbitail in Android settings, then return and tap Install again.';
      }
    } catch (e) {
      error = message(e);
      try {
        await _read(false);
      } catch (_) {
        // Keep the original download or installer error.
      }
    } finally {
      preparing = false;
      percent = null;
      notifyListeners();
    }
  }
}

class _UpdateBanner extends StatelessWidget {
  const _UpdateBanner();

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: _updates,
    builder: (context, _) {
      final data = _updates.release;
      if (data == null) return const SizedBox.shrink();
      final label = _updates.restricted.value
          ? 'Update required'
          : _updates.downloaded
          ? 'Ready to install'
          : data['recommended'] == true
          ? 'Recommended update'
          : 'Update available';
      return Material(
        color: _space,
        child: InkWell(
          onTap: () => _showUpdate(context),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Row(
              children: [
                _art('orbi-dispatch', width: 48, height: 50),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    '$label · ${data['versionName']}',
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w600,
                      fontSize: 13,
                    ),
                  ),
                ),
                if (_updates.percent != null)
                  Text(
                    '${_updates.percent}%',
                    style: times.copyWith(color: _butter),
                  ),
                const PhosphorIcon(
                  PhosphorIconsBold.caretRight,
                  color: _butter,
                  size: 18,
                ),
              ],
            ),
          ),
        ),
      );
    },
  );
}

Future<void> _showUpdate(BuildContext context, {bool refresh = false}) {
  if (refresh || _updates.release == null) {
    unawaited(_updates.check(force: true));
  }
  return workSheet<void>(
    context,
    'Orbitail update',
    (c) => ListenableBuilder(
      listenable: _updates,
      builder: (context, _) {
        final data = _updates.release;
        final changes =
            (data?['changes'] as List?)?.cast<String>() ?? const <String>[];
        final percent = _updates.percent;
        final colors = Theme.of(context).colorScheme;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_updates.checking) const LinearProgressIndicator(),
            if (data == null && _updates.error == null)
              Padding(
                padding: const EdgeInsets.all(16),
                child: Text(
                  _updates.checking
                      ? 'Checking for updates…'
                      : 'Orbitail is up to date.',
                  textAlign: TextAlign.center,
                ),
              ),
            if (data != null) ...[
              ClipRRect(
                borderRadius: BorderRadius.circular(22),
                child: SizedBox(
                  height: 118,
                  child: _OrbitSky(
                    child: Row(
                      children: [
                        const SizedBox(width: 18),
                        Expanded(
                          child: FittedBox(
                            fit: BoxFit.scaleDown,
                            alignment: Alignment.centerLeft,
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Orbitail ${data['versionName']}',
                                  style: _display(24, color: Colors.white),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  'Build ${data['versionCode']} · ${(data['size'] / 1000000).toStringAsFixed(1)} MB',
                                  style: const TextStyle(color: _butter),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(width: 116, child: _Orbi('orbi-pilot')),
                      ],
                    ),
                  ),
                ),
              ),
              if (changes.isNotEmpty) ...[
                const SizedBox(height: 16),
                Text('What’s new', style: _display(18)),
                for (final change in changes)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text('• $change'),
                  ),
              ],
              const SizedBox(height: 16),
              if (percent != null) ...[
                LinearProgressIndicator(
                  value: percent == 100 ? null : percent / 100,
                ),
                const SizedBox(height: 8),
                Text(
                  percent == 100 ? 'Verifying APK…' : 'Downloading · $percent%',
                  style: times,
                ),
              ] else
                Text(
                  _updates.hint ??
                      (_updates.downloaded
                          ? 'APK verified. Android will ask you to confirm installation. The pager will restart during the update.'
                          : 'Download the signed ARM64 APK from GitHub. You choose when to install.'),
                  style: TextStyle(color: colors.onSurfaceVariant),
                ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: _updates.busy
                    ? null
                    : () => _updates.proceed(context),
                child: Text(
                  _updates.preparing
                      ? 'Checking pager and APK…'
                      : _updates.downloaded
                      ? 'Install update'
                      : 'Download update',
                ),
              ),
            ],
            if (_updates.error != null)
              Text(_updates.error!, style: TextStyle(color: colors.error)),
            TextButton(
              onPressed: _updates.busy
                  ? null
                  : () => _updates.check(force: true),
              child: const Text('Check again'),
            ),
          ],
        );
      },
    ),
  );
}
