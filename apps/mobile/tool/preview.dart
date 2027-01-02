import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart' show TestDefaultBinaryMessenger;
import 'package:opscenter/main.dart' as app;
import 'package:timezone/data/latest.dart' as tz;

final _submitted = <String, String>{};
final _seen = <String>{};
final _previewTime = DateTime.now().toUtc();

// Runs only in the generated preview host. No account, backend or native pager.
class _PreviewBinding extends WidgetsFlutterBinding {
  @override
  BinaryMessenger createBinaryMessenger() =>
      TestDefaultBinaryMessenger(super.createBinaryMessenger())
        ..setMockMethodCallHandler(app.native, (call) async {
          if (call.method == 'health') return {'notifications': false};
          if (call.method == 'image') {
            final bytes = await rootBundle.load(
              'assets/${call.arguments['id']}.jpg',
            );
            return Uint8List.sublistView(bytes);
          }
          if (call.method != 'request') return null;
          final request = Uri.parse(call.arguments['path']);
          final method = call.arguments['method'];
          if (method == 'PUT' && request.path.startsWith('notifications/')) {
            _seen.add(request.pathSegments.last);
            return '{}';
          }
          if (method == 'POST' && request.path == 'day-reports') {
            final body = jsonDecode(call.arguments['body']);
            final date = request.queryParameters['date']!;
            await Future<void>.delayed(const Duration(milliseconds: 480));
            final report = (_read(request) as List).single;
            if (body['action'] != 'submit' ||
                body['member'] != report['member'] ||
                body['version'] != report['version'] ||
                !app.canSubmitDay(report)) {
              throw PlatformException(
                code: 'preview',
                message: 'Refresh and check the day again.',
              );
            }
            _submitted[date] = app.now().toUtc().toIso8601String();
            return jsonEncode((_read(request) as List).single);
          }
          if (method != 'GET') {
            throw PlatformException(
              code: 'preview',
              message: 'Read-only preview',
            );
          }
          return jsonEncode(_read(request));
        });
}

