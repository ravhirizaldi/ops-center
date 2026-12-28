part of 'main.dart';

final appearance = ValueNotifier((
  theme: ThemeMode.system,
  reduceMotion: false,
));

Future<void> restoreAppearance() async {
  try {
    final raw = await vault.read(key: 'appearance');
    if (raw == null) return;
    final data = jsonDecode(raw);
    appearance.value = (
      theme: ThemeMode.values.byName(data['theme']),
      reduceMotion: data['reduceMotion'] as bool,
    );
  } catch (_) {
    // A preferences read must not block an incoming page.
  }
}

class PhoneSettings extends StatefulWidget {
  const PhoneSettings({
    super.key,
    required this.name,
    required this.me,
    required this.settings,
    required this.logo,
    required this.timezone,
    required this.pager,
  });
  final String name, timezone;
  final RowData me, settings;
  final Future<Uint8List?>? logo;
  final Future<void> Function() pager;
  @override
  State<PhoneSettings> createState() => _PhoneSettingsState();
}

class _PhoneSettingsState extends State<PhoneSettings> {
  bool saving = false;
  Future<void> account(bool password) async {
    final me = widget.me;
    var name = me['name'] as String, contact = me['contact'] as String? ?? '';
    var current = '', next = '', repeat = '';
    bool busy = false;
    String? error;
    final saved = await workSheet<bool>(
      context,
      password ? 'Change password' : 'My profile',
      PhosphorIconsDuotone.userCircle,
      (c) => StatefulBuilder(
        builder: (context, update) {
          Widget field(
            String label,
            String value,
            ValueChanged<String> onChanged,
          ) => Padding(
            padding: const EdgeInsets.only(bottom: 16),
            child: TextFormField(
              initialValue: value,
              enabled: !busy,
              obscureText: password,
              autocorrect: false,
              enableSuggestions: !password,
              maxLength: password
                  ? 128
                  : label == 'Name'
                  ? 150
                  : 250,
              onChanged: onChanged,
              decoration: InputDecoration(labelText: label, counterText: ''),
            ),
          );
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (password) ...[
                const Text(
                  'Use at least 12 characters. Changing your password signs you out on every device and stops paging until you sign back in.',
                ),
                const SizedBox(height: 16),
                field('Current password', '', (s) => current = s),
                field('New password', '', (s) => next = s),
                field('Confirm password', '', (s) => repeat = s),
              ] else ...[
                Text('@${me['username']} · ${me['role']}'),
                const SizedBox(height: 16),
                field('Name', name, (s) => name = s),
                field('Contact', contact, (s) => contact = s),
              ],
              if (error != null)
                Text(
                  error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              FilledButton(
                onPressed: busy
                    ? null
                    : () async {
                        if (password &&
                            (next.length < 12 ||
                                next != repeat ||
                                current.isEmpty)) {
                          update(
                            () => error = 'Enter the current password and matching new passwords of at least 12 characters.',
                          );
                          return;
                        }
                        if (name.trim().isEmpty) {
                          update(() => error = 'Enter your name.');
                          return;
                        }
                        update(() => busy = true);
                        try {
                          if (password) {
                            await api(
                              'password',
                              method: 'POST',
                              body: {
                                'user': me['id'],
                                'current': current,
                                'password': next,
                              },
                            );
                          } else {
                            await api(
                              'me',
                              method: 'PUT',
                              body: {
                                'version': me['version'],
                                'name': name,
                                'contact': contact,
                              },
                            );
                          }
                          if (c.mounted) Navigator.pop(c, true);
                        } catch (e) {
                          if (context.mounted) {
                            update(() {
                              busy = false;
                              error = message(e);
                            });
                          }
                        }
                      },
                child: Text(
                  password ? 'Change password & sign out' : 'Save profile',
                ),
              ),
            ],
          );
        },
      ),
    );
    if (mounted && saved == true) {
      Navigator.pop(context, password ? 'out' : 'refresh');
    }
  }

  Future<void> devices() async {
    try {
      final rows = await api('me/devices') as List;
      if (!mounted) return;
      final revoke = await workSheet<bool>(
        context,
        'Signed-in devices',
        PhosphorIconsDuotone.devices,
        (c) => Column(
          children: [
            for (final r in rows)
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(
                  r['current'] == 1
                      ? 'This phone'
                      : r['android'] == 1
                      ? 'Android pager'
                      : 'Web browser',
                ),
                subtitle: Text(
                  'Expires ${DateFormat('d MMM y · HH:mm').format(tz.TZDateTime.fromMillisecondsSinceEpoch(tz.local, r['expires']))}',
                ),
              ),
            if (rows.length > 1) ...[
              const Text(
                'Other Android pagers will stop receiving alerts until you sign in again.',
              ),
              TextButton(
                onPressed: () => Navigator.pop(c, true),
                child: const Text('Sign out all other devices'),
              ),
            ],
          ],
        ),
      );
      if (revoke == true) {
        await api('me/devices', method: 'DELETE');
        if (mounted) {
          notify(context, 'Signed out other devices', kind: Notice.success);
        }
      }
    } catch (e) {
      if (mounted) notify(context, message(e), kind: Notice.error);
    }
  }

  Future<void> change({ThemeMode? theme, bool? reduceMotion}) async {
    if (saving) return;
    saving = true;
    final previous = appearance.value;
    final next = (
      theme: theme ?? previous.theme,
      reduceMotion: reduceMotion ?? previous.reduceMotion,
    );
    appearance.value = next;
    try {
      await vault.write(
        key: 'appearance',
        value: jsonEncode({
          'theme': next.theme.name,
          'reduceMotion': next.reduceMotion,
        }),
      );
    } catch (_) {
      appearance.value = previous;
      if (mounted) notify(context, 'Could not save appearance on this phone.');
    } finally {
      saving = false;
    }
  }

  Widget section(String label) => Padding(
    padding: const EdgeInsets.fromLTRB(4, 16, 4, 8),
    child: Text(label, style: _display(24)),
  );

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        flexibleSpace: const _LightField(_lilac),
        title: const Text('Settings'),
      ),
      body: SafeArea(
        child: ValueListenableBuilder(
          valueListenable: appearance,
          builder: (context, prefs, _) => ListView(
            padding: const EdgeInsets.only(bottom: 32),
            children: [
              _LightField(
                _lilac,
                orbits: true,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                  child: _Glass(
                    child: ListTile(
                      contentPadding: const EdgeInsets.all(16),
                      leading: CircleAvatar(
                        radius: 24,
                        backgroundColor: _lilac,
                        foregroundColor: _ink,
                        child: Text(
                          widget.name.characters
                              .take(1)
                              .toString()
                              .toUpperCase(),
                          style: _display(24),
                        ),
                      ),
                      title: Text(widget.name, style: _display(24)),
                      subtitle: Text(widget.timezone),
                      trailing: const PhosphorIcon(
                        PhosphorIconsDuotone.pencilSimple,
                      ),
                      onTap: () => account(false),
                    ),
                  ),
                ),
              ),
              for (final item in <Widget>[
                section('Account'),
                Panel(
                  Column(
                    children: [
                      SheetOption(
                        'Change password',
                        PhosphorIconsDuotone.lock,
                        () => account(true),
                      ),
                      SheetOption(
                        'Signed-in devices',
                        PhosphorIconsDuotone.devices,
                        devices,
                      ),
                    ],
                  ),
                ),
                section('Appearance'),
                Panel(
                  Column(
                    children: [
                      Row(
                        children: [
                          for (final option in const [
                            (
                              ThemeMode.system,
                              'System',
                              PhosphorIconsDuotone.deviceMobile,
                            ),
                            (
                              ThemeMode.light,
                              'Light',
                              PhosphorIconsDuotone.sun,
                            ),
                            (
                              ThemeMode.dark,
                              'Dark OLED',
                              PhosphorIconsDuotone.moonStars,
                            ),
                          ])
                            Expanded(
                              child: Semantics(
                                button: true,
                                selected: prefs.theme == option.$1,
                                child: InkWell(
                                  borderRadius: BorderRadius.circular(17),
                                  onTap: () => change(theme: option.$1),
                                  child: AnimatedContainer(
                                    duration: motion(context),
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 16,
                                    ),
                                    decoration: BoxDecoration(
                                      color: prefs.theme == option.$1
                                          ? _lilac
                                          : Colors.transparent,
                                      borderRadius: BorderRadius.circular(17),
                                    ),
                                    child: Column(
                                      children: [
                                        PhosphorIcon(
                                          option.$3,
                                          size: 28,
                                          color: prefs.theme == option.$1
                                              ? _ink
                                              : colors.onSurfaceVariant,
                                        ),
                                        const SizedBox(height: 8),
                                        Text(
                                          option.$2,
                                          style: TextStyle(
                                            color: prefs.theme == option.$1
                                                ? _ink
                                                : colors.onSurface,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Semantics(
                        toggled: prefs.reduceMotion,
                        child: InkWell(
                          onTap: () =>
                              change(reduceMotion: !prefs.reduceMotion),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 16),
                            child: Row(
                              children: [
                                PhosphorIcon(
                                  PhosphorIconsDuotone.sparkle,
                                  color: colors.primary,
                                ),
                                const SizedBox(width: 8),
                                const Expanded(
                                  child: Text(
                                    'Reduce motion',
                                    style: TextStyle(
                                      fontSize: 16,
                                      fontWeight: FontWeight.w500,
                                    ),
                                  ),
                                ),
                                AnimatedContainer(
                                  duration: motion(context),
                                  width: 46,
                                  height: 28,
                                  padding: const EdgeInsets.all(4),
                                  decoration: BoxDecoration(
                                    color: prefs.reduceMotion
                                        ? colors.primary
                                        : colors.outlineVariant,
                                    borderRadius: BorderRadius.circular(20),
                                  ),
                                  child: AnimatedAlign(
                                    duration: motion(context),
                                    curve: Curves.easeOutCubic,
                                    alignment: prefs.reduceMotion
                                        ? Alignment.centerRight
                                        : Alignment.centerLeft,
                                    child: DecoratedBox(
                                      decoration: BoxDecoration(
                                        shape: BoxShape.circle,
                                        color: prefs.reduceMotion
                                            ? colors.onPrimary
                                            : colors.onSurfaceVariant,
                                      ),
                                      child: const SizedBox.square(
                                        dimension: 20,
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                section('Pager & alerts'),
                Panel(
                  Column(
                    children: [
                      SheetOption(
                        'Pager health',
                        PhosphorIconsDuotone.broadcast,
                        widget.pager,
                      ),
                      SheetOption(
                        'Sound & vibration',
                        PhosphorIconsDuotone.speakerHigh,
                        () => native.invokeMethod('settings', 'notifications'),
                      ),
                      SheetOption(
                        'Full-screen access',
                        PhosphorIconsDuotone.deviceMobile,
                        () => native.invokeMethod('settings', 'fullScreen'),
                      ),
                    ],
                  ),
                ),
                section('Workspace'),
                Panel(_WorkspaceIdentity(widget.settings, widget.logo)),
                const SizedBox(height: 8),
                Panel(
                  Column(
                    children: [
                      SheetOption(
                        'About Orbitail',
                        PhosphorIconsDuotone.info,
                        () => _aboutOrbitail(
                          context,
                          widget.settings,
                          widget.logo,
                        ),
                      ),
                      SheetOption(
                        'Refresh workspace',
                        PhosphorIconsDuotone.arrowsClockwise,
                        () => Navigator.pop(context, 'refresh'),
                      ),
                      SheetOption(
                        'Sign out',
                        PhosphorIconsDuotone.signOut,
                        () => Navigator.pop(context, 'out'),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 24),
                const _OrbitailWordmark(credit: true),
              ])
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: item,
                ),
            ],
          ),
        ),
      ),
    );
  }
}
