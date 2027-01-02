import { useEffect, useState, type ReactNode, type Ref } from 'react'
import { App, Button, Spin, type ButtonProps } from 'antd'
import { Check, Save, TriangleAlert, RotateCw, type LucideIcon } from 'lucide-react'

export const drawerSize = { filters: 320, preview: 480, editor: 560 } as const

export function SaveButton({ loading, children = 'Save', ...props }: ButtonProps) {
  return (
    <Button
      type="primary"
      icon={<Save aria-hidden />}
      aria-busy={!!loading}
      loading={loading}
      {...props}
    >
      {children}
    </Button>
  )
}

export const discardChanges = {
  title: 'Discard changes?',
  content: 'Your unsaved edits will be lost.',
  icon: <TriangleAlert className="discardIcon" aria-hidden />,
  centered: true,
  cancelText: 'Keep editing',
  okText: 'Discard',
  okButtonProps: { danger: true },
  focusable: { autoFocusButton: 'cancel' as const },
}

export function useFeedback() {
  const { notification } = App.useApp()
  return {
    success: (title: string, key = title) =>
      notification.success({
        key,
        title,
        role: 'status',
        icon: <Check aria-hidden="true" />,
        duration: 3,
      }),
    error: (description: string, title = 'Could not complete action') =>
      notification.error({
        key: description,
        title,
        description,
        icon: <TriangleAlert aria-hidden="true" />,
        duration: 7,
      }),
  }
}
const orbiLines = [
  'Gurita punya tiga jantung. Orbi punya satu, itu pun buat kardus.',
  'Cahaya Matahari butuh sekitar 8 menit buat sampai ke Bumi. Kita nggak selama itu, kok.',
  'Di Venus, sekali putar lebih lama dari setahun. Bayangin nunggu Jumat.',
  'Jejak kaki di Bulan bisa bertahan jutaan tahun. Jejak kaki Orbi di sofa? Sampai ketahuan.',
  'Kucing nggak bisa mengecap rasa manis. Pantes Orbi lebih suka tuna.',
  'Cincin Saturnus kebanyakan terbuat dari es. Orbi kira itu donat.',
  'Lebah bisa kasih tahu lokasi makanan lewat tarian. Orbi cukup teriak di depan kulkas.',
  'Satu putaran ISS mengelilingi Bumi cuma sekitar 90 menit. Pas buat tidur siang.',
  'Sidik hidung tiap kucing unik. Orbi siap absen pakai hidung.',
  'Flamingo jadi merah muda karena makanannya. Untung Orbi nggak jadi warna tuna.',
  'Di luar angkasa, suara nggak merambat lewat ruang hampa. Makanya radio Orbi selalu nyala.',
  'Bulan menjauh dari Bumi sekitar 3,8 cm per tahun. Pelan-pelan minta ruang sendiri.',
  'Orbi lagi nyari tombol Enter. Tadi ketiduran di atasnya.',
  'Sebentar, kabel LAN-nya lagi dikira mainan sama Orbi.',
  'Orbi sudah cek koneksi. Sekarang cek mangkuk makan.',
  'Houston, kita punya masalah. Kardusnya kekecilan.',
  'Kalau Orbi duduk di atas router, itu namanya hotspot.',
  'Orbi buka satu tab lagi. Katanya yang ini beneran terakhir.',
  'Tadi Orbi mau bantu pakai mouse. Ternyata bukan tikus.',
  'Orbi lagi merapikan bintang. Ada satu yang nyangkut di kumis.',
]
let lastLine = ''

function OrbiLine() {
  const [line] = useState(() => {
    const choices = orbiLines.filter((text) => text !== lastLine)
    return choices[Math.floor(Math.random() * choices.length)]
  })
  useEffect(() => {
    lastLine = line
  }, [line])
  return <span lang="id">{line}</span>
}

export function PageLoader({ label, marker }: { label?: string; marker?: Ref<HTMLDivElement> }) {
  return (
    <div
      ref={marker}
      className={marker ? 'pageLoader initialPageLoader' : 'pageLoader'}
      role="status"
      aria-label={label ?? 'Loading page'}
    >
      {label ?? <OrbiLine />}
    </div>
  )
}
export function Loading({
  compact = false,
  floating = false,
}: {
  compact?: boolean
  floating?: boolean
}) {
  return (
    <div className={floating ? 'floatingSpin' : 'loadingRows'} role="status" aria-label="Loading">
      <Spin size={compact ? 'default' : 'large'} />
    </div>
  )
}
export function DrawerLoader() {
  return <div className="drawerLoader" role="status" aria-label="Loading" />
}
export function EmptyWork({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon
  title: string
  children?: ReactNode
}) {
  return (
    <div className="emptyWork">
      <Icon aria-hidden />
      <strong>{title}</strong>
      {children}
    </div>
  )
}
export function Retry({ error, retry }: { error: Error; retry: () => unknown }) {
  const feedback = useFeedback()
  useEffect(() => {
    feedback.error(error.message, 'Could not load data')
  }, [error])
  return (
    <div className="retry">
      <Button icon={<RotateCw />} onClick={() => retry()}>
        Retry
      </Button>
    </div>
  )
}