Object _read(Uri request) {
  final parts = request.pathSegments;
  if (parts.length == 2 && ['tasks', 'schedules'].contains(parts.first)) {
    final list = _read(Uri(path: parts.first)) as Map;
    return (list['items'] as List).firstWhere((row) => row['id'] == parts.last);
  }
  String ago(int minutes) =>
      _previewTime.subtract(Duration(minutes: minutes)).toIso8601String();
  final at = app.now();
  final day = app.dateKey(at);
  final yesterday = app.dateKey(at.subtract(const Duration(days: 1)));
  String instant(int hour) => at
      .add(Duration(hours: hour - at.hour, minutes: -at.minute))
      .toUtc()
      .toIso8601String();
  const names = ['Ravhi', 'Dina', 'Andi', 'Tari', 'Budi', 'Irwan'];
  final people = [
    for (final (i, name) in names.indexed)
      {
        'id': name,
        'name': name,
        if (i < 4) 'avatar': 'member-${i + 1}',
        'active': true,
        'archived': false,
        'role': 'Member',
      },
  ];
  switch (request.path) {
    case 'notifications':
      const notices = [
        (
          'tasks',
          'Review VPN access',
          'Dina mentioned you in Review VPN access',
        ),
        ('schedules', 'Onsite visit', 'Onsite visit confirmed at DC Jakarta'),
        (
          'tasks',
          'Prepare switch maintenance',
          'Andi mentioned you in Prepare switch maintenance',
        ),
        ('alerts', 'demo-2048', 'DNS resolver recovered'),
        ('schedules', 'Daily briefing', 'Daily briefing completed'),
        ('tasks', 'Verify backup restore', 'Dina checked off Restore snapshot'),
        ('tasks', 'Update shift handover', 'Shift handover completed'),
        ('schedules', 'Onsite visit', 'Tari added engineers to Onsite visit'),
        ('tasks', 'Review VPN access', 'Review VPN access assigned to you'),
        (
          'tasks',
          'Prepare switch maintenance',
          'Andi updated the maintenance window',
        ),
        ('schedules', 'Daily briefing', 'Budi invited you to Daily briefing'),
        (
          'tasks',
          'Verify backup restore',
          'Verify backup restore marked critical',
        ),
      ];
      final filter = request.queryParameters['filter'];
      bool unread(int i) =>
          i < 4 && !_seen.contains('all') && !_seen.contains('$i');
      return {
        'unread': notices.indexed.where((entry) => unread(entry.$1)).length,
        'more': false,
        'items': [
          for (final (i, (kind, entity, text)) in notices.indexed)
            if ((filter != 'Unread' || unread(i)) &&
                (filter != 'Mentions' || text.contains('mentioned you')))
              {
                'id': '$i',
                'kind': kind,
                'entity': entity,
                'text': text,
                'createdAt': ago(5 + i * 31),
                'seen': unread(i) ? 0 : 1,
              },
        ],
      };
    case 'alerts':
    case 'alerts/demo-2048':
      final incident = {
        'id': 'demo-2048',
        'source': 'DNS resolver',
        'title': 'High lookup latency',
        'project': 'Network',
        'severity': 'P2',
        'responder': 'Dina',
        'message':
            'Response time returned to normal after the upstream switch.',
        'openedAt': ago(119),
        'recoveredAt': ago(98),
        'closedAt': ago(92),
        'occurrences': 2,
      };
      if (parts.length == 2) {
        return {
          'alert': incident,
          'source': incident['source'],
          'events': [
            for (final (action, minutes) in [
              ('Closure confirmed', 92),
              ('Recovered', 98),
              ('Acknowledged', 115),
              ('Problem detected', 119),
            ])
              {
                'action': action,
                'createdAt': ago(minutes),
                'note': '',
                if (minutes == 92 || minutes == 115) 'actor': 'Dina',
              },
          ],
        };
      }
      final q = request.queryParameters;
      final matches =
          [
            'project',
            'severity',
            'responder',
          ].every((key) => q[key] == null || q[key] == incident[key]) &&
          q['ack'] != 'waiting' &&
          incident.values
              .join(' ')
              .toLowerCase()
              .contains((q['q'] ?? '').toLowerCase());
      return {
        'count': 0,
        'more': false,
        'items': [if (q['view'] == 'history' && matches) incident],
      };
    case 'me':
      return {
        'me': people.first,
        'settings': {
          'timezone': 'Asia/Jakarta',
          'appName': 'Orbitail Preview',
          'workingDays': [1, 2, 3, 4, 5],
          'hours': {'start': '09:00', 'end': '17:00'},
          'activityCategories': [
            'Troubleshooting',
            'Deployment',
            'Internal Administration',
            'Documentation',
            'Other',
          ],
          'requestSources': [
            'Self-Initiated',
            'Client PIC',
            'Internal Assignment',
            'Help desk',
            'Other',
          ],
        },
      };
    case 'users':
      return {'items': people};
    case 'projects':
      return {
        'items': [
          for (final project in ['Data Center', 'Network', 'Operations'])
            {
              'id': project,
              'name': project,
              if (project == 'Data Center') 'client': 'Demo client',
              'archived': false,
              'owner': 'Ravhi',
            },
        ],
      };
    case 'tasks':
      return {
        'items': [
          for (final (title, project, owner, priority, due, done, labels) in [
            (
              'Verify backup restore',
              'Data Center',
              'Dina',
              'Critical',
              yesterday,
              1,
              ['Restore snapshot', 'Verify checksums'],
            ),
            (
              'Review VPN access',
              'Network',
              'Ravhi',
              'Medium',
              day,
              1,
              ['Export policies', 'Review groups', 'Remove old rules'],
            ),
            (
              'Prepare switch maintenance',
              'Network',
              'Andi',
              'High',
              app.dateKey(DateUtils.addDaysToDate(at, 1)),
              0,
              ['Confirm window', 'Prepare rollback'],
            ),
            (
              'Update shift handover',
              'Operations',
              'Ravhi',
              'Low',
              yesterday,
              1,
              ['Share the handover notes'],
            ),
          ])
            {
              'id': title,
              'title': title,
              'project': project,
              'start': yesterday,
              'end': due,
              'assignee': owner,
              'creator': names.first,
              'collaborators': [],
              'status': done == labels.length
                  ? 'Done'
                  : done == 0
                  ? 'To Do'
                  : 'In Progress',
              'priority': priority,
              'archived': false,
              'checklist': [
                for (final (i, label) in labels.indexed)
                  {'label': label, 'done': i < done},
              ],
            },
        ],
      };
    case 'schedules':
      return {
        'items': [
          for (final (title, start, end) in [
            ('Daily briefing', 8, 9),
            ('Onsite visit', 10, 12),
          ])
            {
              'id': title,
              'title': title,
              'organizer': 'Ravhi',
              'participants': names.take(start == 10 ? 6 : 3).toList(),
              'project': start == 10 ? 'Data Center' : 'Operations',
              'start': instant(start),
              'end': instant(end),
              'location': start == 10 ? 'DC Jakarta' : 'Online',
              'status': start == 8 ? 'Completed' : 'Confirmed',
              'archived': false,
              'allDay': false,
              'type': title == 'Onsite visit' ? 'Onsite Visit' : 'Meeting',
            },
        ],
      };
    case 'day-reports':
    case 'daily':
      final date = request.queryParameters['date'];
      final from = date ?? request.queryParameters['from'] ?? yesterday;
      final to = date ?? request.queryParameters['to'] ?? day;
      final rows = [
        if (from.compareTo(day) <= 0 && to.compareTo(day) >= 0)
          for (final (title, category, source, start, end, result) in [
            (
              'Investigate DNS timeout',
              'Troubleshooting',
              'Self-Initiated',
              '08:30',
              '09:00',
              'Resolver responding normally.',
            ),
            (
              'Deploy monitoring agent',
              'Deployment',
              'Client PIC',
              '10:00',
              '11:30',
              'New hosts reporting.',
            ),
            (
              'Update support dashboard',
              'Deployment',
              'Client PIC',
              '13:00',
              '14:00',
              '',
            ),
            (
              'Restore VPN access',
              'Troubleshooting',
              'Self-Initiated',
              '14:15',
              '15:00',
              'Connection restored.',
            ),
            (
              'Prepare shift handover',
              'Internal Administration',
              'Internal Assignment',
              '16:00',
              '16:30',
              '',
            ),
          ])
            {
              'id': title,
              'member': 'Ravhi',
              'date': day,
              'title': title,
              'category': category,
              'source': source,
              'startTime': start,
              'endTime': end,
              'status': 'Completed',
              'result': result,
              'workMode': start == '10:00' ? 'Office' : 'Unspecified',
              if (start == '10:00') ...{
                'project': 'Data Center',
                'event': 'Onsite visit',
              },
              if (start == '14:15') ...{
                'required': true,
                'followUp': 'Check stability next shift.',
              },
            },
        if (from.compareTo(yesterday) <= 0 && to.compareTo(yesterday) >= 0) ...[
          {
            'id': 'access',
            'member': 'Ravhi',
            'date': yesterday,
            'title': 'Unlock user account',
            'category': 'Troubleshooting',
            'source': 'Help desk',
            'ticket': 'INC-2048',
            'startTime': '08:00',
            'endTime': '08:30',
            'status': 'Completed',
            'result': 'User confirmed access.',
          },
          {
            'id': 'guide',
            'member': 'Ravhi',
            'date': yesterday,
            'title': 'Revise support guide',
            'category': 'Documentation',
            'source': 'Internal Assignment',
            'startTime': '',
            'endTime': '',
            'status': 'Pending',
          },
        ],
      ];
      if (request.path == 'daily') {
        final id = request.queryParameters['id'];
        return {
          'items': rows.where((r) => id == null || r['id'] == id).toList(),
        };
      }
      final signed = _submitted[date];
      final coverage = date == app.dateKey(at.subtract(const Duration(days: 2)))
          ? 120
          : 0;
      return [
        {
          'member': 'Ravhi',
          'date': date,
          'status': signed != null
              ? 'Submitted'
              : rows.isEmpty
              ? 'Missing'
              : 'Draft',
          'submittedAt': signed,
          'count': rows.length,
          'version': signed == null ? 0 : 1,
          'coverage': coverage,
          'duration': rows.fold<int>(0, (sum, row) {
            final (start, end) = app.timeRange(row, at);
            return sum + end - start;
          }),
        },
      ];
    default:
      return {'items': [], 'more': false, 'count': 0, 'unread': 0};
  }
}

void main() {
  _PreviewBinding();
  tz.initializeTimeZones();
  app.appearance.value = (theme: ThemeMode.light, reduceMotion: false);
  runApp(
    ValueListenableBuilder(
      valueListenable: app.appearance,
      builder: (_, prefs, _) => MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: app.opsTheme(Brightness.light),
        darkTheme: app.opsTheme(Brightness.dark),
        themeMode: prefs.theme,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            disableAnimations:
                prefs.reduceMotion || MediaQuery.disableAnimationsOf(context),
          ),
          child: child!,
        ),
        home: app.Workspace(logout: () {}),
      ),
    ),
  );
}
