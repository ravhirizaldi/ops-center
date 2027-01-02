import { randomBytes, pbkdf2Sync, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync, existsSync, rmSync, mkdirSync } from 'node:fs'
import { defaults, minutesDocument, renewalInput, username } from '../packages/shared/src/index.ts'
const dir = 'apps/api/.wrangler'
mkdirSync(dir, { recursive: true })
const local = `${dir}/demo.json`
const demoDiscussion = process.argv[2] === 'demo-discussion'
const demoRenewals = process.argv[2] === 'demo-renewals'
const demoApps = process.argv[2] === 'demo-apps'
const demoMinutes = process.argv[2] === 'demo-minutes'
const demoBackfill = demoDiscussion || demoRenewals || demoApps || demoMinutes
const publicDemo = process.argv[2] === 'demo' || demoBackfill
const demoCredentials = `${dir}/orbitail-demo-login.json`
const bootstrap = process.argv[2] === 'bootstrap'
const remote = bootstrap && process.argv.includes('--remote')
const login = bootstrap ? username.parse(process.argv[3]) : publicDemo ? 'nana' : 'maya'
const secret = demoBackfill
  ? undefined
  : publicDemo && existsSync(demoCredentials)
    ? JSON.parse(readFileSync(demoCredentials, 'utf8')).password
    : !bootstrap && !publicDemo && existsSync(local)
      ? JSON.parse(readFileSync(local, 'utf8')).password
      : randomBytes(18).toString('base64url')
