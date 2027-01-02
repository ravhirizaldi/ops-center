import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opscenter/main.dart';
import 'package:timezone/data/latest.dart' as tz;
import 'package:timezone/timezone.dart' as zone;

void main() {
  setUpAll(tz.initializeTimeZones);
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));
  test('only unsigned days with activity or standby can be submitted', () {
    expect(canSubmitDay({'count': 0, 'coverage': 0}), isFalse);
    expect(canSubmitDay({'count': 0, 'coverage': 90}), isTrue);
    expect(canSubmitDay({'count': 1, 'duration': 0}), isTrue);
    expect(
      canSubmitDay({'count': 1, 'submittedAt': '2026-12-28T09:00:00Z'}),
      isFalse,
    );
    expect(
      canSubmitDay({'coverage': 90, 'reviewedAt': '2026-12-28T10:00:00Z'}),
      isFalse,
    );
  });
  test(
    'independent and linked logs share a category without merging records',
    () {
      final rows = <RowData>[
        {'category': 'Troubleshooting', 'member': 'me'},
        {'category': 'Deployment', 'member': 'me', 'event': 'visit'},
        {
          'category': 'Troubleshooting',
          'member': 'me',
          'project': 'support',
          'ticket': 'INC-2048',
        },
      ];
      expect(activityGroups(rows), [
        [rows[0], rows[2]],
        [rows[1]],
      ]);
    },
  );
  test('timeline shares lanes only across connected overlaps', () {
    expect(timelineLanes([(90, 120), (30, 90), (0, 100), (130, 150)]), [
      (lane: 1, count: 2),
      (lane: 1, count: 2),
      (lane: 0, count: 2),
      (lane: 0, count: 1),
    ]);
  });
  test('timeline clips overnight duty in the workspace zone and leaves untimed work off the clock', () {
    final previous = zone.local;
    addTearDown(() => zone.setLocalLocation(previous));
    zone.setLocalLocation(zone.getLocation('Asia/Jakarta'));
    final day = DateTime(2026, 12, 28);
    final night = {
      'start': '2026-12-27T16:30:00Z',
      'end': '2026-12-28T01:00:00Z',
    };
    expect(timeRange(night, day), (0, 480));
    expect(timeRange(night, DateTime(2026, 12, 27)), (1410, 1440));
    expect(timeRange({'startTime': '08:15', 'endTime': '09:30'}, day), (
      495,
      570,
    ));
    expect(timeRange({'startTime': '08:15'}, day), (0, 0));
  });
  test(
    'day log compares workspace times and keeps unlogged events separate',
    () {
      final previous = zone.local;
      addTearDown(() => zone.setLocalLocation(previous));
      zone.setLocalLocation(zone.getLocation('Asia/Jakarta'));
      final event = <String, dynamic>{
        'start': '2026-12-28T02:00:00Z',
        'end': '2026-12-28T03:00:00Z',
      };
      final entries = dayLog(
        DateTime(2026, 12, 28),
        [
          {'title': 'Notes'},
          {'startTime': '09:00'},
          {'startTime': '08:30'},
        ],
        [
          event,
          {
            ...event,
            'start': '2026-12-27T15:00:00Z',
            'end': '2026-12-27T17:00:00Z',
          },
        ],
      );
      expect(entries.map((entry) => (entry.time, entry.event)), [
        ('08:30', false),
        ('09:00', true),
        ('09:00', false),
        ('', false),
      ]);
      expect(entries[1].row, same(event));
    },
  );
  test(
    'only visits with a shared destination and time window form one stop',
    () {
      final first = <String, dynamic>{
        'location': 'Jakarta',
        'start': '2026-12-28T02:00:00Z',
        'end': '2026-12-28T03:00:00Z',
        'participants': ['a', 'b'],
      };
      final second = {
        ...first,
        'location': ' jakarta ',
        'start': '2026-12-28T09:00:00+07:00',
        'participants': ['b', 'c'],
      };
      final later = {...first, 'end': '2026-12-28T04:00:00Z'};
      final other = {...first, 'location': 'Depok'};
      final unknown = {...first, 'location': ''};
      expect(groupVisits([first, other, second, later, unknown, unknown]), [
        [first, second],
        [other],
        [later],
        [unknown],
        [unknown],
      ]);
    },
  );
  test(
    'duty lists visits in local order for participants, not the dispatcher',
    () {
      final previous = zone.local;
      addTearDown(() => zone.setLocalLocation(previous));
      zone.setLocalLocation(zone.getLocation('Asia/Jakarta'));
      final visit = <String, dynamic>{
        'organizer': 'dispatcher',
        'type': 'Onsite Visit',
        'participants': ['a', 'b'],
        'start': '2026-12-27T23:00:00Z',
        'end': '2026-12-28T01:00:00Z',
      };
      final office = <String, dynamic>{
        'member': 'a',
        'status': 'Office',
        'start': '2026-12-28T02:00:00Z',
        'end': '2026-12-28T09:00:00Z',
      };
      final plans = dutyByMember(
        DateTime(2026, 12, 28),
        [office],
        [
          visit,
          {
            ...visit,
            'start': '2026-12-27T15:00:00Z',
            'end': '2026-12-27T17:00:00Z',
          },
        ],
      );
      expect(plans, {
        'a': [visit, office],
        'b': [visit],
      });
    },
  );
  test(
    'conflicts use shared attendance, not dispatchers or touching boundaries',
    () {
      final visit = <String, dynamic>{
        'id': 'visit',
        'type': 'Onsite Visit',
        'organizer': 'dispatcher',
        'participants': ['engineer'],
        'start': '2026-12-28T00:00:00Z',
        'end': '2026-12-28T01:00:00Z',
      };
      final meeting = {
        ...visit,
        'id': 'meeting',
        'type': 'Meeting',
        'participants': <String>[],
      };
      expect(conflictsWith(visit, meeting), isFalse);
      expect(conflictsWith(visit, visit), isFalse);
      meeting['organizer'] = 'engineer';
      expect(conflictsWith(visit, meeting), isTrue);
      expect(
        conflictsWith(visit, {
          ...meeting,
          'start': visit['end'],
          'end': '2026-12-28T02:00:00Z',
        }),
        isFalse,
      );
      expect(
        conflictsWith(visit, {...meeting, 'status': 'Cancelled'}),
        isFalse,
      );
    },
  );
  testWidgets('chained flings never replay a distant dock tap', (tester) async {
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(native, (
      call,
    ) async {
      if (call.method != 'request') return null;
      final path = call.arguments['path'] as String;
      return jsonEncode(switch (path.split('?').first) {
        'me' => {
          'me': {'id': 'me', 'name': 'Ada'},
          'settings': {'timezone': 'Asia/Jakarta'},
        },
        'day-reports' => [
          {'member': 'me', 'duration': 0, 'coverage': 0, 'status': 'Draft'},
        ],
        _ => {'count': 0, 'items': [], 'more': false},
      });
    });
    await tester.pumpWidget(
      MaterialApp(
        theme: opsTheme(Brightness.dark),
        home: Workspace(logout: () {}),
      ),
    );
    await tester.pumpAndSettle();
    WorkDock dock() => tester.widget<WorkDock>(find.byType(WorkDock));
    Future<void> swipe() async {
      await tester.flingFrom(
        const Offset(320, 105),
        const Offset(-255, 0),
        5000,
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 48));
    }

    await swipe();
    expect(dock().page, inExclusiveRange(0, 1));
    await swipe();
    var previous = dock().page;
    expect(previous, inExclusiveRange(1, 2));
    for (var frame = 0; frame < 40; frame++) {
      await tester.pump(const Duration(milliseconds: 32));
      expect(dock().page, inInclusiveRange(previous, 2.0));
      expect(dock().jumpFrom, isNull);
      previous = dock().page;
    }
    expect(dock().page, 2);
    await tester.pumpWidget(const SizedBox.shrink());
  });
  testWidgets(
    'search starts with work, combines live incidents and clears late results',
    (tester) async {
      final pending = Completer<String>();
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(native, (
        call,
      ) async {
        if (call.method != 'request') return null;
        final path = call.arguments['path'] as String;
        if (path.startsWith('search?')) return pending.future;
        return jsonEncode(switch (path.split('?').first) {
          'me' => {
            'me': {'id': 'me', 'name': 'Ada'},
            'settings': {'timezone': 'Asia/Jakarta'},
          },
          'users' => {
            'items': [
              {'id': 'me', 'name': 'Ada', 'active': true},
            ],
          },
          'tasks' => {
            'items': [
              {
                'archived': false,
                'assignee': 'me',
                'collaborators': [],
                'priority': 'Medium',
                'title': 'Inspect router',
                'id': 'ref',
                'status': 'To Do',
                'end': dateKey(now()),
              },
            ],
          },
          'day-reports' => [
            {'member': 'me', 'duration': 0, 'coverage': 0, 'status': 'Draft'},
          ],
          'alerts' => {
            'count': 1,
            'items': [
              if (path.contains('q=router'))
                {
                  'source': 'Router down',
                  'severity': 'P1',
                  'title': 'Offline',
                  'id': 'alarm',
                },
            ],
            'more': false,
          },
          _ => {'items': [], 'more': false},
        });
      });
      await tester.pumpWidget(
        MaterialApp(
          theme: opsTheme(Brightness.light),
          home: Workspace(logout: () {}),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Search workspace'));
      await tester.pumpAndSettle();
      expect(find.text('My open tasks'), findsOneWidget);
      expect(find.text('Inspect router'), findsOneWidget);
      expect(find.text('Log work'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'router');
      await tester.pump(const Duration(milliseconds: 350));
      expect(find.text('Inspect router'), findsOneWidget);
      await tester.tap(find.byTooltip('Clear search'));
      pending.complete('[]');
      await tester.pumpAndSettle();
      expect(find.text('Router down'), findsNothing);
      await tester.enterText(find.byType(TextField), 'router');
      await tester.pump(const Duration(milliseconds: 350));
      await tester.pumpAndSettle();
      expect(find.text('Router down'), findsOneWidget);
      await tester.tap(find.text('Incidents').first);
      await tester.pumpAndSettle();
      expect(find.text('Inspect router'), findsNothing);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
  testWidgets('cold launcher task waits for unlock and posts checklist once', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final auth = Completer<bool>();
    final writes = <RowData>[];
    var read = false;
    var intent = true;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(native, (
      call,
    ) async {
      if (call.method == 'check') return true;
      if (call.method == 'intent') {
        final first = intent;
        intent = false;
        return {if (first) 'shortcut': 'task'};
      }
      if (call.method == 'unlock') return auth.future;
      if (call.method == 'health') {
        return {
          for (final key in pagerPermissions.keys) key: true,
          'lastSync': 1,
        };
      }
      if (call.method != 'request') return null;
      expect(auth.isCompleted, isTrue);
      final path = (call.arguments['path'] as String).split('?').first;
      if (path == 'notifications/notice') {
        expect(call.arguments['method'], 'PUT');
        expect(call.arguments['live'], isTrue);
        read = true;
        return '{}';
      }
      if (path == 'tasks/new' && call.arguments['method'] == 'PUT') {
        expect(call.arguments['live'], isTrue);
        final row = jsonDecode(call.arguments['body']) as RowData;
        expect(row['version'], writes.length);
        writes.add(row);
        return jsonEncode({'version': writes.length});
      }
      if (call.arguments['method'] == 'POST') {
        expect(path, 'tasks');
        writes.add(jsonDecode(call.arguments['body']));
        return jsonEncode({
          ...writes.last,
          'version': 1,
          'id': 'new',
          'archived': false,
        });
      }
      return jsonEncode(switch (path) {
        'me' => {
          'me': {'id': 'me', 'name': 'Ada'},
          'settings': {'timezone': 'Asia/Jakarta'},
        },
        'users' => {
          'items': [
            {'active': true, 'name': 'Ada', 'id': 'me'},
            {'active': true, 'name': 'Ben', 'id': 'b'},
            {'active': true, 'name': 'Cleo', 'id': 'c'},
          ],
        },
        'schedules' => {
          'items': [
            {
              'archived': false,
              'organizer': 'me',
              'participants': ['b', 'c'],
              'type': 'Onsite Visit',
              'status': 'Confirmed',
              'title': 'Inspect UPS',
              'location': 'Jakarta',
              'start': DateTime.now()
                  .toUtc()
                  .subtract(const Duration(hours: 1))
                  .toIso8601String(),
              'end': DateTime.now()
                  .toUtc()
                  .add(const Duration(hours: 1))
                  .toIso8601String(),
            },
          ],
        },
        'day-reports' => [
          {'member': 'me', 'duration': 0, 'coverage': 0, 'status': 'Draft'},
        ],
        'alerts' => {'count': 0, 'items': [], 'more': false},
        'notifications' => {
          'unread': 1,
          'more': false,
          'items': [
            {
              'id': 'notice',
              'entity': 'new',
              'kind': 'tasks',
              'text': 'New assignment',
              'createdAt': '2026-12-28T01:00:00Z',
              'seen': 0,
            },
          ],
        },
        'tasks/new' => {...writes.last, 'id': 'new', 'version': 1},
        _ => {'items': [], 'more': false},
      });
    });
    await tester.pumpWidget(const OpsApp());
    await tester.pumpAndSettle();
    expect(find.text('Task title'), findsNothing);
    await tester.tap(find.text('Unlock workspace'));
    await tester.pump();
    expect(find.text('Verifying…'), findsOneWidget);
    auth.complete(true);
    await tester.pumpAndSettle();
    expect(find.text('Task title'), findsOneWidget);
    await tester.enterText(find.byType(TextField).first, 'Inspect backups');
    final collaborators = find.text('Collaborators');
    await tester.ensureVisible(collaborators);
    await tester.tap(collaborators);
    await tester.pumpAndSettle();
    expect(find.byType(CheckboxListTile), findsNWidgets(2));
    await tester.tap(find.text('Ben'));
    await tester.pump();
    expect(find.text('Done (1)'), findsOneWidget);
    await tester.enterText(
      find.widgetWithText(TextField, 'Search by name'),
      'cle',
    );
    await tester.pumpAndSettle();
    expect(find.text('Ben'), findsNothing);
    await tester.tap(find.text('Cleo'));
    await tester.pump();
    await tester.tap(find.text('Done (2)'));
    await tester.pumpAndSettle();
    expect(find.byType(InputChip), findsNWidgets(2));
    await tester.tap(collaborators);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Ben').last);
    await tester.pump();
    expect(find.text('Done (1)'), findsOneWidget);
    await tester.tap(find.byTooltip('Close').last);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Add item'));
    await tester.tap(find.text('Add item'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextField, 'Item 1'),
      'Check retention',
    );
    await tester.tap(find.text('Create task'));
    await tester.pumpAndSettle();
    expect(writes.single['assignee'], 'me');
    expect(writes.single['collaborators'], ['b', 'c']);
    expect(writes.single['checklist'], [
      {'label': 'Check retention', 'done': false},
    ]);
    expect(find.text('Mine'), findsOneWidget);
    expect(find.text('Task created'), findsOneWidget);
    await tester.tap(find.byTooltip('Dismiss'));
    await tester.pumpAndSettle();
    expect(find.text('Task created'), findsNothing);
    await tester.tap(find.byTooltip('On duty'));
    await tester.pumpAndSettle();
    expect(find.text('2 onsite now'), findsOneWidget);
    expect(find.text('Ada'), findsNothing);
    expect(find.text('Office'), findsNothing);
    expect(find.text('Jakarta'), findsOneWidget);
    final visit = find
        .ancestor(of: find.text('Jakarta'), matching: find.byType(InkWell))
        .first;
    for (final person in ['Ben', 'Cleo']) {
      expect(
        find.descendant(of: visit, matching: find.text(person)),
        findsOneWidget,
      );
    }
    await tester.tap(find.text('My coverage'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Team onsite'));
    await tester.pumpAndSettle();
    expect(find.text('2 onsite now'), findsOneWidget);
    await tester.tap(find.text('Jakarta'));
    await tester.pumpAndSettle();
    final sheet = find.byType(BottomSheet);
    for (final text in ['Ben', 'Cleo', 'Inspect UPS', 'Open event']) {
      expect(
        find.descendant(of: sheet, matching: find.text(text)),
        findsOneWidget,
      );
    }
    expect(
      find.descendant(of: sheet, matching: find.text('Ada')),
      findsNothing,
    );
    await tester.tap(find.byTooltip('Close').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Team availability'));
    await tester.pumpAndSettle();
    final ben = find.widgetWithText(ListTile, 'Ben');
    await tester.ensureVisible(ben);
    await tester.pumpAndSettle();
    expect(
      tester.getTopLeft(ben).dy,
      lessThan(tester.getTopLeft(find.text('Ada')).dy),
    );
    expect(find.text('Ada'), findsOneWidget);
    expect(find.text('No scheduled commitments'), findsOneWidget);
    await tester.tap(ben);
    await tester.pumpAndSettle();
    expect(
      find.descendant(of: sheet, matching: find.text('Now')),
      findsOneWidget,
    );
    await tester.tap(find.byTooltip('Close').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Close').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Inbox'));
    await tester.pumpAndSettle();
    expect(read, isFalse);
    await tester.tap(find.text('New assignment'));
    await tester.pumpAndSettle();
    expect(read, isTrue);
    expect(find.text('Inspect backups'), findsOneWidget);
    expect(find.text('Check retention'), findsOneWidget);
    await tester.tap(find.text('Check retention'));
    await tester.pumpAndSettle();
    expect(find.text('1 of 1 done'), findsOneWidget);
    await tester.tap(find.byTooltip('Task status'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('In Review'));
    await tester.pumpAndSettle();
    expect(writes.last['status'], 'In Review');
    expect(writes[1]['checklist'].single['done'], isTrue);
    expect(writes.last.keys, unorderedEquals(['version', 'status']));
    expect(find.text('1 of 1 done'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
  });
  testWidgets(
    'calendar matches Jakarta dates, midnight endings and leap years',
    (tester) async {
      final previous = zone.local;
      zone.setLocalLocation(zone.getLocation('Asia/Jakarta'));
      addTearDown(() => zone.setLocalLocation(previous));
      var day = DateTime(2028, 1, 31);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: StatefulBuilder(
              builder: (context, change) => AgendaCalendar(
                month: true,
                day: day,
                pick: (d) => change(() => day = d),
                events: const [
                  {
                    'start': '2028-02-27T20:00:00Z',
                    'end': '2028-02-28T17:00:00Z',
                  },
                ],
                shifts: const [
                  {
                    'start': '2028-02-28T15:00:00Z',
                    'end': '2028-02-28T23:00:00Z',
                  },
                ],
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.byTooltip('Next month'));
      await tester.pumpAndSettle();
      expect(day, DateTime(2028, 2, 29));
      expect(
        find.bySemanticsLabel(RegExp('February 28, 2028, Events, On duty\$')),
        findsOneWidget,
      );
      expect(
        find.bySemanticsLabel(RegExp('February 29, 2028, On duty\$')),
        findsOneWidget,
      );
      await tester.tap(find.text('28'));
      expect(day, DateTime(2028, 2, 28));
    },
  );
  testWidgets('week strip swipes one day across Monday, arrows move a week', (
    tester,
  ) async {
    var day = DateTime(2026, 12, 28);
    var month = false;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: StatefulBuilder(
            builder: (_, update) => AgendaCalendar(
              day: day,
              month: month,
              toggle: () => update(() => month = !month),
              events: const [],
              shifts: const [],
              pick: (date) => update(() => day = date),
            ),
          ),
        ),
      ),
    );
    double height() => tester.getSize(find.byType(AgendaCalendar)).height;
    final collapsed = height();
    await tester.tap(find.byTooltip('Show month'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 150));
    final opening = height();
    await tester.pumpAndSettle();
    final expanded = height();
    expect(opening, inExclusiveRange(collapsed, expanded));
    await tester.tap(find.byTooltip('Show week'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 150));
    expect(height(), inExclusiveRange(collapsed, expanded));
    await tester.pumpAndSettle();
    expect(height(), collapsed);
    expect(day, DateTime(2026, 12, 28));
    await tester.fling(find.text('28'), const Offset(160, 0), 800);
    await tester.pumpAndSettle();
    expect(day, DateTime(2026, 12, 27));
    await tester.fling(find.text('27'), const Offset(-160, 0), 800);
    await tester.pumpAndSettle();
    expect(day, DateTime(2026, 12, 28));
    await tester.tap(find.byTooltip('Previous week'));
    await tester.pumpAndSettle();
    expect(day, DateTime(2026, 12, 21));
  });
  test('deadline and stale pager status never imply a successful response', () {
    final deadline = DateTime.utc(2026, 12, 27);
    expect(
      countdown(deadline, deadline.subtract(const Duration(minutes: 4))),
      '00:04:00',
    );
    expect(
      countdown(deadline, deadline.add(const Duration(seconds: 1))),
      '00:00:01 overdue',
    );
    expect(pagerStatus({'running': true, 'lastSync': 1}), 'Offline');
  });
  testWidgets('missing pager access blocks workspace requests after unlock', (
    tester,
  ) async {
    final session = Completer<bool>();
    final settings = {
      for (final k in pagerPermissions.keys) k: true,
      'overApps': false,
      'vendor': 'Xiaomi',
    };
    final calls = <String>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(native, (
      call,
    ) async {
      calls.add(call.method);
      if (call.method == 'intent') return {};
      if (call.method == 'health') return settings;
      if (call.method == 'check') return session.future;
      if (call.method == 'welcome') return 'Ada';
      if (call.method == 'unlock') {
        return calls.where((s) => s == 'unlock').length > 1;
      }
      return null;
    });
    await tester.pumpWidget(const OpsApp());
    expect(find.text('Opening workspace…'), findsOneWidget);
    expect(find.text('Sign in'), findsNothing);
    expect(calls, isNot(contains('request')));
    session.complete(true);
    await tester.pumpAndSettle();
    expect(calls, isNot(contains('unlock')));
    expect(calls, contains('ensurePager'));
    expect(find.textContaining('Ada!'), findsOneWidget);
    await tester.tap(find.text('Unlock workspace'));
    await tester.pumpAndSettle();
    expect(find.byType(Workspace), findsNothing);
    await tester.tap(find.text('Unlock workspace'));
    await tester.pumpAndSettle();
    expect(find.text('Pager setup'), findsOneWidget);
    expect(find.byType(Workspace), findsNothing);
    expect(calls, isNot(contains('request')));
    settings['overApps'] = true;
    expect(pagerReady(settings), isTrue);
  });
  testWidgets(
    'pager health exposes missing access and opens the right settings',
    (tester) async {
      String? opened;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(native, (
        call,
      ) async {
        if (call.method == 'settings') {
          opened = call.arguments;
          return null;
        }
        return {
          for (final k in pagerPermissions.keys) k: true,
          'overApps': false,
          'vendor': 'Xiaomi',
          'sound': true,
          'volume': 3,
          'maxVolume': 15,
          'running': true,
          'registered': true,
          'enabled': true,
          'dndOff': true,
          'lastSync': DateTime.now().millisecondsSinceEpoch,
        };
      });
      await tester.pumpWidget(
        MaterialApp(
          theme: opsTheme(Brightness.dark),
          home: const PagerHealth(),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Check pager'), findsOneWidget);
      await tester.tap(find.text('3 / 15'));
      expect(opened, 'sound');
      final row = find.text('Display over other apps');
      await tester.ensureVisible(row);
      await tester.pumpAndSettle();
      await tester.tap(row);
      expect(opened, 'overApps');
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets(
    'minutes remain read-only and refresh independently from alert traffic',
    (tester) async {
      final reads = <String>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(native, (
        call,
      ) async {
        if (call.method != 'request') return null;
        reads.add("${call.arguments['method']} ${call.arguments['path']}");
        return jsonEncode({
          'record': {
            'revision': 1,
            'version': reads.length,
            'finalized': reads.length > 1,
            'document': {
              'title': 'Uplink',
              'company': 'Ops',
              'language': 'ID',
              'discussion': reads.length == 1 ? 'Before' : 'After',
              'parties': [
                {'role': 'Internal', 'company': 'Ops', 'people': 'Ada'},
              ],
              'tables': [
                [
                  ['Port', 'Speed'],
                  ['1', '1 Gbps'],
                ],
              ],
            },
          },
        });
      });
      await tester.pumpWidget(
        MaterialApp(
          theme: opsTheme(Brightness.dark),
          home: const MinutesPreview({'id': 'event'}),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Before'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      await tester.tap(find.text('Peserta'));
      await tester.pumpAndSettle();
      refreshViews(alertsOnly: true);
      await tester.pumpAndSettle();
      expect(reads, hasLength(1));
      minutesSignal.value = 'minutes:other:2';
      await tester.pumpAndSettle();
      expect(reads, hasLength(1));
      minutesSignal.value = 'minutes:event:2';
      await tester.pumpAndSettle();
      expect(reads, ['GET minutes/event', 'GET minutes/event']);
      expect(find.text('After'), findsOneWidget);
      expect(find.text('Ada'), findsOneWidget);
      expect(find.text('Rev 1 · Final'), findsOneWidget);
      expect(find.text('Edit discussion'), findsNothing);
    },
  );
  testWidgets('remote ACK during a live read removes the open claim action', (
    tester,
  ) async {
    const id = '12345678-1234-1234-1234-123456789012';
    final pending = Completer<String>();
    final reads = <String>[];
    String details(bool claimed) => jsonEncode({
      'alert': {
        'id': id,
        'title': 'Router offline',
        'message': 'Timeout',
        'severity': 'P3',
        'version': claimed ? 2 : 1,
        'openedAt': '2026-12-27T06:00:00Z',
        'deadline': '2026-12-27T09:00:00Z',
        'occurrences': 1,
        if (claimed) 'responder': 'other',
      },
      'source': 'Monitoring',
      'events': [],
      'canClaim': true,
      'assigned': true,
    });
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(native, (
      call,
    ) async {
      if (call.method != 'request') return null;
      reads.add(call.arguments['method']);
      if (reads.length == 2) return pending.future;
      return details(reads.length > 2);
    });
    await tester.pumpWidget(
      MaterialApp(
        theme: opsTheme(Brightness.light),
        home: Incident(id: id, project: (_) => 'Project', name: (_) => 'Ada'),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Acknowledge'), findsOneWidget);
    refreshViews(alertsOnly: true);
    await tester.pump();
    refreshViews();
    pending.complete(details(false));
    await tester.pumpAndSettle();
    expect(reads, ['GET', 'GET', 'GET']);
    expect(find.text('Acknowledge'), findsNothing);
    expect(find.text('Add note'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
  });
  testWidgets(
    'a silenced drill can still be acknowledged and returns to work',
    (tester) async {
      var acknowledgements = 0;
      var quiet = false;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(native, (
        call,
      ) async {
        if (call.method == 'health') return {'running': true};
        if (call.method == 'silence') {
          expect(call.arguments, 'drill:abc');
          quiet = true;
          return null;
        }
        if (call.method == 'refresh') return null;
        expect(call.arguments['path'], 'drills/abc');
        if (call.arguments['method'] == 'PUT') {
          expect(jsonDecode(call.arguments['body']), {
            'action': 'acknowledge',
            'version': 1,
          });
          acknowledgements++;
          return '{}';
        }
        return jsonEncode({
          'alert': {
            'version': 1,
            'severity': 'P1',
            'title': 'Standby rehearsal',
            'deadline': '2026-12-27T06:15:00Z',
          },
          'canClaim': true,
        });
      });
      await tester.pumpWidget(
        const MaterialApp(home: Scaffold(body: Text('Work'))),
      );
      final navigator = Navigator.of(tester.element(find.text('Work')));
      navigator.push(
        workPage<void>(
          Incident(id: 'drill:abc', project: (_) => '', name: (_) => ''),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      await tester.pump(); // Render the async pager health result.
      await tester.ensureVisible(find.text('Silence 1 min'));
      await tester.tap(find.text('Silence 1 min'));
      await tester.pump();
      expect(quiet, isTrue);
      expect(acknowledgements, 0);
      await tester.ensureVisible(find.text('Acknowledge drill'));
      await tester.tap(find.text('Acknowledge drill'));
      await tester.pumpAndSettle();
      expect(acknowledgements, 1);
      expect(find.text('Work'), findsOneWidget);
      expect(find.text('Done'), findsNothing);
      expect(find.text('Drill acknowledged'), findsOneWidget);
    },
  );

  testWidgets(
    'lock-screen acknowledgement stays on the private alarm channel',
    (tester) async {
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      const alarm = MethodChannel('ops/alarm');
      const deadline = '2026-12-27T06:15:00Z';
      final actions = <String>[];
      var reads = 0;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(native, (
        call,
      ) async {
        fail('Workspace access was requested: ${call.method}');
      });
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(alarm, (
        call,
      ) async {
        if (call.method == 'deadline') {
          reads++;
          return {'deadline': deadline, 'drill': true};
        }
        expect(call.arguments, deadline);
        actions.add(call.method);
        return true;
      });
      await tester.pumpWidget(const MaterialApp(home: AlarmScreen()));
      await tester.pump();
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      await tester.pump(const Duration(minutes: 1));
      expect(reads, 1);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pump(const Duration(seconds: 1));
      expect(reads, 2);
      await tester.ensureVisible(find.text('Acknowledge drill'));
      await tester.tap(find.text('Acknowledge drill'));
      await tester.pump();
      expect(actions, ['acknowledge']);
      expect(find.text('Acknowledging…'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets('opening a drill never claims it and cancellation dismisses it', (
    tester,
  ) async {
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    var cancelled = false;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(native, (
      call,
    ) async {
      if (call.method == 'health') return {'running': true};
      expect(call.arguments['method'], 'GET');
      return jsonEncode({
        'alert': {
          'version': 1,
          'severity': 'P1',
          'title': 'Standby rehearsal',
          'deadline': '2026-12-27T06:15:00Z',
        },
        'canClaim': !cancelled,
        'result': cancelled ? 'Drill cancelled' : 'Drill waiting',
      });
    });
    await tester.pumpWidget(
      const MaterialApp(home: Scaffold(body: Text('Work'))),
    );
    Navigator.of(tester.element(find.text('Work'))).push(
      workPage<void>(
        Incident(id: 'drill:abc', project: (_) => '', name: (_) => ''),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Acknowledge drill'), findsOneWidget);
    cancelled = true;
    await tester.pump(const Duration(seconds: 10));
    await tester.pumpAndSettle();
    expect(find.text('Drill cancelled'), findsOneWidget);
    expect(find.text('Work'), findsOneWidget);
  });

  for (final brightness in Brightness.values) {
    testWidgets(
      'phone ${brightness.name}: blocked devices do not load the workspace',
      (tester) async {
        tester.platformDispatcher.platformBrightnessTestValue = brightness;
        addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
        tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(native, (
          call,
        ) async {
          expect(call.method, 'check');
          throw PlatformException(code: 'blocked');
        });
        await tester.pumpWidget(const OpsApp());
        await tester.pumpAndSettle();
        expect(find.text('Device check failed'), findsOneWidget);
        expect(find.byType(TextField), findsNothing);
      },
    );
    testWidgets(
      'phone ${brightness.name}: sign-in contains only native fields',
      (tester) async {
        tester.view.physicalSize = const Size(360, 800);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        tester.platformDispatcher.platformBrightnessTestValue = brightness;
        addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
        tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(native, (
          call,
        ) async {
          if (call.method == 'intent') return <String, String>{};
          if (call.method == 'login') {
            throw PlatformException(
              code: 'server',
              message: 'Invalid username or password',
            );
          }
          return false;
        });
        await tester.pumpWidget(const OpsApp());
        await tester.pumpAndSettle();
        expect(find.byType(AndroidView), findsNothing);
        expect(find.byType(TextField), findsNWidgets(2));
        await tester.enterText(find.byType(TextField).first, 'engineer');
        await tester.enterText(find.byType(TextField).last, 'test-password');
        await tester.ensureVisible(find.byType(FilledButton));
        await tester.tap(find.byType(FilledButton));
        await tester.pumpAndSettle();
        expect(find.text('Invalid username or password'), findsOneWidget);
      },
    );
    testWidgets(
      'phone ${brightness.name}: active alert opens and waits for server acknowledgement',
      (tester) async {
        tester.view.physicalSize = const Size(360, 780);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        var ack = false;
        final alert = {
          'id': '12345678-1234-1234-1234-123456789012',
          'source': 'DPR Live',
          'severity': 'P1',
          'title': 'DPR Live · HTTP 521',
          'version': 3,
          'openedAt': '2026-12-27T06:00:00Z',
          'deadline': '2026-12-27T06:15:00Z',
          'occurrences': 1,
          'message': 'No response',
        };
        tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(native, (
          call,
        ) async {
          if (call.method == 'health') return {'running': false};
          if (call.method == 'refresh') return null;
          final path = call.arguments['path'] as String;
          if (call.arguments['method'] == 'PUT') {
            expect(jsonDecode(call.arguments['body']), {
              'action': 'acknowledge',
              'version': 3,
            });
            ack = true;
            return '{}';
          }
          return jsonEncode(switch (path.split('?').first) {
            'me' => {
              'me': {'id': 'me', 'name': 'Ada'},
              'settings': {'timezone': 'Asia/Jakarta'},
            },
            'day-reports' => [
              {
                'member': 'me',
                'duration': 90,
                'status': 'Draft',
                'coverage': 0,
              },
            ],
            'alerts' =>
              path.endsWith('count')
                  ? {'count': 1}
                  : {
                      'items': [alert],
                      'more': false,
                    },
            final id when id.startsWith('alerts/') => {
              'alert': {...alert, if (ack) 'responder': 'me'},
              'source': 'DPR Live',
              'events': [],
              'canClaim': true,
              'assigned': true,
            },
            _ => {'items': [], 'more': false},
          });
        });
        await tester.pumpWidget(
          MaterialApp(
            theme: opsTheme(brightness),
            home: Workspace(logout: () {}),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.textContaining('1h 30m logged'), findsOneWidget);
        expect(find.text('Daily activity'), findsOneWidget);
        expect(find.text('Tasks due'), findsNothing);
        expect(find.text('Home'), findsOneWidget);
        await tester.tap(find.byTooltip('Compare Home layouts'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Agenda First'));
        await tester.pumpAndSettle();
        expect(find.text('Agenda'), findsOneWidget);
        expect(find.text('Work log'), findsNothing);
        expect(find.textContaining('1h 30m logged'), findsOneWidget);
        await tester.tap(find.byTooltip('Create'));
        await tester.pumpAndSettle();
        expect(find.text('Activity'), findsOneWidget);
        expect(find.text('Task'), findsOneWidget);
        expect(find.text('Event'), findsOneWidget);
        await tester.tapAt(const Offset(20, 100));
        await tester.pumpAndSettle();
        for (final tab in ['Tasks', 'Timeline', 'On duty', 'Timeline']) {
          await tester.tap(
            find.descendant(
              of: find.byType(WorkDock),
              matching: find.byTooltip(tab),
            ),
          );
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 70));
        }
        await tester.tap(find.byTooltip('Alerts'));
        await tester.pumpAndSettle();
        expect(find.byType(FloatingActionButton), findsNothing);
        await tester.tap(find.text('DPR Live'));
        await tester.pumpAndSettle();
        expect(ack, isFalse);
        await tester.tap(find.text('Acknowledge'));
        await tester.pumpAndSettle();
        expect(ack, isTrue);
        expect(find.text('Acknowledge'), findsNothing);
        expect(find.text('HTTP 521'), findsOneWidget);
        expect(find.text('Add note'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );
  }
}
