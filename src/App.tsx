import { useEffect, useState } from 'react'
import { Library } from './components/Library'
import { Login } from './components/Login'
import { NewEpisode } from './components/NewEpisode'
import { Player } from './components/Player'
import { Settings } from './components/Settings'
import { sync } from './lib/library'

type View = { name: 'library' } | { name: 'new' } | { name: 'player'; id: string }

export function App() {
  const [view, setView] = useState<View>({ name: 'library' })
  // 설정과 로그인은 위에 덮는 화면이라 아래 화면(입력 중인 텍스트 등)이 그대로 유지된다
  const [settings, setSettings] = useState(false)
  const [login, setLogin] = useState(false)
  const toLibrary = () => setView({ name: 'library' })

  // 앱을 열거나 다시 돌아올 때, 인터넷이 다시 연결될 때 동기화
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && sync()
    const onUnauthorized = () => setLogin(true)
    window.addEventListener('unauthorized', onUnauthorized)
    window.addEventListener('online', sync)
    document.addEventListener('visibilitychange', onVisible)
    sync()
    return () => {
      window.removeEventListener('unauthorized', onUnauthorized)
      window.removeEventListener('online', sync)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return (
    <>
      {view.name === 'library' && (
        <Library onPlay={(id) => setView({ name: 'player', id })} onNew={() => setView({ name: 'new' })} onSettings={() => setSettings(true)} />
      )}
      {view.name === 'new' && <NewEpisode onClose={toLibrary} onDone={toLibrary} />}
      {view.name === 'player' && <Player key={view.id} id={view.id} onClose={toLibrary} />}
      {settings && (
        <Settings
          onClose={() => setSettings(false)}
          onLogout={() => {
            setSettings(false)
            toLibrary()
            setLogin(true)
            window.dispatchEvent(new Event('library-changed'))
          }}
        />
      )}
      {login && (
        <Login
          onDone={() => {
            setLogin(false)
            sync()
          }}
        />
      )}
    </>
  )
}
