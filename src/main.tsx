import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { JamSandbox } from './app/JamSandbox'
import { ModelViewer } from './app/ModelViewer'
import { parseModelViewerRoute } from './app/routes'
import './ui/ui.css'
import './styles.css'

const root = document.getElementById('root')
if (root) {
  const modelCharacter = parseModelViewerRoute(window.location.pathname)
  createRoot(root).render(
    <StrictMode>
      {modelCharacter ? <ModelViewer initialCharacter={modelCharacter} /> : <JamSandbox />}
    </StrictMode>,
  )
}