const hash = (value = secret) => {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${pbkdf2Sync(value, salt, 600000, 32, 'sha256').toString('hex')}`
}
const path = `${dir}/${randomUUID()}.sql`
const sql = []
const quote = (v) => (typeof v === 'number' ? v : `'${String(v).replaceAll("'", "''")}'`)
function insert(table, values) {
  sql.push(
    `INSERT OR IGNORE INTO ${table} (${Object.keys(values)}) VALUES (${Object.values(values).map(quote)});`,
  )
}
const uid = (n) => `acde0000-0000-4000-a000-${String(n).padStart(12, '0')}`
const now = Date.now(),
  time = (h) => new Date(now + h * 3600000).toISOString(),
  date = (d) => time(d * 24 + 7).slice(0, 10)
const jakarta = (day, clock) => new Date(`${date(day)}T${clock}:00+07:00`).toISOString()
if (demoDiscussion) {
  addDemoDiscussion()
} else if (demoRenewals) {
  addDemoRenewals()
} else if (demoApps) {
  addDemoApps()
} else if (demoMinutes) {
  addDemoMinutes()
} else if (bootstrap) {
  sql.push(
    `INSERT INTO users (id,username,password,name,role) VALUES(CASE WHEN NOT EXISTS(SELECT 1 FROM users) THEN '${randomUUID()}' END,${quote(login)},'${hash()}',${quote(login)},'Administrator');`,
  )
} else {
  const settings = publicDemo
    ? {
        ...defaults,
        appName: 'Demo Workspace',
        company: 'PT. Arah Visi Orbit',
        enableUploads: false,
        notifications: false,
        renewalReminders: false,
      }
    : defaults
  for (const [key, v] of Object.entries(settings))
    insert('app_settings', {
      key,
      value: JSON.stringify(v),
      data_type: Array.isArray(v) ? 'array' : typeof v,
      category: 'Operations',
      description: key,
    })
  const teams = publicDemo
    ? ['Layanan TI', 'Rekayasa Jaringan', 'Operasi Lapangan']
    : ['Service Delivery', 'Engineering', 'Field Operations']
  for (const [i, name] of teams.entries()) insert('teams', { id: uid(20 + i), name })
  for (const [i, name] of [
    'Maya Pratama',
    'Arif Wijaya',
    'Nadia Putri',
    'Reza Santoso',
    'Dina Kusuma',
    'Bima Setiawan',
  ].entries()) {
    const username = publicDemo && !i ? login : name.split(' ')[0].toLowerCase()
    insert('users', {
      id: uid(i),
      name: publicDemo && !i ? 'Gusrinawati' : name,
      username,
      password: publicDemo && i ? hash(randomBytes(32).toString('base64url')) : hash(),
      role: i || publicDemo ? 'Member' : 'Administrator',
      team: uid(20 + (i % 3)),
      position: (publicDemo
        ? ['Koordinator Layanan', 'Teknisi Sistem', 'Teknisi Lapangan']
        : ['Operations lead', 'Systems engineer', 'Field engineer'])[i % 3],
      contact: `${username}@example.test`,
    })
    insert('availability', {
      id: uid(30 + i),
      member: uid(i),
      status: ['Office', 'Remote', 'Onsite', 'Office', 'Remote', 'Onsite'][i],
      location: (publicDemo
        ? ['Kantor Jakarta', 'Rumah', 'Gudang Bekasi']
        : ['Jakarta HQ', 'Home', 'West warehouse'])[i % 3],
      start: time(-3),
      end: time(5),
    })
  }
  const clients = publicDemo
    ? ['PT Lentera Niaga Pertiwi', 'PT Rantai Kirim Samudra', 'PT Sembada Pangan Madani']
    : ['Citra Retail', 'Nusa Logistics', 'Internal']
  for (const [i, name] of clients.entries()) insert('clients', { id: uid(200 + i), name })
  insert('upstreams', { id: uid(210), name: publicDemo ? 'PT Pilar Data Nirmala' : 'Prima Integrasi' })
  const projects = publicDemo
    ? [
        'Pembaruan jaringan gerai Jabodetabek',
        'Migrasi gudang Bekasi',
        'Dukungan TI pabrik Karawang',
        'Serah terima lokasi cadangan Bandung',
      ]
    : ['Branch network rollout', 'Warehouse migration', 'Service desk upgrade', 'Backup site handover']
  for (const [i, name] of projects.entries()) {
    const project = uid(40 + i)
    insert('projects', {
      id: project,
      name,
      code: `OPS-10${i + 1}`,
      client: clients[i === 3 ? 1 : i],
      clientId: uid(200 + (i === 3 ? 1 : i)),
      salesChannel: i === 1 ? 'Upstream subcontract' : 'Internal sales',
      ...(i === 1 ? { upstreamId: uid(210) } : {}),
      status: ['Active', 'At Risk', 'Active', 'Completed'][i],
      ...(publicDemo && i === 2
        ? {
            deliveryModel: 'Recurring service',
            contractStart: date(-45),
            contractEnd: date(95),
            frequency: 'Bulanan',
            allocatedHours: 32,
          }
        : {}),
      owner: uid(i),
      priority: i === 1 ? 'High' : 'Medium',
      start: date(-16),
      end: date(i === 3 ? -1 : 9 + i * 4),
    })
    for (const j of [0, 1, 2, 3]) insert('project_members', { project, user: uid(j) })
    insert('milestones', {
      id: uid(50 + i),
      title: (publicDemo
        ? ['Uji gerai percontohan', 'Alih layanan', 'Evaluasi bulanan', 'Serah terima']
        : ['Pilot sign-off', 'Cutover', 'Agent onboarding', 'Acceptance'])[i],
      project,
      end: date(i + 2),
      status: i === 3 ? 'Achieved' : 'Upcoming',
    })
  }
  const tasks = publicDemo
    ? [
        'Konfirmasi akses ruang jaringan',
        'Tinjau rencana migrasi gudang',
        'Susun jadwal piket pekan ini',
        'Validasi aturan firewall gerai',
        'Kirim catatan serah terima',
        'Perbarui alur eskalasi gangguan',
        'Periksa stok switch pengganti',
        'Uji koneksi gerai percontohan',
        'Rapikan daftar aset TI',
        'Jadwalkan inspeksi UPS pabrik',
        'Tinjau latensi cabang Depok',
        'Simulasikan perpindahan jalur',
      ]
    : [
        'Confirm branch access window',
        'Review migration runbook',
        'Publish support rota',
        'Validate firewall rules',
        'Send handover notes',
        'Update escalation matrix',
        'Check replacement switches',
        'Run pilot verification',
        'Provision staging tenant',
        'Verify rack inventory',
        'Schedule failover test',
        'Approve fiber survey',
        'Test incident routing',
        'Reconcile asset register',
        'Close support tickets',
      ]
  for (const [i, title] of tasks.entries()) {
    insert('tasks', {
      id: uid(100 + i),
      title,
      project: uid(40 + (i === 4 ? 3 : i % 3)),
      assignee: uid(i < 6 ? 0 : i % 6),
      creator: uid(0),
      status: ['In Progress', 'In Review', 'To Do', 'Blocked', 'Done', 'Backlog', 'Done'][i % 7],
      priority: ['High', 'Medium', 'Low', 'Critical'][i % 4],
      start: date(-6),
      end: date([-1, 0, 0, 2, -2, 5, 3][i % 7]),
    })
  }
  const events = publicDemo
    ? [
        'Koordinasi layanan TI',
        'Tinjauan kesiapan migrasi gudang',
        'Survei jaringan gerai Depok',
        'Pemeliharaan bulanan pabrik Karawang',
        'Uji jalur cadangan gudang Bekasi',
        'Evaluasi pekerjaan pekanan',
      ]
    : ['Operations sync', 'Migration readiness review', 'Branch access check', 'Service desk training']
  for (const [i, title] of events.entries()) {
    const schedule = uid(150 + i)
    insert('schedules', {
      id: schedule,
      title,
      type: publicDemo && i >= 2 && i <= 4 ? 'Onsite Visit' : 'Meeting',
      location: publicDemo
        ? [
            'Kantor Jakarta',
            'Ruang rapat daring',
            'Gerai Depok',
            'Pabrik Karawang',
            'Gudang Bekasi',
            'Kantor Jakarta',
          ][i]
        : i % 2
          ? 'Video call'
          : 'Meeting room 3',
      organizer: uid(i % 6),
      status: 'Confirmed',
      ...(publicDemo
        ? { project: uid(40 + (i % 3)), start: jakarta(i - 1, '09:00'), end: jakarta(i - 1, '10:30') }
        : { start: time(i * 2 - 3), end: time(i * 2 - 2) }),
    })
    insert('schedule_participants', { schedule, user: uid(0) })
  }
  for (let i = 0; i < 6; i++)
    insert('standby_assignments', {
      id: uid(180 + i),
      member: uid(i),
      backup: uid((i + 2) % 6),
      creator: uid(0),
      start: time(i * 12 - 15),
      end: time(i * 12 - 3),
      category: 'Infrastructure',
      area: 'Jakarta',
    })
  insert('notifications', {
    id: uid(200),
    user: uid(0),
    kind: 'tasks',
    entity: uid(101),
    text: publicDemo
      ? 'Tugas baru: tinjau rencana migrasi gudang.'
      : 'New assignment: Review migration runbook',
  })
  insert('activity_logs', {
    id: uid(201),
    actor: uid(0),
    action: 'Created',
    kind: 'projects',
    entity: uid(40),
  })
  if (publicDemo) {
    addDemoActivity()
    addDemoDiscussion()
    addDemoRenewals()
    addDemoApps()
    addDemoMinutes()
  }
}
function addDemoMinutes() {
  const company = 'PT. Arah Visi Orbit'
  const review = uid(804)
  insert('schedules', {
    id: review,
    project: uid(800),
    title: 'Review sprint aplikasi stok gudang',
    type: 'Meeting',
    status: 'Completed',
    organizer: uid(0),
    location: 'Ruang rapat daring',
    start: jakarta(-2, '13:30'),
    end: jakarta(-2, '14:30'),
  })
  for (const user of [uid(0), uid(1), uid(4)])
    insert('schedule_participants', { schedule: review, user })
  const samples = [
    {
      event: review,
      finalized: true,
      client: 'PT Rantai Kirim Samudra',
      project: 'Aplikasi Stok Gudang Bekasi',
      task: 'Implementasi API penerimaan barang',
      discussion:
        'Tim mendemokan alur penerimaan barang dengan barcode, termasuk perubahan jumlah oleh operator. Pemindaian barcode dua kali kini ditolak sebelum transaksi stok tersimpan.',
      decision: 'Setujui uji coba di gudang Bekasi setelah skenario retur sebagian lolos.',
      actions: [
        ['Tambahkan pengujian retur sebagian di staging.', 'Dina Kusuma', date(1)],
        ['Siapkan data SKU contoh untuk sesi UAT.', 'Gusrinawati', date(2)],
      ],
      tables: [
        [
          ['Skenario', 'Hasil'],
          ['Barcode dipindai dua kali', 'Lolos'],
          ['Retur sebagian', 'Perlu uji ulang'],
        ],
      ],
    },
    {
      event: uid(803),
      finalized: false,
      client: 'PT Lentera Niaga Pertiwi',
      project: 'Portal Layanan TI Gerai',
      task: 'Implementasi antrean teknisi',
      discussion:
        'Persiapan UAT mencakup tiket gangguan dari gerai, penugasan teknisi, serta SLA untuk tiket yang masuk di luar jam kerja. Tim masih menunggu konfirmasi daftar penguji dari PIC gerai.',
      decision: 'Validasi perhitungan SLA akhir pekan sebelum jadwal rilis ditetapkan.',
      actions: [
        ['Siapkan akun penguji dan skenario tiket prioritas tinggi.', 'Arif Wijaya', date(3)],
        ['Bandingkan hasil SLA portal dengan kalender kerja.', 'Dina Kusuma', date(4)],
      ],
    },
    {
      event: uid(150),
      finalized: true,
      client: 'PT Lentera Niaga Pertiwi',
      project: 'Pembaruan jaringan gerai Jabodetabek',
      task: 'Konfirmasi akses ruang jaringan',
      discussion:
        'PIC gerai Depok telah menyetujui jendela pemeliharaan setelah kasir tutup. Tim lapangan menyiapkan switch cadangan dan akan memantau transaksi dari dua terminal setelah perpindahan jalur.',
      decision: 'Lanjutkan uji pada satu gerai percontohan sebelum pekerjaan diperluas.',
      actions: [['Konfirmasi izin masuk teknisi dengan petugas keamanan.', 'Gusrinawati', date(0)]],
    },
  ]
  for (const sample of samples) {
    const document = minutesDocument.parse({
      title: '',
      company,
      logo: '',
      language: 'ID',
      when: '',
      location: '',
      client: sample.client,
      project: sample.project,
      task: sample.task,
      parties: [{ company, role: 'Internal', people: 'Gusrinawati\nArif Wijaya\nDina Kusuma' }],
      discussion: sample.discussion,
      sections: [{ heading: 'Keputusan', text: sample.decision }],
      actions: sample.actions.map(([description, owner, due]) => ({ description, owner, due })),
      signatures: sample.finalized,
      tables: sample.tables,
    })
    sql.push(`INSERT OR IGNORE INTO meeting_minutes (event,revision,version,document,finalized,author,updatedBy,updatedAt)
      SELECT s.id,1,${sample.finalized ? 2 : 1},json_set(${quote(JSON.stringify(document))},
        '$.title',s.title,'$.location',s.location,'$.when',
        strftime('%d/%m/%Y %H:%M',s.start,'+7 hours') || ' – ' || strftime('%H:%M',s.end,'+7 hours') || ' WIB'),
        ${+sample.finalized},s.organizer,s.organizer,${quote(time(0))}
      FROM schedules s WHERE s.id=${quote(sample.event)} AND NOT EXISTS
        (SELECT 1 FROM meeting_minutes m WHERE m.event=s.id);`)
  }
}
function addDemoApps() {
  const apps = [
    {
      name: 'Aplikasi Stok Gudang Bekasi',
      code: 'APP-201',
      client: 'PT Rantai Kirim Samudra',
      clientId: uid(201),
      description:
        'Aplikasi web untuk penerimaan barang, pemindaian barcode, dan rekonsiliasi stok antar-gudang.',
      review: 'Demo pemindaian dan mutasi stok',
      tasks: [
        [
          'Implementasi API penerimaan barang',
          'Menambah validasi SKU dan tes untuk pemindaian ganda.',
          'In Progress',
        ],
        [
          'Buat layar pemindaian barcode',
          'Membuat alur scan, konfirmasi jumlah, dan pesan kesalahan.',
          'In Review',
        ],
        [
          'Perbaiki query rekap stok',
          'Menambah indeks dan memeriksa selisih hasil dengan data uji.',
          'Done',
        ],
        [
          'Otomasi tes retur barang',
          'Menyiapkan skenario retur sebagian dan pengembalian penuh.',
          'To Do',
        ],
      ],
      messages: [
        'Endpoint penerimaan sudah bisa dicoba di data simulasi. Tolong cek kasus barcode dipindai dua kali.',
        'Skenario scan ganda sudah lolos; saya lanjut cek ketika operator mengubah jumlah barang.',
      ],
    },
    {
      name: 'Portal Layanan TI Gerai',
      code: 'APP-202',
      client: 'PT Lentera Niaga Pertiwi',
      clientId: uid(200),
      description: 'Portal internal untuk tiket gangguan gerai, antrean teknisi, dan ringkasan SLA.',
      review: 'Uji penerimaan portal tiket gerai',
      tasks: [
        [
          'Buat formulir tiket gangguan',
          'Menambah validasi gerai, kategori, dan tingkat prioritas.',
          'In Progress',
        ],
        [
          'Implementasi antrean teknisi',
          'Menghubungkan filter status dan pencarian nomor tiket ke API.',
          'In Review',
        ],
        [
          'Hitung SLA berdasarkan jam kerja',
          'Menulis unit test untuk tiket yang dibuat menjelang akhir pekan.',
          'Done',
        ],
        [
          'Siapkan rilis portal ke staging',
          'Menyiapkan migrasi dan checklist smoke test untuk tim QA.',
          'To Do',
        ],
      ],
      messages: [
        'Filter antrean sudah siap direview. Coba cari nomor tiket sambil mengganti status.',
        'Perhitungan SLA sudah dicek untuk tiket Jumat sore. Hasilnya sesuai kalender kerja.',
      ],
    },
  ]
  for (const [i, app] of apps.entries()) {
    const project = uid(800 + i)
    const schedule = uid(802 + i)
    insert('projects', {
      id: project,
      name: app.name,
      code: app.code,
      client: app.client,
      clientId: app.clientId,
      description: app.description,
      projectType: 'Application Development',
      owner: uid(i + 1),
      priority: i ? 'Medium' : 'High',
      status: 'Active',
      start: date(-14),
      end: date(23 + 7 * i),
    })
    for (const member of [0, 1, 2, 4, 5]) insert('project_members', { project, user: uid(member) })
    insert('schedules', {
      id: schedule,
      project,
      title: app.review,
      type: 'Meeting',
      status: 'Confirmed',
      organizer: uid(i + 1),
      location: 'Ruang rapat daring',
      start: jakarta(2 + i, '13:30'),
      end: jakarta(2 + i, '14:30'),
    })
    for (const member of [0, 4, 5]) insert('schedule_participants', { schedule, user: uid(member) })
    for (const [j, [title, description, status]] of app.tasks.entries()) {
      const task = uid(810 + i * 4 + j)
      const member = uid([0, 1, 4, 5][j])
      insert('tasks', {
        id: task,
        title,
        description,
        status,
        project,
        creator: uid(i + 1),
        assignee: member,
        priority: j < 2 ? 'High' : 'Medium',
        start: date(-5),
        end: date(2 + j),
      })
      if (status !== 'To Do') {
        insert('daily_activities', {
          id: uid(830 + i * 4 + j),
          project,
          task,
          member,
          title,
          performed: description,
          date: date(j === 2 ? -1 : 0),
          category: 'Application Development',
          source: 'Internal Assignment',
          workMode: 'Remote',
          startTime: i ? '14:00' : '12:30',
          endTime: i ? '15:30' : '14:00',
          status: status === 'In Progress' ? 'In Progress' : 'Completed',
          result: [
            'Perubahan inti sudah masuk; lanjut uji skenario tepi.',
            'Perubahan siap direview oleh tim.',
            'Skenario uji lolos.',
          ][j],
        })
      }
    }
    for (const [j, text] of app.messages.entries()) {
      insert('task_comments', {
        id: uid(850 + i * 2 + j),
        project,
        actor: uid(j + i),
        text,
        createdAt: time(-3 + j),
      })
    }
  }
}
function addDemoActivity() {
  const dailyTitles = [
    [
      'Pemeriksaan koneksi gerai Depok',
      'Network Support',
      'Jalur utama stabil; latensi kembali normal.',
    ],
    ['Pemantauan gudang Bekasi', 'Monitoring', 'Perekaman metrik dan alarm selesai.'],
    [
      'Inspeksi UPS pabrik Karawang',
      'Preventive Maintenance',
      'Baterai terpantau normal; jadwal inspeksi diperbarui.',
    ],
  ]
  for (let day = 0; day < 12; day++) {
    for (let member = 0; member < 6; member++) {
      const sample = (day + member) % dailyTitles.length
      const [title, category, result] = dailyTitles[sample]
      insert('daily_activities', {
        id: uid(300 + day * 6 + member),
        date: date(-day),
        member: uid(member),
        title,
        category,
        result,
        source: 'Internal Assignment',
        workMode: member % 2 ? 'Remote' : 'Onsite',
        project: uid(40 + sample),
        startTime: '09:00',
        endTime: '11:00',
        status: 'Completed',
      })
    }
  }
  const incidents = [
    ['Jalur utama gerai Depok terputus', 'P1'],
    ['Latensi gudang Bekasi meningkat', 'P2'],
    ['Pemakaian penyimpanan melewati ambang', 'P3'],
  ]
  for (const [i, [title, severity]] of incidents.entries()) {
    const project = uid(40 + i)
    const integration = uid(430 + i)
    insert('alert_sources', {
      id: integration,
      project,
      name: 'Pemantauan simulasi',
      provider: 'PRTG',
      digest: randomBytes(32).toString('hex'),
    })
    for (let n = 0; n < 4; n++) {
      const opened = -1 - n * 24
      insert('alerts', {
        id: uid(440 + i * 4 + n),
        project,
        integration,
        title,
        severity,
        sensorId: `demo-${i}`,
        message: 'Contoh insiden untuk demo. Tidak terhubung ke sistem pemantauan nyata.',
        openedAt: time(opened),
        lastAt: time(opened + 0.25),
        deadline: time(opened + 2),
        backupAt: time(opened + 4),
        occurrences: 1 + n,
        ...(n
          ? {
              responder: uid(i),
              acknowledgedAt: time(opened + 0.1),
              recoveredAt: time(opened + 1),
              closedAt: time(opened + 1.5),
            }
          : {}),
      })
    }
  }
}
function addDemoRenewals() {
  const entries = [
    ['VPS aplikasi kasir gerai', 'VPS / Hosting', 'PT Awan Reka Digital', 'Monthly', 3, 580000],
    ['Domain lenteraniaga.example', 'Domain', 'PT Ranah Nama Nusantara', 'Annual', 7, 285000],
    [
      'SSL portal-stok.rantaikirim.example',
      'SSL Certificate',
      'PT Ranah Nama Nusantara',
      'Annual',
      18,
      720000,
    ],
    [
      'Langganan asisten AI tim layanan',
      'SaaS Subscription',
      'PT Wicara Komputasi Nusantara',
      'Monthly',
      -3,
      1250000,
    ],
    ['Cloud backup gudang Bekasi', 'Cloud Subscription', 'PT Awan Reka Digital', 'Monthly', 11, 975000],
    [
      'Email bisnis Sembada Pangan',
      'SaaS Subscription',
      'PT Kotak Surat Digital',
      'Annual',
      28,
      4680000,
    ],
    [
      'Proteksi endpoint 30 perangkat',
      'Security License',
      'PT Benteng Siber Pertiwi',
      'Annual',
      43,
      5250000,
    ],
    ['Domain rantaikirim.example', 'Domain', 'PT Ranah Nama Nusantara', 'Annual', 65, 310000],
    [
      'SSL wildcard pabrik Karawang',
      'SSL Certificate',
      'PT Ranah Nama Nusantara',
      'Annual',
      82,
      2160000,
    ],
    ['Lisensi pemantauan jaringan', 'Software License', 'PT Pilar Data Nirmala', 'Annual', 107, 3900000],
  ]
  const previous = [
    'Lisensi firewall gerai',
    'Dukungan jaringan gudang',
    'Pemeliharaan UPS pabrik',
    'Pemantauan jalur cadangan',
  ]
  for (const [i, [name, category, vendor, billing, days, cost]] of entries.entries()) {
    const project = [0, 0, 1, 2, 1, 2, 2, 1, 2, 0][i]
    const id = uid(400 + i)
    const record = renewalInput.parse({
      name,
      category,
      vendor,
      billing,
      cost,
      customer: uid(200 + project),
      project: uid(40 + project),
      team: uid(20 + project),
      pic: uid(i % 6),
      status: 'Active',
      start: date(days - (billing === 'Monthly' ? 30 : 365)),
      end: date(days),
      currency: 'IDR',
      renewalType: billing === 'Monthly' ? 'Automatic' : 'Manual',
      auto: billing === 'Monthly',
      notes: 'Jadwal dan biaya simulasi untuk demo Orbitail.',
    })
    const {
      name: title,
      category: type,
      customer,
      project: linked,
      team,
      pic,
      status,
      start,
      end,
      ...details
    } = record
    const values = {
      name: title,
      category: type,
      customer,
      project: linked,
      team,
      pic,
      status,
      start,
      end,
      details: JSON.stringify(details),
    }
    if (previous[i]) {
      const assignments = Object.entries(values).map(([key, value]) => `${key}=${quote(value)}`)
      sql.push(`UPDATE renewals SET ${assignments.join(',')},updatedAt=${quote(time(0))},version=version+1
        WHERE id=${quote(id)} AND name=${quote(previous[i])} AND version=1 AND deleted=0;`)
    }
    insert('renewals', { id, ...values })
  }
}
function addDemoDiscussion() {
  const incidentNotes = [
    {
      first:
        'Kasir gerai Depok tetap beroperasi lewat jalur cadangan. Tim lapangan sedang memeriksa sambungan di ruang jaringan.',
      fix: 'Konektor di panel sudah dipasang ulang. Trafik gerai dipindahkan bertahap kembali ke jalur utama.',
      check:
        'Uji transaksi dan pemantauan selama 30 menit normal. PIC gerai mengonfirmasi layanan sudah pulih.',
    },
    {
      first:
        'Sinkronisasi stok terasa lambat saat pengiriman pagi. Tim sedang membandingkan pemakaian jalur utama dan cadangan.',
      fix: 'Replikasi cadangan dijadwalkan ulang di luar jam bongkar muat. Jalur operasional kembali punya kapasitas.',
      check: 'Latensi kembali ke kisaran normal; tim gudang mengonfirmasi pemindaian paket lancar.',
    },
    {
      first:
        'Volume data pabrik melewati ambang peringatan. Jadwal pencadangan tetap berjalan sambil kapasitas ditinjau.',
      fix: 'Snapshot yang melewati retensi dibersihkan setelah salinan cadangan diverifikasi.',
      check: 'Kapasitas kembali di bawah ambang dan pencadangan berikutnya berhasil.',
    },
  ]
  for (const [i, note] of incidentNotes.entries()) {
    const task = uid(100 + i)
    const sourceNames = ['NOC jaringan gerai', 'NOC gudang Bekasi', 'NOC infrastruktur Karawang']
    sql.push(`UPDATE alert_sources SET name=${quote(sourceNames[i])}
      WHERE id=${quote(uid(430 + i))} AND name='Pemantauan simulasi';`)
    for (let n = 0; n < 4; n++) {
      const alert = uid(440 + i * 4 + n)
      const history = [
        ['Problem detected', 'Sensor simulasi mengirim peringatan.', 'openedAt', null, null],
        ['Acknowledged', 'Insiden diambil untuk ditindaklanjuti.', 'acknowledgedAt', uid(i), null],
        ['Added work note', note.first, 'lastAt', uid(i), task],
        ['Added work note', note.fix, 'recoveredAt', uid((i + 2) % 6), null],
        ['Recovered', note.check, 'recoveredAt', null, null],
        ['Closure confirmed', 'Ringkasan penanganan sudah dibagikan ke tim.', 'closedAt', uid(i), null],
      ]
      for (const [index, [action, text, timestamp, actor, linkedTask]] of history.entries()) {
        const createdAt =
          index === 3 ? "strftime('%Y-%m-%dT%H:%M:%fZ', a.recoveredAt, '-15 minutes')" : `a.${timestamp}`
        // Anchor backfilled entries to the existing incidents, even when the seed is rerun later.
        sql.push(`INSERT OR IGNORE INTO alert_events (id,alert,action,actor,createdAt,note,task)
          SELECT ${quote(uid(600 + (i * 4 + n) * 6 + index))}, a.id, ${quote(action)}, ${actor ? quote(actor) : 'NULL'}, ${createdAt}, ${quote(text)}, ${linkedTask ? quote(linkedTask) : 'NULL'}
          FROM alerts a WHERE a.id=${quote(alert)} AND a.${timestamp} IS NOT NULL;`)
      }
    }
  }
  for (const [i, name] of ['Webhook status aplikasi kasir', 'Webhook sinkronisasi stok'].entries()) {
    insert('alert_sources', {
      id: uid(470 + i),
      project: uid(40 + i),
      name,
      provider: 'JSON',
      digest: randomBytes(32).toString('hex'),
    })
  }
  const threads = [
    [
      'project',
      40,
      [
        'PIC gerai Depok sudah mengirim jadwal penutupan kasir. Kita bisa mulai uji jalur setelah pukul 20.30 WIB.',
        'Setuju. Setelah pengujian, tolong cek transaksi dari dua terminal sebelum jalur cadangan dilepas.',
        'Tim lapangan siap di lokasi dan akan kirim kabar setelah uji selesai.',
      ],
    ],
    [
      'project',
      41,
      [
        'Tim gudang minta migrasi tidak bersamaan dengan pengiriman pagi.',
        'Jendela kerja sudah dipindahkan ke Sabtu malam. Kita mulai setelah sinkronisasi stok terakhir.',
      ],
    ],
    [
      'project',
      42,
      [
        'Inspeksi UPS Karawang dijadwalkan sesudah pergantian shift.',
        'Teknisi akan mencatat beban dan kondisi baterai sebelum uji perpindahan daya.',
      ],
    ],
    [
      'project',
      43,
      [
        'PIC Bandung sudah menerima ringkasan serah terima lokasi cadangan.',
        'Nomor kontak piket malam sudah ditambahkan ke daftar eskalasi.',
      ],
    ],
    [
      'task',
      100,
      [
        'Petugas keamanan gerai sudah dikabari. Bawa identitas teknisi untuk akses ruang jaringan.',
        'Sudah dikonfirmasi; akses berlaku mulai pukul 20.00 WIB.',
      ],
    ],
    [
      'task',
      101,
      [
        'Rencana pemulihan sudah ditinjau. Pindahkan replikasi dulu sebelum mematikan jalur lama.',
        'Sudah masuk urutan kerja. Checkpoint pertama: pastikan stok berhasil disinkronkan.',
      ],
    ],
    [
      'task',
      102,
      [
        'Saya bisa ambil piket Kamis malam. Jumat masih perlu satu cadangan.',
        'Arif siap jadi cadangan Jumat. Jadwal sudah dikonfirmasi ke tim.',
      ],
    ],
    [
      'schedule',
      150,
      [
        'Agenda: kesiapan gerai pilot, jadwal migrasi Bekasi, dan alih piket.',
        'Tolong siapkan pembaruan singkat untuk pekerjaan yang masih menunggu PIC.',
      ],
    ],
    [
      'schedule',
      152,
      [
        'PIC gerai Depok menunggu di area penerimaan barang pukul 08.45 WIB.',
        'Tim akan bawa penguji kabel dan satu switch cadangan.',
      ],
    ],
    [
      'schedule',
      153,
      [
        'Mulai dari ruang panel sisi timur setelah briefing keselamatan.',
        'Saya sudah konfirmasi izin kerja dengan PIC Karawang.',
      ],
    ],
  ]
  for (const [i, [kind, id, messages]] of threads.entries()) {
    for (const [j, text] of messages.entries()) {
      insert('task_comments', {
        id: uid(700 + i * 4 + j),
        [kind]: uid(id),
        actor: uid((i + j) % 6),
        text,
        createdAt: time(-24 + i + j * 0.1),
      })
    }
  }
}
try {
  if (publicDemo && !demoBackfill && !existsSync(demoCredentials))
    writeFileSync(demoCredentials, JSON.stringify({ username: login, password: secret }), {
      mode: 0o600,
      flag: 'wx',
    })
  writeFileSync(path, sql.join('\n'), { mode: 0o600 })
  execFileSync(
    'pnpm',
    [
      '--filter',
      'api',
      'exec',
      'wrangler',
      'd1',
      'execute',
      'DB',
      ...(publicDemo
        ? ['--remote', '--env', 'demo']
        : remote
          ? ['--remote', '--env', 'production']
          : ['--local']),
      '--file',
      path.replace('apps/api/', ''),
      '--yes',
    ],
    { stdio: 'inherit' },
  )
  if (demoDiscussion) console.log('Demo timeline, discussions and integrations updated.')
  else if (demoRenewals) console.log('Demo renewal catalog updated.')
  else if (demoApps) console.log('Demo application development projects updated.')
  else if (demoMinutes) console.log('Demo meeting minutes added.')
  else if (publicDemo) console.log(`Demo login saved to ${demoCredentials}`)
  else if (bootstrap) console.log(`Save this one-time display securely: ${login} / ${secret}`)
  else {
    writeFileSync(local, JSON.stringify({ username: login, password: secret }), { mode: 0o600 })
    console.log(`Local login saved to ${local}`)
  }
} finally {
  rmSync(path, { force: true })
}
