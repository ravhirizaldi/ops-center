part of 'main.dart';

class MinutesPreview extends StatefulWidget {
  const MinutesPreview(this.event, {super.key});
  final RowData event;
  @override
  State<MinutesPreview> createState() => _MinutesPreviewState();
}

class _MinutesPreviewState extends State<MinutesPreview> {
  RowData? record;
  String? error;
  bool ready = false, reading = false, again = false;

  @override
  void initState() {
    super.initState();
    minutesSignal.addListener(onMinutes);
    refreshSignal.addListener(refresh);
    load();
  }

  void refresh() {
    if (!refreshSignal.value.alertsOnly) load();
  }

  void onMinutes() {
    final parts = minutesSignal.value.split(':');
    if (parts.length == 3) {
      if (parts[1] != widget.event['id']) return;
      final version = int.tryParse(parts[2]);
      if (version != null && version <= (record?['version'] ?? 0)) return;
    }
    load();
  }

  @override
  void dispose() {
    minutesSignal.removeListener(onMinutes);
    refreshSignal.removeListener(refresh);
    super.dispose();
  }

  Future<void> load() async {
    if (reading) {
      again = true;
      return;
    }
    reading = true;
    try {
      final result = await api('minutes/${widget.event['id']}');
      if (!mounted) return;
      final RowData? next = result['record'];
      if (ready && error == null && next?['version'] == record?['version']) {
        return;
      }
      setState(() {
        record = next;
        ready = true;
        error = null;
      });
    } catch (e) {
      if (mounted) setState(() => error = message(e));
    } finally {
      reading = false;
      if (mounted && again) {
        again = false;
        load();
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    final sky = _WorkspaceSky.alerts(context);
    final RowData? doc = record?['document'];
    final id = doc?['language'] == 'ID';
    final discussion = _journalText(
      doc?['discussion'] ?? widget.event['minutes'],
    );
    final parties = doc?['parties'] ?? [];
    final actions = doc?['actions'] ?? [];
    final files = doc?['files'] ?? [];
    Widget heading(String label) => Padding(
      padding: const EdgeInsets.only(top: 16, bottom: 8),
      child: Semantics(
        header: true,
        child: Text(label, style: _homeText(18, color: c.primary)),
      ),
    );
    Widget body(String value) => SelectableText(
      value,
      style: TextStyle(fontSize: 15, height: 1.55, color: c.onSurface),
    );
    return _PageDepth(
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: sky.top,
          title: Text(
            id ? 'Notulen Rapat' : 'Minutes of Meeting',
            style: _homeText(20),
          ),
        ),
        body: SafeArea(
          child: CustomPaint(
            painter: sky,
            child: RefreshIndicator(
              onRefresh: load,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.all(16),
                children: [
                  if (error != null)
                    Panel(
                      Column(
                        children: [
                          Text(error!),
                          TextButton(
                            onPressed: load,
                            child: const Text('Retry'),
                          ),
                        ],
                      ),
                    ),
                  if (!ready && error == null) const _LoadingRows(),
                  if (ready && doc == null && discussion.isEmpty)
                    Panel(
                      Column(
                        children: [
                          const SizedBox.square(
                            dimension: 112,
                            child: _Orbi('orbi-logbook'),
                          ),
                          Text('No meeting minutes yet', style: _homeText(18)),
                          const SizedBox(height: 6),
                          Text(
                            'Minutes added on the web will appear here.',
                            textAlign: TextAlign.center,
                            style: TextStyle(color: c.onSurfaceVariant),
                          ),
                        ],
                      ),
                    )
                  else if (ready) ...[
                    Material(
                      color: const Color(0xff084945),
                      borderRadius: BorderRadius.circular(24),
                      child: Padding(
                        padding: const EdgeInsets.all(18),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            if (doc != null) ...[
                              Wrap(
                                alignment: WrapAlignment.spaceBetween,
                                spacing: 10,
                                runSpacing: 8,
                                children: [
                                  Text(
                                    doc['company'],
                                    style: _homeText(14, color: Colors.white),
                                  ),
                                  Text(
                                    'Rev ${record!['revision']} · ${record!['finalized']
                                        ? 'Final'
                                        : id
                                        ? 'Draf'
                                        : 'Draft'}',
                                    style: _homeText(
                                      14,
                                      color: const Color(0xffbef1e7),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 14),
                            ],
                            Text(
                              doc?['title'] ?? widget.event['title'],
                              style: _display(23, color: Colors.white),
                            ),
                            for (final line in [
                              doc?['when'],
                              doc?['location'] ?? widget.event['location'],
                              doc?['client'],
                              doc?['project'],
                              doc?['task'],
                            ])
                              if (line != null && line != '')
                                Padding(
                                  padding: const EdgeInsets.only(top: 8),
                                  child: Text(
                                    line,
                                    style: _homeText(
                                      14,
                                      color: const Color(0xffbef1e7),
                                    ),
                                  ),
                                ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    Panel(
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          if (parties.isNotEmpty)
                            ExpansionTile(
                              tilePadding: EdgeInsets.zero,
                              leading: const PhosphorIcon(
                                PhosphorIconsDuotone.usersThree,
                              ),
                              title: Text(
                                id ? 'Peserta' : 'Participants',
                                style: _homeText(16),
                              ),
                              expandedCrossAxisAlignment:
                                  CrossAxisAlignment.stretch,
                              children: [
                                for (final party in parties) ...[
                                  Text(
                                    [
                                      party['company'],
                                      party['role'],
                                    ].where((s) => s != '').join(' · '),
                                    style: _homeText(15),
                                  ),
                                  if (party['people'] != '')
                                    body(party['people']),
                                  const SizedBox(height: 12),
                                ],
                              ],
                            ),
                          if (discussion.isNotEmpty) ...[
                            heading(id ? 'Pembahasan' : 'Discussion'),
                            body(discussion),
                          ],
                          for (final section in doc?['sections'] ?? []) ...[
                            if (section['heading'] != '')
                              heading(section['heading']),
                            body(_journalText(section['text'])),
                          ],
                          for (final table in doc?['tables'] ?? [])
                            Padding(
                              padding: const EdgeInsets.only(top: 16),
                              child: SingleChildScrollView(
                                scrollDirection: Axis.horizontal,
                                child: Table(
                                  defaultColumnWidth: const FixedColumnWidth(
                                    142,
                                  ),
                                  border: TableBorder.all(
                                    color: c.outlineVariant,
                                  ),
                                  children: [
                                    for (final row in table)
                                      TableRow(
                                        decoration: row == table.first
                                            ? BoxDecoration(
                                                color:
                                                    c.surfaceContainerHighest,
                                              )
                                            : null,
                                        children: [
                                          for (final cell in row)
                                            Padding(
                                              padding: const EdgeInsets.all(10),
                                              child: body(cell),
                                            ),
                                        ],
                                      ),
                                  ],
                                ),
                              ),
                            ),
                          if (actions.isNotEmpty)
                            heading(id ? 'Tindak lanjut' : 'Action items'),
                          for (final item in actions) ...[
                            body(item['description']),
                            Text(
                              [
                                item['owner'],
                                item['due'],
                              ].where((s) => s != '').join(' · '),
                              style: _homeText(13, color: c.onSurfaceVariant),
                            ),
                            if (item != actions.last) const Divider(height: 24),
                          ],
                          if (files.isNotEmpty)
                            heading(id ? 'Lampiran' : 'Attachments'),
                          for (final file in files) _Attachment(file),
                          if (doc?['signatures'] == true) ...[
                            heading(id ? 'Tanda tangan' : 'Signatures'),
                            for (final party in parties) Text(party['company']),
                          ],
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
