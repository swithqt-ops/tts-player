import { useState } from 'react'
import { Library } from './components/Library'
import { NewEpisode } from './components/NewEpisode'
import { Player } from './components/Player'
import { Settings } from './components/Settings'

type View = { name: 'library' } | { name: 'new' } | { name: 'player'; id: string }

export function App() {
  const [view, setView] = useState<View>({ name: 'library' })
  // 설정은 위에 덮는 화면이라 아래 화면(입력 중인 텍스트 등)이 그대로 유지된다
  const [settings, setSettings] = useState(false)
  const toLibrary = () => setView({ name: 'library' })

  return (
    <>
      {view.name === 'library' && (
        <Library onPlay={(id) => setView({ name: 'player', id })} onNew={() => setView({ name: 'new' })} onSettings={() => setSettings(true)} />
      )}
      {view.name === 'new' && <NewEpisode onClose={toLibrary} onDone={toLibrary} onSettings={() => setSettings(true)} />}
      {view.name === 'player' && <Player key={view.id} id={view.id} onClose={toLibrary} />}
      {settings && <Settings onClose={() => setSettings(false)} />}
    </>
  )
}
